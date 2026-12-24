"""普通和流式接口共用一次生成流程，避免两边的检索、模型参数和重写规则不一致。"""

import asyncio
import logging
import os
from collections.abc import AsyncIterator

from langchain_core.messages import AIMessage, HumanMessage

from . import guard, knowledge, report as reports
from .llm import env_value, get_llm, llm_model, llm_temperature, llm_output_limit
from . import usage
from .prompts import build_messages
from .intent import resolve
from .quality import check_report, check_answer_style
from .schemas import ChatRequest

logger = logging.getLogger(__name__)


def enabled(name: str) -> bool:
    return env_value(name, default="on").lower() not in {"off", "0", "no", "false"}


def chunk_text(message) -> str:
    """只读取公开回答，不返回内部推理。分片间的空格和换行必须保留。"""
    if isinstance(message.content, str):
        return message.content
    return "".join(part.get("text", "") for part in message.content if isinstance(part, dict))


async def generate(payload: ChatRequest, stream: bool, request_id: str = "") -> AsyncIterator[dict]:
    """每轮以 done 或 error 结束。校验不通过时最多重写一次，限制等待时间和费用。"""
    yield {"type": "meta", "model": llm_model()}
    yield {"type": "status", "detail": "正在检索牌意知识库…"}
    # 同步数据库操作放到工作线程，其他用户仍能同时接收流式消息。
    block = await asyncio.to_thread(knowledge.build_knowledge_block, payload.context)
    messages = build_messages(payload, block)
    temperature = payload.temperature if payload.temperature is not None else llm_temperature()
    context = payload.context
    # 有牌面时先验收整段，再向前端揭示；避免用户看到即将被丢弃的错误牌意。
    report_mode = reports.wants_report(payload)
    reading = resolve(payload)
    buffered = report_mode or bool(context and context.cards and enabled("LLM_GUARD"))
    fresh = payload.messages[-1].content.startswith("【本次抽牌结果】")
    retry = os.getenv("LLM_GUARD_RETRY", "1") != "0"

    for attempt in range(1, 3):
        yield {"type": "status", "detail": ("正在整理结构化解读报告…" if report_mode else "正在生成解读…") if attempt == 1 else "正在修正牌面解读…"}
        parts = []
        actual = None
        status = 'failed'
        try:
            attempt_id = await asyncio.to_thread(usage.reserve_attempt, request_id, llm_model(), usage.estimate_messages(messages), llm_output_limit())
        except usage.Limited:
            yield {'type':'error','detail':'今日 AI 调用预算已达上限，请明日再试','code':429}
            return
        except Exception:
            logger.exception('用量账本不可用，拒绝付费请求')
            yield {'type':'error','detail':'服务暂时不可用，请稍后再试','code':503}
            return
        try:
            model = get_llm(temperature)
            # Guarded readings were already buffered. Use provider's complete usage by default.
            # Opt into streaming usage only for compatible providers.
            if stream and enabled("LLM_STREAM") and os.getenv('LLM_STREAM_USAGE','off').lower() == 'on' and not buffered:
                async for chunk in model.astream(messages, stream_usage=True):
                    actual = usage.provider_usage(chunk) or actual
                    text = chunk_text(chunk)
                    if text:
                        parts.append(text)
                        if not buffered:
                            yield {"type": "delta", "text": text}
            else:
                result = await model.ainvoke(messages)
                actual = usage.provider_usage(result)
                parts.append(chunk_text(result))
                if stream and not buffered:
                    yield {"type": "delta", "text": parts[0]}
            status = "completed"
        except asyncio.CancelledError:
            status = "cancelled"
            raise
        except Exception as exc:
            # SSE 已经发出了响应头，只能通过事件告知错误。不要把供应商原始异常发给浏览器。
            logger.warning("模型调用失败 (%s)", type(exc).__name__)
            yield {"type": "error", "detail": "模型暂时不可用，请检查服务配置或稍后重试"}
            return
        finally:
            try:
                await asyncio.shield(asyncio.to_thread(usage.finish_attempt, attempt_id, actual, "".join(parts), status))
            except Exception:
                logger.exception("记录模型用量失败；预算预留仍保留")

        content = "".join(parts).strip()
        if not content:
            yield {"type": "error", "detail": "模型没有返回正文"}
            return

        issues = []
        report = None
        raw_content = content
        if report_mode:
            yield {"type": "status", "detail": "正在核验报告结构和逐张牌意…"}
            try:
                report = reports.parse_report(raw_content, context.model_dump())
                quality_issues = check_report(report, reading.domain)
                content = reports.as_text(report)
            except ValueError as exc:
                # 不再重写时，仅允许完整、且通过牌面护栏的普通正文降级。
                # 绝不向用户展示不完整的 JSON、数据库字段或原始错误。
                if (attempt == 2 or not retry) and reports.is_plain_text(raw_content):
                    yield {"type": "status", "detail": "报告格式不完整，正在核对文字解读…"}
                else:
                    issues = [str(exc)]
        if not issues and context and (report_mode or enabled("LLM_GUARD")):
            yield {"type": "status", "detail": "正在核对牌名和正逆位…"}
            cards = [card.model_dump() for card in context.cards]
            issues = guard.check_reply(content, cards, deck=context.deck, require_all=fresh)
        # 牌面/结构是硬性校验；表达质量是软性校验，最多共享一次重写机会。
        # 第二次若只是表达不佳但牌面正确，仍提供可读报告，避免无谓的第三次计费或阻断用户。
        if not issues and attempt == 1 and retry and buffered:
            issues = (quality_issues if report is not None else []) + check_answer_style(content)
        if not issues:
            # 报告只在 done 事件里交付，一次渲染完整区块，避免先显示文本再跳成报告。
            if buffered and stream and report is None:
                yield {"type": "delta", "text": content}
            event = {"type": "done", "content": content, "model": llm_model(),
                     "guard": {"ok": True, "attempts": attempt}}
            if report is not None:
                event["report"] = report
            yield event
            return
        if attempt == 2 or not retry:
            yield {"type": "error", "detail": "报告格式或牌面校验未通过，请重试" if report_mode else "解读与抽到的牌不一致，请重试"}
            return
        yield {"type": "reset"}
        temperature = min(temperature, float(env_value("LLM_GUARD_TEMPERATURE", default="0.2")))
        correction = guard.build_correction(issues)
        if report_mode:
            correction += "\n" + reports.REPORT_INSTRUCTIONS + "\n" + reading.guidance
        messages.extend([AIMessage(raw_content), HumanMessage(correction)])
