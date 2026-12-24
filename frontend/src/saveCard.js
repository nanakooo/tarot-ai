// 把抽到的牌画成一张可以存进相册的图片：纯前端 canvas 绘制，不依赖后端。
// 浏览器没有直接写相册的权限，所以走三条路：系统分享菜单（可「存储图像」）、
// 下载按钮、以及在微信等内置浏览器里长按图片保存。

import { cardMeaning, cardImage } from './decks.js'
import { tarotRomanRank } from './tarotNumbers.js'
import { CHOICE_CELLS, choiceLabel } from './choiceLayout.js'

const CARD_RATIO = 905 / 543
const FONT_SERIF = '"Noto Serif SC", "Songti SC", serif'
const FONT_SANS = '"Noto Sans SC", -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('牌图加载失败'))
    image.src = src
  })
}

function roundRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

/** 按字符折行：中文没有空格，逐字量宽度最稳妥。 */
function wrapLines(ctx, text, maxWidth, maxLines) {
  const lines = []
  let line = ''
  for (const char of String(text || '')) {
    if (line && ctx.measureText(line + char).width > maxWidth) {
      lines.push(line)
      line = char
    } else {
      line += char
    }
  }
  if (line) lines.push(line)
  if (maxLines && lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    kept[maxLines - 1] = `${kept[maxLines - 1].slice(0, -1)}…`
    return kept
  }
  return lines
}

function drawCenteredLines(ctx, lines, centerX, startY, lineHeight) {
  lines.forEach((line, index) => ctx.fillText(line, centerX, startY + index * lineHeight))
}

async function drawCard(ctx, card, deckKey, x, y, width, height) {
  ctx.save()
  roundRectPath(ctx, x, y, width, height, 18)
  ctx.clip()

  const imagePath = cardImage(card)
  // 更新部署期间如果某张图暂时无法加载，仍然允许保存文字牌面。
  const image = imagePath ? await loadImage(`${import.meta.env.BASE_URL}${imagePath}`).catch(() => null) : null
  if (image) {
    if (deckKey === 'tarot' && card.isReversed) {
      // 逆位：整张牌面转 180°
      ctx.translate(x + width / 2, y + height / 2)
      ctx.rotate(Math.PI)
      ctx.drawImage(image, -width / 2, -height / 2, width, height)
    } else {
      ctx.drawImage(image, x, y, width, height)
    }
  } else {
    // 缺少图像时画文字牌面，兼容旧记录。
    const gradient = ctx.createLinearGradient(x, y, x + width, y + height)
    gradient.addColorStop(0, '#332b57')
    gradient.addColorStop(0.52, '#4a3c7d')
    gradient.addColorStop(1, '#2a2449')
    ctx.fillStyle = gradient
    ctx.fillRect(x, y, width, height)
    ctx.fillStyle = '#d9b871'
    ctx.textAlign = 'center'
    ctx.font = `400 ${Math.round(width * 0.16)}px ${FONT_SANS}`
    ctx.fillText('✦', x + width / 2, y + height * 0.34)
    ctx.fillStyle = '#f5eeda'
    ctx.font = `700 ${Math.round(width * 0.17)}px ${FONT_SERIF}`
    ctx.fillText(card.name, x + width / 2, y + height * 0.5)
    ctx.fillStyle = 'rgba(226,214,186,.75)'
    ctx.font = `400 ${Math.round(width * 0.085)}px ${FONT_SANS}`
    ctx.fillText(card.en || '', x + width / 2, y + height * 0.58)
    const meaning = wrapLines(ctx, cardMeaning({ ...card, deck: deckKey }), width * 0.8, 4)
    ctx.fillStyle = 'rgba(240,232,212,.86)'
    ctx.font = `400 ${Math.round(width * 0.075)}px ${FONT_SANS}`
    drawCenteredLines(ctx, meaning, x + width / 2, y + height * 0.68, width * 0.1)
  }

  ctx.restore()
  ctx.save()
  roundRectPath(ctx, x, y, width, height, 18)
  ctx.strokeStyle = 'rgba(201,166,92,.7)'
  ctx.lineWidth = 3
  ctx.stroke()
  // Paint after restoring the image rotation so reverse cards retain readable numbers.
  const numeral = deckKey === 'tarot' ? tarotRomanRank(card) : (/^len-([1-9]|[12][0-9]|3[0-6])$/.exec(card.id || '')?.[1] || '')
  if (numeral) {
    const fontSize = Math.round(width * .068)
    ctx.font = `700 ${fontSize}px Georgia, serif`
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    const pad = Math.round(width * .027)
    const w = ctx.measureText(numeral).width + pad * 2
    const h = fontSize + pad
    const bx = x + width - pad - w
    const by = y + pad
    roundRectPath(ctx, bx, by, w, h, 5)
    ctx.fillStyle = '#17151f'
    ctx.fill()
    ctx.strokeStyle = '#dfc18a'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = '#f1dcb0'
    ctx.fillText(numeral, bx + w / 2, by + h / 2)
  }
  ctx.restore()
}

