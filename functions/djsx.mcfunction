# 等级属性与突破结算。
# 本文件结算突破与属性校准。
# 基础属性按 dj 重置并叠加筑基奇物，SAPI 随后恢复应有的功法加成。
# 调用来源：
# - xh.mcfunction 检测 tag=tp：说明突破成功，需要提升境界并扣除修为。
# - xh.mcfunction 检测 tag=属性校准：说明装备外的永久属性需要重算，但不一定提升境界。
# 重要约定：这里写的是“基础属性”，最终属性仍由 sxjs.mcfunction 叠加装备和临时 buff。
# 等级属性
#money 钱       | hp 当前血量 hp2 血上限
# atk 攻击      |
#fy 防御        | atkjc 攻击加成
#atkjm 攻击减免  | sb 闪避率
#mz 命中        | bj 暴击率
#bs 暴击伤害加成 | ll  当前蓝量 ll2 蓝量上限
#zs 真伤        | xy 幸运
#pj 破甲        | hx 回血
#hl 回蓝        | xx 吸血
#shxs 伤害吸收   | jy 经验 jy2 dj等级

#初始属性 生命上限(hp2)=200  蓝量上限(ll2)=100 真伤(zs)=1 回血(hx)=1
#初始属性 回蓝(hl)=0 暴击(bj)=0 暴击伤害加成(bs)=0 闪避(sb)=1 
#初始属性 攻击(atk)=1 防御(fy)=0 tpzt突破状态

#突破系统
# tag=tp 且修为 jy >= jy2 时完成突破：提升 dj、播放反馈、扣除消耗的修为。
# 低境界可直接突破；筑基前后会被 tpsj.mcfunction 拦截走雷劫流程。
execute  as @a[tag=tp] if score @s jy >= @s jy2 run scoreboard players add @s dj 1
execute  as @a[tag=tp] if score @s jy >= @s jy2 run effect @s speed 600 1 true
execute  as @a[tag=tp] if score @s jy >= @s jy2 run effect @s haste 600 1 true
execute  as @a[tag=tp] at @s if score @s jy >= @s jy2 run playsound random.levelup @a[r=100] ~~~ 1 0.2



