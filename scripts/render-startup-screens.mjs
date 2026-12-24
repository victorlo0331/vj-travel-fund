// iPhone／iPad 開啟圖：npm run startup
// 把 index.html 的開場動畫停在第一格，照每種螢幕大小截圖存成 public/startup/*.png，開啟圖和動畫才接得起來。
// 改過開場動畫的造型或 startup-screens.js 的清單後要重畫。需要電腦上有 Playwright（全域安裝即可，不列入專案套件）
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { SCREENS, fileOf } from './startup-screens.js'

const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('public/startup', { recursive: true })
const html = readFileSync('index.html', 'utf8')
  .replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/<link [^>]*>/g, '')
const browser = await chromium.launch()
try {
  for (const screen of SCREENS) {
    const [width, height, deviceScaleFactor] = screen
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor })
    await page.setContent(html)
    await page.evaluate(() =>
      document.getAnimations().forEach((animation) => {
        animation.pause()
        animation.currentTime = 0
      }),
    )
    await page.screenshot({ path: `public/${fileOf(screen)}` })
    await page.close()
    console.log(`${fileOf(screen)} ${(statSync(`public/${fileOf(screen)}`).size / 1024).toFixed(0)} KB`)
  }
} finally {
  await browser.close()
}
