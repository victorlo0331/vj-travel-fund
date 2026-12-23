// 3D 舞台：renderer、畫布與柔光環境貼圖，微縮導覽與收藏櫃的 3D 預覽共用
import { NeutralToneMapping, PCFShadowMap, PMREMGenerator, WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

// WebGL 無法使用時回傳 null；onFail 在畫面中途失去 WebGL 時呼叫
export function openStage(host, onFail) {
  let renderer
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
  } catch (cause) {
    console.warn('[微縮導覽] 這台裝置無法使用 WebGL：', cause)
    return null
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setClearColor(0x000000, 0)
  // 中性色調映射：保留粉色的飽和度，不像 ACES 會把粉色洗灰
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1.0
  // 柔和陰影：只在需要時繪製，所以每幀多一次陰影渲染也不會常駐耗電
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const canvas = renderer.domElement
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  // 手指在 3D 框內的操作全部交給微縮導覽：旋轉、調俯角與縮放時整頁不會被拉動
  canvas.style.touchAction = 'none'
  host.appendChild(canvas)
  // 環境貼圖（柔光攝影棚）：給釉面、玻璃與玫瑰金反光，整體提亮、不再偏灰
  const pmrem = new PMREMGenerator(renderer)
  const studio = new RoomEnvironment()
  const environment = pmrem.fromScene(studio, 0.04).texture
  studio.traverse((node) => node.geometry?.dispose?.())
  pmrem.dispose()
  function onContextLost(event) {
    event.preventDefault()
    onFail()
  }
  canvas.addEventListener('webglcontextlost', onContextLost)
  return {
    renderer,
    canvas,
    environment,
    dispose() {
      canvas.removeEventListener('webglcontextlost', onContextLost)
      environment.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
