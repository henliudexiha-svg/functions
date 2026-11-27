import { world } from "@minecraft/server";
import { readScore, score, setScore } from "./scoreboard.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {"kshx" | "kshl" | "ksatk" | "ksfy"} BuffObjective */
/** @typedef {{
 *   name: string,
 *   scores?: {hp?: number, ll?: number, xwa?: number},
 *   buffs?: [BuffObjective, number, number][],
 *   effect?: [string, number, number],
 *   insight?: number,
 *   cultivationRange?: [number, number],
 * }} Consumable */

/** @type {Map<string, Consumable>} */
const consumables = new Map([
  ["gold:fr_hx", { name: "[§gE+§f] §c生命§f丹", scores: { hp: 100 } }],
  ["gold:fr_ys", { name: "§9夜视§f丹", effect: ["night_vision", 500, 1] }],
  ["gold:fr_jp", { name: "§e急迫§f丹", effect: ["haste", 300, 1] }],
  ["gold:fr_sd", { name: "§a速度§f丹", effect: ["speed", 400, 2] }],
  ["gold:lq_llllz", { name: "[§gE++§f] 玲珑§b琉璃珠", scores: { hp: 500, xwa: 20 }, effect: ["night_vision", 500, 1] }],
  ["gold:lq_llyr", { name: "[§gE+§f] §b琉璃鱼肉", scores: { hp: 100 } }],
  ["gold:lq_lld", { name: "[§gD+§f] §b玲珑§f丹", scores: { xwa: 40 }, buffs: [["kshx", 5, 60], ["kshl", 5, 60]], insight: 60 }],
  ["gold:cy_llh", { name: "[§gD§f] §9灵力§f花", scores: { hp: -4, ll: 40 } }],
  ["gold:cy_lwc", { name: "[§gD§f] §9灵雾§f草", scores: { hp: -5, ll: -13 }, buffs: [["kshl", 5, 60]] }],
  ["gold:cy_qxc", { name: "[§gD§f] §c气血§f草", scores: { hp: -10 }, buffs: [["kshx", 10, 10]] }],
  ["gold:cy_jjs", { name: "[§gD+§f] §e金精§f参", scores: { hp: -500 } }],
  ["gold:cy_xjr", { name: "[§gD+§f] §4血蛟§b兰", scores: { hp: -50 }, buffs: [["ksatk", 30, 60], ["ksfy", 30, 60]] }],
  ["gold:dy_cxd", { name: "[§gD++§f] §4赤血§f丹", scores: { hp: 400 } }],
  ["gold:dy_gyd", { name: "[§aC§f] §e罡元§f丹", buffs: [["ksatk", 30, 240], ["ksfy", 15, 240]] }],
  ["gold:dy_hcd", { name: "[§gD++§f] §c回春§f丹", buffs: [["kshx", 13, 100]] }],
  ["gold:dy_hld", { name: "[§gD++§f] §b回灵§f丹", buffs: [["kshl", 10, 75]] }],
  ["gold:dy_jqd", { name: "[§gD+§f] §a聚气§f丹", cultivationRange: [40, 100] }],
]);

/** @param {Player} player @param {BuffObjective} objective @param {number} power @param {number} seconds */
function mergeBuff(player, objective, power, seconds) {
  const timer = `${objective}t`;
  const remaining = Math.max(0, score(player, timer));
  const existing = remaining > 0 ? Math.max(0, score(player, objective)) : 0;
  const strongest = Math.max(existing, power);
  // 同类型取较高强度，并用两份药效的总量换算持续时间。
  const duration = Math.floor((existing * remaining + power * seconds) / strongest);
  setScore(player, objective, strongest);
  setScore(player, timer, duration);
}

/** @param {Player} player */
function consumeBreakthroughPill(player) {
  const requirement = readScore(player, "jy2");
  if (score(player, "dj") >= 4) {
    player.sendMessage("§4§l[提示] 食用失败，境界超出练气丹限制");
  } else if (requirement === undefined || score(player, "jy") < requirement) {
    player.sendMessage("§4§l[提示] 食用失败，修为不足");
  } else {
    player.addTag("tpsj");
    player.sendMessage("§a§l[提示] 食用成功");
  }
}

world.afterEvents.itemCompleteUse.subscribe(({ source: player, itemStack }) => {
  const type = itemStack.typeId;
  const medicine = consumables.get(type);
  if ((!medicine && type !== "gold:lq_lqd") || !player.isValid || score(player, "hp") <= 0) return;
  if (!medicine) {
    consumeBreakthroughPill(player);
    return;
  }

  for (const [objective, delta] of Object.entries(medicine.scores ?? {})) {
    setScore(player, objective, score(player, objective) + delta);
  }
  if (medicine.effect) {
    const [type, seconds, amplifier] = medicine.effect;
    player.addEffect(`minecraft:${type}`, seconds * 20, { amplifier, showParticles: false });
  }
  if (medicine.insight) {
    const remaining = score(player, "gftime");
    if (remaining > 0) setScore(player, "gftime", Math.max(0, remaining - medicine.insight));
  }
  if (medicine.cultivationRange) {
    const [min, max] = medicine.cultivationRange;
    const cultivation = min + Math.floor(Math.random() * (max - min + 1));
    setScore(player, "xwa", score(player, "xwa") + cultivation);
  }
  if (medicine.buffs) {
    for (const [objective, power, seconds] of medicine.buffs) mergeBuff(player, objective, power, seconds);
    if (!player.hasTag("tpsj")) player.selectedSlotIndex = 0;
  }
  const health = medicine.scores?.hp ?? 0;
  const recovery = health > 0 ? ` §4♥§f +${health}` : "";
  player.sendMessage(`你食用了 §r§f§l${medicine.name}§r${recovery}`);
});
