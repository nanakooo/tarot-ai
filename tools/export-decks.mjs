// 从前端牌库导出知识库「种子数据」，生成两份产物：
//   1) knowledge/cards_seed.json  —— 供 build_sqlite_kb.py 生成本地兜底库
//   2) deploy/kb_schema_seed.sql  —— 供服务器 MySQL / 宝塔 phpMyAdmin 一键导入
// 用法（在工作区根目录）：node tools/export-decks.mjs
// 注意：小阿卡纳四个花色的 num 会重复，唯一键用 card.id（如 minor-cups-3）。

import { DECKS } from '../frontend/src/decks.js'
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const seedPath = path.join(root, 'knowledge', 'cards_seed.json')
const sqlPath = path.join(root, 'deploy', 'kb_schema_seed.sql')

const cards = []
for (const deck of ['tarot', 'lenormand']) {
  DECKS[deck].forEach((card, index) => {
    cards.push({
      deck,
      card_id: card.id,
      card_no: index + 1,
      num: String(card.num ?? ''),
      name_cn: card.name,
      name_en: card.en || '',
      arcana: card.arcana || '',
      suit: card.suit || '',
      keywords: card.keywords || '',
      upright: card.upright || '',
      reversed: card.reversed || '',
      element: '',
      astrology: '',
      imagery: '',
      advice: '',
      image: card.image || '',
    })
  })
}

// 示例：同一张牌在不同问题领域的补充释义。用户后续可在 SQL 里继续加行。
const topics = [
  { deck: 'tarot', card_id: 'major-0', topic: 'work', meaning: '工作上更像一个还没定型的新起点，适合先小步试，不必马上把承诺说满。' },
  { deck: 'tarot', card_id: 'major-0', topic: 'love', meaning: '关系里是愿意轻松重新开始的状态，别急着给彼此贴标签。' },
  { deck: 'tarot', card_id: 'major-6', topic: 'love', meaning: '重点不是选谁，而是两边价值观能不能对上，值得把话说开。' },
  { deck: 'tarot', card_id: 'major-6', topic: 'choice', meaning: '这是一张关于取舍的牌：先确认自己真正在乎什么，选项自然分出轻重。' },
  { deck: 'tarot', card_id: 'major-15', topic: 'love', meaning: '多半指一段让人不太自在的依附或惯性，先看见它，不必急着切断。' },
  { deck: 'tarot', card_id: 'major-17', topic: 'general', meaning: '缓慢恢复的希望，适合把节奏放慢、给自己一点余裕。' },
  { deck: 'lenormand', card_id: 'len-22', topic: 'choice', meaning: '眼前确实不止一条路，先把可选项写下来比在脑子里打转有用。' },
  { deck: 'lenormand', card_id: 'len-35', topic: 'work', meaning: '偏稳定与长期积累，适合守住已有的节奏，不宜频繁变动。' },
]

const notes = [
  { id: 1, scope: 'global', title: '解牌基调', body: '把牌当成整理思路的镜子，不给绝对结论；用「看起来」「像是在提醒」这类说法，不用「一定」「注定」。' },
  { id: 2, scope: 'tarot', title: '逆位怎么处理', body: '正逆位以本次抽牌为准，按对应释义结合问题解释，不把正逆位简单等同于好坏。' },
  { id: 3, scope: 'lenormand', title: '雷诺曼的落点', body: '雷诺曼要落在具体的事、人和时间感上，别讲得太抽象；牌与牌相邻时要连起来读。' },
]

fs.mkdirSync(path.dirname(seedPath), { recursive: true })
fs.mkdirSync(path.dirname(sqlPath), { recursive: true })
// 旧导出流程不应抹掉独立生成的易经原典、场景、组合。
const oldSeed = fs.existsSync(seedPath) ? JSON.parse(fs.readFileSync(seedPath, 'utf8')) : {}
const ichingCards = (oldSeed.cards || []).filter(c => c.deck === 'iching')
const ichingTopics = (oldSeed.topics || []).filter(c => c.deck === 'iching')
const ichingNotes = (oldSeed.notes || []).filter(c => c.scope === 'iching')
const ichingCombos = (oldSeed.combos || []).filter(c => c.deck === 'iching')
fs.writeFileSync(seedPath, JSON.stringify({ cards: [...cards, ...ichingCards], topics: [...topics, ...ichingTopics], notes: [...notes, ...ichingNotes], combos: ichingCombos }, null, 2), 'utf8')

