# 在重算境界和奇物属性前移除旧功法加成，校准完成后由 SAPI 重新结算。
execute if entity @s[scores={hp2gf=!0}] run scoreboard players operation @s hp2 -= @s hp2gf
execute if entity @s[scores={ll2gf=!0}] run scoreboard players operation @s ll2 -= @s ll2gf
execute if entity @s[scores={hxgf=!0}] run scoreboard players operation @s hx -= @s hxgf
execute if entity @s[scores={hlgf=!0}] run scoreboard players operation @s hl -= @s hlgf
execute if entity @s[scores={atkgf=!0}] run scoreboard players operation @s atk -= @s atkgf
execute if entity @s[scores={fygf=!0}] run scoreboard players operation @s fy -= @s fygf
execute if entity @s[scores={bjgf=!0}] run scoreboard players operation @s bj -= @s bjgf
execute if entity @s[scores={bsgf=!0}] run scoreboard players operation @s bs -= @s bsgf
execute if entity @s[scores={mbgf=!0}] run scoreboard players operation @s mb -= @s mbgf
execute if entity @s[scores={bsjmgf=!0}] run scoreboard players operation @s bsjm -= @s bsjmgf
execute if entity @s[scores={mzgf=!0}] run scoreboard players operation @s mz -= @s mzgf
execute if entity @s[scores={sbgf=!0}] run scoreboard players operation @s sb -= @s sbgf
execute if entity @s[scores={zsgf=!0}] run scoreboard players operation @s zs -= @s zsgf
execute if entity @s[scores={xxgf=!0}] run scoreboard players operation @s xx -= @s xxgf
execute if entity @s[scores={xygf=!0}] run scoreboard players operation @s xy -= @s xygf

scoreboard players set @s hp2gf 0
scoreboard players set @s ll2gf 0
scoreboard players set @s hxgf 0
scoreboard players set @s hlgf 0
scoreboard players set @s atkgf 0
scoreboard players set @s fygf 0
scoreboard players set @s bjgf 0
scoreboard players set @s bsgf 0
scoreboard players set @s mbgf 0
scoreboard players set @s bsjmgf 0
scoreboard players set @s mzgf 0
scoreboard players set @s sbgf 0
scoreboard players set @s zsgf 0
scoreboard players set @s xxgf 0
scoreboard players set @s xygf 0
