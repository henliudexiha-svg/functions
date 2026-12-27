import { StructureSaveMode, world } from "@minecraft/server";
import { outputQuality, stackName } from "./crafting-outputs.js";
import { locationKey, signature, successPosition } from "./crafting-rules.js";
import { changeQuality, qualityCode } from "./item-quality.js";

const samples = new Map();
export function clearSampleCache() { samples.clear(); }

export function isWorkBlock(block) {
  return block?.typeId === "minecraft:dispenser" || block?.typeId === "minecraft:dropper";
}

export function blockAt(p) {
  const dimension = world.getDimension(p.dimension);
  if (!dimension.isChunkLoaded(p)) throw new Error("区块未加载 " + locationKey(p));
  const block = dimension.getBlock(p);
  if (!block) throw new Error("方块不可读 " + locationKey(p));
  return block;
}

export function readSlots(p, role) {
  const block = blockAt(p);
  const key = locationKey(p);
  if (role === "work" && !isWorkBlock(block)) throw new Error("需要发射器或投掷器 " + key);
  const container = block.getComponent("minecraft:inventory")?.container;
  if (!container) throw new Error("缺少容器 " + key);
  if (role !== "output" && container.size !== 9) throw new Error("需要九格容器 " + key);
  try {
    const slots = Array.from({ length: container.size }, (_, i) => container.getItem(i));
    return { container, slots };
  } catch (error) {
    throw new Error("读槽异常 " + key + " " + error);
  }
}

export function describe(slots) {
  return slots.map(s => s ? [s.typeId, s.nameTag ?? "", s.amount, s.maxAmount, s.getLore(),
    s.getComponent("minecraft:durability")?.damage,
    s.getComponent("minecraft:enchantable")?.getEnchantments().map(e => [e.type.id, e.level]).sort(),
    s.maxAmount === 1 ? s.getDynamicPropertyIds().sort().map(k => [k, s.getDynamicProperty(k)]) : []] : null);
}

// 恢复点必须是 OP 专门预留的空气格。清空副本后再移除方块，避免产生额外掉落。
export function checkRestore(p) {
  const block = blockAt(p);
  if (!block.isAir) throw new Error("结构恢复点被占用 " + locationKey(p));
  // 防止恢复箱与相邻箱子合并，或漏斗吸走样品。
  for (const [dx, dy, dz] of [[1,0,0], [-1,0,0], [0,1,0], [0,-1,0], [0,0,1], [0,0,-1]]) {
    const near = blockAt({ ...p, x: p.x + dx, y: p.y + dy, z: p.z + dz });
    if (near.getComponent("minecraft:inventory")) throw new Error("恢复点旁不能有容器 " + locationKey(p));
  }
  return block;
}

function restore(ref, p) {
  const block = checkRestore(p);
  const structure = world.structureManager.get(ref.id);
  if (!structure) throw new Error("缺少模板版本 " + ref.id);
  world.structureManager.place(structure, block.dimension, p, { includeEntities: false });
  const copy = blockAt(p);
  if (copy.typeId !== ref.type) throw new Error("结构恢复异常 " + ref.id);
  const { container, slots } = readSlots(p, "output");
  container.clearAll();
  copy.setType("minecraft:air");
  if (JSON.stringify(describe(slots)) !== ref.fingerprint) throw new Error("样品数据不一致 " + ref.id);
  return slots;
}

export function loadSamples(refs, p) {
  const result = {};
  for (const side of ["success", "failure"]) {
    const ref = refs[side];
    if (side === "failure" && !ref) { result.failure = []; continue; }
    if (!world.structureManager.get(ref.id)) throw new Error("缺少模板 " + ref.id);
    if (!samples.has(ref.id)) samples.set(ref.id, restore(ref, p));
    result[side] = samples.get(ref.id);
  }
  return result;
}

export function releaseTemplates(ids) {
  for (const id of ids) {
    samples.delete(id);
    try { world.structureManager.delete(id); }
    catch (error) { console.warn("[合成] 清理旧模板 " + id + " " + error); }
  }
}

