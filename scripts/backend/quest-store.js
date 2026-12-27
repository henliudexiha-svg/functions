import { ItemStack, ItemTypes, PlayerPermissionLevel, system, world } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { DEFAULT_SIDES, MAIN_COMPONENT } from "../data/quests.js";
import { mainDefinitions, sideDefinition } from "./quest-schema.js";

const PREFIX = "gold:side_quest/";
const SERIAL = "gold:side_quest_serial";
const archive = q => "gold:quest_version/" + q.id + "/" + q.version;
export const catalog = { mains: [], sides: new Map(), automatic: [], revision: 0 };

export function put(target, key, record) {
  const raw = JSON.stringify(record);
  if (encodeURIComponent(raw).replace(/%../g, "_").length > 32767) throw new Error("任务记录过大 " + key);
  target.setDynamicProperty(key, raw);
}

function validateItems(q) {
  for (const i of [...q.conditions, ...q.objectives, ...(q.rewards.items ?? [])]) {
    if (i.item && !ItemTypes.get(i.item)) throw new Error("未知物品 " + i.item);
  }
}

function refresh() {
  catalog.automatic = [...catalog.sides.values()].filter(q => q.auto && q.published);
  catalog.revision++;
}

function load() {
  const chapters = [];
  for (const type of ItemTypes.getAll()) {
    if (type.id.startsWith("minecraft:")) continue;
    try {
      const comp = new ItemStack(type).getComponent(MAIN_COMPONENT);
      if (comp) chapters.push(comp.customComponentParameters.params);
    } catch (error) { console.warn("[任务] 无法读取物品 " + type.id + " " + error); }
  }
  // 一章配置有误时不跳过该章解锁后续主线。
  try { catalog.mains = mainDefinitions(chapters); }
  catch (e) { catalog.mains = []; console.warn("[任务] 主线暂停加载 " + e); }

  if (world.getDynamicProperty(SERIAL) === undefined) {
    for (const q of DEFAULT_SIDES) {
      if (world.getDynamicProperty(PREFIX + q.id) === undefined) {
        put(world, PREFIX + q.id, sideDefinition({ ...q, version: 1 }));
      }
    }
    world.setDynamicProperty(SERIAL, Math.max(...DEFAULT_SIDES.map(q => q.id)));
  }
  const sides = new Map();
  for (const key of world.getDynamicPropertyIds()) {
    if (!key.startsWith(PREFIX)) continue;
    const q = sideDefinition(JSON.parse(world.getDynamicProperty(key)));
    if (key !== PREFIX + q.id || !Number.isInteger(q.version) || q.version < 1) throw new Error("任务编号或版本无效 " + key);
    sides.set(q.id, q);
  }
  const serial = world.getDynamicProperty(SERIAL);
  if (!Number.isInteger(serial) || serial < 102 || [...sides.keys()].some(id => id > serial)) {
    throw new Error("支线编号计数器异常");
  }
  catalog.sides = sides;
  catalog.error = undefined;
  snapshots.clear();
  refresh();
}

// 只在定义变更或玩家重进时读一次旧版本，离线玩家同样可结算原奖励。
const snapshots = new Map();
export function resolveSide(id, version) {
  const q = catalog.sides.get(id);
  if (!q || !version || version === q.version) return q;
  const key = archive({ id, version });
  if (!snapshots.has(key)) {
    const saved = sideDefinition(JSON.parse(world.getDynamicProperty(key)));
    if (saved.id !== id || saved.version !== version) throw new Error("支线历史版本不匹配 " + key);
    snapshots.set(key, saved);
  }
  return { ...snapshots.get(key), name: q.name, description: q.description, published: q.published };
}

export function manageQuests(player, action, data = {}) {
  if (player.playerPermissionLevel !== PlayerPermissionLevel.Operator) throw new Error("仅 OP 可管理任务");
  if (catalog.error) throw new Error(catalog.error);
  if (action === "list") return { mains: catalog.mains, sides: [...catalog.sides.values()] };
  const { id, expected, draft } = data;
  const old = catalog.sides.get(id);
  if (id !== undefined && (!old || old.version !== expected)) throw new Error("任务已更新，请重新打开");
  if (action === "delete" && old) {
    world.setDynamicProperty(PREFIX + id, undefined);
    catalog.sides.delete(id);
  } else if (action === "save") {
    const next = id ?? world.getDynamicProperty(SERIAL) + 1;
    const q = sideDefinition({ ...draft, id: next, version: (old?.version ?? 0) + 1 });
    validateItems(q);
    if (old) put(world, archive(old), old);
    else world.setDynamicProperty(SERIAL, next);
    put(world, PREFIX + next, q);
    catalog.sides.set(next, q);
  } else throw new Error("未知任务操作");
  refresh();
  eventBus.emit("quest:changed", {});
}

export function initQuestStore() {
  system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
    itemComponentRegistry.registerCustomComponent(MAIN_COMPONENT, {});
  });
  world.afterEvents.worldLoad.subscribe(() => {
    try { load(); }
    catch (error) {
      catalog.error = "任务配置载入失败，已暂停任务读写：" + error;
      console.warn(catalog.error);
    }
  });
  eventBus.on("quest:admin", ({ player, action, data, respond }) => {
    try { respond({ result: manageQuests(player, action, data) }); }
    catch (error) { respond({ error }); }
  });
}
