import { qualityItemName } from "../data/equipment.js";
import { heldQualityItem, writeHeldQualityItem } from "./equipment-service.js";
import { equipmentDefinition } from "./equipment-quality.js";
import { changeQuality, initQualityStore, readQuality, requireQualityRecords } from "./item-quality.js";
import { itemTitle } from "../data/item-display.js";
import { getTechniqueByItem } from "./technique-service.js";
import { otherItemDefinition } from "./quality-definitions.js";
import { outputQuality, qualityOptions, stackName } from "./crafting-outputs.js";
import { PlayerPermissionLevel, world } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { CRAFT_LIMITS, STATION_DEFAULTS } from "../data/crafting.js";
import { getProfile, saveProfile } from "./player-state.js";
import { animationsFor, guideGrid, locationKey, matchGrid, preview, qualityDistribution, successPosition } from "./crafting-rules.js";
import { blockAt, clearSampleCache, describe, inspectTemplate, isWorkBlock, readSlots, summarize } from "./crafting-templates.js";
import { CraftStore } from "./crafting-store.js";
import { startBatch, stepBatch } from "./crafting-batch.js";

const editing = new Set();
const gestures = new Map(), warnings = new Map(), previews = new Map();
let store;
let cursor = 0;

function warn(key, error) {
  const message = String(error);
  if (warnings.get(key) === message) return;
  warnings.set(key, message);
  console.warn("[合成] " + key + " " + message);
}

function clearPlayer(id) {
  if (gestures.delete(id)) eventBus.emit("craft:view", { id });
}

function defaultEstimate(player, recipeId) {
  const entry = standing(player);
  if (!entry?.recipes.some(r => r.id === recipeId)) return {};
  const state = store.state(entry);
  if (state.batch) return {};
  const match = matchGrid(readSlots(entry.work, "work").slots, entry.recipes, p => readSlots(p, "material").slots);
  if (match.recipe?.id !== recipeId) return {};
  return { current: { stationId: entry.station.id, recipeId, level: progress(player, match.recipe).level,
    count: match.count, mana: state.mana } };
}

function estimate(query) {
  const { config, baseDefense } = store.live;
  const { stationId, recipeId, count, level, mana } = query;
  const station = stationId ? config.stations.find(s => s.id === stationId) : { ...STATION_DEFAULTS, recipeIds: [recipeId] };
  const recipe = config.recipes.find(r => r.id === recipeId);
  if (!station?.recipeIds.includes(recipeId) || !recipe) throw new Error("台未绑定所选配方");
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(level) || level < 1
      || !Number.isFinite(mana) || mana < 0) throw new Error("请检查试算参数");
  const odds = preview(recipe, station, level, count, mana);
  if (odds.error) throw new Error(odds.error);
  const grid = readSlots(recipe.material, "material").slots;
  const cost = grid.map((s, i) => s && [i + 1, stackName(s), s.amount * count]).filter(Boolean);
  const power = recipe.scaleQuality ? level / recipe.recipeLevel : 1;
  const refs = store.live.outputs[config.recipes.indexOf(recipe)];
  const probability = (list, i) => (list[i].cumulative - (list[i - 1]?.cumulative ?? 0)) * 100;
  const quality = [];
  for (const item of outputIds(refs)) {
    const group = outputQuality(item, config, baseDefense);
    if (!group?.tiers.length) continue;
    const fields = group.definition.fields;
    const base = qualityDistribution(group.tiers, 1, fields);
    const adjusted = qualityDistribution(group.tiers, power, fields);
    adjusted.forEach((t, i) => quality.push({
      name: group.definition.name + " · " + t.name, base: probability(base, i), adjusted: probability(adjusted, i),
    }));
  }
  return { ...odds, cost, quality, success: refs.success.summary, failure: refs.failure?.summary ?? [] };
}