export function checkMap(index, config, previous) {
  if (config.restore) checkRestore(config.restore);
  const shapes = new Map();
  for (const recipe of config.recipes) {
    const { slots } = readSlots(recipe.material, "material");
    if (!slots.some(Boolean)) throw new Error("空材料模板 " + recipe.id);
    shapes.set(recipe.id, signature(slots));
  }
  for (const entry of index.works.values()) {
    if (!entry.station.enabled) continue;
    const old = previous?.works.get(entry.key);
    if (!old?.station.enabled || locationKey(old.stand) !== locationKey(entry.stand)) {
      readSlots(entry.work, "work");
      if (blockAt(entry.stand).typeId !== "minecraft:netherite_block") throw new Error("站位需要下界合金块 " + locationKey(entry.stand));
    }
  }
  // 同类台共用绑定。还未登记位置时也应当在勾选配方这一步报告冲突。
  const names = new Map(config.recipes.map(r => [r.id, r.name]));
  for (const station of config.stations) {
    if (!station.enabled) continue;
    const seen = new Map();
    for (const id of station.recipeIds) {
      const shape = shapes.get(id);
      if (seen.has(shape)) throw new Error("配方冲突 " + seen.get(shape) + "、" + names.get(id));
      seen.set(shape, names.get(id));
    }
  }
}

function outputSlots(p, required) {
  const { slots } = readSlots(p, "output");
  if (slots.length > 27) throw new Error("请使用单箱或九格容器 " + locationKey(p));
  if (required && !slots.some(Boolean)) throw new Error("成功模板为空 " + locationKey(p));
  if (slots.some(s => s && qualityCode(s) !== undefined)) throw new Error("请使用无品质样品 " + locationKey(p));
  return slots;
}

export function summarize(slots) {
  return slots.map(s => s ? [stackName(s), s.amount] : null);
}

// 只读预览，自动模式下 Y+1 没有容器即无失败掉落。传 null 可明确关闭。
export function inspectTemplate(material, failed) {
  const grid = readSlots(material, "material").slots;
  if (!grid.some(Boolean)) throw new Error("请在材料容器中摆放一份材料");
  const above = { ...material, y: material.y + 1 };
  if (failed === undefined && blockAt(above).getComponent("minecraft:inventory")) failed = above;
  const output = successPosition(material);
  if (!blockAt(output).getComponent("minecraft:inventory")) throw new Error("请在材料容器正上方两格放置成品箱");
  return {
    material, failed: failed ?? null, grid: summarize(grid),
    success: summarize(outputSlots(output, true)).filter(Boolean),
    failure: failed ? summarize(outputSlots(failed, false)).filter(Boolean) : [],
  };
}

export function outputCodes(slots, config, baseDefense) {
  const codes = {};
  for (const [slot, s] of slots.entries()) {
    if (!s) continue;
    const quality = outputQuality(s.typeId, config, baseDefense);
    if (!quality?.tiers.length) continue;
    codes[slot] = quality.tiers.map(t => qualityCode(changeQuality(s, quality.definition, t)));
  }
  return codes;
}

export function snapshotOutputs(recipe, config, version, created, baseDefense) {
  const refs = {};
  for (const side of ["success", "failure"]) {
    const p = side === "success" ? successPosition(recipe.material) : recipe.failed;
    if (side === "failure" && !p) continue;
    const block = blockAt(p);
    const slots = outputSlots(p, side === "success");
    const codes = side === "success" ? outputCodes(slots, config, baseDefense) : {};
    const id = "gold:craft_" + version + "_" + created.length;
    world.structureManager.createFromWorld(id, block.dimension, p, p,
      { includeBlocks: true, includeEntities: false, saveMode: StructureSaveMode.World });
    created.push(id);
    const ref = { id, codes, type: block.typeId, fingerprint: JSON.stringify(describe(slots)) };
    const restored = restore(ref, config.restore);
    samples.set(id, restored);
    // 存档只保留比对所需的摘要，样品本身保存在原版结构中。
    ref.summary = slots.filter(Boolean).map(s => [stackName(s), s.amount]);
    if (side === "success") ref.items = [...new Set(slots.filter(Boolean).map(s => s.typeId))];
    refs[side] = ref;
  }
  return refs;
}
