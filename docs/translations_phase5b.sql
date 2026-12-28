-- 第 5 期 5B 的中文文字。每个国家的数据库各执行一次。只加文字，不改工单和金额。可以重复执行。
UPDATE app_translations SET t = (t::jsonb || '{
"pnTimes":"通知时间：{days} {from}–{to}。","pnRules":"只显示车牌和要做什么，不显示金额。登出后，这台手机就不再收通知。",
"phTitle":"手机通知时段","phFrom":"从","phTo":"到","phSunday":"星期天也通知","phMonSat":"周一至周六","phDaily":"每天",
"phHint":"时段以外的事，等下一个时段开始才通知。报表按上面设定的时间通知。","phLate":"停留太久的车：每天 08:00 起通知一次。",
"pnLeave":"要打开通知里的内容吗？这里没保存的内容会丢失。"
}'::jsonb) WHERE lang = 'zh';
