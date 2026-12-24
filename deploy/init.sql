-- ============================================================
-- 牌语 · 塔罗知识库初始化脚本（初学者友好版）
-- 对应代码：agent/app/knowledge.py 里的四条 SQL 查询
--
-- 数据模式一句话：牌是 key，牌意是 content。
--   一张牌 = cards 表里的一行
--   牌的"身份证"是 card_id（如 major-0 = 愚者），不是牌名也不是编号
--
-- 用法（三选一）：
--   1) 本地 MySQL：  mysql -u root -p < init.sql
--   2) 已建好的库：  mysql -u 用户 -p 库名 < init.sql
--   3) Docker：把本文件像 kb_schema_seed.sql 一样挂到
--      /docker-entrypoint-initdb.d/ 即可（仅空数据卷首次启动时执行）
--
-- ⚠️ 重要：下面两行会让脚本新建并切到 shike_tarot_kb 库。
--    如果你已经在 Navicat / 命令行里选中了自己的库（如 tarot-knowledge）再执行，
--    请把这两行删掉或注释掉，表就会建在你当前选中的库里。
--
-- 重复执行是安全的：CREATE TABLE IF NOT EXISTS + INSERT IGNORE，
-- 不会覆盖你后来手工补充的内容。
-- ============================================================

SET NAMES utf8mb4;

-- 1. 建库（字符集必须 utf8mb4，否则中文和表情存进去会变问号）
--    已有目标库的话，删掉这两行即可。
CREATE DATABASE IF NOT EXISTS shike_tarot_kb
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE shike_tarot_kb;

