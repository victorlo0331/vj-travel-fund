import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

// 當日路線地圖：OpenStreetMap 免費圖資（Leaflet），依行程順序畫編號標記與連線。
// stops 為 [{ id, label, name, lat, lng, stay }]，點標記會呼叫 onSelect(id)。
const pin = (label, stay, active) =>
  L.divIcon({
    className: '',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `<span style="display:flex;width:30px;height:30px;align-items:center;justify-content:center;border-radius:9999px;border:2px solid #fff;font:700 12px/1 system-ui,sans-serif;color:#fff;background:${
      stay ? 'linear-gradient(135deg,#dca06f,#a85f6b)' : 'linear-gradient(135deg,#b14660,#edaab3)'
    };box-shadow:0 0 0 ${active ? '5px rgba(177,70,96,.35)' : '0 transparent'},0 4px 10px rgba(150,55,79,.35);transform:scale(${active ? 1.15 : 1});transition:transform .2s">${label}</span>`,
  })

export default function DayMap({ stops, activeId, onSelect }) {
  const frameRef = useRef(null)
  const mapRef = useRef(null)
  const layerRef = useRef(null)
  const markersRef = useRef({})
  const fittedRef = useRef('')

  useEffect(() => {
    const map = L.map(frameRef.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(map)
    map.setView([25, 121], 3)
    mapRef.current = map
    layerRef.current = L.layerGroup().addTo(map)
    // 容器展開動畫結束後重新計算尺寸
    const timer = setTimeout(() => map.invalidateSize(), 250)
    return () => {
      clearTimeout(timer)
      map.remove()
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    layer.clearLayers()
    markersRef.current = {}
    if (stops.length === 0) return
    const points = stops.map((stop) => [stop.lat, stop.lng])
    if (points.length > 1) {
      L.polyline(points, { color: '#ffffff', weight: 7, opacity: 0.9 }).addTo(layer)
      L.polyline(points, { color: '#b14660', weight: 3.5, dashArray: '2 8', lineCap: 'round' }).addTo(layer)
    }
    for (const stop of stops) {
      const marker = L.marker([stop.lat, stop.lng], { icon: pin(stop.label, stop.stay, false), title: stop.name, keyboard: true })
      marker.on('click', () => onSelect?.(stop.id))
      marker.bindTooltip(stop.name, { direction: 'top', offset: [0, -14] })
      marker.addTo(layer)
      markersRef.current[stop.id] = marker
    }
    // 站點組合改變時才重新對焦，避免點標記時畫面跳動
    const key = stops.map((stop) => `${stop.id}:${stop.lat},${stop.lng}`).join('|')
    if (key !== fittedRef.current) {
      fittedRef.current = key
      map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 15 })
    }
  }, [stops, onSelect])

  useEffect(() => {
    for (const stop of stops) markersRef.current[stop.id]?.setIcon(pin(stop.label, stop.stay, stop.id === activeId))
    const active = markersRef.current[activeId]
    if (active) mapRef.current.panTo(active.getLatLng(), { animate: true })
  }, [activeId, stops])

  // isolate：Leaflet 的圖層 z-index 很高，關在自己的堆疊裡，才不會蓋過懸浮導覽列與彈窗
  return <div ref={frameRef} data-no-swipe className="isolate h-64 w-full overflow-hidden rounded-2xl border border-white/80 shadow-card sm:h-80" />
}
