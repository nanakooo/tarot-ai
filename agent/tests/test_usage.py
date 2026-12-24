import asyncio
import os
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from agent.app import usage
from agent.app.body_limit import ChatBodyLimit


class UsageTest(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory(); self.addCleanup(folder.cleanup)
        self.path=folder.name+'/ledger.sqlite3'
        env=patch.dict(os.environ, LLM_USAGE_DB=self.path, LLM_RATE_LIMIT_PER_MINUTE='2', LLM_MAX_CONCURRENT_PER_IP='1', LLM_DAILY_TOKEN_BUDGET='200', LLM_INPUT_PRICE_PER_MILLION='2', LLM_OUTPUT_PRICE_PER_MILLION='4')
        env.start(); self.addCleanup(env.stop)

    def test_persistent_peer_window_and_concurrency(self):
        first=usage.admit('peer-one',now=1000)
        with self.assertRaises(usage.Limited) as e: usage.admit('peer-one',now=1001)
        self.assertEqual(e.exception.reason,'peer_concurrent')
        usage.release(first)
        second=usage.admit('peer-one',now=1002); usage.release(second)
        with self.assertRaises(usage.Limited) as e: usage.admit('peer-one',now=1003)
        self.assertEqual(e.exception.reason,'peer_minute')
        usage.release(usage.admit('peer-two',now=1004))
        usage.release(usage.admit('peer-one',now=1065))

    def test_actual_cost_retry_and_budget(self):
        rid=usage.admit('peer')
        a=usage.reserve_attempt(rid,'test-model',50,50)
        usage.finish_attempt(a,(40,20),'text','completed')
        b=usage.reserve_attempt(rid,'test-model',60,60)
        with self.assertRaises(usage.Limited): usage.reserve_attempt(rid,'test-model',20,20)
        usage.finish_attempt(b,None,'','cancelled')
        data=usage.summary(); actual=next(x for x in data['usage'] if x['source']=='provider')
        estimated=next(x for x in data['usage'] if x['source']=='estimated')
        self.assertAlmostEqual(actual['configured_cost'],.00016)
        self.assertEqual(estimated['input_tokens']+estimated['output_tokens'],120)
        self.assertEqual(data['blocked'][0]['reason'],'daily_tokens')
        usage.release(rid)

    def test_usage_sources_and_missing_prices(self):
        self.assertEqual(usage.provider_usage(SimpleNamespace(usage_metadata={'input_tokens':7,'output_tokens':5})),(7,5))
        self.assertEqual(usage.provider_usage(SimpleNamespace(response_metadata={'token_usage':{'prompt_tokens':3,'completion_tokens':8}})),(3,8))
        self.assertIsNone(usage.provider_usage(SimpleNamespace(usage_metadata={})))
        with patch.dict(os.environ,LLM_INPUT_PRICE_PER_MILLION='',LLM_OUTPUT_PRICE_PER_MILLION=''):
            a=usage.reserve_attempt('','m',10,20); usage.finish_attempt(a,None,'中文','completed')
            row=usage.summary()['usage'][0]
            self.assertEqual(row['source'],'estimated'); self.assertEqual(row['output_tokens'],6)
            self.assertIsNone(row['configured_cost']); self.assertEqual(row['unpriced_attempts'],1)

    def test_chunked_body_limit(self):
        messages=iter([{'type':'http.request','body':b'1234','more_body':True},{'type':'http.request','body':b'5678','more_body':False}]); sent=[]
        async def receive(): return next(messages)
        async def send(message): sent.append(message)
        async def app(*args): self.fail('oversize request reached app')
        with patch.dict(os.environ,LLM_MAX_BODY_BYTES='6'):
            asyncio.run(ChatBodyLimit(app)({'type':'http','path':'/api/llm/chat','headers':[]},receive,send))
        self.assertEqual(sent[0]['status'],413)
