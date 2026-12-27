-- 第 3 期 3A 的中文文字：检查结果、一次问几家供应商、比价表
-- 可以重复执行。只加新文字，不改原有的翻译。
UPDATE app_translations SET t = (t::jsonb || '{
"ssPickMany":"勾选要询价的供应商，可以多选","ssFind":"查找供应商","ssQueue":"已发 {done} / {all} 家","ssNext":"用 WhatsApp 发给 {name}","ssAllSent":"{n} 家都发完了。","ssNoPhone":"没有号码：请用 Copy Message",
"ssFewer":"问 3 家或以上比较准，少于 3 家也可以继续。","ssAskedBefore":"问过了","ssPhotos":"链接里带的照片：{n} 张","ssNone":"没有符合的供应商。",
"scDiscount":"供应商折扣","scDiscountHint":"会从你输入的价格里扣掉。供应商在链接上填的价格已经是最后价，不再扣。","scPay":"实付",
"scVatAsk":"这家的报价含税吗？","scVatIncl":"价格含税","scVatExcl":"价格未税","scVatUnknown":"还没确认",
"pcTitle":"比价","pcCount":"问了 {asked} 家，已回 {answered} 家","pcBasis":"按折扣后未税价比较","pcPart":"零件","pcBest":"最便宜","pcChosen":"已选","pcNoStock":"没货","pcNoPrice":"没有报价","pcWaiting":"还没回","pcNotAsked":"还没问供应商","pcToOrder":"要订货",
"pcVatAsk":"含不含税？","pcVatQuestion":"{name} 的报价含税吗？确认一次，以后都会记住。","pcWasExcl":"未税","pcWasIncl":"含税","pcPay":"实付含税 {price}","pcShowHow":"显示怎么算的","pcHideHow":"隐藏怎么算的",
"pcPickBest":"每个零件都选最便宜的","pcBestConfirm":"这些零件已经选好价格，会被改掉：{names}。要继续吗？","pcAskMore":"再问几家","pcHint":"点一个价格就选定那家，成本、售价和采购单都会跟着改。","pcLocked":"这张工单不能再改，只能看价格。",
"cfWork":"要做的工作","cfPart":"要订的零件","cfOrderNew":"订一个新的","cfWorkName":"要做什么","cfPartName":"零件名称","cfQty":"数量","cfNote":"备注（可不填）","cfPhotos":"上面的照片会一起带上：{n} 张","cfAdd":"加入","cfCancel":"取消","cfRemove":"把“{name}”从清单删掉？",
"cfListed":"要订的零件 {parts} 个，要做的工作 {work} 项。","cfEmpty":"有问题，但还没列出要做什么：{names}","cfUnchecked":"还没检查的项目：{n}","cfSubmit":"提交检查结果","cfNoProblem":"清单是空的。确定没有发现问题，直接提交？","cfThenPrices":"会通知估价文员去询价。","cfThenQuote":"不需要零件：会通知估价文员直接做报价单。"
}'::jsonb) WHERE lang = 'zh';
