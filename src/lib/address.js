// 地址正規化：繁轉簡、去掉樓層室號、產生逐層放寬的查詢字串，以及解析貼上的經緯度或地圖分享網址。
// 純函式，給 src/lib/geocode.js 與畫面共用。

// 繁轉簡：地址與地名常見字的對照表（每兩個字一組：繁、簡），沒收錄的字維持原樣
const PAIRS =
  '區区號号層层樓楼寧宁陽阳東东門门島岛灣湾臺台廣广場场館馆飯饭國国際际機机鐵铁車车橋桥頭头鎮镇縣县鄉乡莊庄園园圖图書书華华興兴開开發发業业廠厂處处學学醫医藥药寶宝貿贸廈厦單单棟栋豐丰慶庆龍龙鳳凤鳥鸟馬马魚鱼雲云風风長长張张陳陈劉刘楊杨黃黄趙赵吳吴孫孙錢钱鄭郑謝谢羅罗蘇苏韓韩馮冯鄧邓蕭萧葉叶許许盧卢蔣蒋濟济漢汉滬沪蘭兰遼辽陝陕貴贵齊齐魯鲁閩闽贛赣瀋沈嶺岭線线環环鐘钟灘滩濱滨澤泽濤涛瀾澜滙汇匯汇滿满漁渔溝沟鹽盐礦矿錦锦繡绣綠绿紅红藍蓝銀银閣阁塢坞壩坝墳坟壇坛廟庙觀观宮宫禮礼樂乐舊旧嶼屿峽峡嶽岳關关隴陇衛卫護护濕湿陸陆隊队陣阵陰阴隱隐險险隨随階阶鄰邻郵邮遊游運运過过達达遠远適适遷迁選选遺遗邊边還还進进這这連连週周農农輕轻輝辉軍军軒轩載载轉转輪轮賓宾賣卖買买貨货費费資资質质購购讀读誠诚語语說说設设計计記记訂订詩诗認认謙谦議议證证診诊調调財财貝贝負负賀贺賈贾賢贤員员問问啟启團团圍围聖圣壽寿夢梦夾夹奧奥妝妆實实寫写對对導导尋寻屆届屬属帶带幣币幫帮廳厅廢废彎弯從从徑径復复戲戏戶户擇择據据攝摄會会樣样標标樹树橫横檢检歐欧歲岁歷历氣气決决況况沖冲淨净淺浅測测濃浓熱热燈灯燒烧營营爐炉爾尔牆墙獅狮獨独現现瑪玛產产畫画異异當当療疗盤盘監监盡尽確确碼码礎础種种稱称穩稳窯窑競竞筆笔節节範范簡简糧粮紀纪約约級级純纯紙纸細细終终組组結结絲丝經经維维網网緣缘總总練练織织續续聯联聲声肅肃腦脑臨临舉举艦舰藝艺萬万薩萨蘆芦蠶蚕補补裝装見见規规視视親亲覽览訊讯該该貓猫賽赛趕赶躍跃軟软輛辆辦办邁迈醬酱釀酿鋪铺錄录鍋锅鏡镜閉闭間间閘闸雙双雜杂雞鸡離离難难電电靜静韻韵頁页順顺頓顿領领頻频題题額额顏颜願愿類类顯显飛飞飲饮餅饼饅馒駐驻驛驿體体髮发鬥斗鮮鲜鴨鸭鵝鹅鶴鹤鹵卤麗丽麥麦麵面黨党齒齿龜龟傳传備备價价儀仪億亿優优僑侨們们個个偉伟側侧內内兩两冊册劇剧勞劳動动務务勝胜協协卻却參参噴喷圓圆壓压塊块墊垫奪夺嫻娴寬宽崗岗嶗崂帥帅師师幹干庫库廂厢彙汇徵征憶忆戰战拋抛掃扫換换揚扬擁拥擴扩數数斷断時时晉晋暢畅曬晒條条棧栈楓枫樁桩檔档櫃柜權权殘残烏乌煙烟燦灿爭争猶犹獎奖甕瓮畢毕盜盗碩硕禪禅窩窝竇窦筍笋籃篮籠笼紋纹紡纺統统絕绝綜综緻致縮缩繩绳羨羡習习聽听職职脫脱膠胶臉脸臟脏舖铺艙舱莖茎蓋盖蔥葱薑姜薦荐蘋苹虛虚蝦虾蠟蜡衝冲裏里裡里製制複复覺觉觸触詢询試试話话誌志課课請请論论諮咨講讲謎谜讓让豬猪貼贴賞赏賴赖蹤踪軌轨較较輯辑輸输辭辞遞递遙遥遜逊鄒邹釋释針针鈴铃鉛铅銅铜銷销鋼钢錯错鍵键鎖锁鑰钥閱阅闆板闊阔隻只雖虽霧雾靈灵響响頂顶項项預预頸颈顧顾颱台飄飘養养餘余饋馈駛驶騎骑驗验驚惊鳴鸣麼么黴霉點点龐庞嘆叹噸吨嚐尝壞坏壯壮夥伙奮奋婦妇嬰婴寵宠專专將将屍尸岡冈峴岘嵐岚廬庐彥彦徹彻恆恒惡恶惱恼愛爱態态慣惯慮虑憑凭懷怀戀恋擊击擔担擠挤擬拟攜携敗败敵敌晝昼暈晕曆历朧胧棲栖榮荣構构槍枪樞枢檯台櫻樱欄栏歡欢殺杀氫氢沒没溫温滅灭滾滚滯滞漲涨潔洁潛潜澀涩濁浊瀏浏灑洒灕漓為为無无煥焕爺爷牽牵犧牺狀状狹狭獄狱獲获瑋玮璣玑瓊琼甌瓯畝亩瘋疯皺皱盞盏眾众矯矫硯砚礙碍祿禄禦御稅税穀谷窮穷竊窃築筑篩筛簽签籤签粵粤糾纠納纳紐纽紹绍絨绒給给絡络綁绑綢绸綫线緊紧緒绪編编緩缓緯纬縫缝繞绕繪绘繫系纜缆罈坛罰罚聞闻聰聪脈脉腳脚膚肤艱艰茲兹荊荆萊莱蓮莲蔔卜蕪芜薊蓟蘊蕴蟲虫蠻蛮術术袞衮襪袜覓觅訪访評评詞词詳详誕诞誼谊諧谐諾诺謀谋謠谣譽誉豈岂豔艳貢贡販贩貸贷賃赁賜赐賦赋贈赠贊赞跡迹踐践軸轴輔辅輩辈轄辖轟轰辯辩遲迟邏逻醞酝醜丑釣钓鈕钮鉅钜銘铭鋁铝鋒锋錫锡鍾钟鎢钨鏈链鑑鉴鑽钻閃闪閔闵闖闯闡阐陘陉雋隽雛雏霽霁靚靓韋韦頒颁頌颂頗颇頤颐顆颗顛颠颯飒飢饥飽饱飾饰餃饺餓饿饒饶馳驰駁驳駕驾駱骆騰腾驅驱驕骄驢驴髒脏鬧闹魷鱿鯉鲤鯨鲸鱗鳞鴻鸿鵬鹏鶯莺鷹鹰鹼碱齋斋鄲郸澱淀涇泾鬆松甯宁舘馆餚肴亞亚瀘泸塵尘豎竖來来後后於于漿浆曉晓樸朴濰潍傑杰劍剑勁劲澇涝槳桨徠徕疊叠臥卧箋笺誰谁讚赞艷艳驪骊鬱郁籲吁罷罢壹壹貳贰陶陶廚厨蕩荡磚砖滷卤館馆鐺铛灣湾藺蔺邨村閭闾衖弄'
