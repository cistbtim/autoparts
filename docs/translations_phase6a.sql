-- 第 6 期 6A 的中文文字。每个国家的数据库各执行一次。只加文字，不改工单和金额。可以重复执行。
UPDATE app_translations SET t = (t::jsonb || '{
"mgTitle":"这个月的营业额","mgOfTarget":"目标 {v}","mgNoTarget":"还没设目标","mgDaysLeft":"还剩 {n} 天",
"mgSet":"设定目标","mgChange":"更改目标","mgUseLast":"沿用 {v}","mgMark":"虚线：{d} 号前要到 {p}%",
"mgOlder":"其中 {v} 是收回以前月份的欠款","mgUnpaid":"这个月开的单，还没收到","mgCollected":"已收回 {v}（{p}%）","mgBehind":"营业额落后，请看卡在哪里。",
"mgDebt":"全部欠款","mgWhy":"落后原因","mgSetTitle":"每月营业额目标","mgSave":"保存目标",
"mgTarget":"{m} 的营业额目标（开单，含税）","mgCheckDay":"每月几号检查","mgPercent":"低于几 % 提醒","mgDebtDays":"欠款超过几天提醒",
"mgHint":"到检查日，开单低于这个百分比，或有客人欠款太久，就会提醒你。通知不显示金额。","mgDebtHint":"从开发票那天算起","mgNoDebt":"没有客人欠款。","mgDebtSum":"{n} 张发票，占最近三个月开单的 {p}%",
"mgAgeTitle":"欠了多久","mg_a30":"30 天内","mg_a60":"31–60 天","mg_a90":"61–90 天",
"mg_a91":"90 天以上","mgTrend":"每个月底的欠款","mgUp":"比上个月多了 {v}","mgDown":"比上个月少了 {v}",
"mgSame":"和上个月一样","mgOfMonth":"占当月开单的 {p}%","mgPctCol":"占当月开单","mgWho":"谁欠最多",
"mgOldest":"最久 {n} 天","mgSeveral":"{n} 张没付清","mgDays":"{n} 天","mgJobCancelled":"工单已取消",
"mgWhySub":"开单达到目标的 {p}%，还剩 {d} 天","mgr_open":"还没完成的工单","mgr_cancelled":"这个月取消的","mgr_checked":"检查了但没有做工",
"mgr_unbilled":"已完工但没开发票","mgp_to_quote":"还没报价","mgp_await":"等客人回复","mgp_parts":"等零件",
"mgp_declined":"客人不做","mgp_other":"其他原因","mgQuoted":"报价合计 {v}","mgOverlap":"同一台车可能出现在两行。点一行看是哪些车。",
"mgLate":"停太久","mgAi":"问 AI 怎么改善","mgAiHint":"下面是要复制的问题，可以先改。里面没有客人名字、电话、车牌和员工名字。AI 不了解你店里的实际情况，回答只供参考。","mgAmounts":"包含金额",
"mgAsk":"复制并打开 {ai}","mgCopied":"已复制，请在 {ai} 里贴上。","mgCopyFail":"复制不了。请选取上面的文字，复制后贴到 {ai}。","maIntro":"我是修车行老板，以下是这个月到今天的数字。",
"maTarget":"开单：达到月目标的 {p}%{a}，这个月还剩 {d} 天。","maNoTarget":"没有设月目标{a}，这个月还剩 {d} 天。","maReceived":"实收：达到目标的 {p}%{a}。","maCollected":"这个月开的单，已收回 {p}%，还欠 {q}%。",
"maLess":"开单比上个月同一天少 {p}%。","maMore":"开单比上个月同一天多 {p}%。","maDebt":"全部欠款占最近三个月开单的 {p}%{a}。按欠款时间：","maNoDebt":"没有客人欠款。",
"maOpen":"还没完成的工单：{n} 张。","maLate":"其中超时 {n} 张。","maCancelled":"这个月取消：{n} 张（客人不做：{d}）。","maChecked":"检查了但没有做工：{n} 张。",
"maUnbilled":"已完工但没开发票：{n} 张。","maAsk":"请告诉我最该先做的 5 件事，让我达到目标并收回欠款，最重要的排最前。每件事说明根据哪个数字、店里谁来做、这个星期可以怎么做。如果缺少数字，请问我，不要猜。","rrGoal":"这个月的营业额落后","rrDebt":"有客人欠款太久"
}'::jsonb) WHERE lang = 'zh';
