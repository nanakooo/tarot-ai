"""用 knowledge/cards_seed.json 生成随包发布的 SQLite 兜底知识库。

产物：preview_app/data/tarot_kb.db
用途：服务器未配置 MySQL（或 MySQL 连不上）时，知识库仍能工作，主链路不受影响。
表结构与 deploy/kb_schema_seed.sql 保持一致，knowledge.py 用同一套 SQL 查询两端。
用法：python tools/build_sqlite_kb.py
"""
import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SEED = ROOT / "knowledge" / "cards_seed.json"
OUT = ROOT / "preview_app" / "data" / "tarot_kb.db"

DDL = """
CREATE TABLE IF NOT EXISTS cards (
  deck TEXT NOT NULL, card_id TEXT NOT NULL, card_no INTEGER NOT NULL DEFAULT 0,
  num TEXT DEFAULT '', name_cn TEXT DEFAULT '', name_en TEXT DEFAULT '',
  arcana TEXT DEFAULT '', suit TEXT DEFAULT '',
  keywords TEXT DEFAULT '', upright TEXT DEFAULT '', reversed TEXT DEFAULT '',
  element TEXT DEFAULT '', astrology TEXT DEFAULT '', imagery TEXT DEFAULT '', advice TEXT DEFAULT '',
  image TEXT DEFAULT '', PRIMARY KEY (deck, card_id)
);
CREATE INDEX IF NOT EXISTS idx_cards_no ON cards(deck, card_no);
CREATE TABLE IF NOT EXISTS card_topics (
  deck TEXT NOT NULL, card_id TEXT NOT NULL, topic TEXT NOT NULL, meaning TEXT DEFAULT '',
  PRIMARY KEY (deck, card_id, topic)
);
CREATE TABLE IF NOT EXISTS card_combos (
  deck TEXT NOT NULL, card_a TEXT NOT NULL, card_b TEXT NOT NULL, meaning TEXT DEFAULT '',
  PRIMARY KEY (deck, card_a, card_b)
);
CREATE TABLE IF NOT EXISTS kb_notes (
  id INTEGER PRIMARY KEY, scope TEXT NOT NULL DEFAULT 'global',
  title TEXT DEFAULT '', body TEXT DEFAULT ''
);
"""


def main() -> None:
    seed = json.loads(SEED.read_text(encoding="utf-8"))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    # 先在同一目录构建临时文件，成功后才替换旧库。生成异常时原库仍可读取。
    temp = OUT.with_suffix(".db.tmp")
    temp.unlink(missing_ok=True)
    conn = sqlite3.connect(temp)
    conn.executescript(DDL)

    conn.executemany(
        """INSERT OR REPLACE INTO cards
           (deck, card_id, card_no, num, name_cn, name_en, arcana, suit,
            keywords, upright, reversed, element, astrology, imagery, advice, image)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        [
            (
                c["deck"], c["card_id"], c["card_no"], c["num"], c["name_cn"], c["name_en"],
                c["arcana"], c["suit"], c["keywords"], c["upright"], c["reversed"],
                c["element"], c["astrology"], c["imagery"], c["advice"], c["image"],
            )
            for c in seed["cards"]
        ],
    )
    conn.executemany(
        "INSERT OR REPLACE INTO card_topics (deck, card_id, topic, meaning) VALUES (?,?,?,?)",
        [(t["deck"], t["card_id"], t["topic"], t["meaning"]) for t in seed["topics"]],
    )
    # 组合提示：早期版本只建了表却从未插入，导致 card_combos 永远是空的
    combos = seed.get("combos") or []
    if combos:
        conn.executemany(
            "INSERT OR REPLACE INTO card_combos (deck, card_a, card_b, meaning) VALUES (?,?,?,?)",
            [(c["deck"], c["card_a"], c["card_b"], c["meaning"]) for c in combos],
        )
    conn.executemany(
        "INSERT OR REPLACE INTO kb_notes (id, scope, title, body) VALUES (?,?,?,?)",
        [(n["id"], n["scope"], n["title"], n["body"]) for n in seed["notes"]],
    )
    conn.commit()
    count = conn.execute("SELECT COUNT(*) FROM cards").fetchone()[0]
    conn.close()
    temp.replace(OUT)
    print(f"SQLite 兜底库已生成: {OUT}")
    print(f"牌数: {count} | 大小: {OUT.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
