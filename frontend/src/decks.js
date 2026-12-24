// 牌库与洗牌：塔罗 78 张、雷诺曼 36 张。
// 牌由用户自己在牌桌上抽：洗牌、抽牌完全在前端完成，结果作为「已知信息」写进发给模型的消息里，
// 后端 /api/llm/chat 接口与模型配置保持不变。

import { ICHING_CARDS } from './ichingCards.js'

export const DECK_INFO = {
  iching: { key: 'iching', name: '易经牌卡', short: '易经', total: 64, subtitle: '周易六十四卦 · 观象明理', hint: '以卦象整理处境、关键与行动，不设正逆位', hasReversed: false },
  tarot: {
    key: 'tarot', name: '塔罗牌', short: '塔罗', total: 78,
    subtitle: '78 张 · 大阿卡纳 22 + 小阿卡纳 56',
    hint: '适合看心境、关系和一段过程里的来龙去脉',
    hasReversed: true,
  },
  lenormand: {
    key: 'lenormand', name: '雷诺曼牌', short: '雷诺曼', total: 36,
    subtitle: '36 张 · 贴近日常的具体讯息',
    hint: '适合问一件具体的事、某个动向或眼前的选择',
    hasReversed: false,
  },
}

const MAJOR = [
  ['0', '愚者', 'The Fool', '新的开始、轻装上阵、愿意冒险', '鲁莽、犹豫、逃避责任'],
  ['1', '魔术师', 'The Magician', '创造力、主动、手上的资源够了', '分心、能力没发挥、话多于行动'],
  ['2', '女祭司', 'The High Priestess', '直觉、静观、先别急着下结论', '忽略内在声音、信息不明、被表象带偏'],
  ['3', '女皇', 'The Empress', '丰盛、滋养、安稳地生长', '过度依赖、停滞、照顾别人多于自己'],
  ['4', '皇帝', 'The Emperor', '秩序、掌控、把责任扛起来', '僵化、专断、事情失控'],
  ['5', '教皇', 'The Hierophant', '学习、传承、有经验可借鉴', '教条、盲从、被规矩绑住'],
  ['6', '恋人', 'The Lovers', '联结、选择、价值观走到一起', '摇摆、错位、难以取舍'],
  ['7', '战车', 'The Chariot', '推进、意志坚定、方向明确', '急躁、方向不明、内耗'],
  ['8', '力量', 'Strength', '耐心、柔和的坚定、自我接纳', '自我怀疑、硬撑、情绪压不住'],
  ['9', '隐士', 'The Hermit', '独处、内省、把节奏慢下来', '孤立、回避、钻牛角尖'],
  ['10', '命运之轮', 'Wheel of Fortune', '转机、节奏变了、顺势而为', '反复、抗拒变化、时机还没到'],
  ['11', '正义', 'Justice', '权衡、责任、把账算清楚', '偏颇、拖延、逃避结论'],
  ['12', '倒吊人', 'The Hanged Man', '换个角度看、暂停、放下执念', '白白消耗、僵住、不甘心'],
  ['13', '死神', 'Death', '结束与转化、和旧阶段告别', '拖着不放、害怕改变'],
  ['14', '节制', 'Temperance', '调和、找到节奏、慢慢来', '失衡、走极端、急于求成'],
  ['15', '恶魔', 'The Devil', '看见束缚、欲望与惯性', '开始松绑、觉察、挣脱'],
  ['16', '塔', 'The Tower', '旧的松动、真相浮现、重建', '被拖延的崩塌、内心震荡'],
  ['17', '星星', 'The Star', '希望、疗愈、被轻轻照亮', '信心不足、疲惫、暂时看不到光'],
  ['18', '月亮', 'The Moon', '不确定、潜意识、需要分辨', '迷雾渐散、看清误会'],
  ['19', '太阳', 'The Sun', '明朗、被看见、轻松起来', '期待过高、光暂时被遮住'],
  ['20', '审判', 'Judgement', '复盘、重新出发、回应召唤', '自责、反复犹豫、放不下'],
  ['21', '世界', 'The World', '完成、整合、告一段落', '差一步、收尾没做完'],
]

