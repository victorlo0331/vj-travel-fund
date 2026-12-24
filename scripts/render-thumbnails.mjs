// 收藏櫃的展示圖：npm run thumbs [模型 key …]
// 沒有指定 key 時只補還沒有圖的模型；npm run thumbs -- --all 全部重畫；改過某個模型的造型後，指定它的 key 重畫
// 用 vite 開發伺服器載入模型、在無頭 Chromium 裡算圖，每款三張，都存成 {key}.webp（資料夾見 LOOKS）。需要電腦上有 Playwright（全域安裝即可，不列入專案套件）
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
// 第一張擺在櫃子上；後兩張是預覽等模型擺好時的白天與夜景，和 3D 剛擺好的第一格完全相同
const LOOKS = [
  { dir: 'src/assets/collection', width: 440, height: 440, quality: 0.86 },
  { dir: 'src/assets/collection-day', width: 800, height: 800, quality: 0.8, poster: true },
  { dir: 'src/assets/collection-night', width: 800, height: 800, quality: 0.8, poster: true, night: true },
]

for (const { dir } of LOOKS) mkdirSync(dir, { recursive: true })
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const base = `http://127.0.0.1:${server.httpServer.address().port}/vj-travel-fund/`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', (error) => console.error(error))
  await page.goto(`${base}scripts/thumbnails.html`)
  const all = await page.evaluate(async (root) => (await import(`${root}src/lib/collection.js`)).COLLECTION.map(({ key }) => key), base)
  const args = process.argv.slice(2)
  const named = args.filter((arg) => !arg.startsWith('--'))
  const unknown = named.filter((key) => !all.includes(key))
  if (unknown.length) throw new Error(`沒有這個模型：${unknown.join('、')}`)
  const everything = named.length > 0 || args.includes('--all')
  const jobs = (named.length ? named : all).flatMap((key) => LOOKS.map((look) => ({ key, look, file: `${look.dir}/${key}.webp` }))).filter(({ file }) => everything || !existsSync(file))
  for (const { key, look, file } of jobs) {
    const image = await page.evaluate(
      async ([root, name, size]) => {
        await document.fonts.ready
        const { renderThumbnails } = await import(`${root}src/lib/showcase.js`)
        return (await renderThumbnails(document.body, [name], size))[name]
      },
      [base, key, look],
    )
    const bytes = Buffer.from(image.split(',')[1], 'base64')
    writeFileSync(file, bytes)
    console.log(`${file} ${(bytes.length / 1024).toFixed(0)} KB`)
  }
  console.log(`完成 ${jobs.length} 張，共 ${all.length} 款`)
} finally {
  await browser.close()
  await server.close()
}
