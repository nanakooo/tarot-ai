"""牌语 · 塔罗知识库检索层。

职责：按本次抽到的牌，从 SQL 知识库查出释义，拼成一段 system 消息注入模型上下文。
设计原则：知识库是「增强」，绝不能成为单点故障 —— 任何配置缺失、驱动未装、
连接失败、表不存在、查询异常，都只会让本模块返回空字符串，主链路照常解读。

支持两种驱动（由环境变量决定，见 deploy/.env.example）：
  mysql  —— 服务器 MySQL / MariaDB（PyMySQL，宝塔面板常见）
  sqlite —— 随包发布的只读兜底库 preview_app/data/tarot_kb.db
  off    —— 完全关闭（KB_DRIVER=off）

前端只需在 /api/llm/chat 的请求体里多带一个 context：
  {"deck":"tarot","question":"...","cards":[{"id":"major-0","name":"愚者","isReversed":false,"position":"过去"}]}
注意：唯一键用 card.id（如 minor-cups-3），不能用 num —— 小阿卡纳四个花色的 num 会重复。
"""

import os
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_SQLITE = BASE_DIR / "data" / "tarot_kb.db"

MAX_CHARS = int(os.getenv("KB_MAX_CHARS", "3000"))
TIMEOUT = float(os.getenv("KB_TIMEOUT", "2"))
PROBE_TIMEOUT = 0.8

# 从问题里猜一个场景，用来查 card_topics；猜不出就用 general。
# 注意：数据表里的主题名是 career/wealth（见 card_topics.xlsx），
# 检测器输出的是 work/money，查询时要做一层别名映射，否则场景补充永远查不到。
TOPIC_RULES = (
    ("love", ("感情", "恋爱", "关系", "喜欢", "伴侣", "前任", "暧昧", "婚姻", "复合")),
    ("work", ("工作", "职业", "跳槽", "项目", "同事", "老板", "面试", "事业", "升职")),
    ("money", ("钱", "财务", "投资", "收入", "开销", "买房", "买车")),
    ("choice", ("要不要", "该不该", "选择", "决定", "取舍", "接不接", "选哪")),
    ("health", ("身体", "健康", "生病", "睡眠", "太累", "状态差")),
)
TOPIC_ALIAS = {"work": "career", "money": "wealth"}

# 注入文本里给模型看的场景名，用中文比 work/money 这种内部键更好读
TOPIC_LABEL = {
    "love": "感情", "work": "工作", "career": "工作", "money": "金钱",
    "wealth": "金钱", "choice": "选择", "health": "身体",
}

# 上面的规则只认「感情／恋爱／关系」这类显式字眼，但真实问法往往一个都不含：
# 「他对我是什么感觉」「我们还有可能吗」「他在想什么」。这些一律落到 general，
# 感情场景的资料就查不出来。所以补一层只在「猜不出任何主题」时才生效的兜底。
# 放在兜底而不是主规则里，是为了不抢占工作／金钱／健康类问题。
LOVE_HINTS = (
    "他", "她", "我们", "对方", "表白", "分手", "在一起", "追",
    "心里", "在意", "主动", "回消息", "约", "见面", "聊天", "感觉",
    "想他", "想她", "暧昧", "异地",
)

_lock = threading.Lock()
_cache: dict[str, Any] = {"at": 0.0, "value": None}


def _mysql_config(connect_timeout: float = TIMEOUT) -> dict[str, Any]:
    return {
        "host": os.getenv("KB_MYSQL_HOST", "127.0.0.1"),
        "port": int(os.getenv("KB_MYSQL_PORT", "3306")),
        "user": os.getenv("KB_MYSQL_USER", ""),
        "password": os.getenv("KB_MYSQL_PASSWORD", ""),
        "database": os.getenv("KB_MYSQL_DB", "shike_tarot_kb"),
        "charset": "utf8mb4",
        "connect_timeout": max(1, int(connect_timeout)),
    }


