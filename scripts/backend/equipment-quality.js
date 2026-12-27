import { equipmentKind } from "../data/item-display.js";
import { ATTRIBUTE_SCHEMAS } from "../data/attributes.js";
import { readQuality } from "./item-quality.js";

export function statFields(stats) {
  return ATTRIBUTE_SCHEMAS.filter(a => Number.isFinite(stats[a.id]))
    .map(a => ({ id: a.id, label: a.label, unit: a.unit, base: stats[a.id] }));
}

export function equipmentDefinition(name, stats, source) {
  return { name, rarity: source.rarity, fields: statFields(stats), kind: equipmentKind(source), description: source.description ?? [] };
}

export function equipmentStats(stack, stats) {
  try {
    const marker = readQuality(stack);
    if (!marker) return stats;
    return { ...stats, ...marker.stats };
  } catch { return stats; }
}
