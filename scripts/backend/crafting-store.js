import { world } from "@minecraft/server";
import { readJsonProperty, writeJsonProperty } from "../core/storage.js";
import { CRAFT_DEFAULTS, CRAFT_LIMITS } from "../data/crafting.js";
import { QUALITY_ARMOR } from "../data/equipment.js";
import { qualityOptions } from "./crafting-outputs.js";
import { getArmor } from "./equipment-service.js";
import { indexConfig, locationKey } from "./crafting-rules.js";
import { checkMap, loadSamples, outputCodes, releaseTemplates, snapshotOutputs } from "./crafting-templates.js";

const CONFIG = "gold:craft_config";
const PREFIX = "gold:craft_state/";
const HISTORY = "gold:craft_history";
const SERIAL = "gold:craft_serial";
const SCHEMA = 1;

function read(key, fallback) {
  if (world.getDynamicProperty(key) === undefined) return fallback;
  const record = readJsonProperty(world, key, null);
  if (record?.schema !== SCHEMA) throw new Error("合成存档版本或内容异常 " + key);
  return record.value;
}

function byteCount(record) {
  return encodeURIComponent(JSON.stringify(record)).replace(/%../g, "_").length;
}

function checkSize(record, limit = 32767) {
  const bytes = byteCount(record);
  if (bytes > limit) throw new Error("合成记录过大 " + bytes + " 字节");
}

function write(key, value) {
  const record = { schema: SCHEMA, value };
  checkSize(record);
  writeJsonProperty(world, key, record);
}

export function serial() {
  const next = (world.getDynamicProperty(SERIAL) ?? 0) + 1;
  world.setDynamicProperty(SERIAL, next);
  return next;
}

const ids = refs => refs.failure ? [refs.success.id, refs.failure.id] : [refs.success.id];

export class CraftStore {
  constructor() {
    this.live = read(CONFIG, { version: 0, config: CRAFT_DEFAULTS, outputs: [] });
    this.index = indexConfig(this.live.config);
    this.states = new Map();
    this.history = read(HISTORY, []);
    for (const key of world.getDynamicPropertyIds()) {
      if (key.startsWith(PREFIX)) this.states.set(key.slice(PREFIX.length), read(key));
    }
  }

  // 始终先落盘再更换缓存。新版本只对下一批生效。
  publish(config, expected, change) {
    if (this.live.version !== expected) throw new Error("配置已更新，请重新打开");
    const index = indexConfig(config);
    checkMap(index, config, change ? this.index : undefined);
    const version = serial();
    const created = [];
    let next;
    try {
      const baseDefense = getArmor(QUALITY_ARMOR.item).stats.defense;
      for (const [item, tiers] of Object.entries(config.itemQuality ?? {})) {
        if (!Array.isArray(tiers) || !qualityOptions(item, config, baseDefense, tiers)) throw new Error("品质物品无效 " + item);
      }
      // 独立保存时只更新受影响的产物，避免修改台名时意外采纳箱子里的临时样品。
      const outputs = config.recipes.map(r => {
        const i = this.live.config.recipes.findIndex(old => old.id === r.id);
        const old = this.live.outputs[i];
        if (change && old && change.template !== r.id) {
          if (!change.item || (old.success.items && !old.success.items.includes(change.item))) return old;
          const { success } = loadSamples(old, config.restore);
          const codes = outputCodes(success, config, baseDefense);
          return { ...old, success: { ...old.success, codes } };
        }
        return snapshotOutputs(r, config, version, created, baseDefense);
      });
      next = { version, config, outputs, baseDefense };
      write(CONFIG, next);
    } catch (error) {
      releaseTemplates(created);
      throw error;
    }
    const old = this.live.outputs.flatMap(ids);
    this.live = next;
    this.index = index;
    this.release(old);
    return version;
  }

  release(old) {
    const used = new Set(this.live.outputs.flatMap(ids));
    for (const state of this.states.values()) {
      if (state.batch) for (const id of ids(state.batch.refs)) used.add(id);
    }
    releaseTemplates(old.filter(id => !used.has(id)));
  }

  state(entry) {
    return this.states.get(entry.key) ?? { work: entry.work, mana: 0 };
  }

  save(state) {
    const key = locationKey(state.work);
    if (state.batch || state.mana) {
      if (state.batch?.phase === "prepare") checkSize(state, 20000); // 给结算清单预留空间
      write(PREFIX + key, state);
      this.states.set(key, state);
    } else {
      world.setDynamicProperty(PREFIX + key, undefined);
      this.states.delete(key);
    }
  }

  finish(state) {
    const b = state.batch;
    const record = {
      id: b.id, player: b.name, work: state.work, recipe: b.recipe.id, recipeName: b.recipe.name, version: b.version,
      mana: b.mana, cost: b.cost, wins: b.result.wins, losses: b.result.losses,
      xp: b.result.xp, credit: b.credit, drops: b.spawned,
      commands: b.commandIndex, failed: b.failed,
    };
    const history = [record, ...this.history.filter(x => x.id !== b.id)].slice(0, CRAFT_LIMITS.history);
    // 超长自定义名称可能使多条历史超过单属性容量，不让历史阻塞已结算的台。
    while (history.length > 1 && byteCount({ schema: SCHEMA, value: history }) > 32767) history.pop();
    write(HISTORY, history);
    this.history = history;
    this.save({ work: state.work, mana: 0 });
    if (b.version !== this.live.version) this.release(ids(b.refs));
  }
}