const T2S = new Map()
for (let index = 0; index + 1 < PAIRS.length; index += 2) if (PAIRS[index] !== PAIRS[index + 1]) T2S.set(PAIRS[index], PAIRS[index + 1])

export const toSimplified = (text) => Array.from(String(text ?? ''), (char) => T2S.get(char) ?? char).join('')

const HAN = '\\u3400-\\u9fff'
const hasHan = (text) => new RegExp(`[${HAN}]`).test(text ?? '')

// 樓層、房室、棟座等定位服務查不到的細節（中英文、簡繁都處理）
const DETAIL_PATTERNS = [
  /[（(][^（）()]*[)）]/g, // 括號補充說明
  /[A-Za-z]?\d+\s*[-~～至到]\s*[A-Za-z]?\d+\s*[层層楼樓fF]/g, // 2-5層
  /(?:地下|负|負)?[A-Za-z]?\d+\s*(?:层|層|楼|樓)(?![㐀-鿿]*[路街道巷弄])/g, // 1層、B1樓
  /\b[Bb]\d+\b/g, // B1
  /\b\d+\s*[Ff]\b/g, // 3F
  /[A-Za-z0-9一二三四五六七八九十]+\s*(?:区|區)(?=$|[\s\dA-Za-z一二三四五六七八九十-])/g, // C區（中文名的行政區不動）
  /[A-Za-z0-9-]+\s*(?:室|房|铺|鋪|号铺|號鋪)/g, // 1203室、商鋪
  /[A-Za-z0-9一二三四五六七八九十]+\s*(?:栋|棟|幢|座|单元|單元)/g, // A座、3棟、2單元
  /(?:\d+|[一二三四五六七八九十]+)\s*(?:号楼|號樓)/g,
]

