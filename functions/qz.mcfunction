# 地图初始化：设置游戏规则，声明计分项并写入运算常量。
# 脚本加载时也会创建玩家数值和派生属性。此函数不清空玩家分数。

gamerule commandblockoutput false
gamerule mobgriefing false
gamerule keepinventory true
gamerule doweathercycle false
gamerule tntexplodes false
gamerule showbordereffect false
gamerule showcoordinates true
gamerule respawnblocksexplode false
gamerule randomtickspeed 0

# 玩家数值，可从命令方块直接修改。编号由脚本分配。
scoreboard objectives add uuid dummy
scoreboard objectives add dj dummy
scoreboard objectives add jy dummy
scoreboard objectives add zq dummy
scoreboard objectives add day dummy
scoreboard objectives add ls dummy
scoreboard objectives add yj dummy
scoreboard objectives add hp dummy
scoreboard objectives add ll dummy
scoreboard objectives add shxs dummy
scoreboard objectives add tdqw dummy
scoreboard objectives add gf dummy
scoreboard objectives add gftime dummy
scoreboard objectives add wqjx dummy
scoreboard objectives add jq dummy
scoreboard objectives add jqa dummy

# 永久攻击加成，在功法加成前计入基础攻击。
scoreboard objectives add atk_plus dummy

# 基础属性，由脚本计算。hp2 和 ll2 为装备加成前的生命和灵力上限。
scoreboard objectives add hp2 dummy
scoreboard objectives add ll2 dummy
scoreboard objectives add atk dummy
scoreboard objectives add fy dummy
scoreboard objectives add hx dummy
scoreboard objectives add hl dummy
scoreboard objectives add xx dummy
scoreboard objectives add bj dummy
scoreboard objectives add bs dummy
scoreboard objectives add mb dummy
scoreboard objectives add bsjm dummy
scoreboard objectives add sb dummy
scoreboard objectives add mz dummy
scoreboard objectives add zs dummy
scoreboard objectives add atkjm dummy
scoreboard objectives add xy dummy

# 最终属性，包含装备和临时加成。mb 为免暴率，bsjm 为暴击伤害减免。
scoreboard objectives add hp2hp2 dummy
scoreboard objectives add ll2ll2 dummy
scoreboard objectives add atkatk dummy
scoreboard objectives add fyfy dummy
scoreboard objectives add hxhx dummy
scoreboard objectives add hlhl dummy
scoreboard objectives add xxxx dummy
scoreboard objectives add bjbj dummy
scoreboard objectives add bsbs dummy
scoreboard objectives add mbmb dummy
scoreboard objectives add bsjmbsjm dummy
scoreboard objectives add sbsb dummy
scoreboard objectives add mzmz dummy
scoreboard objectives add zszs dummy

# 脚本输出：突破所需修为、武器类型、已完成任务数、当前主线编号。
scoreboard objectives add jy2 dummy
scoreboard objectives add wqlx dummy
scoreboard objectives add rw dummy
scoreboard objectives add rwa dummy

# 地图轮询与采药点（xh、jqnpc、ld/cyy、ld/cyy1）。
scoreboard objectives add tick dummy
scoreboard objectives add cd dummy
scoreboard objectives add xqcd dummy
scoreboard objectives add x dummy
scoreboard objectives add z dummy
scoreboard objectives add gwrand dummy

# 旧版交易、每日任务和数值变化提示（sdgm、cs、day、bhsx、dy）。
scoreboard objectives add gm dummy
scoreboard objectives add cs dummy
scoreboard objectives add rw2 dummy
scoreboard objectives add ls1 dummy
scoreboard objectives add xw1 dummy
scoreboard objectives add lsa dummy
scoreboard objectives add xwa dummy
scoreboard objectives add yja dummy

# 旧版面板（xqcd）读取的战斗数据、临时加成及剩余时间。
scoreboard objectives add ticka dummy
scoreboard objectives add sjshxs dummy
scoreboard objectives add xxxs dummy
scoreboard objectives add kshx dummy
scoreboard objectives add kshxt dummy
scoreboard objectives add kshl dummy
scoreboard objectives add kshlt dummy
scoreboard objectives add ksfy dummy
scoreboard objectives add ksfyt dummy
scoreboard objectives add ksatk dummy
scoreboard objectives add ksatkt dummy

# 旧版突破与雷劫（djsx、tpsj、xqcd）。
scoreboard objectives add tpzt dummy
scoreboard objectives add tp dummy
scoreboard objectives add tptime dummy
scoreboard objectives add tpqd dummy
scoreboard objectives add tpph dummy
scoreboard objectives add tprand dummy
scoreboard objectives add tptick dummy
scoreboard objectives add tpsh dummy
scoreboard objectives add sskx dummy

# 旧版功法校准（gfrs_reset）。
scoreboard objectives add hp2gf dummy
scoreboard objectives add ll2gf dummy
scoreboard objectives add atkgf dummy
scoreboard objectives add fygf dummy
scoreboard objectives add hxgf dummy
scoreboard objectives add hlgf dummy
scoreboard objectives add xxgf dummy
scoreboard objectives add bjgf dummy
scoreboard objectives add bsgf dummy
scoreboard objectives add mbgf dummy
scoreboard objectives add bsjmgf dummy
scoreboard objectives add sbgf dummy
scoreboard objectives add mzgf dummy
scoreboard objectives add zsgf dummy
scoreboard objectives add xygf dummy

# 旧版属性计算和每日调度（sxjs、day）。
scoreboard objectives add tempa dummy
scoreboard objectives add zsa dummy
scoreboard objectives add hxa dummy
scoreboard objectives add hla dummy

# 旧函数 bhsx、dy、tpsj 运算用的常量。
scoreboard objectives add sum dummy
scoreboard players set "-1" sum -1
scoreboard players set "2" sum 2
scoreboard players set "5" sum 5
scoreboard players set "10" sum 10
