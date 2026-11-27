# 定期刷新真伤和恢复属性。装备相关的最终属性由战斗脚本更新。
execute if entity @a run scoreboard players reset * tempa
execute  as @a run scoreboard players operation @s tempa = @s zs
execute  as @a run scoreboard players operation @s tempa += @s zsa
execute  as @a run scoreboard players operation @s zszs = @s tempa
execute  as @a run scoreboard players operation @s tempa = @s hx
execute  as @a run scoreboard players operation @s tempa += @s hxa
execute  as @a run scoreboard players operation @s hxhx = @s tempa
execute  as @a run scoreboard players operation @s tempa = @s hl
execute  as @a run scoreboard players operation @s tempa += @s hla
execute  as @a run scoreboard players operation @s hlhl = @s tempa
execute if entity @a run scoreboard players reset * tempa
