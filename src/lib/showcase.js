// 收藏櫃的單一模型展示：3D 預覽（可旋轉、縮放、切換白天夜晚）與展示圖（scripts/render-thumbnails.mjs）共用同一套打光
import { AmbientLight, Box3, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Vector3 } from 'three'
import { applyGlow, daylightAt, fireworksAt } from './daylight.js'
import { loadModel } from './modelLoader.js'
import { RIPPLE_TIME, createKit } from './modelParts.js'
import { loopMotion, startPlane } from './motions.js'
import { easeOut } from './miniature.js'
import { buildPlaceholder, prepareModel } from './placeholders.js'
import { openStage } from './stage.js'

export const DAY = 10.5 * 60
export const NIGHT = 20.5 * 60
const VIEW = { azimuth: 0.55, elevation: 0.46 }
const FOV = 24 // 畫面短邊的視角：直式與橫式都一樣，同一個模型在畫面正中央的正方形裡永遠長得一樣
const HALF = (FOV * Math.PI) / 360
const POSTER_VIEW = 1.2 // 等待圖比畫面正中央的正方形大多少（CollectionPreview 用同一個比例擺放），高樓與會動的零件才不會被切掉
const SETTLE_MS = 350 // 擺好後先停在等待圖的樣子，等圖淡出才開始動
const EASE_MS = 900 // 轉盤慢慢加速到定速的時間
const FRAME_MS = 33 // 約 30fps，轉盤與小動畫都夠順
const SPIN = 0.00022 // 轉盤每毫秒轉的弧度（約 28 秒一圈）
const REST_MS = 2500 // 放開後停多久繼續轉
const MIN_ZOOM = 0.45
const MAX_ZOOM = 1.5
const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

// 一個模型的場景：打光跟著模型大小調整，陰影範圍剛好包住模型
// gate：背景組裝好之後、開始佔用畫面之前的關卡，回傳 false 代表不用做了（回傳 null）
async function createScene(environment, key, gate = async () => true) {
  const kit = createKit()
  await prepareModel(kit, key, true) // 背景組裝，畫面不會卡住
  if (!(await gate())) {
    kit.dispose()
    return null
  }
  const scene = new Scene()
  scene.environment = environment
  const model = buildPlaceholder(kit, key)
  scene.add(model)
  model.updateMatrixWorld(true)
  // 尺寸只看不會動的部分：飛機、列車會飛出底座，不列入
  const box = new Box3()
  for (const child of model.children) if (child.isMesh) box.expandByObject(child)
  const size = box.getSize(new Vector3())
  const center = new Vector3(0, box.min.y + size.y * 0.46, 0)
  const reach = Math.hypot(Math.max(size.x, size.z) * 0.68, size.y * 0.5)

  const hemi = new HemisphereLight()
  const sunLight = new DirectionalLight()
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(1024, 1024)
  Object.assign(sunLight.shadow.camera, { left: -reach * 1.1, right: reach * 1.1, top: reach * 1.1, bottom: -reach * 1.1, near: 0.5, far: 34 })
  sunLight.shadow.bias = -0.0004
  sunLight.shadow.normalBias = 0.025
  sunLight.shadow.radius = 4
  const rim = new DirectionalLight()
  const fill = new AmbientLight('#FFF1F3', 0.15)
  sunLight.target.position.copy(center)
  rim.target.position.copy(center)
  scene.add(hemi, sunLight, sunLight.target, rim, rim.target, fill)

  let sun = null
  function light(minutes) {
    sun = daylightAt(minutes)
    hemi.color.set(sun.hemiSky)
    hemi.groundColor.set(sun.hemiGround)
    hemi.intensity = sun.hemiIntensity
    sunLight.color.set(sun.key)
    sunLight.intensity = sun.keyIntensity
    rim.color.set(sun.rim)
    rim.intensity = sun.rimIntensity
    scene.environmentIntensity = sun.env
    applyGlow(kit, sun.glow)
    return sun
  }
  // 太陽固定在鏡頭左前上方、邊緣光在鏡頭對面：像放在轉盤上轉，看到的每一面都有光
  function aim(camera, azimuth) {
    const lift = (Math.max(sun.lightElevation, 38) * Math.PI) / 180
    const at = azimuth - 0.75
    sunLight.position.set(Math.sin(at) * Math.cos(lift) * 12, Math.sin(lift) * 12, Math.cos(at) * Math.cos(lift) * 12).add(center)
    rim.position.set(-Math.sin(azimuth) * 8, 4.5, -Math.cos(azimuth) * 8)
  }
  function look(camera, { azimuth, elevation, distance }) {
    camera.position.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)).multiplyScalar(distance).add(center)
    camera.lookAt(center)
    aim(camera, azimuth)
  }
  // 小動畫走到第幾毫秒的樣子；0 為剛擺好的樣子，等待圖也是這一刻
  for (const { node, motion } of model.userData.motions ?? []) if (motion.type === 'plane') startPlane(node, motion, 'depart')
  function play(clock) {
    RIPPLE_TIME.value = (clock / 1000) % 10000
    for (const { node, motion } of model.userData.motions ?? []) loopMotion(node, motion, clock)
    model.userData.fireworks?.update(clock)
  }
  return {
    scene,
    model,
    light,
    look,
    play,
    distance: reach / Math.sin(HALF), // 整個模型剛好放進畫面的距離
    fit: (camera) => reach / Math.sin((camera.fov * Math.PI) / 360),
    dispose() {
      sunLight.dispose()
      scene.traverse((node) => node.userData.owned?.forEach((resource) => resource.dispose()))
      kit.dispose()
    },
  }
}

