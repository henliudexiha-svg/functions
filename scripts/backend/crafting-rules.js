import { qualityColor, plainText } from "../data/item-display.js";
import { getPill } from "./quality-definitions.js";
import { CRAFT_ANIMATIONS, CRAFT_DIMENSIONS } from "../data/crafting.js";

export const locationKey = ({ dimension, x, y, z }) => [dimension, x, y, z].join("/");
export const successPosition = p => ({ ...p, y: p.y + 2 });
const positive = n => Number.isFinite(n) && n > 0;
const integer = n => Number.isSafeInteger(n) && n >= 0;
const label = s => typeof s === "string" && s.trim() && s.length <= 64;
const percent = n => Number.isFinite(n) && n >= 0 && n <= 100;
const requireRule = (ok, message) => { if (!ok) throw new Error(message); };

function validateLocation(p) {
  requireRule(p && CRAFT_DIMENSIONS.includes(p.dimension)
    && [p.x, p.y, p.z].every(Number.isSafeInteger), "需要有效维度与整数方块坐标");
}

function validateReward({ xp, commands }, id) {
  const range = Array.isArray(xp) ? xp : [xp, xp];
  requireRule(range.length === 2 && range.every(integer) && range[0] <= range[1]
    && range[1] <= 2147483647, id + " 经验范围无效");
  let sum = 0;
  requireRule(Array.isArray(commands), id + " 命令池无效");
  for (const { name, chance, command } of commands) {
    requireRule(label(name) && percent(chance) && Number(chance.toFixed(2)) === chance
      && typeof command === "string" && command.trim() && !/[\r\n]/.test(command), id + " 命令或概率无效");
    sum += Math.round(chance * 100);
  }
  requireRule(sum <= 10000, id + " 命令总概率超过 100%");
}

export function animationsFor(choices) {
  const selected = {};
  for (const [stage, presets] of Object.entries(CRAFT_ANIMATIONS)) {
    const id = choices[stage];
    if (id === "") continue;
    requireRule(typeof id === "string" && Object.keys(presets).includes(id), "动画无效 " + stage);
    selected[stage] = presets[id];
  }
  return selected;
}

