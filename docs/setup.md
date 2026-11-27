# 安装与加载验证

[返回文档索引](README.md)

## 版本与文件

- 使用 Minecraft 基岩版 `1.21.130` 和稳定 SAPI `@minecraft/server` `2.4.0`。本包的脚本入口是 `scripts/main.js`，包版本是 `0.0.2`。这些脚本功能使用稳定接口，无需开启 Beta APIs。 [本包 manifest](../manifest.json) · [1.21.130 创作者更新说明](https://learn.microsoft.com/en-us/minecraft/creator/documents/update1.21.130?view=minecraft-bedrock-stable)
- 把带有 `manifest.json`、`scripts/`、`functions/` 和 `items/` 的目录作为行为包安装，再在目标世界的「行为包」里激活它。专用服务器可以把包放在 `behavior_packs/`，并加载已启用该包的目标世界。 [基岩版专用服务器安装文档](https://learn.microsoft.com/en-us/minecraft/creator/documents/bedrockserver/getting-started?view=minecraft-bedrock-stable)
- `manifest.json` 声明了配套资源包依赖，UUID 为 `5ba17fa2-8460-438d-ba46-82eb57aa010d`，版本为 `0.0.1`。安装时一起保留这份资源包。地图剧情还有坐标、NPC 和结构依赖，例如部分怪物掉落会执行 `structure load`。在空白世界可以测战斗，完整任务需要对应地图内容。 [包依赖](../manifest.json) · [怪物和掉落函数](../functions/gw.mcfunction)

## 初始化新世界

用管理员在新测试世界执行一次：

```mcfunction
/function qz
```

它创建修仙系统的基础计分板和定时常量，也修改世界规则，包括打开死亡保留物品、关闭部分爆炸和天气循环、把随机刻速度设为 `0`。已有存档先确认基础计分板是否齐全，再决定是否重新初始化。装备属性计分板在脚本加载时创建，并保留已有分数。 [世界初始化](../functions/qz.mcfunction) · [装备计分板初始化](../scripts/equipment-stats.js)

如需在空白测试世界只准备自己的战斗数据，可以手动设置：

```mcfunction
/scoreboard players set @s hp2 200
/scoreboard players set @s hp 200
/scoreboard players set @s atk 20
```

`/function xwj` 会重置在线玩家的基础属性和多项进度。日常检查加载、校准单个玩家和保留进度时，用对应的管理命令。 [玩家重置函数](../functions/xwj.mcfunction) · [管理命令](commands.md)

## 在游戏里确认 SAPI 已加载

从管理员聊天栏执行：

```mcfunction
/gold:bugsee @s cur
/scoreboard players list wq15
```

第一条会显示当前进度，缺失项显示「未记录」。它能证明自定义命令已注册。第二条查看原版弓的装备分数，初始 `wqatk` 为 `9`。它能证明装备计分板已初始化。已有存档手动调过攻击时会显示调过的值。 [命令实现](../scripts/commands.js) · [装备注册](../scripts/weapons.js)

| 现象 | 检查项 |
|---|---|
| 找不到 `/gold:bugsee` | 确认行为包已激活、版本匹配、当前账号有管理员权限 |
| 命令能用，`hp` 或 `atk` 缺失 | 确认基础计分板已初始化，并让测试参与者有正数 `hp` |
| 物品图标、声音或结构缺失 | 检查配套资源包、相关地图素材及内容日志 |
| 出现武器或防具注册失败 | 检查物品 ID、编号冲突、`default*` 是否为整数，并看日志中的具体原因 |

客户端可在「设置 → 创作者」打开内容日志。专用服务器可在 `server.properties` 里启用 `content-log-file-enabled=true`。 [官方脚本调试文档](https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/debugging-scripts) · [服务器属性说明](https://learn.microsoft.com/en-us/minecraft/creator/documents/bedrockserver/server-properties)
