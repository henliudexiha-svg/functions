# 玄黄纪元项目文档

这是 Minecraft 基岩版 **1.21.130** 的修仙 RPG 行为包，游戏内的包名仍为「ZT音乐包」。它使用稳定版 Script API（SAPI）`@minecraft/server` **2.4.0** 处理战斗、装备、食用事件和管理命令。修炼、任务、面板和部分世界流程由 MCFunction 配合运行。 [行为包配置](../manifest.json)

| 想做什么 | 文档 |
|---|---|
| 启用行为包，确认 SAPI 加载成功 | [安装与加载验证](setup.md) |
| 配置自定义武器、防具或调整 11 项属性 | [装备配置与计分板](equipment.md) |
| 查看近战、枪械和原版投射物的判定方式 | [战斗系统与测试](combat.md) |
| 查管理命令、玩家快照和装备注册命令 | [命令参考](commands.md) |
| 编写主线章节、编辑支线与检测目标 | [任务系统](quests.md) |
| 搭建合成台、配置配方与品质、使用图鉴 | [自定义合成](crafting.md) |
| 查菜单、丹药、功法和突破玩法 | [玩法速查](gameplay.md) |
| 制作自定义表单菜单、绑定策略文件 | [USF 菜单移植](usf-menu.md) |

## 代码入口

| 文件 | 职责 |
|---|---|
| [scripts/main.js](../scripts/main.js) | 近战与投射物事件、血蓝同步、雷劫和死亡结算 |
| [scripts/combat-rules.js](../scripts/combat-rules.js) | 命中、跳劈、暴击、盾和减伤公式 |
| [scripts/weapons.js](../scripts/weapons.js) | 武器和防具注册、物品组件及存档恢复 |
| [scripts/equipment-stats.js](../scripts/equipment-stats.js) | 11 项装备属性的计分板和初始值 |
| [scripts/consumables.js](../scripts/consumables.js) | 丹药和草药的食用效果 |
| [functions/tick.json](../functions/tick.json) | 每游戏刻调度 [functions/xh.mcfunction](../functions/xh.mcfunction) |
