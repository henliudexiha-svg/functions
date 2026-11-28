/**
 * 声明式消耗品（丹药/草药/原版恢复品）数据表。
 * 整合原 scripts/consumables.js 与 functions/dy.mcfunction。
 *
 * @typedef {"healthRegen" | "manaRegen" | "attack" | "defense"} TimedBuffKind
 * @typedef {{
 *   item: string,
 *   name: string,
 *   hp?: number,
 *   mana?: number,
 *   shield?: number,
 *   exp?: number,
 *   expRange?: [number, number],
 *   insight?: number,
 *   buffs?: Array<{ kind: TimedBuffKind, power: number, seconds: number }>,
 *   effects?: Array<{ type: string, seconds: number, amplifier: number }>,
 *   breakthrough?: { maxRealm: number },
 *   maxRealm?: number,
 *   switchHotbarOnBuff?: boolean,
 * }} ConsumableSpec
 */

/** @type {readonly ConsumableSpec[]} */
export const BUILTIN_CONSUMABLES = Object.freeze([
  { item: "gold:fr_hx", name: "[§gE+§f] §c生命§f丹", hp: 100 },
  { item: "gold:fr_ys", name: "§9夜视§f丹", effects: [{ type: "minecraft:night_vision", seconds: 500, amplifier: 1 }] },
  { item: "gold:fr_jp", name: "§e急迫§f丹", effects: [{ type: "minecraft:haste", seconds: 300, amplifier: 1 }] },
  { item: "gold:fr_sd", name: "§a速度§f丹", effects: [{ type: "minecraft:speed", seconds: 400, amplifier: 2 }] },
  { item: "gold:lq_llllz", name: "[§gE++§f] 玲珑§b琉璃珠", hp: 500, exp: 20, effects: [{ type: "minecraft:night_vision", seconds: 500, amplifier: 1 }] },
  { item: "gold:lq_llyr", name: "[§gE+§f] §b琉璃鱼肉", hp: 100 },
  {
    item: "gold:lq_lld", name: "[§gD+§f] §b玲珑§f丹", exp: 40, insight: 60,
    buffs: [{ kind: "healthRegen", power: 5, seconds: 60 }, { kind: "manaRegen", power: 5, seconds: 60 }],
    switchHotbarOnBuff: true,
  },
  { item: "gold:cy_llh", name: "[§gD§f] §9灵力§f花", hp: -4, mana: 40 },
  { item: "gold:cy_lwc", name: "[§gD§f] §9灵雾§f草", hp: -5, mana: -13, buffs: [{ kind: "manaRegen", power: 5, seconds: 60 }], switchHotbarOnBuff: true },
  { item: "gold:cy_qxc", name: "[§gD§f] §c气血§f草", hp: -10, buffs: [{ kind: "healthRegen", power: 10, seconds: 10 }], switchHotbarOnBuff: true },
  { item: "gold:cy_jjs", name: "[§gD+§f] §e金精§f参", hp: -500 },
  {
    item: "gold:cy_xjr", name: "[§gD+§f] §4血蛟§b兰", hp: -50,
    buffs: [{ kind: "attack", power: 30, seconds: 60 }, { kind: "defense", power: 30, seconds: 60 }],
    switchHotbarOnBuff: true,
  },
  { item: "gold:dy_cxd", name: "[§gD++§f] §4赤血§f丹", hp: 400 },
  {
    item: "gold:dy_gyd", name: "[§aC§f] §e罡元§f丹",
    buffs: [{ kind: "attack", power: 30, seconds: 240 }, { kind: "defense", power: 15, seconds: 240 }],
    switchHotbarOnBuff: true,
  },
  { item: "gold:dy_hcd", name: "[§gD++§f] §c回春§f丹", buffs: [{ kind: "healthRegen", power: 13, seconds: 100 }], switchHotbarOnBuff: true },
  { item: "gold:dy_hld", name: "[§gD++§f] §b回灵§f丹", buffs: [{ kind: "manaRegen", power: 10, seconds: 75 }], switchHotbarOnBuff: true },
  { item: "gold:dy_jqd", name: "[§gD+§f] §a聚气§f丹", expRange: [40, 100] },
  { item: "gold:lq_lqd", name: "§b练气丹", breakthrough: { maxRealm: 3 } },
  // 原版金苹果 / 附魔金苹果（替代 dy.mcfunction 低头食用逻辑）
  {
    item: "minecraft:golden_apple", name: "§e金苹果", maxRealm: 13,
    hp: 100, shield: 200, exp: 10,
    effects: [{ type: "minecraft:speed", seconds: 120, amplifier: 0 }],
  },
  {
    item: "minecraft:enchanted_golden_apple", name: "§d附魔金苹果",
    hp: 10000, shield: 5000, exp: 1000,
    effects: [{ type: "minecraft:speed", seconds: 600, amplifier: 1 }],
  },
]);
