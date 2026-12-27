import { openQuestEditor } from "./quest-editor.js";
import { ItemTypes } from "@minecraft/server";
import { ActionFormData, MessageFormData } from "@minecraft/server-ui";
import { eventBus } from "../core/event-bus.js";
import {
  ATTRIBUTE_BY_ID, ATTRIBUTE_BY_LEGACY, ATTRIBUTE_SCHEMAS,
  MOB_ATTRIBUTES, MOB_COMBAT_ATTRIBUTES,
} from "../data/attributes.js";
import { FISHING_ROD, SKILL_TEMPLATES } from "../data/equipment.js";
import { showForm, showSchemaModal } from "./form-engine.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("../backend/mob-service.js").MobDefinition} MobDefinition */
/** @typedef {import("../backend/mob-service.js").MobItemDrop} MobItemDrop */
/** @typedef {import("../backend/mob-service.js").MobCombatStats} MobCombatStats */
/** @typedef {Omit<MobDefinition, "combat"> & { combat: Partial<MobCombatStats> }} MobDraft */
/** @typedef {import("./form-engine.js").FormFieldSchema} Field */

const PAGE_SIZE = 12;
const WEAPON_MODES = [
  ["近战", "melee"],
  ["远程投射", "projectile"],
  ...Object.keys(SKILL_TEMPLATES).map((id) => [`技能 ${id}`, id]),
];

/** @param {Player} player @param {string} title @param {string[]} buttons @param {string} [body] */
async function choose(player, title, buttons, body) {
  const form = new ActionFormData().title(title);
  if (body) form.body(body);
  for (const button of buttons) form.button(button);
  return (await showForm(player, form))?.selection;
}

/**
 * @param {Player} player
 * @param {Category} category
 * @param {"list" | "get" | "held" | "save" | "delete"} action
 * @param {{ key?: string, value?: unknown, expected?: unknown }} [data]
 */
function requestDefinition(player, category, action, data) {
  /** @type {{ response?: { result?: any, error?: unknown } }} */
  const request = {};
  eventBus.emit("definitions:request", {
    player, category, action, ...data,
    respond: (/** @type {{ result?: any, error?: unknown }} */ response) => { request.response = response; },
  });
  if (!request.response) throw new Error("玩法定义服务不可用。");
  if ("error" in request.response) throw request.response.error;
  return request.response.result;
}

/** @param {string} key @param {string} label @param {number} min @param {number | undefined} defaultValue @param {boolean} [required] @returns {Field} */
function intField(key, label, min, defaultValue, required = true) {
  return { key, label, min, defaultValue, required, type: "int" };
}

/** @param {Player} player @param {string} title @param {typeof ATTRIBUTE_SCHEMAS} schema @param {Record<string, number>} existing */
async function editStats(player, title, schema, existing) {
  const fields = schema.map((attr) => ({
    ...intField(attr.id, `${attr.label}（${attr.legacyKey}）`, -2147483648, existing[attr.id], false),
    placeholder: "留空保持，填 0 清零",
  }));
  const entries = await showSchemaModal(player, title, fields, "保存");
  if (!entries) return undefined;
  return { ...existing, ...Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== undefined)) };
}

/** @param {Record<string, number>} stats */
function describeStats(stats) {
  return ATTRIBUTE_SCHEMAS.filter(({ id }) => stats[id] !== undefined)
    .map(({ id, label, unit }) => `${label} ${stats[id]}${unit}`).join("\n") || "暂无属性";
}

