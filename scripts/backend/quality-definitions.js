import { BUILTIN_CONSUMABLES } from "../data/consumables.js";
import { QUALITY_ARMOR } from "../data/equipment.js";
import { plainText, statLabel } from "../data/item-display.js";
import { getRealm } from "../data/realms.js";
import { TREASURE_BY_ITEM } from "../data/treasures.js";
import { equipmentDefinition, statFields } from "./equipment-quality.js";

const instant = { hp: "生命", mana: "灵力", shield: "护盾", insight: "领悟速度", exp: "修为", expRange: "修为" };
const buffNames = { attack: "攻击", defense: "防御", healthRegen: "快速回复", manaRegen: "快速回灵" };
const effectNames = { "minecraft:night_vision": "夜视", "minecraft:haste": "急迫", "minecraft:speed": "速度" };

function timedFields(spec) {
  const fields = [];
  for (const [index, buff] of (spec.buffs ?? []).entries()) {
    const id = fields.some(f => f.id === buff.kind) ? buff.kind + index : buff.kind;
    fields.push({ id, label: buffNames[buff.kind] ?? buff.kind, unit: "", base: buff.power,
      group: "buffs", index, key: "power", min: 0, timeId: id + "Seconds" });
  }
  for (const [index, effect] of (spec.effects ?? []).entries()) {
    const id = "effect" + index;
    const label = effectNames[effect.type] ?? effect.type;
    fields.push({ id, label: effect.seconds === undefined ? "常驻" + label : label, unit: "级",
      base: effect.amplifier + 1, group: "effects", index, key: "amplifier", min: 1, max: 256,
      timeId: effect.seconds === undefined ? undefined : id + "Seconds" });
  }
  // 时长单独编辑，卡片仍将时长排在对应数值后面。
  return fields.flatMap(field => field.timeId ? [field, {
    id: field.timeId, label: field.label + "时长", unit: "s", group: field.group, index: field.index,
    key: "seconds", base: spec[field.group][field.index].seconds, min: 1, max: 1000000, manualOnly: true,
  }] : [field]);
}

const pills = new Map();
export function registerConsumableQuality(spec) {
  if (spec.breakthrough) return;
  const fields = timedFields(spec);
  for (const [id, label] of Object.entries(instant)) {
    if (spec[id] === undefined) continue;
    fields.push({ id, label, base: spec[id], unit: id === "insight" ? "s" : "",
      min: ["exp", "expRange", "insight"].includes(id) ? 0 : undefined });
  }
  if (!fields.length) return;
  const name = plainText(spec.name || spec.item).replace(/^\[[A-Z]+[+?−-]*\]\s*/, "");
  pills.set(spec.item, { name, rarity: spec.rarity, fields, consumable: spec,
    kind: spec.kind ?? (spec.item.startsWith("minecraft:") ? "食物" : "丹药"), description: spec.description });
}
for (const spec of BUILTIN_CONSUMABLES) registerConsumableQuality(spec);

export function getPill(item) {
  return pills.get(item);
}

export function otherItemDefinition(item, technique) {
  const treasure = TREASURE_BY_ITEM.get(item);
  if (treasure) {
    return { name: plainText(treasure.name), rarity: treasure.rarity, kind: "筑基奇物", description: treasure.description,
      treasure, fields: [...statFields(treasure.stats), ...timedFields(treasure)] };
  }
  if (!technique) return getPill(item);
  const fields = [
    { id: "duration", label: "修行时间", unit: "s", base: technique.duration, min: 1 },
    { id: "manaCost", label: "所需灵力", unit: "", base: technique.manaCost, min: 0 },
    ...statFields(technique.attributes).map(field => ({ ...field, group: "attributes",
      suffix: technique.scaleWithOnline.has(field.id) ? " × 在线人数" : "" })),
    ...statFields(technique.baseDivisors).map(field => ({ id: "divisor_" + field.id, label: statLabel(field),
      prefix: "基础值的 1/", unit: "", base: field.base, group: "baseDivisors", key: field.id, min: 1 })),
  ];
  return { name: technique.name, rarity: technique.rarity, description: technique.description, technique,
    kind: plainText(technique.tier) + "功法", details: ["最低境界: " + plainText(getRealm(technique.minRealm).name)], fields };
}

export function publishedQuality(item, config, baseDefense) {
  if (item === QUALITY_ARMOR.item) {
    return {
      definition: equipmentDefinition(QUALITY_ARMOR.name, { defense: baseDefense }, QUALITY_ARMOR),
      tiers: config.quality.map(t => ({ ...t, attributes: t.defense ? ["defense"] : [] })),
    };
  }
  const definition = getPill(item);
  if (definition) return { definition, tiers: config.pillQuality?.[item] ?? [] };
}
