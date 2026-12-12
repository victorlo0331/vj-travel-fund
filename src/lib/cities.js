// 旅遊目標的城市（goal.cities，選填、可複選，最多 10 個、每個 30 字）與里程碑地圖的行政區比對。
// 舊資料只有單一字串 city，讀取時已轉成陣列（見 services/fund.js）。
// 行政區界線在 src/data/admin1/{國家代號}.json（由 scripts/build-admin1.mjs 產生），
// 每個區塊有 n（中文名稱）與 a（各語言名稱與別名，以 | 分隔）。
export const MAX_CITY = 30
// 需與 firestore.rules 的 cities 上限一致
export const MAX_CITIES = 10

// 常見城市快速選項：[顯示名稱, 對應的行政區（英文名稱，省略代表直接比對名稱；'*' 代表整個國家）, 其他別名]
// 城市本身不是一級行政區時（例如札幌、成都），指定它所在的縣／省，地圖才能填色。
const LONDON = ['Westminster', 'Camden', 'Kensington and Chelsea', 'Islington', 'Lambeth', 'Southwark', 'Tower Hamlets', 'Hackney', 'City']
const PRESETS = {
  TW: [['台北'], ['新北'], ['基隆'], ['桃園'], ['新竹市'], ['台中'], ['南投'], ['日月潭', 'Nantou'], ['嘉義市'], ['台南'], ['高雄'], ['墾丁', 'Pingtung'], ['宜蘭'], ['花蓮'], ['台東'], ['澎湖'], ['金門']],
  JP: [
    ['東京'], ['大阪'], ['京都'], ['北海道'], ['札幌', 'Hokkaido', 'Sapporo'], ['沖繩'], ['福岡'], ['名古屋', 'Aichi', 'Nagoya'], ['橫濱', 'Kanagawa', 'Yokohama 横浜'],
    ['神戶', 'Hyogo', 'Kobe 神户'], ['奈良'], ['廣島'], ['金澤', 'Ishikawa', 'Kanazawa'], ['箱根', 'Kanagawa', 'Hakone'], ['輕井澤', 'Nagano', 'Karuizawa'], ['仙台', 'Miyagi', 'Sendai'], ['鹿兒島'],
  ],
  KR: [['首爾', 'Seoul', '서울 汉城 漢城'], ['釜山'], ['濟州', 'Jeju', '济州'], ['仁川'], ['大邱'], ['慶州', 'North Gyeongsang', 'Gyeongju'], ['江陵', 'Gangwon', 'Gangneung'], ['全州', 'North Jeolla', 'Jeonju']],
  CN: [
    ['北京'], ['上海'], ['廣州', 'Guangdong', 'Guangzhou 广州'], ['深圳', 'Guangdong', 'Shenzhen'], ['成都', 'Sichuan', 'Chengdu'], ['重慶'], ['西安', 'Shaanxi', "Xi'an"], ['杭州', 'Zhejiang', 'Hangzhou'],
    ['南京', 'Jiangsu', 'Nanjing'], ['蘇州', 'Jiangsu', 'Suzhou 苏州'], ['廈門', 'Fujian', 'Xiamen 厦门'], ['桂林', 'Guangxi', 'Guilin'], ['昆明', 'Yunnan', 'Kunming'], ['麗江', 'Yunnan', 'Lijiang 丽江'],
    ['哈爾濱', 'Heilongjiang', 'Harbin 哈尔滨'], ['三亞', 'Hainan', 'Sanya 三亚'],
  ],
  HK: [['香港', '*', 'Hong Kong'], ['尖沙咀', 'Yau Tsim Mong', 'Tsim Sha Tsui'], ['旺角', 'Yau Tsim Mong', 'Mong Kok'], ['中環', 'Central and Western', 'Central 中环'], ['銅鑼灣', 'Wan Chai', 'Causeway Bay 铜锣湾'], ['大嶼山', 'Islands', 'Lantau 迪士尼 Disneyland']],
  MO: [['澳門', '*', 'Macau Macao 澳门']],
  SG: [['新加坡', '*', 'Singapore']],
  TH: [['曼谷', 'Bangkok Metropolis', 'Bangkok'], ['清邁'], ['普吉', 'Phuket', '普吉島'], ['芭達雅', 'Chon Buri', 'Pattaya 芭提雅'], ['華欣', 'Prachuap Khiri Khan', 'Hua Hin'], ['喀比', 'Krabi', '甲米'], ['蘇美島', 'Surat Thani', 'Koh Samui'], ['大城']],
  VN: [['河內'], ['胡志明', 'Hồ Chí Minh city', 'Ho Chi Minh Saigon 西貢 西贡'], ['峴港'], ['會安', 'Quàng Nam', 'Hoi An 会安'], ['芽莊', 'Khánh Hòa', 'Nha Trang 芽庄'], ['富國島', 'Kiên Giang', 'Phu Quoc'], ['下龍灣', 'Quảng Ninh', 'Ha Long 下龙湾'], ['大叻', 'Lâm Đồng', 'Da Lat']],
  MY: [['吉隆坡'], ['檳城'], ['馬六甲'], ['沙巴'], ['亞庇', 'Sabah', 'Kota Kinabalu'], ['蘭卡威', 'Kedah', 'Langkawi'], ['新山', 'Johor', 'Johor Bahru']],
  PH: [['馬尼拉', 'Manila'], ['宿霧', 'Cebu', '宿务'], ['長灘島', 'Aklan', 'Boracay'], ['巴拉望'], ['薄荷島', 'Bohol', '保和']],
  ID: [['峇里島', 'Bali', '巴厘岛 巴里島'], ['雅加達', 'Jakarta Raya', 'Jakarta'], ['日惹', 'Yogyakarta']],
  US: [
    ['紐約', 'New York'], ['洛杉磯', 'California', 'Los Angeles LA'], ['舊金山', 'California', 'San Francisco'], ['拉斯維加斯', 'Nevada', 'Las Vegas'], ['夏威夷', 'Hawaii', '檀香山 Honolulu'],
    ['西雅圖', '華盛頓州', 'Seattle'], ['芝加哥', 'Illinois', 'Chicago'], ['波士頓', 'Massachusetts', 'Boston'], ['奧蘭多', 'Florida', 'Orlando'], ['華盛頓特區', 'District of Columbia', 'Washington DC'],
  ],
  GB: [['倫敦', LONDON, 'London 伦敦'], ['愛丁堡'], ['利物浦']],
  FR: [['巴黎'], ['尼斯', 'Alpes-Maritimes', 'Nice'], ['里昂', 'Rhône', 'Lyon'], ['馬賽', 'Bouches-du-Rhône', 'Marseille'], ['波爾多', 'Gironde', 'Bordeaux']],
  DE: [['柏林'], ['慕尼黑', 'Bayern', 'Munich München'], ['法蘭克福', 'Hessen', 'Frankfurt'], ['漢堡'], ['科隆', 'Nordrhein-Westfalen', 'Köln Cologne']],
  IT: [['羅馬', 'Roma', 'Rome 罗马'], ['米蘭', 'Milano', 'Milan'], ['威尼斯', 'Venezia', 'Venice'], ['佛羅倫斯', 'Firenze', 'Florence 翡冷翠'], ['拿坡里', 'Napoli', 'Naples 那不勒斯']],
  ES: [['巴塞隆納'], ['馬德里', 'Madrid'], ['塞維亞', 'Sevilla', 'Seville'], ['格拉納達']],
  CH: [['蘇黎世', 'Zürich', 'Zurich'], ['琉森', 'Lucerne', 'Luzern'], ['日內瓦', 'Genève', 'Geneva'], ['因特拉肯', 'Bern', 'Interlaken 少女峰'], ['策馬特', 'Valais', 'Zermatt']],
  AT: [['維也納', 'Wien', 'Vienna'], ['薩爾斯堡', 'Salzburg'], ['哈修塔特', 'Oberösterreich', 'Hallstatt']],
  CZ: [['布拉格', 'Prague', 'Praha'], ['庫倫洛夫', 'Jihočeský', 'Český Krumlov CK小鎮']],
  NL: [['阿姆斯特丹', 'Noord-Holland', 'Amsterdam']],
  GR: [['雅典', 'Attiki', 'Athens'], ['聖托里尼', 'Notio Aigaio', 'Santorini 圣托里尼']],
  TR: [['伊斯坦堡', 'Istanbul'], ['卡帕多奇亞', 'Nevsehir', 'Cappadocia'], ['棉堡', 'Denizli', 'Pamukkale'], ['安塔利亞', 'Antalya']],
  AE: [['杜拜', 'Dubay', 'Dubai 迪拜'], ['阿布達比', 'Abu Dhabi']],
  EG: [['開羅', 'Al Qahirah', 'Cairo 开罗'], ['吉薩', 'Al Jizah', 'Giza 金字塔'], ['路克索', 'Luxor']],
  IS: [['雷克雅維克', 'Reykjavík', 'Reykjavik 雷克雅未克']],
  AU: [['雪梨', 'New South Wales', 'Sydney 悉尼'], ['墨爾本', 'Victoria', 'Melbourne'], ['布里斯本', 'Queensland', 'Brisbane'], ['黃金海岸', 'Queensland', 'Gold Coast'], ['凱恩斯', 'Queensland', 'Cairns'], ['伯斯', 'Western Australia', 'Perth']],
  NZ: [['奧克蘭', 'Auckland'], ['皇后鎮', 'Otago', 'Queenstown'], ['基督城', 'Canterbury', 'Christchurch']],
  CA: [['溫哥華', 'British Columbia', 'Vancouver'], ['多倫多', 'Ontario', 'Toronto'], ['蒙特婁', 'Québec', 'Montreal'], ['班夫', 'Alberta', 'Banff']],
  IN: [['新德里', 'Delhi', 'New Delhi'], ['孟買', 'Maharashtra', 'Mumbai'], ['果阿'], ['齋浦爾', 'Rajasthan', 'Jaipur']],
}

