"""路由层处理 HTTP 约定和限流。解读流程由 agent.generate 负责。"""

import asyncio
import json
import os
import hmac
from contextlib import suppress, aclosing

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse

from .. import knowledge, usage
from ..agent import generate
from ..catalog import canonicalize
from ..llm import llm_api_key, llm_model
from ..schemas import ChatRequest, ChatResponse

router = APIRouter()
LIMIT = usage.number("LLM_RATE_LIMIT_PER_HOUR", 40)


async def validate(payload: ChatRequest, request: Request) -> ChatRequest:
    last = payload.messages[-1]
    if last.role != "user" or not last.content.strip():
        raise HTTPException(400, "最后一条消息必须是用户问题或抽牌结果")
    if not llm_api_key():
        raise HTTPException(503, "服务端未配置模型密钥")
    if sum(len(message.content) for message in payload.messages) > 24000:
        raise HTTPException(413, "对话内容过长，请开启新对话")
    try:
        canonicalize(payload.context)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    # Do not trust client-supplied forwarding headers; only the server-resolved peer.
    ip = request.client.host if request.client else "unknown"
    try:
        request.state.usage_request = await asyncio.to_thread(usage.admit, ip)
    except usage.Limited as exc:
        raise HTTPException(429, "请求太频繁或当前服务繁忙，请稍后再试", headers={"Retry-After":str(exc.retry_after)}) from exc
    except Exception as exc:
        raise HTTPException(503, "用量保护暂不可用，请稍后再试") from exc
    return payload


@router.get('/api/admin/usage')
async def admin_usage(request: Request, days: int = 7):
    # No admin token configured => disabled. Never expose usage via public health.
    secret = os.getenv('LLM_ADMIN_TOKEN','')
    auth = request.headers.get('authorization','')
    if not secret or len(secret)<32 or not hmac.compare_digest(auth.encode(), ('Bearer '+secret).encode()):
        raise HTTPException(404,'Not Found')
    from fastapi.responses import JSONResponse
    return JSONResponse(await asyncio.to_thread(usage.summary, days), headers={'Cache-Control':'no-store'})


@router.get("/api/health")
def health():
    """探测数据库和配置状态，不调用收费模型。"""
    return {"status": "ok", "service": "tarot-agent", "knowledge": knowledge.status(),
            "llm": {"configured": bool(llm_api_key()), "model": llm_model()},
            "rate_limit_per_hour": LIMIT}


@router.post("/api/llm/chat", response_model=ChatResponse)
async def chat(request: Request, payload: ChatRequest = Depends(validate)):
    """普通请求只需要最终结果，中间的重写事件不用发给客户端。"""
    try:
        async with aclosing(generate(payload, stream=False, request_id=request.state.usage_request)) as events:
            async for event in events:
                if event["type"] == "done":
                    return event
                if event["type"] == "error":
                    raise HTTPException(event.get("code",502), event["detail"])
    finally:
        await asyncio.to_thread(usage.release, request.state.usage_request)
    raise HTTPException(502, "模型响应中断")


@router.post("/api/llm/chat/stream")
async def stream_chat(request: Request, payload: ChatRequest = Depends(validate)):
    """SSE 用一个空行标记事件结束。关闭代理缓冲才能及时看到增量文字。"""
    async def frames():
        events = generate(payload, stream=True, request_id=request.state.usage_request)
        pending = None
        try:
            # 模型推理可能长时间没有文本，SSE 注释心跳避免中间代理误判连接空闲。
            while True:
                if pending is None:
                    pending = asyncio.create_task(anext(events))
                done, _ = await asyncio.wait({pending}, timeout=15)
                if not done:
                    yield ": heartbeat\n\n"
                    continue
                try:
                    event = pending.result()
                except StopAsyncIteration:
                    break
                pending = None
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        finally:
            try:
                if pending is not None:
                    pending.cancel()
                    with suppress(asyncio.CancelledError, StopAsyncIteration):
                        await pending
                await events.aclose()
            finally:
                await asyncio.shield(asyncio.to_thread(usage.release, request.state.usage_request))

    return StreamingResponse(frames(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"})
