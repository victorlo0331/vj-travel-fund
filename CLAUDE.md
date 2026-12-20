# V&J的旅遊基金

V 與 J 兩人共用的旅遊存錢網站：記錄存提款、管理旅遊目標與進度。

## 1. 技術棧

- Vite + React
- Tailwind CSS
- Firebase：Auth（Google 登入）與 Firestore
- 拖曳排序：`@dnd-kit/core` 與 `@dnd-kit/sortable`
- 部署：GitHub Pages（repo 名稱為 `vj-travel-fund`，Vite 的 `base` 需設為 `/vj-travel-fund/`）

## 2. 身分驗證與白名單

- 進入網站的第一畫面就是 Google 登入，未登入不得看到任何基金資料。
- 只允許以下兩個帳號登入並讀寫資料：
  - V：`V_EMAIL`
  - J：`J_EMAIL`
- 以上為代稱。真實 Email 只放在 Firebase 後台，不可寫進 repo 的任何檔案（含程式碼、文件、規則範本與 commit 訊息）。
- 其他帳號登入時，顯示「此基金僅限 V&J 登入」，並提供登出按鈕。
- 白名單寫在 Firebase 後台發布的安全規則中；repo 的 `firestore.rules` 只放代稱，發布時才換成真實 Email。
- 登入後讀取自己的 `users/{uid}`（`role`、`displayName`、`online`、`lastActive`）：尚未設定 `role` 時，先讓使用者選擇 V 或 J；選定後不可更改，也不可與對方重複。
- 只有 `permission-denied` 視為非白名單帳號，其他錯誤可重試；兩種畫面都要顯示 `error.code` 與 `error.message`。
- 資料由安全規則保護；前端檢查只負責畫面顯示，無法真正保護資料。

## 3. 視覺風格

- 甜蜜粉色系、有質感、現代簡約。
- 配色：柔和粉紅、奶油白，以玫瑰金點綴。
- 圓角卡片與細膩陰影。
- 兼顧手機與桌機排版。

## 4. 功能需求

### 總覽

- 頁面最大標題為「V&J的旅遊基金」。
- 這是兩人的共同帳戶，V 與 J 各自用自己的帳號存入。
- 上方：顯示目前總金額（兩人存入總和 − 所有取出）。
- 右上角並排顯示 V 與 J 的線上狀態：停留在網站時每 30 秒更新 `lastActive`，關閉視窗或登出時標記離線；60 秒內有更新且未離線為綠點（呼吸動畫），否則為灰點。
- 下方分左右兩欄：左邊 V 的累積存入金額，右邊 J 的累積存入金額。
- 取出只從共同基金扣除，不會減少 V 或 J 的累積存入金額。
- 累積存入金額下方以小字顯示 V 與 J 的「目前餘額」：每個目標剩下的錢依兩人存入該目標的比例計算（`personalBalances`），兩人相加等於目前總金額；完成出發後會同步扣除。
- 兩人的卡片上顯示稱號徽章，級距定義在 `src/lib/milestones.js`：稱號依「淨存入」（自己存入 − 自己取出，不扣完成出發的旅費），小獎章依存入次數；點擊開啟「雙人里程碑圖鑑」。圖鑑記得是從誰的卡片點開的（`MilestonesModal` 的 `person`）：「存錢稱號」清單中，該成員還沒達到的稱號下方只顯示他自己的一條進度條（淨存入 ÷ 門檻，封頂 100%，不加頭像）與「還差 NT$…」；沒有指定成員時，兩人都沒解鎖的稱號才畫 V／J 兩條對照。「存入次數獎章」用同一個進度條，還差的單位為「次」。
- 里程碑圖鑑含世界地圖（`d3-geo`、`topojson-client`、`world-atlas` 110m，延遲載入）與國家獎章：目標選了國家，且該目標有存入紀錄或已出發才點亮（`countryStats`）；畫不出國界的小地區用 `point` 座標畫小塊圓形版圖。
- 世界地圖的國家不畫中心標記點，以整塊版圖表示狀態（顏色為 `--color-map-departed` #B83358 與 `--color-map-saving` #E09F5A）：只在存錢中為琥珀金並柔和呼吸（`animate-country-breathe`，約 2.5s 的透明度與外光脈衝）；已出發為莓果紅且靜止；已出發又有新的存錢中目標（`countryStats` 的 `saving`：未出發且已有存入）則莓果紅並重新呼吸。特寫時不呼吸。世界地圖畫不出國界的小地區（香港、新加坡等）以一小塊圓形版圖代替，同樣填色與呼吸。
- 世界地圖可切換「平面」（`geoEqualEarth`，拖曳左右轉動經度、放大後可上下平移）與「地球儀」（`geoOrthographic`，拖曳任意轉動，背面的標記點不畫），選擇記在 `localStorage` 的 `vj_map_mode`。預設轉到點亮國家的中間，平面地圖預設拉近讓陸地上下撐滿。拖曳超過 5px 才算轉動，放開後不觸發點擊。右下角有放大／縮小／重設視角按鈕；雙指、滾輪與＋／－一律以地圖框中心縮放（`zoomCenter`），兩指一起移動不會平移；拖曳與縮放後都經過 `contain`：以「預設視角對著中心縮放」的位置為準，只能在放大多出來的範圍內移動，縮回預設比例就回到正中央（地球儀不平移，平面地圖只有上下）。特寫、地球儀與放大後的平面地圖為 `touch-none`，手指操作全部交給地圖（否則瀏覽器會搶走上下拖曳）；只有預設比例的平面地圖用 `touch-pan-y` 讓彈窗能上下捲動。地圖的 pointerdown 不往外傳。游標在地圖框內滾動滾輪（全景與特寫皆同）縮放地圖，並以非被動監聽阻止外層頁面捲動；移出地圖框即恢復正常捲動。點國家時同一段 JS 動畫（約 600ms，`cubic-bezier(0.22, 1, 0.36, 1)`）先在前 45% 把國家轉到中央、全程推鏡放大，城市界線用「國家轉到中央」的投影畫，轉到定位後淡入。
- 世界全景另為「已出發且填了城市」的目標畫城市光點（白框莓果紅＋呼吸光暈，同城市只畫一個），座標來自 `src/lib/cities.js` 的 `COORDS`（`cityPoint`），未收錄的城市退回國家中心；有城市光點的國家不再畫國家標記點。滑鼠移上或聚焦顯示「城市 · 已出發」膠囊，點擊放大到所屬國家。放大特寫時不畫光點。新增快速選項城市時要一併補上座標。
- 點擊點亮的國家（或資訊列的「看城市 🔍」）以同一個相機連續推鏡（約 600ms，`cubic-bezier(0.22, 1, 0.36, 1)`）放大到該國，城市／行政區界線用世界地圖的投影畫在同一層並柔和淡入，返回時同樣平滑縮回（都在 `WorldMap`）。不釘標記點，以區塊填色區分已出發（莓果紅）與存錢中（琥珀金），已著色區塊加較深描邊與微陰影，未列入目標為淡粉底細邊框。畫面上太小的已著色城市（如沖繩、香港）自動加光暈圓環與毛玻璃名牌。特寫時可滾輪、拖曳與雙指縮放；點摘要中的城市會飛躍聚焦，再點一次回到全國。界線圖資為 Natural Earth admin-1，以 `scripts/build-admin1.mjs` 產生到 `src/data/admin1/{國家代號}.json`；打開圖鑑時在背景預載點亮國家的圖資，滑鼠移上或手指碰到國家時也預載（`prefetchAdmin1`），載入完成的圖資同步取用，不顯示載入中。沒有圖資時退回國家輪廓。城市比對（簡繁、別名、英文、去掉市／縣／省字尾）與常見城市對應的行政區在 `src/lib/cities.js`（`matchRegions`）。
- 明細可依對象（全部／V／J）與類型（全部類型／存入／取出／完成出發）篩選，收合在「匯出備份」旁的「篩選」按鈕中，篩選中顯示小圓點；「管理明細」的全選與刪除只作用於目前篩選出的紀錄。
- 「匯出備份」把全部明細（不受篩選影響）下載成含 BOM 的 UTF-8 CSV，取出與出發為負數。
- 顯示存提款明細，每筆標示類型（存入／取出）、操作人（V 或 J）、金額、目標、備註與時間。

### 完成出發

- 累積金額達到目標時，卡片顯示「完成出發 ✈️」；確認後扣除該目標的全部累積金額（含多存的部分）。
- 用 `writeBatch` 同時將目標標記為 `status: 'completed'`、`completedAt`，並新增 ID 為 `trip_{goalId}`、類型為 `trip` 的明細。
- 已完成的目標移到列表下方的「已出發回憶區」並鎖定，不能存入、取出、編輯或排序；以旅遊紀念明信片呈現（郵戳、總基金、雙人旅行小語），底部可展開當時的內項與旅遊小筆記。
- 旅行小語存在 `goals` 的 `memoryNoteV`、`memoryNoteJ`（最多 500 字，清空時移除），已出發後才能寫，且只能寫自己那一格；不受「編輯目標」開關限制。復原成未完成時保留內容。
- 刪除出發明細時，確認彈窗要醒目提示，同一個 batch 會把目標恢復成未完成。出發不影響 V／J 的累積存入金額，只扣除「目前餘額」。
- 使用權限與「取出」相同。

### 功能權限

- V 是管理員，永遠可以使用全部功能；右上角「權限設定」可開關 J 的功能：存入、取出、編輯目標（含新增與排序）、刪除目標、刪除明細。
- 預設 J 不能刪除明細，其他功能皆可使用。設定存在 `settings/permissions`，變更後 J 的畫面即時更新。
- 前端隱藏與 `firestore.rules` 必須同時限制；新增功能開關時，兩邊的預設值要一致。

### 管理明細

- 「管理明細」模式可勾選、全選並批次刪除明細，刪除前需確認。
- 目標、V／J 與總金額一律由明細即時加總，不在 `goals` 另存累積金額；刪除明細後自動回推。
- 管理員 V 在「管理明細」可把選取的明細「移動至目標」（僅限進行中的目標，可選填內項 `subItemId`），用 `writeBatch` 改 `goalId`、`goalName`、`subItemId`（以及下面的用途轉換）；操作人、金額與時間一律不變。已出發旅程的明細鎖定、不可移動；會讓目標變成負數時不允許。J 不顯示此功能。
- 移動時可選用途：「一般移動」、「轉為幫對方代墊」（加上 `advanceFor`）、「轉為償還代墊」（改成 `repay` 並加上 `creditor`，移除 `subItemId`；這筆錢離開基金抵銷欠款，總金額與原目標減少、新目標不變、債權人累積扣回）。只有一般存入能轉換，償還只能用欠款人自己的存入、且不可超過尚欠金額；內項選單會列出目標未還清的還款項目，選了就自動切換為償還。轉換也適用於原本就在同一目標的紀錄。償還後顯示提醒對話框。邏輯在 `movedRecord`。
- 指定內項的存款會優先填到該內項，其餘依 `budgetProgress` 的順序分配。
- 刪除目標前，提示該目標是否還有存提款紀錄。
- 若刪除會讓某個目標（或未指定目標）變成負數，不允許刪除，並提示一併選取取出紀錄。

### 存入與取出

- 提供「存入」與「取出」按鍵。
- 可選擇目標、輸入金額與備註。
- 操作人依目前登入的帳號自動記錄，不可手動選擇；唯一例外是管理員 V 在「存入」可切換「代 J 存入」（預設自己），紀錄的 `by` 為 `'J'` 並加上 `createdBy: 'V'`，所有統計都算在 J 名下，明細標示「V 代為新增」。取出紀錄必須清楚顯示是誰取出的。
- 取出金額不可超過共同基金總金額。
- 按「取出」時先跳出俏皮的存錢彩蛋：「繼續存錢 💕」刻意放大並直接關閉，「好吧給你修改」刻意縮小，按下才開啟取出表單。「完成出發」不經過彩蛋。
- 存入或取出成功後跳出互動小卡片（存入粉色、取出蜜桃橘粉），約 3.3 秒自動淡出或點擊關閉，不擋住其他操作。台詞由 `src/lib/quips.js` 依當下情境產生：存入依序優先為目標跨越 50／80／100%、代墊與還款、累積超車，其餘（內項進度、金額級距、23:00～04:00）按權重隨機；取出 5,000 以上為大地震台詞。不連續出現相同句型（記在 `localStorage` 的 `vj_last_quip`）。
- 存入可選填內項（`subItemId`），只限進行中目標的一般存入與代墊。
- 即時同步至 Firestore。

