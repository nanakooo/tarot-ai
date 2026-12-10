// 牌库与洗牌：塔罗 78 张、雷诺曼 36 张。
// 牌由用户自己在牌桌上抽：洗牌、抽牌完全在前端完成，结果作为「已知信息」写进发给模型的消息里，
// 后端 /api/llm/chat 接口与模型配置保持不变。

export const DECK_INFO = {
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

const RANKS = [
  { label: '王牌', en: 'Ace', num: 'A', up: '新的契机、能量刚起', rev: '能量没落地、时机未稳' },
  { label: '二', en: 'Two', num: '2', up: '权衡与选择、初步配合', rev: '迟迟不决、两边拉扯' },
  { label: '三', en: 'Three', num: '3', up: '初步成形、向外扩展', rev: '进度卡住、配合不顺' },
  { label: '四', en: 'Four', num: '4', up: '稳定、休整、打好基础', rev: '停滞、守得太紧' },
  { label: '五', en: 'Five', num: '5', up: '波动与考验、需要调整', rev: '消耗过去、开始缓和' },
  { label: '六', en: 'Six', num: '6', up: '过渡与调和、得到支持', rev: '过渡不顺、旧模式反复' },
  { label: '七', en: 'Seven', num: '7', up: '评估与坚持、面对选择', rev: '分心、想放弃、方向不明' },
  { label: '八', en: 'Eight', num: '8', up: '推进与流动、节奏加快', rev: '卡顿、消息延迟' },
  { label: '九', en: 'Nine', num: '9', up: '接近完成、韧性还在', rev: '疲惫、差一口气' },
  { label: '十', en: 'Ten', num: '10', up: '一个阶段的顶点与承担', rev: '负担过重、需要放下' },
  { label: '侍从', en: 'Page', num: 'P', up: '新消息、学习、试探', rev: '不成熟、消息不实' },
  { label: '骑士', en: 'Knight', num: 'Kn', up: '行动、带着热情出发', rev: '急躁、三分钟热度' },
  { label: '王后', en: 'Queen', num: 'Q', up: '成熟的内在力量、照顾', rev: '过度付出、边界模糊' },
  { label: '国王', en: 'King', num: 'K', up: '掌控、担当、定方向', rev: '固执、控制过强' },
]

const TAROT_MAJOR = MAJOR.map(([num, name, en, upright, reversed]) => ({
  id: `major-${num}`, num, name, en,
  arcana: '大阿卡纳', upright, reversed,
  keywords: upright,
}))

const TAROT_MINOR = SUITS.flatMap((suit) => RANKS.map((rank) => ({
  id: `minor-${suit.en.toLowerCase()}-${rank.num}`,
  num: rank.num,
  name: `${suit.name}${rank.label}`,
  en: `${rank.en} of ${suit.en}`,
  arcana: '小阿卡纳',
  suit: suit.name,
  upright: `${rank.up}（${suit.theme}）`,
  reversed: `${rank.rev}（${suit.theme}）`,
  keywords: `${suit.theme} · ${rank.up}`,
})))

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
}))

// 塔罗牌图：伟特（Rider-Waite）牌面，来源「公众号：第19号牌」的 78 张牌图。
// 原图编号与牌库顺序一一对应：1-22 大阿卡纳（愚者→世界）；
// 23-36 权杖 Ace→King，37-50 圣杯，51-64 宝剑，65-78 星币。
// 图片放在 public/cards/tarot/t01.webp ~ t78.webp，构建时拷入 dist，不进入 JS 包体积。
const TAROT_CARDS = [...TAROT_MAJOR, ...TAROT_MINOR].map((card, index) => ({
  ...card,
  image: `cards/tarot/t${String(index + 1).padStart(2, '0')}.webp`,
}))

export const DECKS = { tarot: TAROT_CARDS, lenormand: LENORMAND }

export const SPREAD_OPTIONS = [
  { count: 1, label: '单张', desc: '一句话指引' },
  { count: 3, label: '三张', desc: '看前因后果' },
]

export function positionsFor(deckKey, count) {
  if (count === 1) return deckKey === 'tarot' ? ['此刻的指引'] : ['此刻的讯息']
  if (deckKey === 'tarot') return ['过去', '现在', '未来']
  return ['背景', '核心', '走向']
}

export function spreadLabel(deckKey, count) {
  return count === 1 ? '单张指引' : (deckKey === 'tarot' ? '三张 · 过去 / 现在 / 未来' : '三张 · 背景 / 核心 / 走向')
}

function randomInt(size) {
  if (size <= 1) return 0
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : null
  if (cryptoObj?.getRandomValues) {
    const buffer = new Uint32Array(1)
    cryptoObj.getRandomValues(buffer)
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
export function buildSpread({ deckKey = 'tarot', picks = [], question = '' } = {}) {
  const key = DECK_INFO[deckKey] ? deckKey : 'tarot'
  const size = picks.length === 3 ? 3 : 1
  const positions = positionsFor(key, size)
  return {
    deck: key,
    deckName: DECK_INFO[key].name,
    deckShort: DECK_INFO[key].short,
    count: size,
    spreadLabel: spreadLabel(key, size),
    question: String(question || '').trim(),
    cards: picks.slice(0, size).map((card, index) => ({ ...card, position: positions[index] })),
    at: Date.now(),
  }
}

export function cardMeaning(card) {
  if (!card) return ''
  if (card.deck === 'lenormand') return card.keywords || card.upright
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
