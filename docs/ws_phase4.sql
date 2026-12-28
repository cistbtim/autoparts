-- 工单流程改版 第 4 期 4B：日报、周报的时间设置和中文文字。每个国家的数据库各执行一次。
-- 只新增一个设置栏位和中文文字，不改动工单、发票和付款。可以重复执行。
begin;

-- 日报、周报几点出。留空 = 每天 17:00、周六 17:00。例：{"daily":"17:00","weekly_day":6,"weekly":"17:00"}
alter table workshop_profiles add column if not exists report_times jsonb;

UPDATE app_translations SET t = (t::jsonb || '{
"drTitle":"日报和周报","dr_day":"日报","dr_week":"周报","drDone":"完工","drOpen":"还没修好","drTook":"平均完工时间",
"drNoRecord":"没有记录","drBefore":"上一周：{v}","drRevenue":"开单，不含税（{n} 张发票）","drParts":"零件成本","drPay":"技师工钱","drProfit":"毛利",
"drMissing":"毛利偏高：{n} 张发票有零件没填成本","drMissingTitle":"没填成本的零件","drMissingSub":"打开工单，填上零件的进货价。","drNoCost":"{n} 个零件","drFew":"只有 {n} 台车",
"rrToday":"今天的日报好了","rrDay":"{d} 的日报好了","rrWeek":"本周的周报好了","rrLastWeek":"上周的周报好了","rrOpen":"打开","rrHide":"隐藏",
"rtTitle":"报表几点出","rtTime":"时间","rtHint":"报表好了，App 里会出现一行提醒，不显示任何金额。",
"dow_0":"星期日","dow_1":"星期一","dow_2":"星期二","dow_3":"星期三","dow_4":"星期四","dow_5":"星期五","dow_6":"星期六"
}'::jsonb) WHERE lang = 'zh';

commit;
notify pgrst, 'reload schema';
