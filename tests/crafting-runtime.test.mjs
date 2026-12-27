import { createScoreboard } from "./scoreboard.mjs";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { eventBus } from "../scripts/core/event-bus.js";
import { CRAFT_DEFAULTS, TEST_RECIPE } from "../scripts/data/crafting.js";
import { equipmentStats } from "../scripts/backend/equipment-quality.js";

// 以最小 SAPI 替身运行真实发布、站位、调度和结算入口。
const shim = `
  export const world = {}, system = {}, PlayerPermissionLevel = {Operator: 2},
    EquipmentSlot = {}, EntityTypes = {}, GameMode = {}, ItemLockMode = {slot: "slot"}, ItemStack = {},
    ItemTypes = {}, PlayerInventoryType = {}, StructureSaveMode = {World: 1};
`;
const ui = `
  export const FormCancelationReason = { UserBusy: "busy" };
  export class ActionFormData {
    buttons = [];
    title(t) { this.heading = t; return this; }
    body(t) { this.content = t; return this; }
    button(t) { this.buttons.push(t); return this; }
    show(player) { return player.show(this); }
  }
  export class ModalFormData extends ActionFormData {
    values = [];
    textField(label, key, opt) { this.values.push(opt.defaultValue); return this; }
    dropdown(label, list, opt) { this.values.push(opt.defaultValueIndex); return this; }
    toggle(label, opt) { this.values.push(opt.defaultValue); return this; }
    submitButton() { return this; }
  }
`;
const hook = registerHooks({ resolve(name, context, next) {
  if (name === "@minecraft/server-ui") return { url: "data:text/javascript," + encodeURIComponent(ui), shortCircuit: true };
  return name === "@minecraft/server" ? { url: "data:text/javascript," + encodeURIComponent(shim), shortCircuit: true }
    : next(name, context);
} });
const { world, system } = await import("@minecraft/server");
const { initCraftingService, tickCrafting } = await import("../scripts/backend/crafting-service.js");
const { initCraftingView, craftHud } = await import("../scripts/frontend/crafting-view.js");
const { getProfile } = await import("../scripts/backend/player-state.js");
const { equippedWeapon, getWeapon, aggregateEquipmentStats } = await import("../scripts/backend/equipment-service.js");
const { openCraftingEditor } = await import("../scripts/frontend/crafting-editor.js");
const { initCraftBook } = await import("../scripts/frontend/crafting-book.js");
const { position, coords } = await import("../scripts/frontend/crafting-controls.js");
hook.deregister();