### 發薪日提醒與快捷存入

- V 與 J 各自的設定存在 `userSettings/{V|J}`：`payday`（1～31，可不設）、`templates`（`[{ id, label, amount, goalId, subItemId, isMonthlyPrimary }]`，最多 10 個，只有一個主打）、`skippedMonth`（`YYYY-MM`）。只能讀寫自己的。邏輯在 `src/lib/quickDeposits.js`。
- 模板的目標已刪除或已出發時退回未指定目標，內項不存在時不指定。
- 發薪日當天起 3 天內（當月沒有這天時以月底計算，可跨到下個月），若發薪月份內尚未以主打模板（`templateId`）或相同目標＋金額存入，且未按「本月略過」，就在目標區上方顯示提醒橫幅；不符合時平滑收起、不佔空間。
- 「一鍵存入 ✨」直接以主打模板建立存入（記下 `templateId`）並觸發誇讚小卡片；「本月略過」寫入 `skippedMonth`。
- 「存入」彈窗最上方顯示「⚡ 快捷存款模板」膠囊與「⚙️ 設定發薪日與模板」按鈕；點模板自動填好目標、內項與金額，未再改動就記下 `templateId`。

### 代墊與還款

- 「存入」選擇目標後可選「幫對方代墊付款 🤝」；登入者在該目標有欠款時，另可選「還款給對方 💸」。只有欠款人自己能登記還款。
- 代墊是帶有 `advanceFor`（被代墊的人）的存入：總金額、目標與付款人的累積存入照常增加，內項進度算在被代墊的人名下。
- 還款是類型 `repay`、帶有 `creditor` 的明細：總金額與目標金額都不變，只把累積存入從 `creditor` 移到還款人；金額不可超過欠款。
- 還款內項由明細推算（`repaymentsOf`），不存進 `subItems`、不計入 `targetAmount`、不能編輯或刪除，固定排在內項最下方。同方向未還清時累加，還清後再代墊則另起一項。
- 選擇還款時，金額欄下方提醒「只會更新網站上的還款進度」；送出後以「還款紀錄已更新 ✨」對話框提醒實際轉帳給對方（還清時加上結清祝賀），取代誇讚小卡片。
- 已出發的目標仍可還款。有未還清的代墊時不允許刪除目標；刪除或移動明細會讓還款超過代墊時也不允許。

### 旅遊目標

- 可新增、編輯、刪除旅遊目標。
- 每個目標包含目標金額與進度條。
- 可選填預算內項 `subItems`（`[{ id, name, amount, isPaid, owner }]`，最多 50 項），在「預算明細設定」或編輯目標的彈窗中新增、修改、刪除與拖曳排序；權限與「編輯目標」相同。
- 內項在進度條下方一項一列，顯示歸屬標籤、名稱、已訂徽章、「已存金額 / 目標金額」（與主進度條一致）、百分比與獨立小進度條；下方以口語化提示顯示正在存的項目還差多少。
- `owner` 為 `'V'`、`'J'` 或 `'shared'`（共同，沒有此欄位時的預設值）。進度由 `budgetProgress` 分配，每一塊錢只算一次：兩人存入該目標的錢先填自己負責的內項，其餘依順序填共同內項（沒存過該目標的人，其內項也在此時分配），再有剩才填其他未滿的內項。
- `isPaid` 代表已預訂或付清（沒有此欄位視為 `false`），顯示「已訂 ✓」小徽章；點卡片上的內項可直接切換，也可在彈窗中切換後儲存。操作提示每台裝置只出現一次（看滿 6 秒或點過任一內項），記在 `localStorage` 的 `vj_paid_hint_shown`。
- 有內項時，`targetAmount` 一律等於內項加總；內項全部刪除後移除 `subItems` 欄位，恢復手動設定目標金額。
- 修改內項時用 transaction 讀取最新內容再寫入，避免兩人同時編輯互相覆蓋。
- 可選填 `departureDate`（`YYYY-MM-DD`）與 `notes`（最多 2000 字），清空時移除欄位。未出發的目標在標題旁顯示倒數標籤（與國旗標籤包成同一組，換行時一起換）；有筆記時顯示「旅遊筆記 📝」按鈕，已出發的目標只能查看。
- 筆記儲存前檢查對方是否同時改過，有衝突時不覆蓋並提示使用者。
- 可選填 `countryCode`（ISO 兩碼，清單與中文名稱在 `src/lib/countries.js`），清空時移除欄位；卡片標題旁與紀念明信片顯示 `CountryFlagBadge` 圓形向量國旗（`flag-icons` 的 1x1 SVG，不用 Emoji 國旗）＋名稱。已出發的目標只能另外補上或修改國家與城市，權限同「編輯目標」。
- 選了國家後可選填城市 `cities: string[]`（可複選，最多 10 個、每個 30 字，需先有 `countryCode`；換國家或清空時一併移除）。舊資料的單一字串 `city` 讀取時轉成 `[city]`，存檔改到城市時寫入 `cities` 並移除 `city`。表單的熱門城市膠囊可多選切換，已選城市以標籤列顯示（× 移除），自訂城市按 Enter 或「＋ 加入」；國家徽章顯示「{國家} · {城市1}、{城市2}」，超過 3 座寫成「{城市1}、{城市2} 等 N 城市」（`placeLabel`）。世界地圖光點、國家特寫填色、光暈名牌與城市清單都逐一處理每座城市。
- 支援滑鼠與觸控上下拖曳排序，拖曳後即時把新順序存回 Firestore。

### 底部導覽與分頁

- 底部固定 iOS 液態玻璃風格的懸浮膠囊導覽列（`BottomNav`），以 `activeTab` 狀態局部切換主內容，不重新整理網頁；選中分頁背後有滑動的透光水滴，內容切換時淡入微滑動。
- 導覽列可「按住滑動」選分頁：在膠囊上按住（觸控或滑鼠）左右滑動時，水滴依手指位置 1:1 跟隨（無過渡）並膨脹成玻璃透鏡，圖示與文字依與水滴中心的距離放大，最近的一項轉莓果紅。滑動超過 6px 後上方主畫面同步預覽：`BottomNav` 以 `onPreviewStart`／`onPreview(連續進度 0～4)`／`onPreviewEnd(最近的分頁)` 呼叫 `TabPager` 的 `beginPreview`／`preview`／`endPreview`，軌道每幀以短緩衝追上水滴的進度（按下就跳到遠處時也是滑過去），只畫出正經過與水滴指向的分頁。放手時水滴與軌道一起以 320ms、`cubic-bezier(0.22, 1, 0.36, 1)` 吸附並切換、平滑捲回頂部；沒有滑動的輕點走 `onChange`（`slideTo`）。用 Pointer 事件與 `setPointerCapture`，膠囊加 `touch-none select-none`；按鈕的 `onClick` 只處理鍵盤（`event.detail === 0`）。水滴的吸附動畫寫在 class，TabPager 只暫時改 inline 樣式。
- `TabPager` 的軌道：操作時畫出的分頁放在自己的格子（相對目前分頁的位置 k，`left: calc(k * (100% + var(--pager-gap)))`，間隔等於左右內距相加），整條軌道用 `translate3d` 平移；平時只畫目前分頁。軌道不可加 `will-change` 或常駐 transform，否則分頁內的 `position: fixed` 會跑位。
- 由左至右：`home` 主頁（原本的基金儀表板）、`tasks` 旅行、`dev1` 美食口袋、`dev2` 回憶拍立得、`dev3` 神秘彩蛋；後三者帶 `🚧` 小徽章，進入施工中頁面（`ComingSoon`，各有自訂 SVG 插畫、開發進度條與回主頁按鈕）。
- 點導覽列（或回主頁按鈕）切換分頁時呼叫 `TabPager` 的 `slideTo(key)`：把目標分頁畫在對應的一側（依 `TABS` 順序，往右的分頁在右側），整條軌道以 320ms、`cubic-bezier(0.22, 1, 0.36, 1)` 整頁滑過去，舊頁面滑出、新頁面滑入，水滴同步移動，完成後平滑捲回頂部；動畫進行中再點會被忽略。只有第一次進入時播 `animate-tab-in`。
- 只有底部導覽列能切換分頁（輕點或按住滑動）；主內容區不監聽左右滑動換頁（已移除 `TabPager` 的觸控／滑鼠拖曳換頁），在天數列、地圖、橫向清單或觸控板上滑動都不會誤切分頁。不可再加回主內容的換頁手勢或橫向 scroll-snap。
- 整頁鎖定縮放，像原生 App 一樣固定比例：`index.html` 的 viewport 設 `maximum-scale=1.0, user-scalable=no`，`html`／`body`／`#root` 為 `touch-action: pan-x pan-y`，iPhone 另在 `main.jsx` 擋下 `gesturestart` 等手勢事件。地圖特寫自己處理縮放（滾輪、拖曳、雙指與右下角＋／－／⟲ 按鈕）。
- `html`／`body` 設 `overflow-x: clip`，任何超寬元素都不能把整頁撐寬（撐寬會讓內容看起來偏左）；主頁的單欄 grid 用 `grid-cols-1` 與 `*:min-w-0`，寬內容只在卡片內處理。
- 主內容底部預留導覽列的空間（`pb-32`；導覽列左右 `inset-x-3`、字級 11px，下方有奶油色漸層讓捲到後面的內容淡出），頂部在線狀態列整排靠右（`justify-end`，按鈕群以 `-mr-2 sm:-mr-3` 抵銷內距，讓「登出」與卡片右緣切齊），在窄螢幕（約 375px）維持單行不折行，「立即更新」浮動條顯示在導覽列上方。

### 旅行

- 分頁標題與導覽列標籤為「旅行」（分頁 key 仍是 `tasks`）。
- 選擇旅程膠囊 → 旅程標題（名稱＋國旗＋倒數）→ 導覽框上方的「🧸 微縮模型／🗺️ 路線地圖」切換（`Segmented`，選擇記在 `localStorage` 的 `vj_guide_view`；地圖第一次切過去才載入，之後兩者都只以 `hidden` 隱藏、不卸載，控制台不再有「路線地圖」按鈕）→ 🧸 微縮導覽或當日路線地圖（見下方，兩個分頁都顯示）→ 天數導覽列（緊接在微縮導覽下方，兩個分頁都顯示）→ 雙模式切換（`TripTasks` 的 `view`，滑動底色的分段控制，只切換這一區、不換大分頁）：「🗺️ 行程規劃」（預設，`ItineraryPlanner`）與「✅ 行前任務（已完成／總數）」（整體任務進度條＋任務卡片）。切到行前任務時行程規劃器只以 `hidden` 隱藏、不卸載（天數、選中的站與導覽框都保留）；`DayMap` 以 `ResizeObserver` 在重新顯示或改變寬度時 `invalidateSize`。

#### 行程規劃器