function outputIds(refs) {
  return refs.success.items ?? [...new Set(JSON.parse(refs.success.fingerprint).filter(Boolean).map(s => s[0]))];
}

function editQuality(player, action, expected, query) {
  const target = heldQualityItem(player);
  const { selected, slot, stack, display, definition } = target;
  const { version, config, baseDefense } = store.live;
  const base = definition ? equipmentDefinition(qualityItemName(definition), definition.stats, definition)
    : otherItemDefinition(stack.typeId, getTechniqueByItem(stack.typeId));
  if (!base?.fields.length) throw new Error("此物品未登记可编辑属性");
  const name = itemTitle(base.name, base.rarity);
  const stamp = JSON.stringify([version, selected, slot, base, describe([stack, display]),
    stack.lockMode, stack.keepOnDeath]);
  const current = readQuality(stack);
  const group = outputQuality(stack.typeId, config, baseDefense);
  const tiers = group?.tiers ?? [];
  if (action === "quality-read") {
    return {
      stamp, name: stack.nameTag || name, amount: stack.amount, linked: Boolean(display),
      current: current && { color: current.color, name: current.name, multiplier: current.multiplier, attributes: current.attributes },
      tiers, kind: base.kind, attributes: base.fields.map(field => ({
        ...field, base: current?.overrides?.[field.id] ?? field.base,
      })),
    };
  }
  if (expected !== stamp) throw new Error("手持物品或配置已变化，请重新打开品质更改器");
  let tier;
  if (query.mode === "published") {
    tier = tiers.find(t => t.id === query.id);
    if (!tier) throw new Error("未找到已发布的品质");
  } else if (query.mode === "custom") {
    tier = { id: "manual", name: query.name, color: query.color, multiplier: query.multiplier, attributes: query.attributes };
  } else if (query.mode === "attributes") {
    if (!query.values || base.fields.some(field => !Object.prototype.hasOwnProperty.call(query.values, field.id))) throw new Error("请填写所有基础属性");
    tier = current ?? { id: "base", baseOnly: true, name: "普通", multiplier: 1, attributes: [] };
  } else if (query.mode !== "clear" || !current) throw new Error("无效的品质操作");
  const next = changeQuality(stack, base, tier, query.mode === "attributes" ? query.values : undefined);
  writeHeldQualityItem(target, next);
  return { name: next.nameTag || name };
}

// 登记和实际合成共用脚下方块判定，准星只取第一处命中，不穿墙寻找容器。
function standingPosition(player) {
  const block = player.getBlockStandingOn();
  if (block?.typeId === "minecraft:netherite_block") return { ...block.location, dimension: player.dimension.id };
}

function stationPosition(player, config) {
  const stand = standingPosition(player);
  const target = player.getBlockFromViewDirection()?.block;
  const work = isWorkBlock(target) ? { ...target.location, dimension: player.dimension.id } : undefined;
  if (!stand) return { work, hint: "请站在下界合金块上" };
  if (!work) return { stand, hint: "请用准星对准投掷器或发射器" };
  const keys = new Set([locationKey(stand), locationKey(work)]);
  for (const station of config.stations) {
    for (const pair of station.positions) {
      if (keys.has(locationKey(pair.stand))) return { stand, work, hint: "站位已登记在 " + (station.name || station.id) };
      if (keys.has(locationKey(pair.work))) return { stand, work, hint: "容器已登记在 " + (station.name || station.id) };
    }
  }
  if (config.restore && keys.has(locationKey(config.restore))) return { hint: "位置与恢复点重叠" };
  for (const r of config.recipes) {
    if ([r.material, r.failed, r.material && successPosition(r.material)].some(p => p && keys.has(locationKey(p)))) {
      return { hint: "位置与配方 " + r.id + " 的模板重叠" };
    }
  }
  return { pair: { stand, work } };
}