const SUITS = [
  { name: '权杖', en: 'Wands', theme: '行动与热情' },
  { name: '圣杯', en: 'Cups', theme: '情感与关系' },
  { name: '宝剑', en: 'Swords', theme: '思绪与沟通' },
  { name: '星币', en: 'Pentacles', theme: '现实与资源' },
]

// 牌名与顺序。顺序不能改：牌图按 TAROT_CARDS 的下标一一对应 t01~t78。
const RANKS = [
  { label: '王牌', en: 'Ace', num: 'A' },
  { label: '二', en: 'Two', num: '2' },
  { label: '三', en: 'Three', num: '3' },
  { label: '四', en: 'Four', num: '4' },
  { label: '五', en: 'Five', num: '5' },
  { label: '六', en: 'Six', num: '6' },
  { label: '七', en: 'Seven', num: '7' },
  { label: '八', en: 'Eight', num: '8' },
  { label: '九', en: 'Nine', num: '9' },
  { label: '十', en: 'Ten', num: '10' },
  { label: '侍从', en: 'Page', num: 'P' },
  { label: '骑士', en: 'Knight', num: 'Kn' },
  { label: '王后', en: 'Queen', num: 'Q' },
  { label: '国王', en: 'King', num: 'K' },
]

// 小阿卡纳必须逐张定义牌义。旧版按「数字」套同一句模板，四个花色的「4」都是
// 「稳定、休整、打好基础」，于是宝剑三（心碎）成了「初步成形」、宝剑十（谷底）
// 成了「顶点与承担」、星币四（抓紧不放）成了「稳定」——资料本身是错的，
// 模型再强也只能顺着错的讲，表现为绕开问题、不敢下判断。
// 以下按 Rider-Waite-Smith 通行牌义逐张写：[正位, 逆位, 关键词]。
const MINOR_MEANINGS = {
  // 权杖（火 · 行动与热情）
  'wands-A': ['新的火花、一次行动的冲动', '想法起不来、热情还没落地', '新火花 · 灵感点火 · 敢开第一枪'],
  'wands-2': ['站在已有成果上规划下一步，还没走出门', '困在原地、计划迟迟不落地', '规划 · 观望 · 手里有张地图'],
  'wands-3': ['船已出航，等回音，视野开始变大', '等待落空、计划受潮', '远景 · 等回音 · 先铺开'],
  'wands-4': ['阶段性的安稳与庆祝，有了能落脚的地方', '安稳被打断、归属感不足', '安居 · 阶段性庆祝 · 有落脚处'],
  'wands-5': ['多方较劲、人人想赢、场面混乱', '把争执压下去、内耗', '竞争 · 摩擦 · 各自较劲'],
  'wands-6': ['被看见、赢下一局、得到认可', '认可落空、只是面子好看', '被看见 · 认可 · 赢了一局'],
  'wands-7': ['守住阵地、以一对多', '撑不住、不想再争', '守住已有的 · 抵抗 · 别再扩张'],
  'wands-8': ['事情快速推进、消息接连而来', '延误、节奏被打乱', '加速 · 消息接连 · 快到了'],
  'wands-9': ['带伤坚持、守最后一道防线', '疲于防备、硬撑到头', '带伤撑着 · 最后防线 · 警惕'],
  'wands-10': ['一个人扛太多、负担压到底', '担子放下，或彻底压垮', '承担过重 · 一个人扛 · 快到了'],
  'wands-P': ['刚起步的热情、试探、好奇', '三分钟热度、消息不实', '刚起步 · 好奇 · 热情未成型'],
  'wands-Kn': ['说走就走、热烈、冲动', '急躁、半途而废', '冲动出发 · 热烈 · 走得快'],
  'wands-Q': ['自信、有感染力、敢站到台前', '自我怀疑、被比下去的感觉', '自信 · 有感染力 · 站到台前'],
  'wands-K': ['有远见的主导者，敢定方向', '专断、急躁、只发号施令', '定方向 · 主导 · 有远见'],

  // 圣杯（水 · 情感与关系）
  'cups-A': ['情感的开始、心动、心里满了', '情感堵住、给不出也收不进', '心动 · 情感开始 · 心里满了'],
  'cups-2': ['彼此回应、对等的关系', '不对等、一方热一方冷', '彼此回应 · 对等 · 结盟'],
  'cups-3': ['庆祝、友谊、被一个圈子接纳', '社交疲惫、被排挤在圈外', '庆祝 · 友谊 · 被接纳'],
  'cups-4': ['厌倦、麻木，对递过来的东西视而不见', '重新有了兴趣、愿意抬头看', '厌倦 · 视而不见 · 错过递来的'],
  'cups-5': ['失落、遗憾，只盯着打翻的那几杯', '开始接受损失、看见还剩下的', '失落 · 遗憾 · 只看见失去的'],
  'cups-6': ['旧人旧事、怀念、单纯的善意', '困在过去、旧模式重演', '旧人旧事 · 怀念 · 单纯'],
  'cups-7': ['想要的太多反而迷失、幻想', '看清现实、开始做减法', '选项太多 · 幻想 · 分不清'],
  'cups-8': ['主动离开，去找更值得的东西', '走不掉、舍不得、犹豫', '主动离开 · 去找更值得的 · 舍不得'],
  'cups-9': ['心愿达成、满足、被好好款待', '表面满足，心里还是空', '心愿达成 · 满足 · 被款待'],
  'cups-10': ['圆满、归属、一家人在一起', '表面圆满、期待落空', '圆满 · 归属 · 一家人'],
  'cups-P': ['情感初萌、浪漫的试探、想说心里话', '情感不成熟、想太多不敢说', '情感初萌 · 试探 · 心里话'],
  'cups-Kn': ['带着心意靠近、浪漫的邀约', '空头承诺、说了不做', '带着心意靠近 · 邀约 · 浪漫'],
  'cups-Q': ['共情、体贴、能接住别人的情绪', '过度付出、情绪泛滥、丢了自己', '共情 · 体贴 · 能接住情绪'],
  'cups-K': ['情绪成熟、包容、稳得住', '情绪操控、表面温和内里压着', '情绪成熟 · 包容 · 稳得住'],

  // 宝剑（风 · 思绪与沟通）
  'swords-A': ['看清真相、一个明确的判断', '思路混乱、被误导', '看清真相 · 明确判断 · 把话说明白'],
  'swords-2': ['回避选择、蒙着眼先不做决定', '必须面对、僵局被打破', '回避选择 · 僵持 · 暂时不看'],
  'swords-3': ['心碎、被刺伤、一个疼的事实', '伤口在愈合，但还没好', '心碎 · 被刺伤 · 疼的事实'],
  'swords-4': ['停下来休息、暂停、恢复', '休不下来、被迫回到战场', '停下来休息 · 暂停 · 恢复'],
  'swords-5': ['赢了争执却输了关系', '和解有门，但余波还在', '赢了却输了关系 · 争执的代价'],
  'swords-6': ['离开困境、过渡、慢慢好转', '走不出去、旧问题跟着走', '离开困境 · 过渡 · 慢慢好转'],
  'swords-7': ['隐瞒、绕开、不正面应对', '谎言被拆穿，或终于坦白', '隐瞒 · 绕开 · 不正面应对'],
  'swords-8': ['被自己的想法困住，觉得无路可走', '松绑，看清其实有出口', '自我困住 · 觉得无路可走'],
  'swords-9': ['深夜焦虑、担心过度、睡不着', '焦虑缓解，或恐惧落地后的疲惫', '焦虑 · 担心过度 · 夜里睡不着'],
  'swords-10': ['彻底结束、谷底、不会更坏了', '触底回升，慢慢恢复', '彻底的结束 · 谷底 · 结束之后'],
  'swords-P': ['打听、观察、好奇心', '多疑、传话、只看表面', '打听 · 观察 · 好奇心'],
  'swords-Kn': ['直截了当、话说得快、不修饰', '口不择言、鲁莽', '直截了当 · 快速推进 · 不加修饰'],
  'swords-Q': ['清醒、有边界、说话有分量', '刻薄、冷漠、防御过头', '清醒 · 有边界 · 说话有分量'],
  'swords-K': ['理性、公正、按规矩办事', '专断、冷酷、拿道理压人', '理性 · 公正 · 按规矩办事'],

  // 星币（土 · 现实与资源）
  'pentacles-A': ['实实在在的机会、一笔能落地的资源', '机会没抓住、投入落不下去', '实实在在的机会 · 能落地 · 一笔资源'],
  'pentacles-2': ['两手兼顾、灵活调度', '顾不过来、拆东补西', '两手兼顾 · 灵活调度 · 有点失衡'],
  'pentacles-3': ['协作、专业被认可、一起把事做成', '配合不顺、水平不被看见', '协作 · 专业被认可 · 一起做成'],
  'pentacles-4': ['抓住不放、守着已有的、因为怕失去而封闭', '开始松手，或失去控制', '抓住不放 · 占有 · 怕失去而封闭'],
  'pentacles-5': ['困顿、被排除在外、需要开口求助', '走出困境、愿意接受帮助', '困顿 · 被排除在外 · 需要求助'],
  'pentacles-6': ['给与受的平衡，有人愿意帮你', '施与受失衡、人情带着条件', '给予与接受 · 有人愿意帮 · 需要平衡'],
  'pentacles-7': ['等待收成、评估投入值不值', '白费力气、收益不如预期', '等待收成 · 评估投入 · 值不值'],
  'pentacles-8': ['专注打磨、日复一日的手艺', '敷衍、重复却没有长进', '专注打磨 · 日复一日 · 手艺'],
  'pentacles-9': ['独立自足、享受自己的成果', '表面光鲜、心里不安', '独立自足 · 享受成果 · 一个人也好'],
  'pentacles-10': ['家族、富足、长久的积累', '家事纠纷、根基动摇', '长久积累 · 富足 · 家族'],
  'pentacles-P': ['务实的学习、开始攒本事', '眼高手低、不切实际', '务实学习 · 开始攒本事'],
  'pentacles-Kn': ['稳扎稳打、可靠、按部就班', '死板、太慢、停滞', '稳扎稳打 · 可靠 · 按部就班'],
  'pentacles-Q': ['务实又温暖，把日子照顾得好', '操心过度、被琐事困住', '务实又温暖 · 照顾生活'],
  'pentacles-K': ['资源掌控、事业有成、扛得起', '固执、物质至上、抓着资源不放', '掌控资源 · 事业有成 · 扛得起'],
}