class Props {
  data = new Map();
  getDynamicProperty(k) { return this.data.get(k); }
  getDynamicPropertyIds() { return [...this.data.keys()]; }
  setDynamicProperty(k, v) { if (v === undefined) this.data.delete(k); else this.data.set(k, v); }
}
class Stack extends Props {
  constructor(typeId, amount = 1, maxAmount = 64) {
    super();
    Object.assign(this, { typeId, amount, maxAmount, lore: ["样品"] });
  }
  clone() { return Object.assign(new Stack(), this, { data: new Map(this.data) }); }
  isStackableWith(s) { return s.typeId === this.typeId; }
  getComponent() {}
  getLore() { return this.lore; }
  setLore(v) { this.lore = v; }
}
const pos = (x, y = 1) => ({ dimension: "minecraft:overworld", x, y, z: 0 });
const key = p => [p.x, p.y, p.z].join(",");
const emitters = [];
const blocks = new Map(), structures = new Map(), items = [], particles = [], sounds = [], commands = [];
let loaded = true, reload, failSpawn = false;
const dim = {
  id: pos(0).dimension, isChunkLoaded: p => p.x !== 0 || loaded,
  getBlock: p => blocks.get(key(p)) ?? { dimension: dim, isAir: true, getComponent() {} },
  spawnItem(s) { items.push(s); if (failSpawn) throw new Error("中断"); },
  spawnParticle(id, point) { particles.push(id); emitters.push(point); },
  playSound(id, point) { sounds.push(id); emitters.push(point); },
};
function put(p, contents = [], typeId = "minecraft:dropper") {
  const slots = Array.from({ length: 9 }, (_, i) => contents[i]?.clone());
  const container = { size: 9, reads: 0, slots,
    getItem(i) { this.reads++; return slots[i]?.clone(); },
    setItem(i, s) { slots[i] = s; }, clearAll() { slots.fill(undefined); } };
  blocks.set(key(p), { dimension: dim, typeId, location: p, container,
    getComponent: () => typeId === "minecraft:dropper" ? { container } : undefined,
    setType: () => blocks.delete(key(p)) });
  return container;
}
Object.setPrototypeOf(world, Props.prototype);
Object.assign(world, new Props(), {
  getDimension: () => dim, scoreboard: createScoreboard(),
  afterEvents: { worldLoad: { subscribe(fn) { reload = fn; } }, playerLeave: { subscribe() {} } },
  structureManager: {
    createFromWorld(id, d, p) { structures.set(id, d.getBlock(p).container.slots.map(s => s?.clone())); },
    place(slots, d, p) { put(p, slots); },
    get: id => structures.get(id), delete: id => structures.delete(id),
  },
});
initCraftingService();
let hint;
initCraftingView((_, message) => { hint = message; });
initCraftBook();
const config = { ...CRAFT_DEFAULTS, restore: pos(20),
  stations: [{ id: "test", recipeIds: ["r"], positions: [0, 4].map(x => ({ work: pos(x), stand: pos(x + 1) })),
    enabled: true, bonus: 0, efficiency: 1 }],
  recipes: [{ ...TEST_RECIPE, id: "r", name: "丹", rates: [100], cost: 10, useAnchor: true, material: pos(10), failed: pos(11),
    success: { xp: 5, commands: [{ name: "测试", chance: 100, command: "say @s" }] } }],
};
function actor(x) {
  const p = Object.assign(new Props(), { isValid: true, name: "甲", id: "p" + x, dimension: dim, location: pos(x),
    playerPermissionLevel: 2, hasTag: () => false, angle: 90, getRotation() { return { x: this.angle }; },
    getBlockStandingOn() { return dim.getBlock(this.location); },
    runCommand(line) { commands.push(line); return { successCount: 1 }; } });
  getProfile(p).mana = 5000;
  return p;
}
const a = actor(1), b = actor(5);
const charges = [];
function admin(action = "read", expected, player = a, draft = config) {
  let result;
  eventBus.emit("craft:admin", { player, action, expected, config: draft, respond: r => { result = r; } });
  return result;
}
const work = put(pos(0), [new Stack("草")]);
const other = put(pos(4), [new Stack("草")]);
for (const x of [1, 5]) put(pos(x), [], "minecraft:netherite_block");
const material = put(pos(10), [new Stack("草")]);
const output = put(pos(10, 3), [new Stack("丹", 2)]);
put(pos(11), [new Stack("灰")]);

beforeEach(() => {
  hint = undefined;
  world.data.clear();
  structures.clear();
  for (const list of [items, particles, sounds, commands, charges, emitters]) list.length = 0;
  loaded = true;
  failSpawn = false;
  for (const player of [a, b]) {
    player.isSneaking = false;
    player.angle = 90;
    player.dimension = dim;
    getProfile(player).mana = 5000;
    delete getProfile(player).crafts;
  }
  for (const c of [work, other, material, output]) c.clearAll();
  material.slots[0] = new Stack("草");
  output.slots[0] = new Stack("丹", 2);
  work.slots[0] = other.slots[0] = new Stack("草");
  blocks.set(key(pos(0, 2)), {
    typeId: "minecraft:respawn_anchor", location: pos(0, 2),
    permutation: { getState: () => charges.at(-1) ?? 0, withState: (name, n) => n },
    setPermutation: n => charges.push(n),
  });
  reload();
  const v = admin("publish", 0);
  assert.ok(v.version, v.error);
});

test("站位采集按脚下与准星成对登记，校验维度、冲突和权限，发布前不改正式配置", () => {
  const draft = structuredClone(config);
  draft.stations[0].positions = [];
  const player = { ...a, getBlockFromViewDirection: () => ({ block: dim.getBlock(pos(0)) }) };
  const capture = () => admin("station-position", undefined, player, draft);
  const before = admin();
  const { pair } = capture();
  assert.deepEqual(pair, { stand: pos(1), work: pos(0) });
  draft.stations[0].positions.push(pair);
  assert.match(capture().hint, /站位已登记/);
  player.location = pos(5);
  assert.match(capture().hint, /容器已登记/);
  player.getBlockFromViewDirection = () => ({ block: { typeId: "minecraft:dispenser", location: pos(4) } });
  draft.stations[0].positions.push(capture().pair);
  assert.deepEqual(draft.stations, config.stations);
  player.dimension = { id: "minecraft:nether" };
  assert.deepEqual(capture().pair, { stand: { ...pos(5), dimension: "minecraft:nether" },
    work: { ...pos(4), dimension: "minecraft:nether" } });
  assert.deepEqual(admin().config, before.config);
  assert.ok(admin("publish", before.version, a, draft).version);
});

