import { qualityItemName } from "../data/equipment.js";
import { plainText } from "../data/item-display.js";
import { equipmentDefinition } from "./equipment-quality.js";
import { getArmor, getWeapon } from "./equipment-service.js";
import { getTechniqueByItem } from "./technique-service.js";
import { otherItemDefinition, publishedQuality } from "./quality-definitions.js";
import { qualityDistribution } from "./crafting-rules.js";
import { itemValues } from "./item-quality.js";

export function outputDefinition(id) {
  const gear = getWeapon(id) ?? getArmor(id);
  return gear ? equipmentDefinition(qualityItemName(gear), gear.stats, gear)
    : otherItemDefinition(id, getTechniqueByItem(id));
}

export function stackName(stack) {
  return plainText(stack.nameTag || outputDefinition(stack.typeId)?.name || stack.typeId).split("\n")[0] || stack.typeId;
}

export function outputQuality(id, config, baseDefense) {
  if (!Object.prototype.hasOwnProperty.call(config.itemQuality ?? {}, id)) return publishedQuality(id, config, baseDefense);
  const definition = outputDefinition(id);
  if (!definition?.fields.some(f => !f.manualOnly)) throw new Error("产物没有可调整的品质属性 " + id);
  return { definition, tiers: config.itemQuality[id] };
}

export function qualityOptions(id, config, baseDefense, tiers) {
  const def = outputDefinition(id);
  if (!def?.fields.some(f => !f.manualOnly)) return;
  const list = tiers ?? outputQuality(id, config, baseDefense)?.tiers ?? [];
  const table = qualityDistribution(list, 1, def.fields);
  return {
    id, name: plainText(def.name), fields: def.fields.filter(f => !f.manualOnly), tiers: list,
    preview: table.map((tier, i) => ({
      chance: (tier.cumulative - (table[i - 1]?.cumulative ?? 0)) * 100,
      rows: itemValues(def, tier).rows,
    })),
  };
}