const q = (value) => `'${String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "''")}'`
const values = (rows, cols) => rows.map((row) => `(${cols.map((c) => q(row[c])).join(',')})`).join(',\n')

const cardCols = ['deck', 'card_id', 'card_no', 'num', 'name_cn', 'name_en', 'arcana', 'suit', 'keywords', 'upright', 'reversed']
const topicCols = ['deck', 'card_id', 'topic', 'meaning']
const noteCols = ['id', 'scope', 'title', 'body']

const sql = `-- 牌语 · 塔罗知识库（MySQL 建表 + 初始数据）
-- 由 tools/export-decks.mjs 自动生成，请勿手工改本文件；改动请改脚本或直接在数据库里补充。
-- 用法：宝塔 phpMyAdmin 选中目标数据库后「导入」本文件，或
--   mysql -u<用户> -p <库名> < kb_schema_seed.sql
-- 重复导入是安全的：CREATE TABLE IF NOT EXISTS + INSERT IGNORE，不会覆盖你后来补充的内容。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS cards (
  deck       VARCHAR(16)  NOT NULL,
  card_id    VARCHAR(64)  NOT NULL,
  card_no    INT          NOT NULL DEFAULT 0,
  num        VARCHAR(16)  DEFAULT '',
  name_cn    VARCHAR(64)  DEFAULT '',
  name_en    VARCHAR(96)  DEFAULT '',
  arcana     VARCHAR(32)  DEFAULT '',
  suit       VARCHAR(32)  DEFAULT '',
  keywords   TEXT,
  upright    TEXT,
  reversed   TEXT,
  element    VARCHAR(32)  DEFAULT '',
  astrology  VARCHAR(64)  DEFAULT '',
  imagery    TEXT,
  advice     TEXT,
  PRIMARY KEY (deck, card_id),
  KEY idx_card_no (deck, card_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS card_topics (
  deck     VARCHAR(16) NOT NULL,
  card_id  VARCHAR(64) NOT NULL,
  topic    VARCHAR(32) NOT NULL,
  meaning  TEXT,
  PRIMARY KEY (deck, card_id, topic)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS card_combos (
  deck     VARCHAR(16) NOT NULL,
  card_a   VARCHAR(64) NOT NULL,
  card_b   VARCHAR(64) NOT NULL,
  meaning  TEXT,
  PRIMARY KEY (deck, card_a, card_b)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kb_notes (
  id      INT NOT NULL AUTO_INCREMENT,
  scope   VARCHAR(16)  NOT NULL DEFAULT 'global',
  title   VARCHAR(128) DEFAULT '',
  body    TEXT,
  PRIMARY KEY (id),
  KEY idx_scope (scope)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO cards (${cardCols.join(', ')}) VALUES
${values(cards, cardCols)};

INSERT IGNORE INTO card_topics (${topicCols.join(', ')}) VALUES
${values(topics, topicCols)};

INSERT IGNORE INTO kb_notes (${noteCols.join(', ')}) VALUES
${values(notes, noteCols)};
`

fs.writeFileSync(sqlPath, sql, 'utf8')
console.log(`牌数: ${cards.length}（塔罗 ${cards.filter((c) => c.deck === 'tarot').length} / 雷诺曼 ${cards.filter((c) => c.deck === 'lenormand').length}）`)
console.log(`主题释义: ${topics.length} 条 | 通用笔记: ${notes.length} 条`)
console.log(`已生成: ${seedPath}`)
console.log(`已生成: ${sqlPath} (${(fs.statSync(sqlPath).size / 1024).toFixed(1)} KB)`)
