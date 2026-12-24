"""回复护栏：模型说完之后，用抽牌结果做一次确定性校验。

这里仅检查明确的牌名和方向错误，无法保证语义完全正确。
抽牌结果本来就是结构化事实（牌名、位置、正逆位），可以直接拿来验收，
不合格就让模型带着明确指令重写一次，而不是把错的那版直接给用户。

只校验两类问题，而且都取高置信度的判定：

  1. 漏牌 —— 刚抽完牌那一轮，每张牌都得讲到。
     追问轮不做这一项：用户问「那某一张呢」，模型只谈那一张是正常的。
  2. 正逆位串了 —— 看着牌名后面紧跟的方位标注（「宝剑二（此刻 · 逆位）」）
     和「本次没有逆位牌却通篇说逆位」这两种情况。

刻意不做的事：不查「一定／注定」这类禁词，不查句数和分段。
那些属于语气问题，模型偶尔越界，用硬规则去卡反而会把自然的表达改死；
而且误判一次就多花一次重写的延迟，还可能把本来对的回复改坏。
"""

from __future__ import annotations

import re
from typing import Any

# 牌名之后紧跟的方位标注。允许中间夹位置、分隔符，但不要跨句。
# 例：「宝剑二（此刻的指引 · 逆位）」「星币四 正位」「愚者（正位）」
_ORIENTATION_NEAR = re.compile(r"^[^，、。；;！!？?\n]{0,28}?(正位|逆位)")

# 单字牌名（雷诺曼里的「心/树/云/船」这类）在任何中文回复里都会撞上，校验没有意义
MIN_NAME_LEN = 2

# 模型常写「这张不是逆位那种往内收」来强调正位，这类否定说法不能算串位。
# 只看「逆位」前面几个字，命中否定词就跳过这一次出现。
_NEGATIONS = ("没有", "不是", "并不", "不会", "而非", "非", "无")


def _has_affirmed_reversed(text: str) -> bool:
    """文本里有没有「肯定语气」的逆位提法（排除「不是逆位」这种否定句）。"""
    for match in re.finditer("逆位", text):
        head = text[max(0, match.start() - 4): match.start()]
        if any(neg in head for neg in _NEGATIONS):
            continue
        return True
    return False


def _clean(value: Any) -> str:
    return str(value or "").strip()


def _card_pairs(cards: Any) -> list[tuple[str, bool]]:
    """从 context.cards 取出 [(牌名, 是否逆位)]，丢掉没有名字的项。"""
    pairs: list[tuple[str, bool]] = []
    if not isinstance(cards, list):
        return pairs
    for item in cards:
        if not isinstance(item, dict):
            continue
        name = _clean(item.get("name")) or _clean(item.get("name_cn"))
        if not name:
            continue
        pairs.append((name, bool(item.get("isReversed"))))
    return pairs


def check_reply(
    reply: str,
    cards: Any,
    *,
    deck: str = "tarot",
    require_all: bool = True,
) -> list[str]:
    """返回问题清单（空列表表示通过）。清单文字会直接进重写指令，所以要写得能被模型看懂。"""
    text = _clean(reply)
    if not text:
        return ["回复是空的"]

    pairs = _card_pairs(cards)
    if not pairs:
        return []

    issues: list[str] = []

    # ---- 1. 漏牌（只在刚抽完牌那一轮要求）
    if require_all:
        missing = [name for name, _ in pairs if len(name) >= MIN_NAME_LEN and name not in text]
        if missing:
            issues.append("漏掉了这些牌，一张都没提到：" + "、".join(missing))

    # 雷诺曼不区分方向。如果模型给牌面标了方向，应当重新生成。
    if _clean(deck).lower() != "tarot":
        if re.search(r"[（(· ](正位|逆位)", text):
            issues.append(f"{'易经' if deck == 'iching' else '雷诺曼'}没有方向，请删去牌名旁的正逆位标注")
        return issues

    reversed_names = {name for name, rev in pairs if rev}
    upright_names = {name for name, rev in pairs if not rev}

    # 2a. 整组都是正位，回复里却出现「逆位」——没有任何一张牌能对应上
    if upright_names and not reversed_names and _has_affirmed_reversed(text):
        issues.append("本次抽到的全是正位牌，回复里却出现了「逆位」，请按正位重写")

    # 2b. 牌名后面跟着的标注与本次相反（最常见的错法：写成「牌名（正位）」但其实是逆位）
    for name, rev in pairs:
        want, other = ("逆位", "正位") if rev else ("正位", "逆位")
        for match in re.finditer(re.escape(name), text):
            tail = text[match.end(): match.end() + 32]
            near = _ORIENTATION_NEAR.match(tail)
            if not near or near.group(1) != other:
                continue
            prefix = tail[:near.start(1)]
            if not any(prefix.endswith(word) for word in _NEGATIONS):
                issues.append(f"「{name}」本次是{want}，回复里写成了{other}")
                break

    return issues


def build_correction(issues: list[str]) -> str:
    """把问题清单变成一条重写指令。要求是「别解释」，否则模型会先道歉再复述问题。"""
    bullets = "\n".join(f"- {item}" for item in issues)
    return (
        "你上一条回复有硬性错误，请直接重写一遍完整解读。"
        "不要道歉、不要解释、不要提这次修改。\n"
        f"{bullets}\n"
        "重写时注意：\n"
        "1. 抽到的每张牌都要单独讲到，牌名用抽牌结果里的原名，不要换称呼。\n"
        "2. 按原牌面解释正逆位，不要机械地给正逆位贴好坏标签。\n"
        "3. 结构、语气、篇幅保持和上一版一致。"
    )