- 在「🗺️ 行程規劃」分頁（`ItineraryPlanner`，微縮導覽畫在卡片外面），沒有「行程規劃器」標題區（只留 sr-only 標題），也不再包一層卡片外框（沒有底色與邊框），只留 `px-2` 小內距，讓航班卡、AI 排程條與時間軸和天數列（`DayTabs` 的捲動容器 `py-4 px-3 scroll-px-3 gap-2.5`，外層 `-my-3` 抵銷；Day 卡片與「＋ 新增天」同為 `h-14 min-w-20 rounded-2xl`，平常 `shadow-soft`、選中 `shadow-glow`）一樣離邊緣留一點距離、陰影不被裁掉，不可貼齊邊緣；底部預留 `pb-[calc(6rem+env(safe-area-inset-bottom))]`，最後一項不被導覽列蓋住。規劃區與 `TripTasks` 外層都不加 `overflow-clip`／`overflow-x-clip`（整頁的橫向超寬由 `html`／`body` 的 `overflow-x: clip` 處理），陰影與光暈不可被裁切；必須橫向捲動的列（天數列、旅程膠囊、順路私房推薦、地圖站點列）一律補上下左右緩衝內距再用負邊距抵銷。陰影 token（`src/index.css`）：`shadow-soft`（一般膠囊）、`shadow-card`（卡片）、`shadow-glow`（選中光暈，最遠約 12px）、`shadow-lift`（浮起選單）。目前使用的地圖以半透明小標示（`MapBadge`）放在 AI 排程列標題右側，和 ▾／收合並排（不用絕對定位）。「行程規劃／行前任務」切換外框為 `mx-2 p-1.5 rounded-full`，選中膠囊 `inset-y-1.5 left-1.5`，不貼外框。由上而下：（還沒有航班時才有的）航班設定條（`FlightPanel`，「設定 ▾」）→「✨ AI 智慧排程」卡片（`AiSchedule`，一個多行輸入框可貼訂票文字並口語描述需求；還沒有排進天數的行程時展開，已有行程時收合成「✨ 用 AI 重新排程 / 貼上航班」按鈕條）→ 當日工具列（一排：交通方式切換（`Segmented` 的 `stretch`：手機上撐滿整行、三個選項平均置中，sm 以上依內容寬度；本日最佳化與查網路評價時段在手機上同樣撐滿一行、兩顆平分，外層 `sm:contents`）、本日順路最佳化、🔎 查網路評價時段、交通合計，右側「🏨 {今晚住宿} ▾」按鈕（手機最寬 70%、sm 以上 22rem，`title` 顯示完整名稱）收合 Day N 與城市、刪除這天、住宿卡片與交通支付說明 `TransitNote`，預設收起，`dayPanel`）→「🔎 查詢依據」（有查詢過才顯示）→ 抵達卡片（`ArrivalCard`，已併入航班摘要：航班號與起飛日期時間，右上「入境備忘 / 航班 ▾」在卡片下方展開 `FlightPanel`；最後一天的出發卡片同樣有「航班 ▾」，展開位置記在 `flightAt`，`FlightPanel` 的 `open`／`onOpen` 由規劃器控制，已有航班且收合時上方只留「依航班建立 N 天行程」，`bare`）與時間軸 →「＋ 新增行程」→ 出發前往機場 → 順路私房推薦。
- 已移除「待排靈感池」：畫面不再顯示沒有 `day` 的項目（舊資料保留、不報錯，AI 排程仍會把它們當作候選地點）；刪除某天時當天的天數、住宿與行程一起刪除（`removeDay`），設定新住宿時取代原本的住宿（`moveToDay`），都不再移回靈感池。
- 資料存在 `tripItineraries/{goalId}`：`{ items, mode?, engine? }`，`items` 為平面清單（順序即畫面順序，格式說明在 `src/lib/itinerary.js` 開頭）：`{ kind: 'day', day, city? }` 天數標記；`{ kind: 'stay', day, nights?, pending? }` 住宿；`{ kind: 'spot' | 'food' | 'transport', day, time?, duration?, bestTimeTip?, timing? }` 行程卡片（`timing` 見下方「網路評價時段」）；沒有 `day` 的項目為舊版待排靈感池（畫面不顯示）；共同欄位 `id`、`name`、`note?`、`city?`、`lat?`、`lng?`。最多 50 個項目（含天數標記，與 `firestore.rules` 一致，規則只檢查數量）。修改一律用 `changeItems(goalId, transform)`：transaction 讀取最新內容後套用純函式（`moveToDay`、`reorderDay`、`removeDay`、`withDays` 等），畫面先套用同一個 transform。
- ✈️ 航班與入境資訊（`FlightPanel`，邏輯在 `src/lib/flights.js`）：去回程航班存成 `{ kind: 'flight', dir: 'out' | 'back', no, from, fromTerminal, to, toTerminal, depart, arrive }`（時間為當地 `YYYY-MM-DDTHH:MM`），另有選填的 `airline`。「📋 貼上訂票文字自動帶入」（`FlightPanel`，沒有航班時「展開設定」直接打開）以 `extractFlights` 解析：先用 `parseBooking` 本地解析（`cleanBookingText` 濾掉 airline logo、艙等、機型、飛行時間；依「去程／回程」標題切段，同一座機場的代號＋中文名稱＋航廈合併成 `from: 'TPE 臺灣桃園國際機場'`、`fromTerminal: '1'`，`+1` 表示隔天抵達），欄位不齊時再請 Gemini 以結構化 JSON 補齊；解析後直接儲存（`withFlights`），還沒有入境備忘錄時依抵達機場的國家（`countryOfAirport`）以內建範本自動產生。AI 排程的 schema 含 `detectedFlights`：`planSchedule` 先本地解析貼上的航班並帶進提示，回傳 `flights`，`AiSchedule` 立即寫入航班卡片；訂票文字不會進靈感池（`withoutBooking`）。去回程日期比目前天數多時提供「依航班建立 N 天行程」。入境與通關備忘錄存成一筆 `{ kind: 'guide', sections: [{ icon, title, items: [{ id, text, done }] }] }`，兩人同步勾選；由 `generateEntryGuide`（AI）產生，AI 無法使用時用 `defaultGuide` 內建範本（CN、JP、其他）。航班與備忘錄不屬於任何一天，`isPlanItem`／`isMetaItem` 用來區分，`applySchedule` 會保留它們。
- 頭尾日連動：Day 1 頂端顯示 `ArrivalCard`（抵達時間＋入境領行李 `ARRIVAL_BUFFER.immigration`＋前往第一站的車程 → 實際可開始行程時間，`arrivalPlan(flight, transfer)`；車程直接用時間軸第一段交通（機場 → 第一站）的同一個 `estimateLeg` 估算，兩處數字一致，機場未定位時才退回 `ARRIVAL_BUFFER.transfer`）；最後一天底部顯示 `DepartureCard`（起飛 − 提前報到 `DEPARTURE_BUFFER.checkIn` 3 小時 − 往機場車程 → 最晚出發時間，`departurePlan`，附導航到機場）。時間早於可開始或晚於最晚出發的卡片顯示 ⚠️ 提醒（`flightWarning`）；AI 排程與本日最佳化的提示也帶入這些限制（`flightContext`）。
- 機場動線：Day 1 有去程航班時，第一張卡片的交通起點為抵達機場（`airportOut`，`Leg` 標示「✈️ 從 {機場 航廈} 出發」，不顯示「從住宿出發」），地圖路線也從機場開始；最後一天有回程航班時，時間軸底部的 `DepartureCard` 為「✈️ 出發前往 {機場}」，以最後一站到機場的 `estimateLeg` 估算車程，`departurePlan(flight, transfer)` 算出最晚出發時間，地圖路線終點為機場。機場以 `airportQuery`（去掉三碼代號與航廈）定位，只快取在這台裝置。AI 排程每天回傳 `travelToAirport`，`applySchedule` 把它存成回程航班的 `transit`（`from` 為最後一站），Day 1 第一站的 `transit.from` 為去程航班 id。
- 天數導覽列（`DayTabs`，`data-no-swipe`）由規劃器和微縮導覽一起以 `createPortal` 畫進 `guideSlot`，排在微縮導覽正下方（行程規劃器卡片外面、雙模式切換上方）；只用 `scrollTo` 捲動自己（不可用 `scrollIntoView`，會把外層卡片橫向捲走），規劃器外框為 `overflow-clip`；橫向捲動，顯示 Day N、當天城市與站數，可新增天；刪除某天時當天項目一起刪除、後面天數往前補。當天城市可在 Day 標題旁修改。
- 住宿卡片（`StayCard`）收在當日工具列的「🏨」按鈕裡，完整顯示含括號的名稱；「🧸 微縮模型」切換（`HotelStylePicker`）依住宿所在國家（`goal.countryCode`，沒有時用去程抵達機場的國家）只列出當地風格＋都市飯店兩款（`src/lib/hotelStyles.js`：中國含港澳台→中式旅館 `hotel_chinese`、日本→日式旅館 `hotel_japanese`、美國→美式旅館 `hotel_american`、`countries.js` 的「歐洲」→歐式旅館 `hotel_european`，其他國家只有都市飯店 `cat_hotel`），預設當地風格；選擇存在住宿項目的 `hotelStyle`（選回預設時移除，不在該國清單內時退回預設，`hotelStyleOf`），`stationsOf` 把住宿與在飯店寄放行李卡片的款式帶進微縮導覽（`resolveModel` 的 `styledHotel`）；可設定「連住 N 晚」（`nights`，後續天數自動顯示「續住」，需要時自動補天數）、標記「住宿待確認」（`pending`）。每天只有一筆住宿，新設定時取代原本的。「住宿待確認（預計機場旁邊）」這類描述（`isPendingStayName`）在「＋ 新增行程」與 `applySchedule` 一律轉成當天的待確認住宿、括號內容存進 `note`（`pendingStayOf`），不產生行程卡片；已存在的同名卡片顯示「改為今晚住宿」。
- 時間軸頭尾都是飯店（`HotelStop`，釘在虛線上，起點、行程卡片與終點包在同一個無間距容器裡）：開頭為早上出發的住宿（`startStayOf`，換飯店那天標示「退房出發 · 今晚換到新的飯店」；Day 1 有去程航班時改由 `ArrivalCard` 當起點），結尾為最後一站「🏨 回飯店」的交通段（計入交通合計、與地圖共用 OSRM 距離）＋今晚住宿（`endStay`；最後一天有回程航班時改由 `DepartureCard` 收尾）；沒有住宿時顯示「點此設定」打開 🏨 面板。中途飯店停靠（`HotelStopAdder`，「＋ 新增行程」下方的「🏨 中途去飯店（寄放行李／入住）」）：選今晚或昨晚的飯店與「寄放行李／辦理入住」，`withHotelStop` 新增 `kind: 'luggage'` 並以 `stayId` 綁定住宿（`cleanItem` 保留；`luggageHome` 優先用 `stayId`，不看名稱），換飯店那天插在當天最後一張交通卡片（如高鐵）之後、沒有就放最前面，其他天放在最後，之後可拖曳。跨城市移動（前一站的城市與這一站不同且超過 `CROSS_CITY_KM` 30 公里；兩端還沒都定位、算不出距離時只要城市不同就算，`needsDepartureStation` 的 `km` 為 `null`；前一站已是交通卡片或從機場出發時不算）時，交通段下方顯示「🚄 跨城移動：還沒有{城市}的出發車站，點此補上」（`StationPrompt`），可點 `CITY_STATIONS` 收錄的真實主要車站或自行輸入，`withStationBefore` 在該卡片前插入出發城市的交通卡片；不寫車次或時刻。AI 排程提示要求跨城時依序排出發站與抵達站兩張 transport。
- 時間軸：左側一條虛線（`RAIL`），行程卡片的編號圓點釘在線上，卡片內只放時間膠囊與名稱，拖曳把手淡化後與 `⋯` 並排在右上角。
- 行程卡片（`PlaceCard`）：編號、時間、名稱、分類（點一下循環切換景點／美食／交通）、停留時間、「⏰ 錯峰時段與避坑提示」膠囊、備註，以及拖曳；右上角一顆 `⋯` 操作選單（`CardMenu`：編輯、往前／往後移、移到其他天、刪除，刪除要在選單內再按一次確認；點外面或 Esc 關閉，開啟時卡片 `z-20` 蓋過下一張）。機場交通卡片（`isAirportStop`）不顯示停留時間，改提醒「建議提前 2.5～3 小時抵達辦理登機」。相鄰卡片（含從前一晚住宿出發的第一段，起點住宿改由時間軸開頭的 `HotelStop` 卡片表示）之間為交通連接條（`Leg`，`estimateLeg` 估算＋導航連結），只佔一行、沒有底框，貼在時間軸虛線上。兩端有還沒定位的住宿或卡片時（`legFix`；寄放行李卡片改指向它跟著的飯店，機場、待確認住宿與待選店家除外），交通條顯示「📍 {名稱} 還沒定位，點此填地址或座標」，展開 `LocateFixer` 直接填地址、經緯度或高德網址（與地圖未定位面板共用 `fixAddress`）；只差待選店家時顯示「選好店家後估算時間」。待選店家不列入地圖的未定位清單。
- 行李狀態（`src/lib/itinerary.js`）：行程卡片多一種 `kind: 'luggage'`（🧳 寄放行李，名稱含「領取／取回」時顯示領取行李，`isLuggagePickup`），`guessKind` 依「寄放、寄存、行李、置物櫃」辨識。`luggageRisks` 標出可能帶著大件行李的卡片：搭飛機抵達的 Day 1 與換住宿的那天（`stayChanges`）從一早到第一張寄放卡片前、回程日 `CHECKOUT_TIME`（11:00）退房後未寄放或領取行李之後；交通卡片不算。這些卡片顯示「🧳 行李隨身」徽章與 `LUGGAGE_WARNING` 柔和提醒。AI 排程提示含 `luggageRules`（落地先寄放、換飯店先移動寄放、回程日退房寄放＋領取行李前往機場或早班機直接前往機場，寄放建議依目的地 `luggageTip`），同一次請求完成；本日最佳化以 `pinLuggage` 把行李卡片固定在原位。私房推薦的類別限 `GEM_KINDS`。
- 「＋ 新增行程」（`AddPlace`，時間軸下方）：直接加到當天最後，可一次輸入多個；以 `parsePool` 拆分（換行或 `、` `,` `，` `/` `；` 分隔，括號內不拆；單獨一行的城市名稱或「蘇州：拙政園、平江路」套用到後面的地點；`(飯店)` 等標記決定分類，分店括號保留在名稱），`guessKind` 自動辨識住宿／美食／交通／景點；住宿在當天還沒有住宿時設為今晚住宿，否則當成一般行程。
- AI（`src/lib/aiPlanner.js`，Firebase AI Logic、`responseJsonSchema`；模型降級鏈 `MODELS`：預設 `gemini-3.5-flash-lite`，模型下架（404，之後整個工作階段沿用）或伺服器過載（5xx，只這一次）時改用 `gemini-3.6-flash`，429 不換模型）：`planSchedule` 把航班、目前行程、靈感池與口語需求排成分天行程（城市、住宿、時間、停留、`bestTimeTip`、交通、每天 2～3 個 `hiddenGems` 與 `entryGuide`；還沒有備忘錄時一併加入），預覽後「套用到行程」以 `applySchedule` 重建所有天數（沿用同名項目的 id 與經緯度、連續同一住宿合併成 `nights`、沒用到的舊靈感池項目保留在資料中）。單日「🪄 本日順路最佳化」用 `optimizeDay`。中國行程以高德、地鐵／滴滴／高鐵習慣提示。AI 無法使用時改用距離初稿（`localSchedule`：依城市分組，`routeOrder` 以最近鄰＋2-opt 串成順路路線後平均切天、每天再從住宿重排，未定位的站點跟在原本的前一站後面；多出的天數分給最滿的城市；第一天的機場交通排最前、其餘排在最後一天最後，寄放行李排當天開頭、領取行李排在機場之前；從住宿或落地可開始時間依路網估算補上時間與停留，保留錯峰提示與備註。本日最佳化的保底改用 `timeAwareOrder`，兼顧距離與網路評價時段並補上推算出的 `time`），並以 `FALLBACK_REASONS` 與錯誤代碼（`errorCodeOf`）提示。本日最佳化的提示帶入各站的 `timing` 與當天日期（`tripDateOf`）並要求依時段排序；`planSchedule` 的提示也帶入已有的 `timing`。
- 📸 行程截圖（`importTripImages`，`src/lib/aiPlanner.js`）：「✨ AI 智慧排程」輸入框下方的「📸 上傳 Trip.com 行程截圖」（最多 `MAX_TRIP_IMAGES` 6 張）以 `imagePartOf` 縮到長邊 1600px 轉 JPEG，與文字一起送出（`generate` 的 `images`，`inlineData`），以 `TRIP_IMAGE_SCHEMA` 回傳每天的城市、住宿與地點，提示詞嚴禁補充或編造、看不清楚的不寫；成功時以 `tripText` 接在輸入框後面並顯示「✅ 已從截圖帶入 N 天、M 個地點」，確認後再按「AI 一鍵排程」。沒有行程時原因為 `empty`（`TRIP_IMAGE_REASONS`）。不提供貼 Trip.com 連結讀取：分享頁需要執行網站程式才有內容、且會擋程式讀取（實測 432），AI 讀不到，不要再加回來。
- 口語需求對齊（`src/lib/requests.js`）：`normalizeRequest` 校正常見錯字（低／底／地／弟一天→第一天、晚紹→晚上、下午察→下午茶等），`parseRequests` 把「第幾天（含 Day N、最後一天、每天）＋用餐時段（`MEAL_SLOTS`：早餐、早午餐、午餐、下午茶 15:30、晚餐 19:00、宵夜）＋主題（特色美食、人氣…）」整理成需求清單；「晚上」「中午」要搭配吃的字眼才算。`schedulePrompt` 以【最高優先】要求逐條落實到 stops（kind 為 food、時間落在時段內），並附上已整理的需求清單，使用者訊息附上錯字校正後的版本。排程完成（AI 或距離初稿）後 `alignRequests` 逐條檢查，漏排時插入「{城市}{主題}{時段}（待選店家）」卡片（`isPlaceholderStop`，不拿去定位），`scheduleHighlights` 產生預覽中的「📌 本次排程重點」（✅ 已排、➕ 已補上、⚠️ 天數不足）。距離初稿時 `isRequestPhrase` 濾掉需求句、`stripIntent` 去掉「想去」等字頭，不會把整句變成景點。預覽顯示 AI 失敗的明確提示與「還沒有改動時間軸」說明；回傳格式無法解析時原因為 `parse`。
- 防 429（`src/lib/aiPlanner.js`）：所有 AI 請求經過 `askAi` → `exclusive`。同一時間只允許一個請求（進行中再呼叫直接拒絕為 `locked`，不排隊），各按鈕另以 `useRef` 同步鎖防連點；完成後冷卻 3 秒（`AI_COOLDOWN_MS`）。收到 429 不自動重試，改冷卻 60 秒（`RATE_LIMIT_MS`，原因 `busy`）；連續兩次 429 視為今日免費額度可能用完，冷卻 10 分鐘（`QUOTA_LIMIT_MS`，原因 `quota`），成功一次就歸零；冷卻記在 `localStorage` 的 `vj_ai_penalty`，期間不送出請求、直接退回距離初稿（錯誤代碼 `cooldown`）。成功結果依提示雜湊（目的地、天數、需求文字、景點清單都包含在提示中）快取在 `localStorage` 的 `vj_ai_cache`（最多 12 筆、7 天），命中時回傳 `cached: true` 並標示「♻️ 沿用」。`useAiStatus` 提供 `locked`（運算中或 3 秒冷卻，按鈕停用）與 `wait`／`quota`（429 冷卻倒數，按鈕不停用、按下即用本機做法），`aiWaitLabel(ai, 本機做法)` 顯示倒數，`ReasonBox` 顯示冷卻剩餘時間。送出前以 `compact` 去掉多餘空白；「✨ AI 一鍵排程」只送一次請求（航班、分天、錯峰、私房推薦與入境備忘錄同一個 schema）；貼航班後自動產生的入境備忘錄用內建範本（`defaultGuide`），不緊接著送第二個請求，按「✨ 重新產生」才問 AI。
- 一鍵找美食（`FoodExplorer`，在「＋ 新增行程」下方，依天數 `key` 重置）：分類快選 `FOOD_CATEGORIES`（`src/lib/food.js`：🍰 甜點・下午茶、🍜 在地正餐・小吃、🍽️ 特色餐廳、☕ 咖啡・宵夜）。點分類以 `exploreFood` 依當天城市與前 3 個景點（`anchorsOf`）請 AI 推薦 4～6 間店（`name`、`signature`、`area`、`near`、`address`），提示詞嚴格防幻覺：只推薦真實存在、可查證的店，不編造店名、分店、營業時間或價格，沒把握寧可少推薦。結果快取在 `localStorage` 的 `vj_food_cache`（提示雜湊＝城市＋分類＋當天主要景點，最多 40 筆、30 天），命中時不送請求並標示「♻️」；元件以 `useRef` 防連點，同樣經過 `askAi` 的請求鎖與 429 冷卻。AI 失敗時不自己湊店家，只顯示原因與「在{地圖}搜尋附近的…」連結。每張卡片的「建議時間」由 `suggestTime` 依分類偏好時段（午茶 15:30、正餐 12:30／18:30…）找當天沒被佔用的空檔，可用時間選擇器自由修改；與已排卡片重疊時只提示（`overlapOf`）、仍可加入。「＋ 加入行程」以 `insertByTime` 插在當天第一張時間比它晚的卡片前面，不改動其他卡片的順序與時間；寫入 `kind: 'food'`、`duration`、`note`（招牌與商圈）與 `address`，之後由定位流程自動定位。
- 🔎 網路評價時段（`analyzeTiming`，`src/lib/aiPlanner.js`）：當日控制台「🔎 查網路評價時段」（次要按鈕，在本日最佳化旁，運算中與冷卻沿用 `useAiStatus`／`aiWaitLabel`）只查當天還沒有 `timing` 或超過 30 天（`timingStale`）的景點與美食（`TIMING_KINDS`；交通、寄放行李、待選店家 `isPlaceholderStop` 不查），一天只送一個請求，經過 `guarded` → `exclusive` 的同一把請求鎖與 429 冷卻；結果另外快取在 `localStorage` 的 `vj_timing_cache`（鍵為「城市｜名稱」，最多 200 筆、30 天），用 `changeItems`＋`withTiming` 寫回、兩人共用（名稱被改掉的項目不寫入）。
  - 連網：Firebase AI Logic 的 Grounding with Google Search（`loadModel` 的連網模型帶 `tools: [{ googleSearch: {} }]`、不設 `responseJsonSchema`，模型沿用 `MODELS`）。**不可把 googleSearch 與 responseJsonSchema 放在同一個請求**（JSON 開頭會被截斷），改要求逐行格式 `#編號|best=HH:MM-HH:MM|quiet=HH:MM-HH:MM|avoid=HH:MM-HH:MM,HH:MM-HH:MM|closed=週一,週二|tip=30字內`，由 `parseTimingLines` 在本地解析，一行都解析不到時原因為 `parse`。提示詞防幻覺：只根據搜尋到的評價、官方或旅遊網站整理，沒有依據的欄位留空，不可編造營業時間、公休日或排隊時間，同名景點以城市區分。
  - 不支援連網（Gemini API 免費方案不能用 Google 搜尋，需要付費方案；400／403，App Check 與 API 未啟用除外，`isNoGrounding`）時，原因為 `nogrounding`（`FALLBACK_REASONS`／`TIMING_REASONS`），同一個請求鎖內改用不連網的 JSON 請求（`TIMING_SCHEMA`）產生同格式的 `timing`（`grounded: false`），這次開啟網頁期間不再嘗試連網（`groundingOff`）。查詢失敗的說明用 `TIMING_REASONS`（`ReasonBox` 的 `reasonText`），不用「距離初稿」的文字。
  - 資料格式（`src/lib/itinerary.js`）：`timing: { best?, quiet?, avoid?: string[], closed?: string[], tip?, sources?: [{ title, uri }], grounded, checkedAt: 'YYYY-MM-DD' }`；時間一律 `HH:MM-HH:MM`（結束早於開始為跨夜），`closed` 為「週一」～「週日」，`tip` 最多 30 字，來源最多 3 個、`title` 最多 60 字、只收 http(s) 連結。由 `cleanTiming` 清洗（`services/itinerary.js` 的 `cleanItem` 也會清洗），名稱或城市改了會清掉 `timing`（`applyChanges`，同清經緯度的做法）。`firestore.rules` 只檢查項目數量，不需要改規則。
  - 依據與顯示規定：回應有 `groundingMetadata.searchEntryPoint` 時，必須原樣顯示 `renderedContent`（Google 搜尋建議），以 `<iframe sandbox srcdoc>`（`SearchSuggestions`，只允許開新分頁，不執行腳本）隔離，不可直接 innerHTML 進頁面；`groundingChunks` 依 `groundingSupports` 的片段對應到各行（`sourcesByRow`），每個景點最多 3 個來源，連結一律 `target="_blank" rel="noreferrer"`。沒有 `groundingMetadata`（沒有實際搜尋）或該景點找不到來源時 `grounded: false`，標示「🤖 AI 推測，未找到網路依據」，不當作網路評價。搜尋建議、搜尋字詞與來源放在控制台下方可收合的「🔎 查詢依據」（`TimingEvidence`，新結果預設展開），只記在查詢的那台裝置（`localStorage` 的 `vj_timing_evidence`，依旅程與天數）。
  - 卡片（`TimingLine`）在 `bestTimeTip` 膠囊下方顯示「👍 最佳 9:00-10:30 · 🙂 人少 … · 公休 週一」，點開看人多時段、tip、來源與查詢日期。排定時間落在 `avoid` 時顯示「⚠️ 這個時段通常人多（網路評價／AI 推測）」，那天是公休日時顯示「🚫 這天公休」（`timingAlerts`）；當天日期為去程航班抵達日＋(Day−1)，沒有航班時用 `goal.departureDate`＋(Day−1)，兩者都沒有就不判斷公休（`tripDateOf`，`src/lib/flights.js`）。
  - 依時段排路線：`timeAwareOrder(start, places, { mode, roadKm, startTime, date })`（`src/lib/itinerary.js`）從 `routeOrder` 的結果開始，以 `scheduleTimes` 依序推算抵達時間（交通用 `estimateLeg`、未定位以 20 分鐘計，停留用 `duration` 或 `DEFAULT_DWELL`），成本＝總交通分鐘＋每站落在 `avoid` 60 分＋不在 `best` 20 分＋公休日 240 分，用相鄰交換與 2-opt 改善（最多 200 次迭代），寄放與領取行李以 `pinLuggage`（已移到 `itinerary.js`）固定在原位，回傳時補上推算出的 `time`（超過午夜不補）。