// 常見城市的經緯度 [經度, 緯度]，給世界全景地圖畫「已去過城市光點」；鍵是上面快速選項的顯示名稱
const COORDS = {
  TW: { 台北: [121.56, 25.04], 新北: [121.47, 25.01], 基隆: [121.74, 25.13], 桃園: [121.3, 24.99], 新竹市: [120.97, 24.8], 台中: [120.68, 24.14], 南投: [120.97, 23.83], 日月潭: [120.91, 23.86], 嘉義市: [120.45, 23.48], 台南: [120.21, 22.99], 高雄: [120.3, 22.63], 墾丁: [120.8, 21.95], 宜蘭: [121.75, 24.75], 花蓮: [121.6, 23.99], 台東: [121.14, 22.76], 澎湖: [119.58, 23.57], 金門: [118.32, 24.44] },
  JP: { 東京: [139.69, 35.69], 大阪: [135.5, 34.69], 京都: [135.77, 35.01], 北海道: [142.86, 43.42], 札幌: [141.35, 43.06], 沖繩: [127.68, 26.21], 福岡: [130.4, 33.59], 名古屋: [136.91, 35.18], 橫濱: [139.64, 35.44], 神戶: [135.2, 34.69], 奈良: [135.8, 34.68], 廣島: [132.46, 34.39], 金澤: [136.66, 36.56], 箱根: [139.11, 35.23], 輕井澤: [138.6, 36.35], 仙台: [140.87, 38.27], 鹿兒島: [130.56, 31.6] },
  KR: { 首爾: [126.98, 37.57], 釜山: [129.08, 35.18], 濟州: [126.53, 33.5], 仁川: [126.71, 37.46], 大邱: [128.6, 35.87], 慶州: [129.22, 35.86], 江陵: [128.88, 37.75], 全州: [127.15, 35.82] },
  CN: { 北京: [116.4, 39.9], 上海: [121.47, 31.23], 廣州: [113.26, 23.13], 深圳: [114.06, 22.54], 成都: [104.07, 30.57], 重慶: [106.55, 29.56], 西安: [108.94, 34.34], 杭州: [120.16, 30.27], 南京: [118.8, 32.06], 蘇州: [120.59, 31.3], 廈門: [118.09, 24.48], 桂林: [110.29, 25.27], 昆明: [102.83, 24.88], 麗江: [100.23, 26.86], 哈爾濱: [126.53, 45.8], 三亞: [109.51, 18.25] },
  HK: { 香港: [114.17, 22.32], 尖沙咀: [114.17, 22.3], 旺角: [114.17, 22.32], 中環: [114.16, 22.28], 銅鑼灣: [114.18, 22.28], 大嶼山: [113.95, 22.26] },
  MO: { 澳門: [113.54, 22.19] },
  SG: { 新加坡: [103.82, 1.35] },
  TH: { 曼谷: [100.5, 13.76], 清邁: [98.99, 18.79], 普吉: [98.39, 7.88], 芭達雅: [100.88, 12.93], 華欣: [99.96, 12.57], 喀比: [98.91, 8.09], 蘇美島: [100.06, 9.51], 大城: [100.57, 14.35] },
  VN: { 河內: [105.85, 21.03], 胡志明: [106.7, 10.78], 峴港: [108.22, 16.05], 會安: [108.33, 15.88], 芽莊: [109.19, 12.24], 富國島: [103.96, 10.29], 下龍灣: [107.08, 20.95], 大叻: [108.46, 11.94] },
  MY: { 吉隆坡: [101.69, 3.14], 檳城: [100.33, 5.41], 馬六甲: [102.25, 2.19], 沙巴: [117, 5.3], 亞庇: [116.07, 5.98], 蘭卡威: [99.8, 6.35], 新山: [103.76, 1.49] },
  PH: { 馬尼拉: [120.98, 14.6], 宿霧: [123.89, 10.32], 長灘島: [121.92, 11.97], 巴拉望: [118.74, 9.74], 薄荷島: [124.14, 9.85] },
  ID: { 峇里島: [115.19, -8.41], 雅加達: [106.85, -6.21], 日惹: [110.37, -7.8] },
  US: { 紐約: [-74.01, 40.71], 洛杉磯: [-118.24, 34.05], 舊金山: [-122.42, 37.77], 拉斯維加斯: [-115.14, 36.17], 夏威夷: [-157.86, 21.31], 西雅圖: [-122.33, 47.61], 芝加哥: [-87.63, 41.88], 波士頓: [-71.06, 42.36], 奧蘭多: [-81.38, 28.54], 華盛頓特區: [-77.04, 38.91] },
  GB: { 倫敦: [-0.13, 51.51], 愛丁堡: [-3.19, 55.95], 利物浦: [-2.98, 53.41] },
  FR: { 巴黎: [2.35, 48.86], 尼斯: [7.26, 43.7], 里昂: [4.84, 45.76], 馬賽: [5.37, 43.3], 波爾多: [-0.58, 44.84] },
  DE: { 柏林: [13.4, 52.52], 慕尼黑: [11.58, 48.14], 法蘭克福: [8.68, 50.11], 漢堡: [9.99, 53.55], 科隆: [6.96, 50.94] },
  IT: { 羅馬: [12.5, 41.9], 米蘭: [9.19, 45.46], 威尼斯: [12.32, 45.44], 佛羅倫斯: [11.26, 43.77], 拿坡里: [14.27, 40.85] },
  ES: { 巴塞隆納: [2.17, 41.39], 馬德里: [-3.7, 40.42], 塞維亞: [-5.98, 37.39], 格拉納達: [-3.6, 37.18] },
  CH: { 蘇黎世: [8.54, 47.38], 琉森: [8.31, 47.05], 日內瓦: [6.14, 46.2], 因特拉肯: [7.86, 46.69], 策馬特: [7.75, 46.02] },
  AT: { 維也納: [16.37, 48.21], 薩爾斯堡: [13.04, 47.81], 哈修塔特: [13.65, 47.56] },
  CZ: { 布拉格: [14.44, 50.08], 庫倫洛夫: [14.32, 48.81] },
  NL: { 阿姆斯特丹: [4.9, 52.37] },
  GR: { 雅典: [23.73, 37.98], 聖托里尼: [25.43, 36.39] },
  TR: { 伊斯坦堡: [28.98, 41.01], 卡帕多奇亞: [34.83, 38.64], 棉堡: [29.12, 37.92], 安塔利亞: [30.71, 36.9] },
  AE: { 杜拜: [55.27, 25.2], 阿布達比: [54.37, 24.45] },
  EG: { 開羅: [31.24, 30.04], 吉薩: [31.13, 29.98], 路克索: [32.64, 25.69] },
  IS: { 雷克雅維克: [-21.94, 64.15] },
  AU: { 雪梨: [151.21, -33.87], 墨爾本: [144.96, -37.81], 布里斯本: [153.03, -27.47], 黃金海岸: [153.43, -28.02], 凱恩斯: [145.77, -16.92], 伯斯: [115.86, -31.95] },
  NZ: { 奧克蘭: [174.76, -36.85], 皇后鎮: [168.66, -45.03], 基督城: [172.64, -43.53] },
  CA: { 溫哥華: [-123.12, 49.28], 多倫多: [-79.38, 43.65], 蒙特婁: [-73.57, 45.5], 班夫: [-115.57, 51.18] },
  IN: { 新德里: [77.21, 28.61], 孟買: [72.88, 19.08], 果阿: [74.12, 15.3], 齋浦爾: [75.79, 26.91] },
}

