/**
 * 装备与武器技能数据表（单一数据源）。
 *
 * @typedef {{
 *   id: string,
 *   mode: "ray" | "arc",
 *   manaCost: number,
 *   ammo?: { item: string, data?: number, amount: number },
 *   ignorePlayerBaseAttack?: boolean,
 *   range: number,
 *   step?: number,
 *   arcCos?: number,
 *   cameraShake?: string,
 *   sound: { id: string, radius: number, volume: number, pitch: number, extraCommand?: string },
 *   particle: string,
 *   arcRadius?: number,
 * }} WeaponSkillTemplate
 *
 * @typedef {{
 *   item: string,
 *   type: number,
 *   name: string,
 *   kind?: string,
 *   rarity?: string,
 *   description?: string[],
 *   cooldown: number,
 *   display: string,
 *   skill?: string,
 *   projectile?: string,
 *   data?: number,
 *   stats: Record<string, number>,
 *   displayName?: string,
 * }} WeaponSpec
 *
 * @typedef {{
 *   item: string,
 *   type?: number,
 *   name: string,
 *   kind?: string,
 *   rarity?: string,
 *   description?: string[],
 *   stats: Record<string, number>,
 * }} ArmorSpec
 */

export const FISHING_ROD = "minecraft:fishing_rod";
export const TRIDENT = "minecraft:trident";
export const BOW = "minecraft:bow";

/** 数据驱动武器技能模板：新增技能只需在此加配置，无需修改战斗引擎。 */
/** @type {Record<string, WeaponSkillTemplate>} */
export const SKILL_TEMPLATES = Object.freeze({
  spirit: {
    id: "spirit",
    mode: "ray",
    manaCost: 7,
    range: 20,
    step: 0.8,
    cameraShake: "camerashake add @a[r=30] 0.2 0.1 positional",
    sound: { id: "mob.zombie.woodbreak", radius: 0, volume: 9, pitch: 7 },
    particle: "minecraft:endrod",
  },
  flintlock: {
    id: "flintlock",
    mode: "ray",
    manaCost: 0,
    ammo: { item: "minecraft:iron_nugget", data: 10, amount: 1 },
    ignorePlayerBaseAttack: true,
    range: 20,
    step: 0.8,
    cameraShake: "camerashake add @s 0.3 0.2 positional",
    sound: { id: "mob.zombie.woodbreak", radius: 30, volume: 9, pitch: 7 },
    particle: "minecraft:basic_crit_particle",
  },
  sabre: {
    id: "sabre",
    mode: "arc",
    manaCost: 10,
    range: 5,
    arcCos: Math.SQRT1_2,
    cameraShake: "camerashake add @s 0.2 0.1 positional",
    sound: { id: "mob.snowgolem.hurt", radius: 50, volume: 1, pitch: 4, extraCommand: "playsound sweep @a[r=6] ~ ~ ~ 1 1 0" },
    particle: "minecraft:basic_crit_particle",
    arcRadius: 3,
  },
});

/** @type {WeaponSpec} */
export const EMPTY_WEAPON = Object.freeze({
  item: "",
  type: 0,
  name: "空手",
  cooldown: 10,
  display: "minecraft:golden_sword",
  stats: Object.freeze({ attack: 0 }),
});

