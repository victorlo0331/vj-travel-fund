import { existsSync, readdirSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import releaseNotes from './src/releaseNotes.js'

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

// 產生 dist/offline.json：離線時需要的程式與樣式，由 sw.js 事先存好。各國行政區界線太大，只在看過時才存。
const offlineFile = {
  name: 'offline-file',
  apply: 'build',
  generateBundle(_, bundle) {
    const files = Object.values(bundle)
      .filter((file) => /\.(js|css)$/.test(file.fileName) && !file.facadeModuleId?.includes('/data/admin1/'))
      .map((file) => file.fileName)
    this.emitFile({ type: 'asset', fileName: 'offline.json', source: JSON.stringify(files) })
  },
}

export default defineConfig({
  base: '/vj-travel-fund/',
  define: { __APP_VERSION__: JSON.stringify(version), __MODEL_FILES__: JSON.stringify(modelFiles) },
  plugins: [react(), tailwindcss(), versionFile, offlineFile],
})