def pick_driver() -> str:
    explicit = os.getenv("KB_DRIVER", "auto").strip().lower()
    if explicit in ("off", "none", "0", "false"):
        return "off"
    if explicit in ("mysql", "sqlite"):
        return explicit
    # auto：填了 MySQL 账号密码就走 MySQL，否则退回随包的 SQLite 兜底库
    if os.getenv("KB_MYSQL_USER") and os.getenv("KB_MYSQL_PASSWORD"):
        return "mysql"
    return "sqlite" if DEFAULT_SQLITE.is_file() else "off"


def _connect(driver: str, connect_timeout: float = TIMEOUT):
    if driver == "mysql":
        import pymysql  # 延迟导入：未装驱动时也不会影响主服务启动
        return pymysql.connect(**_mysql_config(connect_timeout))
    return sqlite3.connect(str(DEFAULT_SQLITE), timeout=connect_timeout)


def _fetch(driver: str, sql: str, params: list[Any], connect_timeout: float = TIMEOUT):
    conn = _connect(driver, connect_timeout)
    try:
        cur = conn.cursor()
        cur.execute(sql, params)
        rows = cur.fetchall()
        cur.close()
        return rows
    finally:
        conn.close()


def _ph(driver: str) -> str:
    return "%s" if driver == "mysql" else "?"


def _marks(driver: str, count: int) -> str:
    return ",".join([_ph(driver)] * count)


def detect_topic(question: str) -> str:
    text = str(question or "")
    for topic, words in TOPIC_RULES:
        if any(word in text for word in words):
            return topic
    # 一条主规则都没命中，再看是不是感情类问法（避免和上面抢工作／金钱／健康）
    if any(word in text for word in LOVE_HINTS):
        return "love"
    return "general"


def _clean(value: Any) -> str:
    return str(value or "").strip()


