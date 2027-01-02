# TODOS

## 牌照代辦 — Google Drive

### 系統自動在代辦的 Google Drive 建資料夾和存證件

**What:** 代辦按一次「連接 Google Drive」,系統就在代辦自己的 Drive 建立一個大資料夾「Customer documents」。之後員工在代辦表單直接選檔案或拍照,系統自動建立子資料夾、命名並存進去。VelGenius 只存連結,不存證件。

**資料夾結構(老板 2027-01-02 定):** 先分客戶,再分個人證件和每台車:

```
Customer documents / John Smith / Personal documents / ID.pdf
Customer documents / John Smith / AB12CDGP / Ownership certificate.pdf
```

- 個人證件:passport、id、traffic_register、address_proof、bank_statement、permit_visa、brnc_doc。
- 車的資料夾:ownership_cert、roadworthy_cert、ownership_notice、seller_id、buyer_address、other。seller_id 和 buyer_address 屬於這次過戶的另一方,不放進客戶的個人證件。
- 客戶名稱會重複或打錯,所以系統用客戶編號或電話認人,並記住 Google 的資料夾編號,不靠資料夾名稱。車換了車主,就在新客戶底下另開資料夾。
- 個人證件一個客戶只存一份,第二台車直接沿用。

**Why:** 老板 2027-01-02 決定:客戶只需要一個大資料夾,其他由系統增加。現在要員工自己上傳、分享和貼連結,步驟多,也容易貼錯。

**Context:**
- 現在的做法是手動貼連結(`LicenceDocsChecklist` in `src/components/shared.jsx`),教學在 `?help=drive-documents`。自動版上線後,貼連結保留作後備,教學要一起改。
- 用 Google 的 `drive.file` 權限:系統只能碰自己建立的檔案,或使用者在 Google 選檔視窗選給它的檔案,看不到 Drive 裡其他東西。所以大資料夾最好由系統在連接時建立;使用者自己先建好的資料夾,要經 Google 選檔視窗選一次,能否在裡面新增檔案要先試。
- 員工不在線時也要能存,就要保存 Google 的長期授權(refresh token)。它只能放在伺服器端(Cloudflare Worker),不能放進網頁或一般資料表。
- 要處理:取消連接、授權失效時提示重新連接、Drive 空間已滿、同一客戶和同一車牌不重複建資料夾、分享給辦理人員的電郵(保持 Restricted)。
- **放在誰的 Drive(老板 2027-01-02 定):用代辦的。** 每個代辦連接自己的 Drive 一次,修車廠不用設定。
- 修車廠員工在表單選的檔案,由 Worker 存進負責這筆代辦的人的 Drive。修車廠預設看不到檔案內容,只看到「已收到」;需要看時由代辦分享給他。
- 代辦還沒連接 Drive,或這筆還沒指定代辦時,表單退回貼連結,不可改存到系統的公開空間。
- 代辦會保管多家修車廠客戶的證件,所以和代辦的合約要寫明保密、保存多久和何時刪除。

**Effort:** L
**Priority:** P2
**Depends on:** 伺服器端登入(Worker 能確認是誰在操作);在 Google Cloud 建立 OAuth 應用程式並通過品牌審核

## Workshop — Time Tracking

### 階段級時間線(Approach B)

**What:** 把 `workshop_jobs.created_at`、`workshop_quotes.created_at`/`confirmed_at`、`workshop_invoices` 的自動時間戳串起來,做真正的階段級時間線,能說出「平均卡在報價階段 2 天」這種具體故事。

**Why:** 目前的時間追蹤系統(v1)只有工單總週期時間,能提供「省下 X 天」的話術,但無法指出具體是哪個階段慢。階段級細節對銷售話術更有說服力,也能幫工坊老闆找到真正的流程瓶頸。

**Context:** 源自 2026-07-17 的 office-hours 設計討論(`Tim-main-design-20260717-173421.md`)。當時明確決定先做總週期時間版本(Approach A)驗證話術有效性,再投入這個階段級版本,避免在假設未驗證前投入 1-2 週工程時間。這個 TODO 就是那個「之後」。

**Effort:** M
**Priority:** P3
**Depends on:** Approach A(工單總週期時間功能)已上線且被至少一次真實銷售對話驗證話術有效;`workshop_invoices` 自動時間戳欄位(見下一項 TODO)

### workshop_invoices 補上自動時間戳欄位

**What:** 幫 `workshop_invoices` 表新增一個資料庫自動寫入的時間戳欄位(例如 `created_at`),取代目前只有 `invoice_date`/`payment_date` 這種員工手動填寫的日期欄位。

**Why:** 階段級時間線(見上一項 TODO)需要「開發票」這個階段的可信時間點,但目前 `workshop_invoices` 沒有任何員工改不了的自動時間戳,只有手動日期欄位——跟 `workshop_jobs.status`/`date_out` 一樣存在「延後補登」污染的風險。

**Context:** 源自 2026-07-17 的 /plan-eng-review 架構審查(對 `Tim-main-design-20260717-173421.md` 的審查),確認現有 `workshop_invoices` schema 缺少這個欄位。只有做階段級時間線(Approach B)時才需要,v1(總週期時間版本)不依賴這個欄位。

**Effort:** S
**Priority:** P3
**Depends on:** None(可以先做,不阻塞其他工作;但價值只在 Approach B 開工時才體現)

## Design System

### 建立正式 DESIGN.md

**What:** 跑 `/design-consultation` 建立正式的 DESIGN.md,把目前散落在各功能設計文檔裡的色彩選擇規則(例如什麼情況用 `--green`、什麼情況用 `--blue`/`--yellow`/`--red`)統一綁定成全局規範。

**Why:** `/plan-design-review` 審查「省下 X 天」統計卡片時發現:專案目前沒有 DESIGN.md,色彩選擇規則只能在每個功能文檔裡就事論事寫一次,沒有跨功能一致的規範,容易導致不同頁面對同一種語意(例如「正向/警示/中性」)用不同顏色。

**Context:** 源自 2026-07-17 的 `/plan-design-review`(對 `Tim-main-design-20260717-173421.md` 的審查)。現有的 `stat-card`/`SC` 元件模式(`App.jsx`、`ScrapyardSales.jsx`)已經很成熟,值得先盤點現有色彩使用慣例再正式文件化,而不是憑空定義新規則。

**Effort:** M
**Priority:** P3
**Depends on:** None