const TAROT_MAJOR = MAJOR.map(([num, name, en, upright, reversed]) => ({
  id: `major-${num}`, num, name, en,
  arcana: '大阿卡纳', upright, reversed,
  keywords: upright,
}))

const TAROT_MINOR = SUITS.flatMap((suit) => RANKS.map((rank) => {
  const key = `${suit.en.toLowerCase()}-${rank.num}`
  const [upright, reversed, kw] = MINOR_MEANINGS[key]
  return {
    id: `minor-${key}`,
    num: rank.num,
    name: `${suit.name}${rank.label}`,
    en: `${rank.en} of ${suit.en}`,
    arcana: '小阿卡纳',
    suit: suit.name,
    upright,
    reversed,
    keywords: `${suit.theme} · ${kw}`,
  }
}))

const LENORMAND_RAW = [
  [1, '骑士', 'Rider', '消息、来访、新动向'],
  [2, '三叶草', 'Clover', '小幸运、轻松的机会'],
  [3, '船', 'Ship', '移动、远行、离开原地'],
  [4, '房子', 'House', '家、安稳、私人领域'],
  [5, '树', 'Tree', '健康、慢慢生长、根基'],
  [6, '云', 'Clouds', '混乱、看不清、犹豫'],
  [7, '蛇', 'Snake', '绕路、复杂的人事'],
  [8, '棺材', 'Coffin', '结束、放下、暂缓'],
  [9, '花束', 'Bouquet', '善意、社交、被欣赏'],
  [10, '镰刀', 'Scythe', '切断、果断、突然的决定'],
  [11, '鞭子', 'Whip', '反复的摩擦、需要把话说开'],
  [12, '鸟', 'Birds', '对话、商量、成双的小焦虑'],
  [13, '孩子', 'Child', '新的开始、单纯、小规模'],
  [14, '狐狸', 'Fox', '机警、策略、留个心眼'],
  [15, '熊', 'Bear', '力量、资源、保护'],
  [16, '星星', 'Stars', '希望、方向、被指引'],
  [17, '鹳鸟', 'Stork', '转变、搬迁、迎来新阶段'],
  [18, '狗', 'Dog', '信任、陪伴、可靠的人'],
  [19, '塔', 'Tower', '边界、独立、机构'],
  [20, '花园', 'Garden', '公开场合、社群、被看见'],
  [21, '山', 'Mountain', '阻碍、需要耐心、慢一点'],
  [22, '十字路口', 'Crossroads', '选择、多条路、犹豫'],
  [23, '老鼠', 'Mice', '消耗、琐事、慢慢流失'],
  [24, '心', 'Heart', '情感、喜欢、真心'],
  [25, '戒指', 'Ring', '承诺、约定、循环'],
  [26, '书', 'Book', '未知、学习、还没翻开'],
  [27, '信', 'Letter', '文字、消息、正式沟通'],
  [28, '男人', 'Man', '本人 / 重要的男性'],
  [29, '女人', 'Woman', '本人 / 重要的女性'],
  [30, '百合', 'Lily', '平和、成熟、慢下来的智慧'],
  [31, '太阳', 'Sun', '明朗、能量、顺遂'],
  [32, '月亮', 'Moon', '情绪、感受、被认可'],
  [33, '钥匙', 'Key', '解开、关键、答案出现'],
  [34, '鱼', 'Fish', '流动、资源、自由'],
  [35, '锚', 'Anchor', '稳定、扎根、长期'],
  [36, '十字架', 'Cross', '负担、责任、要承担的课题'],
]

