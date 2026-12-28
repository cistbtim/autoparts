-- 第 5 期 5A 的中文文字。每个国家的数据库各执行一次。只加文字，不改工单和金额。可以重复执行。
UPDATE app_translations SET t = (t::jsonb || '{
"pnTurnOn":"开启手机通知","pnIsOn":"通知已开启","pnTitle":"这台手机的通知","pnSub":"有工单等你处理时，手机会通知你，没开 App 也收得到。",
"pnTurnOnHere":"在这里开启通知","pnOnFor":"已为 {name} 开启通知。","pnTest":"发一条测试通知","pnTestSent":"已发出，几秒内会收到。","pnTurnOff":"关闭",
"pnInstall":"把 VelGenius 加到主屏幕","pnFail":"没有成功。请检查网络，再试一次。",
"pnHint":"通知时间是周一至周六 7:00–18:00。只显示车牌和要做什么，不显示金额。登出后，这台手机就不再收通知。",
"pnIosFirst":"iPhone 要先把 App 加到主屏幕：","pnIos1":"用 Safari 打开 velgenius.com。","pnIos2":"按“分享”，再按“添加到主屏幕”。","pnIos3":"从新图标打开 VelGenius 并登录。","pnIos4":"再按一次这个按钮。",
"pnIosOld":"这台 iPhone 的系统太旧，请更新到 iOS 16.4 或以上。","pnNoSupport":"这个浏览器不能显示通知，请用 Chrome 打开。",
"pnDenied":"这个 App 的通知被挡住了。要重新允许：","pnDen1":"按网址旁边的图标，再按“权限”。","pnDen2":"允许通知，再重新打开 App。","pnDenIos1":"打开“设置”，再按“通知”，再按 VelGenius。","pnDenIos2":"打开“允许通知”，再重新打开 App。",
"pnLeave":"要打开通知里的工单吗？这里没保存的内容会丢失。"
}'::jsonb) WHERE lang = 'zh';