test("采集拒绝非下界合金站位、未瞄准、错误容器及模板位置", () => {
  const player = { ...a, location: pos(0), getBlockFromViewDirection: () => undefined };
  const capture = () => admin("station-position", undefined, player, { ...config, stations: [] });
  assert.match(capture().hint, /下界合金/);
  player.getBlockFromViewDirection = () => ({ block: dim.getBlock(pos(0)) });
  assert.deepEqual(capture().work, pos(0));
  player.location = pos(1);
  player.getBlockFromViewDirection = () => undefined;
  assert.match(capture().hint, /准星/);
  assert.deepEqual(capture().stand, pos(1));
  player.getBlockFromViewDirection = () => ({ block: dim.getBlock(pos(5)) });
  assert.match(capture().hint, /投掷器或发射器/);
  player.getBlockFromViewDirection = () => ({ block: dim.getBlock(pos(10, 3)) });
  assert.match(capture().hint, /模板/);
  player.playerPermissionLevel = 1;
  assert.match(capture().error, /OP/);
});

test("两台独立、缓存、低头后穿过中间角、动画中重发配置与重载、离线和卸载", () => {
  const v = admin();
  assert.match(admin("publish", 0, { isValid: true }).error, /OP/);
  assert.match(admin("publish", 0).error, /更新/);
  material.reads = output.reads = 0;
  tickCrafting([a, b], 10);
  assert.equal(material.reads, 9);
  assert.equal(output.reads, 0);
  assert.equal(getProfile(a).mana, 4990);
  assert.match(craftHud(a.id), /丹×2/);
  assert.deepEqual(admin().states.map(s => s.mana), [10, 10]);
  a.angle = 0;
  tickCrafting([a, b], 11);
  a.angle = -90;
  tickCrafting([a, b], 12);
  assert.equal(work.slots[0], undefined);
  assert.equal(other.slots[0].amount, 1);
  assert.equal(admin().states[0].batch.age, 1);
  output.slots[0] = new Stack("新药");
  assert.ok(admin("publish", v.version).version);
  reload();
  for (let i = 13; i <= 27; i++) tickCrafting([], i);
  loaded = false;
  tickCrafting([], 28);
  assert.equal(admin().states[0].batch.credit, "offline");
  assert.equal(items.length, 0);
  assert.equal(commands.length, 0);
  assert.equal(particles.filter(x => x === "minecraft:trial_spawner_detection").length, 12);
  loaded = true;
  tickCrafting([], 29);
  assert.deepEqual(charges, [1, 2, 3, 4, 0]);
  assert.deepEqual(items.map(s => [s.typeId, s.amount]), [["丹", 2]]);
  tickCrafting([a], 30);
  tickCrafting([a], 31);
  assert.equal(getProfile(a).crafts, undefined);
  assert.equal(commands.length, 1);
  assert.match(commands[0], /in overworld positioned 0.5 1 0.5 run say @s/);
  assert.equal(admin().states.length, 0);
  assert.equal(structures.size, 2);
});

test("其他玩家在附近时固定扣减，跨维度最后离开立即清空", () => {
  b.angle = 90;
  for (let i = 40; i < 1040; i += 10) tickCrafting([b], i);
  assert.equal(admin().states[0].mana, 1000);
  other.clearAll();
  for (let i = 1040; i <= 1080; i += 10) tickCrafting([a], i);
  assert.equal(admin().states[0].mana, 900);
  a.dimension = { id: "minecraft:nether" };
  tickCrafting([a], 1081);
  assert.equal(admin().states.length, 0);
  a.dimension = dim;
});

test("关闭过程即时结算，品质铁胸甲落地并参与防御，模糊掉落不重放", () => {
  const draft = structuredClone(config);
  draft.recipes[0].animations.process = "";
  draft.quality = [{ id: "high", name: "上品", weight: 1, multiplier: 1.5, defense: true }];
  output.slots[0] = new Stack("minecraft:iron_chestplate", 1, 1);
  assert.ok(admin("publish", admin().version, a, draft).version);
  function run(tick) {
    work.slots[0] = new Stack("草");
    a.angle = 90;
    tickCrafting([a], tick);
    a.angle = -90;
    tickCrafting([a], tick + 1);
  }
  run(1100);
  const iron = items.at(-1);
  assert.equal(iron.nameTag, "§r§9铁胸甲§r");
  assert.equal(equipmentStats(iron, { defense: 6 }).defense, 9);
  assert.equal(iron.getLore().at(-1), "§r§9§l防御: 6(+3)§r");
  assert.equal(output.slots[0].nameTag, undefined);
  assert.equal(getProfile(a).crafts["craft/alchemy"].exp, 5);
  assert.equal(sounds.length, 1);
  failSpawn = true;
  run(1110);
  assert.equal(admin().states[0].batch.pending, "drop/0");
  const n = items.length;
  reload();
  tickCrafting([a], 1120);
  assert.equal(items.length, n);
  assert.equal(getProfile(a).crafts["craft/alchemy"].exp, 10);
});


