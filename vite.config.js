import { existsSync, readdirSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import releaseNotes from './src/releaseNotes.js'

// 以建置時間當版本號，每次 npm run build（含 GitHub Actions 部署）都會自動更新。
const version = new Date().toISOString()

// public/models/ 裡實際存在的 .glb 與去背圖片（.webp／.png）：微縮導覽框只讀取這些檔案，沒放的不發出請求（開發時新增檔案後要重新啟動 npm run dev）
const modelFiles = existsSync('public/models') ? readdirSync('public/models').filter((name) => /\.(glb|webp|png)$/i.test(name)) : []

// 產生 dist/version.json，讓開啟中的網頁檢查是否有新版本。
const versionFile = {
  name: 'version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version, releaseNotes }, null, 2) })
  },
}

export default defineConfig({
  base: '/vj-travel-fund/',
  define: { __APP_VERSION__: JSON.stringify(version), __MODEL_FILES__: JSON.stringify(modelFiles) },
  plugins: [react(), tailwindcss(), versionFile],
})
