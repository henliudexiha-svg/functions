# 功法学习流程。
# gf=0 表示尚未学习功法；设置 gf 后会清除书籍，tag=gf 表示正在修炼读条。
# gftime 不是现实秒，而是由 xh/gf 调度并通过 SAPI（gold:gf_tick）按功法配置统一扣灵力和推进进度；灵力不足时不会继续减少。

# 手持声明了 gold:technique 的书籍并低头，由脚本检查境界、登记功法并消耗手持的一本书。
execute as @a[tag=!gf,scores={gf=0,dj=1..},rxm=89] run scriptevent gold:gf_tick start

# 统一交给 scripts/cultivation-display.js 按功法配置扣灵力并推进 gftime，与灵力不足提示共用同一份配置。
execute as @a[scores={gftime=1..},tag=gf] run scriptevent gold:gf_tick step

# 修炼中的通用限制和完成结算。
# 修炼中给缓慢和虚弱，避免玩家边修炼边战斗；完成时播放图腾粒子并重新计算属性。
execute as @a[scores={gftime=1..}] run scoreboard players add @s gftime 0
execute as @a[scores={gftime=1..}] run effect @s slowness 2 4 true
execute as @a[scores={gftime=1..}] run effect @s weakness 2 32 true
execute as @a[scores={gftime=0},tag=gf] at @s run playsound random.totem
execute as @a[scores={gftime=0},tag=gf] at @s run particle minecraft:totem_particle ~ ~ ~
execute as @a[scores={gftime=0},tag=gf] run tag @s add "属性校准"
execute as @a[scores={gftime=0},tag=gf] run tag @s remove gf
scoreboard players add @a gf 0