test("64 份 × 九格不可合并产物，分刻发放 576 栈，重载不重复", () => {
  const draft = structuredClone(config);
  draft.recipes[0].animations = { process: "", failure: "", success: "" };
  draft.recipes[0].success.commands = [];
  draft.settings.perRefresh = 640;
  work.slots[0] = new Stack("草", 64);
  for (let i = 0; i < 9; i++) output.slots[i] = new Stack("装备" + i, 1, 1);
  assert.ok(admin("publish", admin().version, a, draft).version);
  tickCrafting([a], 10);
  a.angle = -90;
  for (let tick = 11; tick <= 586; tick++) {
    if (tick === 257) reload();
    tickCrafting([a], tick);
    assert.equal(items.length, tick - 10);
  }
  assert.equal(admin().states.length, 0);
  assert.equal(admin().history[0].drops, 576);
  assert.equal(sounds.length, 0);
});

test("冲突模板、读不到材料、名称错误、启动复查不通过均不会误扣", () => {
  const draft = structuredClone(config);
  draft.recipes.push({ ...draft.recipes[0], id: "copy" });
  draft.stations[0].recipeIds.push("copy");
  assert.match(admin("publish", admin().version, a, draft).error, /冲突/);
  const original = dim.getBlock(pos(10));
  blocks.delete(key(pos(10)));
  tickCrafting([a], 10);
  blocks.set(key(pos(10)), original);
  work.slots[0].nameTag = "无效";
  tickCrafting([a], 20);
  assert.equal(getProfile(a).mana, 5000);
  work.slots[0].nameTag = undefined;
  tickCrafting([a], 30);
  work.slots[0].amount = 3;
  a.angle = -90;
  tickCrafting([a], 31);
  work.slots[0].amount = 1;
  tickCrafting([a], 32);
  assert.equal(work.slots[0].amount, 1);
  assert.equal(admin().states[0].mana, 10);
  assert.equal(admin().states[0].batch, undefined);
});

test("试算不改材料，第二个结构写入失败时保留原版本并回收临时样品", () => {
  const v = admin().version;
  const query = { stationId: "test", recipeId: "r", level: 1, count: 7, mana: 35 };
  let result;
  eventBus.emit("craft:admin", { player: a, action: "estimate", config, query, respond: r => { result = r; } });
  assert.equal(result.chance, 50);
  assert.deepEqual(result.cost, [[1, "草", 7]]);
  assert.equal(work.slots[0].amount, 1);
  const create = world.structureManager.createFromWorld;
  world.structureManager.createFromWorld = (id, dim, pos) => {
    if (pos.x === 11) throw new Error("模拟存档写入失败");
    create(id, dim, pos);
  };
  try {
    assert.match(admin("publish", v).error, /写入失败/);
    assert.equal(admin().version, v);
    assert.equal(structures.size, 2);
  } finally { world.structureManager.createFromWorld = create; }
});

function qualityPlayer(stack, selectedSlotIndex = 2) {
  const slots = [];
  slots[selectedSlotIndex] = stack;
  const inventory = { getItem: i => slots[i]?.clone(), setItem(i, item) { slots[i] = item; } };
  const player = { isValid: true, playerPermissionLevel: 2, selectedSlotIndex,
    getComponent: id => id === "minecraft:inventory" ? { container: inventory } : undefined };
  function request(query, stamp) {
    let response;
    eventBus.emit("craft:admin", { player, action: query ? "quality-write" : "quality-read",
      expected: stamp, query, respond: value => { response = value; } });
    return response;
  }
  return { player, slots, inventory, request };
}

const manual = { mode: "custom", name: "精工", multiplier: 1.5, attributes: ["attack"] };

test("手持装备换品依照基础数值，去除后保留原名、介绍和其他标记", () => {
  const original = new Stack("minecraft:diamond_sword", 1, 1);
  original.nameTag = "[纪念]青锋";
  original.lore = ["第一行", "§a攻击力 10", "传承"];
  original.setDynamicProperty("gold:other", 42);
  const { slots, request } = qualityPlayer(original);
  assert.equal(request(manual, request().stamp).name, "§r§b[纪念]青锋§r");
  assert.equal(equipmentStats(slots[2], {}).attack, 15);
  assert.equal(slots[2].lore.at(-1), "§r§b§l攻击: 10(+5)§r");
  assert.equal(request({ ...manual, name: "粗制", multiplier: 0.8 }, request().stamp).name, "§r§7[纪念]青锋§r");
  assert.equal(equipmentStats(slots[2], {}).attack, 8);
  assert.deepEqual(slots[2].lore.slice(0, 5).map(line => line.replace(/§./g, "")), ["品质: 粗制", "类型: 剑", "", "第一行", "传承"]);
  assert.equal(slots[2].lore.at(-1), "§r§7§l攻击: 10§c§l(-2)§7§l§r");
  assert.equal(request({ mode: "clear" }, request().stamp).name, original.nameTag);
  assert.deepEqual(slots[2], original);
});