def build_knowledge_block(context: Any) -> str:
    """返回要插入 messages 的 system 文本；任何异常都返回空字符串。"""
    driver = pick_driver()
    if driver == "off" or not isinstance(context, dict):
        return ""

    raw_cards = context.get("cards")
    cards = [c for c in (raw_cards if isinstance(raw_cards, list) else []) if isinstance(c, dict)][:3]
    ids = [_clean(c.get("id")) for c in cards]
    ids = [i for i in ids if i]
    if not ids:
        return ""

    deck = _clean(context.get("deck")) or "tarot"
    topic = detect_topic(context.get("question"))
    topic_alias = TOPIC_ALIAS.get(topic, topic)
    ph, marks = _ph(driver), _marks(driver, len(ids))

    try:
        card_rows = _fetch(
            driver,
            f"""SELECT card_id, name_cn, keywords, upright, reversed,
                       element, astrology, imagery, advice
                FROM cards WHERE deck={ph} AND card_id IN ({marks})""",
            [deck, *ids],
        )
        topic_rows = _fetch(
            driver,
            f"""SELECT card_id, topic, meaning FROM card_topics
                WHERE deck={ph} AND card_id IN ({marks}) AND topic IN ({ph}, {ph}, 'general')""",
            [deck, *ids, topic, topic_alias],
        )
        combo_rows = _fetch(
            driver,
            f"""SELECT card_a, card_b, meaning FROM card_combos
                WHERE deck={ph} AND card_a IN ({marks}) AND card_b IN ({marks}) LIMIT 6""",
            [deck, *ids, *ids],
        )
        note_rows = _fetch(
            driver,
            f"SELECT title, body FROM kb_notes WHERE scope IN ({ph}, 'global') ORDER BY id LIMIT 4",
            [deck],
        )
        with _lock:
            _cache.update({"at": time.time(), "value": {
                "driver": driver, "available": True, "cards": len(card_rows), "error": "",
            }})
    except Exception as exc:  # 连接失败 / 表不存在 / 驱动缺失 / SQL 出错，一律静默降级
        with _lock:
            _cache.update({"at": time.time(), "value": {
                "driver": driver, "available": False, "cards": 0, "error": str(exc)[:120],
            }})
        return ""

    by_id = {row[0]: row for row in card_rows}
    name_of = {cid: (_clean(row[1]) or cid) for cid, row in by_id.items()}
    topics_by_id: dict[str, list[tuple[str, str]]] = {}
    for _cid, _topic, meaning in topic_rows:
        if _clean(meaning):
            # 保留这一行自己的 topic：general 行不要被标成「场景补充（work）」
            topics_by_id.setdefault(_cid, []).append((_clean(_topic), _clean(meaning)))

    lines = [
        "【牌语知识库 · 本次检索】",
        "以下资料由系统按本次抽到的牌精确查出，仅供解读时参考。牌面事实一律以【本次抽牌结果】为准；"
        "资料与牌面冲突时以牌面为准；不要编造资料里没有的传统出处。",
    ]

    for card in cards:
        row = by_id.get(_clean(card.get("id")))
        if not row:
            continue
        _, name_cn, keywords, upright, reversed_text, element, astrology, imagery, advice = row
        reversed_card = bool(card.get("isReversed")) and bool(_clean(reversed_text))
        orientation = "逆位" if reversed_card else "正位"
        position = _clean(card.get("position")) or "本次位置"
        lines.append("")
        lines.append(f"· {_clean(name_cn) or _clean(card.get('name'))}（{position} · {orientation}）")
        main_meaning = _clean(reversed_text) if reversed_card else _clean(upright)
        if main_meaning:
            lines.append(f"  {orientation}释义：{main_meaning}")
        if _clean(keywords):
            lines.append(f"  关键词：{_clean(keywords)}")
        extra = " / ".join(x for x in (_clean(element), _clean(astrology)) if x)
        if extra:
            lines.append(f"  对应：{extra}")
        if _clean(imagery):
            lines.append(f"  画面提示：{_clean(imagery)}")
        if _clean(advice):
            lines.append(f"  提醒：{_clean(advice)}")
        for row_topic, meaning in topics_by_id.get(_clean(card.get("id")), [])[:2]:
            label = "通用补充" if row_topic == "general" else (
                f"场景补充（{TOPIC_LABEL.get(row_topic, row_topic)}）"
            )
            lines.append(f"  {label}：{meaning}")

    for card_a, card_b, meaning in combo_rows:
        if _clean(meaning) and card_a != card_b:
            # 组合行用牌名而不是 card_id，模型读到 major-13 这种内部编号没有意义
            lines.append(
                f"· 组合提示：{name_of.get(card_a, card_a)} + {name_of.get(card_b, card_b)} → {_clean(meaning)}"
            )

    for title, body in note_rows:
        if _clean(body):
            lines.append(f"· 解牌原则 · {_clean(title)}：{_clean(body)}")

    if len(lines) <= 2:  # 一条资料都没查到，就不注入，避免空段落干扰提示词
        return ""

    text = "\n".join(lines)
    if len(text) > MAX_CHARS:
        text = text[:MAX_CHARS] + "\n（资料较长，已截断）"
    return text


def status() -> dict[str, Any]:
    """给 /api/health 用；60 秒内复用缓存，探测超时 0.8s，不拖慢健康检查。"""
    with _lock:
        cached = _cache.get("value")
        if cached and time.time() - _cache["at"] < 60:
            return dict(cached)

    driver = pick_driver()
    value: dict[str, Any] = {"driver": driver, "available": False, "cards": 0, "error": ""}
    if driver != "off":
        try:
            rows = _fetch(driver, "SELECT COUNT(*) FROM cards", [], PROBE_TIMEOUT)
            value["available"] = True
            value["cards"] = int(rows[0][0])
        except Exception as exc:
            value["error"] = str(exc)[:120]
    with _lock:
        _cache.update({"at": time.time(), "value": value})
    return dict(value)
