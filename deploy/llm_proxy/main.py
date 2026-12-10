"""完整架构中的模型服务端代理。

浏览器只调用本站 /api/llm/chat，讯飞 API Key 只存在于服务器环境变量里，
不经过前端、也不经过 WorkBuddy 云端模型，因此不会消耗 WorkBuddy 积分。
前端已改为 AI 抽牌解读：牌由浏览器随机抽出，每一轮解读调用一次该接口。
接口路径、鉴权与模型配置与上一版完全一致。
"""

import json
import os
import time
import urllib.error
import urllib.request
from collections import defaultdict, deque

from fastapi import FastAPI, HTTPException, Request

# 每轮解读都要调用模型，限额放宽：单 IP 每小时最多 120 次。
RATE_LIMIT_PER_HOUR = int(os.getenv("LLM_RATE_LIMIT_PER_HOUR", "120"))
_rate_bucket: dict[str, deque] = defaultdict(deque)

app = FastAPI(title="牌语 LLM 代理", version="2.0.0")


def config() -> dict:
    return {
        "api_key": os.getenv("LLM_API_KEY") or "",
        "base_url": os.getenv("LLM_BASE_URL") or "https://maas-api.cn-huabei-1.xf-yun.com/v2",
        "model": os.getenv("LLM_MODEL") or "spark-x2.6-4b",
        "temperature": os.getenv("LLM_TEMPERATURE") or "0.2",
        "timeout": os.getenv("LLM_TIMEOUT") or "180",
        "thinking": os.getenv("LLM_THINKING") or "disabled",
    }


def chat_url(base_url: str) -> str:
    url = (base_url or "").rstrip("/")
    return url if url.endswith("/chat/completions") else f"{url}/chat/completions"


def check_rate_limit(ip: str) -> None:
    now = time.time()
    bucket = _rate_bucket[ip]
    while bucket and now - bucket[0] > 3600:
        bucket.popleft()
    if len(bucket) >= RATE_LIMIT_PER_HOUR:
        raise HTTPException(status_code=429, detail="聊得太快啦，歇一会儿再发")
    bucket.append(now)


@app.get("/api/health")
def health():
    cfg = config()
    return {
        "status": "ok",
        "service": "shike-llm-proxy",
        "mode": "divination",
        "configured": bool(cfg["api_key"]),
        "model": cfg["model"],
        "base_url": chat_url(cfg["base_url"]),
        "rate_limit_per_hour": RATE_LIMIT_PER_HOUR,
    }


@app.post("/api/llm/chat")
def llm_chat(payload: dict, request: Request):
    cfg = config()
    if not cfg["api_key"]:
        raise HTTPException(status_code=503, detail="服务端未配置模型密钥")

    messages = payload.get("messages")
    if not isinstance(messages, list) or not messages:
        raise HTTPException(status_code=400, detail="messages 不能为空")

    client_ip = (request.client.host if request.client else "unknown") or "unknown"
    check_rate_limit(client_ip)

    body = {
        "model": cfg["model"],
        "messages": messages,
        "temperature": float(payload.get("temperature", cfg["temperature"])),
        "stream": False,
    }
    # 推理型模型关掉思考链，对话场景从分钟级降到秒级
    if str(cfg.get("thinking", "")).lower() == "disabled":
        body["thinking"] = {"type": "disabled"}

    req = urllib.request.Request(
        chat_url(cfg["base_url"]),
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {cfg['api_key']}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=float(cfg["timeout"])) as response:
            data = json.load(response)
    except urllib.error.HTTPError as exc:
        detail = exc.read()[:200].decode("utf-8", "ignore")
        raise HTTPException(status_code=502, detail=f"模型接口返回 {exc.code}: {detail}") from exc
    except Exception as exc:
        raise HTTPException(status_code=504, detail=f"模型调用失败: {exc}") from exc

    choice = (data.get("choices") or [{}])[0]
    message = choice.get("message") or {}
    content = (message.get("content") or "").strip() or (message.get("reasoning_content") or "").strip()
    if not content:
        raise HTTPException(status_code=502, detail="模型没有返回内容")
    return {"content": content, "model": cfg["model"]}