test("已发布的铁胸甲品质使用介绍短码，移除后还原原件", () => {
  const draft = structuredClone(config);
  draft.quality = [{ id: "a", name: "上品", weight: 1, multiplier: 2, defense: true }];
  assert.ok(admin("publish", admin().version, a, draft).version);
  const stack = new Stack("minecraft:iron_chestplate", 1, 1);
  const { slots, request } = qualityPlayer(stack);
  assert.equal(request().current, undefined);
  assert.equal(request({ mode: "published", id: "a" }, request().stamp).name, "§r§9铁胸甲§r");
  assert.equal(equipmentStats(slots[2], {}).defense, 12);
  assert.equal(slots[2].lore.at(-1).replace(/§./g, ""), "防御: 6(+6)");
  request({ mode: "clear" }, request().stamp);
  assert.equal(slots[2].nameTag, undefined);
  assert.deepEqual(slots[2].lore, ["样品"]);
});

test("权限、槽位、装备变化、属性与倍率在写入前核验", () => {
  const { player, slots, request } = qualityPlayer(new Stack("minecraft:diamond_sword", 1, 1));
  const { stamp } = request();
  player.playerPermissionLevel = 1;
  assert.match(request(manual, stamp).error, /OP/);
  player.playerPermissionLevel = 2;
  assert.match(request({ ...manual, multiplier: -1 }, stamp).error, /倍率/);
  assert.match(request({ ...manual, attributes: ["defense"] }, stamp).error, /不支持/);
  slots[3] = slots[2].clone();
  player.selectedSlotIndex = 3;
  assert.match(request(manual, stamp).error, /变化/);
  player.selectedSlotIndex = 2;
  slots[2].nameTag = "换过了";
  assert.match(request(manual, stamp).error, /变化/);
  assert.equal(slots[2].nameTag, "换过了");
  slots[2] = new Stack("minecraft:stone", 1, 1);
  assert.match(request().error, /未登记/);
  slots[2] = new Stack("minecraft:stone");
  assert.match(request().error, /未登记/);
  slots[2] = undefined;
  assert.match(request().error, /手持/);
});

test("第一格展示品修改上阵原件，近战与远程属性同步，断开关联时拒绝", () => {
  for (const [id, base, key, value] of [["diamond_sword", 10, "gold:melee_damage_offset", 0],
    ["bow", 9, "gold:ranged_display", "{}"]]) {
    const source = new Stack("minecraft:" + id, 1, 1);
    source.setDynamicProperty("gold:ranged_source", "link");
    const display = source.clone();
    display.lockMode = "slot";
    display.setDynamicProperty(key, value);
    const { player, slots, request } = qualityPlayer(display, 0);
    slots[9] = source;
    assert.equal(request().linked, true);
    assert.ok(request(manual, request().stamp).name);
    assert.equal(slots[9].nameTag, slots[0].nameTag);
    assert.deepEqual(slots[9].lore, slots[0].lore);
    assert.equal(slots[0].getDynamicProperty(key), value);
    assert.equal(slots[9].getDynamicProperty(key), undefined);
    assert.equal(aggregateEquipmentStats(player).attack, Math.floor(base * 1.5));
    assert.equal(getWeapon(source.typeId).stats.attack, base);
    request({ mode: "clear" }, request().stamp);
    assert.equal(equippedWeapon(player).weapon.stats.attack, base);
    slots[9].setDynamicProperty("gold:ranged_source", "other");
    assert.match(request().error, /原件/);
  }
});

test("无合成台配置也能手动改品，未命名防具恢复原生名", () => {
  world.data.clear();
  reload();
  const { slots, request } = qualityPlayer(new Stack("minecraft:diamond_chestplate", 1, 1));
  const result = request({ ...manual, attributes: ["defense"] }, request().stamp);
  assert.equal(result.name, "§r§b钻石胸甲§r");
  assert.equal(equipmentStats(slots[2], { defense: 9 }).defense, 13);
  request({ mode: "clear" }, request().stamp);
  assert.equal(slots[2].nameTag, undefined);
  assert.deepEqual(slots[2].lore, ["样品"]);
});

