import { ATTRIBUTE_SCHEMAS, createEmptyStatBag } from "../data/attributes.js";
import { getRealm } from "../data/realms.js";
import { TREASURE_BY_ID } from "../data/treasures.js";

/**
 * 分层属性聚合管线（纯函数，可直接离线单元测试）。
 *
 * 计算层次（自底向上，杜绝“减旧值再加新值”导致的漂移与竞态）：
 * 1. realmBase：境界基础属性
 * 2. treasure：筑基奇物永久加成
 * 3. technique：已领悟功法加成（支持 baseDivisors、在线人数倍率、奇物倍率、同修人数分摊）
 * 4. equipment：当前武器 + 四件防具加成
 * 5. buffs：限时丹药/外部临时加成（attack/defense/healthRegen/manaRegen）
 * 6. extra：玩家档案中永久额外修正（任务/剧情奖励）
 *
 * @typedef {{
 *   type: number,
 *   attributes: Record<string, number>,
 *   baseDivisors?: Record<string, number>,
 *   scaleWithOnline?: Set<string> | readonly string[],
 *   treasureBonus?: { type: number, multiplier: number },
 * }} TechniqueInput
 *
 * @typedef {{
 *   realmLevel: number,
 *   treasureId: number,
 *   treasureItem?: { id: number, stats: Record<string, number> },
 *   technique?: TechniqueInput,
 *   learningTechnique?: boolean,
 *   techniquePeers?: number,
 *   onlineCount?: number,
 *   equipmentStats?: Record<string, number>,
 *   buffs?: Partial<Record<"attack" | "defense" | "healthRegen" | "manaRegen", { power: number, remaining: number }>>,
 *   extraStats?: Record<string, number>,
 * }} StatPipelineInput
 *
 * @typedef {{
 *   base: Record<string, number>,
 *   equipment: Record<string, number>,
 *   buffs: Record<string, number>,
 *   final: Record<string, number>,
 * }} ComputedStats
 */

const MIN_INT = -2147483648;
const MAX_INT = 2147483647;

/** @param {number} value */
function clamp32(value) {
  return Math.max(MIN_INT, Math.min(MAX_INT, Math.trunc(value)));
}

/**
 * 合并多层属性并输出各层分解与最终结果。
 * @param {StatPipelineInput} input
 * @returns {ComputedStats}
 */
export function computePlayerStats(input) {
  const base = createEmptyStatBag();
  const equipment = createEmptyStatBag();
  const buffBag = createEmptyStatBag();
  const final = createEmptyStatBag();

  // 1. 境界基础
  const realm = getRealm(input.realmLevel);
  for (const [key, value] of Object.entries(realm.stats)) {
    if (key in base) base[key] += value;
  }

  // 2. 筑基奇物
  const treasure = input.treasureItem?.id === input.treasureId ? input.treasureItem : TREASURE_BY_ID.get(input.treasureId);
  if (treasure) {
    for (const [key, value] of Object.entries(treasure.stats)) {
      if (key in base) base[key] += value;
    }
  }

  // 3. 额外永久修正
  if (input.extraStats) {
    for (const [key, value] of Object.entries(input.extraStats)) {
      if (key in base && Number.isFinite(value)) base[key] += Math.trunc(value);
    }
  }

  // 4. 功法加成（仅在非领悟读条中生效）
  const tech = !input.learningTechnique ? input.technique : undefined;
  if (tech) {
    const peers = Math.max(1, Math.trunc(input.techniquePeers ?? 1));
    const online = Math.max(1, Math.trunc(input.onlineCount ?? 1));
    const scaleSet = tech.scaleWithOnline instanceof Set
      ? tech.scaleWithOnline
      : new Set(tech.scaleWithOnline ?? []);
    const mult = tech.treasureBonus && input.treasureId === tech.treasureBonus.type
      ? tech.treasureBonus.multiplier
      : 1;

    for (const schema of ATTRIBUTE_SCHEMAS) {
      const id = schema.id;
      const flat = tech.attributes[id] ?? 0;
      const divisor = tech.baseDivisors?.[id];
      const fromBase = divisor && divisor > 0 ? Math.floor(base[id] / divisor) : 0;
      const onlineScale = scaleSet.has(id) ? online : 1;
      const bonus = Math.floor((flat + fromBase) * onlineScale * mult / peers);
      base[id] = clamp32(base[id] + bonus);
    }
  }

  // 5. 装备加成
  if (input.equipmentStats) {
    for (const [key, value] of Object.entries(input.equipmentStats)) {
      if (key in equipment && Number.isFinite(value)) equipment[key] += Math.trunc(value);
    }
  }

  // 6. 限时 Buff
  if (input.buffs) {
    for (const [key, entry] of Object.entries(input.buffs)) {
      if (entry && entry.remaining > 0 && entry.power > 0 && key in buffBag) {
        buffBag[key] += Math.trunc(entry.power);
      }
    }
  }

  // 7. 最终汇总与下限约束
  for (const schema of ATTRIBUTE_SCHEMAS) {
    const id = schema.id;
    let total = clamp32(base[id] + equipment[id] + buffBag[id]);
    if (schema.min !== undefined) total = Math.max(schema.min, total);
    final[id] = total;
  }

  return { base, equipment, buffs: buffBag, final };
}
