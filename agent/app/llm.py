"""模型层：ChatOpenAI 单点配置。

模型地址、密钥、温度及供应商兼容参数统一在这里读取。
环境变量命名兼容 LLM_* 与 OPENAI_* 旧写法；OEPN_API_KEY 是常见拼写笔误，一并兼容。
"""

import os
from typing import Any, Optional

from langchain_openai import ChatOpenAI


def env_value(*names: str, default: str = "") -> str:
    """按顺序取第一个非空环境变量。"""
    for name in names:
        value = os.getenv(name)
        if value and value.strip():
            return value.strip()
    return default


def llm_api_key() -> str:
    return env_value("LLM_API_KEY", "OPEN_API_KEY", "OEPN_API_KEY", "OPENAI_API_KEY")


def llm_base_url() -> str:
    raw = env_value("LLM_BASE_URL", "OPEN_BASE_URL", "OPENAI_BASE_URL")
    if not raw:
        return ""
    # 允许直接填完整的 /v2/chat/completions 地址：ChatOpenAI 会自动追加该路径，先剥掉避免重复
    normalized = raw.rstrip("/")
    if normalized.endswith("/chat/completions"):
        normalized = normalized[: -len("/chat/completions")]
    return normalized


def llm_model() -> str:
    return env_value("LLM_MODEL", "OPENAI_MODEL", default="gpt-4o-mini")


def llm_temperature() -> float:
    try:
        return max(0.0, min(2.0, float(env_value("LLM_TEMPERATURE", default="0.2"))))
    except ValueError:
        return 0.2


def thinking_disabled() -> bool:
    return env_value("LLM_THINKING", default="auto").lower() == "disabled"


def llm_output_limit() -> int:
    try:
        return max(256,min(8192,int(env_value("LLM_MAX_OUTPUT_TOKENS", default="1800"))))
    except ValueError:
        return 1800


def get_llm(temperature: Optional[float] = None) -> ChatOpenAI:
    """构造 ChatOpenAI。仅在明确配置 disabled 时传入供应商扩展参数。"""
    kwargs: dict[str, Any] = {}
    if thinking_disabled():
        kwargs["extra_body"] = {"thinking": {"type": "disabled"}}
    return ChatOpenAI(
        model=llm_model(),
        api_key=llm_api_key(),
        base_url=llm_base_url() or None,
        temperature=llm_temperature() if temperature is None else max(0.0, min(2.0, temperature)),
        timeout=float(env_value("LLM_TIMEOUT", default="180")),
        # 输出上限按模型 Token 计算，限制单轮费用；如供应商不兼容可设为 0 关闭。
        max_tokens=llm_output_limit(),
        max_retries=0,
        **kwargs,
    )