function editPlayer(steps) {
  const p = Object.assign(actor(1), {
    getBlockFromViewDirection: () => ({ block: dim.getBlock(pos(10)) }),
    sendMessage() {},
    show(form) {
      assert.notEqual(form.heading, "操作未完成", form.content);
      assert.ok(steps.length, form.heading);
      const step = steps.shift();
      if (step === null) return { canceled: true };
      if (form.values) return { formValues: step(form.values) };
      if (typeof step === "function") return { selection: step(form) };
      const selection = form.buttons.findIndex(s => s.includes(step));
      assert.notEqual(selection, -1, form.heading + " 缺少 " + step);
      return { selection };
    },
  });
  return p;
}

test("五入口建配方、登记、勾选绑定、工艺联动与品质保存，离开即生效", async () => {
  world.data.clear();
  reload();
  output.slots[0] = new Stack("gold:dy_cxd", 2);
  const steps = [
    form => { assert.equal(form.buttons.length, 5); return 1; }, "新建配方",
    form => { assert.match(form.content, /赤血丹×2/); return 0; },
    v => { assert.equal(v[0], "赤血丹"); assert.equal(v.length, 6); return [...v.slice(0, 2), "10", "100", "1", v[5]]; },
    "合成预览", "返回", null, null,
    "合成台管理", "新建合成台", v => ["丹炉", ...v.slice(1)],
    "管理位置", "手动添加位置", () => ["0 1 0", "1 1 0 1"], "绑定配方", () => [true],
    null, null, "系统设置", "工艺与等级", "炼丹", () => ["炼丹", "2"], () => ["10"], null,
    "品质管理", "赤血丹", "添加品质", v => ["传说", 0, "1", "2", ...v.slice(4)],
    form => { assert.match(form.content, /400\(\+400\)/); return 0; }, null, null, null,
  ];
  const p = editPlayer(steps);
  await openCraftingEditor(p);
  assert.equal(steps.length, 0);
  const { config: saved, outputs } = admin();
  assert.deepEqual(saved.restore, pos(10, 5));
  assert.equal(saved.recipes[0].failed, null);
  assert.deepEqual(saved.recipes[0].levels, [10]);
  assert.deepEqual(saved.stations[0].recipeIds, [saved.recipes[0].id]);
  assert.equal(outputs[0].failure, undefined);
  assert.equal(saved.itemQuality["gold:dy_cxd"][0].multiplier, 2);
  tickCrafting([p], 10);
  p.angle = -70;
  for (let tick = 11; tick < 31; tick++) tickCrafting([p], tick);
  assert.match(hint, /传说.*赤血丹×2/);
  assert.match(hint, /炼丹经验/);
  assert.equal(items[0].getLore().some(line => line.includes("400(+400)")), true);
});

test("模板识别可选失败箱、手动覆盖与无失败掉落，未保存时不修改世界", async () => {
  const expected = admin().version;
  const player = editPlayer(["配方管理", "新建配方", "确认并继续", null, null, null]);
  await openCraftingEditor(player);
  assert.equal(admin().version, expected);
  const probe = query => {
    let answer;
    eventBus.emit("craft:admin", { player, action: "template", query, respond: value => { answer = value; } });
    return answer;
  };
  assert.equal(probe().failed, null);
  put(pos(10, 2), [new Stack("碎片")]);
  try {
    assert.deepEqual(probe().failure, [["碎片", 1]]);
    assert.deepEqual(probe({ failed: pos(11) }).failure, [["灰", 1]]);
    assert.deepEqual(probe({ failed: null }).failure, []);
  } finally { blocks.delete(key(pos(10, 2))); }
  const draft = structuredClone(config);
  Object.assign(draft.recipes[0], { rates: [0], failed: null, animations: { process: "", success: "", failure: "" } });
  assert.ok(admin("publish", expected, player, draft).version);
  reload();
  tickCrafting([player], 10);
  player.angle = -70;
  tickCrafting([player], 11);
  assert.equal(items.length, 0);
  assert.match(hint, /失败×1/);
  assert.equal(admin().states.length, 0);
});

