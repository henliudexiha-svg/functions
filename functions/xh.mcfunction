# 精简版地图/剧情调度循环（核心玩法、属性、战斗、突破、HUD、天气、怪物与菜单已全量迁入 SAPI 后端）。
scoreboard players add "tick" tick 1

# 剧情与任务轮询（强依赖地图结构与外部剧情函数，保留薄触发）
execute if score "tick" tick matches 5 if entity @a[tag=jq] run function jq/jq
execute if score "tick" tick matches 7 as @a[tag=rwcx] run function rw/rw
execute if score "tick" tick matches 8 as @a[hasitem={item=cookie,data=10,quantity=1..50,location=slot.weapon.mainhand}] run replaceitem entity @s slot.weapon.mainhand 0 cookie 64 10 {"item_lock":{"mode":"lock_in_inventory"}}

# 剧情实体位移与机关
execute if entity @e[tag=wy2] run function wy
execute as @e[tag=wy] at @s run tp @s ~~~~~
execute as @e[tag=yuanhu] at @s facing entity @e[tag=yuanxing,c=1] feet run tp ^0.34^^0.03
execute if entity @a[tag=jq9] run scriptevent gold:clear_story_arrows jq9

# 采药点结构刷新与 NPC 交流
execute if score "cyy" day matches 1.. run function ld/cyy
function jqnpc

# 计时器回绕
execute if score tick tick matches 20.. run scoreboard players set tick tick 0
