import { EntityTypes, ItemStack, ItemTypes, system, world } from "@minecraft/server";
import { equipmentDefaults, equipmentScore, initializeEquipmentScores, seedEquipmentScores } from "./equipment-stats.js";

/** @typedef {import("./equipment-stats.js").EquipmentDefaults} EquipmentDefaults */
/** @typedef {EquipmentDefaults & { item: string, type: number, name: string }} ArmorDefinition */
/** @typedef {Readonly<EquipmentDefaults & { item: string, type?: number, name: string, scoreKey: string }>} Armor */
/** @typedef {"spirit" | "flintlock" | "sabre"} WeaponSkill */
/** @typedef {ArmorDefinition & { cooldown?: number, display?: string,
 *   skill?: WeaponSkill, projectile?: string, data?: number }} WeaponDefinition */
/** @typedef {Readonly<WeaponDefinition & { cooldown: number, display: string, scoreKey: string, displayName?: string }>} Weapon */

export const FISHING_ROD = "minecraft:fishing_rod";
export const TRIDENT = "minecraft:trident";
/** @type {Weapon} */
export const EMPTY_WEAPON = Object.freeze({ item: "", type: 0, name: "空手", cooldown: 10, display: "minecraft:golden_sword", scoreKey: "wq0", defaultAttack: 0 });

const WEAPON_PROPERTY = "gold:weapon/";
const WEAPON_COMPONENT = "gold:weapon";
const ARMOR_PROPERTY = "gold:armor/";
const ARMOR_COMPONENT = "gold:armor";
const IDENTIFIER = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
const SKILLS = new Set(["spirit", "flintlock", "sabre"]);
/** @type {Map<string, Weapon>} */
const weapons = new Map();
/** @type {Map<string, Armor>} */
const armors = new Map();
/** @type {Map<number, string>} */
const customTypes = new Map();
/** @type {Map<number, string>} */
const customArmorTypes = new Map();
/** @type {Set<string>} */
const projectileTypes = new Set();
/** @type {Set<string>} */
const legacyDisplayTypes = new Set();
const builtIns = new Set();
const builtInTypes = new Set([EMPTY_WEAPON.type, 99]);
let scoresReady = false;

/** @param {Weapon} weapon */
function storeWeapon(weapon) {
  const oldProjectile = weapons.get(weapon.item)?.projectile;
  weapons.set(weapon.item, weapon);
  if (oldProjectile && oldProjectile !== weapon.projectile
      && !Array.from(weapons.values()).some((entry) => entry.projectile === oldProjectile)) {
    projectileTypes.delete(oldProjectile);
  }
  if (weapon.projectile) projectileTypes.add(weapon.projectile);
  return weapon;
}

/** @param {WeaponDefinition} definition @param {number} defaultAttack @param {string} [scoreKey] */
function addBuiltIn(definition, defaultAttack, scoreKey = `wq${definition.type}`) {
  const { item, type, skill, projectile } = definition;
  builtIns.add(item);
  builtInTypes.add(type);
  const display = skill ? FISHING_ROD : item;
  if (!projectile) legacyDisplayTypes.add(display);
  storeWeapon(Object.freeze({ ...definition, defaultAttack, scoreKey, cooldown: definition.cooldown ?? (projectile ? 0 : 10), display }));
}

const materials = ["木", "石", "铁", "金", "钻石", "下界合金"];
/** @type {[string, number, number][]} */
const melee = [
  ["wooden_axe", 4, 25], ["stone_axe", 9, 20], ["iron_axe", 13, 20],
  ["golden_axe", 18, 10], ["diamond_axe", 21, 15], ["netherite_axe", 24, 12],
  ["wooden_sword", 4, 10], ["stone_sword", 5, 8], ["iron_sword", 6, 6],
  ["golden_sword", 7, 4], ["diamond_sword", 10, 6], ["netherite_sword", 13, 6],
];
melee.forEach(([item, attack, cooldown], index) => {
  const name = materials[index % materials.length] + (item.endsWith("_axe") ? "斧" : "剑");
  addBuiltIn({ item: `minecraft:${item}`, type: index + 1, name, cooldown }, attack);
});

