import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './dayMap.css'
import { TRAVEL_MODES, dayRouteUrl, estimateLeg, formatDuration, navigateUrl } from '../lib/itinerary.js'
import { curve, routeLegs } from '../lib/routes.js'

// 當日路線地圖（Leaflet＋Esri 淺灰底圖暖化成奶油色調，免金鑰）。
// stops：依順序的已定位站點 [{ id, label, name, lat, lng, stay?, air?, at?, address?, time?, duration? }]：
// 去程機場（air: 'out'）、住宿（stay）、各站、回程機場（air: 'back'）。
// 路線：起點（Day 1 為抵達機場，其他天為住宿）→ 各站 → 終點（最後一天為回程機場，其他天回住宿）；
// 道路折線來自 OSRM（src/lib/routes.js），住宿往返畫淡色虛線。
// unlocated：還沒定位的地點 [{ id, name, status }]，可在地圖左上角重新搜尋或修改名稱。

// 標記上的字：住宿 🏨、機場 ✈️、其他為順序編號（只允許數字，避免 HTML 注入）
const badgeOf = (stop) => (stop.stay ? '🏨' : stop.air ? '✈️' : String(Number(stop.label) || ''))
const kindText = (stop) => (stop.stay ? '今晚住宿' : stop.air === 'out' ? '✈️ 抵達機場' : stop.air === 'back' ? '✈️ 回程機場' : '')

const pinIcon = (stop, active) =>
  L.divIcon({
    className: '',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -16],
    html: `<span class="vj-pin${stop.stay ? ' vj-pin--stay' : ''}${stop.air ? ' vj-pin--air' : ''}${active ? ' vj-pin--active' : ''}">${badgeOf(stop)}</span>`,
  })

const element = (tag, className, text) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

// 氣泡內容用 DOM 組成（地點名稱是使用者輸入的文字，不能當 HTML）
function popupContent(stop, engine, mode) {
  const root = element('div')
  const head = element('div', 'vj-pop__head')
  head.append(element('span', 'vj-pop__num', badgeOf(stop)), element('span', 'vj-pop__name', stop.name))
  const meta =
    kindText(stop) ||
    [stop.time && `🕒 ${stop.time} 抵達`, stop.duration && `⌛ 停留 ${formatDuration(stop.duration)}`].filter(Boolean).join(' · ') ||
    '還沒設定時間'
  const where = stop.at && !stop.air ? `🏨 位置同 ${stop.at}` : stop.address ? `📍 ${stop.address}` : ''
  const nav = element('a', 'vj-pop__nav', '導航至此 ↗')
  nav.href = navigateUrl(engine, stop, mode)
  nav.target = '_blank'
  nav.rel = 'noreferrer'
  root.append(head, element('p', 'vj-pop__meta', meta), ...(where ? [element('p', 'vj-pop__meta', where)] : []), nav)
  return root
}

// 折線中點與那裡的前進方向（螢幕角度，Mercator 等角，縮放不影響）
function middleOf(map, path) {
  const points = path.map((latlng) => map.project(latlng, 10))
  const lengths = points.slice(1).map((point, index) => point.distanceTo(points[index]))
  let half = lengths.reduce((sum, length) => sum + length, 0) / 2
  for (const [index, length] of lengths.entries()) {
    if (half <= length || index === lengths.length - 1) {
      const a = points[index]
      const b = points[index + 1]
      const ratio = length ? Math.min(1, half / length) : 0
      const point = L.point(a.x + (b.x - a.x) * ratio, a.y + (b.y - a.y) * ratio)
      return {
        latlng: map.unproject(point, 10),
        angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      }
    }
    half -= length
  }
  return null
}

const legLabel = (angle, text) =>
  L.divIcon({
    className: '',
    iconSize: [0, 0],
    html: `<span class="vj-leg"><span class="vj-leg__arrow" style="transform:rotate(${Math.round(angle)}deg)">➜</span>${text}</span>`,
  })

const shortMinutes = (minutes) => (minutes < 60 ? `${minutes}分` : `${Math.floor(minutes / 60)}時${minutes % 60 ? `${minutes % 60}分` : ''}`)