-- ------------------------------------------------------------
-- 表 1：cards —— 牌的主表（key → content 的核心）
--   card_id  ：牌的唯一 key，必须和前端 decks.js 里的 card.id 一致
--              大阿卡纳：major-0 ~ major-21（愚者 → 世界）
--              小阿卡纳：minor-权杖wands/圣杯cups/宝剑swords/星币pentacles + -A/-2.../-K
--              雷诺曼：len-1 ~ len-36
--   upright  ：正位牌意（content）
--   reversed ：逆位牌意（content），没有逆位的牌填空字符串
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cards (
  deck       VARCHAR(16)  NOT NULL DEFAULT 'tarot',  -- 牌种：tarot / lenormand
  card_id    VARCHAR(64)  NOT NULL,                   -- 牌唯一 key
  card_no    INT          NOT NULL DEFAULT 0,        -- 牌图编号（塔罗 1-78，对照 t01.webp）
  num        VARCHAR(16)  DEFAULT '',                -- 牌面数字（小阿卡纳四花色会重复，别当 key 用）
  name_cn    VARCHAR(64)  DEFAULT '',                -- 中文牌名
  name_en    VARCHAR(96)  DEFAULT '',                -- 英文牌名
  arcana     VARCHAR(32)  DEFAULT '',                -- 大阿卡纳 / 小阿卡纳
  suit       VARCHAR(32)  DEFAULT '',                -- 花色：权杖/圣杯/宝剑/星币（大阿卡纳为空）
  keywords   TEXT,                                    -- 关键词
  upright    TEXT,                                    -- 正位牌意 ★ content
  reversed   TEXT,                                    -- 逆位牌意 ★ content
  element    VARCHAR(32)  DEFAULT '',                -- 元素（火/水/风/土）
  astrology  VARCHAR(64)  DEFAULT '',                -- 占星对应
  imagery    TEXT,                                    -- 画面描述
  advice     TEXT,                                    -- 行动建议
  PRIMARY KEY (deck, card_id),
  KEY idx_card_no (deck, card_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 表 2：card_topics —— 同一张牌在不同问题下的补充牌意
--   topic 可选：love(感情) / work(工作) / money(金钱) / choice(抉择) / health(健康) / general(通用)
--   knowledge.py 会按用户问题自动猜 topic（猜不到就用 general）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS card_topics (
  deck     VARCHAR(16) NOT NULL,
  card_id  VARCHAR(64) NOT NULL,
  topic    VARCHAR(32) NOT NULL,
  meaning  TEXT,
  PRIMARY KEY (deck, card_id, topic)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 表 3：card_combos —— 两张牌组合的联动牌意（可选）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS card_combos (
  deck     VARCHAR(16) NOT NULL,
  card_a   VARCHAR(64) NOT NULL,
  card_b   VARCHAR(64) NOT NULL,
  meaning  TEXT,
  PRIMARY KEY (deck, card_a, card_b)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 表 4：kb_notes —— 通用解牌原则（注入每一轮提示词）
--   scope：global(所有牌种) / tarot / lenormand
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS kb_notes (
  id      INT NOT NULL AUTO_INCREMENT,
  scope   VARCHAR(16)  NOT NULL DEFAULT 'global',
  title   VARCHAR(128) DEFAULT '',
  body    TEXT,
  PRIMARY KEY (id),
  KEY idx_scope (scope)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ============================================================
-- 知识示例：照这个格式往里加就行
-- ============================================================

-- 示例 1：一张大阿卡纳牌（愚人）
INSERT IGNORE INTO cards
  (deck, card_id, card_no, num, name_cn, name_en, arcana, suit, keywords, upright, reversed, element, astrology, imagery, advice)
VALUES
  ('tarot', 'major-0', 1, '0', '愚者', 'The Fool', '大阿卡纳', '',
   '新的开始、轻装上阵、愿意冒险',
   '一段旅程的起点。手里资源其实够了，缺的只是迈出去的那一步。',
   '鲁莽、犹豫、逃避责任。提醒先想清楚再行动，别用"随性"掩盖没准备。',
   '风', '天王星',
   '悬崖边的年轻人，脚边小狗在叫，肩上包袱不大。',
   '可以小步试错，但别把重要的承诺也说得很轻。');

-- 示例 2：一张小阿卡纳牌（注意 card_id 的写法，num 不是 key）
INSERT IGNORE INTO cards
  (deck, card_id, card_no, num, name_cn, name_en, arcana, suit, keywords, upright, reversed)
VALUES
  ('tarot', 'minor-cups-5', 41, '5', '圣杯五', 'Five of Cups', '小阿卡纳', '圣杯',
   '遗憾、盯着失去的、忽略还拥有的',
   '为打翻的杯子难过很正常，但身后还有两个立着的杯子。',
   '慢慢从遗憾里缓过来，开始看见还剩下的部分。');

-- 示例 3：分场景牌意——恋人牌在感情问题下的补充说法
INSERT IGNORE INTO card_topics (deck, card_id, topic, meaning) VALUES
  ('tarot', 'major-6', 'love',  '重点不是选谁，而是两边价值观能不能对上，值得把话说开。'),
  ('tarot', 'major-6', 'choice', '先确认自己真正在乎什么，选项自然分出轻重。');

-- 示例 4：组合牌意——愚人 + 死神出现在同一组牌里
INSERT IGNORE INTO card_combos (deck, card_a, card_b, meaning) VALUES
  ('tarot', 'major-0', 'major-13', '旧的阶段结束了才敢真正开始，这个"新"比想象中有分量。');

-- 示例 5：通用解牌原则（每一条都会注入提示词，别写太长）
INSERT IGNORE INTO kb_notes (id, scope, title, body) VALUES
  (1, 'global', '解牌基调', '把牌当成整理思路的镜子，不给绝对结论；多用"看起来""像是在提醒"。'),
  (2, 'tarot',  '逆位怎么处理', '逆位只表示能量还没展开、需要慢一点，不等于坏结果。');

-- 提交事务：Navicat「运行 SQL 文件」勾了 SET AUTOCOMMIT=0 时，
-- 脚本里必须显式 COMMIT，否则连接一断事务就被回滚，表会"建了又消失"。
COMMIT;