// 互動預覽。回傳 { show(key), hold(是否暫停), setNight, zoomIn, zoomOut, resetView, dispose }；WebGL 無法使用時回傳 null
export function createShowcase(host, { reduced, onFail, onReady, onDrag }) {
  const stage = openStage(host, onFail)
  if (!stage) return null
  const { renderer, canvas, environment } = stage
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 200)
  let current = null
  let asked = null // 最後要看的模型
  let turns = 0 // 第幾次要求，只有最後一次會擺上去
  let shown = null // 已經擺上去的模型
  let azimuth = VIEW.azimuth
  let elevation = VIEW.elevation
  let zoom = 1
  let minutes = DAY
  let target = DAY // 使用者選的白天或夜景；minutes 為過渡中的天色
  let frameId = 0
  let lastRender = 0
  let restUntil = 0
  let velocity = 0
  let dirty = true
  let task = null // 縮放、重設視角、日夜切換的過渡
  let disposed = false
  let heldAt = 0 // 滑動說明卡期間從什麼時候開始暫停（0 為沒有暫停）
  let clockAt = 0 // 小動畫的起點；滑動時暫停多久就往後延多久，會接著原本的位置繼續，不會跳一段
  let waiting = [] // 等滑動停下來才繼續的載入步驟

  // 載入時會佔用畫面的步驟都先過這一關：滑動中先等著，停下來才做；已經換到別款就不做
  const gateOf = (turn) => async () => {
    while (heldAt && !disposed) await new Promise((resolve) => waiting.push(resolve))
    return !disposed && turn === turns
  }
  const kick = () => {
    if (!frameId && !disposed && !heldAt && current && !document.hidden) frameId = requestAnimationFrame(frame)
  }
  function animate(duration, step) {
    const start = performance.now()
    const from = reduced ? 0 : duration
    task = (now) => {
      const p = from ? clamp((now - start) / from, 0, 1) : 1
      step(easeOut(p))
      if (p >= 1) task = null
    }
    dirty = true
    kick()
  }
  function applyLight() {
    const sun = current.light(minutes)
    current.model.userData.fireworks?.setStrength(reduced ? 0 : fireworksAt(sun.glow))
    host.style.background = `linear-gradient(165deg, ${sun.skyTop}, ${sun.skyBottom})`
  }
  function frame(now) {
    frameId = 0
    const idle = !drag && !pinch && !task && !velocity
    if (!idle || dirty || now - lastRender >= FRAME_MS) {
      const elapsed = Math.min(now - lastRender, 100)
      lastRender = now
      task?.(now)
      if (velocity) {
        azimuth += velocity
        velocity = Math.abs(velocity) < 0.0005 ? 0 : velocity * 0.93
      } else if (!reduced && idle && now > restUntil) azimuth += SPIN * elapsed * Math.min((now - restUntil) / EASE_MS, 1)
      if (!reduced) current.play(Math.max(now - clockAt, 0))
      current.look(camera, { azimuth, elevation, distance: current.distance * zoom })
      renderer.render(current.scene, camera)
      dirty = false
    }
    if (!reduced || drag || pinch || task || velocity) kick()
  }

  const touch = () => {
    restUntil = performance.now() + REST_MS
    dirty = true
    kick()
  }
  const zoomTo = (to, duration = 400) => {
    const from = zoom
    const target = clamp(to, MIN_ZOOM, MAX_ZOOM)
    animate(duration, (p) => (zoom = from + (target - from) * p))
  }

  // ---------- 拖曳旋轉、雙指與滾輪縮放 ----------
  const touches = new Map()
  let drag = null
  let pinch = null
  const spread = () => {
    const [a, b] = [...touches.values()]
    return Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1)
  }
  function onPointerDown(event) {
    if (event.button > 0) return
    canvas.setPointerCapture(event.pointerId)
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
    velocity = 0
    if (touches.size === 2) {
      drag = null
      task = null
      pinch = { distance: spread(), zoom }
    } else if (touches.size === 1) drag = { x: event.clientX, y: event.clientY, turn: 0, at: 0 }
    onDrag()
    touch()
  }
  function onPointerMove(event) {
    if (!touches.has(event.pointerId)) return
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pinch) {
      if (touches.size > 1) zoom = clamp((pinch.zoom * pinch.distance) / spread(), MIN_ZOOM, MAX_ZOOM)
    } else if (drag) {
      const turn = -(event.clientX - drag.x) * 0.009
      azimuth += turn
      elevation = clamp(elevation + (event.clientY - drag.y) * 0.006, 0.12, 1.25)
      drag = { x: event.clientX, y: event.clientY, turn: drag.turn * 0.5 + turn * 0.5, at: performance.now() }
    }
    touch()
  }
  function onPointerUp(event) {
    if (!touches.delete(event.pointerId)) return
    if (drag && !reduced && performance.now() - drag.at < 80) velocity = drag.turn
    drag = null
    if (!touches.size) pinch = null
    touch()
  }
  function onWheel(event) {
    event.preventDefault()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1
    task = null
    zoom = clamp(zoom * Math.exp(clamp(event.deltaY * unit, -120, 120) * (event.ctrlKey ? 0.01 : 0.0015)), MIN_ZOOM, MAX_ZOOM)
    touch()
  }
  const onTouchMove = (event) => event.cancelable && event.preventDefault()
  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('touchmove', onTouchMove, { passive: false })
  document.addEventListener('visibilitychange', kick)
  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.fov = Math.atan(Math.tan(HALF) / Math.min(camera.aspect, 1)) * (360 / Math.PI) // three 的 fov 是上下視角，直式畫面要換算
    camera.updateProjectionMatrix()
    dirty = true
    kick()
  })
  resize.observe(host)

  return {
    // ahead：擺好之後先在背景組裝的下一款
    async show(key, ahead) {
      if (asked === key) return // 已經擺好或正在組裝
      asked = key
      turns += 1
      if (shown === key) return onReady(key)
      const gate = gateOf(turns)
      const next = await createScene(environment, key, gate)
      if (!next) return
      next.light(target)
      await renderer.compileAsync(next.scene, camera)
      // 等待時關掉了，或已經換到別款
      if (!(await gate())) return next.dispose()
      current?.dispose()
      current = next
      shown = key
      current.play(0)
      restUntil = performance.now() + SETTLE_MS
      clockAt = restUntil
      azimuth = VIEW.azimuth
      elevation = VIEW.elevation
      zoom = 1
      velocity = 0
      task = null
      minutes = target // 載入途中才切換日夜時，也直接用選好的天色出場
      dirty = true
      applyLight()
      kick()
      onReady(key)
      if (ahead) loadModel(ahead).catch(() => {}) // 失敗時等真的看到那一款再重試
    },
    // 滑動說明卡時暫停繪製與載入，停下後接著動
    hold(held) {
      if (held === Boolean(heldAt)) return
      if (held) {
        heldAt = performance.now()
        cancelAnimationFrame(frameId)
        frameId = 0
        return
      }
      clockAt += performance.now() - heldAt
      heldAt = 0
      waiting.splice(0).forEach((resume) => resume())
      kick()
    },
    setNight(night) {
      const to = night ? NIGHT : DAY
      if (target === to) return
      target = to
      if (!current) return // 第一款還在載入，擺好時會用選好的天色
      const from = minutes
      animate(900, (p) => {
        minutes = from + (to - from) * p
        applyLight()
      })
    },
    zoomIn: () => (touch(), zoomTo(zoom / 1.5)),
    zoomOut: () => (touch(), zoomTo(zoom * 1.5)),
    resetView() {
      touch()
      velocity = 0
      const from = { azimuth, elevation, zoom }
      const turn = Math.atan2(Math.sin(VIEW.azimuth - azimuth), Math.cos(VIEW.azimuth - azimuth))
      animate(500, (p) => {
        azimuth = from.azimuth + turn * p
        elevation = from.elevation + (VIEW.elevation - from.elevation) * p
        zoom = from.zoom + (1 - from.zoom) * p
      })
    },
    dispose() {
      disposed = true
      waiting.splice(0).forEach((resume) => resume())
      cancelAnimationFrame(frameId)
      resize.disconnect()
      document.removeEventListener('visibilitychange', kick)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('touchmove', onTouchMove)
      current?.dispose()
      stage.dispose()
    },
  }
}