// 第 1 層：逗號轉空格、繁轉簡（中國大陸）、剝掉樓層室號
export function cleanAddress(text, { simplify = false } = {}) {
  let value = String(text ?? '')
    .replace(/[,，、;；|]/g, ' ')
    .replace(/　/g, ' ')
  if (simplify) value = toSimplified(value)
  for (const pattern of DETAIL_PATTERNS) value = value.replace(pattern, ' ')
  // 門牌號之後剩下的樓層殘渣（例如「503号 层」）一併去掉
  value = value.replace(/(\d+(?:-\d+)?\s*[号號])[^\s]*$/, '$1')
  return value.replace(/\s+/g, ' ').trim()
}

const ROAD = new RegExp(`([${HAN}A-Za-z0-9]{1,12}?(?:大道|公路|胡同|路|街|道|巷|弄|里))\\s*(\\d+(?:-\\d+)?\\s*[号號])?`)

// 拆出城市與「路名＋門牌」；城市取第一個沒有數字、也不是路名的詞（或呼叫端給的城市）
function partsOf(cleaned, city) {
  let text = cleaned
  const tokens = text.split(' ').filter(Boolean)
  let found = city ? String(city).replace(/[市省]$/, '') : ''
  if (!found) {
    const first = tokens[0] ?? ''
    const named = first.match(new RegExp(`^([${HAN}]{2,3}?)(?:市|省)`))
    if (named) found = named[1]
    else if (tokens.length > 1 && new RegExp(`^[${HAN}]{2,4}$`).test(first) && !ROAD.test(first)) found = first.replace(/[市省]$/, '')
  }
  // 去掉省、市、區／縣（只在路名前面）
  text = text
    .split(' ')
    .map((token) =>
      token
        .replace(new RegExp(`^[${HAN}]{2,3}(?:省|自治区|自治區)`), '')
        .replace(new RegExp(`^[${HAN}]{2,3}市`), '')
        .replace(new RegExp(`^[${HAN}]{1,5}?(?:区|區|县|縣)`), ''),
    )
    .filter((token) => token && token !== found)
    .join('')
  const road = text.match(ROAD)
  return { city: found, road: road?.[1] ?? '', number: road?.[2]?.replace(/\s/g, '') ?? '' }
}

// 名稱括號內的地標詞：「雲和夜泊飯店（上海環球港店）」→「上海環球港」
export function landmarkOf(name) {
  const inner = String(name ?? '')
    .match(/[（(]([^（）()]+)[)）]/)?.[1]
    ?.trim()
  if (!inner) return ''
  const bare = inner.replace(/(?:分店|店|館|馆)$/, '').trim()
  return bare.length >= 2 && hasHan(bare) ? bare : ''
}

// 沒有路名的鄉下地址：「上海浦东新区六灶镇七星村157号」→ 區＋鎮＋村（OpenStreetMap 在鄉下幾乎沒有門牌，只能查到村或鎮）
const VILLAGE = new RegExp(
  `([${HAN}]{1,6}?(?:新区|新區|区|區|县|縣))?([${HAN}]{1,6}?(?:镇|鎮|乡|鄉|街道))([${HAN}]{1,8}?(?:新村|社区|社區|村))?`,
)
export function villageOf(cleaned, city) {
  let text = String(cleaned ?? '').replace(/\s/g, '')
  text = text.replace(new RegExp(`^[${HAN}]{2,3}(?:省|自治区|自治區)`), '')
  if (city) text = text.replace(new RegExp(`^${city}市?`), '')
  else text = text.replace(new RegExp(`^[${HAN}]{2,3}市`), '')
  const match = text.match(VILLAGE)
  if (!match) return null
  const [, district = '', town, village = ''] = match
  return { district, town, village }
}
const coreWord = (text) => String(text ?? '').replace(/(?:新村|社区|社區|街道|村|镇|鎮|乡|鄉)$/, '')

// 逐層放寬的地址查詢字串（已去重）：exact 為完整清洗、城市＋路名＋門牌與「區＋鎮＋村」，loose 為城市＋路名；road 為路名。
// town 為只查到鄉鎮的約略位置（最後才查，結果要標示 approx），expect 給 Photon 檢查結果用
export function addressQueries(address, { city, simplify = false } = {}) {
  if (!address) return { exact: [], loose: [], road: '', villages: [], towns: [] }
  const convert = (text) => (simplify ? toSimplified(text) : text)
  const cleaned = cleanAddress(address, { simplify })
  const { city: found, road, number } = partsOf(cleaned, city && convert(city))
  const cityText = found ? `${found}${simplify ? '市' : ''}` : ''
  const exact = [cleaned, road && number && `${cityText}${road}${number}`]
  const loose = [road && `${cityText}${road}`]
  const place = road ? null : villageOf(cleaned, found)
  const unique = (list) => [...new Set(list.filter(Boolean))]
  const villages = place?.village
    ? unique([`${cityText}${place.district}${place.town}${place.village}`, `${place.district}${place.town}${place.village}`, `${place.town}${place.village}`]).map((text) => ({
        text,
        expect: coreWord(place.village),
      }))
    : []
  const towns = place ? unique([`${cityText}${place.district}${place.town}`, `${place.district}${place.town}`]).map((text) => ({ text, expect: coreWord(place.town) })) : []
  return { exact: unique(exact), loose: unique(loose), road, villages, towns }
}

