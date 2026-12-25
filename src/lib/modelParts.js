// 微縮模型的共用零件：材質色票、幾何零件、組裝器（builder）與依材質合併（bake）
// placeholders.js（簡易占位模型）與 dioramas.js（粉色等角微縮場景）共用
import {
  BackSide, BufferAttribute, BufferGeometry, DoubleSide, Float32BufferAttribute,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  LatheGeometry,
  Matrix3,
  Matrix4,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Quaternion,
  Sphere,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// ---------- 材質 ----------
const FINISHES = {
  matte: { roughness: 0.78, sheen: 0.5, sheenColor: new Color('#FFE6EE'), sheenRoughness: 0.7 },
  satin: { roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35 },
  glaze: { roughness: 0.34, clearcoat: 0.8, clearcoatRoughness: 0.18 },
  metal: { roughness: 0.3, metalness: 0.7 },
  glass: { roughness: 0.06, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.5 },
  mist: { roughness: 0.9, transparent: true, opacity: 0.4, depthWrite: false }, // 溫泉蒸氣：半透明的霧
  shade: { roughness: 1, transparent: true, opacity: 0.12, depthWrite: false }, // 橋洞與岸邊的柔和陰影（半透明深色遮罩）
  awning: { roughness: 0.12, transparent: true, opacity: 0.72, depthWrite: false }, // 雨棚玻璃：比欄杆厚實
  pane: { roughness: 0.08, transparent: true, opacity: 0.38, depthWrite: false }, // 半透明玻璃欄杆
  aurora: { roughness: 1, transparent: true, opacity: 0.8, depthWrite: false, side: DoubleSide }, // 極光
  lagoon: { roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.2, transparent: true, opacity: 0.46, depthWrite: false }, // 清澈潟湖：看得見海底
  glow: { roughness: 0.45, emissive: new Color('#FFE3BD'), emissiveIntensity: 0.55 }, // 路燈燈罩：暖白微光
}

// 色票：[顏色, 質感]
export const SWATCHES = {
  cream: ['#FFF3E6', 'matte'],
  creamDeep: ['#F3D8C3', 'matte'],
  stone: ['#F0DED3', 'matte'],
  pink: ['#F5B5C8', 'satin'],
  pinkSoft: ['#FCD6E1', 'matte'],
  pinkDeep: ['#E8879F', 'glaze'],
  rose: ['#D8668A', 'glaze'],
  berry: ['#C2456D', 'glaze'],
  gold: ['#E2AE98', 'metal'],
  white: ['#FFFCFA', 'satin'],
  glass: ['#E6DBFF', 'glass'],
  glassPink: ['#F6CFE0', 'glass'],
  water: ['#EBD3F2', 'glass'],
  canal: ['#6FA39B', 'glass'], // 七里山塘河道：青綠河水，水波為細長流動的波紋（RIPPLES.canal）
  shade: ['#7A4F72', 'shade'],
  leaf: ['#F3A6BF', 'matte'],
  boardTop: ['#FFF1E4', 'matte'],
  boardSide: ['#F6C3D2', 'satin'],
  path: ['#F7D7CF', 'matte'],
  ring: ['#E8879F', 'glaze'],
  // 微縮場景（dioramas.js）：霧玫瑰＋奶油的建築色、灰粉路面、鼠尾草綠草地
  wall: ['#F4DCD1', 'matte'],
  dusty: ['#DDA39B', 'satin'],
  roof: ['#CF8580', 'glaze'],
  roofDeep: ['#AF6B6C', 'glaze'],
  window: ['#C59EA3', 'glaze'],
  cabin: ['#B98E96', 'glaze'], // 飛機客艙窗與擋風玻璃：入夜後比建築窗戶更亮（MiniatureGuide 的 GLOWS）
  road: ['#CDC1BE', 'matte'],
  grass: ['#D3CD9D', 'matte'],
  green: ['#A9B57E', 'matte'],
  blossom: ['#EFA9B6', 'matte'],
  copper: ['#DCA595', 'metal'],
  skyGlass: ['#EBCBD0', 'glass'],
  brick: ['#C98676', 'matte'],
  tarmac: ['#B7A9A8', 'matte'], // 機場跑道
  tile: ['#9C7882', 'matte'], // 水鄉黛瓦
  wood: ['#B98C7C', 'matte'],
  ochre: ['#EBCB98', 'matte'], // 廟宇黃牆
  willow: ['#BCC491', 'matte'],
  // 地區旅館（dioramas.js 的中式／歐式／美式／日式旅館）
  snow: ['#FFFFFF', 'matte'], // 積雪
  thatch: ['#D69A93', 'matte'], // 合掌造茅草屋頂
  pine: ['#9FAE86', 'matte'], // 松樹
  pool: ['#CFE6E3', 'glass'], // 泳池、溫泉、溪流（淡湖水綠）
  sand: ['#EED5C0', 'matte'], // 沙漠地面
  rock: ['#D69482', 'matte'], // 紅岩
  rockDeep: ['#BF7A6B', 'matte'],
  adobe: ['#F3D9CB', 'matte'], // 土坯牆
  hedge: ['#A3B07C', 'matte'], // 修剪樹籬
  steam: ['#FFFFFF', 'mist'], // 溫泉蒸氣
  jade: ['#A7C4BA', 'satin'], // 中式樑枋彩畫
  // 寺院與旅館共用：奶油白牆、粉玫瑰圓柱
  templeWall: ['#F5EFEA', 'matte'],
  pillar: ['#C97B84', 'matte'],
  // 西園寺：霧玫瑰瓦頂、草地、灰石鋪面、湖石、青綠池水、樹木與僧袍
  roseTile: ['#B87A7C', 'matte'],
  roseTileDeep: ['#9E6166', 'matte'],
  lawn: ['#ABB188', 'matte'],
  flagstone: ['#CDC6C0', 'matte'],
  joint: ['#B0A6A0', 'matte'],
  rockLight: ['#DAD1CD', 'matte'],
  taihu: ['#B9B1B1', 'matte'],
  lake: ['#7FA8A0', 'glass'],
  lotusLeaf: ['#86A67A', 'matte'],
  sage: ['#A9B284', 'matte'],
  ginkgo: ['#DFC67E', 'matte'],
  ginkgoDeep: ['#CDB66C', 'matte'],
  moss: ['#94A273', 'matte'],
  willowLeaf: ['#A6B77C', 'matte'],
  bark: ['#A67F6C', 'matte'],
  petal: ['#F9D3DA', 'matte'],
  bronze: ['#B08A5E', 'metal'],
  monk: ['#DE9150', 'matte'],
  slate: ['#7E7B86', 'matte'],
  shrine: ['#8C4A4E', 'matte'],
  // 七里山塘：黛瓦、杉木、竹篷、紅燈籠與陶盆
  inkTile: ['#716C76', 'matte'],
  inkRidge: ['#55505A', 'matte'],
  cedar: ['#946048', 'matte'],
  cedarDeep: ['#7A4B3B', 'matte'],
  straw: ['#D9BC8C', 'matte'],
  lanternRed: ['#E5776C', 'satin'],
  clay: ['#B9785F', 'matte'],
  // 中式旅館：淡灰瓦、深褐木作與玫瑰色門框
  suzhouTile: ['#93979B', 'matte'],
  suzhouRidge: ['#74787E', 'matte'],
  suzhouWood: ['#75503F', 'matte'],
  suzhouWoodDeep: ['#573A2E', 'matte'],
  // 寒山寺：青瓦、朱漆木作
  azureTile: ['#6D889F', 'matte'],
  azureRidge: ['#4F6A82', 'matte'],
  cinnabar: ['#9E4C3F', 'matte'],
  cinnabarDeep: ['#74382F', 'matte'],
  templeOchre: ['#D9A65E', 'matte'], // 寒山寺：江南黃牆
  gateRose: ['#D08A84', 'matte'],
  jadePond: ['#5E9C8C', 'glass'], // 曲池：翠綠池水，和七里山塘河道同款細長水波
  // 都市飯店：米色石材、古銅金屬、透光客房、柚木與泳池
  limestone: ['#EADCCB', 'matte'],
  pavement: ['#DCD3CC', 'matte'],
  asphalt: ['#918D91', 'matte'],
  bronze: ['#9C7A66', 'satin'],
  bronzeDeep: ['#6B544A', 'satin'],
  suiteLit: ['#E9BE86', 'satin'], // 開著燈的房間：入夜更亮（GLOWS）
  suiteDim: ['#A08D84', 'glaze'], // 拉上窗簾、沒開燈的房間
  linen: ['#FBF1E4', 'matte'],
  teak: ['#B58A66', 'matte'],
  railGlass: ['#D5E4E4', 'pane'], // 玻璃欄杆與玻璃雨遮（半透明）
  lagoon: ['#6CC3CB', 'glass'], // 屋頂泳池與噴水池
  poolStep: ['#A9DDE0', 'satin'],
  pearl: ['#F7F2EE', 'glaze'],
  champagne: ['#D9BC96', 'glaze'],
  champagneMatte: ['#CDAE8A', 'matte'], // 大門雨棚頂面
  graphite: ['#5E575C', 'glaze'],
  autoGlass: ['#4F4A52', 'glaze'],
  // 迪士尼樂園：粉色童話城堡、灰石城牆、藍瓦與金邊、糖果色店屋與遊樂設施
  castlePink: ['#EBC8C2', 'matte'],
  castleTrim: ['#F3E3D6', 'matte'],
  castleBlue: ['#6E93BC', 'satin'],
  castleBlueDeep: ['#4C6F99', 'satin'],
  castleStone: ['#BDB0A8', 'matte'],
  castleStoneLight: ['#D3C8BF', 'matte'],
  castleStoneDeep: ['#A3958D', 'matte'],
  gilt: ['#DDB163', 'satin'],
  promenade: ['#E4D2C8', 'matte'],
  parkStreet: ['#C6BDBB', 'matte'],
  parkLawn: ['#A8B583', 'matte'],
  parkLeaf: ['#8FA668', 'matte'],
  parkLeafDeep: ['#728C57', 'matte'],
  spruce: ['#5F7F5E', 'matte'],
  parkRock: ['#ABA5A3', 'matte'],
  parkRockLight: ['#C6C0BC', 'matte'],
  parkIron: ['#4E4A50', 'satin'],
  parkFoam: ['#CDE8E8', 'satin'],
  parkSky: ['#BCD5E6', 'satin'],
  parkAqua: ['#86C6C4', 'satin'],
  parkButter: ['#F2D78E', 'satin'],
  rosePale: ['#EDB7B9', 'satin'],
  stationBrick: ['#C98F84', 'matte'],
  slateRoof: ['#7F8799', 'matte'],
  slateRoofDeep: ['#656C7E', 'matte'],
  // 環球影城：霧玫瑰與奶油色的片廠大門、玫瑰金地球儀、鐵皮攝影棚、鏽鐵水上舞台、灰石城堡與恐龍
  uniCream: ['#EFDCCB', 'matte'],
  uniCreamLight: ['#F6E9DC', 'matte'],
  uniTrim: ['#F8EEE4', 'matte'],
  uniPink: ['#E6BDB3', 'matte'],
  uniRose: ['#C98783', 'matte'],
  uniRoseDeep: ['#A9686A', 'matte'],
  uniLetter: ['#FBEBDC', 'satin'],
  uniTeal: ['#7FAFAA', 'satin'],
  uniGlobe: ['#CF938E', 'satin'],
  uniLand: ['#F1D9CA', 'satin'],
  uniGlobeLine: ['#E3B5AC', 'satin'],
  uniMist: ['#F2FBFB', 'mist'],
  uniPave: ['#E9D9CE', 'matte'],
  uniPaveRose: ['#DDB8AF', 'matte'],
  uniPaveDeep: ['#C9A59D', 'matte'],
  uniStreet: ['#BDB1AE', 'matte'],
  uniDirt: ['#CDB08F', 'matte'],
  uniLagoonBed: ['#8FB9B4', 'matte'],
  uniLake: ['#5F9FA3', 'lagoon'], // 中央潟湖：半透明，順流的細長水波
  uniBrickLine: ['#D9A99C', 'matte'],
  lagoonDeep: ['#79B3B6', 'glass'], // 小水池與激流水道（不透明的湖水綠）
  uniStage: ['#DDD0BF', 'matte'],
  uniStageLight: ['#EADFD0', 'matte'],
  uniRoof: ['#B9AFAB', 'matte'],
  uniRoofLight: ['#C8BFBA', 'matte'],
  uniRoofDeep: ['#9C918E', 'matte'],
  uniSteel: ['#CFC9C7', 'satin'],
  uniIron: ['#80676A', 'satin'], // 消防梯、車輪等深色金屬（暖灰，不用黑色）
  uniRail: ['#CC7F80', 'satin'],
  uniRailLight: ['#EBC3BC', 'satin'],
  uniRailDeep: ['#B56A6D', 'satin'],
  uniRust: ['#A8694E', 'matte'],
  uniRustLight: ['#C58B68', 'matte'],
  uniRustDeep: ['#80503F', 'matte'],
  uniCastle: ['#B5A79B', 'matte'],
  uniCastleLight: ['#CFC3B7', 'matte'],
  uniCastleDeep: ['#998B81', 'matte'],
  uniSlate: ['#6F7587', 'matte'],
  uniSlateLight: ['#868C9C', 'matte'],
  uniSlateDeep: ['#5C6173', 'matte'],
  uniRock: ['#B09C8D', 'matte'],
  uniRockLight: ['#C7B5A6', 'matte'],
  uniRockDeep: ['#958274', 'matte'],
  uniTimber: ['#9A6B50', 'matte'],
  uniTimberDeep: ['#7B5442', 'matte'],
  uniLoco: ['#B04A4A', 'glaze'],
  uniDino: ['#8F8B62', 'matte'],
  uniDinoLight: ['#CDBF92', 'matte'],
  uniDinoDeep: ['#696545', 'matte'],
  uniDinoBlue: ['#8E9E95', 'matte'],
  // 歐式都市酒店：奶油色石灰岩、藍灰石板瓦、鋅皮屋頂與銅綠雨棚
  lutetia: ['#DDCBB0', 'matte'],
  lutetiaLight: ['#EFE5D3', 'matte'],
  lutetiaDeep: ['#C3AF92', 'matte'],
  mansard: ['#6A7F9C', 'matte'],
  mansardDeep: ['#536882', 'matte'],
  zinc: ['#8FA4BC', 'satin'],
  zincDeep: ['#748AA4', 'satin'],
  euroRail: ['#CDB393', 'satin'], // 歐式都市酒店陽台欄杆：香檳古銅，貼近石牆的暖色（不用黑色鑄鐵）
  euroCrest: ['#B3BFCE', 'satin'], // 歐式都市酒店屋脊花邊：淺鋅灰
  euroIron: ['#A08877', 'satin'], // 歐式都市酒店庭院圍欄、柵門與街燈：暖古銅
  // 美式都市酒店
  curtain: ['#8497AB', 'glaze'], // 玻璃帷幕（反射天色的藍灰玻璃）
  curtainSky: ['#A9BCCB', 'glaze'],
  curtainDeep: ['#65768A', 'satin'], // 樓板線與暗處玻璃
  mullion: ['#AEBBC7', 'satin'],
  steel: ['#CBD1D6', 'satin'],
  canopyGlass: ['#EFD6B4', 'awning'], // 大門雨棚：透著暖光的玻璃
  mech: ['#B3B8BD', 'matte'],
  limestoneDeep: ['#CDBDAB', 'matte'],
  taxi: ['#F0BE4E', 'glaze'],
  carRed: ['#B5525A', 'glaze'],
  // 美式特色木屋：原木、木瓦、針葉林、餐車餐廳與老爺車
  logWood: ['#A87352', 'matte'],
  logLight: ['#BE8A63', 'matte'],
  logDeep: ['#7C5241', 'matte'],
  shake: ['#A28779', 'matte'],
  shakeLight: ['#B39789', 'matte'],
  shakeDeep: ['#8B7167', 'matte'],
  fir: ['#6E8F68', 'matte'],
  firLight: ['#86A577', 'matte'],
  firDeep: ['#557456', 'matte'],
  chrome: ['#D3D2D4', 'satin'],
  berrySoft: ['#DE7F86', 'satin'],
  neonRed: ['#DB5F55', 'satin'], // 霓虹燈帶：入夜發光（GLOWS）
  truckTeal: ['#6F9F97', 'glaze'],
  truckBlue: ['#7FA0B4', 'glaze'],
  sageCar: ['#A9AE8C', 'glaze'],
  silver: ['#C3C2C4', 'glaze'],
  flagRed: ['#BF2F3B', 'matte'],
  flagBlue: ['#35477F', 'matte'],
  // 日式旅館
  kawara: ['#7A8798', 'matte'], // 灰瓦
  kawaraDeep: ['#5F6B7C', 'matte'],
  juraku: ['#DEC49C', 'matte'], // 聚樂土牆
  ryokanWood: ['#9C6F50', 'matte'],
  ryokanDark: ['#6F4C3C', 'matte'],
  bridgeWood: ['#BD8A5E', 'matte'],
  shoji: ['#FBEFD8', 'satin'], // 障子紙：入夜透光（GLOWS）
  tatami: ['#D9CC94', 'matte'],
  indigo: ['#3F4E73', 'matte'], // 藍染暖簾
  bamboo: ['#D3B26E', 'satin'],
  bambooDeep: ['#A98650', 'matte'],
  maple: ['#D2504A', 'matte'], // 紅葉
  mapleLight: ['#E67366', 'matte'],
  mapleDeep: ['#B23E40', 'matte'],
  mossGround: ['#A3AC78', 'matte'],
  mossDeep: ['#87955E', 'matte'],
  pineNeedle: ['#7C935F', 'matte'],
  flagWhite: ['#FFFFFF', 'matte'],
  hinomaru: ['#C8102E', 'matte'], // 日本國旗的紅日
  whiteSand: ['#EFE6DA', 'matte'], // 枯山水白砂
  sandLine: ['#DCCFC0', 'matte'],
  verdigris: ['#A9AD93', 'satin'],
  basin: ['#A3D3CF', 'glass'], // 噴水池淺水
  euroBlue: ['#3F5DA8', 'satin'],
  // 東南亞式特色住宿：陶土瓦、灰泥屋脊、棕櫚與芭蕉、峇里島火山石
  terra: ['#C9835F', 'matte'],
  terraLight: ['#DB9E77', 'matte'],
  terraDeep: ['#AE6A4C', 'matte'],
  terraRidge: ['#BFB4AC', 'matte'],
  palmTrunk: ['#A98D78', 'matte'],
  palmLeaf: ['#7FA163', 'matte'],
  palmLight: ['#9BB673', 'matte'],
  palmDeep: ['#5F8553', 'matte'],
  bananaLeaf: ['#8DB565', 'matte'],
  balineseStone: ['#918A88', 'matte'],
  resortPool: ['#4DBFD0', 'glass'], // 度假村泳池：看得見池底方格磁磚（RIPPLES.tiles）
  seaShallow: ['#A5E0DA', 'glass'], // 海水由淺到深（RIPPLES.waves）
  seaMid: ['#6CC6CF', 'glass'],
  seaDeep: ['#4AA3BD', 'glass'],
  beachSand: ['#F5E3CB', 'matte'],
  wetSand: ['#E3C9AB', 'matte'],
  poolTile: ['#D9F1F0', 'matte'],
  poolCoping: ['#F3E6D6', 'matte'],
  poolMid: ['#A9DEDF', 'matte'],
  poolShallow: ['#8FD3D3', 'matte'],
  thatchDeep: ['#AE8D66', 'matte'],
  thatchGold: ['#C6A373', 'matte'],
  // 韓式特色住宿：玫瑰紫瓦、赤松木作、韓紙窗、醬缸與圓石院牆
  hanokTile: ['#8E686F', 'matte'],
  hanokRidge: ['#74525B', 'matte'],
  hanokWood: ['#A96F59', 'matte'],
  hanokDark: ['#875646', 'matte'],
  hanokPlaster: ['#F0E2D2', 'matte'],
  hanokBrick: ['#B97F70', 'matte'],
  grayBrick: ['#A79F9F', 'matte'],
  wallStone: ['#D8C5AE', 'matte'],
  wallStoneLight: ['#E7D8C5', 'matte'],
  wallMortar: ['#C3AE9B', 'matte'],
  gravel: ['#E9DCCE', 'matte'],
  gravelDeep: ['#D3C2B2', 'matte'],
  onggi: ['#70463C', 'glaze'],
  onggiLight: ['#AD7C60', 'glaze'],
  // 海島水上屋：清澈潟湖、海底與珊瑚
  reefWater: ['#3FB4BE', 'lagoon'], // 半透明海水（RIPPLES.reef）
  reefBed: ['#CFE3D3', 'matte'],
  reefBedDeep: ['#A9D3C9', 'matte'],
  coralPink: ['#D9676E', 'matte'],
  coralPlum: ['#96567F', 'matte'],
  coralTeal: ['#3F8478', 'matte'],
  coralGold: ['#D99E4E', 'matte'],
  kayakPink: ['#D9727C', 'glaze'],
  kayakOrange: ['#E09A5E', 'glaze'],
  // 中東北非特色住宿：玫瑰灰泥、雕花飾帶、圓頂、馬賽克與沙丘
  riadLight: ['#EBCDBE', 'matte'],
  riadPink: ['#DDA99E', 'matte'],
  riadRose: ['#C78F87', 'matte'],
  riadTrim: ['#B98371', 'matte'],
  riadDeep: ['#8E5A52', 'matte'],
  domeRose: ['#C78A85', 'satin'],
  domeCream: ['#EFE1D0', 'satin'],
  zelligeBlue: ['#9DB6BC', 'satin'],
  zelligeTeal: ['#5B9A9B', 'satin'],
  zelligeSand: ['#E9D2BD', 'matte'],
  dune: ['#E8CFA6', 'matte'],
  duneDeep: ['#D6B887', 'matte'],
  camel: ['#C79465', 'matte'],
  camelDeep: ['#A67449', 'matte'],
  // 北歐式特色住宿：紅木屋、玻璃圓頂屋、雪地與極光
  nordicRed: ['#A64B4F', 'matte'],
  nordicRedDeep: ['#85383E', 'matte'],
  iglooStone: ['#C3BFBC', 'matte'],
  iglooFrame: ['#9DB5AA', 'satin'],
  iglooGlass: ['#EBDCC4', 'pane'],
  frostFir: ['#C9D6CB', 'matte'],
  iceBlue: ['#DCEBF2', 'satin'],
  snowField: ['#EDEEF3', 'matte'],
  snowPacked: ['#DFD9DC', 'matte'],
  snowTrack: ['#CFC7CC', 'matte'],
  snowShade: ['#D3D7E2', 'matte'],
  snowShadow: ['#BCC3D3', 'matte'],
  aurora: ['#A9EBD2', 'aurora'], // 極光（auroraShader）：入夜更亮
  // 希臘式特色住宿：白灰泥、愛琴海藍、粉褐岩壁、九重葛與橄欖樹
  cyclad: ['#F8F3EC', 'matte'],
  cycladShade: ['#E3DBD3', 'matte'],
  cycladJoint: ['#D9CBBB', 'matte'],
  aegeanBlue: ['#5088BE', 'satin'],
  aegeanBlueDeep: ['#3A6A9C', 'satin'],
  santoRock: ['#C08E80', 'matte'],
  santoRockLight: ['#D3A897', 'matte'],
  santoRockDeep: ['#A9766A', 'matte'],
  bougain: ['#C74E87', 'matte'],
  bougainLight: ['#E081A9', 'matte'],
  bougainDeep: ['#A63A70', 'matte'],
  olive: ['#8E9C74', 'matte'],
  oliveLight: ['#AAB58E', 'matte'],
  oliveDeep: ['#73825C', 'matte'],
  // 瑞士式特色住宿：粉灰岩山
  alpRock: ['#B39B95', 'matte'],
  alpRockLight: ['#C7B2AB', 'matte'],
  alpRockDeep: ['#9A827E', 'matte'],
  // 中南美式特色住宿：彩色灰泥牆、陶磚、卵石路、藍花楹與龍舌蘭
  andeanYellow: ['#E3B565', 'matte'],
  andeanOchre: ['#CF9A4C', 'matte'],
  andeanPink: ['#DE9088', 'matte'],
  andeanRose: ['#C97770', 'matte'],
  andeanTeal: ['#86B6B4', 'matte'],
  andeanTealDeep: ['#4F8D90', 'satin'],
  andeanCream: ['#EFE2D0', 'matte'],
  andeanTile: ['#D28F69', 'matte'],
  cobbleGap: ['#A79A92', 'matte'],
  cobbleGrey: ['#BDB3AC', 'matte'],
  cobbleWarm: ['#C9BAAE', 'matte'],
  cobbleLight: ['#D8CEC6', 'matte'],
  verdigrisLight: ['#BFD0C4', 'satin'],
  jacaranda: ['#9C86CF', 'matte'],
  jacarandaLight: ['#B9A6E0', 'matte'],
  jacarandaDeep: ['#7F69B5', 'matte'],
  agaveBlue: ['#8FAE9E', 'matte'],
  agaveLight: ['#AFC7B4', 'matte'],
  // 火車站：現代站房的玻璃與鋼構、月台與道床、列車塗裝；小火車站的紅陶瓦、木作與石牆
  // 武康大樓：紅磚、暖灰石材、紅瓦與深褐鋼窗
  wkBrick: ['#C07D6F', 'matte'],
  wkBrickLight: ['#D0968A', 'matte'],
  wkBrickDeep: ['#A8655A', 'matte'],
  wkStone: ['#E3CFC1', 'matte'],
  wkStoneLight: ['#F0E1D5', 'matte'],
  wkStoneDeep: ['#CDB6A8', 'matte'],
  wkRoof: ['#A0676A', 'matte'],
  wkRoofDeep: ['#85535A', 'matte'],
  wkFrame: ['#7A6262', 'satin'],
  wkIron: ['#80676A', 'satin'],
  wkPane: ['#8F8086', 'glaze'],
  wkLit: ['#A3908F', 'glaze'], // 開著燈的窗，入夜發光
  stationGlass: ['#A9CBCB', 'pane'], // 站房帷幕與波浪屋頂的玻璃（半透明，看得見大廳）
  stationRoof: ['#BAD3D1', 'awning'],
  stationFrame: ['#EFE3DC', 'matte'],
  stationSteel: ['#8E888C', 'satin'],
  stationDark: ['#5A555C', 'satin'],
  concrete: ['#CFC6C0', 'matte'],
  concreteDeep: ['#B4AAA5', 'matte'],
  platformTop: ['#D9D2CC', 'matte'],
  ballast: ['#A68B7F', 'matte'],
  ballastDeep: ['#8B7267', 'matte'],
  sleeper: ['#7A5548', 'matte'],
  railSteel: ['#8A7B7C', 'satin'],
  trainRose: ['#CF8A90', 'glaze'],
  trainRoseDeep: ['#B06C74', 'glaze'],
  trainGlass: ['#4F4A52', 'glaze'], // 車窗，入夜亮燈
  trainRoof: ['#BDB7B8', 'satin'],
  stationTile: ['#BF7875', 'matte'],
  stationTileDeep: ['#9E5C60', 'matte'],
  stationWood: ['#9E6062', 'matte'],
  stationWoodDeep: ['#8B5356', 'matte'],
  stationWall: ['#F3E6DA', 'matte'],
  stationQuoin: ['#CF9A92', 'matte'],
  // 加式特色住宿：銅綠轉玫瑰色的屋面、岩壁、松林與湖床
  canLake: ['#3FA3A6', 'lagoon'], // 半透明的碧綠湖水
  canGreen: ['#93B3A6', 'matte'],
  canGreenLight: ['#ABC6BA', 'matte'],
  canBlush: ['#CDA59C', 'matte'],
  canRose: ['#C48983', 'matte'],
  canRoseDeep: ['#AF7571', 'matte'],
  canTrim: ['#E4D3BF', 'matte'],
  canShade: ['#8D7467', 'matte'],
  canRock: ['#B29F95', 'matte'],
  canRockLight: ['#C9B8AD', 'matte'],
  canRockDeep: ['#99877E', 'matte'],
  canGrass: ['#A9B27C', 'matte'],
  canGrassDeep: ['#929F69', 'matte'],
  canPine: ['#4F7054', 'matte'],
  canLarch: ['#E0A94E', 'matte'],
  canPath: ['#DCC7B4', 'matte'],
  canRoad: ['#ABA3A2', 'matte'],
  canBed: ['#CDBFA4', 'matte'],
  canBedDeep: ['#A8937A', 'matte'],
  // 港式特色住宿：唐樓外牆、鐵窗、街道、電車與霓虹招牌
  hkPink: ['#E3BDB4', 'matte'],
  hkPinkDeep: ['#D1A299', 'matte'],
  hkRose: ['#DDB2A8', 'matte'],
  hkMint: ['#B4CBC2', 'matte'],
  hkMintDeep: ['#7FA79C', 'matte'],
  hkTrim: ['#EADBD0', 'matte'],
  hkCream: ['#EFE2CC', 'matte'],
  hkPale: ['#E6E1DC', 'matte'],
  hkFrame: ['#8C9A96', 'matte'],
  hkIron: ['#857C7A', 'matte'],
  hkPipe: ['#C09D94', 'matte'],
  hkRoof: ['#CFC0B8', 'matte'],
  hkRoad: ['#A49C9E', 'matte'],
  hkRoadLight: ['#B8B0B0', 'matte'],
  hkKerb: ['#E3D8D0', 'matte'],
  hkPave: ['#D8BFB7', 'matte'],
  hkPaveLight: ['#E4CFC7', 'matte'],
  hkPaveDeep: ['#CBAFA7', 'matte'],
  hkTram: ['#D99AA0', 'matte'],
  hkBlue: ['#8FA9C6', 'matte'],
  hkSignDeep: ['#8A5E66', 'matte'],
  hkSignRed: ['#9C5A5C', 'matte'],
  hkSignGreen: ['#5F8580', 'matte'],
  hkSignBlue: ['#6F6E9E', 'matte'],
  neonPink: ['#FFD3CF', 'satin'], // 霓虹燈管（入夜各自發光，顏色見 daylight.js 的 NEON_GLOW）
  neonGreen: ['#A9EBD6', 'satin'],
  neonViolet: ['#C3C1FF', 'satin'],
  // 尼泊爾特色住宿：風馬旗、鐵皮屋頂、雕花木作、步道與犛牛
  nepBlue: ['#5B86B5', 'matte'],
  nepRed: ['#CB5F5A', 'matte'],
  nepGreen: ['#7DAC83', 'matte'],
  nepYellow: ['#E9C06A', 'matte'],
  nepRope: ['#A48E7C', 'matte'],
  nepTin: ['#97A3AC', 'matte'],
  nepTinLight: ['#B7BFC4', 'matte'],
  nepTinDeep: ['#7E8992', 'matte'],
  nepRust: ['#B4826C', 'matte'],
  nepRustLight: ['#C79C83', 'matte'],
  nepMaroon: ['#96504B', 'matte'],
  nepWood: ['#A9705A', 'matte'],
  nepTeal: ['#5F9890', 'matte'],
  nepGrass: ['#A8AC78', 'matte'],
  nepGrassDeep: ['#929A66', 'matte'],
  nepTrail: ['#CDB297', 'matte'],
  yakBrown: ['#65504A', 'matte'],
  yakDeep: ['#4F3E3A', 'matte'],
  yakMuzzle: ['#BFA596', 'matte'],
  // 東方明珠：玫瑰色六角格玻璃、銀白球殼、淡粉塔柱、銅色玻璃球館、弧形展館與秋色樹
  pearlGem: ['#B9566F', 'glaze'],
  pearlGemDeep: ['#96405B', 'glaze'],
  pearlGemLight: ['#D27F92', 'glaze'],
  pearlJoint: ['#D9B4AD', 'satin'],
  pearlSteel: ['#CDC8CB', 'satin'],
  pearlSteelLight: ['#E4DEDF', 'satin'],
  pearlShaft: ['#E6C1B7', 'matte'],
  pearlTrim: ['#E9DDD6', 'matte'],
  pearlCopper: ['#CF9785', 'glaze'],
  pearlCopperLight: ['#E3B8A6', 'glaze'],
  pearlCopperDeep: ['#B97F70', 'glaze'],
  pearlGlass: ['#A9C0D2', 'glaze'],
  pearlPave: ['#CFC7C4', 'matte'],
  pearlPaveDeep: ['#B0A5A2', 'matte'],
  expoWall: ['#DEB0A5', 'matte'],
  expoLight: ['#F0D3C9', 'matte'],
  expoTrim: ['#EBC7BC', 'matte'],
  expoTile: ['#D39A93', 'matte'],
  expoTileDeep: ['#BC817C', 'matte'],
  expoStep: ['#DDA8A0', 'matte'],
  expoPane: ['#A5757A', 'glaze'],
  expoFrame: ['#8C6463', 'satin'],
  blushLeaf: ['#DDAE98', 'matte'],
  blushLight: ['#ECC7B3', 'matte'],
  blushDeep: ['#C8927E', 'matte'],
  // 陸家嘴：霧玫瑰色帷幕牆、銀粉玻璃、金色曲面屋頂
  ljRose: ['#C48F8C', 'matte'],
  ljRoseLight: ['#C48F8B', 'matte'],
  ljTrim: ['#D8AAA4', 'matte'],
  ljDeep: ['#94605F', 'matte'],
  ljGroove: ['#AC7775', 'matte'],
  ljLouver: ['#7A5555', 'matte'],
  ljLit: ['#CDA395', 'glaze'], // 開著燈的樓層：白天和玻璃同色系，入夜才亮起
  ljGlass: ['#CDA9AA', 'glaze'],
  ljGlassLight: ['#D8BABB', 'glaze'],
  ljGlassDeep: ['#BF9698', 'glaze'],
  ljPane: ['#B27D7A', 'glaze'],
  ljPaneLight: ['#BA8885', 'glaze'],
  ljPaneDeep: ['#A87371', 'glaze'],
  ljHall: ['#A9B3B2', 'glaze'],
  ljGold: ['#DCC49B', 'satin'],
  ljGoldDeep: ['#C8AC80', 'satin'],
  // 俄式特色住宿：圓頂與帳篷尖塔的粉紅、薄荷綠
  rosPink: ['#E3AEB0', 'matte'],
  rosPinkDeep: ['#C98588', 'matte'],
  rosTrim: ['#CF9A97', 'matte'],
  rosMint: ['#AFC3AE', 'matte'],
  rosMintDeep: ['#8CA693', 'matte'],
  // 秘魯式特色住宿：馬丘比丘的花崗岩、梯田與雲霧山林
  incaStone: ['#B3A595', 'matte'],
  incaStoneLight: ['#C9BCAB', 'matte'],
  incaStoneDeep: ['#978A7C', 'matte'],
  incaGrass: ['#A5AF68', 'matte'],
  incaGrassLight: ['#B7BE7A', 'matte'],
  incaGrassDeep: ['#8D9A58', 'matte'],
  incaEarth: ['#A0846B', 'matte'],
  incaEarthDeep: ['#8A705B', 'matte'],
  andesRock: ['#A98F7D', 'matte'],
  andesRockLight: ['#BFA692', 'matte'],
  andesRockDeep: ['#8C7567', 'matte'],
  andesGreen: ['#87955C', 'matte'],
  andesGreenDeep: ['#6F7F50', 'matte'],
  incaThatch: ['#AE8D66', 'matte'],
  incaThatchLight: ['#C2A27A', 'matte'],
  incaThatchDeep: ['#957652', 'matte'],
  alpacaTan: ['#C99A6E', 'matte'],
  // 英式特色住宿：蜂蜜色石牆、石板瓦與茅草屋頂
  britStone: ['#BBA189', 'matte'],
  britStoneLight: ['#CFB99F', 'matte'],
  britStoneDeep: ['#A08872', 'matte'],
  britStoneGray: ['#AFA398', 'matte'],
  britTrim: ['#DECFBA', 'matte'],
  britSlate: ['#7C808E', 'matte'],
  britSlateLight: ['#92959F', 'matte'],
  britSlateDeep: ['#696C7B', 'matte'],
  britThatch: ['#CBA878', 'matte'],
  britThatchLight: ['#DABB8C', 'matte'],
  britThatchDeep: ['#B08E62', 'matte'],
  britGrass: ['#A3AE74', 'matte'],
  britGrassDeep: ['#8F9C65', 'matte'],
  britLane: ['#D2B796', 'matte'],
  britLaneDeep: ['#BFA280', 'matte'],
  foxglove: ['#C98BB6', 'matte'],
  britRose: ['#E7A3AC', 'matte'],
  // 愛爾蘭特色住宿：刷白的石牆、茅草與碎石
  irishLime: ['#F5EEE6', 'matte'],
  irishLimeLight: ['#FBF7F1', 'matte'],
  irishLimeDeep: ['#EBE2D8', 'matte'],
  irishThatch: ['#CFA878', 'matte'],
  irishThatchLight: ['#DFBD8E', 'matte'],
  irishThatchDeep: ['#B08A5F', 'matte'],
  irishGravel: ['#C9B6A2', 'matte'],
  irishGravelLight: ['#E2D3C1', 'matte'],
  // 匈牙利特色住宿：奶油色灰泥、銅皮圓頂與彩釉瓦
  hungWall: ['#F7E9DE', 'matte'],
  hungCopper: ['#C98E86', 'satin'],
  hungCopperDeep: ['#A96F69', 'satin'],
  zsTeal: ['#8DB3AE', 'glaze'],
  zsTealLight: ['#B9D0C8', 'glaze'],
  zsCream: ['#F1DFBE', 'glaze'],
  zsGold: ['#DDAE62', 'glaze'],
  zsRust: ['#A95A4E', 'glaze'],
  // 比利時特色住宿：布魯日的紅磚與運河駁岸
  brugBrick: ['#C5846F', 'matte'],
  brugBrickLight: ['#D59F8A', 'matte'],
  brugBrickDeep: ['#AC6C5B', 'matte'],
  brugMortar: ['#E3CDBC', 'matte'],
  brugQuay: ['#C6B0A0', 'matte'],
  brugQuayLight: ['#D8C6B6', 'matte'],
  brugQuayDeep: ['#A8958A', 'matte'],
  brugQuayWarm: ['#D0AFA0', 'matte'],
  // 埃及特色住宿：尼羅河泥磚、木格窗與蘆葦棚
  nileMud: ['#DCC0A6', 'matte'],
  nileMudLight: ['#EAD6C0', 'matte'],
  nileMudWarm: ['#D3B096', 'matte'],
  nileMudDeep: ['#BD9A80', 'matte'],
  nileSand: ['#E8D0B2', 'matte'],
  nilePave: ['#DDC5AE', 'matte'],
  nilePaveLight: ['#EBDAC8', 'matte'],
  nilePaveWarm: ['#D9B79F', 'matte'],
  nileWood: ['#98685A', 'matte'],
  nileWoodDeep: ['#7A5046', 'matte'],
  nileReed: ['#C9A783', 'matte'],
  nileReedLight: ['#DABD9A', 'matte'],
  nileReedDeep: ['#B08C6B', 'matte'],
  nileTeal: ['#7FA9A3', 'matte'],
  nilePool: ['#86BDB8', 'satin'],
  nileDonkey: ['#B3A297', 'matte'],
  // 墨西哥特色住宿：粉色灰泥莊園、紅陶磚與藍白磁磚
  mexPink: ['#E8BDB0', 'matte'],
  mexPinkLight: ['#F2D3C8', 'matte'],
  mexPinkWarm: ['#DDA897', 'matte'],
  mexPinkDeep: ['#C98F80', 'matte'],
  mexStone: ['#D2B8A5', 'matte'],
  mexStoneLight: ['#E4D0C0', 'matte'],
  mexStoneDeep: ['#B99E8C', 'matte'],
  mexTile: ['#C98A74', 'matte'],
  mexTileLight: ['#DBA78F', 'matte'],
  mexTileWarm: ['#D39880', 'matte'],
  mexTileDeep: ['#AE705D', 'matte'],
  talavera: ['#6E90B0', 'satin'],
  talaveraLight: ['#B9CFDB', 'satin'],
  nopal: ['#86A77E', 'matte'],
  nopalLight: ['#A2BE94', 'matte'],
  // 中式特色住宿（福建土樓）：灰褐瓦、夯土黃牆、木作與土徑
  tulouTile: ['#8A7672', 'matte'],
  tulouTileLight: ['#9C8782', 'matte'],
  tulouTileDeep: ['#76635F', 'matte'],
  tulouTileRose: ['#9A7F7A', 'matte'],
  tulouEarth: ['#D8B98E', 'matte'],
  tulouEarthLight: ['#E3CAA3', 'matte'],
  tulouEarthDeep: ['#C3A077', 'matte'],
  tulouWood: ['#9A6B53', 'matte'],
  tulouWoodLight: ['#B58668', 'matte'],
  tulouWoodDeep: ['#7B5141', 'matte'],
  tulouPath: ['#DCC6A6', 'matte'],
  hillStoneWarm: ['#C9B6A4', 'matte'],
  // 豫園：黃石大假山與玉玲瓏
  yuRock: ['#C8AE86', 'matte'],
  yuRockLight: ['#DAC5A0', 'matte'],
  yuRockDeep: ['#A58C69', 'matte'],
  yuRockWarm: ['#CDB094', 'matte'],
  yuJade: ['#CBC5C0', 'matte'],
  yuJadeDeep: ['#B0A9A6', 'matte'],
  // 浦東機場：接近實景的配色（使用者指定，不用粉色）：銀灰金屬屋面、藍灰玻璃、混凝土灰機坪與跑道、黃色滑行線、綠草地
  pvgLawn: ['#86A173', 'matte'],
  pvgEdge: ['#8E9296', 'matte'],
  pvgApron: ['#BDBFBD', 'matte'],
  pvgRunway: ['#7A8085', 'matte'],
  pvgRoad: ['#6B7177', 'matte'],
  pvgLine: ['#D9A32E', 'matte'],
  pvgLineSoft: ['#A9ADAD', 'matte'],
  pvgDash: ['#F7F7F4', 'matte'],
  pvgRoof: ['#A9B3BB', 'satin'],
  pvgRoofDeep: ['#8A949D', 'matte'],
  pvgSeam: ['#737E88', 'matte'],
  pvgTrim: ['#F2F3F2', 'matte'],
  pvgWall: ['#BFC3C5', 'matte'],
  pvgFin: ['#A8B3BB', 'matte'],
  pvgGlass: ['#5F7F93', 'glaze'], // 航廈與塔台玻璃，入夜發光
  pvgPane: ['#6B8A9C', 'glaze'],
  pvgDoor: ['#5C6B77', 'matte'],
  pvgDark: ['#4D555D', 'matte'],
  pvgBus: ['#4F6675', 'glaze'],
  pvgDeck: ['#B8B9B5', 'matte'],
  pvgPlane: ['#F1F3F5', 'satin'],
  pvgTail: ['#3F6FA3', 'satin'],
  pvgWing: ['#C6CCD2', 'satin'],
  pvgTree: ['#6F9468', 'matte'],
  pvgTreeLight: ['#8AAB7C', 'matte'],
  pvgTrunk: ['#8B7058', 'matte'],
  // 歐洲老城（捷克、匈牙利、波蘭）：粉色灰泥牆與奶油色石飾
  townPink: ['#E9BDB6', 'matte'],
  townPinkLight: ['#F1CFC8', 'matte'],
  townPinkDeep: ['#CF968F', 'matte'],
  townTrim: ['#F5E6D9', 'matte'],
  // 德式特色住宿：木桁架、石灰泥牆、魚鱗紅瓦、木板穀倉與卵石街道
  gerBeam: ['#A8655C', 'matte'],
  gerBeamDeep: ['#8A5049', 'matte'],
  gerPlaster: ['#F5E8DA', 'matte'],
  gerLime: ['#EADBC9', 'matte'],
  gerShutter: ['#C47F7C', 'matte'],
  gerShutterDeep: ['#AD6967', 'matte'],
  gerTile: ['#C67F6C', 'matte'],
  gerTileLight: ['#D69582', 'matte'],
  gerTileDeep: ['#B26B5B', 'matte'],
  gerWood: ['#A2624F', 'matte'],
  gerWoodLight: ['#B47460', 'matte'],
  gerWoodDeep: ['#844D3F', 'matte'],
  gerTable: ['#B27B58', 'matte'],
  gerTableLight: ['#C48E69', 'matte'],
  gerStone: ['#CBB5A0', 'matte'],
  gerStoneLight: ['#DAC8B4', 'matte'],
  gerStoneDeep: ['#B09A87', 'matte'],
  gerCobble: ['#BBAFA6', 'matte'],
  gerCobbleLight: ['#D0C5BB', 'matte'],
  gerCobbleDeep: ['#A89B93', 'matte'],
  gerCobbleWarm: ['#C7B3A4', 'matte'],
  gerJoint: ['#9E9088', 'matte'],
  gerZinc: ['#9A9FA8', 'satin'],
  gerBeer: ['#E3A548', 'glaze'],
  gerPretzel: ['#A9673A', 'glaze'],
  gerCanvas: ['#F2E3CB', 'matte'],
  gerCanvasDeep: ['#D9C4A4', 'matte'],
  gerLeaf: ['#8FA866', 'matte'],
  gerLeafLight: ['#A6BA79', 'matte'],
  gerLeafDeep: ['#7A9457', 'matte'],
  // 荷蘭特色住宿：運河街屋的紅磚、風車茅草與鬱金香
  dutchBrick: ['#AD6F58', 'matte'],
  dutchBrickLight: ['#BD846B', 'matte'],
  dutchBrickDeep: ['#935A48', 'matte'],
  dutchBrickBrown: ['#856452', 'matte'],
  dutchBrickPlum: ['#9A6358', 'matte'],
  dutchMortar: ['#CDB39F', 'matte'],
  dutchGreen: ['#4F7568', 'matte'],
  dutchIron: ['#6C625F', 'matte'],
  millThatch: ['#B49A78', 'matte'],
  millThatchLight: ['#C6AE8C', 'matte'],
  millThatchDeep: ['#9C8263', 'matte'],
  tulipPink: ['#F0A3AE', 'matte'],
  tulipRose: ['#D9688A', 'matte'],
  tulipYellow: ['#F3D275', 'matte'],
  tulipOrange: ['#EFA27A', 'matte'],
  tulipLilac: ['#E9C2D3', 'matte'],
  tulipWhite: ['#FBF4EA', 'matte'],
  soil: ['#7D5C48', 'matte'],
  dutchLawn: ['#A9B57A', 'matte'],
  // 土耳其式特色住宿：凝灰岩丘、洞穴屋、石砌平台、織毯與熱氣球
  tuffRock: ['#CFB08E', 'matte'],
  tuffRockLight: ['#DFC7A6', 'matte'],
  tuffRockDeep: ['#B39172', 'matte'],
  tuffStone: ['#D5BD9D', 'matte'],
  tuffStoneLight: ['#E5D3B8', 'matte'],
  tuffStoneDeep: ['#BB9E7E', 'matte'],
  tuffStoneWarm: ['#CAA684', 'matte'],
  caveDark: ['#8A6650', 'matte'],
  capRock: ['#A89584', 'matte'],
  kilimRed: ['#B65A55', 'matte'],
  kilimCream: ['#EBD9BF', 'matte'],
  kilimBlue: ['#6F8FA0', 'matte'],
  balloonRose: ['#D98C93', 'matte'],
  balloonCream: ['#F6E7D2', 'matte'],
  balloonMint: ['#9CC7C0', 'matte'],
  balloonGold: ['#EBC883', 'matte'],
  steppeGrass: ['#B9B184', 'matte'],
  // 台灣式特色住宿：山城茶樓的紅瓦、磚牆、石階與山坡
  jiufenTile: ['#9C655F', 'matte'],
  jiufenRidge: ['#7A4B4B', 'matte'],
  jiufenWood: ['#A8745A', 'matte'],
  jiufenBrick: ['#A86D60', 'matte'],
  jiufenBrickLight: ['#C08474', 'matte'],
  jiufenPlaster: ['#E6DACB', 'matte'],
  jiufenLeaf: ['#C9B183', 'matte'],
  jiufenLeafLight: ['#DBC69C', 'matte'],
  hillStone: ['#A9A197', 'matte'],
  hillStoneLight: ['#C3BAAF', 'matte'],
  hillStoneDeep: ['#887F77', 'matte'],
  hillGrass: ['#989B6E', 'matte'],
  hillGrassDeep: ['#8A9166', 'matte'],
  hillRock: ['#A99A8C', 'matte'],
  hillEarth: ['#AD9884', 'matte'],
  hillEarthLight: ['#BDAA95', 'matte'],
  hillEarthDeep: ['#978270', 'matte'],
  // 非洲式特色住宿：稀樹草原、帆布帳篷與動物
  savanna: ['#BBAA78', 'matte'],
  savannaDeep: ['#A08F5A', 'matte'],
  savannaLight: ['#CDBD90', 'matte'],
  trackSand: ['#BF9F84', 'matte'],
  canvasTan: ['#D9C8A6', 'matte'],
  canvasDeep: ['#C2AE8A', 'matte'],
  acacia: ['#8D9A5B', 'matte'],
  acaciaDeep: ['#75854B', 'matte'],
  baobab: ['#AE9080', 'matte'],
  elephantGrey: ['#A09798', 'satin'],
  elephantDeep: ['#8C8385', 'satin'],
  giraffe: ['#DDB478', 'satin'],
  giraffeSpot: ['#A5683F', 'satin'],
  antelope: ['#C08A5C', 'satin'],
  kopje: ['#BF9C88', 'matte'],
  kopjeDeep: ['#A98673', 'matte'],
  // 蒙古式特色住宿：羊毛氈蒙古包、草原與馬
  felt: ['#F1E7DB', 'matte'],
  feltDeep: ['#DFCFBF', 'matte'],
  feltRope: ['#B49A86', 'matte'],
  gerRed: ['#B9626A', 'matte'],
  gerPink: ['#D58A8E', 'matte'],
  steppe: ['#9BA66E', 'matte'],
  steppeDeep: ['#7F9156', 'matte'],
  dirtPath: ['#D3B59C', 'matte'],
  horseBay: ['#96604A', 'satin'],
  horseWhite: ['#EDE3D8', 'satin'],
  mane: ['#5E3E36', 'matte'],
  // 南亞式特色住宿：粉色砂岩宮殿、孔雀
  rajLight: ['#EFD5CA', 'matte'],
  rajPink: ['#DDAFA3', 'matte'],
  rajDeep: ['#C48F83', 'matte'],
  rajShade: ['#A97A70', 'matte'],
  peacock: ['#3F6F9E', 'glaze'],
  peacockTail: ['#4F8F7C', 'satin'],
  // 紐澳式特色住宿：海灣坡地、浪板屋頂、尤加利與聖誕樹
  bushGrass: ['#A3A173', 'matte'],
  bushGrassDeep: ['#8C8D5F', 'matte'],
  soil: ['#B08A6B', 'matte'],
  soilDeep: ['#8F6B53', 'matte'],
  soilLight: ['#CBA684', 'matte'],
  ironRoof: ['#A9A4A3', 'satin'],
  ironRib: ['#C2BDBB', 'satin'],
  gumBark: ['#CDB9A6', 'matte'],
  gumLeaf: ['#8C9A6E', 'matte'],
  gumLight: ['#A2AD80', 'matte'],
  gumDeep: ['#74845C', 'matte'],
  tussock: ['#C3AE72', 'matte'],
  suvSand: ['#C9B49B', 'glaze'],
  // 公版景點：玫瑰色觀景亭、粉棕岩壁、碎石步道、繡球花樹與淺淺的溪流
  viewGrass: ['#A7A171', 'matte'],
  viewGrassDeep: ['#918C62', 'matte'],
  viewGrassLight: ['#BAB282', 'matte'],
  viewMoss: ['#81825D', 'matte'],
  viewReed: ['#B59C5F', 'matte'],
  viewPath: ['#CAB7A9', 'matte'],
  viewPathLight: ['#E0D2C7', 'matte'],
  viewPathDeep: ['#B39E91', 'matte'],
  viewSoil: ['#CC9C9B', 'matte'],
  viewSoilDeep: ['#BB8A8C', 'matte'],
  viewSoilLight: ['#B99585', 'matte'],
  viewBank: ['#AB9686', 'matte'],
  viewRock: ['#BA9E98', 'matte'],
  viewRockLight: ['#CCB5AE', 'matte'],
  viewRockDeep: ['#A28782', 'matte'],
  viewRockWarm: ['#C0A197', 'matte'],
  viewWood: ['#A87678', 'matte'],
  viewWoodLight: ['#BC8B8B', 'matte'],
  viewWoodDeep: ['#875C5F', 'matte'],
  viewPlank: ['#B18180', 'matte'],
  viewSeat: ['#9C736B', 'matte'],
  viewSeatLight: ['#AE847A', 'matte'],
  viewTile: ['#BA7982', 'satin'],
  viewTileLight: ['#C88D94', 'satin'],
  viewRidge: ['#A4666E', 'matte'],
  viewPillar: ['#D0A39F', 'matte'],
  viewCeiling: ['#E0C4BB', 'matte'],
  viewStone: ['#DAC0B6', 'matte'],
  viewStoneLight: ['#E5CFC4', 'matte'],
  viewStoneDeep: ['#C1A29A', 'matte'],
  viewFloor: ['#D7B7AF', 'matte'],
  viewScope: ['#7D7F81', 'satin'],
  viewScopeLight: ['#9EA1A2', 'satin'],
  viewScopeDeep: ['#5C5F61', 'satin'],
  viewLens: ['#B2C3CB', 'glaze'],
  viewLamp: ['#676162', 'satin'],
  viewTrunk: ['#7D5C54', 'matte'],
  viewBloom: ['#D8A19F', 'matte'],
  viewBloomLight: ['#E4B7B2', 'matte'],
  viewBloomPale: ['#EECFC8', 'matte'],
  viewBloomDeep: ['#C08585', 'matte'],
  viewCream: ['#C9BF9C', 'matte'],
  viewCreamLight: ['#DCD4B7', 'matte'],
  viewCreamDeep: ['#A89E7A', 'matte'],
  viewTan: ['#B5A47E', 'matte'],
  viewRose: ['#BC727B', 'matte'],
  viewRoseLight: ['#CE8D93', 'matte'],
  viewRoseDeep: ['#975C64', 'matte'],
  viewMapGreen: ['#ADB596', 'matte'],
  viewMapSage: ['#8C997C', 'matte'],
  viewMapBlue: ['#8CAAAE', 'matte'],
  viewWater: ['#6E9FA0', 'lagoon'], // 溪水：半透明，看得見溪底卵石（RIPPLES.canal）
  viewBed: ['#A9AE9B', 'matte'],
  // 公版商店：米色灰泥牆、紅陶筒瓦、玫瑰色窗框、石板街與木製陳列
  shopWall: ['#E6D8CB', 'matte'],
  shopWallLight: ['#EADED2', 'matte'],
  shopWallWarm: ['#E1D1C4', 'matte'],
  shopWallDeep: ['#C2AC9C', 'matte'],
  shopTrim: ['#E8D9CC', 'matte'],
  shopTrimLight: ['#F0E4D9', 'matte'],
  shopMortar: ['#D6C2B4', 'matte'],
  shopBrick: ['#B88A7F', 'matte'],
  shopBrickLight: ['#C99E92', 'matte'],
  shopBrickDeep: ['#A2746A', 'matte'],
  shopTile: ['#B8746C', 'matte'],
  shopTileLight: ['#C5877D', 'matte'],
  shopTileWarm: ['#BD7D70', 'matte'],
  shopTileRose: ['#AC6A66', 'matte'],
  shopTileDeep: ['#8A5450', 'matte'],
  shopRose: ['#B47C80', 'satin'],
  shopRoseLight: ['#C99699', 'satin'],
  shopRoseDeep: ['#93636A', 'satin'],
  shopStripe: ['#CF959D', 'matte'],
  shopCanvas: ['#F3E9DE', 'matte'],
  shopPave: ['#B5ABA1', 'matte'],
  shopPaveLight: ['#C2B8AD', 'matte'],
  shopPaveWarm: ['#BDAFA4', 'matte'],
  shopPaveDeep: ['#ADA195', 'matte'],
  shopJoint: ['#958A80', 'matte'],
  shopWood: ['#B08A73', 'matte'],
  shopWoodLight: ['#C5A289', 'matte'],
  shopWoodRose: ['#B58C80', 'matte'],
  shopWoodDeep: ['#8D6A58', 'matte'],
  shopKraft: ['#D0AE8C', 'matte'],
  shopLeaf: ['#8C986B', 'matte'],
  shopLeafLight: ['#A7AE80', 'matte'],
  shopLeafDeep: ['#717D58', 'matte'],
  shopClay: ['#C08B76', 'matte'],
  shopClayDeep: ['#AD7767', 'matte'],
  shopInside: ['#D8B690', 'matte'], // 店內背牆，入夜透出暖光（GLOWS）
  shopGlow: ['#EBCDA2', 'matte'], // 店內天花與窗後的燈光（GLOWS）
  shopGlass: ['#F6EADB', 'pane'],
  shopJar: ['#E6D6C2', 'glaze'],
  shopCream: ['#F0E3CC', 'matte'],
  shopHoney: ['#DDAF72', 'satin'],
  shopBread: ['#C79763', 'matte'],
  shopBreadLight: ['#DDB889', 'matte'],
  shopSteel: ['#9BA0A3', 'satin'],
  shopSteelLight: ['#C0C3C4', 'satin'],
  shopTire: ['#6A6062', 'matte'],
  shopBoard: ['#57565A', 'matte'],
  // 咖啡甜點店與依插畫比例畫的客人
  cafeRose: ['#C08A8D', 'satin'],
  cafeRoseLight: ['#CF9FA0', 'satin'],
  cafeRoseDeep: ['#A06F74', 'satin'],
  cafeTile: ['#B9797A', 'matte'],
  cafeTileLight: ['#C78C8B', 'matte'],
  cafeTileWarm: ['#BF8280', 'matte'],
  cafeTileRose: ['#AD6E72', 'matte'],
  cafeTileDeep: ['#8B565A', 'matte'],
  cafeCushion: ['#D3989B', 'satin'],
  cafeFloor: ['#E4CFB4', 'matte'],
  cafeCoffee: ['#7B5340', 'satin'],
  cafeBean: ['#6B4A3C', 'satin'],
  guestSkin: ['#E3BDA3', 'matte'],
  guestShoe: ['#5D4C4A', 'matte'],
  guestSand: ['#B79F88', 'matte'],
  guestSilver: ['#B9B3AE', 'matte'],
  guestTeal: ['#6F9599', 'matte'],
  guestNavy: ['#56627A', 'matte'],
  guestRose: ['#A9777C', 'matte'],
  guestBrown: ['#6A4B3E', 'matte'],
  // 夜市：粉紅灰泥街屋、燈籠、燈箱招牌與小吃
  mkWall: ['#D0A6A1', 'matte'],
  mkWallLight: ['#DFC9BD', 'matte'],
  mkWallDeep: ['#B98B88', 'matte'],
  mkRoof: ['#CDB9AE', 'matte'],
  mkPole: ['#A89F98', 'matte'],
  mkLantern: ['#E08C82', 'satin'],
  mkLanternRib: ['#B9605B', 'satin'],
  mkSign: ['#F0CFC6', 'satin'],
  mkEmber: ['#B9553F', 'satin'],
  mkGrill: ['#A9603F', 'satin'],
  mkGrillDeep: ['#8A4A36', 'satin'],
  mkGrillLight: ['#C98452', 'satin'],
  mkBroth: ['#D9A066', 'satin'],
  mkBun: ['#F4EADF', 'matte'],
  // 美術館和博物館：玫瑰奶油石材、粉色金屬屋面與修剪樹籬
  muStone: ['#EFD9CD', 'matte'],
  muStoneLight: ['#F7E9DF', 'matte'],
  muStoneWarm: ['#EBD0C4', 'matte'],
  muStoneDeep: ['#DDC0B4', 'matte'],
  muStatue: ['#F4EAE2', 'satin'],
  muRoof: ['#CF9A97', 'satin'],
  muRoofLight: ['#DDB0AB', 'satin'],
  muRoofWarm: ['#C99390', 'satin'],
  muRoofDeep: ['#B58081', 'satin'],
  muGlass: ['#B9AEB4', 'satin'],
  muLit: ['#F1DDBE', 'satin'],
  muDoor: ['#A9766A', 'matte'],
  muDoorLight: ['#BD8A7B', 'matte'],
  muHedge: ['#86A05F', 'matte'],
  muHedgeLight: ['#A0B674', 'matte'],
  muHedgeDeep: ['#6B8650', 'matte'],
  muLawn: ['#A3B67C', 'matte'],
  muBloom: ['#FBF1EC', 'matte'],
  muPave: ['#E8D6CB', 'matte'],
  muPaveLight: ['#F0E1D7', 'matte'],
  muPaveWarm: ['#E6CEC2', 'matte'],
  muPaveDeep: ['#D3BEB4', 'matte'],
  // 海灘：粉色瓦頂別墅、木棧道、沙灘與由淺到深的海水（RIPPLES.waves）
  beachWall: ['#F3E4DA', 'matte'],
  beachTrim: ['#FAF0E8', 'matte'],
  beachStone: ['#E3CFC2', 'matte'],
  beachTile: ['#CB8A80', 'matte'],
  beachTileLight: ['#D69F94', 'matte'],
  beachTileWarm: ['#D09284', 'matte'],
  beachTileDeep: ['#B87570', 'matte'],
  beachWood: ['#A97868', 'matte'],
  beachDeck: ['#C79A86', 'matte'],
  beachDeckLight: ['#D8AF9B', 'matte'],
  beachDeckDeep: ['#B5836F', 'matte'],
  beachShutter: ['#E4B5AC', 'matte'],
  beachShutterDeep: ['#CF988F', 'matte'],
  beachCushion: ['#E9A5A6', 'matte'],
  beachPale: ['#F6DAD6', 'matte'],
  beachBlue: ['#9DB7C6', 'matte'],
  beachSand: ['#EFDCC0', 'matte'],
  beachSandLight: ['#F5E6CF', 'matte'],
  beachSandDeep: ['#DCC19D', 'matte'],
  beachWet: ['#CDB293', 'matte'],
  beachStrata: ['#E2C7A2', 'matte'],
  beachStrataDeep: ['#D3B48C', 'matte'],
  beachGrass: ['#9BAA74', 'matte'],
  beachGrassDeep: ['#8CA062', 'matte'],
  beachFoam: ['#FFFDFA', 'matte'],
  seaShore: ['#A9CDBF', 'lagoon'],
  seaTealLight: ['#9CC5BB', 'glass'],
  seaTealMid: ['#84B2AE', 'glass'],
  seaTeal: ['#6FA2A2', 'glass'],
  seaTealDeep: ['#5E9497', 'glass'],
  // 溫泉：粉岩、乳白泉水、木橋湯屋與浴衣
  onsenWood: ['#8E6455', 'matte'],
  onsenPlank: ['#B98B73', 'matte'],
  onsenPlankLight: ['#CDA38A', 'matte'],
  onsenPlankDeep: ['#A67A64', 'matte'],
  onsenBamboo: ['#CDB98A', 'matte'],
  onsenTatami: ['#CFC79B', 'matte'],
  onsenMoss: ['#8E9468', 'matte'],
  onsenGravel: ['#DDD0C6', 'matte'],
  onsenEarth: ['#DDB3AC', 'matte'],
  onsenBed: ['#A3B8AA', 'matte'],
  onsenGrass: ['#A8AD80', 'matte'],
  onsenBambooDeep: ['#B49C72', 'matte'],
  onsenWater: ['#93B8AC', 'lagoon'],
  onsenFall: ['#D5E8E2', 'satin'],
  onsenIndigo: ['#6D7893', 'matte'],
  // 公園花園：草地、花帶、石造花亭與木橋
  gaGrass: ['#A3AA78', 'matte'],
  gaGrassLight: ['#B1B686', 'matte'],
  gaGrassDeep: ['#929B69', 'matte'],
  gaBlade: ['#A0A872', 'matte'],
  gaBladeLight: ['#B5BB88', 'matte'],
  gaBladeDeep: ['#8B9562', 'matte'],
  gaLeaf: ['#8A9A68', 'matte'],
  gaLeafLight: ['#A3B07E', 'matte'],
  gaLeafDeep: ['#72835A', 'matte'],
  gaWillowDeep: ['#84965F', 'matte'],
  gaWillow: ['#9DAE78', 'matte'],
  gaBank: ['#A8917F', 'matte'],
  gaBed: ['#9FAE9C', 'matte'],
  gaWater: ['#7FAAA8', 'lagoon'],
  gaMortar: ['#C7B5A4', 'matte'],
  gaCobble: ['#BFB0A4', 'matte'],
  gaCobbleLight: ['#D3C6BA', 'matte'],
  gaCobbleDeep: ['#A99B90', 'matte'],
  gaCobbleRose: ['#C9AFA6', 'matte'],
  gaGravel: ['#D6C2B0', 'matte'],
  gaStone: ['#DDBDB4', 'matte'],
  gaStoneLight: ['#EAD2C8', 'matte'],
  gaStoneDeep: ['#C5A39B', 'matte'],
  gaDome: ['#CF969B', 'satin'],
  gaDomeLight: ['#DDADAF', 'satin'],
  gaPlank: ['#C29A8C', 'matte'],
  gaPlankLight: ['#D2AFA1', 'matte'],
  gaPlankDeep: ['#A67F73', 'matte'],
  gaIron: ['#7B7D79', 'satin'],
  gaCoral: ['#DC8A84', 'matte'],
  gaPink: ['#E2A2AC', 'matte'],
  gaPeach: ['#EBB392', 'matte'],
  gaCream: ['#F3E7C9', 'matte'],
  gaYellow: ['#EACB82', 'matte'],
  gaRed: ['#C8686F', 'matte'],
  gaLilac: ['#C5AFD6', 'matte'],
  gaViolet: ['#A08CC4', 'matte'],
  gaBlue: ['#9AA5D4', 'matte'],
  gaBlush: ['#EBCFC6', 'matte'],
  gaHeart: ['#E3BE6E', 'matte'],
  gaBird: ['#8FA9B8', 'matte'],
  gaRug: ['#F1E6DA', 'matte'],
  gaCheck: ['#E3BDBB', 'matte'],
  gaCheckDeep: ['#CF9A9C', 'matte'],
  gaPillow: ['#D79AA0', 'matte'],
  gaPillowPale: ['#EBCBC8', 'matte'],
  gaCup: ['#DDA6A8', 'glaze'],
  gaWicker: ['#B98A62', 'matte'],
  gaWickerLight: ['#CDA27A', 'matte'],
  gaWickerDeep: ['#9A6F4E', 'matte'],
  // 山林步道
  trGrass: ['#A5A67C', 'matte'],
  trGrassLight: ['#B4B28A', 'matte'],
  trGrassDeep: ['#8F9269', 'matte'],
  trBlade: ['#9DA073', 'matte'],
  trBladeLight: ['#B3B488', 'matte'],
  trBladeDeep: ['#868C60', 'matte'],
  trBed: ['#8FA79E', 'matte'],
  trSand: ['#D2BBA6', 'matte'],
  trEarth: ['#CDB19A', 'matte'],
  trEarthDeep: ['#B1927D', 'matte'],
  trWater: ['#649C9C', 'lagoon'],
  trSoil: ['#DDAEA8', 'matte'],
  trSoilLight: ['#E6C1B9', 'matte'],
  trSoilDeep: ['#CF9C98', 'matte'],
  trFir: ['#7FA088', 'matte'],
  trFirLight: ['#92B199', 'matte'],
  trFirDeep: ['#6A8B76', 'matte'],
  trOlive: ['#A3A878', 'matte'],
  trOliveLight: ['#B5B98C', 'matte'],
  trOliveDeep: ['#8C9266', 'matte'],
  trRoseFir: ['#D29B99', 'matte'],
  trRoseFirLight: ['#DFB0AC', 'matte'],
  trRoseFirDeep: ['#BD8586', 'matte'],
  trLeaf: ['#A0AC80', 'matte'],
  trLeafLight: ['#B4BD95', 'matte'],
  trLeafDeep: ['#7F8C63', 'matte'],
  trTan: ['#C3B08C', 'matte'],
  trTanLight: ['#D4C4A2', 'matte'],
  trTanDeep: ['#A8946F', 'matte'],
  trPlank: ['#B08873', 'matte'],
  trPlankLight: ['#C6A08A', 'matte'],
  trPlankDeep: ['#966F5D', 'matte'],
  trLog: ['#8F6A5A', 'matte'],
  trRope: ['#C9AE90', 'matte'],
  trCream: ['#E2CDB8', 'matte'],
  trCreamLight: ['#EEDDCA', 'matte'],
  trCreamDeep: ['#C9B09B', 'matte'],
  trFrame: ['#A97377', 'matte'],
  trRoof: ['#C5838A', 'matte'],
  trRoofLight: ['#D3979C', 'matte'],
  trRoofDeep: ['#AC6C75', 'matte'],
  // 夜景酒吧
  lbStone: ['#E3CABF', 'matte'],
  lbStoneLight: ['#EEDBD0', 'matte'],
  lbStoneWarm: ['#DFC3B7', 'matte'],
  lbStoneDeep: ['#CDADA2', 'matte'],
  lbFrame: ['#B27C80', 'satin'],
  lbPane: ['#B9A9A8', 'satin'],
  lbTile: ['#D3BAAD', 'matte'],
  lbTileLight: ['#DDC8BC', 'matte'],
  lbTileWarm: ['#CBAFA2', 'matte'],
  lbWalk: ['#A8A19F', 'matte'],
  lbWalkLight: ['#B5AEAB', 'matte'],
  lbWalkDeep: ['#948C8B', 'matte'],
  lbVelvet: ['#C48D8D', 'matte'],
  lbVelvetLight: ['#D8ADA9', 'matte'],
  lbVelvetDeep: ['#9F696C', 'matte'],
  lbCream: ['#EBD9CC', 'matte'],
  lbGold: ['#CDA07C', 'satin'],
  lbMarble: ['#EEE2D9', 'satin'],
  lbCounter: ['#C78D8E', 'satin'],
  lbCanopy: ['#CF9393', 'matte'],
  lbCanopyLight: ['#DDABA8', 'matte'],
  lbSteel: ['#A3989A', 'satin'],
  lbSteelDeep: ['#776D71', 'satin'],
  lbPot: ['#D3CAC4', 'matte'],
  lbLeaf: ['#748A5E', 'matte'],
  lbLeafLight: ['#8FA270', 'matte'],
  lbLeafDeep: ['#5B704E', 'matte'],
  lbDeck: ['#B18A78', 'matte'],
  lbDeckLight: ['#C09A86', 'matte'],
  lbDeckDeep: ['#A07A69', 'matte'],
  lbWood: ['#CBAE9A', 'matte'],
  lbWoodLight: ['#D9C0AD', 'matte'],
  lbWoodDeep: ['#B08F7C', 'matte'],
  lbAmber: ['#C98A4E', 'satin'],
  lbGreen: ['#86A585', 'satin'],
  lbRuby: ['#B25C69', 'satin'],
  // 底板風景（scenery.js）：玫瑰色虛線小徑、鼠尾草灰小石、浮雲、路燈燈罩
  trail: ['#DFA0AA', 'matte'],
  pebble: ['#C4C2AD', 'matte'],
  pebbleLight: ['#DDD8C6', 'matte'],
  cloud: ['#FFFDFB', 'matte'],
  lamp: ['#FFF6E6', 'glow'],
  tint: ['#FFFFFF', 'matte'], // 每個實例各自上色（InstancedMesh 的 instanceColor）：小樹樹冠、小石
}

const OUTLINE_COLOR = '#C47F95'
const OUTLINE_WIDTH = 0.016

// 反面外擴描邊：沿法線推出一點點、只畫背面，模型周圍就有一圈細線
function outlineMaterial(color = OUTLINE_COLOR, width = OUTLINE_WIDTH) {
  const material = new MeshBasicMaterial({ color, side: BackSide })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${width.toFixed(4)};`)
  }
  return material
}
// 柔和描邊（b.outline = 'soft'，使用者指定）：極細、低對比的同色系線條，立體感交給陰影
const SOFT_OUTLINE_COLOR = '#E7C3C2'
const SOFT_OUTLINE_WIDTH = 0.0045

// 極淡的水波：以模型座標算出細碎波紋，微微提亮波峰、讓波峰的反光較霧（不需要貼圖與 UV，零額外頂點）
// 所有水面共用的時間（秒）：微縮導覽每幀更新，水波跟著慢慢流動
export const RIPPLE_TIME = { value: 0 }
const RIPPLE_TOKENS = new Set(['water', 'canal', 'pool', 'lake', 'jadePond', 'lagoon', 'resortPool', 'seaShallow', 'seaMid', 'seaDeep', 'basin', 'reefWater', 'canLake', 'viewWater', 'seaShore', 'seaTealLight', 'seaTealMid', 'seaTeal', 'seaTealDeep', 'onsenWater', 'gaWater', 'trWater', 'uniLake', 'lagoonDeep'])
// 水波的樣子：一般水面為零星柔和的光斑；大片河道為順著水流（x）拉長、互相交錯的細波紋
const RIPPLES = {
  spots: `float ripple() {
  vec2 p = vRipple + vec2(uRippleTime * 0.035, uRippleTime * 0.018);
  float w = sin(p.x * 34.0 + sin(p.y * 7.0 + uRippleTime * 0.9) * 2.2) * sin(p.y * 26.0 + sin(p.x * 5.0 - uRippleTime * 0.7) * 1.8);
  return smoothstep(0.45, 0.95, w);
}`,
  canal: `float ripple() {
  vec2 p = vRipple + vec2(uRippleTime * 0.03, 0.0);
  p.y += sin(p.x * 5.0 + uRippleTime * 0.5) * 0.022 + sin(p.x * 13.0 - uRippleTime * 0.7) * 0.007;
  float a = sin(p.y * 58.0 + sin(p.x * 9.0 + uRippleTime * 0.6) * 1.5);
  float b = sin(p.y * 37.0 - sin(p.x * 6.0 - uRippleTime * 0.4) * 2.0);
  float patch_ = 0.5 + 0.5 * sin(p.x * 11.0 + p.y * 9.0) * sin(p.x * 4.3 - p.y * 15.0 + 1.0);
  return smoothstep(0.82, 1.0, a) * patch_ * 0.55 + smoothstep(0.2, 1.0, b) * 0.22;
}`,
}
// 海面：一道道平行海岸、慢慢往岸邊推的細浪
RIPPLES.waves = `float ripple() {
  vec2 p = vRipple;
  p.y += sin(p.x * 4.0 + uRippleTime * 0.3) * 0.03 + sin(p.x * 11.0 - uRippleTime * 0.4) * 0.008;
  float a = sin(p.y * 46.0 + uRippleTime * 0.8);
  float broken = 0.5 + 0.5 * sin(p.x * 9.0 + p.y * 7.0) * sin(p.x * 3.7 - p.y * 12.0);
  return smoothstep(0.86, 1.0, a) * broken * 0.8;
}`
// 泳池：透過水面看見、微微晃動的池底方格磁磚
RIPPLES.tiles = `float ripple() {
  vec2 p = vRipple + vec2(sin(vRipple.y * 30.0 + uRippleTime * 0.9), sin(vRipple.x * 26.0 - uRippleTime * 0.8)) * 0.0022;
  vec2 g = abs(fract(p / 0.05) - 0.5);
  return smoothstep(0.42, 0.49, max(g.x, g.y)) * 0.9;
}`
// 清澈淺海：陽光在水面折射出的網狀光紋
RIPPLES.reef = `float ripple() {
  vec2 p = vRipple * 7.5;
  float t = uRippleTime * 0.35;
  float c = 1.0;
  for (int i = 1; i < 4; i++) {
    float k = float(i);
    p += vec2(sin(p.y * 1.3 + t + k * 1.7), cos(p.x * 1.5 - t * 0.8 + k * 2.3)) * 0.62;
    c = min(c, abs(sin(p.x) * cos(p.y)));
  }
  return pow(1.0 - c, 9.0) * 1.1;
}`
function rippleShader(material, pattern) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRippleTime = RIPPLE_TIME
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRipple;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRipple = position.xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vRipple;\nuniform float uRippleTime;\n${pattern}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), ripple() * 0.22);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.32, ripple());')
  }
  material.customProgramCacheKey = () => `ripple-${pattern.length}`
  return material
}

// 極光：下緣翠綠、往上漸變成淡紫，一束束直條光慢慢流動，上緣與兩端淡出
// 頂點法線借來存光帶上的位置（dioramas.js 的 auroraRibbon）：x／z 為由下到上、y／z 為由左到右；不受燈光影響
function auroraShader(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRippleTime = RIPPLE_TIME
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRibbon;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRibbon = normal.yx / normal.z;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRibbon;\nuniform float uRippleTime;')
      .replace('#include <opaque_fragment>', `float t = uRippleTime * 0.22;
  float u = vRibbon.x;
  float v = clamp(vRibbon.y, 0.0, 1.0);
  float rays = 0.505 + 0.495 * sin(u * 46.0 + sin(u * 13.0 + t) * 2.4 + t * 1.7);
  float beam = pow(rays, 5.0) * (1.0 - smoothstep(0.1, 0.8, v));
  vec3 low = vec3(0.36, 0.94, 0.70);
  vec3 high = vec3(0.77, 0.62, 0.93);
  vec3 tone = mix(low, high, smoothstep(0.2, 0.85, v + 0.12 * sin(u * 9.0 - t)));
  float ends = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.84, 1.0, u));
  float body = 0.42 + 0.2 * sin(u * 17.0 + t * 1.3);
  float edge = 0.4 * (1.0 - smoothstep(0.0, 0.06, v));
  float alpha = (body * (1.0 - smoothstep(0.55, 1.0, v)) + beam * 0.6 + edge) * ends;
  gl_FragColor = vec4(tone + beam * 0.25, clamp(alpha, 0.0, 1.0) * opacity);`)
  }
  material.customProgramCacheKey = () => 'aurora'
  return material
}

export function createKit() {
  const materials = new Map()
  const baked = new Map()
  const owned = []
  const own = (resource) => (owned.push(resource), resource)
  const material = (token) => {
    if (!materials.has(token)) {
      const [color, finish] = SWATCHES[token] ?? SWATCHES.cream
      const made = new MeshPhysicalMaterial({ color, ...FINISHES[finish] })
      materials.set(token, own(token === 'aurora' ? auroraShader(made) : RIPPLE_TOKENS.has(token) ? rippleShader(made, token === 'resortPool' ? RIPPLES.tiles : token === 'reefWater' ? RIPPLES.reef : token.startsWith('sea') ? RIPPLES.waves : token === 'canal' || token === 'canLake' || token === 'uniLake' || token === 'lagoonDeep' || token === 'viewWater' || token === 'onsenWater' || token === 'gaWater' || token === 'trWater' || token === 'jadePond' ? RIPPLES.canal : RIPPLES.spots) : made))
    }
    return materials.get(token)
  }
  let outline = null
  let softOutline = null
  const kept = new Map()
  const kit = {
    material,
    outline: () => (outline ??= own(outlineMaterial())),
    softOutline: () => (softOutline ??= own(outlineMaterial(SOFT_OUTLINE_COLOR, SOFT_OUTLINE_WIDTH))),
    baked,
    own,
    // 只建立一次、換天時沿用的零件（底板風景的小樹、小石、路燈、浮雲）：make 收到共用 kit，資源跟著舞台一起釋放
    keep: (key, make) => {
      if (!kept.has(key)) kept.set(key, make(kit))
      return kept.get(key)
    },
    dispose: () => owned.forEach((resource) => resource.dispose()),
  }
  return kit
}

// 微縮場景底座頂面的高度（dioramas.js 的 plinth）
export const PLINTH_TOP = 0.235

// ---------- 幾何零件 ----------
export const rbox = (w, h, d, r = Math.min(w, h, d, 0.4) * 0.22) => new RoundedBoxGeometry(w, h, d, 2, r)
export const cyl = (top, bottom, h, segments = 20) => new CylinderGeometry(top, bottom, h, segments)
export const cone = (r, h, segments = 4) => new ConeGeometry(r, h, segments)
export const ball = (r, w = 18, h = 12) => new SphereGeometry(r, w, h)
export const ring = (r, tube, arc = Math.PI * 2) => new TorusGeometry(r, tube, 8, 32, arc)
export const capsule = (r, length) => new CapsuleGeometry(r, length, 4, 12)
export const dome = (r) => new SphereGeometry(r, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2) // 下半球（碗）
// 半圓筒：沿 x 方向延伸、往上拱（拱頂屋頂、拱橋）
export const vault = (r, length) => new CylinderGeometry(r, r, length, 20, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2)
// 圓角圓盤（車站月台、底座）
export function puck(radius, height, fillet = 0.05) {
  const f = Math.min(fillet, height / 2)
  const points = [new Vector2(0, 0), new Vector2(radius - f, 0)]
  for (let i = 0; i <= 6; i += 1) {
    const angle = -Math.PI / 2 + (i / 6) * Math.PI
    const y = i <= 3 ? f + Math.sin(angle) * f : height - f + Math.sin(angle) * f
    points.push(new Vector2(radius - f + Math.cos(angle) * f, i === 3 ? height / 2 : y))
  }
  points.push(new Vector2(radius - f, height), new Vector2(0, height))
  return new LatheGeometry(points, 40)
}

// 車身外殼：沿 x 給一串斷面 [x, 半寬, 底, 頂]，以圓角方形斷面連成平滑曲面（車鼻漸漸收窄、收低），兩端封口
export function loft(stations, power = 4, around = 28) {
  const positions = []
  const index = []
  for (const [x, w, low, high] of stations)
    for (let i = 0; i < around; i += 1) {
      const angle = (i / around) * Math.PI * 2
      const round = (v) => Math.sign(v) * Math.abs(v) ** (2 / power)
      positions.push(x, (low + high) / 2 + (round(Math.sin(angle)) * (high - low)) / 2, round(Math.cos(angle)) * w)
    }
  for (let s = 0; s < stations.length - 1; s += 1)
    for (let i = 0; i < around; i += 1) {
      const next = (i + 1) % around
      const [a, b, c, d] = [s * around + i, s * around + next, (s + 1) * around + i, (s + 1) * around + next]
      index.push(a, c, b, b, c, d)
    }
  // 兩端封口各用一圈新的頂點，邊緣才有清楚的稜線
  for (const end of [0, stations.length - 1]) {
    const [x, , low, high] = stations[end]
    const base = positions.length / 3
    for (let i = 0; i < around; i += 1) positions.push(...positions.slice((end * around + i) * 3, (end * around + i) * 3 + 3))
    positions.push(x, (low + high) / 2, 0)
    for (let i = 0; i < around; i += 1) {
      const pair = [base + i, base + ((i + 1) % around)]
      index.push(base + around, ...(end ? pair : pair.reverse()))
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

// 收集零件：add(幾何, 色票, 位置, 旋轉, 縮放)；strut(起點, 終點, 半徑, 色票) 畫兩點之間的柱子
// rig(支點, 動作) 回傳一個子組裝器：裡面的零件以支點為原點、另外烘焙成會動的小群組（motions.js 的動作）
export function builder() {
  const parts = []
  const rigs = []
  const rig = (pivot, motion) => {
    const sub = builder()
    rigs.push({ pivot, motion, parts: sub.parts })
    return sub
  }
  const add = (geometry, token, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = [], scale = 1, outline = true) => {
    const s = Array.isArray(scale) ? scale : [scale, scale, scale]
    const matrix = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(...s))
    parts.push({ geometry, token, matrix, outline })
  }
  const strut = (from, to, radius, token, outline = true, segments = 10) => {
    const a = new Vector3(...from)
    const b = new Vector3(...to)
    const direction = b.clone().sub(a)
    const length = direction.length()
    const matrix = new Matrix4().compose(
      a.clone().add(b).multiplyScalar(0.5),
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()),
      new Vector3(1, 1, 1),
    )
    parts.push({ geometry: cyl(radius, radius, length, segments), token, matrix, outline })
  }
  return { add, strut, rig, parts, rigs }
}

// 把一組零件合併成一份陣列（位置、法線、頂點索引與包圍球）
function mergeList(parts) {
  let vertices = 0
  let corners = 0
  for (const { geometry } of parts) {
    if (!geometry.attributes.normal) geometry.computeVertexNormals()
    vertices += geometry.attributes.position.count
    corners += geometry.index ? geometry.index.count : geometry.attributes.position.count
  }
  const position = new Float32Array(vertices * 3)
  const normal = new Float32Array(vertices * 3)
  const index = vertices > 65535 ? new Uint32Array(corners) : new Uint16Array(corners)
  const turn = new Matrix3()
  let base = 0
  let at = 0
  for (const { geometry, matrix } of parts) {
    const { array: p, count } = geometry.attributes.position
    const n = geometry.attributes.normal.array
    const m = matrix.elements
    const t = turn.getNormalMatrix(matrix).elements
    for (let i = 0; i < count; i += 1) {
      const from = i * 3
      const to = (base + i) * 3
      const [x, y, z] = [p[from], p[from + 1], p[from + 2]]
      position[to] = m[0] * x + m[4] * y + m[8] * z + m[12]
      position[to + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]
      position[to + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
      const [u, v, w] = [n[from], n[from + 1], n[from + 2]]
      const nx = t[0] * u + t[3] * v + t[6] * w
      const ny = t[1] * u + t[4] * v + t[7] * w
      const nz = t[2] * u + t[5] * v + t[8] * w
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
      normal[to] = nx / length
      normal[to + 1] = ny / length
      normal[to + 2] = nz / length
    }
    if (geometry.index) {
      const { array, count: total } = geometry.index
      for (let i = 0; i < total; i += 1) index[at + i] = base + array[i]
      at += total
    } else {
      for (let i = 0; i < count; i += 1) index[at + i] = base + i
      at += count
    }
    base += count
  }
  return { position, normal, index, sphere: sphereOf(position) }
}
// 包圍球 [x, y, z, 半徑]：先算好，第一次繪製時就不必在主執行緒逐點計算
function sphereOf(position) {
  const low = [Infinity, Infinity, Infinity]
  const high = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < position.length; i += 3)
    for (let k = 0; k < 3; k += 1) {
      const value = position[i + k]
      if (value < low[k]) low[k] = value
      if (value > high[k]) high[k] = value
    }
  const [cx, cy, cz] = low.map((value, k) => (value + high[k]) / 2)
  let far = 0
  for (let i = 0; i < position.length; i += 3) far = Math.max(far, (position[i] - cx) ** 2 + (position[i + 1] - cy) ** 2 + (position[i + 2] - cz) ** 2)
  return [cx, cy, cz, Math.sqrt(far)]
}
// 依材質合併成少數網格，另外合併一份給描邊用；只有陣列、沒有材質，可以在背景執行緒執行
export function mergeParts(parts) {
  const byToken = new Map()
  for (const part of parts) {
    if (!byToken.has(part.token)) byToken.set(part.token, [])
    byToken.get(part.token).push(part)
  }
  const outlined = parts.filter(({ outline }) => outline)
  return { meshes: [...byToken].map(([token, list]) => ({ token, ...mergeList(list) })), outline: outlined.length ? mergeList(outlined) : null }
}
// 合併好的陣列 → 幾何
export function geometryOf(kit, { position, normal, index, sphere: [x, y, z, radius] }) {
  const geometry = kit.own(new BufferGeometry())
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('normal', new BufferAttribute(normal, 3))
  geometry.setIndex(new BufferAttribute(index, 1))
  geometry.boundingSphere = new Sphere(new Vector3(x, y, z), radius)
  return geometry
}
// 少量零件（列車、底板風景）直接在主執行緒合併成幾何
export function bake(kit, parts) {
  const { meshes, outline } = mergeParts(parts)
  return { meshes: meshes.map(({ token, ...data }) => ({ token, geometry: geometryOf(kit, data), material: kit.material(token) })), outline: outline && geometryOf(kit, outline) }
}

// 小盆栽／樹叢
export function bush(b, [x, z], size = 1) {
  b.add(ball(0.16 * size), 'leaf', [x, 0.16 * size, z])
  b.add(ball(0.11 * size), 'leaf', [x + 0.1 * size, 0.24 * size, z + 0.05 * size])
  b.add(ball(0.09 * size), 'pinkSoft', [x - 0.08 * size, 0.27 * size, z - 0.04 * size])
}
// 粉色小樹
export function tree(b, [x, z], size = 1) {
  b.add(cyl(0.05 * size, 0.07 * size, 0.45 * size, 10), 'creamDeep', [x, 0.22 * size, z])
  b.add(ball(0.26 * size), 'leaf', [x, 0.62 * size, z])
  b.add(ball(0.18 * size), 'leaf', [x + 0.16 * size, 0.52 * size, z + 0.08 * size])
  b.add(ball(0.15 * size), 'pinkSoft', [x - 0.13 * size, 0.78 * size, z - 0.05 * size])
}
// 條紋遮陽棚：寬 width、往前斜，前緣有扇貝小球
export function awning(b, [x, y, z], width, stripes = 6) {
  const stripe = width / stripes
  for (let i = 0; i < stripes; i += 1) {
    const sx = x - width / 2 + stripe * (i + 0.5)
    b.add(rbox(stripe, 0.035, 0.42, 0.015), i % 2 ? 'white' : 'pinkDeep', [sx, y, z], [0.42, 0, 0])
    b.add(ball(0.055, 10, 8), i % 2 ? 'white' : 'pinkDeep', [sx, y - 0.1, z + 0.19])
  }
}