export function initCraftingService() {
  initQualityStore(world);
  world.afterEvents.worldLoad.subscribe(() => {
    editing.clear();
    previews.clear();
    clearSampleCache();
    for (const id of gestures.keys()) clearPlayer(id);
    store = new CraftStore();
  });
  world.afterEvents.playerLeave.subscribe(({ playerId }) => {
    editing.delete(playerId);
    clearPlayer(playerId);
    previews.delete(playerId);
  });
  eventBus.on("craft:resume", ({ id }) => editing.delete(id));
  eventBus.on("craft:admin", ({ player, action, expected, config, choices, query, respond }) => {
    try {
      if (!player.isValid || player.playerPermissionLevel !== PlayerPermissionLevel.Operator) throw new Error("仅 OP 可配置合成");
      if (!store) throw new Error("合成存档未就绪");
      if (action === "quality-read" || action === "quality-write") {
        respond(editQuality(player, action, expected, query));
      } else if (action === "station-position") {
        respond(stationPosition(player, config));
      } else if (action === "editing") {
        clearPlayer(player.id);
        editing.add(player.id);
        respond({ ok: true });
      } else if (action === "template") {
        const target = query?.material ?? player.getBlockFromViewDirection()?.block?.location;
        if (!target) throw new Error("请对准材料投掷器或发射器");
        const material = query?.material ?? { ...target, dimension: player.dimension.id };
        respond(inspectTemplate(material, query?.failed));
      } else if (action === "qualities") {
        const items = new Set(store.live.outputs.flatMap(outputIds));
        const options = id => qualityOptions(id, store.live.config, store.live.baseDefense, query?.tiers);
        if (query?.id && !items.has(query.id)) throw new Error("产物已变更，请重新打开");
        respond({ items: (query?.id ? [query.id] : [...items]).map(options).filter(Boolean) });
      } else if (action === "publish" || action === "save") {
        const version = store.publish(JSON.parse(JSON.stringify(config)), expected, action === "save" ? query ?? {} : undefined);
        for (const id of gestures.keys()) clearPlayer(id);
        respond({ version });
      } else if (action === "estimate") {
        respond(estimate(query));
      } else if (action === "current") {
        respond(defaultEstimate(player, query.recipeId));
      } else if (action === "preview") {
        previews.set(player.id, { work: previewWork(player), animations: animationsFor(choices), tick: 0 });
        respond({ ok: true });
      } else if (action === "config") {
        const { config, version } = store.live;
        respond({ config: JSON.parse(JSON.stringify(config)), version });
      } else if (action === "read") {
        respond(JSON.parse(JSON.stringify({ ...store.live, states: [...store.states.values()],
          history: store.history, warnings: [...warnings] })));
      } else throw new Error("未知操作");
    } catch (error) { respond({ error: String(error) }); }
  });
}

function inject(state, player, entry, budget) {
  const { perRefresh, capacity } = store.live.config.settings;
  const { efficiency } = entry.station;
  const profile = getProfile(player);
  const amount = Math.min(perRefresh, profile.mana, Math.floor((capacity - state.mana) / efficiency));
  if (!(amount > 0)) return state;
  const next = { ...state, mana: state.mana + amount * efficiency };
  const previous = profile.mana;
  try {
    profile.mana -= amount;
    saveProfile(player, profile);
    store.save(next);
  } catch (error) {
    profile.mana = previous;
    saveProfile(player, profile);
    throw error;
  }
  eventBus.emit("craft:inject", { work: entry.work, budget });
  return next;
}

function progress(player, recipe) {
  const { level = 1, exp = 0 } = getProfile(player).crafts?.["craft/" + recipe.progress] ?? {};
  return { level: Math.min(level, recipe.levels.length + 1), exp, next: recipe.levels[level - 1], category: recipe.category };
}

