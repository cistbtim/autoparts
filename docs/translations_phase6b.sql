-- 第 6 期 6B 的中文文字（报表图表）。每个国家的数据库各执行一次。只加文字，不改工单和金额。可以重复执行。
UPDATE app_translations SET t = (t::jsonb || '{
"rcDays":"每天实收，14 天",
"rcWeeks":"每周开单和实收，8 周",
"rcMonths":"每月开单和实收",
"rcOwedMonths":"还没收的，按开单月份",
"rcFew":"资料不足，还不能画图。",
"rcLongest":"停留最久的车",
"rcHours":"工时",
"rcLabour":"工钱价值",
"rcBestLosing":"最好的 10 张，加上最多 10 张亏钱的工单。",
"rcProfit":"毛利 {v}",
"rcTop10":"图表显示最大的 10 项，表格显示全部。",
"rcPaid":"已付",
"rcPaidOf":"{v} 已付 {p}，还欠 {o}。"
}'::jsonb) WHERE lang = 'zh';
