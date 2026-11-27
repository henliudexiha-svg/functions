# 新玩家开局初始化：写入基础属性、分配唯一 uuid 并标记“新玩家”。
function jcsx
execute if entity @a[tag=!"新玩家"] run scoreboard players add "add" uuid 1
execute if entity @a[tag=!"新玩家"] as @p[tag=!"新玩家"] run scoreboard players operation @s uuid = "add" uuid

execute if entity @a[tag=!"新玩家"] as @p[tag=!"新玩家"] run tag @s add "新玩家"