function offerBook(player, entry, gesture, read) {
  const recipes = entry.recipes.map(r => ({
    id: r.id, name: r.name, cost: r.cost, minLevel: r.minLevel, ...progress(player, r),
    grid: summarize(read(r.material)), products: store.live.outputs[store.live.config.recipes.indexOf(r)].success.summary,
  }));
  gesture.armed = false;
  gesture.browsing = true;
  eventBus.emit("craft:book", { player, recipes, station: entry.station.name ?? entry.station.id,
    close(selected) {
      gesture.browsing = false;
      if (selected === null || recipes.some(r => r.id === selected)) gesture.selected = selected;
    } });
}

function inspect(player, entry, launch, down, cache, gesture, browse) {
  let state = store.state(entry);
  if (state.batch) {
    const b = state.batch;
    return { busy: true, name: b.recipe.name, age: b.age, duration: b.animations.process?.duration,
      review: b.pending || b.phase === "prepare", id: b.id };
  }
  if (!entry.recipes.length) return { error: "此台尚未绑定配方" };
  const work = readSlots(entry.work, "work");
  cache.empty.set(entry.key, !work.slots.some(Boolean));
  const read = p => {
    const key = locationKey(p);
    if (launch || !cache.material.has(key)) cache.material.set(key, readSlots(p, "material").slots);
    return cache.material.get(key);
  };
  const match = matchGrid(work.slots, entry.recipes, read);
  if (match.empty || match.mismatch) {
    gesture.armed = false;
    if (browse) offerBook(player, entry, gesture, read);
    const station = entry.station.name ?? entry.station.id;
    const lead = entry.recipes[0];
    if (match.empty && !gesture.selected) return {
      empty: true, station, mana: state.mana, size: entry.recipes.length,
      ...(entry.recipes.every(r => r.progress === lead.progress) ? progress(player, lead) : {}),
    };
    const { recipe, cells, grid } = guideGrid(work.slots, entry.recipes, read, gesture.selected);
    if (!grid.some(Boolean)) return { error: "材料模板为空，请联系管理员" };
    const slot = cells.findIndex(c => c !== "ok" && c !== "empty");
    const need = grid[slot];
    return { cells, slot, name: recipe.name, selected: !!gesture.selected,
      item: need && stackName(need), amount: need && need.amount - (cells[slot] === "short" ? work.slots[slot].amount : 0) };
  }
  if (match.error) return match;
  const { recipe, count } = match;
  const { level } = progress(player, recipe);
  let odds = preview(recipe, entry.station, level, count, state.mana);
  if (odds.error) return odds;
  if (down && !launch) {
    state = inject(state, player, entry, cache.budget);
    odds = preview(recipe, entry.station, level, count, state.mana);
  }
  const refs = store.live.outputs[store.live.config.recipes.indexOf(recipe)];
  if (launch && !odds.gap) {
    requireQualityRecords(refs.success.codes);
    startBatch(store, state, player, { ...match, level, refs, ...odds }, work);
    return { busy: true, name: recipe.name, age: 0, duration: store.state(entry).batch.animations.process?.duration };
  }
  return { ...odds, name: recipe.name, count, level, mana: state.mana, cost: recipe.cost,
    armed: gesture.armed, full: state.mana + entry.station.efficiency > store.live.config.settings.capacity,
    remaining: getProfile(player).mana, products: refs.success.summary };
}

function standing(player) {
  const stand = standingPosition(player);
  if (!stand) return;
  const entry = store.index.stands.get(locationKey(stand));
  if (entry?.station.enabled) return entry;
}

function previewWork(player) {
  let entry = standing(player);
  if (!entry) {
    const target = player.getBlockFromViewDirection()?.block;
    const anchor = target?.typeId === "minecraft:respawn_anchor";
    if (isWorkBlock(target) || anchor) {
      const { x, y, z } = target.location;
      entry = store.index.works.get(locationKey({ x, y: anchor ? y - 1 : y, z, dimension: player.dimension.id }));
    }
  }
  if (!entry?.station.enabled) throw new Error("请站在已启用的丹炉站位上，或对准丹炉容器或炉顶重生锚");
  if (!isWorkBlock(blockAt(entry.work))) throw new Error("丹炉的投掷器或发射器已被移除");
  return entry.work;
}

