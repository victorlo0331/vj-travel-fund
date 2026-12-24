// iPhone／iPad 開啟圖（apple-touch-startup-image）的螢幕清單，vite.config.js 與 render-startup-screens.mjs 共用。
// iOS 要求圖片和螢幕一樣大，沒有符合的就顯示空白或黑底；出新機型時在這裡加一筆，再執行 npm run startup。
// [寬, 高, 像素比]，單位為點，只有直向（manifest 鎖定直向）
export const SCREENS = [
  [440, 956, 3], // iPhone 16／17 Pro Max
  [430, 932, 3], // iPhone 14 Pro Max、15 Plus／Pro Max、16 Plus
  [428, 926, 3], // iPhone 12／13 Pro Max、14 Plus
  [420, 912, 3], // iPhone Air
  [414, 896, 3], // iPhone XS Max、11 Pro Max
  [414, 896, 2], // iPhone XR、11
  [414, 736, 3], // iPhone 8 Plus
  [402, 874, 3], // iPhone 16 Pro、17、17 Pro
  [393, 852, 3], // iPhone 14 Pro、15、15 Pro、16
  [390, 844, 3], // iPhone 12、13、14、16e
  [375, 812, 3], // iPhone X、11 Pro、12／13 mini
  [375, 667, 2], // iPhone 8、SE
  [320, 693, 3], // 開啟「放大顯示」的 6.1 吋機型
  [320, 568, 2], // iPhone SE 第一代、放大顯示的 4.7 吋機型
  [744, 1133, 2], // iPad mini
  [768, 1024, 2],
  [810, 1080, 2],
  [820, 1180, 2],
  [834, 1112, 2],
  [834, 1194, 2],
  [834, 1210, 2],
  [1024, 1366, 2],
  [1032, 1376, 2],
]

export const fileOf = ([width, height, ratio]) => `startup/${width * ratio}x${height * ratio}.png`

export const startupLinks = (base) =>
  SCREENS.map((screen) => ({
    tag: 'link',
    injectTo: 'head',
    attrs: {
      rel: 'apple-touch-startup-image',
      media: `screen and (device-width: ${screen[0]}px) and (device-height: ${screen[1]}px) and (-webkit-device-pixel-ratio: ${screen[2]}) and (orientation: portrait)`,
      href: base + fileOf(screen),
    },
  }))
