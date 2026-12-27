# 命令参考

[返回文档索引](README.md)

## 任务管理

OP 使用 `/gold:bugrw` 或 `/gold:editor` → 任务编辑器。参见[主线配置、支线发布与指令方块](quests.md)。恢复属性快照不会回滚任务，`rw`、`rwa` 由实际任务进度重新同步。

## 自定义合成

OP 使用 `/gold:craft` 登记合成台、编辑配方和品质、预览动画及查看批次。[搭建与验收](crafting.md)

OP 手持有可编辑属性的物品，输入 `/gold:quality` 打开[品质更改器](crafting.md#手持物品品质更改器)。可直接修改整组物品的基础属性、设置品质或恢复原件。

## 玩家进度与修复

方括号表示可选参数。这些命令从游戏聊天栏或服务器控制台使用。游戏聊天栏使用前导 `/`，控制台要指定一名在线玩家。

| 命令 | 用法 |
|---|---|
| `/gold:bughf [玩家]` | 默认修复自己。按剧情分数补发缺失护照，触发属性校准并打开属性面板 |
| `/gold:bugshuju save [玩家]` | 保存一份进度快照，替换上次保存 |
| `/gold:bugshuju load [玩家]` | 恢复最近一次快照并触发属性校准 |
| `/gold:bugsee [玩家] [cur\|hold]` | 管理员只读查看。默认 `cur`，也可以用 `hold` 查看已保存快照 |

`bughf` 和 `bugshuju` 允许普通玩家对自己使用。操作别的玩家需要管理员权限。`bugsee` 只允许管理员或服务器控制台使用。玩家参数只能选中一名在线玩家。 [命令权限与参数](../scripts/commands.js)

```mcfunction
/gold:bughf
/gold:bugshuju save
/gold:bugshuju load
/gold:bugsee @s cur
/gold:bugsee @s hold
/gold:bugsee "玩家名" hold
```

### 快照保存哪些数据

快照保存在玩家的 `gold:bugshuju` 动态属性中，随世界持久化。每人保留最近一次保存。字段没有分数时会被省略，读取时显示「未记录」。

| 类别 | 字段 |
|---|---|
| 修炼 | `dj` 境界、`jy` 修为、`gf` 功法、`day` 修道天数 |
| 剧情与任务 | `jq`、`jqa`、`rw`、`rwa` |
| 货币与身份 | `ls` 灵石、`yj` 耀金、`uuid` 玩家编号 |
| 奇物与道基 | `tdqw`、`tdqw2`、`tdqw3`、`tdqw4` |

进度以 JSON 字符串保存在世界存档的玩家动态属性里。背包、末影箱、装备和位置需要靠世界备份保留。恢复会用保存值覆盖快照记录的字段。 [保存和恢复实现](../scripts/commands.js)

## 玩法定义编辑器

| 游戏内命令 | 用途 |
|---|---|
| `/gold:editor` | 打开统一编辑器，选择功法、武器、防具或怪物 |
| `/gold:buggf` | 直接打开功法列表 |
| `/gold:bugwq` | 直接打开武器列表 |
| `/gold:bugfj` | 直接打开防具列表 |
| `/gold:buggw` | 直接打开怪物列表 |

OP 从游戏聊天栏打开。每个列表都可以查看已有定义、修改、添加和删除。修改和删除记录保存在当前世界，重进地图后仍然生效。要恢复已删除的内置功法或装备，选择添加并输入原物品 ID，表单会带入默认配置。

功法编号用于关联玩家进度，新建时填写。删除功法会让该定义停止生效，玩家原来的功法编号仍在档案中。用同一物品和编号重新添加可恢复关联。

怪物列表读取当前世界已保存的定义。添加时需填写最大生命、攻击、防御和每秒回血。可以从准星读取名字，也可填写完整名称，包含颜色代码。属性在怪物下次初始化时生效，掉落表在下次修仙战斗击杀时生效。掉落页可填写物品 ID、概率和数量区间。各条目独立抽签，概率为 `0–100%`，数量为 `1–255`，最小值和最大值相同即为固定数量。

「战斗属性」可设置命中率、暴击率、暴击加成、真伤、吸血率、闪避率、免暴率、爆伤减免、减伤率和初始护盾。百分比直接填写整数，例如 `25` 表示 `25%`。初始护盾会在受击时消耗，吸血回复最多到怪物的生命上限。旧定义读取这些字段时默认为 `0`。

`/scriptevent` 也可用 JSON 注册武器和防具。示例里的 `demo:spirit_chestplate` 要替换成已加载的防具 ID。 [脚本事件权限](https://learn.microsoft.com/en-us/minecraft/creator/commands/commands/scriptevent?view=minecraft-bedrock-stable)

```mcfunction
/scriptevent gold:register_weapon {"item":"minecraft:stick","type":18,"name":"木灵剑","display":"minecraft:iron_sword","cooldown":8,"defaultAttack":35}
/scriptevent gold:register_armor {"item":"demo:spirit_chestplate","type":20,"name":"灵甲","defaultDefense":18,"defaultHealth":80}
```

## 生成物品掉落物

开启作弊后，只有 OP 玩家能在游戏聊天栏用 `/scriptevent gold:drop <物品ID> [数量]` 在自己脚边生成可拾取的掉落物。数量默认 `1`，范围为 `1–255`，超过单组容量时会拆组。原版物品可省略 `minecraft:`，自定义物品使用完整 ID。

```mcfunction
/scriptevent gold:drop minecraft:diamond 3
/scriptevent gold:drop gw:sj_1
```

## 初始化与调试

| 命令 | 用途 |
|---|---|
| `/function qz` | 初始化基础计分板和世界规则，详见 [安装说明](setup.md) |
| `/scoreboard players list @s` | 查看自己已有的计分板值 |
| `/scoreboard players set @s xqcd 1` | 打开属性总览 |
| `/scoreboard players set @s xqcd 2` | 打开战斗面板 |
| `/scoreboard players set @s xqcd 4` | 打开修仙状态面板 |

`gold:death`、`gold:trial_damage`、`gold:storm_strike`、`gold:clear_story_arrows` 和 `gold:gf_tick` 是函数与脚本之间的内部事件。日常管理使用上面的公开命令。 [内部事件实现](../scripts/main.js)
