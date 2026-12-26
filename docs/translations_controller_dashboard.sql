-- 工单主管（Job controller）首页的中文。合并进现有语言包，在 Supabase SQL Editor 执行一次。其他语言暂时显示英文。
UPDATE app_translations SET t = (t::jsonb || '{
"cdMsgs":"给你的消息","cdDue":"今天到期或已过期","cdDueNote":"{n} 张已过期","cdStuck":"3 天没有更新","cdNoMech":"没有安排技师",
"cdProblem":"有问题的工单","cdUpdate":"更新","cdNoDate":"没有交车日期","cdLate":"过期 {n} 天","cdDueOn":"{date} 交车",
"cdWorking":"{names} 正在做","cdLast":"上次更新 {when}","cdAgo":"{n} 天前","cdInShop":"到店 {n} 天","cdMechanic":"技师",
"cdMechPh":"技师姓名","cdPromised":"答应客人的交车日期","cdTomorrow":"明天","cdPlus":"{n} 天后","cdClear":"清除",
"cdNote":"这台车现在的情况","cdNotePh":"例如：波箱已拆，等油封","cdSendTo":"把备注发给","cdTo_memo":"不通知人，只记在工单上","cdTo_reception":"前台",
"cdTo_parts":"采购","cdTo_owner":"老板","cdTo_mechanic":"技师","cdQ_work":"正在维修","cdQ_parts":"等零件",
"cdQ_cust":"等客人答复","cdQ_test":"可以试车","cdQ_ready":"可以交车","cdSave":"保存","cdSaving":"保存中…",
"cdCancel":"取消","cdSaveFail":"保存失败","cdNoteFail":"技师和日期已保存，但备注没有保存","cdLoadFail":"读取不到最新的消息和计时。请检查网络，再按刷新。","cdDays":"{a}–{b} 天",
"cdOver":"超过 {n} 天","cdNoMsgs":"没有给你的未处理消息。","cdNoDue":"没有今天到期或已过期的工单。用“更新”给每张工单设日期。","cdNoStuck":"所有处理中的工单 3 天内都有更新。","cdNoNoMech":"所有处理中的工单都已安排技师。",
"cdNoProblem":"没有有问题的工单。"
}'::jsonb) WHERE lang = 'zh';