# 筑基阶段需要消耗奇物，tdqw 记录玩家选择的筑基奇物类型。
# 这些物品只在 dj=5 的突破瞬间消耗一次，之后 tdqw 会作为永久选择保留。
execute  as @a[tag=tp,hasitem={item=zj:zjqw14},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 1 
execute  as @a[tag=tp,hasitem={item=zj:zjqw14},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw14 0 1

execute  as @a[tag=tp,hasitem={item=zj:zjqw15},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 2 
execute  as @a[tag=tp,hasitem={item=zj:zjqw15},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw15 0 1

execute  as @a[tag=tp,hasitem={item=zj:zjqw16},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 3 
execute  as @a[tag=tp,hasitem={item=zj:zjqw16},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw16 0 1

execute  as @a[tag=tp,hasitem={item=zj:zjqw17},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 4 
execute  as @a[tag=tp,hasitem={item=zj:zjqw17},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw17 0 1

execute  as @a[tag=tp,hasitem={item=zj:zjqw18},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 5
execute  as @a[tag=tp,hasitem={item=zj:zjqw18},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw18 0 1

execute  as @a[tag=tp,hasitem={item=zj:zjqw19},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 6
execute  as @a[tag=tp,hasitem={item=zj:zjqw19},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw19 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw1},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 7
execute as @a[tag=tp,hasitem={item=zj:zjqw1},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw1 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw2},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 8
execute as @a[tag=tp,hasitem={item=zj:zjqw2},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw2 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw3},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 9
execute as @a[tag=tp,hasitem={item=zj:zjqw3},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw3 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw4},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 10
execute as @a[tag=tp,hasitem={item=zj:zjqw4},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw4 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw5},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 11
execute as @a[tag=tp,hasitem={item=zj:zjqw5},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw5 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw6},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 12
execute as @a[tag=tp,hasitem={item=zj:zjqw6},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw6 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw7},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 13
execute as @a[tag=tp,hasitem={item=zj:zjqw7},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw7 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw8},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 14
execute as @a[tag=tp,hasitem={item=zj:zjqw8},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw8 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw9},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 15
execute as @a[tag=tp,hasitem={item=zj:zjqw9},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw9 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw10},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 16
execute as @a[tag=tp,hasitem={item=zj:zjqw10},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw10 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw11},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 17
execute as @a[tag=tp,hasitem={item=zj:zjqw11},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw11 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw12},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 18
execute as @a[tag=tp,hasitem={item=zj:zjqw12},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw12 0 1

execute as @a[tag=tp,hasitem={item=zj:zjqw13},scores={dj=5}] if score @s jy >= @s jy2 run scoreboard players set @s tdqw 19
execute as @a[tag=tp,hasitem={item=zj:zjqw13},scores={dj=5}] if score @s jy >= @s jy2 run clear @s zj:zjqw13 0 1






execute  as @a[tag=tp,scores={dj=1}] if score @s jy >= @s jy2 run tellraw @a {"rawtext":[{"text":"§3§l修士 §l§6"},{"selector":"@s"},{"text":"§l§f洗去凡人§0瘴气§f，突破到练气初期，从此§4仙§3凡§f两立"}]}
execute  as @a[tag=tp,scores={dj=2}] if score @s jy >= @s jy2 run tellraw @a {"rawtext":[{"text":"§3§l修士 §l§6"},{"selector":"@s"},{"text":"§l§f吸天地之灵，突破到练气中期"}]}
execute  as @a[tag=tp,scores={dj=3}] if score @s jy >= @s jy2 run tellraw @a {"rawtext":[{"text":"§3§l修士 §l§6"},{"selector":"@s"},{"text":"§l§f吸天地之灵，突破到练气后期"}]}
execute  as @a[tag=tp,scores={dj=4}] if score @s jy >= @s jy2 run tellraw @a {"rawtext":[{"text":"§3§l修士 §l§6"},{"selector":"@s"},{"text":"§l§f吸天地之灵，突破到练气圆满，即将展望筑基大道"}]}
execute  as @a[tag=tp,scores={dj=5,tdqw=1..}] if score @s jy >= @s jy2 run tellraw @a {"rawtext":[{"text":"§3§l修士 §l§6"},{"selector":"@s"},{"text":"§l§f假天地之奇，"},{"translate":"%%7","with":{"rawtext":[{"selector":"@s[scores={tdqw=..1}]"},{"selector":"@a[scores={tdqw=..2}]"},{"selector":"@a[scores={tdqw=..3}]"},{"selector":"@a[scores={tdqw=..4}]"},{"selector":"@a[scores={tdqw=..5}]"},{"selector":"@a[scores={tdqw=..6}]"},{"text":"奇物§a§l【虬龙枝】§r§f成就道基"},{"text":"奇物§a§l【锈剑道玄】§r§f成就道基"},{"text":"奇物§a§l【天煞剑意】§r§f成就道基"},{"text":"奇物§a§l【附魔金苹果】§r§f成就道基"},{"text":"奇物§a§l【不眠瞳】§r§f成就道基"},{"test":"奇物§a§l【沧海珠】§r§f成就道基"}]}},{"text":"，突破到筑基初期!"}]}
execute  as @a[tag=tp,scores={dj=6}] if score @s jy >= @s jy2 run tellraw @a {"rawtext":[{"text":"§3§l修士 §l§6"},{"selector":"@s"},{"text":"§l§f假天地之奇，突破到筑基中期"}]}
execute  as @a[tag=tp,scores={dj=7}] if score @s jy >= @s jy2 run tellraw @a {"rawtext":[{"text":"§3§l修士 §l§6"},{"selector":"@s"},{"text":"§l§f假天地之奇，突破到筑基后期"}]}
execute  as @a[tag=tp,scores={dj=8}] if score @s jy >= @s jy2 run tellraw @a {"rawtext":[{"text":"§3§l修士 §l§6"},{"selector":"@s"},{"text":"§l§f假天地之奇，突破到筑基圆满，即将展望金丹大道!!"}]}
execute  as @a[tag=tp] if score @s jy >= @s jy2 run scoreboard players operation @s "jy" -= @s "jy2"
tag @a[tag=tp] add "属性校准"
# 物品声明的功法由 SAPI 在校准完成后重新叠加。先退回原来已经应用的部分。
execute as @a[tag="属性校准"] run function gfrs_reset
# 下面是境界基础属性表；只对带“属性校准”的玩家写入，最后统一移除标签。
# 每个境界都会完整重写 atk/hp2/ll2/hx/hl/bj/bs/sb/fy/zs/jy2，避免旧境界残留数值。
#dj=1属性 生命上限(hp2)= 300  蓝量上限(ll2)=150 真伤(zs)=1 回血(hx)=2
#dj=1属性 回蓝(hl)=0 暴击(bj)=2 暴击伤害加成(bs)=10 闪避(sb)=1
#dj=1属性 攻击(atk)=3 防御(fy)=2
#练气初期 
scoreboard players set @a[tag="属性校准",scores={dj=1}] atk 7
scoreboard players set @a[tag="属性校准",scores={dj=1}] hp2 150
scoreboard players set @a[tag="属性校准",scores={dj=1}] ll2 150
scoreboard players set @a[tag="属性校准",scores={dj=1}] hl 1
scoreboard players set @a[tag="属性校准",scores={dj=1}] hx 2
scoreboard players set @a[tag="属性校准",scores={dj=1}] bj 2
scoreboard players set @a[tag="属性校准",scores={dj=1}] bs 10
scoreboard players set @a[tag="属性校准",scores={dj=1}] sb 1
scoreboard players set @a[tag="属性校准",scores={dj=1}] fy 2
scoreboard players set @a[tag="属性校准",scores={dj=1}] zs 1
scoreboard players set @a[tag="属性校准",scores={dj=1}] jy2 150
#练气中期
scoreboard players set @a[tag="属性校准", scores={dj=2}] atk 12
scoreboard players set @a[tag="属性校准",scores={dj=2}] hp2 250
scoreboard players set @a[tag="属性校准",scores={dj=2}] ll2 165
scoreboard players set @a[tag="属性校准",scores={dj=2}] hx 2
scoreboard players set @a[tag="属性校准",scores={dj=2}] hl 1
scoreboard players set @a[tag="属性校准",scores={dj=2}] bj 2
scoreboard players set @a[tag="属性校准",scores={dj=2}] bs 15
scoreboard players set @a[tag="属性校准",scores={dj=2}] sb 1
scoreboard players set @a[tag="属性校准",scores={dj=2}] fy 3
scoreboard players set @a[tag="属性校准",scores={dj=2}] zs 1
scoreboard players set @a[tag="属性校准",scores={dj=2}] jy2 200
#练气后期
scoreboard players set @a[tag="属性校准", scores={dj=3}] atk 17
scoreboard players set @a[tag="属性校准",scores={dj=3}] hp2 350
scoreboard players set @a[tag="属性校准",scores={dj=3}] ll2 225
scoreboard players set @a[tag="属性校准",scores={dj=3}] hx 3
scoreboard players set @a[tag="属性校准",scores={dj=3}] hl 2
scoreboard players set @a[tag="属性校准",scores={dj=3}] bj 3
scoreboard players set @a[tag="属性校准",scores={dj=3}] bs 20
scoreboard players set @a[tag="属性校准",scores={dj=3}] sb 1
scoreboard players set @a[tag="属性校准",scores={dj=3}] fy 5
scoreboard players set @a[tag="属性校准",scores={dj=3}] zs 1
scoreboard players set @a[tag="属性校准",scores={dj=3}] jy2 600
#练气圆满
scoreboard players set @a[tag="属性校准", scores={dj=4}] atk 23
scoreboard players set @a[tag="属性校准",scores={dj=4}] hp2 450
scoreboard players set @a[tag="属性校准",scores={dj=4}] ll2 300
scoreboard players set @a[tag="属性校准",scores={dj=4}] hx 4
scoreboard players set @a[tag="属性校准",scores={dj=4}] hl 2
scoreboard players set @a[tag="属性校准",scores={dj=4}] bj 3
scoreboard players set @a[tag="属性校准",scores={dj=4}] bs 25
scoreboard players set @a[tag="属性校准",scores={dj=4}] sb 1
scoreboard players set @a[tag="属性校准",scores={dj=4}] fy 8
scoreboard players set @a[tag="属性校准",scores={dj=4}] zs 1
scoreboard players set @a[tag="属性校准",scores={dj=4}] jy2 2000




#筑基初期-要筑基奇物
scoreboard players set @a[tag="属性校准",scores={dj=5}] atk 70
scoreboard players set @a[tag="属性校准",scores={dj=5}] hp2 1000
scoreboard players set @a[tag="属性校准",scores={dj=5}] ll2 800
scoreboard players set @a[tag="属性校准",scores={dj=5}] hx 15
scoreboard players set @a[tag="属性校准",scores={dj=5}] hl 3
scoreboard players set @a[tag="属性校准",scores={dj=5}] bj 3
scoreboard players set @a[tag="属性校准",scores={dj=5}] bs 30
scoreboard players set @a[tag="属性校准",scores={dj=5}] sb 1
scoreboard players set @a[tag="属性校准",scores={dj=5}] fy 20
scoreboard players set @a[tag="属性校准",scores={dj=5}] zs 1
scoreboard players set @a[tag="属性校准",scores={dj=5}] jy2 2500
##筑基中期
scoreboard players set @a[tag="属性校准", scores={dj=6}] atk 105
scoreboard players set @a[tag="属性校准",scores={dj=6}] hp2 1500
scoreboard players set @a[tag="属性校准",scores={dj=6}] ll2 1000
scoreboard players set @a[tag="属性校准",scores={dj=6}] hx 20
scoreboard players set @a[tag="属性校准",scores={dj=6}] hl 4
scoreboard players set @a[tag="属性校准",scores={dj=6}] bj 4
scoreboard players set @a[tag="属性校准",scores={dj=6}] bs 35
scoreboard players set @a[tag="属性校准",scores={dj=6}] sb 1
scoreboard players set @a[tag="属性校准",scores={dj=6}] fy 30
scoreboard players set @a[tag="属性校准",scores={dj=6}] zs 1
scoreboard players set @a[tag="属性校准",scores={dj=6}] jy2 3800
##筑基后期
scoreboard players set @a[tag="属性校准", scores={dj=7}] atk 140
scoreboard players set @a[tag="属性校准",scores={dj=7}] hp2 2000
scoreboard players set @a[tag="属性校准",scores={dj=7}] ll2 1200
scoreboard players set @a[tag="属性校准",scores={dj=7}] hx 30
scoreboard players set @a[tag="属性校准",scores={dj=7}] hl 5
scoreboard players set @a[tag="属性校准",scores={dj=7}] bj 4
scoreboard players set @a[tag="属性校准",scores={dj=7}] bs 39
scoreboard players set @a[tag="属性校准",scores={dj=7}] sb 2
scoreboard players set @a[tag="属性校准",scores={dj=7}] fy 40
scoreboard players set @a[tag="属性校准",scores={dj=7}] zs 1
scoreboard players set @a[tag="属性校准",scores={dj=7}] jy2 6800
##筑基圆满
scoreboard players set @a[tag="属性校准",scores={dj=8}] atk 175
scoreboard players set @a[tag="属性校准",scores={dj=8}] hp2 2500
scoreboard players set @a[tag="属性校准",scores={dj=8}] ll2 1400
scoreboard players set @a[tag="属性校准",scores={dj=8}] hx 40
scoreboard players set @a[tag="属性校准",scores={dj=8}] hl 6
scoreboard players set @a[tag="属性校准",scores={dj=8}] bj 4
scoreboard players set @a[tag="属性校准",scores={dj=8}] bs 44
scoreboard players set @a[tag="属性校准",scores={dj=8}] sb 2
scoreboard players set @a[tag="属性校准",scores={dj=8}] fy 50
scoreboard players set @a[tag="属性校准",scores={dj=8}] zs 1
scoreboard players set @a[tag="属性校准",scores={dj=8}] jy2 12000

#金丹初期-要金丹及以上功法
scoreboard players set @a[tag="属性校准", scores={dj=9}] atk 100
scoreboard players set @a[tag="属性校准",scores={dj=9}] hp2 3500
scoreboard players set @a[tag="属性校准",scores={dj=9}] ll2 1000
scoreboard players set @a[tag="属性校准",scores={dj=9}] hx 20
scoreboard players set @a[tag="属性校准",scores={dj=9}] hl 10
scoreboard players set @a[tag="属性校准",scores={dj=9}] bj 5
scoreboard players set @a[tag="属性校准",scores={dj=9}] bs 60
scoreboard players set @a[tag="属性校准",scores={dj=9}] sb 2
scoreboard players set @a[tag="属性校准",scores={dj=9}] fy 30
scoreboard players set @a[tag="属性校准",scores={dj=9}] zs 1
scoreboard players set @a[tag="属性校准",scores={dj=9}] jy2 7500
#元婴 需要洞天
#化神 需要天之髓
#合道 需要天地之魄
#长生 需要逆转天地之理

#筑基奇物 
# tdqw 提供永久额外属性；筑基后每次属性校准都会重新叠加。
# 这里用 add/set 叠加到基础属性上，所以必须放在境界基础属性表之后。
#虬龙枝
scoreboard players add @a[tag="属性校准", scores={tdqw=1}] hp2 500
scoreboard players add @a[tag="属性校准", scores={tdqw=1}] ll2 100
scoreboard players add @a[tag="属性校准", scores={tdqw=1}] hx 20
scoreboard players add @a[tag="属性校准", scores={tdqw=1}] hl 10
#锈剑道玄
scoreboard players add @a[tag="属性校准", scores={tdqw=2}] fy 20
scoreboard players add @a[tag="属性校准", scores={tdqw=2}] atk 20
scoreboard players set @a[tag="属性校准", scores={tdqw=2}] xx 10
#天煞剑意
scoreboard players add @a[tag="属性校准", scores={tdqw=3}] hp2 -100
scoreboard players add @a[tag="属性校准", scores={tdqw=3}] ll2 -100
scoreboard players add @a[tag="属性校准", scores={tdqw=3}] hx -5
scoreboard players add @a[tag="属性校准", scores={tdqw=3}] hl -1
scoreboard players add @a[tag="属性校准", scores={tdqw=3}] atk 100
scoreboard players add @a[tag="属性校准", scores={tdqw=3}] bj 20
scoreboard players add @a[tag="属性校准", scores={tdqw=3}] bs 99
#附魔金苹果
scoreboard players add @a[tag="属性校准", scores={tdqw=4}] hp2 100
scoreboard players add @a[tag="属性校准", scores={tdqw=4}] ll2 100
scoreboard players add @a[tag="属性校准", scores={tdqw=4}] hx 30
scoreboard players add @a[tag="属性校准", scores={tdqw=4}] hl 15
scoreboard players add @a[tag="属性校准", scores={tdqw=4}] fy 30
#不眠瞳
scoreboard players add @a[tag="属性校准", scores={tdqw=5}] hp2 500
scoreboard players add @a[tag="属性校准", scores={tdqw=5}] ll2 300
scoreboard players add @a[tag="属性校准", scores={tdqw=5}] hl 25
#沧海珠
scoreboard players add @a[tag="属性校准", scores={tdqw=6}] ll2 1333
#青藤心露
scoreboard players add @a[tag="属性校准", scores={tdqw=7}] hp2 600
scoreboard players add @a[tag="属性校准", scores={tdqw=7}] hx 50
#血眼
scoreboard players add @a[tag="属性校准", scores={tdqw=8}] hp2 666
scoreboard players add @a[tag="属性校准", scores={tdqw=8}] atk 66
scoreboard players add @a[tag="属性校准", scores={tdqw=8}] xx 6
#苹果
scoreboard players add @a[tag="属性校准", scores={tdqw=9}] hp2 1110
scoreboard players add @a[tag="属性校准", scores={tdqw=9}] fy 11
scoreboard players add @a[tag="属性校准", scores={tdqw=9}] hx 11
scoreboard players add @a[tag="属性校准", scores={tdqw=9}] hl 11
scoreboard players add @a[tag="属性校准", scores={tdqw=9}] hx 1
#飘零梅（原hx100/zs50过高，下调回血与特殊属性）
scoreboard players add @a[tag="属性校准", scores={tdqw=11}] hp2 -300
scoreboard players add @a[tag="属性校准", scores={tdqw=11}] bs 70
scoreboard players add @a[tag="属性校准", scores={tdqw=11}] hx 10
scoreboard players add @a[tag="属性校准", scores={tdqw=11}] zs 20

#烬海遗骨（原hp2 700/zs90超标，下调生命与特殊属性，保留防御惩罚）
scoreboard players add @a[tag="属性校准", scores={tdqw=12}] hp2 400
scoreboard players add @a[tag="属性校准", scores={tdqw=12}] zs 40
scoreboard players add @a[tag="属性校准", scores={tdqw=12}] bj 15
scoreboard players add @a[tag="属性校准", scores={tdqw=12}] fy -25

#无相天章（原ll2 600/hl60/sb5过强，大幅下调灵力与特殊机制，保留攻击惩罚）
scoreboard players add @a[tag="属性校准", scores={tdqw=13}] ll2 300
scoreboard players add @a[tag="属性校准", scores={tdqw=13}] hl 15
scoreboard players add @a[tag="属性校准", scores={tdqw=13}] sb 5
scoreboard players add @a[tag="属性校准", scores={tdqw=13}] atk -20

#赤曜古藤（原hx80/xx15偏高，下调回血与吸血，保留生命惩罚）
scoreboard players add @a[tag="属性校准", scores={tdqw=14}] atk 30
scoreboard players add @a[tag="属性校准", scores={tdqw=14}] hx 25
scoreboard players add @a[tag="属性校准", scores={tdqw=14}] xx 10
scoreboard players add @a[tag="属性校准", scores={tdqw=14}] hp2 -400

#听潮玉简（原hp2 300/ll2 200略高，小幅下调双资源）
scoreboard players add @a[tag="属性校准", scores={tdqw=15}] hp2 650
scoreboard players add @a[tag="属性校准", scores={tdqw=15}] ll2 120
scoreboard players add @a[tag="属性校准", scores={tdqw=15}] hl 10

#山川百脉阵图（原ll2 500/hl50严重超标，大幅下调灵力相关属性）
scoreboard players add @a[tag="属性校准", scores={tdqw=16}] fy 10
scoreboard players add @a[tag="属性校准", scores={tdqw=16}] ll2 200
scoreboard players add @a[tag="属性校准", scores={tdqw=16}] hl 20

#烈炎羽（原bs66过高，下调爆发属性，保留生命惩罚）
scoreboard players add @a[tag="属性校准", scores={tdqw=17}] atk 91
scoreboard players add @a[tag="属性校准", scores={tdqw=17}] zs 10
scoreboard players add @a[tag="属性校准", scores={tdqw=17}] bs 30
scoreboard players add @a[tag="属性校准", scores={tdqw=17}] hp2 -400

#行云碑（原hp2 800/fy100双高，下调生命与防御）
scoreboard players add @a[tag="属性校准", scores={tdqw=18}] hp2 450
scoreboard players add @a[tag="属性校准", scores={tdqw=18}] fy 75

#灵怒火（原bj50偏高，下调暴击相关属性，保留防御惩罚）
scoreboard players add @a[tag="属性校准", scores={tdqw=19}] atk 60
scoreboard players add @a[tag="属性校准", scores={tdqw=19}] hx -5
scoreboard players add @a[tag="属性校准", scores={tdqw=19}] bj 35
scoreboard players add @a[tag="属性校准", scores={tdqw=19}] bs 50
scoreboard players add @a[tag="属性校准", scores={tdqw=19}] fy -30



execute if entity @a[scores={tdqw=5}] as @a[scores={tdqw=8}]  run effect @s night_vision  infinite 0 true
execute if entity @a[scores={tdqw=5}] as @a[scores={tdqw=5}]  run effect @s night_vision  infinite 0 true
execute if entity @a[scores={tdqw=5}] as @a[scores={tdqw=5}]  run effect @s speed infinite 1 true 

execute if entity @a[tag="属性校准"] run tag @a[tag="属性校准"] remove "属性校准"
tag @a[tag=tp] remove tp
scoreboard players set @a[tag=!tpsj,scores={tpzt=2..}] tpzt 0 