test("现场登记点按追加、长按结束，编辑时不注灵，手动维度默认主世界", async () => {
  assert.deepEqual(position("0 1 0"), pos(0));
  assert.equal(position("0 1 0 2").dimension, "minecraft:nether");
  assert.equal(coords(position("0 1 0 3")), "0 1 0 3");
  assert.throws(() => position("1 2 3 4"));
  const draft = structuredClone(config);
  draft.stations[0].positions.pop();
  admin("publish", admin().version, a, draft);
  const p = editPlayer(["合成台管理", "test", "登记位置", null, null, null]);
  p.getBlockFromViewDirection = () => ({ block: dim.getBlock(pos(4)) });
  system.currentTick = 0;
  let seen = false;
  system.waitTicks = () => {
    const t = ++system.currentTick;
    tickCrafting([p], t);
    if (t === 11) p.location = pos(5);
    if (craftHud(p.id)?.includes("已保存第 2 座")) {
      assert.equal(admin().config.stations[0].positions.length, 2);
      seen = true;
    }
    p.isSneaking = t === 12 || t >= 16;
  };
  await openCraftingEditor(p);
  assert.ok(seen);
  assert.equal(craftHud(p.id), undefined);
  assert.equal(getProfile(p).mana, 5000);
  assert.deepEqual(admin().config.stations[0].positions, config.stations[0].positions);
});

test("普通玩家潜行查图鉴、选中配方和纠错，准备好后展示注灵进度", async () => {
  const steps = ["丹", "显示摆料提示"];
  const p = editPlayer(steps);
  p.playerPermissionLevel = 0;
  work.clearAll();
  tickCrafting([p], 10);
  assert.match(craftHud(p.id), /潜行查看配方/);
  let task;
  system.run = fn => { task = fn(); };
  p.isSneaking = true;
  tickCrafting([p], 11);
  await task;
  assert.equal(steps.length, 0);
  p.isSneaking = false;
  tickCrafting([p], 20);
  assert.match(craftHud(p.id), /第1格 放入 草×1/);
  work.slots[0] = new Stack("错");
  tickCrafting([p], 30);
  assert.match(craftHud(p.id), /换成 草/);
  work.slots[0] = new Stack("草", 4);
  p.angle = 69;
  tickCrafting([p], 40);
  assert.equal(getProfile(p).mana, 5000);
  assert.match(craftHud(p.id), /还差 20/);
  p.angle = 70;
  tickCrafting([p], 50);
  assert.match(craftHud(p.id), /25%/);
  tickCrafting([p], 60);
  assert.match(craftHud(p.id), /抬头合成/);
  p.angle = -70;
  tickCrafting([p], 61);
  assert.match(craftHud(p.id), /合成中/);
});

test("预览使用现场数量，简单成功率、奖励和动画分别保存，不重采产物", async () => {
  const before = admin();
  work.slots[0].amount = 3;
  output.slots[0] = new Stack("临时样品");
  const steps = [
    "配方管理", "丹", "合成预览",
    form => { assert.match(form.content, /已读取当前台/); assert.match(form.content, /丹×6/); return 1; },
    "成功率设置", "简单模式", () => ["50", "10", "65"],
    "特殊奖励", "失败奖励", "添加命令", () => ["提示", "20", "say 测试"],
    "动画设置", () => [0, 1, 1, false], null, null, null,
  ];
  await openCraftingEditor(editPlayer(steps));
  assert.equal(steps.length, 0);
  const saved = admin();
  const r = saved.config.recipes[0];
  assert.deepEqual(r.rates, [50, 60, 65]);
  assert.equal(r.failure.commands[0].chance, 20);
  assert.equal(r.animations.process, "");
  assert.deepEqual(saved.outputs, before.outputs);
  assert.equal(work.slots[0].amount, 3);
});

test("通用品质作用于非铁胸甲装备，改品不会采纳成品箱临时变更", async () => {
  const draft = structuredClone(config);
  draft.recipes[0].animations.process = "";
  output.slots[0] = new Stack("minecraft:diamond_chestplate", 1, 1);
  assert.ok(admin("publish", admin().version, a, draft).version);
  const old = admin();
  output.slots[0] = new Stack("临时样品");
  const steps = ["品质管理", "钻石胸甲", "添加品质", v => ["精良", 0, "1", "2", ...v.slice(4)], "保存", null, null, null];
  await openCraftingEditor(editPlayer(steps));
  assert.equal(steps.length, 0);
  assert.equal(admin().outputs[0].success.id, old.outputs[0].success.id);
  reload();
  tickCrafting([a], 10);
  a.angle = -70;
  tickCrafting([a], 11);
  assert.equal(items[0].typeId, "minecraft:diamond_chestplate");
  assert.equal(equipmentStats(items[0], {}).defense, 18); // 本包钻石胸甲基础防御 9
});

test("动画管理点返回或关闭均回到合成主菜单，取消试播和子菜单不会改配置", async () => {
  const version = admin().version;
  const steps = [
    "动画管理", "返回",
    "动画管理", null,
    "动画管理", "丹炉试播", null, form => form.buttons.indexOf("丹"), "返回", "返回",
    "系统设置", "返回", null,
  ];
  await openCraftingEditor(editPlayer(steps));
  assert.equal(steps.length, 0);
  assert.equal(admin().version, version);
});

