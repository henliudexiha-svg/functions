# 装备配置与计分板

[返回文档索引](README.md) · [命令参考](commands.md)

## 怎么装备

武器放在背包非热栏区左上角，脚本读取背包槽位 `9`。近战和远程武器都会在热栏第一格生成锁定的展示品，攻击或发射时选中第一格。弓和弩的原件留在武器位，脚本把射击后的耐久和弩的装填状态同步回原件。三叉戟投出时离开物品栏，原版回收后优先放回空着的武器位。第一格原先已有其他物品时，需要空位让脚本收好它。 [装备槽处理](../scripts/equipment.js)

剑、斧等带耐久的近战武器会把热栏展示品的磨损写回背包原件。换下再装回会接着原有耐久，耐久耗尽时原件会损坏。自定义的原件和展示品都需要有耐久组件，才会同步磨损点数。 [近战耐久实现](../scripts/equipment.js)

防具穿在头、胸、腿、脚四个装备栏，属性与武器相加。血量和蓝量属性提高上限，换装时不补满，上限降低时会把超出的当前值压回上限。 [属性同步](../scripts/main.js)

## 游戏内图形编辑

管理员在游戏聊天栏输入 `/gold:bugwq` 编辑武器，或输入 `/gold:bugfj` 编辑防具。

1. 确认要配置的物品 ID。表单会预填手持物品。编辑武器时，如果正选中热栏第一格，则预填背包武器位的原件。
2. 首次登记时填写名称和未占用的编号。武器可以选择近战、远程投射或三个现有技能。防具使用已经加载且可穿戴的物品。已有登记直接进入属性编辑。
3. 填写 11 项属性后点「保存」。留空保留原分数，输入 `0` 清零。武器使用 `wq<编号>`，自定义防具使用 `fj<编号>`，原版防具继续使用已有的计分对象。

首次登记和改过的分数都随当前世界保存，同物品类型的装备会共用这些属性。可以用原版木棍 `minecraft:stick` 试做一把近战武器，展示品填 `minecraft:iron_sword`。如需新的物品 ID，先按下节添加物品 JSON 并加载行为包。

## 在 items 里声明