// Google 地圖與高德的短網址（maps.app.goo.gl、surl.amap.com）裡沒有座標，純前端也展不開
export const isShortMapLink = (text) => /(?:maps\.app\.goo\.gl|goo\.gl\/maps|surl\.amap\.com)/i.test(String(text ?? ''))

// ---- 經緯度與地圖分享網址 ----

// 高德等中國地圖用 GCJ-02 座標，換回 WGS84（地圖與導航用的座標系）
function gcjToWgs(lat, lng) {
  if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271) return { lat, lng }
  const a = 6378245
  const ee = 0.00669342162296594
  const x = lng - 105
  const y = lat - 35
  const wave = (2 * Math.sin(6 * x * Math.PI) + 2 * Math.sin(2 * x * Math.PI)) * (20 / 3)
  let dLat = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x)) + wave
  dLat += ((20 * Math.sin(y * Math.PI) + 40 * Math.sin((y / 3) * Math.PI)) * 2) / 3
  dLat += ((160 * Math.sin((y / 12) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30)) * 2) / 3
  let dLng = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x)) + wave
  dLng += ((20 * Math.sin(x * Math.PI) + 40 * Math.sin((x / 3) * Math.PI)) * 2) / 3
  dLng += ((150 * Math.sin((x / 12) * Math.PI) + 300 * Math.sin((x / 30) * Math.PI)) * 2) / 3
  const rad = (lat / 180) * Math.PI
  const magic = 1 - ee * Math.sin(rad) ** 2
  dLat = (dLat * 180) / (((a * (1 - ee)) / (magic * Math.sqrt(magic))) * Math.PI)
  dLng = (dLng * 180) / ((a / Math.sqrt(magic)) * Math.cos(rad) * Math.PI)
  return { lat: lat - dLat, lng: lng - dLng }
}

const round = (value) => Number(value.toFixed(6))
function pointOf(first, second, { lngFirst = false, gcj = false } = {}) {
  let lat = Number(lngFirst ? second : first)
  let lng = Number(lngFirst ? first : second)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  // 順序寫反（第一個超過 90）時自動對調
  if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) [lat, lng] = [lng, lat]
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null
  const point = gcj ? gcjToWgs(lat, lng) : { lat, lng }
  return { lat: round(point.lat), lng: round(point.lng) }
}

const NUM = '(-?\\d{1,3}\\.\\d+)'

// 貼上的經緯度（「31.2365, 121.4128」「31.2365°N 121.4128°E」）或 Google／高德地圖網址 → { lat, lng }；不是座標時回傳 null
export function parseCoords(input) {
  let text = String(input ?? '').trim()
  if (!text) return null
  try {
    text = decodeURIComponent(text)
  } catch {
    // 不是合法的網址編碼就照原樣解析
  }
  if (/amap\.com|gaode\.com|autonavi/i.test(text)) {
    const match = text.match(new RegExp(`(?:position|location|lnglat|to|from|q|center)=${NUM},\\s*${NUM}`, 'i'))
    return match ? pointOf(match[1], match[2], { lngFirst: true, gcj: true }) : null
  }
  if (/^https?:|maps\.|goo\.gl/i.test(text)) {
    const pin = text.match(new RegExp(`!3d${NUM}!4d${NUM}`))
    if (pin) return pointOf(pin[1], pin[2])
    const query = text.match(new RegExp(`[?&](?:q|query|ll|destination|center|daddr)=(?:loc:)?${NUM},\\s*\\+?${NUM}`, 'i'))
    if (query) return pointOf(query[1], query[2])
    const at = text.match(new RegExp(`@${NUM},${NUM}`))
    return at ? pointOf(at[1], at[2]) : null
  }
  const plain = text.match(new RegExp(`^\\(?\\s*${NUM}\\s*°?\\s*([NS])?\\s*[,，\\s]\\s*${NUM}\\s*°?\\s*([EW])?\\s*\\)?$`, 'i'))
  if (!plain) return null
  const sign = (value, hemisphere, negative) => (hemisphere?.toUpperCase() === negative ? -Math.abs(value) : Number(value))
  return pointOf(sign(plain[1], plain[2], 'S'), sign(plain[3], plain[4], 'W'))
}