- 順路私房推薦（`Gems`）存在這台裝置的 `localStorage` `vj_itinerary_gems`（依旅程與天數），在當日時間軸下方以單排橫向小卡列呈現（`data-no-swipe`，只在這一列左右滑動），「＋ 加入」塞進當天時間軸。
- 此專案的 AI Logic 開啟 App Check 強制驗證：`src/firebase.js` 以 `ReCaptchaEnterpriseProvider`（Fraud Defense／reCAPTCHA Enterprise 網站金鑰，公開值）`initializeAppCheck`。App Check 失敗時 `diagnoseAppCheck` 把真正原因印在 console；SDK 第一次失敗後只回報 `appCheck/throttled`（重新整理頁面即解除），所以 `src/firebase.js` 以 `onTokenChanged` 記下第一次的錯誤（`appCheckFailure`）。不可在任何地方要求或寫入個人 Gemini API 金鑰。
- 當日路線地圖（`DayMap`，Leaflet，延遲載入，畫在旅程標題下方導覽框的「🗺️ 路線地圖」，與微縮導覽切換；沒有地點時顯示同高度的提示框）：底圖用 Esri 淺灰底圖＋地名（`World_Light_Gray_Base`／`_Reference`，免金鑰），以 `.vj-tiles` 濾鏡暖化成奶油粉色調（亮度約 0.88、對比約 1.3，避免泛白；CARTO 底圖已改為需要金鑰，不可使用）；地圖開啟 `scrollWheelZoom`、`touchZoom`、`dragging`、`doubleClickZoom`（游標在地圖上時滾輪縮放地圖、移出即恢復捲動頁面），容器加 `touch-none` 讓手指拖曳與雙指縮放全交給地圖；來源標示保留 Esri、OpenStreetMap 與 OSRM。路線依序為前一晚的住宿（Day 1 為當晚住宿）→ 各站 → 當晚住宿（`startStayOf`；換飯店那天起訖是兩家不同的飯店，標記的 `stay` 為 `start`／`end`／`both`）：道路折線來自 OSRM 公開服務（`src/lib/routes.js` 的 `routeLegs`，一天一次請求，快取在 `localStorage` 的 `vj_route_cache`；超過 50 公里或失敗時畫貝茲弧線），線條樣式只代表一種意思（`LINE_STYLES`／`legKind`）：景點之間的移動為玫瑰紅實線（沿真實道路）、往返住宿或機場為琥珀色虛線、跨城或查不到道路的弧線為玫瑰紅點線（約略示意），都有白色底線；景點之間、機場段與示意段的中點有方向箭頭與交通時間膠囊（`estimateLeg`），往返住宿不標時間。左下角縮放按鈕上方為圖例（`LegendControl`，只列出當天出現的線條，點一下收合成只剩線條樣本），全覽時下方多留空間給圖例。標記為帶脈衝光暈的編號圓章（住宿 🏨），點擊打開資訊氣泡（抵達時間、停留、「導航至此 ↗」`navigateUrl`，氣泡內容用 DOM 組成避免 HTML 注入）。右上角「🎯 全覽」（`fitBounds` 含路線）與「🗺️ 外部地圖」（`dayRouteUrl`：Google 依序經過每站，高德只支援起訖兩點），左上角「⚠️ N 個地點未定位（點此修正）」可重新搜尋或修改名稱。地圖下方為已定位站點的橫向小卡列（`data-no-swipe`，只用 `scrollTo` 捲動自己），點擊 `flyTo` 並打開氣泡；滑鼠可按住左右拖曳（只處理 `pointerType === 'mouse'`，移動超過 5px 才算拖曳並擋掉放開時的點擊，`cursor-grab`／`cursor-grabbing`），游標在列上時滾輪轉成左右捲動、捲到盡頭就還給頁面；手指維持原生滑動。列尾有 `shrink-0` 留白，最後一張卡片能完整滑進畫面。容器加 `isolate` 避免圖層蓋過導覽列；樣式在 `src/components/dayMap.css`。
- 定位用 OpenStreetMap Nominatim（`src/lib/geocode.js`，排隊每 1.1 秒一次，快取在 `localStorage` 的 `vj_geocode_cache_v3`），成功後把 `lat`／`lng` 寫回項目；名稱帶航廈（T1／T2／航站樓）查不到時以 `stripTerminal` 去掉後綴再查；名稱或城市改了會清掉經緯度重新定位（`updateItem`）。需保留 OpenStreetMap 來源標示。
- 地址查詢管線（`src/lib/address.js` 與 `geocode.js` 的 `queriesOf`）：中國大陸（`CN`）以內建對照表 `toSimplified` 繁轉簡（不可只送繁體）；`cleanAddress` 逗號轉空格並剝掉樓層、C 區、B1、室、棟座等；依序查「完整清洗 → 城市＋路名＋門牌 → 名稱（帶城市、去航廈）→ 名稱括號內的地標（`landmarkOf`）→ 城市＋路名」。每個字串先問 Nominatim，中文再以 Photon（`photon.komoot.io`）備援；Photon 是模糊比對，結果的名稱或街道必須含有路名或地名核心字（`expect`）才採用。沒有路名的鄉下地址（「上海浦东新区六灶镇七星村157号」）由 `villageOf` 拆出區＋鎮＋村，依序查「市區鎮村 → 區鎮村 → 鎮村」，最後才退到鄉鎮中心（`towns`，結果帶 `approx: true`，卡片與住宿顯示「約略位置」，手動貼座標或改名稱、城市、地址時移除；`cleanItem` 只在有經緯度時保留）。名稱開頭是城市時另查去掉城市的名稱。Google／高德短網址（`isShortMapLink`）沒有座標，貼上時提示改貼長按複製的座標，不當成地址。快取鍵為 `vj_geocode_cache_v3`。
- 貼上座標：`parseCoords` 解析「31.2365, 121.4128」、度分 N/E 寫法、Google 網址（`@lat,lng`、`!3d…!4d…`、`q=`）與高德網址（`position=lng,lat`，GCJ-02 轉回 WGS84）。未定位面板、行程卡片地址欄與飯店地址欄貼上座標時直接寫入 `lat`／`lng`（不存成地址），`locateItems` 同步給同名、還沒定位的住宿與卡片；寄放行李／辦理入住卡片透過 `resolvePlace` 自動沿用。
- 詳細地址 `address`（選填，最多 100 字，`MAX_ADDRESS`）：行程卡片編輯表單、住宿卡片（可展開「飯店詳細地址」）與地圖「未定位」面板的「📮 輸入詳細地址定位」都能填。定位先查地址、查不到再查名稱；`placeUrl`／`navigateUrl`／`routeUrl` 有地址時以地址搜尋或導航。改地址會清掉經緯度重新定位。
- 在飯店寄放行李／辦理入住的卡片（`kind: 'luggage'` 或名稱符合 `LUGGAGE_AT_HOTEL`，名稱寫明車站、機場或置物櫃的除外）由 `luggageHome` 找到當晚（沒有時為前一晚）住宿，`resolvePlace` 帶入飯店的經緯度、地址與名稱（`at`），不拿動詞片語去定位；卡片顯示「🏨 位置同 {飯店}」。
- 大眾運輸資訊：AI 排程每站回傳 `travelHere`（從前一站到這一站，第一站從住宿出發）的 `mode`、`minutes` 與 `transitDetail`（`routeSummary`、`scheduleHint`、`paymentGuide`、`fareEstimate`，支付規則依目的地寫在 `transitRules`），同一次請求完成。`applySchedule` 存成卡片的 `transit: { from, route, schedule?, payment?, fare? }`（`from` 為前一站或當晚住宿的 id），交通方式為大眾運輸且 `from` 與目前的前一站相符時，`Leg` 以 `TransitDetail` 顯示路線、班距／時刻、支付方式與車資；連結文字見下方 `routeLinkText`。
- 交通方式 `mode`（transit／driving／walking，兩人共用）以 `estimateLeg(from, to, mode, roadKm)` 估算：有真實道路距離（`roadDistances`／`pathKm`，與地圖共用 OSRM 請求與快取，同一組點正在查詢時共用請求）時用道路距離，否則用直線距離 × 繞路倍率；大眾運輸以市區 27 km/h、15 公里後 60 km/h 加上進站等車緩衝 11 分鐘，1.2 公里內改建議步行。兩站在 100 公尺內（`isSamePlace`，例如住宿與「飯店寄放行李」）視為同一地點：時間軸顯示「與上一站同一地點，不需移動」、不計入交通合計，地圖也不畫線。
- 大眾運輸資訊嚴格不編造：純前端沒有即時大眾運輸 API，本地不產生任何路線、線號、班距、時刻或車資。交通連接條顯示 OSRM 路網距離（`formatKm`，如「約 38.5 km」）與估算時間；估算依據（「🛣️ 交通時間依路網距離估算」，有路段沒有道路距離時為「📏 部分路段依直線距離估算」）與 `transitPayment` 的當地實際通用支付方式每天只在當日控制台顯示一次（`TransitNote`），不在每一段重複；支付方式（中國：高鐵於 Trip.com／12306 實名購票・刷台胞證進站；地鐵與公車用支付寶／微信「出行乘車碼」或感應海外信用卡）；交通段只在有 AI 的 `transit` 時多一行參考路線（標示「AI 參考」），班距、支付與車資收在「班距、支付與車資」展開裡並附「AI 參考資訊，請以即時查詢為準」。外部連結文字由 `routeLinkText` 產生（大眾運輸＋高德為「高德查看真實班次 ↗」，Google 為「Google 路線 ↗」），兩站已定位時 `routeUrl` 一律帶精準經緯度（高德 `from=lng,lat,名稱&to=…&mode=bus&coordinate=wgs84`，Google `origin=lat,lng`）。AI 提示的 `transitRules` 含防幻覺禁令：禁止編造公車路號、地鐵線號與出口、車次或發車時刻，不確定時 `routeSummary` 填 `UNSURE_ROUTE`（「建議點擊右側{高德地圖／Google 地圖}查看即時地鐵／公車轉乘方案」），班距與車資不確定時留空。地圖引擎一律依地區自動：中國（`CN`）用高德，其他用 Google（`autoEngine`），不提供切換按鍵（舊資料的 `engine` 欄位忽略），只在行程規劃卡片右上角半透明標示「🗺️ {地圖名稱}」。
- 🧸 微縮導覽（`MiniatureGuide`，Three.js，延遲載入）：常駐在旅行頁的旅程標題正下方、行程規劃／行前任務切換的正上方（行程規劃器卡片外面），不需按鈕展開。`TripTasks` 在該處放一個空的位置（`guideSlot`，callback ref 存成 state）傳給 `ItineraryPlanner`，由規劃器以 `createPortal` 畫進去（站點、天數與 `activeId` 仍由規劃器管理）；讀取中顯示同高度的粉色骨架、讀取失敗顯示 `MiniatureEmpty`，三種畫面高度一致，下方頁籤不跳動。選定的這天沒有行程卡片（含只有住宿、或還沒有天數）時改顯示 `MiniatureEmpty`：同款粉白框與相同高度（含邊框，換天數時天數列不位移）、大圓形國旗（`CountryFlagBadge` 的 `hero`，國家依序取 `goal.countryCode`、去程抵達機場的 `countryOfAirport`；都沒有或沒有內建國旗（`hasFlag`）時顯示粉色地球徽章，不猜國家）、「尚未規劃」與「Day N · 國家 城市」，不載入 3D、不建立 WebGL。renderer、畫布、環境貼圖與共用的 `kit`（材質與烘焙好的模型）由 `createStage` 每次掛載只建立一次，並在閒置時（`requestIdleCallback`）逐一先烘焙 `PLACEHOLDERS` 的所有模型；換天數時只重建場景（`createMiniature`，延後一幀讓天數按鈕先畫上選中狀態），模型直接沿用共用 kit，只有底板、小路等當天的幾何由場景自己的 `own` 收集並在換天時釋放，`resetKey`（旅程＋天數）改變時直接對齊該天的第 0 站。粉白漸層（#FFF5F7 → #FCE4EC）圓角框內，當天站點排在奶油色圓角底板的 S 形小路上（`layoutStations`，站距依底座大小），模型為啞光粉＋暖奶油的低多邊形。第 0 站為起點（Day 1 有去程航班時是抵達機場；其他天是前一晚的住宿，Day 2 從 Day 1 的住宿出發，以此類推；Day 1 沒有航班時為當晚住宿），行程卡片依序為第 1…N 站（`stationsOf`，`src/lib/miniature.js`）。與地圖共用 `activeId`：點行程卡片、地圖標記、框內底部站點膠囊或輕點模型，鏡頭直接以目標站為終點做單段平滑轉場（不經過、不停留中間站；`transitionMs` 依距離 450～700ms、`cubic-bezier(0.22, 1, 0.36, 1)`，焦點與鏡頭位置綁在一起同步插值，遠距離時途中微微拉遠），點下去的當下選中狀態與「第 N 站」站名膠囊就對應目標站；轉場中再點會取消舊轉場、從畫面上目前的位置接著走（不卡住、不倒退）；`prefers-reduced-motion` 時直接切換。停下後左右拖曳繞著該站旋轉（超過 5px 才算），上下拖曳調整俯角（0.25～1.05，滑鼠與手指都可以），放開有慣性，停約 2 秒後轉回正面。縮放與圖鑑世界地圖同手感：右下角（站點膠囊列上方）`ZoomControls` 的＋／－（每次 1.8 倍、400ms）／⟲（縮放、角度、俯角一起重設），游標在框內滾輪縮放（非被動監聽，阻止頁面捲動，觸控板捏合提高靈敏度），雙指捏合縮放（兩指一起移動不旋轉）；鏡頭距離為預設的 0.55～1.6 倍、以目前站點為中心，換站時保留縮放。畫布與外框一律 `touch-none`，另以非被動 `touchmove` 監聽 `preventDefault`（iPhone 保險），手指在框內旋轉、調俯角或縮放時整頁不會被拉動（要捲動頁面請在框外滑）；pointerdown 不往外傳。站名徽章的編號與行程卡片一致（起點、第 1…N 站）。只在動畫、拖曳、慣性時繪製，捲出畫面暫停，像素比上限 1.5。打光：`RoomEnvironment` 環境貼圖（`PMREMGenerator`，強度 0.45）＋半球光＋暖白主光（`PCFShadowMap` 1024、`radius` 柔化，陰影範圍跟著目前站點）＋粉紫邊緣光（永遠從鏡頭對面打亮輪廓），`NeutralToneMapping`（不把粉色洗灰）；底座為微圓角 `puck`＋粉色內圈，另有柔邊接觸陰影。總底板上有風景裝飾（`src/lib/scenery.js`，參考使用者提供的粉色黏土地景插畫）：柔和小丘（餘弦曲線旋轉體，邊緣與底板無縫接起來，底部有同色系柔邊陰影，光從鏡頭這側打來時也看得出輪廓）、玫瑰色虛線小徑（沿站點前後的空地蜿蜒，太窄就斷開）、棒棒糖小樹（粉色與鼠尾草綠，圓形、上下兩顆與水滴形，小丘頂上多半是一小片樹林）、鼠尾草灰小石、路燈與浮雲。位置由 `sceneryLayout`（純計算）算出：避開每站中心 `STATION_CLEAR`（1.9，含微縮場景底座四角與放大後的光圈）與底板邊緣，樹、石頭與路燈也避開小徑、彼此保持距離（成組、留白，不要回到零散的小圓球樹叢）；以站點 id 當亂數種子，同一天每次打開都一樣。浮雲在每一站後方左右交錯各一朵（預設視角落在畫面上方兩側），前方與兩端另有幾朵；雲的中心離每站至少 `CLOUD_CLEAR`，不碰到高樓與寶塔；只顯示在焦點後方，轉到靠鏡頭那一側時淡出（`update` 每幀依鏡頭方向計算），不會擋住站點。重複的小物件用 InstancedMesh（樹冠與小石用白色的 `tint` 材質＋instanceColor 上色，整片風景約十幾次繪製），零件幾何以 `kit.keep` 在共用 kit 只建立一次，換天時只重算擺放矩陣（約 5ms）。卸載時釋放所有資源並 `forceContextLoss`；無法使用 WebGL 時退回站點列表。
  - 跟隨現在時間（`ItineraryPlanner` 的 `follow`，預設開啟；使用者指定只在旅程日期內，今天不是旅程中的某一天、或看的是其他天時維持原本的預設：從起點開始、不顯示時間膠囊）：依這台裝置的真實時間（`nowClock`，每 30 秒與切回分頁、`focus` 時更新）自動選站，選的是時鐘（`stationClocks`）不晚於現在的最後一站（`stationAtClock`，還沒到第一站的時間時為起點），天色也跟著那一站；旅程中的今天（`tripDateOf` 等於今天）在剛讀到行程或日期改變時自動切到那一天，之後手動換天數不會被拉回來。手動點站點膠囊、模型、地圖標記或行程卡片（`pickStation`）會暫停跟隨，框內左上角的「🕒 跟隨現在 HH:MM」變成「🕒 回到現在」按鈕，按下恢復。
  - 日夜天色（`src/lib/daylight.js`）：每站依抵達時間（`stationsOf` 帶入的 `time`；起點機場為落地時間）決定天色，`stationClocks` 補齊沒有時間的站（起點比第一個有時間的站早 45 分鐘、中間平均分配、後面每站 +1.5 小時，完全沒有時間時從 8:30 開始）。`daylightAt(分鐘)` 依關鍵時刻內插：清晨（約 5:30～6:30）與傍晚（約 16:40～17:30）為低角度暖橘夕陽，中午太陽在正上方，18:30 後轉暮紫、20:00 後為夜晚月光；太陽由畫面左邊升起、經過頭頂、落到右邊（`sunAcross`），並稍微偏向鏡頭這側。同時改半球光、主光、邊緣光、環境貼圖強度與導覽框背景漸層，入夜後共用材質 `window`、`glass`、`glassPink`、`skyGlass` 加暖黃自發光、`lamp`（路燈燈罩，含微縮場景的路燈）變亮。轉場時天色跟著鏡頭過渡到下一站的時間。站名膠囊顯示 ☀️／🌇／🌙 與時間（推算的時間前面加「約」）。
  - 相連車站的造型（使用者指定，所有旅程一律如此，除非使用者另外要求）：相鄰的車站微縮場景中，出發站固定為古典款 `cat_transit`（拱形玻璃大廳＋兩翼＋方形鐘樓，`classicHouse`），抵達站（連續車站的最後一站）固定為現代款 `cat_transit_modern`（弧形長屋頂玻璃大廳＋左側圓形鐘塔，`modernHouse`），中間的車站兩款輪流（`MiniatureGuide` 的 `placeholderOf`）。例外（使用者指定）：同兩站來回（例如 Day 2 上海站→蘇州站、Day 3 蘇州站→上海站）時，鐵路依兩站站名產生（`railRoute`：站名排序後當種子，順序相反的那段為回程 `flip`），回程整段鐵路以兩站中線左右鏡像、往後挪的也是同一座車站，只有兩座車站相連的回程改為出發站現代款、抵達站古典款，讓同一座車站來回都是同一款造型、鐵軌位置左右相反；列車照樣從出發站開往抵達站。兩款共用 `trainStation` 的月台、股道與列車位置，鐵軌才接得起來；單獨一座車站用古典款。
  - 車站之間的鐵軌與小火車（`src/lib/railway.js`）：相鄰兩站都是車站微縮場景（`cat_transit`，`railPairs`）時，兩站比一般站距多拉開 `RAIL_GAP`（4.0，兩座底座之間約兩個微縮場景寬；`layoutStations` 的 `gaps`），抵達站另往後方（離鏡頭遠的一側）挪 `RAIL_SHIFT`（−2.2，`layoutStations` 的 `shifts`），不和出發站排成一直線，鐵路斜斜彎進站，中間的粉色小路斷開、由鐵路代替；路線配置固定（使用者指定）：主線（第一股道）全程高架、沒有坡道，從出發站第一股道彎彎地接進抵達站第一股道，靠近抵達站時（`fork`）分出一條高架支線慢慢偏向前方、平行接進抵達站的第二股道；出發站的第二股道是另一條支線，路線照使用者畫的平面路線：出站高架後以一道從出站就慢慢轉的弧線（不先往前凸、不急轉）在主線前方（靠鏡頭）緩坡下到地面，在主線中段（`cross`）從高架底下穿過；穿過後順著原本的彎度往後方開一小段，再平順地反彎向右邊、以固定彎度一路彎到底板後緣為止，全程是完美曲線、不可有直線段（曲率連續變化；`FREIGHT_BEND` 範圍內挑最彎、盡頭又在抵達站左側不碰到的）（方向角平滑變化，`freightTrack` 的 `FREIGHT_AFTER`；穿過後不可再碰到主線），沒有車擋或其他障礙（`freightOf`）；不要有山洞。`railPlans`（純計算）以兩站站名當種子（`railRoute`→`railProfile`）決定彎道（`sway`：大弧線＋一點 S 形）、分岔與穿越位置，主線水平走向（`mainOf`）x 等速、z 為兩端斜率為 0 的平滑函數相加，直直出站、直直進站，不可有折角；同兩站每次都一樣；`buildRailway` 以道床、枕木、兩條鋼軌畫出三條線，橋墩只放在高架處、地面支線穿過的地方讓開，地面支線底下鋪一片草原（`buildMeadow`：扁圓草地、小草叢與小花）。風景（`sceneryLayout` 的 `keep`）避開三條線的取樣點，虛線小徑不畫在鐵軌上。列車走第一股道。鏡頭移到相鄰的車站時改走 `ride`：`buildRideTrain` 的三節列車從出發站月台中間開出、沿整條路線（每節車廂依弧長各自轉向，上下坡時跟著抬頭低頭）開到抵達站月台中間停好，約 `RIDE_MS` 4.2 秒、起步與進站減速（餘弦緩動），鏡頭、光圈與天色跟著列車走；一段相連的鐵路（連續相連的車站，`lineOf`）每條股道最多只有一列火車：第一股道的列車一開始停在這段的第一站，行駛時收起、到站或被下一次點擊打斷時（`endRide`）停到抵達站（`line.at`），第二股道的列車只留在這段的最後一站，其他車站的同股道列車一律藏起來；有鐵軌相連的車站（`linked`）一律不播車站自己的列車進出站動畫（點起始站或輕點模型都不播，避免列車開出底座像出軌），只在切到相鄰車站時由小火車開過去，到站只 `bounce`。不相鄰或 `prefers-reduced-motion` 時照一般轉場。
  - 生動小動畫（`src/lib/motions.js`）：輕點目前這一站的模型，或轉場到某一站停好時，播放約 6 秒（`PLAY_MS`）的小動畫，播完回到原本姿勢（起飛的飛機除外）、之後停止繪製；`prefers-reduced-motion` 時不播，播放中再點不會重來。零件用 `builder` 的 `rig(支點, 動作)`（`dioramas.js` 的 `L.rig`）另外烘焙成小群組，`buildPlaceholder` 放進 `userData.motions`，`applyMotion(node, motion, p)` 依進度移動：`spin`（摩天輪轉一圈、旋轉木馬轉兩圈）、`orbit`（摩天輪座艙公轉保持直立）、`track`（雲霄飛車沿軌道跑兩圈）、`train`（交通站列車開出月台再進站）、`plane`（機場前方有跑道（`RUNWAY_Z`），停機位那架飛機依 `PLANE_TRIP` 移動：停機時三架飛機都機頭朝航廈（和真實機場一樣）。使用者指定要一氣呵成、中途不可急停或瞬移：滑行與起降一律走平滑航線（`motions.js` 的 `flight`：轉角以圓弧修圓的路線 `corners`／`radius`，機頭跟著切線，速度依 `speed` 分段線性連續變化，高度、俯仰與透明度依走過的距離 `lift` 內插，落地用 `flare` 拉平），不可再用每格都停一下的 `inout` 關鍵影格串路線。入境的起點機場站（`kind: 'airport'`）播降落＝停機位一開始是空的（建立模型時先套用進度 0），從左上方等速進場、拉平著陸、邊減速邊從中間的斜向快速出口離開跑道、沿平行滑行道、轉向航廈滑進停機位慢慢停好；其他機場站（回程）播起飛＝推出停機位並轉向後，沿平行滑行道一路滑到左端、順著大弧度彎道與連絡道轉上跑道，不停車直接加速滑跑、拉起離開（使用者指定起飛要走滑行道再進跑道）。重播時先接住上一次播完的樣子（降落過的先在停機位淡出、起飛走了的先在停機位淡入，`preroll`），不會憑空瞬移；機頭朝 −z 以 `nose: -1` 標示，播完不回來；`createMiniature` 依站點設定 `node.userData.leg`；動作可用 `ms` 指定自己的長度，`motionMs`）、`drive`（`car`／`bus` 的 `drive` 範圍內沿道路開一圈，水鄉的 `boat` 同樣沿河道往船頭方向划過去、不左右搖擺，到盡頭淡出再從另一頭淡入）、`walk`（`people` 的小人來回散步）、`bob`（飯店噴水池水花）。列車、車、船、飛機離開或進入畫面時一律以透明度淡出淡入（`fade`，不縮小）：第一次變透明時才替該 rig 複製材質（存在 `userData.owned`，換天時釋放），半透明時隱藏描邊、太淡時不投影，回到不透明就換回共用材質；飛機關鍵影格用 `alpha`。轉的圈數要符合模型的對稱。.glb 模型沒有這些動畫。
  - 不可穿模（使用者指定，所有現有與之後新增的模型都適用）：小人與車船（含 `walk`／`drive` 的整段移動路徑）不可碰到建築、抬高的地面（廣場、月台、草地、水池）、固定小物件或彼此的停放位置；路燈、樹、盆栽、獨立的大樓與天橋／高架不可插進建築或彼此；建築與噴水池等障礙物不可放在車道上。站在抬高地面上的小人要用 `people` 的第三個值給站立高度。小物件一律用 `dioramas.js` 的 `tagged()` 標記（`prop`／`building`／`vehicle`／`person`），天橋與高架用 `withTag({ kind: 'bridge' })`，新增小物件、獨立建築或橋時要一併標記。`scripts/check-clipping.mjs`（`npm run check:models`，`npm run build` 會先執行，有問題就中止建置）組裝每個模型，以零件包圍盒粗篩、`three-mesh-bvh` 三角面相交細篩，列出穿模的位置；修正位置或路徑，不可為了通過而放寬檢查。
  - 斑馬線（使用者指定）：一律用 `zebra(L, [x, z], 馬路是否沿 x, 路寬)` 畫，白色條紋與車流方向平行（沿著馬路較長）、一條條排過整個路面寬度，車道虛線在斑馬線處斷開；車輛不停在斑馬線上。檢查程式會擋下沒用 `zebra()` 的條紋組、方向和車道線（`dashes`）不一致或虛線穿過的斑馬線。機場的跑道與滑行道標線（跑道中心線、兩端跑道頭橫線、七段式跑道編號 09／27（`runwayNumber`）、黃色滑行中線與等待線）另以 `runway` 標記；跑道兩端用編號，不可再畫成像斑馬線的條紋（使用者指定）。
  - 模型對應（`src/lib/modelRegistry.js` 的 `modelRegistry`，`resolveModel`）：0. `byId`（項目 id → 地標或類別 key）→ 1. 客製地標 `landmarks`（名稱關鍵字、繁簡皆可，取最長命中；`kinds` 省略時只比對景點，機場限起點與交通卡片，只比對名稱不比對地址）→ 2. 類別通用 `categoryOf`：住宿 `cat_hotel`（在飯店寄放行李／辦理入住的卡片也用飯店模型，判斷同 `luggageHome`；名稱本身是飯店（`HOTEL_NAME`：飯店、酒店、旅館、民宿、賓館、Hotel…，置物櫃與美食卡片除外）時不論分類一律用飯店模型、也不比對地標，名稱裡的「機場」「站」只是位置，例如「浦東機場飯店」不畫成機場或車站）、餐廳 `cat_food`、交通站 `cat_transit`（起點機場亦同）、在車站或機場寄放行李用 `cat_transit`、地點不明的置物櫃才用寄放行李 `cat_luggage`（模型依地點而不是動作），景點依 `spotRules` 關鍵字細分為 `cat_food`（夜市、美食街）、`cat_park`（樂園、動物園、水族館…，一般公園不算）、`cat_shop`（商圈、步行街、百貨…），其餘 `cat_default`。站名膠囊圖示依類別。不新增 Firestore 欄位。占位模型在 `src/lib/placeholders.js`，共用零件（色票 `SWATCHES`、幾何零件、`builder`、`bake`）在 `src/lib/modelParts.js`（圓角方塊 `RoundedBoxGeometry` 等內建幾何；釉面／軟膠／玫瑰金屬／薄紫玻璃質感的 `MeshPhysicalMaterial`；每個模型依材質合併成少數網格（`mergeGeometries`，同種只烘焙一次）並加反面外擴細描邊）。機場（`airport`、浦東機場 `airport_pvg`，地標比對比 `airport` 優先）、豫園 `garden`、東方明珠 `tower`、陸家嘴 `skyline`、武康大樓 `wukang`（楔形平面＋圓弧船頭、騎樓、磚牆窗戶、斜屋頂老虎窗，整棟轉 `WUKANG_TURN` 讓船頭朝鏡頭左前方）、住宿 `cat_hotel`、遊樂園 `cat_park`、交通站 `cat_transit`（古典站房＋拱形玻璃大廳與鐘樓、兩座有雨棚的月台、兩條鐵軌與會進出站的列車，兩列列車都停在對應月台的正中間）、餐廳 `cat_food`（與其他場景同一套霧玫瑰＋奶油色票的兩層樓轉角餐館：拱窗店面、招牌橫楣、霧玫瑰條紋遮陽棚、二樓百葉窗與花台、雙坡屋頂＋老虎窗與煙囪、山牆圓窗與轉角吊牌，右側拱形玻璃溫室，木平台露台有盆栽圍邊、陽傘與串燈，抬高的人行道、L 形道路與兩處斑馬線、街燈、開花小樹、腳踏車、會開的小車與散步的客人；陽傘、遮陽棚、串燈、桌椅與盆栽彼此留空隙，不可穿模），四款地區旅館（造型參考使用者提供的四張插畫，細節要對得上；使用者指定：橋一律跨在水面上、橋身與水流垂直、兩端落在岸上，橋不可把河切斷：石拱橋（`archBridge`）的橋洞從水面底下起拱、半寬 `clear` 等於河面（水池）的一半寬，河水從整個橋洞底下穿過去，橋台只落在岸上，日式的木橋角度由溪流曲線的切線算出：中式＝（底座 3.0）三層白石台基與御路大台階上的重簷樓閣、兩側樓閣、圍住整個場景四邊的粉牆（使用者指定）與月洞門、牌樓大門與石獅、從大門以 S 形曲線彎到大台階的連續石磚步道，往石拱橋與六角亭的岔路順勢分出、接口像喇叭口慢慢張開（`curvedPath`：底板為一整片平滑路面、磚沿弧長錯縫排列，使用者指定要有曲線與連貫性、不可像一段段貼上去）、六角亭、錦鯉池與石拱橋；歐式＝（使用者指定：城堡、幾何花壇、噴水池與石橋一律以主建築中軸左右對稱，運河只在正前方橫過、兩側不繞）中央鐘樓尖塔、復折式屋頂老虎窗、四座圓錐尖塔、拱門門廊、三層噴水池、幾何花壇、圓錐樹籬、運河石橋與天鵝；美式＝（底座 3.0，使用者指定空間不夠就自己擴大、補足所有細節）最前方橫過整個底座的公路（路肩線、中央虛線、兩個方向各一台會開的車）與從公路往後以 S 形曲線彎、再從雨棚左側轉進去接到雨棚下老爺車的柏油小路（`curvedPath` 的 `bricks: false`，使用者指定）、平頂層狀紅岩台地（`butte`：不規則輪廓一層層內縮、垂直岩壁與深淺岩層帶、平坦頂面與山腳碎石）、土坯牆汽車旅館（整棟一體成型、各區塊接在一起不分開（使用者指定）；各區塊牆面彼此貼齊、不可重疊，外側牆面（左側、背面、右側）要對齊，陽台、雨棚與招牌也要貼齊所接的牆面或屋頂（使用者指定）：後排兩層＋二樓木陽台與棚架、中間三樓塔樓與靠在側面的木梯、右翼兩層、右前方一層屋頂露台有火盆與陽傘、一樓木棚架門廊、接待處側窗條紋遮陽棚）、平滑曲線的腰果形泳池（`blobShape`，奶油色池緣與池畔石板）與躺椅陽傘、沿泳池前方彎曲的兩層碎石矮牆與踏石、前端圓弧的加油站造型長雨棚＋屋頂圓角招牌（雨棚下加油機、旅行車與皮卡）、微傾的 MOTEL 招牌（字母以細條拼出）與箭頭看板、陽台椅子、門邊盆栽、牆上冷氣、庭院小圓桌、游泳圈與戲水的人、公路旁的車輪印、巨柱仙人掌、團扇仙人掌、桶狀仙人掌、龍舌蘭與沙漠草叢；日式＝（使用者指定：主屋置中，石階、木橋與踏石對齊主屋中軸，溪流在主屋正前方橫過）雪地、覆雪的合掌造茅草屋頂與屋脊交叉木、土藏、溪流與朱紅木拱橋、會轉的水車（`spin`）、冒蒸氣的溫泉（`drift` 往上飄，`steam` 為半透明 `mist` 質感）、天空飄雪（`drift` 往下飄）、雪松、石燈籠與竹籬），以及蘇州地標七里山塘 `shantang`（白牆黛瓦水鄉、河道上的實心石拱橋（`archBridge`：側面輪廓含半圓橋洞擠出、兩側欄板、橋面階梯線，船從橋洞下穿過）、會划動的小船，景點與美食卡片都比對）、西園寺 `xiyuan`（黃牆重簷大殿、放生池湖心亭）、寒山寺 `hanshan`（照使用者提供的前、後、左、右、俯視五張插畫，使用者指定嚴格左右對稱、整齊對齊；底座 2.6、比例 1.4：四面圍牆圍成方形院落；山門為三開間開放式門樓（`templeGate`：4 根粗圓柱 `pillar` #C97B84、中間門洞最寬並有往院內半開的雙扇木門、橫樑、雀替、斗拱、格柵欄楣與匾額、兩側山牆、門前寬闊淺色石階），屋頂為坐在橫樑上的對稱雙坡屋頂（`gateRoof`：霧面粉彩 `templeRoof` #E8B4B8、直向瓦楞、椽子、山花與圓潤屋脊）；山門兩側的奶油白（`templeWall` #F5EFEA）前牆為水平直牆、牆頂粉紅小瓦片平貼（`tiledFrontWall`／`wallCap`），左右各一座置中對稱的內凹圓形月洞門（`recessedMoonGate`：加厚牆身、洞壁內襯、門前 3 階小台階）；兩側與後牆同為奶油白牆身＋粉瓦牆頂（`creamWall`），後牆有圓窗與小門洞，牆內為後迴廊（`backCorridor`）；牆外圓潤小石燈籠 `roundLantern`、低矮圓灌木叢 `roundBush` 與小花圃，後方牆角與兩側分散雲片松與櫻花、不擋後方門廊，「寒山寺」字牌置中嵌在底座正面（`plinth` 的 `inset`）；中軸石板步道與白石台基上的五層普明寶塔，塔前左右對稱的 L 形水池為一體成形（`shapedPond`：`Shape`＋`ExtrudeGeometry`，連續白色池緣、水色 `pond` #B8C7C4、荷葉與小石）；香爐移到左側迴廊旁的空地，不擋中軸；後方左右重簷大殿往外退、露出寶塔台基與後迴廊，兩側重簷配殿與靠牆迴廊；右後方小水池由白石拱橋垂直跨過（`archBridge` 的 `posts`：左右對稱的細欄杆柱）、左後方宮燈與假山；雲片松 `cloudPine`、寺院石燈籠 `templeLantern`。寒山寺的屋簷一律不做尖刺，簷角改為圓潤小球（`ROUND_EAVES`，屋頂用霧面 `roofMatte`／`roofDeepMatte` 減少反光），描邊改為淡色細線（`b.outline = 'soft'`，`kit.softOutline()`），只影響寒山寺）為粉色等角微縮場景（`src/lib/dioramas.js` 的 `DIORAMAS`，造型參考使用者提供的微縮插畫）：每個場景自帶正方形圓角厚底座（奶油頂面＋霧玫瑰色帶，`plinth(b, 名稱, 尺寸, 比例)`；使用者指定：底座一律是正方形，所有場景以武康大樓（比例 1、底座 2.3）的建物大小為一比一，建築太小的場景以「比例」等比放大整個場景（`b.fit`，含會動的零件），放大後需要的空間直接拓寬底座，畫面上的底座邊長為 尺寸 × 比例（`b.size`，`footprintOf`）；底座厚度、名牌與頂面高度除以比例，畫面上一樣厚。目前比例：豫園 1.25、遊樂園 1.1、七里山塘 1.4、西園寺 1.7、寒山寺 1.4（底座 2.6）、都市飯店 1（底座 3.0）、日式 1.4、中式 1.5、歐式 1.25、美式 1.4（底座都是 3.0）、機場 2（底座 3.0，機場也等比），車站維持 1（鐵路接口固定）；微縮導覽依每站的底座邊長排站距（`layoutStations` 的 `sizes`：相鄰兩站至少隔開兩個半邊長＋`STATION_GAP`）、放寬底板邊界（`boardBounds`）、光圈（`ringScale`）、接觸陰影、風景留白與浮雲距離（`scenery.js` 的 `grow`），鏡頭距離跟著光圈大小只退遠一點點（`reach`，指數 0.3；使用者指定大場景一點開就要清楚看到建築正面），焦點高度微微抬高、並往鏡頭這側挪（`FRONT_SHIFT`；機場另外再往前挪 `AIRPORT_FRONT`、鏡頭距離乘 `AIRPORT_NEAR` 0.82，使用者指定，轉場時跟著插值），整座場景在畫面上移、正面不被站點膠囊擋住；使用者指定：住宿、旅館與機場（都市飯店、中式／日式／歐式／美式旅館、機場）底座一律 3.0，多出的空間補上細節、不擁擠，例如中式旅館粉牆外移到底座邊緣、日式溪流與歐式運河延伸到底座邊緣、都市飯店外圈人行道與左右對稱的公車亭（主體建築置中，門前廣場、噴水池與斑馬線對齊中軸，馬路只在最前方，使用者指定）、機場外圈機庫、油槽與停車場，依使用者的草圖：停機坪（夠大，飛機整架停在上面）→ 平行滑行道 → 草地與以中線左右對稱的四條斜向快速出口（使用者指定；登機門那架飛機起降走左邊靠中間那條，`PLANE_TRIP` 跟著走）→ 最外側的跑道，平行滑行道兩端以大半徑圓弧（使用者畫的黃金曲線）一路彎進跑道，連絡道中線置中在跑道盡頭兩排白色邊燈中間（`END_X`），黃線順著同一弧度畫進跑道，再分成人字形左右各一條圓弧併進中心線（使用者指定）；停機坪、滑行道與跑道是同一高度、同一材質的一整塊路面（使用者指定一體成形），所有接口與轉角以圓弧修圓，黃色滑行中線轉彎處也是平順圓弧；快速出口的黃線上端從平行滑行道左右兩邊各彎一條進來（Y 字分岔）、下端接跑道處是人字形：反彎回跑道中間（左側出口「<」、右側出口「)」）與順著出口方向各一條圓弧併進跑道中心線，順向那條在跑道編號前收住（使用者畫的）；登機門空橋從航廈垂直伸出、經圓形旋轉台（下有支柱）再轉向機頭後方的機門（使用者畫的））與前方名牌（文字由 `plateOf` 畫成 CanvasTexture），場景內有道路與車道線、草地、路燈、樹、車與小人，細小零件不加描邊；貼地的 `tarmac`、`grass` 只接收陰影、不投影（`placeholders.js` 的 `FLAT_GROUND`，避免薄層互相投影出現條紋）；色票另有 `wall`、`dusty`、`roof`、`roofDeep`、`window`、`road`、`grass`、`green`、`blossom`、`copper`、`skyGlass`、`brick`。自帶底座的模型 `userData.ownBase` 為 true，場景收起該站的圓形底座與內圈、模型直接放在底板上，光圈放大 1.3 倍繞在底座外圍、和底座四角留出空隙（`ringScale`）。其餘類別（商圈、寄放行李、其他）為簡易占位模型。`.glb` 檔名預設為 `{key}.glb`，類別模型照檔名放進 `public/models/` 即自動生效。`vite.config.js` 建置時掃描 `public/models/` 產生 `__MODEL_FILES__`，只讀取實際存在的檔案（不發出 404）；載入（`GLTFLoader`＋`MeshoptDecoder`，延遲載入）後自動縮放置中（`tune` 微調）再彈出替換占位模型，失敗時保留占位模型。開發模式在 console 以表格列出每站命中的層級與模型，以及還沒放 `.glb` 的待替換清單（`pendingModels`）。地標可設 `icon` 覆蓋類別圖示（機場 ✈️）。說明在 `public/models/README.txt`。
