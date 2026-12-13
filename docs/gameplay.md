# 玩法速查

[返回文档索引](README.md) · [战斗说明](combat.md)

## 菜单与状态面板

在支持该菜单的地图中，使用热栏第九格的雪球切换选项，抬头确认，低头取消。选「个人信息」会打开属性总览。角色已进入修炼境界时，从属性总览向上看可切到修仙状态，视线回落可返回。 [雪球菜单](../functions/cd.mcfunction) · [面板切换](../functions/xqcd.mcfunction)

| `xqcd` | 面板 |
|---|---|
| `0` | 关闭常驻面板，领悟功法时可显示领悟进度 |
| `1` | 属性总览，显示血蓝和战斗属性的基础值与装备加成，如攻击力 `30(+10)` |
| `2` | 战斗面板，显示血蓝、临时药效、近期攻击和吸血数值 |
| `3` | 突破试炼，显示剩余轮数、雷劫伤害和判定条 |
| `4` | 修仙状态，显示货币、剧情、任务、功法及在线同修者 |

血蓝按「当前值/基础上限(+装备加成)」显示。还真面板将自然恢复和限时药效分行显示。还真面板与战斗面板都会显示持续回血、回灵的每秒强度和剩余秒数。关闭常驻面板仍可在服用时看到聊天提示。

管理员可以用 `/scoreboard players set @s xqcd 1` 直接打开属性总览。个人信息、修仙状态和功法领悟提示通过操作栏显示。 [操作栏显示代码](../scripts/cultivation-display.js)

## 丹药和草药

吃完后按物品实际药效结算。负生命直接扣除当前生命，品质倍率也会放大扣血量。例如 `生命: -4(-3996)` 会扣除 4000 点生命。生命降至 0 或以下时立即执行保命和死亡判定，停止结算这次食用的其他药效。

| 物品 | ID | 当前效果 |
|---|---|---|
| 生命丹 | `gold:fr_hx` | 立刻恢复 100 HP |
| 夜视丹 | `gold:fr_ys` | 夜视 500 秒 |
| 急迫丹 | `gold:fr_jp` | 急迫 300 秒 |
| 速度丹 | `gold:fr_sd` | 速度 400 秒 |
| 玲珑琉璃珠 | `gold:lq_llllz` | 立刻恢复 500 HP，待结算修为 +20，夜视 500 秒 |
| 琉璃鱼肉 | `gold:lq_llyr` | 立刻恢复 100 HP |
| 玲珑丹 | `gold:lq_lld` | 待结算修为 +40，60 秒内回血和回灵强度各 +5，正在领悟时减少 60 点进度余量 |
| 灵力花 | `gold:cy_llh` | HP −4，灵力 +40 |
| 灵雾草 | `gold:cy_lwc` | HP −5，灵力 −13，随后获得 60 秒、强度 +5 的回灵 |
| 气血草 | `gold:cy_qxc` | HP −10，获得 10 秒、强度 +10 的回血 |
| 金精参 | `gold:cy_jjs` | HP −500 |
| 血蛟兰 | `gold:cy_xjr` | HP −50，60 秒内攻击和防御各 +30 |
| 赤血丹 | `gold:dy_cxd` | 立刻恢复 400 HP |
| 罡元丹 | `gold:dy_gyd` | 240 秒内攻击 +30、防御 +15 |
| 回春丹 | `gold:dy_hcd` | 每秒恢复 13 点生命，持续 100 秒 |
| 回灵丹 | `gold:dy_hld` | 每秒恢复 10 点灵力，持续 75 秒 |
| 聚气丹 | `gold:dy_jqd` | 随机增加 40～100 点待结算修为 |
| 练气丹 | `gold:lq_lqd` | 境界 `dj ≤ 3` 且修为 `jy ≥ jy2` 时进入突破流程 |

同类临时药效取较高强度，再按剩余总药效折算时长。回血和回灵受当前上限限制。满生命或满灵力时仍会倒计时，期间消耗后可继续恢复。自然恢复按天气周期单独结算。聚气丹等增加的是待结算分数 `xwa`，存在瘴气时其中的修为会先用于祛除瘴气。练气丹的条件在吃完后检查，条件不满足也可能消耗物品。 [食用逻辑](../scripts/backend/consumable-service.js) · [修为结算与旧物品入口](../functions/dy.mcfunction) · [定时恢复](../scripts/backend/cultivation-service.js)