addBuiltIn({ item: "minecraft:archer_pottery_sherd", type: 13, name: "灵力枪", skill: "spirit", data: 10 }, 15);
// 旧版两把枪共用 wqlx=13，但各自保留独立的攻击力分数。
addBuiltIn({ item: "minecraft:amethyst_cluster", type: 13, name: "燧发枪", skill: "flintlock" }, 30, "wq13_flintlock");
addBuiltIn({ item: "minecraft:flow_pottery_sherd", type: 14, name: "灵力弯刀", skill: "sabre", data: 10 }, 20);
addBuiltIn({ item: "minecraft:bow", type: 15, name: "弓", projectile: "minecraft:arrow" }, 9);
addBuiltIn({ item: "minecraft:crossbow", type: 16, name: "弩", projectile: "minecraft:arrow" }, 11);
addBuiltIn({ item: TRIDENT, type: 17, name: "三叉戟", projectile: "minecraft:thrown_trident" }, 15);

/** @type {[string, string, number, number, number][]} */
const spearAndPickaxeMaterials = [
  // 材质 ID、名称、长矛攻击力、长矛刺击冷却（刻）、镐攻击力。
  ["wooden", "木", 4, 13, 2],
  ["stone", "石", 5, 15, 3],
  ["copper", "铜", 6, 17, 4],
  ["iron", "铁", 7, 19, 5],
  ["golden", "金", 8, 19, 6],
  ["diamond", "钻石", 10, 21, 8],
  ["netherite", "下界合金", 13, 23, 10],
];
spearAndPickaxeMaterials.forEach(([material, name, spearAttack, spearCooldown, pickaxeAttack], index) => {
  addBuiltIn({ item: `minecraft:${material}_spear`, type: 201 + index, name: `${name}长矛`, cooldown: spearCooldown }, spearAttack);
  addBuiltIn({ item: `minecraft:${material}_pickaxe`, type: 208 + index, name: `${name}镐` }, pickaxeAttack);
});

const armorParts = ["helmet", "chestplate", "leggings", "boots"];
const armorDefense = {
  leather: [0, 3, 2, 1], chainmail: [0, 0, 0, 0], copper: [0, 0, 0, 0], iron: [0, 6, 5, 4],
  golden: [0, 15, 13, 10], diamond: [0, 9, 7, 5], netherite: [0, 11, 9, 6],
};
for (const [material, defense] of Object.entries(armorDefense)) {
  armorParts.forEach((part, index) => {
    const name = `${material}_${part}`;
    const item = `minecraft:${name}`;
    armors.set(item, Object.freeze({ item, name, scoreKey: `fj_${name}`, defaultDefense: defense[index] }));
  });
}
armors.set("minecraft:turtle_helmet", Object.freeze({ item: "minecraft:turtle_helmet", name: "海龟壳", scoreKey: "fj_turtle_helmet", defaultDefense: 0 }));

/** @param {WeaponDefinition} definition @returns {Weapon} */
function prepareCustomWeapon(definition) {
  if (!definition || typeof definition !== "object") throw new Error("需要提供武器定义。");
  const { item, type, name, skill, projectile, data } = definition;
  const cooldown = definition.cooldown ?? (projectile ? 0 : 10);
  const display = definition.display ?? (skill ? FISHING_ROD : item);
  if ([item, display, ...(projectile === undefined ? [] : [projectile])]
      .some((id) => typeof id !== "string" || !IDENTIFIER.test(id))) {
    throw new Error("物品、展示品和投射物需要使用带命名空间的 ID。");
  }
  if (typeof name !== "string" || !name.trim() || name.length > 255) throw new Error("武器名称需要有 1 至 255 个字符。");
  if (!Number.isInteger(type) || type < 1 || type > 2147483647 || builtInTypes.has(type)) {
    throw new Error("武器类型需要使用未被内置武器占用的正整数。");
  }
  const previous = weapons.get(item);
  if (builtIns.has(item) || (previous && previous.type !== type) || (customTypes.has(type) && customTypes.get(type) !== item)) {
    throw new Error("物品 ID 或武器类型已占用。");
  }
  if (!Number.isInteger(cooldown) || cooldown < 0 || cooldown > 2147483647) throw new Error("冷却需要填写非负整数 tick。");
  if (data !== undefined && (!Number.isInteger(data) || data < 0 || data > 32767)) throw new Error("物品 data 值无效。");
  if ((skill !== undefined && (!SKILLS.has(skill) || display !== FISHING_ROD || projectile !== undefined))
      || (projectile && (display !== item || data !== undefined))) {
    throw new Error("技能使用钓鱼竿展示品，投射武器使用原物品。两种方式只能选一种。");
  }
  if (projectile && cooldown !== 0) throw new Error("投射武器沿用原版使用间隔，cooldown 应为 0。");
  return Object.freeze({ ...equipmentDefaults(definition), item, type, name, cooldown, display, skill, projectile, data, scoreKey: `wq${type}`, displayName: name });
}