test("只绑定配方时没有站位，登记当前位置后重载可在空台看到图鉴提示", async () => {
  const draft = structuredClone(config);
  draft.stations[0].positions = [];
  assert.ok(admin("publish", admin().version, a, draft).version);
  work.clearAll();
  tickCrafting([a], 10);
  assert.equal(craftHud(a.id), undefined);
  const steps = ["合成台管理", "未登记位置", form => {
    assert.match(form.content, /尚无站位/);
    assert.match(form.content, /当前站位 1 1 0 1/);
    return form.buttons.indexOf("§a登记当前位置");
  }, "返回", "返回", null];
  const player = editPlayer(steps);
  player.getBlockFromViewDirection = () => ({ block: dim.getBlock(pos(0)) });
  await openCraftingEditor(player);
  assert.equal(steps.length, 0);
  reload();
  assert.deepEqual(admin().config.stations[0].positions, [{ work: pos(0), stand: pos(1) }]);
  player.playerPermissionLevel = 0;
  tickCrafting([player], 20);
  assert.match(craftHud(player.id), /潜行查看配方/);
});

test("连续登记在每次松开时写入独立版本，未结束就离线也保留已登记位置", async () => {
  const draft = structuredClone(config);
  draft.stations[0].positions = [];
  admin("publish", admin().version, a, draft);
  const p = editPlayer(["合成台管理", "test", "连续登记位置"]);
  p.getBlockFromViewDirection = () => ({ block: dim.getBlock(pos(p.location.x - 1)) });
  system.currentTick = 0;
  system.waitTicks = () => {
    const tick = ++system.currentTick;
    if (tick === 4) p.location = pos(5);
    p.isSneaking = tick === 1 || tick === 5;
    if (tick === 8) p.isValid = false;
  };
  await openCraftingEditor(p);
  reload();
  assert.deepEqual(admin().config.stations[0].positions, config.stations[0].positions);
});

function previewAt(player) {
  let response;
  eventBus.emit("craft:admin", { player, action: "preview", choices: TEST_RECIPE.animations,
    respond: value => { response = value; } });
  return response;
}

test("站位试播锁定炉顶，离开后粒子和声音仍在重生锚上方，不充能不扣料", () => {
  const p = actor(1);
  assert.ok(previewAt(p).ok);
  p.location = pos(30);
  for (let t = 1; t <= 18; t++) tickCrafting([p], t);
  assert.ok(particles.length);
  assert.equal(sounds.length, 1);
  assert.ok(emitters.every(pt => pt.x === 0.5 && pt.z === 0.5 && pt.y >= 3.05));
  assert.equal(charges.length, 0);
  assert.equal(getProfile(p).mana, 5000);
  assert.equal(work.slots[0].amount, 1);
});

test("离开站位时试播可瞄准已登记的丹炉，未选中时不在玩家位置播放", () => {
  const p = actor(7);
  p.getBlockFromViewDirection = () => ({ block: dim.getBlock(pos(10)) });
  assert.match(previewAt(p).error, /站位/);
  tickCrafting([p], 1);
  assert.equal(emitters.length, 0);
  p.getBlockFromViewDirection = () => ({ block: dim.getBlock(pos(4)) });
  assert.ok(previewAt(p).ok);
  for (let t = 2; t <= 19; t++) tickCrafting([p], t);
  assert.equal(sounds.length, 1);
  assert.ok(emitters.every(pt => pt.x === 4.5 && pt.z === 0.5 && pt.y >= 2.05));
  assert.deepEqual(emitters[0], { x: 4.5, y: 2.05, z: 0.5 });
});

test("准星对准炉顶重生锚也能试播，停用后拒绝试播", () => {
  const p = actor(7);
  p.getBlockFromViewDirection = () => ({ block: dim.getBlock(pos(0, 2)) });
  assert.ok(previewAt(p).ok);
  for (let t = 1; t <= 18; t++) tickCrafting([p], t);
  assert.deepEqual(emitters[0], { x: 0.5, y: 3.05, z: 0.5 });
  const draft = structuredClone(config);
  draft.stations[0].enabled = false;
  assert.ok(admin("publish", admin().version, a, draft).version);
  assert.match(previewAt(p).error, /站位/);
});

test("实际注灵、合成和结算统一在丹炉上方播放", () => {
  tickCrafting([a], 10);
  assert.deepEqual(emitters[0], { x: 0.5, y: 3.05, z: 0.5 });
  a.angle = -90;
  for (let t = 11; t <= 28; t++) tickCrafting([a], t);
  assert.equal(sounds.length, 1);
  assert.ok(emitters.every(pt => pt.x === 0.5 && pt.z === 0.5 && pt.y >= 3.05));
});
