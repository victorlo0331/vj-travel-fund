// 出發回憶的分享圖：在瀏覽器裡用 canvas 畫成一張 PNG，不上傳任何資料。
// 只放旅程名稱、日期、城市、去過的地方與模型；金額與小語由使用者決定要不要放，地址、住宿、航班與備註一律不放。
import { placeLabel } from './cities.js'
import { imageOf } from './collectionImages.js'
import { countryOf } from './countries.js'
import { formatMoney } from './format.js'
import { STOP_KINDS } from './itinerary.js'
import { recapStats } from './tripRecap.js'

const WIDTH = 1080
const PAD = 96
const INNER = WIDTH - PAD * 2
const MAX_HEIGHT = 4000
const MIN_HEIGHT = 1350
const FONT_TIMEOUT_MS = 3000

const SANS = "'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif"
const SERIF = "'Noto Serif TC', 'Songti TC', 'PMingLiU', serif"
const HAND = "'LXGW WenKai TC', 'Kaiti TC', 'DFKai-SB', cursive"
const COLOR = { cream: '#fff9f5', blush: '#fdf1f1', line: '#f6ccd1', rose: '#b14660', deep: '#96374f', gold: '#a85f6b', goldLight: '#e3b7ae', ink: '#4a2f36', soft: '#80616a' }

// 依像素寬度換行，標點不放在行首；超過 max 行時最後一行以「…」結尾
const NO_START = '，。、！？；：」』）》…,.!?;:)'
function wrap(ctx, text, width, max) {
  const lines = []
  for (const paragraph of String(text).split('\n')) {
    let line = ''
    for (const char of paragraph) {
      if (line && ctx.measureText(line + char).width > width) {
        // 連同前一個字一起移到下一行
        const chars = Array.from(line)
        const carry = NO_START.includes(char) && chars.length > 1 ? chars.pop() : ''
        lines.push(chars.join(''))
        line = carry
      }
      line += char
    }
    lines.push(line)
  }
  if (lines.length <= max) return lines
  return [...lines.slice(0, max - 1), clip(ctx, `${lines[max - 1]}…`, width)]
}

function clip(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text
  let chars = Array.from(text.replace(/…$/, ''))
  while (chars.length > 1 && ctx.measureText(`${chars.join('')}…`).width > width) chars = chars.slice(0, -1)
  return `${chars.join('')}…`
}

function box(ctx, x, y, width, height, radius, fill, stroke) {
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, radius)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = 2
    ctx.stroke()
  }
}

async function loadImage(url) {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

// 國旗的 SVG 沒有寫寬高，有些瀏覽器畫不進 canvas，先補上
async function loadFlag(url) {
  const svg = (await (await fetch(url)).text()).replace('<svg ', '<svg width="512" height="512" ')
  const blobUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    return await loadImage(blobUrl)
  } finally {
    URL.revokeObjectURL(blobUrl)
  }
}

// 網頁字型依文字分段下載，要先指定會用到的字；沒有網路時改用裝置的字型
const loadFonts = (text) =>
  Promise.race([
    Promise.allSettled([`700 40px ${SANS}`, `500 40px ${SANS}`, `600 40px ${SERIF}`, `400 40px ${HAND}`].map((font) => document.fonts.load(font, text))),
    new Promise((resolve) => setTimeout(resolve, FONT_TIMEOUT_MS)),
  ])

const MAX_MODELS = 6
const MAX_ROWS = 5

