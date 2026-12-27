import { itemCard, plainText, qualityColor, statLabel, statText } from "../data/item-display.js";

// 物品只带短码。世界里每种效果快照只存一次，旧码不随配方发布而失效。
const PREFIX = "gold:quality_v2/";
// 32 位短码转为八个十六进制颜色码，前置版本标记，末尾重置颜色。
const HIDDEN_TAG = /§r§8§2((?:§[0-9a-f]){8})§r$/;
let storage;
const records = new Map();

export function initQualityStore(world) {
  storage = world;
  records.clear();
}

export function qualityCode(stack) {
  let code;
  for (const line of stack.getLore()) {
    const hidden = HIDDEN_TAG.exec(line);
    if (!hidden) continue;
    if (code) return null;
    code = Number.parseInt(hidden[1].replace(/§/g, ""), 16).toString(36);
  }
  return code;
}

function recordCode(raw) {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) hash = Math.imul(hash ^ raw.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

function lookup(item, code) {
  const raw = storage.getDynamicProperty(PREFIX + code);
  let cached = records.get(code);
  if (!cached || cached.raw !== raw) {
    if (typeof raw !== "string" || recordCode(raw) !== code) throw new Error("缺少品质记录或记录损坏");
    cached = { raw, record: JSON.parse(raw) };
    records.set(code, cached);
  }
  const { record } = cached;
  if (record.item !== item) throw new Error("品质标识与物品不匹配");
  return record;
}

// 配方可能仍引用上一版的品质快照。启动前检查，避免扣料后才发现无法发放。
export function requireQualityRecords(codes) {
  const unique = new Set(Object.values(codes ?? {}).flat());
  for (const code of unique) {
    const raw = storage.getDynamicProperty(PREFIX + code);
    if (typeof raw !== "string" || recordCode(raw) !== code) {
      throw new Error("品质记录已失效，请重新发布合成配置");
    }
  }
}

export function readQuality(stack) {
  const code = qualityCode(stack);
  if (code === undefined) return;
  if (!code) throw new Error("物品有重复品质标识");
  return lookup(stack.typeId, code);
}

function applyRecord(stack, record, code) {
  const lines = [...record.lines];
  const hex = Number.parseInt(code, 36).toString(16).padStart(8, "0");
  const tag = "§8§2" + hex.replace(/./g, "§$&") + "§r";
  // 固定放在类型行末，空白行和介绍换行不影响标识。
  lines[1] += tag;
  if (lines.length > 20 || lines.some(line => line.length > 50)) throw new Error("品质介绍超过 20 行或单行超过 50 字符");
  stack.nameTag = record.generatedName;
  stack.setLore(lines);
  if (qualityCode(stack) !== code) throw new Error("品质标识写入失败");
}

// 发布时已校验每个槽位。发放只根据快照短码还原，不再依赖当前配置。
export function makeOutput(sample, code, amount) {
  const stack = sample.clone();
  if (code) applyRecord(stack, lookup(stack.typeId, code), code);
  stack.amount = amount;
  return stack;
}

function restoreBase(stack, record) {
  stack.setLore(record.originalLore);
  if (stack.nameTag === record.generatedName) stack.nameTag = record.originalName ?? undefined;
}

// 样品的介绍排在属性前。已由定义管控的数值只显示一次。
function descriptionLines(definition, originalLore) {
  const labels = new Set(definition.fields.flatMap(field => [field.label, statLabel(field)]));
  const lines = [...(definition.description ?? [])];
  for (const raw of originalLore) {
    const line = plainText(raw);
    if (!line) continue;
    const label = line.match(/^(\S+?)(?:[：:]\s*|\s+)[+-]?\d/)?.[1]
      ?? line.match(/^[+-]?\d+%?\s+(\S+)$/)?.[1];
    if (!labels.has(label) && !definition.description?.includes(line)) lines.push(line);
  }
  return lines;
}

function validateValue(field, value) {
  const values = Array.isArray(field.base) ? value : [value];
  if (!Array.isArray(values) || values.length !== (Array.isArray(field.base) ? 2 : 1)
      || !values.every(n => Number.isInteger(n) && n >= (field.min ?? -2147483648) && n <= (field.max ?? 2147483647))
      || values[0] > values[1]) throw new Error(field.label + " 数值或范围无效");
}

function customBases(fields, values) {
  if (!values || typeof values !== "object" || Array.isArray(values)
      || Object.keys(values).some(id => !fields.some(f => f.id === id))) throw new Error("该物品不支持所填属性");
  const overrides = {};
  for (const field of fields) {
    const { id, base } = field;
    if (!Object.prototype.hasOwnProperty.call(values, id)) continue;
    validateValue(field, values[id]);
    if (JSON.stringify(values[id]) !== JSON.stringify(base)) overrides[id] = values[id];
  }
  return Object.keys(overrides).length ? overrides : undefined;
}

// 只改快照。消耗品按服用时结算，功法和奇物在消耗时交给玩家档案。
export function itemValues(definition, tier, overrides) {
  const { fields, consumable, treasure, technique } = definition;
  const stats = {}, rows = [...(definition.details ?? [])], attributes = [];
  const effect = consumable && { ...consumable, buffs: consumable.buffs?.map(b => ({ ...b })) };
  const treasureItem = treasure && { id: treasure.id, stats };
  const techniqueItem = technique && { type: technique.type, attributes: {}, baseDivisors: {} };
  const target = effect ?? treasureItem ?? techniqueItem;
  if (target && (consumable ?? treasure)?.effects) target.effects = (consumable ?? treasure).effects.map(e => ({ ...e }));
  const bases = Object.fromEntries(fields.map(f => [f.id, overrides?.[f.id] ?? f.base]));
  for (const field of fields) {
    const { id, group, key, index, timeId } = field;
    const base = bases[id];
    const selected = tier.attributes.includes(id);
    if (selected) attributes.push(id);
    const multiplier = selected ? tier.multiplier : 1;
    const scale = n => Math.floor(n * multiplier);
    const value = Array.isArray(base) ? base.map(scale) : scale(base);
    validateValue(field, value);
    if (id === "expRange") {
      effect.expRange = base;
      effect.expMultiplier = multiplier;
    } else if (index !== undefined) {
      target[group][index][key] = key === "amplifier" ? value - 1 : value;
    } else if (group) {
      target[group][key ?? id] = value;
    } else if (effect || techniqueItem) {
      target[id] = value;
    } else stats[id] = value;
    if (!field.manualOnly) rows.push(statText({ ...field, base, seconds: bases[timeId] }, value));
  }
  return { rows, attributes, stats, effect, techniqueItem, treasureItem };
}

export function changeQuality(sample, definition, tier, values) {
  const stack = sample.clone();
  const previous = readQuality(stack);
  if (previous) restoreBase(stack, previous);
  if (!tier) return stack;
  const overrides = customBases(definition.fields, values ?? previous?.overrides ?? {});
  if (!overrides && tier.baseOnly) return stack;
  if (typeof tier.name !== "string" || !tier.name.trim() || !plainText(tier.name) || plainText(tier.name).length > 32 || /[\r\n]/.test(tier.name)
      || !Number.isFinite(tier.multiplier) || tier.multiplier <= 0) throw new Error("请填写有效品质名与正数倍率");
  const { fields, kind, rarity } = definition;
  if (!Array.isArray(tier.attributes) || tier.attributes.some(id => !fields.some(a => a.id === id && !a.manualOnly))) {
    throw new Error("该物品不支持所选属性");
  }
  const originalName = stack.nameTag ?? null;
  const originalLore = [...stack.getLore()];
  const { rows, ...result } = itemValues(definition, tier, overrides);
  const color = qualityColor(tier.name, tier.color);
  const { title: generatedName, lines } = itemCard({
    name: originalName || definition.name, quality: tier.name, color, kind, rarity,
    description: descriptionLines(definition, originalLore), stats: rows,
  });
  if (result.effect) result.effect.name = generatedName;
  // 保存原名和原介绍供移除品质使用，数量、合成批次和概率不参与短码。
  const record = { item: stack.typeId, id: tier.id, name: plainText(tier.name), color, multiplier: tier.multiplier,
    baseOnly: tier.baseOnly, overrides, originalName, originalLore, generatedName, lines, ...result };
  const raw = JSON.stringify(record);
  const code = recordCode(raw);
  applyRecord(stack, record, code);
  const key = PREFIX + code;
  const saved = storage.getDynamicProperty(key);
  if (saved !== undefined && saved !== raw) throw new Error("品质短码冲突，未覆盖原有品质");
  if (saved === undefined) {
    storage.setDynamicProperty(key, raw);
    if (storage.getDynamicProperty(key) !== raw) throw new Error("品质记录保存失败");
  }
  return stack;
}
