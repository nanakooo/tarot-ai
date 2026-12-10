"""牌语 H5 服务。

托管构建后的静态资源，并额外提供 /api/llm/chat 作为大模型的服务端代理：
浏览器只调用本站接口，模型密钥仅存在于服务器环境（环境变量或 llm_config.json），
不会出现在前端代码里，也不经过 WorkBuddy 云端模型。
前端已改为 AI 抽牌解读：牌由浏览器随机抽出，每一轮解读调用一次该接口。
接口路径、鉴权与模型配置与上一版完全一致。
"""

import json
import mimetypes
import os
import time
import urllib.error
import urllib.request
from collections import defaultdict, deque
from pathlib import Path
from typing import Any

import knowledge
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

# python:3.12-slim 镜像缺少 webp 的 MIME 映射，显式注册，避免牌图被当成 text/plain 返回
mimetypes.add_type("image/webp", ".webp")

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
CONFIG_FILE = BASE_DIR / "llm_config.json"

# 每轮解读都要调用模型，限额放宽：单 IP 每小时最多 120 次。
RATE_LIMIT_PER_HOUR = int(os.getenv("LLM_RATE_LIMIT_PER_HOUR", "120"))
_rate_bucket: dict[str, deque] = defaultdict(deque)

app = FastAPI(title="牌语 H5", version="3.0.0")

if (STATIC_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")


def llm_config() -> dict[str, Any]:
    """环境变量优先，其次读同目录 llm_config.json（部署时可只放文件）。"""
    config: dict[str, Any] = {
        "api_key": os.getenv("LLM_API_KEY") or os.getenv("OPEN_API_KEY") or os.getenv("OPENAI_API_KEY") or "",
        "base_url": os.getenv("LLM_BASE_URL") or os.getenv("OPEN_BASE_URL") or os.getenv("OPENAI_BASE_URL") or "",
        "model": os.getenv("LLM_MODEL") or "spark-x2.6-4b",
        "temperature": os.getenv("LLM_TEMPERATURE") or "0.2",
        "timeout": os.getenv("LLM_TIMEOUT") or "120",
        "thinking": os.getenv("LLM_THINKING") or "disabled",
    }
    if CONFIG_FILE.is_file():
        try:
            stored = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            stored = {}
        for key, value in stored.items():
            if value and not os.getenv(f"LLM_{key.upper()}"):
                config[key] = value
    return config


def chat_url(base_url: str) -> str:
    url = (base_url or "https://maas-api.cn-huabei-1.xf-yun.com/v2").rstrip("/")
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
    config = llm_config()
    return {
        "status": "ok",
        "service": "shike-h5",
        "mode": "divination",
        "storage": "guest-localstorage | workbuddy-cloud-service(profile)",
        "llm": {
            "provider": "server-proxy",
            "configured": bool(config["api_key"]),
            "model": config["model"],
            "base_url": chat_url(config["base_url"]),
        },
        "rate_limit_per_hour": RATE_LIMIT_PER_HOUR,
        "knowledge": knowledge.status(),
    }


@app.post("/api/llm/chat")
def llm_chat(payload: dict, request: Request):
    config = llm_config()
    if not config["api_key"]:
        raise HTTPException(status_code=503, detail="服务端未配置模型密钥")

    messages = payload.get("messages")
    if not isinstance(messages, list) or not messages:
        raise HTTPException(status_code=400, detail="messages 不能为空")
    messages = list(messages)

    # 按本次抽到的牌查 SQL 知识库，把释义作为一段 system 消息插到原提示之后。
    # build_knowledge_block 内部已做全量降级：库没配好/连不上时返回空串，主链路不受影响。
    kb_block = knowledge.build_knowledge_block(payload.get("context"))
    if kb_block:
        first = messages[0] if isinstance(messages[0], dict) else {}
        insert_at = 1 if first.get("role") == "system" else 0
        messages.insert(insert_at, {"role": "system", "content": kb_block})

    client_ip = (request.client.host if request.client else "unknown") or "unknown"
    check_rate_limit(client_ip)

    body = {
        "model": config["model"],
        "messages": messages,
        "temperature": float(payload.get("temperature", config["temperature"])),
        "stream": False,
    }
    # 推理型模型默认会先生成长思考链，对话场景只需自然回复，关掉可把耗时从分钟级降到秒级
    if str(config.get("thinking", "")).lower() == "disabled":
        body["thinking"] = {"type": "disabled"}

    request_obj = urllib.request.Request(
        chat_url(config["base_url"]),
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {config['api_key']}",
        },
    )
    try:
        with urllib.request.urlopen(request_obj, timeout=float(config["timeout"])) as response:
            data = json.load(response)
    except urllib.error.HTTPError as exc:
        detail = exc.read()[:200].decode("utf-8", "ignore")
        raise HTTPException(status_code=502, detail=f"模型接口返回 {exc.code}: {detail}") from exc
    except Exception as exc:  # 超时、网络、JSON 解析失败
        raise HTTPException(status_code=504, detail=f"模型调用失败: {exc}") from exc

    choice = (data.get("choices") or [{}])[0]
    message = choice.get("message") or {}
    content = (message.get("content") or "").strip()
    if not content:
        # 少数情况模型把内容放在 reasoning_content 里
        content = (message.get("reasoning_content") or "").strip()
    return {"content": content, "model": config["model"]}


@app.get("/")
def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/{path:path}")
def static_fallback(path: str):
    candidate = (STATIC_DIR / path).resolve()
    if str(candidate).startswith(str(STATIC_DIR.resolve())) and candidate.is_file():
        return FileResponse(candidate)
    return FileResponse(STATIC_DIR / "index.html")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "3000")))
