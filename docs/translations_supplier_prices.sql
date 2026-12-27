-- 询价窗口的中文（可以重复执行，只新增文字）
UPDATE app_translations SET t = (t::jsonb || '{
"ssLinkOnSend":"发送或复制信息时，才会加上报价链接。","ssExVat":"（未税 {price}）"
}'::jsonb) WHERE lang = 'zh';