/** @param {Weapon} weapon */
function addCustomWeapon(weapon) {
  if (scoresReady) seedEquipmentScores(weapon.scoreKey, weapon);
  customTypes.set(weapon.type, weapon.item);
  return storeWeapon(weapon);
}

/** @param {ArmorDefinition} definition */
function prepareCustomArmor(definition) {
  if (!definition || typeof definition !== "object") throw new Error("需要提供防具定义。");
  const { item, type, name } = definition;
  if (typeof item !== "string" || !IDENTIFIER.test(item)) throw new Error("防具需要使用带命名空间的物品 ID。");
  if (typeof name !== "string" || !name.trim() || name.length > 255) throw new Error("防具名称需要有 1 至 255 个字符。");
  if (!Number.isInteger(type) || type < 1 || type > 2147483647) throw new Error("防具类型需要使用正整数。");
  const previous = armors.get(item);
  if ((previous && previous.type !== type) || (customArmorTypes.has(type) && customArmorTypes.get(type) !== item)) {
    throw new Error("防具物品 ID 或类型已占用。");
  }
  return Object.freeze({ ...equipmentDefaults(definition), item, type, name, scoreKey: `fj${type}` });
}

/** @param {ReturnType<typeof prepareCustomArmor>} armor */
function addCustomArmor(armor) {
  if (scoresReady) seedEquipmentScores(armor.scoreKey, armor);
  customArmorTypes.set(armor.type, armor.item);
  armors.set(armor.item, armor);
  return armor;
}

/** @param {WeaponDefinition} definition */
export function registerWeapon(definition) {
  return addCustomWeapon(prepareCustomWeapon(definition));
}

/** @param {ArmorDefinition} definition */
export function registerArmor(definition) {
  return addCustomArmor(prepareCustomArmor(definition));
}

/** @param {string} itemId */
export function getWeapon(itemId) {
  return weapons.get(itemId);
}

/** @param {string} itemId */
export function getArmor(itemId) {
  return armors.get(itemId);
}

/** @param {string} typeId */
export function isWeaponProjectile(typeId) {
  return projectileTypes.has(typeId);
}

/** @param {string} typeId */
export function isLegacyWeaponDisplay(typeId) {
  return legacyDisplayTypes.has(typeId);
}

/** @param {Weapon} [weapon] */
export function weaponAttack(weapon) {
  return weapon ? equipmentScore([weapon.scoreKey], "attack") : 0;
}

/** @param {Weapon} weapon */
function validateWeaponAssets(weapon) {
  if (!ItemTypes.get(weapon.item)) throw new Error(`世界里没有物品 ${weapon.item}。`);
  if (!ItemTypes.get(weapon.display)) throw new Error(`世界里没有展示品 ${weapon.display}。`);
  if (weapon.projectile && !EntityTypes.get(weapon.projectile)) throw new Error(`世界里没有投射物 ${weapon.projectile}。`);
}

/** @param {WeaponDefinition} definition */
export function saveWeaponRegistration(definition) {
  const weapon = prepareCustomWeapon(definition);
  validateWeaponAssets(weapon);
  world.setDynamicProperty(WEAPON_PROPERTY + weapon.item.replace(":", "/"), JSON.stringify(weapon));
  return addCustomWeapon(weapon);
}