/** @param {Player} player @param {string} item @param {boolean} isArmor */
async function editEquipment(player, item, isArmor) {
  const category = isArmor ? "armor" : "weapon";
  const { current: original, fallback } = requestDefinition(player, category, "get", { key: item });
  const base = original ?? fallback;
  const weapon = isArmor ? undefined : /** @type {import("../data/equipment.js").WeaponSpec | undefined} */ (base);
  const title = isArmor ? "防具" : "武器";
  /** @type {Field[]} */
  const fields = [
    { key: "name", type: "text", label: "名称", defaultValue: base?.name, required: true },
    intField("type", "类型编号", 1, base?.type, !isArmor),
    { key: "kind", type: "text", label: "显示类型（留空自动识别）", defaultValue: base?.kind },
    { key: "description", type: "text", label: "物品介绍（用 | 换行）", defaultValue: base?.description?.join("|") },
  ];
  if (!isArmor) {
    const mode = weapon?.skill ?? (weapon?.projectile ? "projectile" : "melee");
    fields.push(
      { key: "mode", type: "dropdown", label: "攻击方式", options: WEAPON_MODES.map(([label]) => label), defaultValue: Math.max(0, WEAPON_MODES.findIndex(([, id]) => id === mode)) },
      { key: "display", type: "text", label: "近战展示品 ID", placeholder: "留空使用原物品", defaultValue: mode === "melee" ? weapon?.display : undefined },
      intField("cooldown", "近战或技能冷却（tick）", 0, weapon?.projectile ? undefined : weapon?.cooldown, false),
      { key: "projectile", type: "text", label: "远程投射物 ID", defaultValue: weapon?.projectile },
      intField("data", "物品数据值（可选）", 0, weapon?.data, false),
    );
  }
  const fieldsValue = await showSchemaModal(player, `${title} · ${item}`, fields, "下一步");
  if (!fieldsValue) return;
  const stats = await editStats(player, `${fieldsValue.name} · 属性`, ATTRIBUTE_SCHEMAS, base?.stats ?? {});
  if (!stats) return;
  /** @type {Record<string, unknown>} */
  let value = { name: fieldsValue.name, type: fieldsValue.type, stats,
    kind: fieldsValue.kind, rarity: base?.rarity, description: (fieldsValue.description ?? "").split("|") };
  if (!isArmor) {
    const mode = WEAPON_MODES[fieldsValue.mode]?.[1];
    const projectile = mode === "projectile" ? fieldsValue.projectile : undefined;
    if (mode === "projectile" && !projectile) throw new Error("远程武器需要填写投射物 ID。");
    const skill = mode === "melee" || mode === "projectile" ? undefined : mode;
    value = {
      ...value,
      data: fieldsValue.data,
      projectile,
      skill,
      cooldown: projectile ? 0 : fieldsValue.cooldown,
      display: projectile ? item : (skill ? FISHING_ROD : fieldsValue.display || item),
      displayName: weapon?.displayName !== weapon?.name ? weapon?.displayName : undefined,
    };
  }
  requestDefinition(player, category, "save", { key: item, value, expected: original });
  player.sendMessage(`§a[${title}] 已保存 ${fieldsValue.name}。`);
}

/** @param {string} text */
function parseBaseDivisors(text) {
  if (!text) return {};
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('属性除数应使用 JSON，如 {"attack":7}。');
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("属性除数需要填写 JSON 对象。");
  for (const [key, value] of Object.entries(data)) {
    if ((!ATTRIBUTE_BY_ID.has(key) && !ATTRIBUTE_BY_LEGACY.has(key)) || !Number.isSafeInteger(value) || Number(value) < 1) {
      throw new Error(`属性除数 ${key} 需要填写已知属性和正整数。`);
    }
  }
  return data;
}

