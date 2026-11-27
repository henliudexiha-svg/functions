# 菜单、剧情等命令将 hp 设为零时，使用战斗脚本的统一死亡流程。
execute as @a[scores={hp=..0}] at @s run scriptevent gold:death scoreboard