- 固定在底部的按鈕列（如 AI 預覽的「套用到行程」）sticky 在導覽列上方（`bottom-[calc(5.75rem+env(safe-area-inset-bottom))]`）；`Modal` 內容底部也預留 `safe-area-inset-bottom`。

#### 任務卡片

- 資料存在 `tripTaskCards/{id}`：`{ goalId, title, order, items: [{ id, name, address?, owner, note?, done }] }`，兩人都可新增、編輯、排序與刪除；細項最多 50 個，上限定義在 `src/lib/tripTasks.js`。
- 在「✅ 行前任務」分頁：頂部以膠囊切換進行中的旅遊目標（顯示國旗與出發倒數，兩個分頁共用），並顯示整體完成進度（所有卡片的已完成細項 ÷ 總細項，分段切換的標籤同步顯示「已完成/總數」）。
- 卡片與卡片內的細項都能拖曳排序；勾選與細項排序先套用在畫面上，修改時用 transaction 讀取最新內容再寫入，避免兩人同時編輯互相覆蓋。
- 細項的地址可一鍵複製或開啟 Google 地圖搜尋。

### 匯率換算

- 「旅遊目標」標題旁的「匯率換算 💱」開啟小視窗，支援台幣與 CNY、JPY、THB、KRW、USD 雙向換算。
- 匯率每日自動抓取自 `https://open.er-api.com/v6/latest/TWD`（免金鑰，使用條款要求標示來源連結，不可移除）。進入網站與打開小視窗時檢查，跨日才重新抓取；也可手動重新整理。
- 快取（含 `fetchedAt`）存在 `localStorage` 的 `vj_exchange_rates`，使用者自訂的匯率存在 `vj_custom_rates`，自訂優先於每日匯率。
- 抓取失敗時依序退回上次快取、`src/lib/currency.js` 內建的參考匯率（更新時一併改 `FALLBACK_DATE`）。

