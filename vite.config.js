import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import releaseNotes from './src/releaseNotes.js'

// 以建置時間當版本號，每次 npm run build（含 GitHub Actions 部署）都會自動更新。
const version = new Date().toISOString()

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
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react(), tailwindcss(), versionFile],
})
