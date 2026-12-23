微縮 3D 導覽框的模型資料夾（設定表在 src/lib/modelRegistry.js）

對應規則：0. byId 指定 → 1. 客製地標 → 2. 類別通用
沒有 .glb 時使用程式內建的 3D 模型：機場、浦東機場、豫園、東方明珠、陸家嘴、武康大樓、住宿、遊樂園為自帶底座與名牌的
粉色等角微縮場景（src/lib/dioramas.js），其餘類別為簡易占位模型（src/lib/placeholders.js）
1. 類別模型：照檔名放進來就自動生效，不用改程式
   cat_hotel.glb（住宿）、cat_food.glb（餐廳）、cat_park.glb（遊樂園）、cat_shop.glb（商圈・購物）、
   cat_transit.glb（交通站）、cat_luggage.glb（寄放行李）、cat_default.glb（其他）
2. 地標模型：檔名為地標的 key，目前有
   airport_pvg.glb（浦東機場）、airport.glb（其他機場）、yuyuan.glb（豫園）、oriental_pearl.glb（東方明珠）、lujiazui.glb（陸家嘴）、wukang.glb（武康大樓）、disneyland.glb（迪士尼樂園）
   新地標在 landmarks 補一行，例如 { key: 'bund', match: ['外灘'], placeholder: 'cat_default' }，再放 bund.glb
3. 要指定某一張行程卡片，在 byId 填 { 項目 id: 'key' }
4. 建置時會自動掃描這個資料夾，只讀取實際存在的檔案；開發時新增檔案後要重新啟動 npm run dev
5. 模型會自動縮放置中到底座上；方向或高度不對時用 tune: { scale, rotateY（弧度）, lift } 微調
6. 建議規格：每個模型 30k 三角面以內、1 MB 以內、貼圖 1024px 以內，
   先壓縮：npx @gltf-transform/cli optimize in.glb out.glb --compress meshopt

待替換清單（目前全部使用程式內建模型；開發模式在 console 會列出最新清單，放入檔案後自動消失）
- 地標：airport_pvg.glb、airport.glb、yuyuan.glb、oriental_pearl.glb、lujiazui.glb、wukang.glb
- 類別：cat_hotel.glb、cat_food.glb、cat_park.glb、cat_shop.glb、cat_transit.glb、cat_luggage.glb、cat_default.glb
- 打光：場景有環境貼圖、暖白主光（投影）與粉紫邊緣光，.glb 建議用 PBR 材質（MeshStandard），不要烘死光影