export function indexConfig(config) {
  const { settings, recipes, stations, quality, restore } = config;
  requireRule(Array.isArray(recipes) && Array.isArray(stations), "配方及合成台必须是列表");
  requireRule(positive(settings.perRefresh) && integer(settings.perRefresh) && positive(settings.capacity)
    && Number.isFinite(settings.up) && Number.isFinite(settings.down)
    && settings.up >= -90 && settings.up < 0 && settings.down > 0 && settings.down <= 90, "注灵参数无效");
  const recipeMap = new Map(), stationIds = new Set(), stands = new Map(), works = new Map();
  const reserved = new Set();
  if (config.crafts !== undefined) requireRule(Array.isArray(config.crafts) && config.crafts.length, "请保留至少一种工艺");
  const crafts = new Map();
  for (const c of config.crafts ?? []) {
    requireRule(label(c.id) && label(c.name) && !crafts.has(c.id) && Array.isArray(c.levels)
      && c.levels.every(n => integer(n) && n > 0), "工艺名称、编号或升级经验无效");
    crafts.set(c.id, c);
  }
  if (recipes.length || restore) {
    validateLocation(restore);
    reserved.add(locationKey(restore));
  }
  for (const r of recipes) {
    requireRule(label(r.id) && !recipeMap.has(r.id), "配方编号重复或为空 " + r.id);
    requireRule(label(r.name) && label(r.category) && label(r.progress) && positive(r.cost)
      && positive(r.recipeLevel) && integer(r.recipeLevel) && typeof r.scaleQuality === "boolean" && typeof r.useAnchor === "boolean"
      && Array.isArray(r.levels) && r.levels.every(n => integer(n) && n > 0)
      && integer(r.minLevel) && r.minLevel >= 1 && r.minLevel <= r.levels.length + 1
      && Array.isArray(r.rates) && r.rates.length && r.rates.every(percent), r.id + " 等级、概率或灵力配置无效");
    if (config.crafts) {
      const craft = crafts.get(r.progress);
      requireRule(craft && craft.name === r.category && JSON.stringify(craft.levels) === JSON.stringify(r.levels),
        r.name + " 的等级规则与所属工艺不一致");
    }
    validateReward(r.success, r.id);
    validateReward(r.failure, r.id);
    animationsFor(r.animations);
    validateLocation(r.material);
    const templates = [r.material, successPosition(r.material)];
    if (r.failed != null) templates.push(r.failed);
    requireRule(new Set(templates.map(locationKey)).size === templates.length, r.name + " 的材料、成功和失败容器不能重叠");
    for (const p of templates) {
      validateLocation(p);
      requireRule(locationKey(p) !== locationKey(restore), "恢复位置与模板重叠");
      reserved.add(locationKey(p));
    }
    recipeMap.set(r.id, r);
  }
  for (const station of stations) {
    const { id, positions, recipeIds, bonus, efficiency } = station;
    requireRule(label(id) && (station.name === undefined || label(station.name)) && !stationIds.has(id), "合成台编号重复或为空 " + id);
    stationIds.add(id);
    requireRule(Number.isFinite(bonus) && bonus >= -100 && positive(efficiency)
      && Array.isArray(recipeIds) && new Set(recipeIds).size === recipeIds.length
      && Array.isArray(positions) && typeof station.enabled === "boolean", id + " 台参数或配方列表无效");
    const bound = recipeIds.map(key => {
      requireRule(recipeMap.has(key), id + " 缺少配方 " + key);
      return recipeMap.get(key);
    });
    for (const { work, stand } of positions) {
      validateLocation(work);
      validateLocation(stand);
      const key = locationKey(work), pad = locationKey(stand);
      requireRule(stand.dimension === work.dimension, id + " 站位和容器必须同维度");
      requireRule(!works.has(key), "工作台坐标重复 " + key);
      requireRule(!stands.has(pad), "站位重复 " + pad);
      requireRule(!reserved.has(key) && !reserved.has(pad) && key !== pad
        && !stands.has(key) && !works.has(pad), "方块位置冲突 " + key);
      const entry = { station, key, work, stand, recipes: bound };
      works.set(key, entry);
      stands.set(pad, entry);
    }
  }
  qualityDistribution(quality, 1);
  const pills = config.pillQuality ?? {};
  requireRule(typeof pills === "object" && !Array.isArray(pills), "丹药品质需要按物品 ID 填写");
  for (const [item, tiers] of Object.entries(pills)) {
    const pill = getPill(item);
    requireRule(pill, "未声明品质的丹药 " + item);
    qualityDistribution(tiers, 1, pill.fields);
  }
  return { stands, works };
}

const cellWeight = { ok: 4, short: 3, extra: -1, wrong: -1, missing: 0, empty: 0 };

// 匹配失败时仅用来提示摆法。实际启动仍按九格精确匹配。
export function guideGrid(slots, recipes, read, selected) {
  let best;
  for (const recipe of recipes) {
    if (selected && selected !== recipe.id) continue;
    const grid = read(recipe.material);
    const cells = grid.map((need, i) => {
      const got = slots[i];
      if (!need) return got ? "extra" : "empty";
      if (!got) return "missing";
      if (got.typeId !== need.typeId || (got.nameTag ?? "") !== (need.nameTag ?? "")) return "wrong";
      return got.amount < need.amount ? "short" : "ok";
    });
    const score = cells.reduce((n, c) => n + cellWeight[c], 0);
    if (!best || score > best.score) best = { recipe, grid, cells, score };
  }
  return best;
}

export function signature(slots) {
  return JSON.stringify(slots.map(s => s ? [s.typeId, s.nameTag ?? ""] : null));
}

export function matchGrid(slots, recipes, read) {
  if (slots.length !== 9) throw new Error("工作台必须为九格");
  if (!slots.some(Boolean)) return { error: "空台，请放入材料", empty: true };
  const matches = [];
  const shape = signature(slots);
  for (const recipe of recipes) {
    const grid = read(recipe.material);
    if (grid.length !== 9 || !grid.some(Boolean)) throw new Error("无效材料模板 " + locationKey(recipe.material));
    if (signature(grid) !== shape) continue;
    const count = Math.min(...grid.map((v, i) => v ? Math.floor(slots[i].amount / v.amount) : Infinity));
    if (count) matches.push({ recipe, count, grid });
  }
  if (matches.length > 1) return { error: "配方冲突 " + matches.map(m => m.recipe.id).join("、") };
  return matches[0] ?? { error: "配方错误或材料不足", mismatch: true };
}

