// 微縮模型的展示圖（由 npm run thumbs 產生）：收藏櫃與旅行回顧共用；還沒有圖時回傳 undefined，由畫面改用圖示
const IMAGES = import.meta.glob('../assets/collection/*.webp', { eager: true, query: '?url', import: 'default' })
export const imageOf = (key) => IMAGES[`../assets/collection/${key}.webp`]
