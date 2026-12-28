-- 第 4 期 4A 的中文文字：各阶段看板、等待时间、每月收入。可以重复执行，只加新文字。
UPDATE app_translations SET t = (t::jsonb || '{
"obTitle":"各阶段的车","obDone":"完工，还没开发票","obAvg":"平均 {t}","obLate":"{n} 台超时","obNoTime":"开始时间不明",
"otTitle":"各阶段等待时间","otHint":"车在每个阶段平均停多久才进入下一步。晚上和星期天也算在内。",
"ot_week":"本周","ot_lastWeek":"上周","ot_month":"本月","ot_lastMonth":"上月",
"otNone":"这段时间没有车进入下一个阶段。","otSlowest":"最慢","otFew":"数据还不够（{n} 台，至少要 {min} 台）",
"otCars":"{n} 台车","otLongest":"最久：{t}（{car}）",
"omTitle":"每月收入","omHint":"开单：按真正开发票那天。实收：按付款日期。未收：那个月的发票现在还没收的钱。",
"omMonth":"月份","omCount":"发票","omInvoiced":"开单","omReceived":"实收","omOwed":"未收"
}'::jsonb) WHERE lang = 'zh';