旧版普通金苹果、附魔金苹果和 data 为 `10` 的火焰弹仍由手持并低头触发。旧版火焰弹的练气入口要求 `jy > jy2`。 [旧版入口代码](../functions/dy.mcfunction)

## 功法与突破

- 按所选功法的境界条件，手持对应功法书并低头开始领悟。读条期间消耗灵力，灵力不足会停住。关闭常驻面板后可看到剩余进度和灵力提示。 [功法条件](../functions/gf.mcfunction) · [领悟提示](../scripts/cultivation-display.js)
- 同修人数由脚本按在线玩家的功法编号统计，包含自己。功法加成按人数分摊，计入「个人信息」括号前的角色属性。 [同修人数](../scripts/cultivation-display.js)
- 达到练气丹等物品的要求后进入突破流程。境界分数 `dj = 0～3` 的流程直接进入境界结算。当前筑基入口 `dj = 4` 配置了五轮雷劫。 [试炼状态机](../functions/tpsj.mcfunction)
- 渡劫时选择热栏第一格的末影珍珠，在判定光标接近目标时使用。输入交给试炼处理，每轮按判定结果和防御结算，最后一轮扣血后仍存活才进入突破结算。 [雷劫扣血](../scripts/main.js) · [境界结算](../functions/djsx.mcfunction)

## 在物品里定义功法

所有现有功法都在 `items/gf/` 的物品 JSON 里定义。新增功法时，把 `gold:technique` 放在 `minecraft:item.components` 里。下面的功法可以保存为 `items/gf/spirit_guard.json`。 [破阵子物品](../items/gf/lq_7.json)

```json
{
  "format_version": "1.21.130",
  "minecraft:item": {
    "description": { "identifier": "gf:spirit_guard" },
    "components": {
      "minecraft:display_name": { "value": "护灵诀" },
      "minecraft:icon": "book_normal",
      "gold:technique": {
        "type": 1001,
        "name": "护灵诀",
        "tier": "§2练气",
        "minRealm": 1,
        "duration": 400,
        "manaCost": 2,
        "attributes": { "atk": 10, "hp2": 80, "hl": 2 }
      }
    }
  }
}
```

- `type` 是写入玩家 `gf` 的正整数。选一个尚未使用的编号，供存档和同修统计使用。已上线使用的编号需要保留。
- `name` 用于功法面板，`tier` 是面板里的功法类别，省略时显示「练气」。`minRealm` 是最低境界分数 `dj`，默认 `1`。
- `duration` 是需要完成的领悟步数，正常约每秒推进一次。每步扣除 `manaCost` 点灵力，填 `0` 时免费。
- `attributes` 是功法基础加成，使用计分板整数。支持 `atk` 攻击、`fy` 防御、`hp2` 血量上限、`ll2` 灵力上限、`hx` 回血、`hl` 回灵、`xx` 吸血、`bj` 暴击率、`bs` 暴击加成、`mb` 免暴率、`sb` 闪避率、`mz` 命中加成、`bsjm` 爆伤减免、`zs` 真伤、`xy` 幸运。百分比用整数填写。
- `scaleWithOnline` 可填写属性名数组，指定哪些功法加成先乘当前在线人数。坐山决用这项配置。 [坐山决物品](../items/gf/zj_2.json)
- `treasureBonus` 可填写奇物编号和倍率。例如 `{ "type": 6, "multiplier": 2 }` 表示筑基奇物 `tdqw` 为 6 时，功法加成翻倍。 [沧海游龙功物品](../items/gf/zj_3.json)
- `baseDivisors` 可按属性填写整数除数。从角色当前属性扣回已应用的功法加成，再除以对应数字并向下取整，结果加入功法加成。 [身化他自在物品](../items/gf/zj_4.json)

让世界加载更新后的行为包，执行 `/give @s gf:spirit_guard`。角色尚未学习功法时，手持功法书向下看，消耗手上一本功法书并开始领悟。领悟完成后应用属性，之后可用计分板实时调数值。

```mcfunction
/scoreboard players set gf1001 gfatk 15
/scoreboard players set gf1001 gfhp2 100
/scoreboard players list gf1001
```

物品 JSON 的数值用来初始化空分数，已配置的数值随当前世界保存。指令设分会自动更新已领悟该功法的在线玩家。SAPI 先计算特殊加成，再按同修人数分摊并加到角色属性上。例如角色原本攻击 `20`，功法加 `10`，武器加 `5`，个人信息显示 `30(+5)`。 [功法加载与结算](../scripts/techniques.js)
