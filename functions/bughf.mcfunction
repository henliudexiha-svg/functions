# bug 修复/补发函数。
# 可以由 /gold:bughf 对玩家执行，也保留临时触发实体的清理。
# 根据剧情进度补发对应护照物品，随后让玩家属性重新校准，并打开属性面板。
execute as @s[scores={jq=1..59},hasitem={item=gold:hz_1,quantity=0}] run give @s gold:hz_1 1 0 {"item_lock":{"mode":"lock_in_inventory"}}
execute as @s[scores={jq=60..},hasitem={item=gold:hz_2,quantity=0}] run give @s gold:hz_2 1 0 {"item_lock":{"mode":"lock_in_inventory"}}
# 补发完成后重新计算境界、装备、奇物等带来的属性。
tag @s add 属性校准
# 打开属性总览面板，方便确认修复结果。
scoreboard players set @s xqcd 1
# 只有非玩家的旧版临时触发实体需要清理。
execute unless entity @s[type=minecraft:player] run kill @s
