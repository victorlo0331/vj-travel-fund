// 旅遊目標可選的國家／地區。目標只存 countryCode（ISO 兩碼），中文名稱由這裡對照。
// numeric 對應世界地圖資料的國家代碼；point 給地圖上畫不出國界的小島與城市，改用圓點標示。
export const REGIONS = ['亞洲', '歐洲', '美洲', '大洋洲', '中東與非洲']

const list = [
  ['TW', '台灣', 'Taiwan', '158', '亞洲'],
  ['JP', '日本', 'Japan', '392', '亞洲'],
  ['KR', '韓國', 'South Korea', '410', '亞洲'],
  ['CN', '中國', 'China', '156', '亞洲'],
  ['HK', '香港', 'Hong Kong', '344', '亞洲', [114.17, 22.32]],
  ['MO', '澳門', 'Macau', '446', '亞洲', [113.54, 22.19]],
  ['TH', '泰國', 'Thailand', '764', '亞洲'],
  ['VN', '越南', 'Vietnam', '704', '亞洲'],
  ['SG', '新加坡', 'Singapore', '702', '亞洲', [103.82, 1.35]],
  ['MY', '馬來西亞', 'Malaysia', '458', '亞洲'],
  ['PH', '菲律賓', 'Philippines', '608', '亞洲'],
  ['ID', '印尼', 'Indonesia', '360', '亞洲'],
  ['KH', '柬埔寨', 'Cambodia', '116', '亞洲'],
  ['LA', '寮國', 'Laos', '418', '亞洲'],
  ['MM', '緬甸', 'Myanmar', '104', '亞洲'],
  ['IN', '印度', 'India', '356', '亞洲'],
  ['NP', '尼泊爾', 'Nepal', '524', '亞洲'],
  ['LK', '斯里蘭卡', 'Sri Lanka', '144', '亞洲'],
  ['MV', '馬爾地夫', 'Maldives', '462', '亞洲', [73.51, 3.2]],
  ['MN', '蒙古', 'Mongolia', '496', '亞洲'],
  ['GB', '英國', 'United Kingdom', '826', '歐洲'],
  ['IE', '愛爾蘭', 'Ireland', '372', '歐洲'],
  ['FR', '法國', 'France', '250', '歐洲'],
  ['DE', '德國', 'Germany', '276', '歐洲'],
  ['IT', '義大利', 'Italy', '380', '歐洲'],
  ['ES', '西班牙', 'Spain', '724', '歐洲'],
  ['PT', '葡萄牙', 'Portugal', '620', '歐洲'],
  ['CH', '瑞士', 'Switzerland', '756', '歐洲'],
  ['AT', '奧地利', 'Austria', '040', '歐洲'],
  ['NL', '荷蘭', 'Netherlands', '528', '歐洲'],
  ['BE', '比利時', 'Belgium', '056', '歐洲'],
  ['CZ', '捷克', 'Czechia', '203', '歐洲'],
  ['HU', '匈牙利', 'Hungary', '348', '歐洲'],
  ['PL', '波蘭', 'Poland', '616', '歐洲'],
  ['GR', '希臘', 'Greece', '300', '歐洲'],
  ['HR', '克羅埃西亞', 'Croatia', '191', '歐洲'],
  ['DK', '丹麥', 'Denmark', '208', '歐洲'],
  ['SE', '瑞典', 'Sweden', '752', '歐洲'],
  ['NO', '挪威', 'Norway', '578', '歐洲'],
  ['FI', '芬蘭', 'Finland', '246', '歐洲'],
  ['IS', '冰島', 'Iceland', '352', '歐洲'],
  ['RU', '俄羅斯', 'Russia', '643', '歐洲'],
  ['US', '美國', 'United States', '840', '美洲'],
  ['CA', '加拿大', 'Canada', '124', '美洲'],
  ['MX', '墨西哥', 'Mexico', '484', '美洲'],
  ['BR', '巴西', 'Brazil', '076', '美洲'],
  ['AR', '阿根廷', 'Argentina', '032', '美洲'],
  ['PE', '秘魯', 'Peru', '604', '美洲'],
  ['CL', '智利', 'Chile', '152', '美洲'],
  ['AU', '澳洲', 'Australia', '036', '大洋洲'],
  ['NZ', '紐西蘭', 'New Zealand', '554', '大洋洲'],
  ['GU', '關島', 'Guam', '316', '大洋洲', [144.79, 13.44]],
  ['PW', '帛琉', 'Palau', '585', '大洋洲', [134.58, 7.51]],
  ['FJ', '斐濟', 'Fiji', '242', '大洋洲'],
  ['AE', '阿聯酋', 'United Arab Emirates UAE Dubai 杜拜', '784', '中東與非洲'],
  ['TR', '土耳其', 'Turkey Türkiye', '792', '中東與非洲'],
  ['EG', '埃及', 'Egypt', '818', '中東與非洲'],
  ['MA', '摩洛哥', 'Morocco', '504', '中東與非洲'],
  ['ZA', '南非', 'South Africa', '710', '中東與非洲'],
  ['KE', '肯亞', 'Kenya', '404', '中東與非洲'],
]

export const COUNTRIES = list.map(([code, name, english, numeric, region, point]) => ({ code, name, english, numeric, region, point }))
export const countryOf = (code) => COUNTRIES.find((country) => country.code === code)

// 中文、英文或兩碼代號都可以搜尋
export function searchCountries(text) {
  const query = text.trim().toLowerCase()
  if (!query) return COUNTRIES
  return COUNTRIES.filter(({ code, name, english }) => `${code} ${name} ${english}`.toLowerCase().includes(query))
}

// 各國的解鎖狀態：必須有目標選了這個國家，且該目標有存入紀錄或已經出發。
// 回傳 { 國家代號: { country, goals, trips, deposited, departed, saving, unlocked } }；saving 表示有已開始存錢、還沒出發的目標
// trips 是這個國家每個目標的城市與進度：{ id, name, cities, departed, deposited, balance, target, unlocked }
export function countryStats(goals, transactions, goalBalances = {}) {
  const stats = {}
  for (const goal of goals) {
    const country = countryOf(goal.countryCode)
    if (!country) continue
    const stat = (stats[country.code] ??= { country, goals: [], trips: [], deposited: 0, departed: false, saving: false, unlocked: false })
    const departed = goal.status === 'completed'
    let deposited = 0
    for (const item of transactions) {
      if (item.goalId === goal.id && item.type === 'deposit') deposited += item.amount
    }
    stat.goals.push(goal.name)
    stat.trips.push({
      id: goal.id,
      name: goal.name,
      cities: goal.cities ?? [],
      departed,
      deposited,
      balance: goalBalances[goal.id] ?? 0,
      target: goal.targetAmount,
      unlocked: departed || deposited > 0,
    })
    stat.deposited += deposited
    if (departed) stat.departed = true
    // 有還沒出發、且已經開始存錢的目標：地圖上整個國家會柔和呼吸
    else if (deposited > 0) stat.saving = true
  }
  for (const stat of Object.values(stats)) stat.unlocked = stat.departed || stat.deposited > 0
  return stats
}
