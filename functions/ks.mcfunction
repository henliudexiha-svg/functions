# 编号由玩家档案统一分配，开局剧情不再覆盖已有 uuid。
function jcsx
execute if entity @a[tag=!"新玩家"] as @p[tag=!"新玩家"] run tag @s add "新玩家"