/** @param {Player} player @param {string} item */
async function editTechnique(player, item) {
  const { current: original, fallback } = requestDefinition(player, "technique", "get", { key: item });
  const base = original ?? fallback;
  /** @type {Field[]} */
  const fields = [
    { key: "name", type: "text", label: "功法名称", defaultValue: base?.name, required: true },
    { key: "tier", type: "text", label: "品阶标签", defaultValue: base?.tier ?? "§2练气", required: true },
    intField("minRealm", "最低境界等级", 1, base?.minRealm ?? 1),
    intField("duration", "领悟所需时间（秒）", 1, base?.duration),
    intField("manaCost", "领悟每秒消耗灵力", 0, base?.manaCost ?? 0),
    { key: "online", type: "text", label: "在线人数分摊属性（逗号分隔）", defaultValue: [...(base?.scaleWithOnline ?? [])].join(", ") },
    { key: "divisors", type: "text", label: "属性除数（JSON）", placeholder: '{"attack":7}', defaultValue: base && Object.keys(base.baseDivisors).length ? JSON.stringify(base.baseDivisors) : "" },
    intField("treasureType", "奇物加成编号（可选）", 1, base?.treasureBonus?.type, false),
    intField("multiplier", "奇物加成倍数（可选）", 1, base?.treasureBonus?.multiplier, false),
  ];
  if (!base) fields.unshift(intField("type", "功法编号", 1, undefined));
  const meta = await showSchemaModal(player, base ? `功法 · ${base.type} · ${item}` : `登记功法 · ${item}`, fields, "下一步");
  if (!meta) return;
  const { treasureType, multiplier, online, divisors, ...spec } = meta;
  if ((treasureType === undefined) !== (multiplier === undefined)) throw new Error("奇物编号和倍数需要一起填写。");
  const baseDivisors = parseBaseDivisors(divisors);
  const attributes = await editStats(player, `${meta.name} · 属性加成`, ATTRIBUTE_SCHEMAS, base?.attributes ?? {});
  if (!attributes) return;
  const value = {
    ...spec, rarity: base?.rarity, description: base?.description,
    type: base?.type ?? spec.type,
    attributes,
    baseDivisors,
    scaleWithOnline: online.split(/[,，]/u).map((/** @type {string} */ key) => key.trim()).filter(Boolean),
    treasureBonus: treasureType === undefined ? undefined : { type: treasureType, multiplier },
  };
  const saved = requestDefinition(player, "technique", "save", { key: item, value, expected: original });
  player.sendMessage(`§a[功法] 已保存 ${saved.name}（${saved.type}）。`);
}

/** @param {string} value */
function requireItemId(value) {
  const item = ItemTypes.get(value.includes(":") ? value : `minecraft:${value}`);
  if (!item) throw new Error(`世界里没有物品 ${value}。`);
  return item.id;
}

/** @param {Player} player @param {number} maxAmount @param {MobItemDrop} [prior] */
async function editDrop(player, maxAmount, prior) {
  const drop = await showSchemaModal(player, prior ? "修改掉落物" : "添加掉落物", [
    { key: "item", label: "物品 ID", type: "text", defaultValue: prior?.item, required: true },
    { key: "chance", label: "概率（%）", type: "text", defaultValue: prior?.chance ?? 100, required: true },
    { ...intField("min", "最小数量", 1, prior?.min ?? 1), max: maxAmount },
    { ...intField("max", "最大数量", 1, prior?.max ?? 1), max: maxAmount },
  ], "确认");
  if (!drop) return undefined;
  const chance = Number(drop.chance);
  if (!/^\d+(?:\.\d{1,2})?$/u.test(drop.chance) || chance > 100) throw new Error("概率必须在 0–100% 之间，最多两位小数。");
  if (drop.min > drop.max) throw new Error("最小数量不能大于最大数量。");
  return { item: requireItemId(drop.item), chance, min: drop.min, max: drop.max };
}

/** @param {MobDraft} spec */
function describeMob(spec) {
  const stats = MOB_ATTRIBUTES.map(({ key, label }) => `${label} ${spec[key]}`);
  for (const { key, label, unit } of MOB_COMBAT_ATTRIBUTES) {
    const value = spec.combat[key];
    if (value) stats.push(`${label} ${value}${unit}`);
  }
  stats.push(`物品掉落 · ${spec.itemDrops.length} 条规则`);
  return stats.join("\n");
}

