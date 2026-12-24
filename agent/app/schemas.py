"""接口数据契约。FastAPI 会在进入路由前校验类型和长度，不合规则返回 422。"""

from typing import Literal
from pydantic import BaseModel, Field, model_validator


class CardContext(BaseModel):
    """id 是牌组内的唯一标识。不同花色的牌可以有相同的 num。"""
    id: str = Field(min_length=1, max_length=64)
    name: str = Field(default="", max_length=64)
    isReversed: bool = False
    position: str = Field(default="", max_length=64)


class SpreadContext(BaseModel):
    """首次抽牌和后续追问共用牌面，question 随新问题变化。"""
    deck: Literal["tarot", "lenormand", "iching"] = "tarot"
    layout: Literal["timeline", "relationship", "career", "action", "choice"] = "timeline"
    question: str = Field(default="", max_length=2000)
    originalQuestion: str = Field(default="", max_length=2000)
    cards: list[CardContext] = Field(default_factory=list, max_length=5)
    choices: list[str] = Field(default_factory=list, max_length=2)

    @model_validator(mode="after")
    def validate_spread(self):
        """单张/三张牌阵，无重复牌；雷诺曼没有逆位。空牌组兼容普通聊天。"""
        if self.layout == 'choice':
            self.choices = [value.strip() for value in self.choices]
            if self.deck != 'tarot' or len(self.cards) != 5 or len(self.choices) != 2 or any(not value or len(value) > 120 for value in self.choices) or self.choices[0] == self.choices[1]:
                raise ValueError('二选一牌阵必须为五张塔罗、两个不同的有效选项')
        elif len(self.cards) not in (0, 1, 3) or self.choices:
            raise ValueError('普通牌阵只支持单张或三张')
        if len({card.id for card in self.cards}) != len(self.cards):
            raise ValueError("同一副牌不能重复抽取")
        if self.deck != "tarot" and any(card.isReversed for card in self.cards):
            raise ValueError("此牌组没有逆位")
        if self.layout not in ('timeline', 'choice') and (self.deck != "tarot" or len(self.cards) != 3):
            raise ValueError("此主题牌阵只支持三张塔罗牌")
        return self


class ChatMessage(BaseModel):
    # 兼容旧前端传入的 system 消息。组装请求时只采用服务端指令。
    role: Literal["system", "user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=24)
    context: SpreadContext | None = None
    style: Literal["brief", "detailed"] = "brief"
    nickname: str = Field(default="", max_length=40)
    temperature: float | None = Field(default=None, ge=0, le=2)
    responseFormat: Literal["text", "report"] = "text"


class ChatResponse(BaseModel):
    """普通接口和流式 done 事件都包含这两个字段。"""
    content: str
    model: str
    report: dict | None = None
