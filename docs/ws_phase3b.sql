-- 工单流程改版 第 3 期 3B：维修中发现新问题。每个国家的数据库各执行一次，先执行过 ws_phase3.sql。
-- 只新增一个栏位和中文文字，不改动现有工单。可以重复执行。
begin;

-- 什么时候因为“发现新问题”退回询价；新的报价走完后由系统清空
alter table workshop_jobs add column if not exists found_more_at timestamptz;

UPDATE app_translations SET t = (t::jsonb || '{
"tmKind_refit":"装回旧件","qe_fee":"客人不做：开检查费发票","wsqWaived":"已免收",
"jmAuto_checked_no_parts":"检查完成，不需要零件：请做报价单","jmAuto_found_more":"维修中发现新问题：请询价并重新报价","jmAuto_declined_fee":"客人不做：请开检查费发票",
"ckTitle":"检查费","ckCharge":"收取","ckWaive":"免收","ckWaived":"已免收","ckNotYet":"下一张报价单会自动加上，默认免收；要收请按“收取”。",
"ckSetHint":"每张新报价单自动加上，每张工单可以选收取或免收。留空就不使用。",
"dcBtn":"客人不做","dcTime":"已花的检查工时","dcReason":"原因","dcRefit":"需要装回旧件","dcRefitMsg":"客人不做：请把旧件装回去",
"dcMsgFail":"工单已保存，但没有通知到技师","dcCharge":"收检查费","dcChargeHint":"工单直接完工，发票只有检查费。","dcWaive":"免收，并取消工单",
"fmBtn":"发现新问题","fmNow":"发现新问题：等价格和客人确认。已同意的工作可以继续。",
"fmHint":"列出新增的零件和工作，估价文员会询价并重新报价。已同意的工作可以继续。","fmNone":"请先列出至少一个零件或工作。","fmSend":"发给估价文员"
}'::jsonb) WHERE lang = 'zh';

commit;
notify pgrst, 'reload schema';