/** @param {Player} player @param {MobItemDrop[]} rules @param {number} maxAmount */
async function editMobDrops(player, rules, maxAmount) {
  while (player.isValid) {
    const actions = ["添加掉落物", ...rules.map(({ item, chance, min, max }) => `${item} · ${chance}% · ${min}–${max} 个`), "返回"];
    const selected = await choose(player, "物品掉落", actions, "每条规则独立抽签，以保存后的配置结算。");
    if (selected === undefined || selected === actions.length - 1) return;
    try {
      if (selected === 0) {
        const added = await editDrop(player, maxAmount);
        if (added) rules.push(added);
        continue;
      }
      const index = selected - 1;
      const entry = rules[index];
      const action = await choose(player, entry.item, ["修改", "删除", "返回"]);
      if (action === 0) {
        const updated = await editDrop(player, maxAmount, entry);
        if (updated) rules[index] = updated;
      } else if (action === 1) {
        rules.splice(index, 1);
      }
    } catch (error) {
      player.sendMessage(`§c[怪物] ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/** @param {Player} player @param {string} name @param {MobDraft} [draft] */
async function editMobAttributes(player, name, draft) {
  const fields = MOB_ATTRIBUTES.map(({ key, label, min }) => intField(key, label, min, draft?.[key]));
  const values = await showSchemaModal(player, `${name}§r · 属性`, fields, "确认");
  if (!values) return undefined;
  const { maxHealth, attack, defense, healthRegen } = values;
  return { maxHealth, attack, defense, healthRegen };
}

/** @param {Player} player @param {MobDraft} draft */
async function editMobCombatAttributes(player, draft) {
  const fields = MOB_COMBAT_ATTRIBUTES.map(({ key, label, unit, min }) => ({
    ...intField(key, unit ? `${label}（${unit}）` : label, min, draft.combat[key] ?? 0, false),
    placeholder: "留空保持，填 0 清零",
  }));
  const values = await showSchemaModal(player, `${draft.name}§r · 战斗属性`, fields, "确认");
  if (!values) return;
  for (const { key } of MOB_COMBAT_ATTRIBUTES) {
    if (values[key] !== undefined) draft.combat[key] = values[key];
  }
}

/** @param {Player} player @param {string} name */
async function editMob(player, name) {
  const { current: original, maxDropAmount } = requestDefinition(player, "mob", "get", { key: name });
  /** @type {MobDraft | undefined} */
  let draft = original && { ...original, combat: { ...original.combat }, itemDrops: [...original.itemDrops] };
  if (!draft) {
    const stats = await editMobAttributes(player, name);
    if (!stats) return;
    draft = { name, ...stats, combat: {}, itemDrops: [] };
  }
  while (player.isValid) {
    const action = await choose(player, `${name}§r · 怪物`, ["修改属性", "战斗属性", "编辑掉落", "保存定义", "返回"], describeMob(draft));
    if (action === 0) {
      const stats = await editMobAttributes(player, name, draft);
      if (stats) draft = { ...draft, ...stats };
    } else if (action === 1) {
      await editMobCombatAttributes(player, draft);
    } else if (action === 2) {
      await editMobDrops(player, draft.itemDrops, maxDropAmount);
    } else if (action === 3) {
      requestDefinition(player, "mob", "save", { key: name, value: draft, expected: original });
      player.sendMessage(`§a[怪物] 已保存 ${name}§r。`);
      return;
    } else return;
  }
}

const CATEGORIES = {
  technique: {
    title: "功法",
    edit: editTechnique,
    describe: (/** @type {any} */ spec) => [
      `编号 ${spec.type}`,
      `${spec.tier}§r · 最低境界 ${spec.minRealm}`,
      `领悟 ${spec.duration} 秒 · 每秒 ${spec.manaCost} 灵力`,
      describeStats(spec.attributes),
    ].join("\n"),
  },
  weapon: {
    title: "武器",
    edit: (/** @type {Player} */ p, /** @type {string} */ id) => editEquipment(p, id, false),
    describe: (/** @type {any} */ spec) => [
      `编号 ${spec.type} · ${spec.projectile ?? spec.skill ?? "近战"}`,
      `冷却 ${spec.cooldown} tick · 展示品 ${spec.display}`,
      describeStats(spec.stats),
    ].join("\n"),
  },
  armor: {
    title: "防具",
    edit: (/** @type {Player} */ p, /** @type {string} */ id) => editEquipment(p, id, true),
    describe: (/** @type {any} */ spec) => describeStats(spec.stats),
  },
  mob: { title: "怪物", edit: editMob, describe: describeMob },
};

/** @typedef {keyof typeof CATEGORIES} Category */

/** @param {Player} player @param {Category} category @param {string} key */
async function showDefinition(player, category, key) {
  const config = CATEGORIES[category];
  const { current: definition } = requestDefinition(player, category, "get", { key });
  if (!definition) return;
  const title = `${definition.name}§r · ${config.title}`;
  const details = config.describe(definition);
  const body = category === "mob" ? details : `${key}§r\n${details}`;
  const action = await choose(player, title, ["修改", "删除", "返回"], body);
  if (action === 0) await config.edit(player, key);
  if (action === 1) {
    const prompt = new MessageFormData().title(`删除${config.title}`)
      .body(`从这个世界的配置中删除 ${definition.name}§r（${key}§r）？`)
      .button1("删除").button2("取消");
    if ((await showForm(player, prompt))?.selection !== 0) return;
    requestDefinition(player, category, "delete", { key, expected: definition });
    player.sendMessage(`§a[${config.title}] 已删除 ${definition.name}§r。`);
  }
}

/** @param {Player} player */
function viewedMobName(player) {
  const hit = player.getEntitiesFromViewDirection({ maxDistance: 12 })
    .sort((a, b) => a.distance - b.distance)
    .find(({ entity }) => entity.isValid && entity.typeId !== "minecraft:player" && entity.getComponent("minecraft:health"));
  return hit?.entity.nameTag || undefined;
}

/** @param {Player} player @param {Category} category */
async function pickDefinition(player, category) {
  const isMob = category === "mob";
  const item = isMob ? undefined : requestDefinition(player, category, "held");
  const result = await showSchemaModal(player, `添加${CATEGORIES[category].title}`, [{
    key: "key", type: "text", label: isMob ? "怪物完整名称（含颜色代码）" : "物品 ID",
    defaultValue: item, required: true,
  }], "下一步");
  if (!result) return undefined;
  return isMob ? result.key : requireItemId(result.key);
}

/** @param {Player} player @param {Category} category */
async function openCategory(player, category) {
  const config = CATEGORIES[category];
  let page = 0;
  while (player.isValid) {
    /** @type {[string, { name: string }][]} */
    const entries = requestDefinition(player, category, "list");
    const last = Math.max(0, Math.ceil(entries.length / PAGE_SIZE) - 1);
    page = Math.min(page, last);
    const actions = [{ label: "添加", run: async () => {
      const key = await pickDefinition(player, category);
      if (!key) return;
      if (requestDefinition(player, category, "get", { key }).current) await showDefinition(player, category, key);
      else await config.edit(player, key);
    } }];
    if (category === "mob") actions.push({ label: "读取准星指向的怪物", run: async () => {
      const name = viewedMobName(player);
      if (!name) throw new Error("请对准有名称的怪物，再打开这个编辑器。");
      if (requestDefinition(player, category, "get", { key: name }).current) await showDefinition(player, category, name);
      else await config.edit(player, name);
    } });
    for (const [key, spec] of entries.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)) {
      actions.push({ label: category === "mob" ? `${spec.name}§r` : `${spec.name}§r\n${key}`, run: () => showDefinition(player, category, key) });
    }
    if (page > 0) actions.push({ label: "上一页", run: async () => { page--; } });
    if (page < last) actions.push({ label: "下一页", run: async () => { page++; } });
    const buttons = [...actions.map(({ label }) => label), "返回"];
    const selected = await choose(player, `${config.title}定义`, buttons, `${entries.length} 条定义 · ${page + 1}/${last + 1} 页`);
    if (selected === undefined || selected === actions.length) return;
    try {
      await actions[selected].run();
    } catch (error) {
      if (player.isValid) player.sendMessage(`§c[${config.title}] ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/** @param {Player} player @param {Category} [category] */
export async function openDefinitionEditor(player, category) {
  if (category) return openCategory(player, category);
  const keys = /** @type {Category[]} */ (Object.keys(CATEGORIES));
  while (player.isValid) {
    const selection = await choose(player, "玩法定义编辑器", [...keys.map((key) => CATEGORIES[key].title), "任务编辑器", "关闭"]);
    if (selection === keys.length) {
      await openQuestEditor(player);
      continue;
    }
    if (selection === undefined || !keys[selection]) return;
    await openCategory(player, keys[selection]);
  }
}
