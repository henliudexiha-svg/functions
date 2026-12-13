// 表单中的维度编号从 1 开始，存档和运行时仍使用原版维度 ID。
export const CRAFT_DIMENSIONS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];

// 新世界没有登记位置。OP 保存站位并绑定配方后才可合成。
export const CRAFT_DEFAULTS = {
  settings: { down: 70, up: -70, perRefresh: 10, capacity: 10000 },
  stations: [], recipes: [],
  quality: [], pillQuality: {}, itemQuality: {},
  crafts: [
    { id: "alchemy", name: "炼丹", levels: [100, 500] },
    { id: "smithing", name: "炼器", levels: [100, 500] },
    { id: "treasure", name: "炼宝", levels: [100, 500] },
  ],
};
export const TEST_RECIPE = {
  category: "炼丹", progress: "alchemy", levels: [100, 500], minLevel: 1,
  rates: [30, 45, 60], cost: 100, recipeLevel: 1, scaleQuality: false, useAnchor: false,
  success: { xp: [1, 5], commands: [] }, failure: { xp: 0, commands: [] },
  animations: { process: "legacy", success: "legacy", failure: "legacy" },
};
export function ratesFor({ base, step, cap }, levels) {
  if (![base, step, cap].every(n => Number.isFinite(n) && n >= 0 && n <= 100) || base > cap) {
    throw new Error("请检查基础成功率、每级提升和上限");
  }
  return Array.from({ length: levels.length + 1 }, (_, i) => Math.min(cap, Number((base + i * step).toFixed(2))));
}

export const STATION_DEFAULTS = { enabled: true, bonus: 0, efficiency: 1 };
export const CRAFT_LIMITS = { drops: 12, commands: 6, effects: 64, history: 10 };
export const CRAFT_MANA_PARTICLE = "minecraft:crop_growth_area_emitter";

// 原炼丹动画的时间轴。火用粒子表现，充能可联动台上预置的空重生锚，避免 setblock 覆盖容器。
// 两个结果选用相同收尾时，混合批只播放一次。
const finish = {
  name: "原版炼丹 · 雷鸣", particle: "minecraft:knockback_roar_particle",
  sound: "ambient.weather.lightning.impact", volume: 0.8, pitch: 0.9,
};
export const CRAFT_ANIMATIONS = {
  process: {
    legacy: {
      name: "原版炼丹 · 四段聚灵", duration: 17, charges: { 4: 1, 8: 2, 12: 3, 16: 4, 17: 0 },
      tracks: [
        { start: 1, end: 1, particle: "minecraft:basic_flame_particle" },
        { start: 1, end: 12, particle: "minecraft:trial_spawner_detection", dx: -0.5 },
        { start: 7, end: 17, particle: "minecraft:trial_spawner_detection_ominous", dy: 0.5 },
        { start: 4, end: 16, interval: 4, particle: "minecraft:basic_flame_particle", rise: 0.25 },
      ],
    },
  },
  success: { legacy: finish },
  failure: { legacy: finish },
};