const presetsOf = (code) => (PRESETS[code] ?? []).map(([name, region, aliases = '']) => ({ name, region, aliases: aliases.split(' ').filter(Boolean) }))

// 快速選項只需要名稱
export const cityOptions = (code) => presetsOf(code).map(({ name }) => name)

// 簡繁常見差異、全形空白、變音符號等都統一，讓「上海」「上海市」「Shanghai」「Kyōto」都能比對
const VARIANTS = Object.fromEntries([...'臺縣區島灣東門廣慶蘇爾濟濱龍會繩沖澤莊兒馬羅達維亞華國黃漢嶼長頓盧倫紐約檳鎮關鳥靜岡葉'].map((char, index) => [char, '台县区岛湾东门广庆苏尔济滨龙会绳冲泽庄儿马罗达维亚华国黄汉屿长顿卢伦纽约槟镇关鸟静冈叶'[index]]))
const CJK_SUFFIXES = ['特别自治市', '特别自治道', '广域市', '特别市', '自治区', '大都会', '都会区', '酋长国', '大区', '省', '县', '市', '府', '州', '都', '道', '区', '郡', '邦', '岛']
const LATIN_SUFFIX = /\s+(metropolitan city|special city|metropolis|prefecture|province|city|state|county|region)$|-do$/