/** @param {ArmorDefinition} definition */
export function saveArmorRegistration(definition) {
  const armor = prepareCustomArmor(definition);
  if (!ItemTypes.get(armor.item)) throw new Error(`世界里没有物品 ${armor.item}。`);
  world.setDynamicProperty(ARMOR_PROPERTY + armor.item.replace(":", "/"), JSON.stringify(armor));
  return addCustomArmor(armor);
}

/** @param {import("@minecraft/server").ItemStack} item @param {string} componentId */
function declaredEquipment(item, componentId) {
  const component = item.getComponent(componentId);
  if (!component) return undefined;
  const params = component.customComponentParameters.params;
  if (!params || typeof params !== "object" || Array.isArray(params)) throw new Error("装备组件参数需要是对象。");
  return { .../** @type {Omit<WeaponDefinition, "item">} */ (params), item: item.typeId };
}

function registerDeclaredEquipment() {
  for (const itemType of ItemTypes.getAll()) {
    if (itemType.id.startsWith("minecraft:")) continue;
    let item;
    try {
      item = new ItemStack(itemType);
    } catch (error) {
      console.warn(`[Gold] 无法读取物品 ${itemType.id} 的装备声明：${error}`);
      continue;
    }
    try {
      const definition = !weapons.has(itemType.id) && declaredEquipment(item, WEAPON_COMPONENT);
      if (definition) {
        const weapon = prepareCustomWeapon(definition);
        validateWeaponAssets(weapon);
        addCustomWeapon(weapon);
      }
    } catch (error) {
      console.warn(`[Gold] 物品 ${itemType.id} 的武器声明加载失败：${error}`);
    }
    try {
      const definition = !armors.has(itemType.id) && declaredEquipment(item, ARMOR_COMPONENT);
      if (definition) registerArmor(definition);
    } catch (error) {
      console.warn(`[Gold] 物品 ${itemType.id} 的防具声明加载失败：${error}`);
    }
  }
}

system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
  itemComponentRegistry.registerCustomComponent(WEAPON_COMPONENT, {});
  itemComponentRegistry.registerCustomComponent(ARMOR_COMPONENT, {});
});

world.afterEvents.worldLoad.subscribe(() => {
  initializeEquipmentScores();
  scoresReady = true;
  for (const equipment of [EMPTY_WEAPON, ...weapons.values(), ...armors.values()]) {
    seedEquipmentScores(equipment.scoreKey, equipment);
  }
  for (const key of world.getDynamicPropertyIds()) {
    const isArmor = key.startsWith(ARMOR_PROPERTY);
    if (!isArmor && !key.startsWith(WEAPON_PROPERTY)) continue;
    const definition = world.getDynamicProperty(key);
    if (typeof definition !== "string") continue;
    try {
      const equipment = JSON.parse(definition);
      if (isArmor) registerArmor(equipment);
      else registerWeapon(equipment);
    } catch (error) {
      console.warn(`[Gold] 装备配置 ${key} 加载失败：${error}`);
    }
  }
  registerDeclaredEquipment();
});

system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
  const isArmor = id === "gold:register_armor";
  if (!isArmor && id !== "gold:register_weapon") return;
  let reply;
  try {
    const definition = JSON.parse(message);
    if (isArmor) {
      const armor = saveArmorRegistration(definition);
      reply = `已注册防具 ${armor.name}（${armor.item}）。计分项名称为 ${armor.scoreKey}。`;
    } else {
      const weapon = saveWeaponRegistration(definition);
      reply = `已注册武器 ${weapon.name}（${weapon.item}）。计分项名称为 ${weapon.scoreKey}。`;
    }
  } catch (error) {
    reply = `注册装备失败：${error instanceof Error ? error.message : String(error)}`;
  }
  if (sourceEntity?.isValid && sourceEntity.typeId === "minecraft:player") {
    /** @type {import("@minecraft/server").Player} */ (sourceEntity).sendMessage(reply);
  } else {
    console.warn(`[Gold] ${reply}`);
  }
}, { namespaces: ["gold"] });