/** 绘制整组牌面，返回 PNG blob 与可直接预览的地址。 */
export async function renderSpreadImage(spread) {
  const cards = spread?.cards || []
  if (!cards.length) throw new Error('还没有抽牌')

  const width = 1080
  const padding = 60
  const gap = 36
  const isChoice = spread.deck === 'tarot' && cards.length === 5
  const cardWidth = isChoice ? 252 : cards.length === 1 ? 480 : (width - padding * 2 - gap * (cards.length - 1)) / cards.length
  const cardHeight = cardWidth * CARD_RATIO
  const headerHeight = 168
  const metaHeight = 196
  const footerHeight = 170
  const rowHeight = cardHeight + metaHeight + 28
  const branchGap = 78
  const contentHeight = isChoice ? rowHeight * 3 + branchGap : cardHeight + metaHeight
  const height = Math.round(headerHeight + contentHeight + footerHeight)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.textBaseline = 'top'
  ctx.textAlign = 'center'

  ctx.fillStyle = '#f6f3ec'
  ctx.fillRect(0, 0, width, height)

  ctx.fillStyle = '#2f2852'
  ctx.font = `700 46px ${FONT_SERIF}`
  ctx.fillText('牌语 · 抽牌记录', width / 2, 52)
  ctx.fillStyle = '#8d879c'
  ctx.font = `400 24px ${FONT_SANS}`
  ctx.fillText(`${spread.deckName} · ${spread.spreadLabel}`, width / 2, 118)

  if (isChoice) {
    const labelY = headerHeight + rowHeight + 7
    ctx.strokeStyle = '#b3a17f'
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(width / 2, labelY - 15); ctx.lineTo(width / 2, labelY - 5); ctx.moveTo(width / 4, labelY - 5); ctx.lineTo(width * 3 / 4, labelY - 5); ctx.stroke()
    ctx.font = `600 24px ${FONT_SANS}`
    ctx.fillStyle = '#4b3f7a'
    for (let i = 0; i < 2; i++) drawCenteredLines(ctx, wrapLines(ctx, choiceLabel(spread.choices, i), 440, 2), width * (i === 0 ? .25 : .75), labelY, 30)
  }

  for (let index = 0; index < cards.length; index += 1) {
    const card = cards[index]
    const cell = isChoice ? CHOICE_CELLS[index] : null
    const x = cell ? width * (.25 + cell.column * .25) - cardWidth / 2 : padding + index * (cardWidth + gap)
    const y = cell ? headerHeight + cell.row * rowHeight + (cell.row ? branchGap : 0) : headerHeight
    await drawCard(ctx, card, spread.deck, x, y, cardWidth, cardHeight)

    const centerX = x + cardWidth / 2
    let cursor = y + cardHeight + 22
    ctx.textAlign = 'center'
    ctx.fillStyle = '#4b3f7a'
    ctx.font = `600 22px ${FONT_SANS}`
    ctx.fillText(card.position, centerX, cursor)

    cursor += 38
    ctx.fillStyle = '#2c2740'
    ctx.font = `700 34px ${FONT_SERIF}`
    ctx.fillText(card.name, centerX, cursor)

    if (spread.deck === 'tarot') {
      cursor += 44
      ctx.fillStyle = card.isReversed ? '#a05a3f' : '#b9913f'
      ctx.font = `500 22px ${FONT_SANS}`
      ctx.fillText(card.isReversed ? '逆位' : '正位', centerX, cursor)
    }

    cursor += 36
    ctx.fillStyle = '#6b6480'
    ctx.font = `400 20px ${FONT_SANS}`
    drawCenteredLines(ctx, wrapLines(ctx, cardMeaning({ ...card, deck: spread.deck }), cardWidth, 2), centerX, cursor, 30)
  }

  let footerY = headerHeight + contentHeight
  if (spread.question) {
    ctx.fillStyle = '#514a68'
    ctx.font = `500 24px ${FONT_SERIF}`
    const questionLines = wrapLines(ctx, `「${spread.question}」`, width - padding * 2, 2)
    drawCenteredLines(ctx, questionLines, width / 2, footerY, 36)
    footerY += questionLines.length * 36 + 14
  }

  const now = new Date(spread.at || Date.now())
  const stamp = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  ctx.fillStyle = '#a29cae'
  ctx.font = `400 20px ${FONT_SANS}`
  ctx.fillText(stamp, width / 2, footerY)
  ctx.fillStyle = '#b0aabb'
  ctx.font = `400 18px ${FONT_SANS}`
  ctx.fillText('仅供自我觉察与闲聊参考，不构成医疗、法律、投资等决定的依据', width / 2, footerY + 34)

  const dataUrl = canvas.toDataURL('image/png')
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('生成图片失败')
  // dataUrl 给 <img> 和下载链接用：blob: 地址在 iOS Safari、微信里长按不出现「存储到相册」，
  // data: 地址长按就能存。blob 只留给系统分享菜单。
  return { blob, dataUrl }
}

export function spreadImageName(spread) {
  const names = (spread?.cards || []).map((card) => card.name).join('-')
  return `牌语-${names || '抽牌'}.png`
}

/** 移动端可用系统分享菜单时，可以直接选「存储图像」进相册。 */
export function canShareImage(blob) {
  try {
    const file = new File([blob], 'paiyu.png', { type: 'image/png' })
    return Boolean(navigator.canShare?.({ files: [file] }))
  } catch {
    return false
  }
}

export async function shareImage(blob, filename) {
  const file = new File([blob], filename, { type: 'image/png' })
  await navigator.share({ files: [file], title: '牌语 · 抽牌记录' })
}
