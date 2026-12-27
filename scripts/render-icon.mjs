// APP 圖示：npm run icon
// 把 scripts/icon.js 的 3D 場景畫成 public/ 裡的各尺寸圖示。改過造型後要重畫並一起提交。
// 需要電腦上有 Playwright（全域安裝即可，不列入專案套件）
import { createRequire } from 'node:module'
import { statSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
// Android 會把 maskable 裁成圓形等形狀，主角縮小到中間才不會被切到
const SHOTS = [
  { fit: 1, files: { 'favicon-48.png': 48, 'apple-touch-icon.png': 180, 'icon-192.png': 192, 'icon-512.png': 512 } },
  { fit: 0.76, files: { 'icon-maskable-512.png': 512 } },
]
const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } })
  page.on('pageerror', (error) => console.error(error.message))
  for (const { fit, files } of SHOTS) {
    await page.goto(`${server.resolvedUrls.local[0]}scripts/icon.html?fit=${fit}`)
    await page.waitForFunction('window.done', null, { timeout: 120000 })
    for (const [file, size] of Object.entries(files)) {
      // 每次縮一半再縮到目標大小，小圖才不會有鋸齒
      const url = await page.evaluate((size) => {
        let from = document.getElementById('c')
        for (let width = from.width; width > size; ) {
          width = Math.max(size, width / 2)
          const to = Object.assign(document.createElement('canvas'), { width, height: width })
          const pen = to.getContext('2d')
          pen.imageSmoothingQuality = 'high'
          pen.drawImage(from, 0, 0, width, width)
          from = to
        }
        return from.toDataURL('image/png')
      }, size)
      writeFileSync(`public/${file}`, Buffer.from(url.split(',')[1], 'base64'))
      console.log(`${file} ${(statSync(`public/${file}`).size / 1024).toFixed(0)} KB`)
    }
  }
} finally {
  await browser.close()
  await server.close()
}