// 回傳 PNG 的 Blob
export async function drawRecap(recap, { flagUrl, money = false, notes = false }) {
  const { goal, country, cities, dates, length, places, saving, spending } = recap
  const place = placeLabel(countryOf(country)?.name ?? '', cities).replace(/^ · /, '')
  const words = notes ? ['V', 'J'].filter((person) => goal.memoryNotes[person]).map((person) => ({ person, text: goal.memoryNotes[person] })) : []
  const [flag, ...pictures] = await Promise.all([
    flagUrl ? loadFlag(flagUrl).catch(() => null) : null,
    ...recap.models.slice(0, MAX_MODELS).map(async (model) => ({ ...model, image: imageOf(model.key) && (await loadImage(imageOf(model.key)).catch(() => null)) })),
    loadFonts([goal.name, place, ...places.map(({ name }) => name), ...recap.models.map(({ title }) => title), ...words.map(({ text }) => text), 'V&J的出發回憶旅遊基金當地花費走過地方點亮模型還有個款小語天夜景點與逛街美食城市0123456789/–,$NT.'].join('')),
  ])
  pictures.pop() // 最後一個是字型

  // 先把內容畫在夠高的畫布上，知道實際高度後再配上底圖
  const sheet = document.createElement('canvas')
  sheet.width = WIDTH
  sheet.height = MAX_HEIGHT
  const ctx = sheet.getContext('2d')
  ctx.textBaseline = 'top'
  let y = 118

  const line = (text, { font, color, size, gap = 0, align = 'center' }) => {
    ctx.font = font
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.fillText(text, align === 'center' ? WIDTH / 2 : PAD, y)
    y += size + gap
  }
  const heading = (text) => {
    y += 56
    line(text, { font: `600 40px ${SERIF}`, color: COLOR.deep, size: 40, gap: 26, align: 'left' })
  }

  line('V&J 的出發回憶', { font: `500 32px ${SANS}`, color: COLOR.gold, size: 32, gap: 36 })
  if (flag) {
    const size = 128
    ctx.save()
    ctx.beginPath()
    ctx.arc(WIDTH / 2, y + size / 2, size / 2, 0, Math.PI * 2)
    ctx.clip()
    ctx.drawImage(flag, (WIDTH - size) / 2, y, size, size)
    ctx.restore()
    ctx.beginPath()
    ctx.arc(WIDTH / 2, y + size / 2, size / 2, 0, Math.PI * 2)
    ctx.strokeStyle = COLOR.goldLight
    ctx.lineWidth = 4
    ctx.stroke()
    y += size + 32
  }
  ctx.font = `600 80px ${SERIF}`
  for (const text of wrap(ctx, goal.name, INNER, 2)) line(text, { font: `600 80px ${SERIF}`, color: COLOR.deep, size: 80, gap: 20 })
  y += 8
  if (place) {
    ctx.font = `500 38px ${SANS}`
    line(clip(ctx, place, INNER), { font: `500 38px ${SANS}`, color: COLOR.ink, size: 38, gap: 18 })
  }
  const when = [dates, length].filter(Boolean).join('　')
  if (when) line(when, { font: `500 34px ${SANS}`, color: COLOR.soft, size: 34 })

  const tiles = (list, height, draw) => {
    if (!list.length) return
    const gap = 20
    const width = (INNER - gap * (list.length - 1)) / list.length
    list.forEach((item, index) => {
      const x = PAD + index * (width + gap)
      box(ctx, x, y, width, height, 32, COLOR.blush, COLOR.line)
      ctx.textAlign = 'center'
      draw(item, x + width / 2, width - 24)
    })
    y += height
  }

  y += 48
  tiles(recapStats(recap), 184, ({ icon, value, label }, x, width) => {
    ctx.fillStyle = COLOR.rose
    ctx.font = `700 64px ${SANS}`
    ctx.fillText(String(value), x, y + 28)
    ctx.fillStyle = COLOR.soft
    ctx.font = `500 28px ${SANS}`
    ctx.fillText(clip(ctx, `${icon} ${label}`, width), x, y + 122)
  })

  if (places.length) {
    heading('走過的地方')
    ctx.font = `500 32px ${SANS}`
    const chipHeight = 64
    const chips = places.map(({ kind, name }) => {
      const text = clip(ctx, `${STOP_KINDS[kind].icon} ${name}`, INNER - 56)
      return { text, width: ctx.measureText(text).width + 56 }
    })
    // 排成一列一列；放不下的合併成「還有 N 個」，最後一列要留得下它
    const rows = [[]]
    let used = 0
    let shown = 0
    for (const chip of chips) {
      if (used && used + chip.width > INNER) {
        if (rows.length === MAX_ROWS) break
        rows.push([])
        used = 0
      }
      rows.at(-1).push(chip)
      used += chip.width + 16
      shown += 1
    }
    if (shown < chips.length) {
      const more = () => {
        const text = `還有 ${chips.length - shown} 個`
        return { text, width: ctx.measureText(text).width + 56, more: true }
      }
      const last = rows.at(-1)
      const total = () => last.reduce((sum, { width }) => sum + width + 16, 0) + more().width
      while (last.length && total() > INNER) {
        last.pop()
        shown -= 1
      }
      last.push(more())
    }
    ctx.textAlign = 'center'
    for (const row of rows) {
      let x = PAD
      for (const { text, width, more } of row) {
        box(ctx, x, y, width, chipHeight, 32, more ? COLOR.blush : '#ffffff', COLOR.line)
        ctx.fillStyle = more ? COLOR.rose : COLOR.ink
        ctx.fillText(text, x + width / 2, y + 15)
        x += width + 16
      }
      y += chipHeight + 16
    }
    y -= 16
  }

  if (pictures.length) {
    heading('點亮的微縮模型')
    const gap = 20
    const width = (INNER - gap * 2) / 3
    const height = width + 56
    for (let start = 0; start < pictures.length; start += 3) {
      const row = pictures.slice(start, start + 3)
      row.forEach(({ image, icon, title }, index) => {
        // 不滿三個的那一列置中
        const x = PAD + ((3 - row.length) * (width + gap)) / 2 + index * (width + gap)
        box(ctx, x, y, width, height, 32, '#ffffff', COLOR.line)
        ctx.textAlign = 'center'
        if (image) ctx.drawImage(image, x + 10, y + 6, width - 20, width - 20)
        else {
          ctx.font = `120px ${SANS}`
          ctx.fillStyle = COLOR.ink
          ctx.fillText(icon, x + width / 2, y + 70)
        }
        ctx.font = `500 28px ${SANS}`
        ctx.fillStyle = COLOR.ink
        ctx.fillText(clip(ctx, title, width - 24), x + width / 2, y + height - 52)
      })
      y += height + gap
    }
    y -= gap
    if (recap.models.length > MAX_MODELS) {
      y += 22
      line(`還有 ${recap.models.length - MAX_MODELS} 款`, { font: `500 28px ${SANS}`, color: COLOR.soft, size: 28 })
    }
  }

  const amounts = money
    ? [
        { label: '旅遊基金', amount: saving.total },
        { label: '當地花費', amount: spending?.total ?? 0 },
      ].filter(({ amount }) => amount > 0)
    : []
  if (amounts.length) {
    y += 48
    tiles(amounts, 160, ({ label, amount }, x, width) => {
      ctx.fillStyle = COLOR.soft
      ctx.font = `500 28px ${SANS}`
      ctx.fillText(label, x, y + 28)
      ctx.fillStyle = COLOR.rose
      ctx.font = `700 48px ${SANS}`
      ctx.fillText(clip(ctx, formatMoney(amount), width), x, y + 76)
    })
  }

  if (words.length) {
    heading('旅行小語')
    for (const { person, text } of words) {
      ctx.font = `400 36px ${HAND}`
      const lines = wrap(ctx, text, INNER - 140, 6)
      const height = lines.length * 54 + 44
      box(ctx, PAD, y, INNER, height, 32, '#ffffff', COLOR.line)
      ctx.fillStyle = COLOR.rose
      ctx.textAlign = 'center'
      ctx.font = `600 44px ${SERIF}`
      ctx.fillText(person, PAD + 52, y + 24)
      ctx.font = `400 36px ${HAND}`
      ctx.fillStyle = COLOR.ink
      ctx.textAlign = 'left'
      lines.forEach((content, index) => ctx.fillText(content, PAD + 104, y + 28 + index * 54))
      y += height + 20
    }
    y -= 20
  }

  // 內容不多時置中，不會下方空一大片
  const content = y + 62
  const height = Math.max(MIN_HEIGHT, content + 92)
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = height
  const page = canvas.getContext('2d')
  const paper = page.createLinearGradient(0, 0, WIDTH, height)
  paper.addColorStop(0, '#fbe3e5')
  paper.addColorStop(1, '#fbe6d2')
  page.fillStyle = paper
  page.fillRect(0, 0, WIDTH, height)
  box(page, 36, 36, WIDTH - 72, height - 72, 56, COLOR.cream)
  page.setLineDash([12, 12])
  box(page, 58, 58, WIDTH - 116, height - 116, 40, null, COLOR.goldLight)
  page.drawImage(sheet, 0, (height - 92 - content) / 2)
  page.font = `600 32px ${SERIF}`
  page.fillStyle = COLOR.gold
  page.textAlign = 'center'
  page.textBaseline = 'top'
  page.fillText('V&J的旅遊基金', WIDTH / 2, height - 118)

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('圖片沒有產生'))), 'image/png'))
}
