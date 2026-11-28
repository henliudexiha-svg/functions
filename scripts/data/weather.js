/**
 * 日期与天气数据表（替代 day.mcfunction 中的硬编码区间与播报）。
 *
 * @typedef {{
 *   id: string,
 *   minRoll: number,
 *   maxRoll: number,
 *   label: string,
 *   description?: string,
 *   weatherCommand: "clear" | "rain" | "thunder",
 *   fog?: string,
 *   playerEffect?: { type: string, amplifier: number },
 *   regenIntervalSeconds: number,
 *   stormStrikeIntervalSeconds?: number,
 *   bloodMoon?: boolean,
 * }} WeatherDefinition
 */

/** @type {readonly WeatherDefinition[]} */
export const WEATHERS = Object.freeze([
  { id: "sunny_a", minRoll: 1, maxRoll: 100, label: "§a§l晴天", weatherCommand: "clear", regenIntervalSeconds: 5 },
  { id: "overcast", minRoll: 101, maxRoll: 200, label: "§7§l阴天", weatherCommand: "clear", regenIntervalSeconds: 5 },
  { id: "cloudy", minRoll: 201, maxRoll: 300, label: "§7§l多云", weatherCommand: "clear", regenIntervalSeconds: 5 },
  { id: "fog", minRoll: 301, maxRoll: 400, label: "§8§l迷雾", description: "视野受阻，移速下降", weatherCommand: "clear", fog: "minecraft:fog_basalt_deltas", playerEffect: { type: "minecraft:slowness", amplifier: 0 }, regenIntervalSeconds: 5 },
  { id: "rain", minRoll: 401, maxRoll: 500, label: "§9§l雨天", description: "视野受阻，移速下降", weatherCommand: "rain", fog: "minecraft:fog_basalt_deltas", playerEffect: { type: "minecraft:slowness", amplifier: 0 }, regenIntervalSeconds: 5 },
  { id: "thunder", minRoll: 501, maxRoll: 550, label: "§1§l雷阵雨", description: "视野受阻，移速下降，并有雷电袭击", weatherCommand: "thunder", fog: "minecraft:fog_basalt_deltas", playerEffect: { type: "minecraft:slowness", amplifier: 0 }, regenIntervalSeconds: 5, stormStrikeIntervalSeconds: 120 },
  { id: "blood_moon", minRoll: 551, maxRoll: 600, label: "§c§l血月", description: "晚上怪物属性x1.5，掉宝率x1.5，怪物获得速度加成", weatherCommand: "clear", fog: "minecraft:fog_crimson_forest", regenIntervalSeconds: 5, bloodMoon: true },
  { id: "miasma", minRoll: 601, maxRoll: 700, label: "§0§l轻度仙凡瘴", description: "回复减慢", weatherCommand: "clear", regenIntervalSeconds: 10 },
  { id: "spirit_rain", minRoll: 701, maxRoll: 750, label: "§3§l灵力雨", description: "回复加快，移速加快", weatherCommand: "clear", playerEffect: { type: "minecraft:speed", amplifier: 0 }, regenIntervalSeconds: 3 },
  { id: "sunny_b", minRoll: 751, maxRoll: 1000, label: "§a§l晴天", weatherCommand: "clear", regenIntervalSeconds: 5 },
]);

/** @param {number} roll */
export function resolveWeatherByRoll(roll) {
  return WEATHERS.find((w) => roll >= w.minRoll && roll <= w.maxRoll) ?? WEATHERS[0];
}

/** @param {string} id */
export function getWeatherById(id) {
  return WEATHERS.find((w) => w.id === id) ?? WEATHERS[0];
}
