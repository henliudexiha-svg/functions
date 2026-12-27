# 安装与加载验证

[返回文档索引](README.md)

## 版本与文件

- 使用 Minecraft 基岩版 `1.21.130` 和稳定 SAPI `@minecraft/server` `2.4.0`。本包的脚本入口是 `scripts/main.js`，包版本是 `0.0.2`。这些脚本功能使用稳定接口，无需开启 Beta APIs。 [本包 manifest](../manifest.json) · [1.21.130 创作者更新说明](https://learn.microsoft.com/en-us/minecraft/creator/documents/update1.21.130?view=minecraft-bedrock-stable)
- 把带有 `manifest.json`、`scripts/`、`functions/` 和 `items/` 的目录作为行为包安装，再在目标世界的「行为包」里激活它。专用服务器可以把包放在 `behavior_packs/`，并加载已启用该包的目标世界。 [基岩版专用服务器安装文档](https://learn.microsoft.com/en-us/minecraft/creator/documents/bedrockserver/getting-started?view=minecraft-bedrock-stable)
- `manifest.json` 声明了配套资源包依赖，UUID 为 `5ba17fa2-8460-438d-ba46-82eb57aa010d`，版本为 `0.0.1`。安装时一起保留这份资源包。地图剧情还依赖对应地图的坐标、NPC 和结构。在空白世界可用玩法定义编辑器配置测试怪物和掉落。 [包依赖](../manifest.json) · [编辑器命令](commands.md#玩法定义编辑器)

## 初始化新世界

加载世界时脚本会自动创建玩家数值和派生属性的计分项。首次进服会初始化个人分数。只测试修仙玩法可以直接进入世界。菜单和 HUD 仍需剧情发放「初始化」标签。

旧世界升级前请备份世界。玩家首次加载时，旧档 `gold:profile_v2` 已保存的数值优先于旧计分板镜像，缺失字段沿用已有分数。迁移后这些数值只保存在计分板，删除计分项会丢失对应进度。任务明细、功法和奇物的品质数据、丹药效果及合成记录继续使用动态属性。

| 用途 | 计分项 |
|---|---|
| 当前生命、灵力、护盾 | `hp`、`ll`、`shxs` |
| 境界、修为、瘴气、修道天数 | `dj`、`jy`、`zq`、`day` |
| 灵石、耀金、永久攻击加成 | `ls`、`yj`、`atk_plus` |
| 奇物、功法、领悟剩余时间、缴械时间 | `tdqw`、`gf`、`gftime`、`wqjx` |
| 玩家编号、剧情进度和目标 | `uuid`、`jq`、`jqa` |

命令方块可直接给最近玩家增加 100 灵石和 10 点永久攻击。使用脉冲模式各执行一次。

```mcfunction
scoreboard players add @p ls 100
scoreboard players add @p atk_plus 10
```

每 5 tick 刷新派生属性。`atk_plus` 在功法计算前加入基础攻击。`atk`、`atkatk`、`hp2`、`hp2hp2`、`jy2` 和 `wqlx` 是计算结果，直接修改会被覆盖。生命上限 `hp2` 包括境界、奇物、永久修正和功法，`hp2hp2` 还包括装备。上限升高不会自动回血，降低时会截断超出的血量。在线时将 `hp` 设为 0 会触发死亡结算。

`/function qz` 仍用于旧地图的计时器、常量和游戏规则，会开启死亡保留物品、关闭部分爆炸和天气循环，并把随机刻速度设为 0。按地图需求执行。[世界初始化](../functions/qz.mcfunction) · [玩家计分项](../scripts/data/player-scores.js)

`/function xwj` 会重置在线玩家的基础属性和多项进度。日常检查加载、校准单个玩家和保留进度时，用对应的管理命令。 [玩家重置函数](../functions/xwj.mcfunction) · [管理命令](commands.md)

## 在游戏里确认 SAPI 已加载

从管理员聊天栏执行：

```mcfunction
/gold:bugsee @s cur
/scoreboard players list @s
```

第一条显示当前档案。第二条查看自己的分数。修改 `ls` 后可直接核对档案中的灵石，修改 `atk_plus` 后等一次属性刷新再核对 `atk` 和 `atkatk`。

| 现象 | 检查项 |
|---|---|
| 找不到 `/gold:bugsee` | 确认行为包已激活、版本匹配、当前账号有管理员权限 |
| 命令能用，`hp` 或 `atk` 缺失 | 确认基础计分板已初始化，并让测试参与者有正数 `hp` |
| 物品图标、声音或结构缺失 | 检查配套资源包、相关地图素材及内容日志 |
| 出现武器或防具注册失败 | 检查物品 ID、编号冲突、`default*` 是否为整数，并看日志中的具体原因 |

客户端可在「设置 → 创作者」打开内容日志。专用服务器可在 `server.properties` 里启用 `content-log-file-enabled=true`。 [官方脚本调试文档](https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/debugging-scripts) · [服务器属性说明](https://learn.microsoft.com/en-us/minecraft/creator/documents/bedrockserver/server-properties)
