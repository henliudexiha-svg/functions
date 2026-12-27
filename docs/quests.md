# 任务系统

## 游戏内入口

- 管理员用 `/gold:editor` → 任务编辑器，或直接输入 `/gold:bugrw`。主线只读，支线按世界保存。
- 玩家获得「初始化」标签后，从主菜单进入任务中心。当前任务里可以继续剧情、上交物品、领奖、切换追踪或放弃支线。面板选择「任务进度」后显示追踪的任务。
- 首次加载会创建支线 101「清剿僵尸」和 102「讨伐千年僵尸」。删除后重启不会补回。正式主线留空。

### 建一条灵石支线

1. 创建支线，填写名称与分类。需要循环接取时打开重复开关，填写冷却秒数。
2. 进入任务目标 → 添加 → 记分板 → 灵石，选择 `>=`，目标填 500。
3. 进入任务奖励 → 数值奖励，永久攻击填 5，保存并上架。
4. 接取后用 `/scoreboard players set @s ls 500` 测试。领取时重新检测，灵石不会扣除，`atk_plus` 增加 5。持有分数不会因领奖而清零，重复任务要注意冷却和奖励设置。

### 发布与维护

- 接取条件全部满足才允许接取，只能用即时检测。任务目标可选全部或任一。任一模式按配置顺序选第一个达标的目标交付。
- 放弃支线清除本次进度，暂停自动接取，手动重接后恢复。冷却从领奖时开始，离线也计时。
- 编辑草稿不影响已发布版本。名称、描述立即更新，已接取的目标、事件和奖励沿用接取时的版本。两个管理员同时修改时，后保存的人需要重新打开。
- 下架后停止新接取，已接者可以继续交付。删除会取消进行中的任务，离线玩家下次加载时生效。历史完成编号保留，不会分配给新任务。限时活动由管理员上架、下架控制。
- 可配置接取、首次达成、领奖三个时机的命令。命令以玩家为执行者，使用 `@s` 指代本人。放弃重接会重新触发接取和达成命令，贵重奖励放在领奖环节。
- 奖励支持修为、灵石、耀金、永久攻击、物品、已存在的记分板、标签和命令。物品分堆进包，放不下的掉在脚边。外部命令和发奖前先保存记录，中断或命令报错不会自动重发，请按日志核对。

## 主线章节 JSON

复制 [空章节](../items/quests/chapter_01.json) 时修改物品 identifier 和 chapter。每章是一个配置物品，由脚本读取 `gold:main_quests`，玩家不需要持有。按 chapter 数值和 quests 数组顺序推进，领取后自动接下一条。修改后重新加载世界。主线任务 ID 可用 1–100 或 1000000–2147483647，101–999999 留给支线。上线后保持章节内任务 ID 和阶段 ID 稳定，避免玩家检查点失效。

下面仅是写入 quests 数组的格式示例，不随世界启用。

```json
{
  "id": 1,
  "name": "示例",
  "description": "选择路线后达到目标。",
  "stages": [
    { "id": "start", "type": "dialogue", "speaker": "引路人", "text": ["选一条路吧。"] },
    { "id": "route", "type": "choice", "text": "如何修行？", "options": [
      { "text": "积攒修为", "next": "train" },
      { "text": "参加试炼", "next": "trial" }
    ] },
    { "id": "train", "type": "objective", "set": { "path": 1 }, "next": "end",
      "objectives": [{ "kind": "score", "objective": "jy", "operator": ">=", "target": 10 }] },
    { "id": "trial", "type": "event", "set": { "path": 2 }, "event": "trial_won" }
  ],
  "rewards": { "attackPlus": 5 }
}
```

没有分支时可直接在任务上写 objectives 数组，省略 stages。每个阶段有唯一字符串 id 和 type，可写 description、onEnter 和 onExit 命令数组、set 整数变量表。next 默认进入下一阶段，end 表示等待领奖。进入和退出命令以及阶段奖励每个阶段只执行一次。每秒自动推进，对话和选项由玩家在任务详情确认。

| type | 配置 |
|---|---|
| dialogue | speaker 与 text 字符串数组 |
| choice | text 提问，options 数组中每项有 text 和 next |
| command | commands 命令数组 |
| objective | objectives 数组，mode 为 all 或 any |
| location | x、y、z、radius，可选 dimension |
| interact | name 或 mob，可选 target |
| event | event 名，可选 target |
| battle | commands 触发战斗，name 或 mob 和 target 检测击杀，也能填写 objectives |
| delay | seconds 为等待秒数，按实际时间计 |
| condition | condition 即时目标，成功走 next，失败走 else，省略 else 时等待达成 |
| reward | rewards 奖励对象 |

可配置 onAccept、onComplete、onClaim 命令数组。rewards 支持 exp、spiritStone、gold、attackPlus 数值，items 数组填 item 和 amount，scores 数组填 objective 和 amount，tags 数组填 tag 和可选 remove，commands 填命令字符串数组。

## 目标

目标共用 kind 和可选的 label。累计类目标需要正整数 target，只统计接取后或进入当前阶段后的进度。每条任务独立计数。

| kind | 判定 |
|---|---|
| score | objective 记分板、operator 比较符、target 有符号整数。支持 >、>=、=、<=、<、!=。分数不存在时不达标 |
| technique | 领悟完成，id 可限定功法编号 |
| tag / quest | 拥有 tag 或已交付任务 id |
| item / submit_item | 指定 item 和数量 target。前者检查持有，后者交付时扣除。忽略锁定物品 |
| equipment | item 为已装备的武器、防具或副手物品 |
| location / dimension | 坐标与半径或维度 ID，如 minecraft:overworld |
| variable | variable 为剧情变量名，默认值 0，比较方式同 score |
| kill / kill_mob | 自定义战斗击杀全部怪物或指定实体。name 优先于 mob 实体 ID |
| interact | 成功交互的实体 name 或 mob |
| craft / consume | item 为本包自定义合成成功掉落的物品或完成使用的物品。合成按在线制作者实际生成的数量计 |
| break_block / place_block | block 为方块 ID |
| damage / online_time | 自定义战斗实际扣血量或在线秒数 |
| event | event 为剧情事件名称 |

境界 dj、修为 jy、灵石 ls、耀金 yj、修道天数 day、奇物 tdqw 共用 score。旧写法 realm、exp、stone、gold、days、treasure 自动转换。指定奇物可用 tdqw 等于目标编号。功法额外检查学习状态和 gftime。

指令方块需要指定玩家作为执行者。例如下列三行分别触发剧情事件、接取支线和领取支线奖励。

```mcfunction
execute as @p run scriptevent gold:quest_event trial_won
execute as @p run scriptevent gold:quest_accept 101
execute as @p run scriptevent gold:quest_claim 101
```

## 存档与验收

升级前备份世界。首次读取时从 gold:quests_v2 迁移到 gold:quests_v3，保留已接僵尸支线的对应击杀数。旧占位主线 1 的领奖计入历史，不影响未来正式任务 1。rw 是一次性任务完成数，rwa 是当前主线 ID，没有主线时为 0。jq 和 jqa 沿用旧剧情。恢复属性快照不回滚任务历史，明确的 gold:reset_player 会重置任务。

游戏内验收时，先确认空主线、初始化标签和两个默认支线，再测试编辑器增删、命令方块修改分数、同时接取并击杀同名怪、重新进服、背包满时领奖。剧情阶段建议在测试世界使用示例章节验证。