将物品文件的 `format_version` 设为 `"1.21.130"`。在已有物品的 `minecraft:item.components` 下加入自定义组件。脚本会使用该物品的 `description.identifier`，在世界加载时注册。下面两段是各自的 `components` 内容，可合并到已有配置。 [官方自定义组件说明](https://learn.microsoft.com/en-us/minecraft/creator/documents/scripting/custom-components?view=minecraft-bedrock-stable)

### 近战武器示例

```json
{
  "gold:weapon": {
    "type": 20,
    "name": "灵木剑",
    "display": "minecraft:iron_sword",
    "cooldown": 8,
    "defaultAttack": 35,
    "defaultCriticalChance": 10,
    "defaultCriticalDamage": 30
  }
}
```

### 防具示例

```json
{
  "minecraft:wearable": {
    "slot": "slot.armor.chest"
  },
  "gold:armor": {
    "type": 20,
    "name": "灵甲",
    "defaultDefense": 18,
    "defaultHealth": 80,
    "defaultCriticalResistance": 12,
    "defaultCriticalDamageReduction": 15
  }
}
```

如果物品已有 `minecraft:wearable`，保留原有配置。防具的物品名称或图标使用原有的物品显示配置。 [官方可穿戴组件说明](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/itemreference/examples/itemcomponents/minecraft_wearable?view=minecraft-bedrock-stable)

### 注册字段

| 字段 | 用法 |
|---|---|
| `type` | 必填正整数。武器和防具有各自的编号表，分别使用 `wq<编号>` 和 `fj<编号>`。自定义武器从未占用的 `18` 及以上选取，避开缴械编号 `99` |
| `name` | 必填名称。武器名称用于展示品及击杀播报，铁砧改名优先。原版远程类的展示品沿用原物品的名称 |
| `display` | 可选武器展示品 ID。普通近战默认使用原物品类型 |
| `cooldown` | 武器冷却，单位是游戏刻。普通近战和技能默认 `10`。原版投射类省略或填 `0`，由物品自己的发射节奏控制 |
| `projectile` | 可选投射物实体 ID。物品本身还要有发射该投射物的机制，SAPI 在投射物命中后结算 |
| `skill` | 可选，使用 `spirit`、`flintlock` 或 `sabre` 调用现有技能。展示品使用钓鱼竿，与 `projectile` 互斥 |
| `data` | 可选，要求武器位物品有指定的旧版 data 值。原版投射类按物品 ID 匹配 |
| `default*` | 可选属性初值，填写计分板整数，见下表 |

已经通过命令或脚本注册的同物品 ID 会沿用已有配置。每种装备的物品 ID 和编号一一对应。不同装备种类可以共用同一个数字，例如武器 `wq20` 与防具 `fj20`。 [注册校验与加载顺序](../scripts/weapons.js)

## 用命令或脚本注册

装备物品必须先存在于世界。下例的 `demo:spirit_chestplate` 用自己的防具 ID 替换。

```mcfunction
/scriptevent gold:register_weapon {"item":"minecraft:stick","type":18,"name":"木灵剑","display":"minecraft:iron_sword","cooldown":8,"defaultAttack":35}
/scriptevent gold:register_armor {"item":"demo:spirit_chestplate","type":20,"name":"灵甲","defaultDefense":18,"defaultHealth":80}
```

命令注册随世界保存。可以用同一物品 ID 和编号重新提交配置。属性初值只填空分数，所以重提配置后要用 `/scoreboard` 调整已记录的数值。

同一行为包里的脚本可以调用模块接口。把导入路径调整为相对于调用文件的路径。

```js
import { registerArmor, registerWeapon } from "./weapons.js";

registerWeapon({
  item: "demo:spirit_sword",
  type: 21,
  name: "灵剑",
  cooldown: 8,
  defaultAttack: 35,
});

registerArmor({
  item: "demo:spirit_boots",
  type: 21,
  name: "灵靴",
  defaultEvasion: 8,
});
```

## 11 项属性

武器和防具使用同一组计分板，靠计分位名称区分。初值只写入空分数，已有的 `0` 也是有效配置。未设置的加成按 `0` 计算。百分比使用整数，例如 `15` 表示 `15%` 或加 `15` 个百分点。 [属性字段定义](../scripts/equipment-stats.js)

| 属性 | 计分板 | JSON 或注册参数 |
|---|---|---|
| 攻击力 | `wqatk` | `defaultAttack` |
| 防御力 | `wqfy` | `defaultDefense` |
| 血量上限 | `wqhp` | `defaultHealth` |
| 蓝量上限 | `wqll` | `defaultMana` |
| 吸血率 | `wqxx` | `defaultLifeSteal` |
| 暴击率 | `wqbj` | `defaultCriticalChance` |
| 暴击加成 | `wqbs` | `defaultCriticalDamage` |
| 免暴率 | `wqmb` | `defaultCriticalResistance` |
| 闪避率 | `wqsb` | `defaultEvasion` |
| 命中率加成 | `wqmz` | `defaultAccuracy` |
| 爆伤减免 | `wqbsjm` | `defaultCriticalDamageReduction` |

```mcfunction
/scoreboard players set wq20 wqatk 50
/scoreboard players set wq20 wqbj 12
/scoreboard players set fj20 wqfy 25
/scoreboard players set fj20 wqbsjm 15
/scoreboard players list wq20
/scoreboard players list fj20
```

攻击时读取当前计分。已发出的弹体沿用发射时的攻击方属性，目标仍按命中时的防御属性结算。装备面板定期刷新总值。

## 内置装备计分位

| 装备 | 计分位 |
|---|---|
| 空手 | `wq0` |
| 木、石、铁、金、钻石、下界合金斧 | 按顺序使用 `wq1` 至 `wq6` |
| 木、石、铁、金、钻石、下界合金剑 | 按顺序使用 `wq7` 至 `wq12` |
| 灵力枪与燧发枪 | 同为显示编号 `13`，分别使用 `wq13` 与 `wq13_flintlock` |
| 灵力弯刀 | `wq14` |
| 弓、弩、三叉戟 | 依次为 `wq15`、`wq16`、`wq17` |
| 木、石、铜、铁、金、钻石、下界合金长矛 | 按顺序使用 `wq201` 至 `wq207`，默认攻击力为 `4 / 5 / 6 / 7 / 8 / 10 / 13` |
| 木、石、铜、铁、金、钻石、下界合金镐 | 按顺序使用 `wq208` 至 `wq214`，默认攻击力为 `2 / 3 / 4 / 5 / 6 / 8 / 10` |
| 原版防具 | `fj_` 加物品路径，例如铁胸甲 `fj_iron_chestplate` |

内置装备的初值与支持的物品 ID 见 [装备注册表](../scripts/weapons.js)。