// 展示圖：透明背景、同一個角度（night：夜景版）。
// 擺在櫃子上的裁掉四周空白後靠下置中；poster 為預覽的等待圖，和 3D 剛擺好的第一格完全相同，不裁切（scripts/render-thumbnails.mjs 在瀏覽器裡呼叫）
export async function renderThumbnails(host, keys, { width, height, quality, night, poster }) {
  const stage = openStage(host, () => {})
  const { renderer, canvas, environment } = stage
  const big = 1400
  renderer.setPixelRatio(1)
  renderer.setSize(big, big, false)
  // 櫃子上的用長焦，擺在一起時透視一致
  const camera = new PerspectiveCamera(poster ? Math.atan(Math.tan(HALF) * POSTER_VIEW) * (360 / Math.PI) : 14, 1, 0.1, 200)
  const flat = document.createElement('canvas')
  flat.width = flat.height = big
  const context = flat.getContext('2d', { willReadFrequently: true })
  const images = {}
  for (const key of keys) {
    const { scene, model, light, look, play, fit, distance, dispose } = await createScene(environment, key)
    const sun = light(night ? NIGHT : DAY)
    if (poster) {
      play(0)
      model.userData.fireworks?.setStrength(fireworksAt(sun.glow))
    }
    look(camera, { ...VIEW, distance: poster ? distance : fit(camera) * 1.05 })
    renderer.render(scene, camera)
    context.clearRect(0, 0, big, big)
    context.drawImage(canvas, 0, 0)
    const out = document.createElement('canvas')
    out.width = width
    out.height = height
    const paint = out.getContext('2d')
    paint.imageSmoothingQuality = 'high'
    if (poster) {
      paint.drawImage(flat, 0, 0, width, height)
      images[key] = out.toDataURL('image/webp', quality)
      dispose()
      continue
    }
    const { data } = context.getImageData(0, 0, big, big)
    let [left, right, top, bottom] = [big, 0, big, 0]
    for (let y = 0; y < big; y += 1)
      for (let x = 0; x < big; x += 1)
        if (data[(y * big + x) * 4 + 3] > 8) {
          left = Math.min(left, x)
          right = Math.max(right, x)
          top = Math.min(top, y)
          bottom = Math.max(bottom, y)
        }
    const w = right - left + 1
    const h = bottom - top + 1
    // 沒有自帶底座的小物件縮小一點，和一整座場景擺在一起才不會太大
    const scale = Math.min(width / w, height / h) * (model.userData.ownBase ? 1 : 0.7)
    paint.drawImage(flat, left, top, w, h, (width - w * scale) / 2, height - h * scale, w * scale, h * scale)
    images[key] = out.toDataURL('image/webp', quality)
    dispose()
  }
  stage.dispose()
  return images
}