const LENORMAND = LENORMAND_RAW.map(([num, name, en, keywords]) => ({
  id: `len-${num}`, num: String(num), name, en,
  keywords, upright: keywords, reversed: '',
  image: `cards/lenormand/l${String(num).padStart(2, '0')}.webp`,
}))

// 塔罗牌图：伟特（Rider-Waite）牌面，来源「公众号：第19号牌」的 78 张牌图。
// 原图编号与牌库顺序一一对应：1-22 大阿卡纳（愚者→世界）；
// 23-36 权杖 Ace→King，37-50 圣杯，51-64 宝剑，65-78 星币。
// 图片放在 public/cards/tarot/t01.webp ~ t78.webp，构建时拷入 dist，不进入 JS 包体积。
const TAROT_CARDS = [...TAROT_MAJOR, ...TAROT_MINOR].map((card, index) => ({
  ...card,
  image: `cards/tarot/t${String(index + 1).padStart(2, '0')}.webp`,
}))

export const DECKS = { iching: ICHING_CARDS, tarot: TAROT_CARDS, lenormand: LENORMAND }

// 历史记录可能保存于补充牌图之前，按稳定的牌 ID 找回新资源，不改原始牌面和正逆位。
export function cardImage(card) {
  if (card?.image) return card.image
  if (!card?.id) return ''
  return Object.values(DECKS).flat().find(item => item.id === card.id)?.image || ''
}