function normalize(text) {
  return [...text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().trim()]
    .map((char) => VARIANTS[char] ?? char)
    .join('')
    .replace(LATIN_SUFFIX, (match, _group, offset, whole) => (whole.length - match.length >= 3 ? '' : match))
    .replace(/[\s\-'’.·・,，()（）]/g, '')
}

const isCjk = (text) => /\p{Script=Han}/u.test(text)

function stripSuffix(text) {
  if (!isCjk(text)) return text
  const suffix = CJK_SUFFIXES.find((end) => text.endsWith(end) && text.length - end.length >= 2)
  return suffix ? text.slice(0, -suffix.length) : text
}

const keysOf = (text) => {
  const full = normalize(text)
  return { full, short: stripSuffix(full) }
}

// 0：不相符；3：完全相同；2：去掉「市／縣／省」等字尾後相同；1：開頭相同（至少兩個漢字或四個字母）
function score(query, name) {
  const target = keysOf(name)
  if (!query.full || !target.full) return 0
  if (query.full === target.full) return 3
  if (query.short === target.short) return 2
  const [shorter, longer] = query.short.length <= target.short.length ? [query.short, target.short] : [target.short, query.short]
  const enough = isCjk(shorter) ? shorter.length >= 2 : shorter.length >= 4
  return enough && longer.startsWith(shorter) ? 1 : 0
}

const namesOf = (feature) => [feature.properties.n, ...(feature.properties.a ? feature.properties.a.split('|') : [])]
const bestScore = (query, feature) => Math.max(...namesOf(feature).map((name) => score(query, name)))

// 回傳城市對應的區塊索引；找不到時回傳空陣列。分數相同的區塊（例如新竹縣與新竹市）一起填色。
export function matchRegions(features, code, city) {
  const text = city?.trim()
  if (!text) return []
  const query = keysOf(text)
  const preset = presetsOf(code).find((item) => [item.name, ...item.aliases].some((name) => score(query, name) >= 2))
  if (preset?.region === '*') return features.map((_, index) => index)
  if (preset?.region) {
    const regions = [preset.region].flat().map(keysOf)
    return features.flatMap((feature, index) => (regions.some((region) => bestScore(region, feature) >= 2) ? [index] : []))
  }
  const scores = features.map((feature) => bestScore(query, feature))
  const best = Math.max(0, ...scores)
  return best === 0 ? [] : scores.flatMap((value, index) => (value === best ? [index] : []))
}

// 城市的經緯度：比對快速選項（含別名、簡繁、去掉市／縣字尾）；沒收錄的城市回傳 null，由呼叫端退回國家中心
export function cityPoint(code, city) {
  const text = city?.trim()
  if (!text) return null
  const query = keysOf(text)
  const preset = presetsOf(code).find((item) => [item.name, ...item.aliases].some((name) => score(query, name) >= 2))
  return (preset && COORDS[code]?.[preset.name]) ?? null
}

// 同一座城市不重複加入（「上海」與「上海市」、「臺北」與「台北」視為同一座）
export const sameCity = (a, b) => score(keysOf(a), b) >= 2

// 國家徽章上的文字：「中國 · 上海、蘇州」；超過 3 座城市時寫成「中國 · 上海、蘇州 等 4 城市」
export function placeLabel(countryName, cities = []) {
  if (cities.length === 0) return countryName
  if (cities.length <= 3) return `${countryName} · ${cities.join('、')}`
  return `${countryName} · ${cities.slice(0, 2).join('、')} 等 ${cities.length} 城市`
}
