# 战斗系统与测试

[返回文档索引](README.md) · [武器和防具配置](equipment.md)

## 近战

近战由 `world.afterEvents.entityHitEntity` 触发。事件提供 `damagingEntity` 和 `hitEntity`，每条事件对应一名直接目标。玩家需要选中热栏第一格的展示品，并满足冷却结束、未缴械和未渡劫等条件。当前近战用下落状态或 `critical_hit` 标签识别跳劈。 [近战事件入口](../scripts/main.js) · [官方近战事件说明](https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/entityhitentityafterevent?view=minecraft-bedrock-stable)

修仙战斗扣计分板 `hp`。参与者要有正数 `hp`，且原版实体仍存活。带 `wy` 标签的目标不受该结算，玩家间战斗也受世界 PvP 规则限制。脚本给受管理的玩家和怪物施加高等级抗性，保护原版血条。地图怪物的掉落由 `gw` 在 `hp` 耗尽后处理。 [目标检测与扣血](../scripts/main.js) · [怪物掉落](../functions/gw.mcfunction)

## 远程与范围

| 武器 | 用法与判定 |
|---|---|
| 灵力枪 | 将 data 为 `10` 的 `minecraft:archer_pottery_sherd` 放入武器位，从第一格使用钓鱼竿。每发消耗 `7` 灵力 |
| 燧发枪 | 将紫水晶簇放入武器位，从第一格使用钓鱼竿。每发消耗 `1` 个 data 为 `10` 的铁粒 |
| 灵力弯刀 | 将 data 为 `10` 的 `minecraft:flow_pottery_sherd` 放入武器位，从第一格使用钓鱼竿。消耗 `10` 灵力，攻击前方约 `90°`、`5` 格内无遮挡的目标 |
| 弓、弩、投掷三叉戟 | 从热栏第一格用原物品发射。脚本记录发射者和当时的攻击属性，以 `projectileHitEntity` 结算目标。弩支持箭矢，烟花爆炸未接入自定义 `hp` |
| 怪物投射物 | 有效来源与目标通过检查后，使用发射生物的战斗属性 |

两把枪使用模拟弹道，逐段检查实体和墙，最远约 `20` 格。剧情 `jq9` 的箭矢清理会跳过玩家发射的箭。弓、弩和三叉戟使用原版投射物。投射物的自定义伤害资格在发射时确定。燧发枪使用 `wq13_flintlock` 的攻击分数加防具攻击作为基础。 [开火和命中代码](../scripts/main.js) · [官方投射物事件说明](https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/projectilehitentityafterevent?view=minecraft-bedrock-stable)

## 命中、暴击与显示

1. 判定命中率，使用 `100 − 目标闪避 + 攻击者命中加成`，限制在 `0%～100%`。
2. 攻击力随机浮动为 `80%～120%`。跳劈在此基础上乘 `1.5`。
3. 实际暴击率按 `攻击者暴击率 − 目标免暴率` 计算，再限制在 `0%～100%`。爆伤减免只降低暴击的额外部分，例如 `+200%` 暴伤遇到 `25%` 爆伤减免时，额外部分变为 `+150%`。
4. 先扣防御和护盾，再加真伤并计算最终攻击减免。吸血按最终减免前的伤害计算，回复受自身血量上限限制。 [伤害计算代码](../scripts/combat-rules.js)

| 结果 | 伤害标题 |
|---|---|
| 普通命中 | `§f` 白色 |
| 跳劈 | `§6` 金色 |
| 暴击 | `§4` 深红 |
| 跳劈暴击 | `§4§l` 深红粗体 |
| 未命中 | `Miss` |

单目标副标题显示剩余 HP。灵力弯刀等多目标攻击合并伤害，并显示命中数。 [标题实现](../scripts/main.js)

## 第三方横扫兼容

普通剑的近战入口只收到直接命中的目标。第三方模组若对副目标调用 `applyDamage()` 或执行原版伤害命令，那笔额外伤害不会自动进入本项目的 `hp` 结算。灵力弯刀会主动找出副目标，所以能扣它们的 `hp`。

基岩版 `1.21.130` 的稳定 SAPI 和该版本的 Beta APIs 都没有 `world.beforeEvents.entityHurt`。依赖 Gold 的前置受伤接口的模组兼容方式无法直接搬到这个版本。 [1.21.130 更新日志](https://www.minecraft.net/en-us/article/minecraft-1-21-130-bedrock-changelog) · [26.0 更新日志](https://feedback.minecraft.net/hc/en-us/articles/43274629736717-Minecraft-Bedrock-Edition-26-0-Changelog)

## 游戏内检查

在 [已初始化的测试世界](setup.md) 里放一只附近没有同类的尸壳。给它设置计分板血量和上限，再装备武器。

```mcfunction
/summon minecraft:husk ~ ~ ~4
/scoreboard players set @e[type=minecraft:husk,r=8,c=1] hp 100
/scoreboard players set @e[type=minecraft:husk,r=8,c=1] hp2 100
/scoreboard players list @e[type=minecraft:husk,r=8,c=1]
```

- 选第一格攻击，观察伤害标题和目标 `hp`。有闪避时可以等冷却结束再打。换到其他格重复，确认没有计入修仙近战。
- 用第一格的弓发射，再切换格子，观察箭命中后的 `hp`。从其他格的原物品发射时检查目标 `hp`。
- 两只怪都设置 `hp` 并放在前方，用灵力弯刀验证多目标。测试时可先用 `/scoreboard players set @s ll2 30` 提高灵力上限，再用 `/scoreboard players set @s ll 30` 填充灵力。加一面墙可单独检查遮挡判定。
- 穿脱加血、防御或暴伤减免的防具，用 [属性面板](gameplay.md) 或 `/scoreboard players list @s` 对比分数。

离线可用 Node.js 22 运行伤害公式测试。游戏内步骤用于验证实际事件和物品行为。

```sh
node --test tests/combat-rules.test.mjs
```
