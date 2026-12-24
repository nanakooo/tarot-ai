"""原创示范案例库。案例均为虚构教学情境，不是用户历史或占卜实证。

命中同牌组、同牌阵、同顺序、同方向、同领域、同意图且问题相似时，
只选一条示例；否则不附带具体牌义案例，避免模型模仿无关牌面。
"""
from dataclasses import dataclass

from .ranking import cosine, vector, topic_vector


@dataclass(frozen=True)
class Case:
    id: str
    domain: str
    intent: str
    cards: tuple[tuple[str, str], ...]
    questions: tuple[str, ...]
    overview: str
    analysis: str
    action: str
    layout: str = "timeline"
    deck: str = "tarot"

    def example(self) -> str:
        return (f"问题示例：{self.questions[0]}\n"
                f"核心解读：{self.overview}\n"
                f"象征依据：{self.analysis}\n"
                f"行动建议：{self.action}")


def single(id, domain, intent, card_id, orientation, questions, overview, analysis, action, deck="tarot"):
    return Case(id, domain, intent, ((card_id, orientation),), tuple(questions.split("|")),
                overview, analysis, action, deck=deck)


CASES = (
    single("shopping-restock-p8-u", "shopping", "outcome", "minor-pentacles-8", "upright",
           "我能不能抢到补货|能抢到重新上架的商品吗|限量商品抢购能成功吗|蹲补货有机会吗",
           "这张牌更支持有准备的尝试，而非靠运气。能否买到仍取决于实际库存和竞争。",
           "工匠反复打磨星币的画面呼应熟练操作：先把自己能控制的环节做到位。",
           "开启官方补货提醒；提前确认款式、地址和支付方式。"),
    single("shopping-restock-p8-r", "shopping", "outcome", "minor-pentacles-8", "reversed",
           "我能不能抢到补货|抢补货会成功吗|限量商品能抢到吗",
           "牌面提醒你留意准备中的漏洞：太紧张或反复检查细节，反而可能影响下单。",
           "逆位的工匠主题并非失败定论，而是熟练度与效率可能没有配合好；库存仍不明。",
           "只检查一次账号、规格及付款入口；设置通知后正常等待，不必持续刷新。"),
    single("shopping-delivery-w8-u", "shopping", "outcome", "minor-wands-8", "upright",
           "我的快递今天能到吗|快递会不会到货|包裹能不能送到",
           "牌面象征信息和行动的流动，但不提供真实到货时间。",
           "飞行的权杖适合联系运输与消息交接；实际进度要看承运方记录。",
           "查看官方物流状态；若有异常或长时间停滞，联系承运方核实。"),
    single("shopping-budget-p4-u", "shopping", "choice", "minor-pentacles-4", "upright",
           "我要不要买这个限量商品|购物要不要下单|限量商品值不值得买",
           "它邀请你先保护真正重要的资源，再决定这件商品是否值得占用预算。",
           "星币被牢牢握住，既代表安全感，也提醒不能只因稀缺而紧抓不放。",
           "写下购买上限及真实用途；等冲动降下来再做决定。"),
    single("career-interview-w6-u", "career", "outcome", "minor-wands-6", "upright",
           "这次面试能通过吗|面试会不会成功|能不能拿到录用",
           "牌面侧重让成果被看见，适合主动展示实力；录用仍由岗位匹配和招聘流程决定。",
           "骑手受到众人注视的画面对应展示与认可，不代表面试官已经认可你。",
           "整理两个有量化成果的项目例子；准备一个针对岗位的问题。"),
    single("career-interview-s9-r", "career", "outcome", "minor-swords-9", "reversed",
           "面试能通过吗|面试会不会成功|能不能顺利面试",
           "牌面更适合关注紧张如何缓解，而非判断面试输赢。",
           "逆位可象征逐步走出反复担忧，也可能尚未摆脱压力；把想象与实际反馈分开。",
           "模拟一轮面试并记录卡住的问题；结束后按实际反馈复盘。"),
    single("career-change-fool-r", "career", "choice", "major-0", "reversed",
           "要不要跳槽|该不该辞职|要不要换工作",
           "先别急着把离开当作唯一答案。牌面更适合提醒你辨别谨慎和因害怕而停滞。",
           "悬崖边的旅人逆位可以反映未看清条件或暂时缺乏准备，并非不能换工作。",
           "列出离职条件、现金流与已有机会；先验证两个具体招聘岗位。"),
    single("career-burnout-w10-u", "career", "advice", "minor-wands-10", "upright",
           "工作太累了该怎么办|工作任务太多怎么办|如何面对加班",
           "眼下最值得做的不是更努力，而是看看哪些责任可以重新分配。",
           "抱着大量权杖前进的人物象征负担集中；即使接近目标，也需要保留持续工作的空间。",
           "将任务按截止时间和责任人列出；与负责人商量延后或分工一项。"),
    single("study-exam-p8-u", "study", "outcome", "minor-pentacles-8", "upright",
           "考试能通过吗|考研能不能成功|复习之后考试会通过吗",
           "牌面强调稳定练习有价值，却不能预告考试分数或录取结果。",
           "重复制作星币的过程对应技能通过反馈逐渐形成，与临时碰运气不同。",
           "做一次限时练习；按错题类型安排下次复习。"),
    single("study-revision-s4-u", "study", "advice", "minor-swords-4", "upright",
           "考试前该怎么复习|复习太累怎么办|考试前如何准备",
           "先让复习有清晰的停顿和顺序，不必用持续紧绷换取安全感。",
           "静止休整的画面提示暂停输入，留下整理已有知识的空间。",
           "划分复习时段并安排正常休息；最后核对最容易遗忘的内容。"),
    single("relationship-reconcile-c6-u", "relationship", "outcome", "minor-cups-6", "upright",
           "我和前任能不能复合|前任会不会回来|感情能复合吗",
           "它让人想到旧日熟悉感，但怀念一段关系与双方愿意复合是两回事。",
           "分享花杯的画面呼应回忆与安全感，不能证实对方仍有相同感受。",
           "先想清当初分开的原因是否有实际变化；观察对方明确且持续的沟通。"),
    single("relationship-feelings-c2-u", "relationship", "feelings", "minor-cups-2", "upright",
           "他喜欢我吗|她喜欢我吗|对我是什么看法",
           "这张牌适合观察互动是否双向，但不能用来确认对方内心。",
           "两人相向举杯呈现互相回应的主题，重点是实际的倾听、尊重和投入。",
           "观察对方是否主动安排相处、回应你的需要；合适时直接交流。"),
    single("relationship-feelings-moon-u", "relationship", "feelings", "major-18", "upright",
           "他喜欢我吗|他对我什么想法|她喜欢我吗",
           "目前也许更值得分清你知道什么、担心什么，而不是从不确定中寻找一个定论。",
           "月光下的道路象征有限的可见信息，情绪与期待可能改变观察角度，但不是隐瞒证据。",
           "把实际发生的交流和自己的推测分别写下来；不要用猜测质问对方。"),
    single("relationship-breakup-d3-u", "relationship", "reason", "minor-swords-3", "upright",
           "为什么会分手|感情为什么变淡|为什么这段感情让我难过",
           "牌面提示可以从失望、未被满足的期待和沟通中的伤痛入手，而非认定单一原因。",
           "刺穿心形的宝剑让感受被看见，也提醒事实与期望可能发生冲突。",
           "写下最具体的一次冲突与当时的需要；如果安全且双方愿意，再沟通这些感受。"),
    single("relationship-boundary-lovers-r", "relationship", "choice", "major-6", "reversed",
           "要不要接受他的表白|要不要继续这段感情|要不要和伴侣在一起",
           "牌面邀请你先检查双方的价值、期待与边界是否一致，不必急着给出承诺。",
           "逆位恋人的问题可能在于选择与内心需求不一致，而不是一定不相爱。",
           "明确自己不能接受的三件事；用一次坦诚沟通了解双方期待。"),
    single("relationship-contact-w8-r", "relationship", "outcome", "minor-wands-8", "reversed",
           "他会不会主动联系我|前任会不会回消息|他能不能回复我",
           "牌面更像提醒沟通节奏可能不一致，不能据此得知他会何时联系。",
           "权杖原本象征流动，逆位可引申为节奏过快、停顿或信息尚不明确。",
           "给沟通留出合理空间；有确切事情时发送一条清晰信息，不连续催促。"),
    single("social-friends-c3-u", "social", "advice", "minor-cups-3", "upright",
           "和朋友该怎么相处|友情该怎么维护|如何改善人际关系",
           "可以从轻松、双方都愿意参与的相处开始，不必用付出换取归属。",
           "三人举杯象征共同参与与支持，重点是互相享受而非单方面维护。",
           "约一次双方感兴趣的活动；留意自己是否也有被支持的感觉。"),
    single("social-conflict-w5-r", "social", "reason", "minor-wands-5", "reversed",
           "为什么朋友不愿意和我交流|室友为什么闹矛盾|人际关系为什么紧张",
           "牌面可以提示分歧没有被直接讨论，也可能只是彼此在减少争执。",
           "逆位竞争主题让人检查回避冲突与重新协作的区别，不能确认对方动机。",
           "找一个平静的时机，用一件具体事件表达感受，而不是贴标签。"),
    single("growth-confusion-hermit-u", "growth", "advice", "major-9", "upright",
           "最近迷茫怎么办|人生方向该怎么找|自我成长该怎么做",
           "你未必需要立刻找到完整答案。先减少外界期待，辨认自己真正想解决的一个问题。",
           "隐士的灯能照见有限距离，这个象征适合小范围、逐步澄清目标。",
           "留出十五分钟写下目前最在意的事；选一个本周能试的小行动。"),
    single("growth-hope-star-r", "growth", "reflection", "major-17", "reversed",
           "我最近感觉很迷茫|我对人生方向没有信心|自我成长遇到瓶颈",
           "你可以先承认希望感可能在起伏，不必因为尚未看见成果而否定之前的努力。",
           "逆位星星可以提示重新定义希望，或需要更贴近当下资源的目标。",
           "记下今天已经完成的一件小事；将下一步缩小到可实践的程度。"),
    single("health-rest-s4-u", "health", "advice", "minor-swords-4", "upright",
           "最近失眠怎么办|睡眠不好该怎么办|健康方面该怎么做",
           "牌面仅适合作为自我照顾的提醒，不能说明失眠原因或提供诊断。",
           "休整的图像提醒留意生活节奏和休息需要；真实症状应以医学评估为准。",
           "记录睡眠困扰及持续时间；若影响生活或持续存在，咨询医疗专业人员。"),
    single("finance-budget-p2-u", "finance", "advice", "minor-pentacles-2", "upright",
           "财务该怎么规划|收入不稳定该怎么办|怎么做好财务安排",
           "它适合提醒你看清并协调多项现实支出，而不能预测收入或收益。",
           "人物同时维持两枚星币的平衡，可作为资源分配与弹性的象征。",
           "列出固定开支及实际收入；重大财务决策以真实数据和专业意见为准。"),
    single("inventory-purchase-p7-u", "inventory", "outcome", "minor-pentacles-7", "upright",
           "供应商能不能按时给店铺补货|库存能否补齐|采购会不会成功",
           "牌面反映投入后的观察和评估，不能确认供应商库存或交付。",
           "栽培者停下审视已投入的成果，适合检查等待与继续协调之间的关系。",
           "核实供应商交货承诺及现有缺货量；准备一个备选方案。"),
    Case("career-spread", "career", "advice",
         (("minor-pentacles-3", "upright"), ("minor-wands-10", "upright"), ("major-14", "upright")),
         ("工作太累该怎么办", "工作负担如何调整"),
         "既有协作和技能是基础，负担集中才是目前值得处理的挑战。",
         "当前处境是协作中的成果；挑战是责任过多；发展建议以调和节奏、重新分工连接两者。",
         "列出可以重新分配的任务，并与团队确认一项具体交接。", "career"),
    Case("relationship-spread", "relationship", "advice",
         (("minor-cups-2", "upright"), ("major-18", "upright"), ("major-11", "upright")),
         ("感情该怎么维护", "这段感情怎么办"),
         "既重视互动，也给未确认的信息留空间；关系是否稳定要看双方行动。",
         "我的感受指向双向回应；对方状态只作为待确认的模糊线索；关系建议强调事实与对等。",
         "把实际互动与推测分开，选择合适时机沟通一个明确期待。", "relationship"),
    Case("general-action-spread", "general", "advice",
         (("major-1", "upright"), ("minor-swords-2", "upright"), ("minor-wands-A", "upright")),
         ("我该怎么做", "下一步怎么办"),
         "先利用手上已具备的资源，再通过一次低成本试验打破犹豫。",
         "资源牌强调技能与工具，阻碍牌是僵持和信息不足，行动牌是尝试；三者共同指向验证而非急着承诺。",
         "选一项风险低的试验，写下完成标准和复盘时间。", "action"),
    Case("study-timeline", "study", "trend",
         (("minor-pentacles-P", "upright"), ("minor-swords-2", "upright"), ("minor-pentacles-8", "upright")),
         ("接下来学业发展怎么样", "未来复习趋势如何"),
         "这个牌阵适合从学习起点、当前卡点和后续练习策略观察过程，不预测考试结果。",
         "过去着重建立目标；现在有取舍或信息不足；未来主题是通过练习改善技能，三张牌从设目标走向验证。",
         "为复习选一个重点，做限时练习并按反馈调整。"),
    single("len-shopping-rider", "shopping", "outcome", "len-1", "none",
           "快递会不会到货|商品会不会有到货消息|快递能到吗",
           "骑士的象征偏向消息和流动，但无法确认物流或通知什么时候到。",
           "它是雷诺曼的消息主题，不区分正逆位；实际到货需核实商家和承运方。",
           "打开官方通知并查看订单物流，必要时询问商家。", deck="lenormand"),
)


def select_case(context, reading, question: str, min_similarity: float = 0.15) -> Case | None:
    """严格匹配牌面后才排序，避免案例泄漏其它牌名。只为相似问题取一条。"""
    if not context or not context.cards or not question:
        return None
    signature = tuple((c.id, "none" if context.deck != "tarot" else
                       "reversed" if c.isReversed else "upright") for c in context.cards)
    qv = vector(question)
    choice, best = None, min_similarity
    for case in CASES:
        if (case.deck != context.deck or case.layout != context.layout or case.cards != signature
                or case.domain != reading.domain or case.intent != reading.intent):
            continue
        score = max(cosine(qv, topic_vector(q)) for q in case.questions)
        if score > best:
            best, choice = score, case
    return choice


def case_prompt(context, reading, question: str) -> str:
    case = select_case(context, reading, question)
    if not case:
        return ""
    return ("以下是同牌面、方向与相似提问的原创示范，仅学习解读方法，不是用户事实；"
            "不得逐字照抄，仍要根据当前问题输出指定 JSON 结构：\n" + case.example())
