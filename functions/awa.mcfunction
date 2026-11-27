# 调试/快捷突破入口。
# 作用：把执行者 @s 的当前修为 jy 直接设置到突破需求 jy2，然后给 tpsj 标签进入突破试炼。
# 使用场景：测试突破流程、雷劫结算、死亡播报时临时调用。
# 将当前修为补到刚好满足突破需求。
scoreboard players operation @s jy = @s jy2
# tpsj 会被 xh.mcfunction 检测到，并交给 tpsj.mcfunction 进入雷劫/突破判定。
tag @s add tpsj