/** 构建内置武器列表 */
export function buildBuiltInWeapons() {
  /** @type {WeaponSpec[]} */
  const list = [];
  const materials = ["木", "石", "铁", "金", "钻石", "下界合金"];
  /** @type {[string, number, number][]} */
  const melee = [
    ["wooden_axe", 4, 25], ["stone_axe", 9, 20], ["iron_axe", 13, 20],
    ["golden_axe", 18, 10], ["diamond_axe", 21, 15], ["netherite_axe", 24, 12],
    ["wooden_sword", 4, 10], ["stone_sword", 5, 8], ["iron_sword", 6, 6],
    ["golden_sword", 7, 4], ["diamond_sword", 10, 6], ["netherite_sword", 13, 6],
  ];
  melee.forEach(([id, attack, cooldown], index) => {
    const item = `minecraft:${id}`;
    const name = materials[index % materials.length] + (id.endsWith("_axe") ? "斧" : "剑");
    list.push({ item, type: index + 1, name, cooldown, display: item, stats: { attack } });
  });

  list.push(
    { item: "minecraft:archer_pottery_sherd", type: 13, name: "灵力枪", cooldown: 10, display: FISHING_ROD, skill: "spirit", data: 10, stats: { attack: 15 } },
    { item: "minecraft:amethyst_cluster", type: 1301, name: "燧发枪", cooldown: 10, display: FISHING_ROD, skill: "flintlock", stats: { attack: 30 } },
    { item: "minecraft:flow_pottery_sherd", type: 14, name: "灵力弯刀", cooldown: 10, display: FISHING_ROD, skill: "sabre", data: 10, stats: { attack: 20 } },
    { item: BOW, type: 15, name: "弓", cooldown: 0, display: BOW, projectile: "minecraft:arrow", stats: { attack: 9 } },
    { item: "minecraft:crossbow", type: 16, name: "弩", cooldown: 0, display: "minecraft:crossbow", projectile: "minecraft:arrow", stats: { attack: 11 } },
    { item: TRIDENT, type: 17, name: "三叉戟", cooldown: 0, display: TRIDENT, projectile: "minecraft:thrown_trident", stats: { attack: 15 } },
  );

  /** @type {[string, string, number, number, number][]} */
  const spearAndPickaxe = [
    ["wooden", "木", 4, 13, 2],
    ["stone", "石", 5, 15, 3],
    ["copper", "铜", 6, 17, 4],
    ["iron", "铁", 7, 19, 5],
    ["golden", "金", 8, 19, 6],
    ["diamond", "钻石", 10, 21, 8],
    ["netherite", "下界合金", 13, 23, 10],
  ];
  spearAndPickaxe.forEach(([mat, label, spearAtk, spearCd, pickAtk], index) => {
    const spear = `minecraft:${mat}_spear`;
    const pick = `minecraft:${mat}_pickaxe`;
    list.push(
      { item: spear, type: 201 + index, name: `${label}长矛`, cooldown: spearCd, display: spear, stats: { attack: spearAtk } },
      { item: pick, type: 208 + index, name: `${label}镐`, cooldown: 10, display: pick, stats: { attack: pickAtk } },
    );
  });

  return list;
}

/** 构建内置防具列表 */
export function buildBuiltInArmors() {
  /** @type {ArmorSpec[]} */
  const list = [];
  const parts = ["helmet", "chestplate", "leggings", "boots"];
  const defenseMap = {
    leather: [0, 3, 2, 1],
    chainmail: [0, 0, 0, 0],
    copper: [0, 0, 0, 0],
    iron: [0, 6, 5, 4],
    golden: [0, 15, 13, 10],
    diamond: [0, 9, 7, 5],
    netherite: [0, 11, 9, 6],
  };
  for (const [material, values] of Object.entries(defenseMap)) {
    parts.forEach((part, idx) => {
      const name = `${material}_${part}`;
      list.push({ item: `minecraft:${name}`, name, stats: { defense: values[idx] } });
    });
  }
  list.push({ item: "minecraft:turtle_helmet", name: "海龟壳", stats: { defense: 0 } });
  return list;
}

// 首个不可堆叠品质样品。发布时从防具定义读取基础防御。
export const QUALITY_ARMOR = { item: "minecraft:iron_chestplate", name: "铁胸甲", attribute: "defense" };

// 未改名的内置防具使用中文名，保留管理员登记的自定义名称。
const MATERIAL_NAMES = { leather: "皮革", chainmail: "锁链", copper: "铜", iron: "铁",
  golden: "金", diamond: "钻石", netherite: "下界合金" };
const PART_NAMES = { helmet: "头盔", chestplate: "胸甲", leggings: "护腿", boots: "靴子" };
export function qualityItemName({ item, name }) {
  if (item !== "minecraft:" + name) return name;
  const [material, part] = name.split("_");
  return MATERIAL_NAMES[material] && PART_NAMES[part] ? MATERIAL_NAMES[material] + PART_NAMES[part] : name;
}
