"""小知识库的本地稀疏向量检索。只在已抽到的牌中选场景，不需要调用模型。"""

import math
import re
from collections import Counter
from functools import lru_cache
from .intent import classify

# 主题名是数据库里的值。给短文本补上常见问法，让“跳槽”也能匹配“工作”。
HINTS = {
    "work": "工作 事业 职业 面试 跳槽 同事 老板 领导 晋升 升职 项目 辞职 入职 加班",
    "love": "感情 恋爱 喜欢 暧昧 伴侣 前任 复合 分手 表白 婚姻 在一起 他对我 她对我 回消息",
    "money": "金钱 财务 收入 投资 开销 买房 存钱 理财 工资 预算 负债 攒钱",
    "health": "健康 睡眠 身体 疲劳 生病 失眠 休息 太累",
    "choice": "选择 取舍 决定 二选一 该不该 要不要 选哪 接不接",
}
ALIASES = {"career": "work", "wealth": "money"}
LABELS = {"work": "工作", "love": "感情", "money": "财务", "health": "健康", "choice": "选择", "general": "通用"}


def vector(text: str) -> Counter:
    """把每两个相邻的字当作一个特征。按标点分段，避免把两句话拼成一个词。"""
    counts = Counter()
    for word in re.findall(r"[一-鿿a-z0-9]+", text.lower()):
        counts.update(word[i:i + 2] for i in range(len(word) - 1))
    return counts


@lru_cache(maxsize=512)
def topic_vector(text: str) -> Counter:
    """仅缓存公开知识库词条，不在缓存中保留用户问题。"""
    return vector(text)


def cosine(left: Counter, right: Counter) -> float:
    """余弦相似度用向量长度做归一化，避免长段落仅因字多就排在前面。"""
    dot = sum(count * right[key] for key, count in left.items())
    if not dot:
        return 0.0
    return dot / math.sqrt(sum(x*x for x in left.values()) * sum(x*x for x in right.values()))


def best_topic(question: str, rows: list[tuple[str, str]], original_question: str = "") -> str:
    """一张牌只选一条场景。没有可靠命中时，保留通用释义或直接省略。"""
    domain = classify(question, original_question).domain
    mapped = {"career": "work", "relationship": "love", "health": "health", "finance": "money"}
    # 购物等新场景目前没有逐牌词条，不能为了命中而强行套用财务或事业释义。
    normalized = {ALIASES.get(topic, topic): meaning for topic, meaning in rows}
    if domain in mapped:
        topic = mapped[domain]
        meaning = normalized.get(topic)
        if meaning:
            return f"{LABELS[topic]}参考：{meaning}"
        return normalized.get("general", "")
    if domain != "general":
        return normalized.get("general", "")
    query = vector(question)
    best_score = 0.06
    result = ""
    general = ""
    for topic, meaning in rows:
        topic = ALIASES.get(topic, topic)
        if topic == "general":
            general = meaning
            continue
        hints = HINTS.get(topic, "")
        score = cosine(query, topic_vector(hints + " " + meaning))
        # “要不要跳槽”优先讲职业。明确的领域词比泛泛的选择词更有信息量。
        if any(word in question for word in hints.split()):
            score += 0.2 if topic == "choice" else 0.6
        if score > best_score:
            best_score = score
            result = f"{LABELS.get(topic, topic)}参考：{meaning}"
    # “那下一步呢”没有明确领域词时，沿用原始抽牌问题的主题；明确换题仍优先当前问题。
    if not result and original_question and original_question != question:
        return best_topic(original_question, rows) or general
    return result or general