export const SPREAD_OPTIONS = [
  { count: 1, label: '单张', desc: '一句话指引' },
  { count: 3, label: '三张', desc: '看前因后果' },
  { count: 5, label: '二选一', desc: '五张牌比较 A/B', tarotOnly: true },
]

// 三张塔罗牌阵可按主题切换；雷诺曼保留其独立的三牌组合读法。
export const TAROT_LAYOUTS = {
  timeline: { label: '时间流', positions: ['过去', '现在', '未来'] },
  relationship: { label: '感情关系', positions: ['我的感受', '互动状态', '关系建议'] },
  career: { label: '事业发展', positions: ['当前处境', '挑战', '发展建议'] },
  action: { label: '行动建议', positions: ['问题', '阻碍', '行动'] },
}

export const CHOICE_POSITIONS = ['当前处境', 'A 的发展', 'A 的走向', 'B 的发展', 'B 的走向']
export function positionsFor(deckKey, count, layout = 'timeline') {
  if (deckKey === 'tarot' && count === 5) return CHOICE_POSITIONS
  if (deckKey === 'iching') return count === 1 ? ['此刻卦象'] : ['处境', '关键', '行动']
  if (count === 1) return deckKey === 'tarot' ? ['此刻的指引'] : ['此刻的讯息']
  if (deckKey === 'tarot') return (TAROT_LAYOUTS[layout] || TAROT_LAYOUTS.timeline).positions
  return ['背景', '核心', '走向']
}