function sample(player, refresh, cache) {
  const id = player.id;
  if (editing.has(id) || (!refresh && !gestures.has(id))) return;
  const entry = standing(player);
  const prev = gestures.get(id);
  if (prev && prev.key !== entry?.key) clearPlayer(id);
  if (!entry || (!refresh && !gestures.has(id))) return;
  const gesture = gestures.get(id) ?? { key: entry.key, armed: false };
  gestures.set(id, gesture);
  const browse = player.isSneaking && !gesture.sneaking;
  gesture.sneaking = player.isSneaking;
  if (gesture.browsing) return;
  const { down, up } = store.live.config.settings;
  const angle = player.getRotation().x;
  const busy = store.state(entry).batch;
  if (busy) gesture.armed = false;
  else if (angle >= down) gesture.armed = true;
  const launch = gesture.armed && angle <= up;
  if (!launch && !refresh && !browse && !busy) return;
  if (launch) gesture.armed = false;
  try {
    const view = inspect(player, entry, launch, refresh && angle >= down, cache, gesture, browse);
    if (view.error || view.busy) gesture.armed = false;
    eventBus.emit("craft:view", { id, view });
    warnings.delete(entry.key);
  } catch (error) {
    gesture.armed = false;
    warn(entry.key, error);
    eventBus.emit("craft:view", { id, view: { error: String(error) } });
  }
}

function clean(state, players, refresh, cache) {
  const p = state.work;
  const nearby = players.some(player => {
    if (player.dimension.id !== p.dimension) return false;
    const { x, y, z } = player.location;
    return (p.x + 0.5 - x) ** 2 + (p.y + 0.5 - y) ** 2 + (p.z + 0.5 - z) ** 2 <= 100;
  });
  if (!nearby) return store.save({ work: p, mana: 0 });
  if (!refresh) return;
  const empty = cache.empty.get(locationKey(p)) ?? !readSlots(p, "work").slots.some(Boolean);
  if (!empty) {
    if (state.decay) store.save({ work: p, mana: state.mana });
    return;
  }
  const decay = state.decay ?? { base: state.mana, steps: -1 };
  const steps = decay.steps + 1;
  const mana = decay.base * (20 - Math.floor(steps / 2)) / 20;
  store.save({ ...state, mana, decay: { ...decay, steps } });
}

export function tickCrafting(players, tick) {
  if (!store || (!store.index.stands.size && !store.states.size && !previews.size)) return;
  const refresh = tick % 10 === 0;
  const budget = { ...CRAFT_LIMITS };
  const cache = { empty: new Map(), material: new Map(), budget };
  const online = new Map();
  for (const player of players) {
    if (!player.isValid) continue;
    online.set(player.id, player);
    try { sample(player, refresh, cache); }
    catch (error) { clearPlayer(player.id); warn(player.id, error); }
  }
  const active = [...online.values()];
  const states = [...store.states.values()];
  if (states.length) cursor = (cursor + 1) % states.length;
  for (let i = 0; i < states.length; i++) {
    const state = states[(cursor + i) % states.length];
    const key = locationKey(state.work) + "/运行";
    try {
      if (state.batch) stepBatch(store, state, online, budget);
      else clean(state, active, refresh, cache);
      warnings.delete(key);
    } catch (error) { warn(key, error); }
  }
  for (const [id, demo] of previews) {
    const { work, animations } = demo;
    if (++demo.tick <= (animations.process?.duration ?? 0)) {
      eventBus.emit("craft:frame", { work, animation: animations.process, tick: demo.tick, budget });
    } else {
      eventBus.emit("craft:result", { work, animations, wins: 1, losses: 1, budget });
      previews.delete(id);
    }
  }
}