### 版本更新提示

- 版本號為建置時間，由 `vite.config.js` 在每次 `npm run build` 自動寫入程式與 `dist/version.json`，不需手動修改。
- 網頁開啟時每 60 秒，以及切回分頁、`focus`、`pageshow`、`online` 時檢查 `version.json`（網址加時間戳＋`cache: 'no-store'`，2 秒內只查一次），有較新版本就顯示「立即更新」浮動條。按下後 `applyUpdate` 先 `registration.update()` 並清除所有離線快取（最多等 3 秒）再重新載入；`public/sw.js` 的頁面請求以 `no-store` 繞過瀏覽器快取。
- 更新後第一次進入主畫面時，顯示「本次更新亮點 ✨」；已看過的版本記在 `localStorage` 的 `vj_seen_version`。

## 5. 開發規範

- 使用繁體中文（介面文字、說明與回覆）。
- 每次改完執行 `npm run build`，確認無錯（建置前會先跑微縮模型的穿模與斑馬線檢查）。
- 每次部署前，把 `src/releaseNotes.js` 整份換成這次的更新內容（只放最新一版，舊的項目要刪掉，不可累加在上面）。只寫使用者有感的新功能、介面與操作優化，絕對不可出現權限、資料庫規則、白名單、安全設定或後端技術相關字眼。
- 涉及刪除資料或 `git push` 前，先詢問使用者並取得同意。
