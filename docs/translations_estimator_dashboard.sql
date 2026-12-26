-- 估价文员首页的中文。合并进现有语言包，在 Supabase SQL Editor 执行一次。其他语言暂时显示英文。
UPDATE app_translations SET t = (t::jsonb || '{
"edTitle":"首页","edOpen":"处理中的工单","edUnpaid":"未付清的客户","edWaiting":"等供应商回价","edReady":"可以报价给客人",
"edOwing":"共欠 {amount}","edOnJobs":"涉及 {n} 张工单","edReplied":"{b} 家供应商已回 {a} 家","edStillWaiting":"还在等","edPaid":"已付 {amount}",
"edSupplier":"供应商","edPhotos":"查看 {car} 的照片","edAll":"全部","edRefresh":"刷新","edToday":"今天","edDays":"{n} 天","edLoading":"读取中…",
"edNoOpen":"没有处理中的工单。请到工单页登记车辆。","edNoUnpaid":"所有发票都已付清。",
"edNoWaiting":"没有等待回价的询价。可以从工单发出询价。","edNoReady":"暂时没有可报价的工单。供应商全部回价后会出现在这里。"
}'::jsonb) WHERE lang = 'zh';
