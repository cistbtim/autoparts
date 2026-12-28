-- 角色头像旁边的中文角色名。每个国家的数据库各执行一次。只加文字，可以重复执行。
UPDATE app_translations SET t = (t::jsonb || '{
"rlOwner":"老板","rlManager":"经理","rlController":"控制员","rlMechanic":"技师","rlAccounts":"收账"
}'::jsonb) WHERE lang = 'zh';
