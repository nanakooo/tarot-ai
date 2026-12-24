"""服务端牌面字典：和前端的导出种子同源，不依赖在线数据库。"""
import json
from functools import lru_cache
from pathlib import Path

from .schemas import SpreadContext

TAROT_LAYOUTS = {
    "timeline": ["过去", "现在", "未来"],
    "relationship": ["我的感受", "互动状态", "关系建议"],
    "career": ["当前处境", "挑战", "发展建议"],
    "action": ["问题", "阻碍", "行动"],
    "choice": ["当前处境", "A 的发展", "A 的走向", "B 的发展", "B 的走向"],
}


@lru_cache(maxsize=1)
def catalog() -> dict:
    path = Path(__file__).resolve().parents[2] / "knowledge/cards_seed.json"
    return {(row["deck"], row["card_id"]): row["name_cn"]
            for row in json.loads(path.read_text(encoding="utf-8"))["cards"]}


def canonicalize(context: SpreadContext | None) -> None:
    """客户端只负责选牌。ID 与牌名、位置必须一致；缺失名称可由字典补全。"""
    if not context or not context.cards:
        return
    if context.deck == "iching":
        positions = ["此刻卦象"] if len(context.cards) == 1 else ["处境", "关键", "行动"]
    elif len(context.cards) == 1:
        positions = ["此刻的指引" if context.deck == "tarot" else "此刻的讯息"]
    else:
        positions = TAROT_LAYOUTS[context.layout] if context.deck == "tarot" else ["背景", "核心", "走向"]
    for card, position in zip(context.cards, positions):
        name = catalog().get((context.deck, card.id))
        if not name or (card.name and card.name != name):
            raise ValueError("牌名或牌 ID 与牌组不一致")
        if card.position and card.position != position:
            raise ValueError("牌位与所选牌阵不一致")
        card.name, card.position = name, position
