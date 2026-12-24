// 报告数据验证与上下文摘要，避免旧版记录或无效响应让 React 渲染崩溃。
const text = value => typeof value === 'string' && value.trim().length > 0
const directions = ['upright', 'reversed', 'none']

export function isReadingReport(report) {
  return Boolean(report && report.version === 1 && ['iching', 'tarot', 'lenormand'].includes(report.deck)
    && typeof report.question === 'string' && text(report.overview)
    && typeof report.synthesis === 'string' && (text(report.synthesis) || report.cards?.length === 1) && text(report.reflection)
    && Array.isArray(report.cards) && ([1, 3].includes(report.cards.length) || (report.deck === 'tarot' && report.cards.length === 5 && report.layout === 'choice' && Array.isArray(report.choices) && report.choices.length === 2 && report.choices.every(text)))
    && report.cards.every(card => card && text(card.cardId) && text(card.name) && text(card.position)
      && directions.includes(card.orientation) && text(card.interpretation)
      && (report.deck === 'tarot' ? card.orientation !== 'none' : card.orientation === 'none'))
    && new Set(report.cards.map(card => card.cardId)).size === report.cards.length
    && Array.isArray(report.actions) && report.actions.length >= 1 && report.actions.length <= 3 && report.actions.every(text))
}

export function acceptReport(report, context) {
  if (!isReadingReport(report) || !context || context.deck !== report.deck || context.cards.length !== report.cards.length) return null
  // 以本轮抽牌为基准核对顺序、牌位和方向；格式有问题则继续用服务端的纯文本。
  if (context.layout === 'choice' && (report.layout !== 'choice' || report.choices.some((choice, i) => choice !== context.choices?.[i]))) return null
  return context.cards.every((card, i) => {
    const row = report.cards[i]
    const orientation = context.deck !== 'tarot' ? 'none' : card.isReversed ? 'reversed' : 'upright'
    return row.cardId === card.id && row.name === card.name && row.position === card.position && row.orientation === orientation
  }) ? report : null
}

export const orientationLabel = value => ({ upright: '正位', reversed: '逆位', none: '' })[value] || ''

/** 追问时每张牌都留一点，而不是只截取报告开头导致后两张牌丢失。 */
export function reportContext(report) {
  if (!isReadingReport(report)) return ''
  return [
    `整体：${report.overview.slice(0, 200)}`,
    ...report.cards.map(card => `${card.position}·${card.name}${orientationLabel(card.orientation)}：${card.interpretation.slice(0, 175)}`),
    ...(report.synthesis ? [`${report.synthesisKind === 'reality' ? '现实变量' : '联系'}：${report.synthesis.slice(0, 180)}`] : []),
    `建议：${report.actions.join('；').slice(0, 120)}`,
  ].join('\n')
}
