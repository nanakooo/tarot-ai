"""把模型生成的 JSON 转成经过验证的解读报告（不依赖模型供应商的 JSON mode）。"""
import json
import re


REPORT_INSTRUCTIONS = """首次解读必须仅返回一个 JSON 对象，不要 Markdown、代码围栏或额外正文。
字段：overview（先给明确倾向或建议，再解释象征依据；日常结果类问题牌面混合或用户问概率时给宽区间的主观牌面倾向值，并标注非现实事件概率），cards（数组），synthesis（多张牌写牌间联系；单张牌写现实变量，没有新增信息则用空字符串），actions（1-3 条与问题有关、用户能做的具体行动数组），reflection（一个开放式思考问题）。
cards 中每张牌必须恰好出现一次，每项只包含 cardId（结构化牌面中的 id）、orientation（塔罗正位 upright、逆位 reversed；雷诺曼与易经 none）、interpretation（结合实际方向、牌位、已知牌面意象或元素，说明与问题的关联，而非复述总览）。各部分不能重复。不要自行添加其他牌，不要复述牌名标题。不要以无法推断、没有明确结论等空泛表述回避问题。可用宽区间的象征性牌面倾向（非统计概率），不得把它说成现实事件发生率、确定预测或专业判断；医疗、投资、法律及人身安全等高风险问题不以牌面给出概率。所有文本使用自然中文，不使用 Markdown。"""


def wants_report(payload) -> bool:
    """旧客户端默认文本；只有明确请求且本轮确实是抽牌解读才返回报告。"""
    return bool(payload.responseFormat == "report" and payload.context and payload.context.cards
                and payload.messages[-1].content.startswith("【本次抽牌结果】"))


def _text(value, field: str, maximum: int) -> str:
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > maximum:
        raise ValueError(f"{field} 必须为 1 至 {maximum} 字的非空文本")
    return value.strip()


def parse_report(raw: str, context: dict) -> dict:
    """验证必填字段、牌 ID、数量、方向；牌名/位置由已经校验过的服务端牌面填充。"""
    source = raw.strip()
    # 兼容少部分模型把完整 JSON 放到代码围栏中的情况，不从任意散文中截取 JSON。
    fenced = re.fullmatch(r"```(?:json)?\s*([\s\S]+?)\s*```", source, re.IGNORECASE)
    if fenced:
        source = fenced.group(1)
    if len(source) > 16000:
        raise ValueError("报告内容过长")
    try:
        data = json.loads(source)
    except (ValueError, RecursionError) as exc:
        raise ValueError("报告不是有效 JSON") from exc
    if not isinstance(data, dict):
        raise ValueError("报告必须是 JSON 对象")
    expected = context["cards"]
    rows = data.get("cards")
    if not isinstance(rows, list) or len(rows) != len(expected):
        raise ValueError("逐张解读数量必须与真实牌面一致")
    indexed = {}
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("cardId"), str) or row["cardId"] in indexed:
            raise ValueError("牌 ID 缺失或重复")
        indexed[row["cardId"]] = row
    cards = []
    for card in expected:
        row = indexed.get(card["id"])
        direction = ("reversed" if card["isReversed"] else "upright") if context["deck"] == "tarot" else "none"
        if not row or row.get("orientation") != direction:
            raise ValueError("报告的牌 ID 或正逆位与本轮牌面不一致")
        cards.append({"cardId": card["id"], "name": card["name"], "position": card["position"],
                      "orientation": direction, "interpretation": _text(row.get("interpretation"), "逐张解读", 650)})
    actions = data.get("actions")
    if not isinstance(actions, list) or not 1 <= len(actions) <= 3:
        raise ValueError("行动建议必须为 1 至 3 条")
    synthesis = data.get("synthesis", "")
    if len(cards) == 1 and isinstance(synthesis, str) and not synthesis.strip():
        synthesis = ""
    else:
        synthesis = _text(synthesis, "牌面联系", 700)
    return {"version": 1, "deck": context["deck"],
            "question": context.get("originalQuestion") or context.get("question", ""),
            **({'layout': 'choice', 'choices': context['choices']} if context.get('layout') == 'choice' else {}),
            "overview": _text(data.get("overview"), "整体解读", 600), "cards": cards,
            "synthesis": synthesis, "synthesisKind": "reality" if len(cards) == 1 else "spread",
            "actions": [_text(item, "行动建议", 300) for item in actions],
            "reflection": _text(data.get("reflection"), "思考问题", 250)}


def as_text(report: dict) -> str:
    """保留兼容旧页面、复制和后续模型上下文的可读文本；绝不直接泄露原始 JSON。"""
    lines = ["核心解读", report["overview"]]
    for card in report["cards"]:
        direction = {"upright": "正位", "reversed": "逆位", "none": ""}[card["orientation"]]
        lines.extend([" · ".join(filter(None, (card["position"], card["name"], direction))), card["interpretation"]])
    if report["synthesis"]:
        lines.extend(["牌面联系" if len(report["cards"]) > 1 else
                      ("现实变量" if report.get("synthesisKind") == "reality" else "主题联系"), report["synthesis"]])
    lines.extend(["行动建议", *[f"• {item}" for item in report["actions"]], "留给你的问题", report["reflection"]])
    return "\n".join(lines)


def is_plain_text(raw: str) -> bool:
    """仅允许明显的普通正文作为降级结果，不将半截 JSON/围栏当成解读。"""
    return bool(raw.strip() and not any(mark in raw for mark in ("{", "}", "```"))
                and not raw.lstrip().startswith(("[", '"'))
                and not re.search(r'"(?:overview|cards|cardId|orientation|synthesis|actions|reflection)"\s*:', raw))