export function preview(recipe, station, level, count, mana) {
  if (level < recipe.minLevel) return { error: "工艺等级不足，需要 " + recipe.minLevel + " 级" };
  const demand = recipe.cost * count;
  if (!positive(demand) || !positive(demand / 2) || !Number.isFinite(mana / demand)) {
    return { error: "灵力需求超出范围" };
  }
  const ratio = mana / demand;
  const gap = Math.max(0, demand / 2 - mana);
  const base = recipe.rates[Math.min(level, recipe.rates.length) - 1];
  const standard = Math.min(100, base * (1 + station.bonus / 100));
  const multiplier = ratio <= 1 ? 2 ** (2 * ratio - 2) : Math.min(2.5, Math.log(2 + ratio) / Math.log(3));
  return { demand, ratio, gap, canBoost: standard > 0 && multiplier < 2.5 && standard * multiplier < 100, chance: gap ? 0 : Math.min(100, standard * multiplier) };
}

export function qualityDistribution(tiers, power, fields) {
  requireRule(Array.isArray(tiers) && tiers.length <= 5, "品质最多五档");
  if (!tiers.length) return [];
  const ids = new Set();
  for (const t of tiers) {
    const valid = fields ? Array.isArray(t.attributes) && new Set(t.attributes).size === t.attributes.length
      && t.attributes.every(id => fields.some(a => a.id === id && !a.manualOnly)) : typeof t.defense === "boolean";
    requireRule(label(t.id) && !ids.has(t.id) && label(t.name) && Number.isFinite(t.weight)
      && t.weight >= 0 && positive(t.multiplier) && valid, "品质配置无效 " + t.id);
    requireRule(plainText(t.name).length > 0 && plainText(t.name).length <= 32 && !/[\r\n]/.test(t.name), "品质名限 1–32 字");
    qualityColor(t.name, t.color);
    ids.add(t.id);
  }
  const total = tiers.reduce((sum, t) => sum + t.weight, 0);
  requireRule(positive(total), "品质总权重无效");
  const g = Math.min(4, Math.max(0.25, power));
  let sum = 0;
  return tiers.map(t => {
    sum += t.weight;
    return { ...t, cumulative: (sum / total) ** g };
  });
}

// 结果仅记录索引，避免九格装备 × 64 份撑爆单条动态属性。
export function rollBatch(batch, random = Math.random) {
  const { recipe, count, chance, tables = [batch.tiers] } = batch;
  let wins = 0, xp = 0;
  const commands = [], qualities = [];
  for (let i = 0; i < count; i++) {
    const won = random() * 100 < chance;
    const reward = won ? recipe.success : recipe.failure;
    if (won) {
      wins++;
      // 每个成功份按模板中物品种类的顺序各抽一次。
      for (const tiers of tables) {
        if (!tiers.length) continue;
        const draw = random();
        qualities.push(tiers.findIndex(t => draw < t.cumulative));
      }
    }
    const amount = reward.xp;
    xp += Array.isArray(amount) ? amount[0] + Math.floor(random() * (amount[1] - amount[0] + 1)) : amount;
    if (!reward.commands.length) continue;
    const draw = random() * 10000;
    let sum = 0;
    const index = reward.commands.findIndex(c => draw < (sum += Math.round(c.chance * 100)));
    if (index >= 0) commands.push([i, won, index]);
  }
  return { wins, losses: count - wins, xp, commands, qualities };
}

export function advanceProgress(current, levels, xp) {
  let { level, exp } = current ?? { level: 1, exp: 0 };
  exp += xp;
  while (level <= levels.length && exp >= levels[level - 1]) {
    exp -= levels[level - 1];
    level++;
  }
  return { level, exp };
}
