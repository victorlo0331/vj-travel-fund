// 旅遊目標的城市（goal.city，選填，最多 30 字）與里程碑地圖的行政區比對。
// 行政區界線在 src/data/admin1/{國家代號}.json（由 scripts/build-admin1.mjs 產生），
// 每個區塊有 n（中文名稱）與 a（各語言名稱與別名，以 | 分隔）。
export const MAX_CITY = 30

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

// 國家徽章上的文字：「日本 · 京都」
export const placeLabel = (countryName, city) => (city ? `${countryName} · ${city}` : countryName)
