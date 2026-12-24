// The face shows the RWS card rank; court ranks XI-XIV are a display convention.
const ROMAN = [[50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
export function toRoman(value) {
  if (!Number.isInteger(value) || value < 0 || value > 78) return ''
  if (value === 0) return '0' // Fool: Roman numerals have no ordinary zero.
  let result = ''
  for (const [number, symbol] of ROMAN) {
    while (value >= number) { result += symbol; value -= number }
  }
  return result
}

export function tarotRomanRank(card) {
  const major = /^major-(\d+)$/.exec(card?.id || '')
  if (major) return Number(major[1]) <= 21 ? toRoman(Number(major[1])) : ''
  const minor = /^minor-(?:wands|cups|swords|pentacles)-(A|[2-9]|10|P|Kn|Q|K)$/.exec(card?.id || '')
  if (!minor) return ''
  const court = { A: 1, P: 11, Kn: 12, Q: 13, K: 14 }
  return toRoman(court[minor[1]] ?? Number(minor[1]))
}
