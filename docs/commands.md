# 命令参考

[返回文档索引](README.md)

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

## 注册装备与调整数值

| 游戏内命令 | 用途 |
|---|---|
| `/gold:bugwq` | 管理员打开武器编辑器，注册物品或修改 11 项武器属性 |
| `/gold:bugfj` | 管理员打开防具编辑器，注册可穿戴物品或修改 11 项防具属性 |

打开表单后，确认预填的物品 ID 或输入另一个已加载的 ID。填写并保存后，属性立即写入当前世界的装备计分板。 [表单用法](equipment.md#游戏内图形编辑)

`/scriptevent` 和原版 `/scoreboard` 命令使用游戏的管理员权限。注册命令的 JSON 可填 11 项属性初值。调整现有装备时直接修改计分，不用重新注册。下面的 `demo:spirit_chestplate` 要替换成已加载的可穿戴物品 ID。 [脚本事件权限](https://learn.microsoft.com/en-us/minecraft/creator/commands/commands/scriptevent?view=minecraft-bedrock-stable) · [属性字段与选项](equipment.md)

```mcfunction
/scriptevent gold:register_weapon {"item":"minecraft:stick","type":18,"name":"木灵剑","display":"minecraft:iron_sword","cooldown":8,"defaultAttack":35}
/scriptevent gold:register_armor {"item":"demo:spirit_chestplate","type":20,"name":"灵甲","defaultDefense":18,"defaultHealth":80}
/scoreboard players set wq18 wqatk 45
/scoreboard players set fj20 wqfy 25
/scoreboard players set fj20 wqmb 12
/scoreboard players list wq18
/scoreboard players list fj20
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
