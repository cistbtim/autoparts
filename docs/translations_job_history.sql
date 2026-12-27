-- 工单历史（按年份）的中文。合并进现有语言包，在 Supabase SQL Editor 执行一次。其他语言暂时显示英文。
UPDATE app_translations SET t = (t::jsonb || '{
"jhTitle":"历史","jhAll":"全部","jhPaid":"已付款","jhCancelled":"已取消","jhUnpaid":"未付款","jhAllYears":"全部年份",
"jhSearch":"搜索所有年份：车牌、客人、车型","jhClear":"清除搜索","jhNoMatch":"所有年份都没有符合的工单。","jhNone":"这里没有工单。",
"jhPrev":"上一页","jhNext":"下一页","jhOlder":"还有 {n} 张超过 30 天，在历史里"
}'::jsonb) WHERE lang = 'zh';
