"""Persistent, transaction-safe API admission and per-model-attempt usage ledger.
Run on the server: python -m agent.app.usage --days 7. No questions or responses are stored.
"""
import argparse
import hashlib
import hmac
import json
import math
import os
import secrets
import sqlite3
import time
import uuid
from contextlib import contextmanager, closing
from datetime import datetime, timedelta, timezone
from pathlib import Path

ZONE = timezone(timedelta(hours=8))


def number(name, default, minimum=1):
    try:
        return max(minimum, int(os.getenv(name, str(default))))
    except ValueError:
        return default


def price(name):
    try:
        value = float(os.environ[name])
        return value if math.isfinite(value) and value >= 0 else None
    except (ValueError, KeyError):
        return None


def day_key(ts=None):
    return datetime.fromtimestamp(time.time() if ts is None else ts, ZONE).date().isoformat()


def db_path():
    return Path(os.getenv('LLM_USAGE_DB', str(Path(__file__).resolve().parents[2] / 'runtime/llm_usage.sqlite3')))


@contextmanager
def connection(path=None):
    target = Path(path or db_path())
    target.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(target, timeout=5)) as conn, conn:
        conn.execute('PRAGMA busy_timeout=5000')
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, peer TEXT NOT NULL, ts REAL NOT NULL, expires REAL NOT NULL, active INTEGER DEFAULT 1);
            CREATE INDEX IF NOT EXISTS requests_time ON requests(ts);
            CREATE INDEX IF NOT EXISTS requests_peer ON requests(peer,ts);
            CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, request_id TEXT NOT NULL, day TEXT NOT NULL,
                model TEXT NOT NULL, input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL,
                source TEXT NOT NULL, status TEXT NOT NULL, input_rate REAL, output_rate REAL, currency TEXT NOT NULL);
            CREATE INDEX IF NOT EXISTS attempts_day ON attempts(day);
            CREATE TABLE IF NOT EXISTS blocks (day TEXT NOT NULL, reason TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(day,reason));
        """)
        yield conn


class Limited(Exception):
    def __init__(self, reason, retry_after=60):
        self.reason = reason
        self.retry_after = retry_after


def _block(conn, day, reason):
    conn.execute('INSERT INTO blocks VALUES (?,?,1) ON CONFLICT(day,reason) DO UPDATE SET count=count+1', (day,reason))


def record_block(reason):
    with connection() as c:
        _block(c, day_key(), reason)


def admit(peer, path=None, now=None):
    """Atomic rolling-window checks and expiring in-flight leases; shared across workers."""
    now = time.time() if now is None else now
    reason = None
    retry_after = 60
    request_id = uuid.uuid4().hex
    with connection(path) as c:
        c.execute('BEGIN IMMEDIATE')
        c.execute('INSERT OR IGNORE INTO settings VALUES (?,?)', ('peer_salt',secrets.token_hex(32)))
        secret = c.execute('SELECT value FROM settings WHERE key=?',('peer_salt',)).fetchone()[0]
        digest = hmac.new(secret.encode(),peer.encode(),hashlib.sha256).hexdigest()
        c.execute('DELETE FROM requests WHERE ts<?', (now-90*86400,))
        # Retain only anonymized counts/usage; expire interrupted worker leases.
        c.execute('UPDATE requests SET active=0 WHERE active=1 AND expires<=?', (now,))
        checks = [
            ('peer_concurrent', 'active=1 AND peer=?', (digest,), number('LLM_MAX_CONCURRENT_PER_IP',1), 5),
            ('global_concurrent', 'active=1', (), number('LLM_MAX_CONCURRENT',4), 5),
            ('peer_minute', 'peer=? AND ts>?', (digest,now-60), number('LLM_RATE_LIMIT_PER_MINUTE',6), 60),
            ('peer_hour', 'peer=? AND ts>?', (digest,now-3600), number('LLM_RATE_LIMIT_PER_HOUR',40), 3600),
            ('peer_day', 'peer=? AND ts>?', (digest,now-86400), number('LLM_RATE_LIMIT_PER_DAY',80), 86400),
            ('global_hour', 'ts>?', (now-3600,), number('LLM_GLOBAL_RATE_LIMIT_PER_HOUR',300), 3600),
            ('global_day', 'ts>?', (now-86400,), number('LLM_GLOBAL_RATE_LIMIT_PER_DAY',600), 86400),
        ]
        for name,where,args,limit,wait in checks:
            if c.execute('SELECT COUNT(*) FROM requests WHERE '+where,args).fetchone()[0] >= limit:
                reason,retry_after = name,wait
                break
        if not reason:
            c.execute('INSERT INTO requests VALUES (?,?,?,?,1)', (request_id,digest,now,now+max(600,number('LLM_TIMEOUT',180)*2+120)))
        else:
            _block(c,day_key(now),reason)
    if reason:
        raise Limited(reason,retry_after)
    return request_id


def release(request_id,path=None):
    with connection(path) as c:
        c.execute('UPDATE requests SET active=0 WHERE id=?',(request_id,))


def estimate_messages(messages):
    # Conservative UTF-8 byte proxy + message overhead. Never labeled as actual token usage.
    return sum(len(str(getattr(item,'content',item)).encode('utf-8'))+16 for item in messages)+32


def provider_usage(message):
    usage=getattr(message,'usage_metadata',None) or {}
    if not usage:
        meta=getattr(message,'response_metadata',None) or {}
        usage=meta.get('token_usage') or meta.get('usage') or {}
    inp=usage.get('input_tokens',usage.get('prompt_tokens'))
    out=usage.get('output_tokens',usage.get('completion_tokens'))
    if type(inp) is int and type(out) is int and inp>=0 and out>=0 and inp+out>0:
        return inp,out
    return None


def reserve_attempt(request_id, model, input_estimate, output_ceiling, path=None):
    """Book estimated upper allowance *before* contacting the billable provider, including retries."""
    aid=uuid.uuid4().hex; day=day_key(); blocked=False
    with connection(path) as c:
        c.execute('BEGIN IMMEDIATE')
        used=c.execute('SELECT COALESCE(SUM(input_tokens+output_tokens),0) FROM attempts WHERE day=?',(day,)).fetchone()[0]
        if used+input_estimate+output_ceiling>number('LLM_DAILY_TOKEN_BUDGET',1000000):
            _block(c,day,'daily_tokens');blocked=True
        else:
            c.execute('INSERT INTO attempts VALUES (?,?,?,?,?,?,?,?,?,?,?)',(aid,request_id or '',day,model,input_estimate,output_ceiling,'estimated','reserved',price('LLM_INPUT_PRICE_PER_MILLION'),price('LLM_OUTPUT_PRICE_PER_MILLION'),os.getenv('LLM_PRICE_CURRENCY','CNY')))
    if blocked:
        raise Limited('daily_tokens',3600)
    return aid


def finish_attempt(aid, actual, text, status, path=None):
    with connection(path) as c:
        if actual is not None:
            c.execute('UPDATE attempts SET input_tokens=?,output_tokens=?,source=?,status=? WHERE id=?',(*actual,'provider',status,aid))
        elif status=='completed':
            c.execute('UPDATE attempts SET output_tokens=?,status=? WHERE id=?',(len(text.encode('utf-8')),status,aid))
        else:
            # A dropped connection or exception may already be billed; retain reservation conservatively.
            c.execute('UPDATE attempts SET status=? WHERE id=?',(status,aid))


def summary(days=7,path=None):
    days=max(1,min(90,int(days))); today=day_key(); start=(datetime.fromisoformat(today)-timedelta(days=days-1)).date().isoformat()
    with connection(path) as c:
        rows=c.execute("""SELECT day,model,source,status,currency,COUNT(*),SUM(input_tokens),SUM(output_tokens),
           SUM(CASE WHEN input_rate IS NOT NULL AND output_rate IS NOT NULL THEN (input_tokens*input_rate+output_tokens*output_rate)/1000000.0 END),
           SUM(CASE WHEN input_rate IS NULL OR output_rate IS NULL THEN 1 ELSE 0 END)
           FROM attempts WHERE day>=? GROUP BY day,model,source,status,currency ORDER BY day DESC,model""",(start,)).fetchall()
        blocks=c.execute('SELECT day,reason,count FROM blocks WHERE day>=? ORDER BY day DESC',(start,)).fetchall()
        reqs=c.execute('SELECT ts FROM requests WHERE ts>=?',(datetime.fromisoformat(start).replace(tzinfo=ZONE).timestamp(),)).fetchall()
    requests_by_day={}
    for (ts,) in reqs:
        day=day_key(ts); requests_by_day[day]=requests_by_day.get(day,0)+1
    groups=[dict(zip(('day','model','source','status','currency','attempts','input_tokens','output_tokens','configured_cost','unpriced_attempts'),row)) for row in rows]
    token_totals={source:{'attempts':sum(x['attempts'] for x in groups if x['source']==source),'input_tokens':sum(x['input_tokens'] for x in groups if x['source']==source),'output_tokens':sum(x['output_tokens'] for x in groups if x['source']==source)} for source in ('provider','estimated')}
    costs=[]
    for currency in sorted({x['currency'] for x in groups}):
        for source in ('provider','estimated'):
            subset=[x for x in groups if x['currency']==currency and x['source']==source]
            if subset:
                known=[x['configured_cost'] for x in subset if x['configured_cost'] is not None]
                costs.append({'currency':currency,'source':source,'configured_cost':round(sum(known),8) if known else None,'unpriced_attempts':sum(x['unpriced_attempts'] for x in subset)})
    return {'timezone':'Asia/Shanghai','totals_by_source':token_totals,'costs_by_currency_and_source':costs,'daily_token_budget':number('LLM_DAILY_TOKEN_BUDGET',1000000),
            'price_configured':price('LLM_INPUT_PRICE_PER_MILLION') is not None and price('LLM_OUTPUT_PRICE_PER_MILLION') is not None,
            'requests_by_day':requests_by_day,
            'usage':groups,
            'blocked':[dict(zip(('day','reason','count'),row)) for row in blocks]}


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description='API token and anti-abuse audit (no user content)')
    parser.add_argument('--days',type=int,default=7)
    args=parser.parse_args()
    print(json.dumps(summary(args.days),ensure_ascii=False,indent=2))
