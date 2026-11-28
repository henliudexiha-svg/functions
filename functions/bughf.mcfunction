# 护照补发兼容函数（由 /gold:bughf 接管主流程）
execute as @s[scores={jq=1..59},hasitem={item=gold:hz_1,quantity=0}] run give @s gold:hz_1 1 0 {"item_lock":{"mode":"lock_in_inventory"}}
execute as @s[scores={jq=60..},hasitem={item=gold:hz_2,quantity=0}] run give @s gold:hz_2 1 0 {"item_lock":{"mode":"lock_in_inventory"}}
execute as @s run scriptevent gold:set_hud personal
execute unless entity @s[type=minecraft:player] run kill @s
