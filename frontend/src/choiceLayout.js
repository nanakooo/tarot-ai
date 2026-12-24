// 牌位按抽取顺序保留：现状、A 发展、A 走向、B 发展、B 走向。
// 展示与导出共享同一空间座标，绝不改变传给 AI 的牌位顺序。
export const CHOICE_CELLS = Object.freeze([
  { column: 1, row: 0, area: 'current' },
  { column: 0, row: 1, area: 'a-development' },
  { column: 0, row: 2, area: 'a-outcome' },
  { column: 2, row: 1, area: 'b-development' },
  { column: 2, row: 2, area: 'b-outcome' },
])

export function choiceLabel(choices, index) {
  const prefix = `选项 ${index === 0 ? 'A' : 'B'}`
  const value = String(choices?.[index] || '').trim()
  return value ? `${prefix}：${value}` : prefix
}
