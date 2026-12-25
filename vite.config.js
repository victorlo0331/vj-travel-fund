import { existsSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import releaseNotes from './src/releaseNotes.js'
import { startupLinks } from './scripts/startup-screens.js'

const BASE = '/vj-travel-fund/'

// 以建置時間當版本號，每次 npm run build（含 GitHub Actions 部署）都會自動更新。
const version = new Date().toISOString()

// public/models/ 裡實際存在的 .glb：微縮導覽框只讀取這些檔案，沒放的不發出請求（開發時新增檔案後要重新啟動 npm run dev）
const modelFiles = existsSync('public/models') ? readdirSync('public/models').filter((name) => name.toLowerCase().endsWith('.glb')) : []

// 產生 dist/version.json，讓開啟中的網頁檢查是否有新版本。
const versionFile = {
  name: 'version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version, releaseNotes }, null, 2) })
  },
}

// 收藏櫃的展示圖要另外產生：少了哪一款就在建置時提醒（櫃上先顯示圖示，不中止建置）
const collectionCheck = {
  name: 'collection-check',
  apply: 'build',
  async buildStart() {
    const { HOTEL_STYLES } = await import('./src/lib/hotelStyles.js')
    const missing = Object.values(HOTEL_STYLES).filter(({ placeholder }) => ['collection', 'collection-day', 'collection-night'].some((dir) => !existsSync(`src/assets/${dir}/${placeholder}.webp`)))
    if (missing.length) this.warn(`收藏櫃還沒有展示圖：${missing.map(({ label }) => label).join('、')}，請執行 npm run thumbs`)
    // 預覽下方的介紹：每款展示圖都要有一段，手機寬度最多三行
    const { MODEL_INTROS } = await import('./src/lib/modelIntros.js')
    const keys = readdirSync('src/assets/collection').map((file) => file.replace('.webp', ''))
    const wrong = keys.filter((key) => !MODEL_INTROS[key] || MODEL_INTROS[key].length > 58)
    if (wrong.length) this.warn(`收藏櫃的介紹缺少或超過 58 字：${wrong.join('、')}，請修改 src/lib/modelIntros.js`)
  },
}

// 產生 dist/offline.json：離線時需要的程式、樣式與收藏櫃展示圖，由 sw.js 事先存好。各國行政區界線太大，只在看過時才存。
// modelBaking 是瀏覽器不支援背景執行緒時才用的備用程式，內容和 modelWorker 重複，不事先存。程式排前面、圖片排後面。
const offlineFile = {
  name: 'offline-file',
  apply: 'build',
  generateBundle(_, bundle) {
    const files = Object.values(bundle)
      .filter((file) => /\.(js|css|webp)$/.test(file.fileName) && !file.facadeModuleId?.includes('/data/admin1/') && !file.facadeModuleId?.endsWith('/modelBaking.js'))
      .map((file) => file.fileName)
      .sort((a, b) => a.endsWith('.webp') - b.endsWith('.webp'))
    this.emitFile({ type: 'asset', fileName: 'offline.json', source: JSON.stringify(files) })
  },
}

// 很少改動的套件獨立成檔案：網站更新時檔名不變，不用重新下載。firebase/ai 只有用到 AI 時才載入，不放進來
const inPackage = (names) => new RegExp(`node_modules[\\\\/](?:${names})[\\\\/]`)
const codeSplitting = {
  groups: [
    { name: 'react', test: inPackage('react|react-dom|scheduler') },
    { name: 'firebase', test: inPackage('@firebase[\\\\/](?!ai[\\\\/])[^\\\\/]+|firebase[\\\\/](?!ai[\\\\/])[^\\\\/]+|idb') },
    { name: 'three', test: inPackage('three[\\\\/]build') },
  ],
}

// iPhone／iPad 的開啟圖：沒有剛好符合螢幕大小的圖時，深色模式下開啟會先黑一下
const startupScreens = {
  name: 'startup-screens',
  transformIndexHtml: () => startupLinks(BASE),
}

export default defineConfig({
  base: BASE,
  define: { __APP_VERSION__: JSON.stringify(version), __MODEL_FILES__: JSON.stringify(modelFiles) },
  // Firestore 只有 Pipeline 查詢的文字比對會用到 re2js（約 146 KB），這個網站沒有用到，換成空殼
  resolve: { alias: { re2js: fileURLToPath(new URL('./src/lib/re2jsStub.js', import.meta.url)) } },
  build: { rolldownOptions: { output: { codeSplitting } } },
  plugins: [react(), tailwindcss(), startupScreens, versionFile, collectionCheck, offlineFile],
})
