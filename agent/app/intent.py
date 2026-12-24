"""轻量场景/意图路由：不调用模型，只提供可撤销的解读提示。"""

import re
from dataclasses import dataclass


# 更具体的词权重更高，避免“抢到补货”被拆成库存管理工作。
DOMAINS = {
    "shopping": ("抢到补货", "抢补货", "蹲补货", "抢购", "抢到", "商品上架", "补货通知", "下单", "购物", "限量", "快递", "到货"),
    "career": ("跳槽", "面试", "入职", "离职", "辞职", "升职", "工作", "事业", "同事", "老板", "实习"),
    "study": ("考试", "考研", "复习", "学业", "成绩", "录取", "答辩", "上课"),
    "relationship": ("前任", "复合", "分手", "表白", "暧昧", "恋爱", "伴侣", "男朋友", "女朋友", "喜欢我", "感情", "主动联系", "回消息"),
    "social": ("朋友", "友情", "家人", "室友", "人际", "同学"),
    "health": ("健康", "疾病", "症状", "生病", "失眠", "疼痛", "睡眠"),
    "finance": ("投资", "股票", "基金", "理财", "贷款", "财务", "收入", "工资", "负债"),
    "growth": ("迷茫", "成长", "自我", "情绪", "焦虑", "人生方向"),
    "inventory": ("库存", "供应商", "采购", "仓库", "店铺补货", "给店里补货"),
}

DOMAIN_GUIDANCE = {
    "shopping": "从消费者视角理解抢购、商品重新上架和购买机会；如果是物流问题则聚焦物流。不要误写成经营者安排补货。库存、竞争、物流进度等是未知现实因素；按实际问题给出可行建议，例如关注官方通知、确认规格与下单准备，不保证结果。",
    "career": "区分个人表现与招聘方、组织政策等外部条件；建议具体到准备材料、沟通或下一步验证，不预测录用结果。",
    "study": "区分复习能做的事与考试结果等未知因素；建议结合学习任务及反馈，不预言分数。",
    "relationship": "从可观察的关系互动、个人需求和边界出发，不把牌意当作他人的真实想法或行为证据。",
    "social": "分析互动、需求和边界，用可观察行为验证，不宣称知道他人的内心。",
    "health": "只支持自我觉察和一般生活反思，不做诊断、预后或治疗建议；需要时寻求专业帮助。",
    "finance": "只讨论反思与风险意识，不依据牌面判断收益、交易机会或具体交易决策。",
    "growth": "连接用户的感受、可控行动与反思，不将象征解释为心理诊断。",
    "inventory": "若用户确实在经营或采购，区分准备流程和供应商、库存等外部信息，不猜测实际库存。",
    "general": "场景不明确时不要自行补充身份、对象或事实；以条件化表达或一句简短澄清处理歧义。",
}

INTENT_GUIDANCE = {
    "outcome": "开头一两句直接回答能否、是否或会不会：明确偏向哪一边，混合牌面给出宽区间的主观牌面倾向值，标注非真实概率。区分可控事项与外部变量，不用空泛的无法判断收尾，高风险场景除外。",
    "reason": "列出与牌意相关的可能原因，并区分观察到的事实与推测，避免将猜测写成定论。",
    "choice": "围绕各选择的价值、成本和可验证条件展开；用户未提供选项时不要虚构选项。",
    "advice": "先说最值得做的一件事，再给有具体对象和动作的建议，避免空泛鼓励。",
    "trend": "给出最倾向的过程、方向和条件；牌面混合时可标注主观象征性倾向区间，不保证事情发生，不凭空给出日期。",
    "feelings": "以牌面象征直接回应互动走向，说明倾向正面、犹豫或疏远的依据；以可观察行为验证，不能用数字代表他人实际心理。",
    "reflection": "将牌面象征与用户当下问题连接，给出一个有针对性的思考方向。",
}

INTENT_PATTERNS = (
    ("choice", r"要不要|该不该|值不值得|二选一|选哪|还是.+好|接受还是"),
    ("reason", r"为什么|为何|什么原因|怎么回事|原因是什么"),
    ("feelings", r"怎么想|什么想法|对我.{0,4}(感觉|看法)|喜欢我吗|爱我吗|想我吗"),
    ("advice", r"怎么办|怎么做|该怎么|如何|下一步|建议|怎么才能"),
    ("outcome", r"能不能|可不可以|会不会|是否|能否|会否|有没有机会|能.{0,18}吗|会.{0,18}吗|可以.{0,18}吗|成功吗|通过吗|抢得到"),
    ("trend", r"发展|走向|趋势|接下来|未来|什么时候|多久"),
)


@dataclass(frozen=True)
class ReadingIntent:
    domain: str
    intent: str

    @property
    def guidance(self) -> str:
        return DOMAIN_GUIDANCE[self.domain] + "\n" + INTENT_GUIDANCE[self.intent]


def _domain(question: str) -> str:
    scores = {domain: sum(len(word) ** 2 for word in words if word in question)
              for domain, words in DOMAINS.items()}
    # 明确提到消费者抢购时优先，不把裸词“补货”强行归类。
    if any(word in question for word in ("抢到补货", "抢补货", "蹲补货")):
        return "shopping"
    best = max(scores, key=scores.get)
    winners = [key for key, score in scores.items() if score == scores[best]]
    return best if scores[best] > 0 and len(winners) == 1 else "general"


def classify(question: str, original_question: str = "") -> ReadingIntent:
    """只在缺少领域线索的简短追问中继承原问题，明确换题则按当前问题。"""
    question = (question or "").strip()
    domain = _domain(question)
    if domain == "general" and original_question and len(question) <= 18 and re.match(
            r"^(那|所以|然后|接下来|下一步|还有|这件事|具体|我该怎么办|怎么办|明天呢)", question):
        domain = _domain(original_question)
    intent = next((key for key, pattern in INTENT_PATTERNS if re.search(pattern, question)), "reflection")
    return ReadingIntent(domain, intent)


def resolve(payload) -> ReadingIntent:
    """首次解读从真实结构化问题读取；追问以用户最新消息为准。"""
    last = payload.messages[-1].content
    context = payload.context
    if context and last.startswith("【本次抽牌结果】"):
        return classify(context.originalQuestion or context.question)
    return classify(last, (context.originalQuestion or context.question) if context else "")
