-- 工单阶段、流程开关、估价文员的中文。合并进现有语言包，在 Supabase SQL Editor 执行一次。
-- 其他语言暂时显示英文。
UPDATE app_translations SET t = (t::jsonb || '{
"stgNewJob":"新工单","stg_to_check":"待检查","stg_checking":"检查 / 拆样本","stg_sourcing":"询价中","stg_to_quote":"待报价",
"stg_await_customer":"等客人","stg_parts":"等零件","stg_repair":"维修","stg_done":"完工",
"stgOwner":"目前负责","stgRole_tech":"检查技师","stgRole_estimator":"估价文员","stgRole_mechanic":"维修技师",
"stgHere":"已停留","stgSinceStart":"从启用阶段功能那天算起","stgHistory":"阶段记录","stgNoHistory":"还没有阶段记录。",
"stgLoadFailed":"阶段记录读取失败，请检查网络。","stgMoveFailed":"无法更改阶段",
"tmKind":"工作类别","tmKind_check":"检查 / 拆样本","tmKind_repair":"维修",
"wfTitle":"工单流程","wfLite":"精简版","wfFull":"完整版",
"wfLiteHint":"一个人管全部：新工单、询价、报价、客人确认、维修、完工。",
"wfFullHint":"全部 8 个阶段，分检查、估价、维修角色。",
"wfNote":"随时可以切换，不会丢失或改动工单。",
"roleEstimator":"估价文员","roleEstimatorHint":"报价、订件、收款"
}'::jsonb) WHERE lang = 'zh';
