"""低成本报告质量检查；不额外调用评审模型，不把相似度当作语义正确性的证明。"""

import re
from difflib import SequenceMatcher


def _normalize(text: str) -> str:
    return re.sub(r"[^\w]", "", text.lower())


def redundant(left: str, right: str) -> bool:
    """仅检测明显重复，保留正常的牌名、主题词重现。"""
    a, b = _normalize(left), _normalize(right)
    if min(len(a), len(b)) < 12:
        return False
    if a in b or b in a:
        return min(len(a), len(b)) / max(len(a), len(b)) >= .65
    return SequenceMatcher(None, a, b, autojunk=False).ratio() >= .76


def check_report(report: dict, domain: str) -> list[str]:
    issues = []
    overview = report["overview"]
    interpretations = [card["interpretation"] for card in report["cards"]]
    synthesis = report["synthesis"]
    # 单牌的可选辅助段落若与其它段落重复，直接省略，无需为此消耗一次模型调用。
    if len(interpretations) == 1 and synthesis and any(
            redundant(synthesis, text) for text in [overview, *interpretations]):
        report["synthesis"] = ""
        synthesis = ""
    if any(redundant(overview, text) for text in interpretations):
        issues.append("核心解读与逐牌解析明显重复；核心先回应问题，逐牌写独立的象征依据")
    if synthesis and any(redundant(synthesis, text) for text in [overview, *interpretations]):
        issues.append("牌面联系重复；总结实际牌间关系")
    actions = report["actions"]
    if any(redundant(action, other) for i, action in enumerate(actions) for other in actions[i+1:]):
        issues.append("行动建议重复；改成不同的具体行动")
    body = "\n".join([overview, *interpretations, synthesis, *actions])
    # 只有明确将消费者当成店家时才触发，避免对提及商家库存的正常回答做误判。
    if domain == "shopping" and re.search(r"你(?:的)?(?:店铺|仓库|供应商)|你(?:需要|要|可以)(?:安排补货|采购库存|管理库存|制定补货计划)|补货所需的(?:核心)?操作步骤", body):
        issues.append("使用者是消费者抢购或购物，不是默认负责商品补货的经营者；请回到真实购买场景")
    if len(re.findall(r"落地|推进|具体事务|过程呈现", body)) >= 4:
        issues.append("工作汇报式措辞过多；改为日常中文和具体场景")
    return issues


# Only penalize empty evasive conclusions, not concrete conditions or honest uncertainty.
_EVASIVE = re.compile(r"无法(?:直接|准确|明确)?(?:推断|判断|得出结论|确定结果)|没有明确(?:的)?(?:答案|结论|指向|结果)|(?:不能|难以)(?:直接|准确|明确)?(?:推断|判断)(?!真实)|牌面(?:并)?未(?:给出|提供)明确(?:的)?(?:答案|结论|指向)")


def check_answer_style(text: str) -> list[str]:
    if _EVASIVE.search(text):
        return ["避免空泛的不确定或回避式结论；先直接给出有牌义依据的倾向和可观察条件。日常结果类问题若需数字，使用明确标注为非现实事件概率的宽区间牌面倾向；高风险场景给出现实行动，不给占卜概率。"]
    return []
