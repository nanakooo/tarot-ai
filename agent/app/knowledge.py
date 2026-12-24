"""一次解读只开一个数据库连接。先按牌组和 ID 查事实，再给每张牌选最相关的场景。"""

from collections import defaultdict
from contextlib import closing
import logging
import os
from pathlib import Path
import sqlite3

from .ranking import best_topic
from .schemas import SpreadContext
from .tarot_profiles import direction_note

BASE_DIR = Path(__file__).resolve().parents[2]
DEFAULT_SQLITE = BASE_DIR / "preview_app/data/tarot_kb.db"
MAX_CHARS = max(0, int(os.getenv("KB_MAX_CHARS", "3000")))
TIMEOUT = float(os.getenv("KB_TIMEOUT", "2"))
logger = logging.getLogger(__name__)


def _mysql_config(connect_timeout: float = TIMEOUT) -> dict:
    return {
        "host": os.getenv("KB_MYSQL_HOST", "127.0.0.1"),
        "port": int(os.getenv("KB_MYSQL_PORT", "3306")),
        "user": os.getenv("KB_MYSQL_USER", ""),
        "password": os.getenv("KB_MYSQL_PASSWORD", ""),
        "database": os.getenv("KB_MYSQL_DB", "shike_tarot_kb"),
        "read_timeout": connect_timeout,
        "write_timeout": connect_timeout,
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
    # 只读打开可以及时发现挂载路径错误，避免悄悄生成空数据库。
    return sqlite3.connect(DEFAULT_SQLITE.as_uri() + "?mode=ro", uri=True, timeout=connect_timeout)


def lookup(driver: str, context: SpreadContext) -> str:
    """SQL 只动态生成占位符。牌名、牌组和 ID 都用参数传入。"""
    deck = context.deck
    ids = [card.id for card in context.cards]
    ph = "%s" if driver == "mysql" else "?"
    marks = ",".join([ph] * len(ids))
    scope = f"deck={ph} AND card_id IN ({marks})"
    with closing(_connect(driver)) as conn, closing(conn.cursor()) as cur:
        cur.execute(f"SELECT card_id, name_cn, upright, reversed, advice, element, imagery FROM cards WHERE {scope}",
                    [deck, *ids])
        cards = {row[0]: row[1:] for row in cur.fetchall()}
        if not cards:
            return ""

        cur.execute(f"SELECT card_id, topic, meaning FROM card_topics WHERE {scope} ORDER BY topic",
                    [deck, *ids])
        topics = defaultdict(list)
        for card_id, topic, meaning in cur.fetchall():
            if meaning:
                topics[card_id].append((topic, meaning))

        cur.execute(f"""SELECT card_a, card_b, meaning FROM card_combos
                        WHERE deck={ph} AND card_a IN ({marks}) AND card_b IN ({marks})
                        ORDER BY card_a, card_b LIMIT 6""", [deck, *ids, *ids])
        combos = cur.fetchall()
        cur.execute(f"SELECT body FROM kb_notes WHERE scope IN ({ph}, 'global') ORDER BY CASE WHEN scope = 'global' THEN 1 ELSE 0 END, id LIMIT 4", [deck])
        notes = cur.fetchall()

    # 先放所有牌的核心信息，再放场景、组合和原则，避免第一张牌用光预算。
    facts, depth, visuals, extras = [], [], [], []
    for card in context.cards:
        if card.id not in cards:
            continue
        name, upright, reverse, advice, element, imagery = cards[card.id]
        orientation = ""
        meaning = upright
        if deck == "tarot":
            orientation = "逆位" if card.isReversed else "正位"
            if card.isReversed:
                meaning = reverse  # 缺失逆位释义时，不能拿正位含义顶替。
        facts.append(f"{name}{orientation}：{meaning or '无对应释义'}")
        # 专业补充与旧数据库解耦，SQLite 和 MySQL 都可以使用，始终按当前方向选择。
        professional = direction_note(card.id, card.isReversed) if deck == "tarot" else ""
        if professional:
            depth.append(f"{name}{orientation} · 深度解读：{professional}")
        # 牌面意象和元素已有可靠的本地词条；优先提供这些依据，而非增加大量泛化建议。
        visual = "；".join(part for part in (
            f"卦象与画面：{imagery}" if deck == "iching" and imagery else f"牌面意象：{imagery}" if imagery else "",
            f"元素：{element}" if deck == "tarot" and element else "",
        ) if part)
        if visual:
            visuals.append(f"{name} · {visual}")
        topic = best_topic(context.question, topics[card.id], context.originalQuestion)
        if topic:
            # 主题资料目前不区分正逆位，避免模型把通用建议当成本次逆位的确定释义。
            extras.append(f"{name} · 通用场景参考（以实际方向为准）：{topic}")
        if advice:
            # 旧 advice 未区分方向，只作为正位或雷诺曼补充；逆位优先用专业方向解释。
            if deck != "tarot" or not card.isReversed:
                extras.append(f"{name}提醒：{advice}")

    for first, second, text in combos:
        if first != second and first in cards and second in cards and text:
            extras.append(f"{cards[first][0]}与{cards[second][0]}：{text}")
    extras.extend(body for (body,) in notes if body)

    # 按整行裁剪，避免只留下半句建议。
    lines = []
    remaining = MAX_CHARS
    for line in facts + depth + visuals + extras:
        if len(line) <= remaining:
            lines.append(line)
            remaining -= len(line) + 1
    return "\n".join(lines)


def build_knowledge_block(context: SpreadContext | None) -> str:
    """MySQL 故障时尝试随包的 SQLite。两者都不可用时仍能用前端牌面解读。"""
    driver = pick_driver()
    if driver == "off" or not context or not context.cards:
        return ""
    for source in (["mysql", "sqlite"] if driver == "mysql" else ["sqlite"]):
        try:
            result = lookup(source, context)
            # 已有 MySQL 卷尚未导入易经时，使用随镜像发布的完整 SQLite。
            if result or context.deck != 'iching' or source != 'mysql':
                return result
        except Exception as exc:
            logger.warning("知识库 %s 查询失败 (%s)", source, type(exc).__name__)
    return ""


def status() -> dict:
    """报告首选数据库的实际总牌数，避免把上次抽牌的张数当成库容量。"""
    driver = pick_driver()
    if driver == "off":
        return {"driver": driver, "available": False, "cards": 0}
    try:
        with closing(_connect(driver, 1)) as conn, closing(conn.cursor()) as cur:
            cur.execute("SELECT COUNT(*) FROM cards")
            total = cur.fetchone()[0]
            return {"driver": driver, "available": total > 0, "cards": total}
    except Exception as exc:
        return {"driver": driver, "available": False, "cards": 0, "error": type(exc).__name__}