function UnlocatedBadge({ items, onRetry, onRename, onAddress }) {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const missing = items.filter((item) => item.status !== 'loading').length
  return (
    <div className={`absolute top-2 left-2 z-[1001] ${open ? 'right-2' : 'max-w-[calc(100%-7.5rem)]'}`}>
      <button
        type="button"
        aria-expanded={open}
        className="rounded-full border border-white/90 bg-white/90 px-2.5 py-1 text-left text-[11px] font-medium text-amber-deep shadow-card backdrop-blur-md"
        onClick={() => setOpen((value) => !value)}
      >
        {missing ? `⚠️ ${items.length} 個地點未定位（點此修正）` : `📍 ${items.length} 個地點定位中…`}
      </button>
      {open && (
        <ul className="mt-1.5 max-h-52 space-y-1.5 overflow-y-auto rounded-2xl border border-white/90 bg-white/95 p-2 shadow-lift backdrop-blur-md">
          {items.map((item) => (
            <li key={item.id} className="rounded-xl bg-blush-50/80 p-2 text-xs">
              {editing?.id === item.id ? (
                <form
                  className="space-y-1"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const value = event.currentTarget.elements.value.value.trim()
                    if (value) (editing.field === 'address' ? onAddress : onRename)(item.id, value)
                    setEditing(null)
                  }}
                >
                  <p className="font-medium break-words text-ink">{editing.field === 'address' ? `📮 ${item.name} 的詳細地址` : '✏️ 修改名稱'}</p>
                  <div className="flex min-w-0 gap-1.5">
                    <input
                      name="value"
                      className="field min-h-8 w-full min-w-0 flex-1 text-xs"
                      defaultValue={editing.field === 'address' ? (item.address ?? '') : item.name}
                      placeholder={editing.field === 'address' ? '地址、經緯度或地圖分享網址' : ''}
                      maxLength={editing.field === 'address' ? 500 : 40}
                      autoFocus
                      aria-label={editing.field === 'address' ? '詳細地址' : '地點名稱'}
                    />
                    <button type="submit" className="btn btn-primary min-h-8 shrink-0 px-2 text-xs">
                      {editing.field === 'address' ? '定位' : '儲存'}
                    </button>
                  </div>
                  {editing.field === 'address' && (
                    <p className="text-[11px] leading-snug text-ink-soft">
                      例如：上海市徐匯區淮海中路1850號。還是找不到時，可以直接貼經緯度（31.2365, 121.4128）或 Google／高德地圖的分享網址，100% 精準 🎯
                    </p>
                  )}
                </form>
              ) : (
                <>
                  <p className="font-medium break-words text-ink">{item.name}</p>
                  {item.address && <p className="text-[11px] break-words text-ink-soft">📮 {item.address}</p>}
                  <p className="text-[11px] text-ink-soft">
                    {item.status === 'loading' ? '定位中…' : '找不到位置，可以填詳細地址、重新搜尋或改成地圖上的正式名稱'}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className="rounded-full bg-linear-to-r from-rose-deep to-blush-300 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-white"
                      onClick={() => setEditing({ id: item.id, field: 'address' })}
                    >
                      📮 輸入詳細地址定位
                    </button>
                    <button
                      type="button"
                      className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-rose-deep ring-1 ring-blush-200 disabled:opacity-50"
                      disabled={item.status === 'loading'}
                      onClick={() => onRetry(item.id)}
                    >
                      🔍 重新搜尋
                    </button>
                    <button
                      type="button"
                      className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-rose-deep ring-1 ring-blush-200"
                      onClick={() => setEditing({ id: item.id, field: 'name' })}
                    >
                      ✏️ 修改名稱
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function DayMap({ stops, activeId, onActive, engine, mode, unlocated = [], onRetry, onRename, onAddress }) {
  const frameRef = useRef(null)
  const rowRef = useRef(null)
  const mapRef = useRef(null)
  const routeLayerRef = useRef(null)
  const markerLayerRef = useRef(null)
  const markersRef = useRef({})
  const fittedRef = useRef('')
  const pathsRef = useRef([])
  const roadFittedRef = useRef('')
  const [roads, setRoads] = useState(null)

  const stay = stops.find((stop) => stop.stay) ?? null
  const places = useMemo(() => stops.filter((stop) => !stop.stay && !stop.air), [stops])
  const start = stops.find((stop) => stop.air === 'out') ?? stay
  const finish = stops.find((stop) => stop.air === 'back') ?? stay
  // 依序經過的點：住宿 → 各站 → 回住宿
  const sequence = useMemo(() => {
    const list = [start, ...places, finish].filter(Boolean)
    // 去掉連續重複的點（例如沒有景點時，住宿 → 住宿）
    return list.filter((stop, index) => index === 0 || stop !== list[index - 1])
  }, [start, places, finish])
  const routeKey = sequence.map((stop) => `${stop.lat},${stop.lng}`).join(';')

  useEffect(() => {
    const map = L.map(frameRef.current, {
      zoomControl: false,
      attributionControl: true,
      // 滑鼠滾輪（游標在地圖上才縮放地圖，移出即恢復捲動頁面）、雙指縮放、拖曳與雙擊放大都交給地圖
      scrollWheelZoom: true,
      wheelPxPerZoomLevel: 90,
      touchZoom: true,
      dragging: true,
      doubleClickZoom: true,
      boxZoom: false,
      // 以 1/4 級縮放，全覽時路線能貼合畫面
      zoomSnap: 0.25,
      zoomDelta: 0.5,
    })
    L.control.zoom({ position: 'bottomleft' }).addTo(map)
    map.attributionControl.setPrefix(false)
    // Esri 淺灰底圖（免金鑰；CARTO 底圖已改為需要金鑰），用 .vj-tiles 濾鏡暖化成奶油色調，再疊上地名
    const attribution =
      '© <a href="https://www.esri.com" target="_blank" rel="noreferrer">Esri</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> · <a href="https://project-osrm.org" target="_blank" rel="noreferrer">OSRM</a>'
    const esri = (name, options) =>
      L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${name}/MapServer/tile/{z}/{y}/{x}`, {
        maxNativeZoom: 16,
        maxZoom: 19,
        ...options,
      })
    esri('World_Light_Gray_Base', { className: 'vj-tiles', attribution }).addTo(map)
    esri('World_Light_Gray_Reference', { className: 'vj-tile-labels' }).addTo(map)
    map.setView([25, 121], 3)
    mapRef.current = map
    routeLayerRef.current = L.layerGroup().addTo(map)
    markerLayerRef.current = L.layerGroup().addTo(map)
    // 容器展開動畫結束後重新計算尺寸
    const timer = setTimeout(() => map.invalidateSize(), 250)
    return () => {
      clearTimeout(timer)
      map.remove()
    }
  }, [])

  // 道路折線：先畫弧線，OSRM 回來後換成真實道路
  useEffect(() => {
    let cancelled = false
    setRoads(null)
    if (sequence.length > 1) routeLegs(sequence).then((legs) => !cancelled && setRoads({ key: routeKey, legs }))
    return () => {
      cancelled = true
    }
    // routeKey 已涵蓋 sequence 的座標
  }, [routeKey])

  useEffect(() => {
    const map = mapRef.current
    const layer = routeLayerRef.current
    layer.clearLayers()
    const legs = roads?.key === routeKey ? roads.legs : sequence.slice(1).map((to, index) => ({ path: curve(sequence[index], to) }))
    pathsRef.current = legs.map((leg) => leg.path)
    legs.forEach(({ path }, index) => {
      const from = sequence[index]
      const to = sequence[index + 1]
      const hotelLeg = Boolean(from.stay || to.stay)
      if (hotelLeg) {
        L.polyline(path, {
          color: '#dca06f',
          weight: 3,
          opacity: 0.75,
          dashArray: '6 8',
          lineCap: 'round',
        }).addTo(layer)
        return
      }
      L.polyline(path, {
        color: '#ffffff',
        weight: 8,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(layer)
      L.polyline(path, {
        color: '#b14660',
        weight: 4,
        opacity: 0.92,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(layer)
      const middle = middleOf(map, path)
      const estimate = estimateLeg(from, to, mode)
      if (middle)
        L.marker(middle.latlng, {
          icon: legLabel(middle.angle, estimate ? `${TRAVEL_MODES[mode].icon} ${shortMinutes(estimate.minutes)}` : ''),
          interactive: false,
          keyboard: false,
        }).addTo(layer)
    })
    // 道路第一次畫好時再全覽一次，讓整條路線入鏡
    if (roads?.key === routeKey && roadFittedRef.current !== routeKey) {
      roadFittedRef.current = routeKey
      fitAll()
    }
    // fitAll 只讀取 ref 與 stops
  }, [roads, routeKey, sequence, mode])

  // 標記與氣泡
  useEffect(() => {
    const layer = markerLayerRef.current
    layer.clearLayers()
    markersRef.current = {}
    for (const stop of stops) {
      const marker = L.marker([stop.lat, stop.lng], {
        icon: pinIcon(stop, false),
        title: stop.name,
        keyboard: true,
        zIndexOffset: stop.stay ? 0 : 100,
      })
      marker.bindPopup(() => popupContent(stop, engine, mode), {
        className: 'vj-popup',
        closeButton: false,
        autoPanPaddingTopLeft: [24, 72],
        autoPanPaddingBottomRight: [24, 24],
      })
      marker.on('click', () => onActive?.(stop.id))
      marker.addTo(layer)
      markersRef.current[stop.id] = marker
    }
  }, [stops, engine, mode, onActive])

  function fitAll() {
    if (!stops.length) return
    const bounds = L.latLngBounds(stops.map((stop) => [stop.lat, stop.lng]))
    for (const path of pathsRef.current) for (const point of path) bounds.extend(point)
    // 上方留給工具列與未定位提示
    mapRef.current.fitBounds(bounds, { paddingTopLeft: [36, 64], paddingBottomRight: [36, 36], maxZoom: 15 })
  }

  // 站點組合改變時才重新全覽，避免點標記時畫面跳動
  useEffect(() => {
    const key = stops.map((stop) => `${stop.id}:${stop.lat},${stop.lng}`).join('|')
    if (stops.length && key !== fittedRef.current) {
      fittedRef.current = key
      fitAll()
    }
  })

  useEffect(() => {
    for (const stop of stops) markersRef.current[stop.id]?.setIcon(pinIcon(stop, stop.id === activeId))
    const marker = markersRef.current[activeId]
    if (!marker) return
    if (!mapRef.current.getBounds().pad(-0.1).contains(marker.getLatLng())) mapRef.current.panTo(marker.getLatLng(), { animate: true })
    // 卡片列捲到選中的那張（只捲動卡片列本身）
    const row = rowRef.current
    const card = row?.querySelector(`[data-stop="${CSS.escape(activeId)}"]`)
    if (row && card)
      row.scrollTo({
        left: card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2,
        behavior: 'smooth',
      })
  }, [activeId, stops])

  function focus(stop) {
    const map = mapRef.current
    const marker = markersRef.current[stop.id]
    if (!marker) return
    onActive?.(stop.id)
    // 讓標記停在畫面偏下的位置，上方留空間給氣泡
    const zoom = Math.max(map.getZoom(), 15)
    const target = map.unproject(map.project(marker.getLatLng(), zoom).subtract([0, map.getSize().y * 0.22]), zoom)
    map.flyTo(target, zoom, { duration: 0.8 })
    map.once('moveend', () => marker.openPopup())
  }

  return (
    <div className="space-y-2">
      {/* isolate：Leaflet 的圖層 z-index 很高，關在自己的堆疊裡，才不會蓋過懸浮導覽列與彈窗 */}
      <div data-no-swipe className="relative isolate h-72 w-full overflow-hidden rounded-2xl border border-white/80 shadow-card sm:h-96">
        {/* touch-none：手指在地圖上的拖曳與雙指縮放全部交給地圖，不讓頁面捲動或整頁縮放搶走 */}
        <div ref={frameRef} className="vj-map h-full w-full touch-none overscroll-contain" />
        <div className="absolute top-2 right-2 z-[1000] flex flex-col items-end gap-1.5">
          <button
            type="button"
            className="rounded-full border border-white/90 bg-white/90 px-2.5 py-1 text-[11px] font-medium text-rose-deeper shadow-card backdrop-blur-md hover:bg-white"
            aria-label="全覽當日路線"
            onClick={fitAll}
          >
            🎯 <span className="sm:hidden">全覽</span>
            <span className="hidden sm:inline">全覽當日路線</span>
          </button>
          {stops.length > 0 && (
            <a
              href={dayRouteUrl(engine, sequence.length > 1 ? sequence : stops, mode)}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-white/90 bg-white/90 px-2.5 py-1 text-[11px] font-medium text-rose-deeper shadow-card backdrop-blur-md hover:bg-white"
              aria-label="用外部地圖開啟整日路線"
            >
              🗺️ <span className="sm:hidden">外部地圖</span>
              <span className="hidden sm:inline">外部地圖開啟整日路線</span>
            </a>
          )}
        </div>
        {unlocated.length > 0 && <UnlocatedBadge items={unlocated} onRetry={onRetry} onRename={onRename} onAddress={onAddress} />}
      </div>

      {/* 已定位站點的橫向小卡列：點一下地圖飛到那裡並打開氣泡 */}
      <div ref={rowRef} data-no-swipe className="relative flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" aria-label="當日地點">
        {stops.map((stop) => {
          const active = stop.id === activeId
          return (
            <button
              key={stop.id}
              type="button"
              data-stop={stop.id}
              aria-pressed={active}
              className={`flex min-h-12 w-40 shrink-0 items-center gap-2 rounded-2xl border px-2.5 py-1.5 text-left transition-all duration-300 ${
                active ? 'border-rose-deep/40 bg-white shadow-lift' : 'border-white/80 bg-white/70 shadow-card hover:bg-white'
              }`}
              onClick={() => focus(stop)}
            >
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
                  stop.stay || stop.air ? 'bg-linear-to-br from-gold-light to-rose-deeper' : 'bg-linear-to-br from-rose-deep to-blush-300'
                }`}
              >
                {badgeOf(stop)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold text-ink">{stop.name}</span>
                <span className="block text-[11px] text-ink-soft tabular-nums">{kindText(stop) || (stop.time ? `${stop.time} 抵達` : '還沒設定時間')}</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
