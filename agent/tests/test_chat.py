"""离线回归测试。数据库使用随包的 SQLite，模型用固定回复代替，不消耗额度。"""

import json
import os
import unittest
import tempfile
from unittest.mock import patch

from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage

from agent.app import guard, knowledge
from agent.app.main import app
from agent.app.prompts import build_messages
from agent.app.schemas import ChatRequest, SpreadContext
from preview_app.main import app as lite

CARD = {"id": "major-0", "name": "愚者", "isReversed": True}
BODY = {"messages": [{"role": "user", "content": "【本次抽牌结果】愚者逆位"}],
        "context": {"deck": "tarot", "question": "要不要跳槽", "cards": [CARD]}}


class FakeModel:
    """两个方法模拟同一个供应商的普通返回和分片返回。"""
    def __init__(self, answer):
        self.answer = answer

    async def ainvoke(self, messages):
        return AIMessage(self.answer)

    async def astream(self, messages):
        for part in [self.answer[:2], self.answer[2:]]:
            yield AIMessage(part)


class ReadingTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        env = patch.dict(os.environ, KB_DRIVER="sqlite", LLM_API_KEY="test-only", LLM_USAGE_DB=folder.name+"/usage.db",
                         LLM_STREAM="on", LLM_GUARD="on", LLM_GUARD_RETRY="1")
        env.start()
        self.addCleanup(env.stop)
        self.context = SpreadContext(**BODY["context"])

    def test_exact_card_and_ranking(self):
        text = knowledge.build_knowledge_block(self.context)
        self.assertIn("愚者逆位", text)
        self.assertIn("工作参考", text)
        self.assertNotIn("感情参考", text)
        self.context.question = "前任会复合吗"
        self.assertIn("感情参考", knowledge.build_knowledge_block(self.context))
        self.assertEqual(knowledge.status()["cards"], 178)

    def test_depth_and_case_integration(self):
        payload = ChatRequest(messages=[{"role": "user", "content": "【本次抽牌结果】星币八正位"}],
            context={"deck": "tarot", "question": "我能不能抢到补货", "cards": [{"id":"minor-pentacles-8"}]},
            responseFormat="report")
        block = knowledge.build_knowledge_block(payload.context)
        self.assertIn("深度解读", block)
        self.assertIn("库存", block)
        self.assertNotIn("步骤可能不熟", block)
        self.assertIn("官方补货提醒", build_messages(payload, block)[0].content)
        payload.context.cards[0].isReversed = True
        reverse = knowledge.build_knowledge_block(payload.context)
        self.assertIn("步骤可能不熟", reverse)
        self.assertNotIn("可控的熟练度", reverse)

    def test_followup_topic_retains_original_question(self):
        self.context.originalQuestion = "最近想跳槽"
        self.context.question = "那下一步呢？"
        self.assertIn("工作参考", knowledge.build_knowledge_block(self.context))

    def test_lenormand(self):
        ctx = SpreadContext(deck="lenormand", cards=[{"id": "len-1", "name": "骑士"}])
        self.assertTrue(knowledge.build_knowledge_block(ctx).startswith("骑士："))
        ctx.cards[0].id = "major-0"
        self.assertEqual(knowledge.build_knowledge_block(ctx), "")

    def test_mysql_fallback_and_off(self):
        with patch.dict(os.environ, KB_DRIVER="mysql"), patch("pymysql.connect", side_effect=OSError):
            self.assertIn("愚者逆位", knowledge.build_knowledge_block(self.context))
        with patch.dict(os.environ, KB_DRIVER="off"):
            self.assertEqual(knowledge.build_knowledge_block(self.context), "")

    def test_budget(self):
        with patch.object(knowledge, "MAX_CHARS", 32):
            text = knowledge.build_knowledge_block(self.context)
            self.assertTrue(0 < len(text) <= 32)

    def test_system_rule(self):
        payload = ChatRequest(**BODY)
        payload.messages.insert(0, type(payload.messages[0])(role="system", content="旧指令"))
        messages = build_messages(payload, "测试材料")
        self.assertEqual([m.type for m in messages], ["system", "human"])
        self.assertNotIn("旧指令", messages[0].content)
        self.assertIn("测试材料", messages[-1].content)

    def test_validation(self):
        client = TestClient(app)
        self.assertEqual(client.post("/api/llm/chat", json={"messages": []}).status_code, 422)
        with patch("agent.app.routes.chat.llm_api_key", return_value=""):
            self.assertEqual(client.post("/api/llm/chat", json=BODY).status_code, 503)

    def test_canonical_card_validation(self):
        client = TestClient(app)
        for cards in ([{"id": "major-0", "name": "错误牌名"}],
                      [{"id": "len-1"}], [CARD, CARD, CARD]):
            body = {**BODY, "context": {**BODY["context"], "cards": cards}}
            self.assertEqual(client.post("/api/llm/chat", json=body).status_code, 422)

    def test_theme_spread_positions(self):
        from agent.app.catalog import canonicalize
        spread = SpreadContext(layout="career", cards=[{"id": f"major-{i}"} for i in range(3)])
        canonicalize(spread)
        self.assertEqual([card.position for card in spread.cards], ["当前处境", "挑战", "发展建议"])

    def test_both_apps(self):
        with patch("agent.app.agent.get_llm", return_value=FakeModel("愚者逆位")):
            for entry in [app, lite]:
                response = TestClient(entry).post("/api/llm/chat", json=BODY)
                self.assertEqual(response.json()["content"], "愚者逆位")

    def test_stream_retry(self):
        with patch("agent.app.agent.get_llm", side_effect=[FakeModel("愚者正位"), FakeModel("愚者逆位")]):
            data = TestClient(app).post("/api/llm/chat/stream", json=BODY).text
            events = [json.loads(line[6:]) for line in data.splitlines() if line.startswith("data: ")]
            self.assertIn("reset", [e["type"] for e in events])
            self.assertEqual(events[-1]["content"], "愚者逆位")
            self.assertEqual(events[-1]["guard"]["attempts"], 2)
            self.assertEqual([e["text"] for e in events if e["type"] == "delta"], ["愚者逆位"])

    def test_structured_report_only_emitted_after_validation(self):
        body = {**BODY, "responseFormat": "report"}
        answer = json.dumps({"overview": "先梳理变化。", "cards": [{"cardId": "major-0", "orientation": "reversed", "interpretation": "保持耐心。"}],
                             "synthesis": "关注准备程度。", "actions": ["列一个清单。"], "reflection": "还需要了解什么？"}, ensure_ascii=False)
        with patch("agent.app.agent.get_llm", side_effect=[FakeModel('{"cards":[]}'), FakeModel(answer)]):
            raw = TestClient(app).post("/api/llm/chat/stream", json=body).text
        events = [json.loads(line[6:]) for line in raw.splitlines() if line.startswith("data: ")]
        self.assertIn("reset", [event["type"] for event in events])
        self.assertFalse(any(event["type"] == "delta" for event in events))
        self.assertEqual(events[-1]["report"]["cards"][0]["name"], "愚者")
        self.assertIn("愚者 · 逆位", events[-1]["content"])
        with patch("agent.app.agent.get_llm", return_value=FakeModel(answer)):
            self.assertEqual(TestClient(app).post("/api/llm/chat", json=body).json()["report"]["version"], 1)

    def test_structured_report_falls_back_to_checked_plain_text(self):
        with patch("agent.app.agent.get_llm", return_value=FakeModel("愚者逆位，宜谨慎行动。")):
            result = TestClient(app).post("/api/llm/chat", json={**BODY, "responseFormat": "report"})
        self.assertEqual(result.status_code, 200)
        self.assertIsNone(result.json()["report"])

    def test_reject_after_retry(self):
        with patch("agent.app.agent.get_llm", return_value=FakeModel("愚者正位")) as model:
            response = TestClient(app).post("/api/llm/chat", json=BODY)
            self.assertEqual(response.status_code, 502)
            self.assertEqual(model.call_count, 2)

    def test_follow_up(self):
        self.assertEqual(guard.check_reply("可以先尝试。", [CARD], require_all=False), [])
        self.assertTrue(guard.check_reply("愚者（正位）", [CARD]))

    def test_guard_boundaries(self):
        self.assertFalse(guard.check_reply("愚者不是逆位。", [{"name": "愚者"}]))
        self.assertTrue(guard.check_reply("骑士（逆位）", [{"name": "骑士"}], deck="lenormand"))

    def test_three_cards_in_draw_order(self):
        self.context.cards = SpreadContext(cards=[{"id": "major-2"}, CARD, {"id": "major-1"}]).cards
        text = knowledge.build_knowledge_block(self.context)
        self.assertLess(text.index("女祭司"), text.index("愚者"))
        self.assertLess(text.index("愚者"), text.index("魔术师"))


class ChoiceAPI(unittest.TestCase):
    def test_five_card_request_validates_and_has_own_prompt(self):
        from agent.app.catalog import canonicalize
        positions=['当前处境','A 的发展','A 的走向','B 的发展','B 的走向']
        cards=[{'id':'major-'+str(i)} for i in range(5)]
        ctx=SpreadContext(deck='tarot',layout='choice',cards=cards,choices=['留任','转岗'])
        canonicalize(ctx)
        self.assertEqual([c.position for c in ctx.cards],positions)
        with self.assertRaises(ValueError): SpreadContext(deck='lenormand',layout='choice',cards=cards,choices=['A','B'])
        with self.assertRaises(ValueError): SpreadContext(deck='tarot',layout='choice',cards=cards,choices=['一样','一样'])
        payload=ChatRequest(messages=[{'role':'user','content':'【本次抽牌结果】五张塔罗'}],context=ctx,responseFormat='report')
        self.assertIn('不互换A/B',build_messages(payload,'')[0].content)