export function spreadLabel(deckKey, count, layout = 'timeline') {
  if (deckKey === 'tarot' && count === 5) return '二选一 · 五张牌阵'
  if (deckKey === 'iching') return count === 1 ? '一卦观心' : '三卦明势 · 处境 / 关键 / 行动'
  return count === 1 ? '单张指引' : (deckKey === 'tarot' ? `${(TAROT_LAYOUTS[layout] || TAROT_LAYOUTS.timeline).label} · ${positionsFor(deckKey, count, layout).join(' / ')}` : '三张 · 背景 / 核心 / 走向')
}

function randomInt(size) {
  if (size <= 1) return 0
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : null
  if (cryptoObj?.getRandomValues) {
    const buffer = new Uint32Array(1)
    // 拒绝超过整倍数的尾区间，避免取模产生微小的抽牌偏差。
    const limit = Math.floor(0x100000000 / size) * size
    do { cryptoObj.getRandomValues(buffer) } while (buffer[0] >= limit)
    return buffer[0] % size
  }
  return Math.floor(Math.random() * size)
}

/** 把整副牌洗匀并随机定好正逆位：牌桌上每一张牌背背后都是一张确定的牌。 */
export function shuffleDeck({ deckKey = 'tarot', allowReversed = true } = {}) {
  const key = DECK_INFO[deckKey] ? deckKey : 'tarot'
  const pool = DECKS[key].map((card) => ({
    ...card,
    // 用 isReversed 保存布尔，避免覆盖牌库里的逆位关键词字符串 reversed
    isReversed: key === 'tarot' && allowReversed ? randomInt(100) < 35 : false,
  }))
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1)
    const swap = pool[i]
    pool[i] = pool[j]
    pool[j] = swap
  }
  return pool
}

/** 按用户抽出的先后顺序生成牌阵；picks 是 shuffleDeck 里被选中的牌。 */
export function buildSpread({ deckKey = 'tarot', picks = [], question = '', layout = 'timeline', choices = [] } = {}) {
  const key = DECK_INFO[deckKey] ? deckKey : 'tarot'
  const size = key === 'tarot' && (layout === 'choice' || picks.length === 5) ? 5 : picks.length === 3 ? 3 : 1
  const selectedLayout = size === 5 ? 'choice' : key === 'tarot' && size === 3 && Object.hasOwn(TAROT_LAYOUTS, layout) ? layout : 'timeline'
  const positions = positionsFor(key, size, selectedLayout)
  return {
    deck: key,
    deckName: DECK_INFO[key].name,
    deckShort: DECK_INFO[key].short,
    count: size,
    spreadLabel: spreadLabel(key, size, selectedLayout),
    layout: selectedLayout,
    ...(size === 5 ? { choices: choices.map(value => String(value).trim()) } : {}),
    question: String(question || '').trim(),
    cards: picks.slice(0, size).map((card, index) => ({ ...card, position: positions[index] })),
    at: Date.now(),
  }
}

export function cardMeaning(card) {
  if (!card) return ''
  if (card.deck === 'lenormand' || card.deck === 'iching') return card.keywords || card.upright
  return card.isReversed ? (card.reversed || card.upright) : (card.upright || card.keywords)
}

/** 把牌面写成给模型的纯文本：模型只负责解读，不负责抽牌。 */
export function describeSpread(spread) {
  if (!spread?.cards?.length) return ''
  const lines = [
    `【本次抽牌结果】牌种：${spread.deckName}（共 ${DECK_INFO[spread.deck].total} 张）`,
    `牌阵：${spread.spreadLabel}`,
  ]
  spread.cards.forEach((card, index) => {
    const orientation = spread.deck === 'tarot' ? ` · ${card.isReversed ? '逆位' : '正位'}` : ''
    const arcana = card.arcana ? `${card.arcana} ` : ''
    lines.push(`${index + 1}. [${card.position}] ${arcana}${card.name}（${card.num}${card.en ? ` · ${card.en}` : ''}）${orientation}｜${cardMeaning(card)}`)
  })
  return lines.join('\n')
}

export function spreadShortText(spread) {
  if (!spread?.cards?.length) return ''
  return spread.cards.map((card) => {
    const orientation = spread.deck === 'tarot' ? (card.isReversed ? '逆位' : '正位') : ''
    return `${card.position}·${card.name}${orientation ? `（${orientation}）` : ''}`
  }).join(' / ')
}
