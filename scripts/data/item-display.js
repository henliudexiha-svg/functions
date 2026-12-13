// 原生物品的 display_name 和脚本生成的品质物品共用同一组排版规则。
export const QUALITY_COLORS = [
  ["f", "白", "普通", "凡品"], ["a", "绿", "优秀", "良品", "下品"],
  ["b", "青", "精良", "精工", "中品"], ["9", "蓝", "稀有", "上品"],
  ["d", "紫", "史诗", "极品"], ["6", "橙", "传说", "仙品"],
  ["c", "红", "神话", "神品"], ["e", "金", "至尊"], ["7", "灰", "粗制", "劣质"],
  ["1", "深蓝"], ["2", "深绿"], ["3", "深青"], ["4", "深红"],
  ["5", "深紫"], ["8", "深灰"], ["0", "黑"],
];

export function qualityColor(name, color) {
  if (color !== undefined) {
    if (typeof color !== "string" || !/^§?[0-9a-f]$/i.test(color)) throw new Error("品质颜色请填 0–9 或 a–f");
    return "§" + color.slice(-1).toLowerCase();
  }
  const rank = name.replace(/§./g, "").trim().replace(/[+?−-]+$/, "").toUpperCase();
  const preset = QUALITY_COLORS.find(([, , ...names]) => names.includes(rank));
  return name.match(/§[0-9a-f]/i)?.[0] ?? "§" + (preset?.[0] ?? "f");
}

const kinds = {
  axe: "斧头", pickaxe: "镐", sword: "剑", bow: "弓", crossbow: "弩", spear: "长矛",
  trident: "三叉戟", mace: "重锤", shovel: "铲子", hoe: "锄头", shield: "盾牌",
  helmet: "头盔", chestplate: "胸甲", leggings: "护腿", boots: "靴子", robe: "道袍",
};

export function equipmentKind(definition) {
  if (definition.kind) return definition.kind;
  const skill = { spirit: "灵力枪", flintlock: "燧发枪", sabre: "弯刀" }[definition.skill];
  if (skill) return skill;
  for (const item of [definition.item, definition.display]) {
    const kind = kinds[item?.split(/[:_]/).pop()];
    if (kind) return kind;
  }
  return definition.projectile ? "远程武器" : definition.display ? "武器" : "防具";
}

const shortLabels = {
  attack: "攻击", defense: "防御", criticalChance: "暴击", criticalDamage: "暴伤",
  criticalResistance: "免暴", lifeSteal: "吸血", evasion: "闪避", accuracy: "命中",
};

export function statLabel(field) {
  return field.effectName ?? shortLabels[field.id] ?? field.label;
}

// 先对最终值取整，再求差。百分比的括号表示百分点，持续时间不参与倍率。
export function statText(field, value) {
  const { base, unit = "", seconds } = field;
  const range = Array.isArray(base);
  const values = range ? value : [value];
  const bases = range ? base : [base];
  const changes = values.map((n, i) => n - bases[i]);
  const delta = changes.some(Boolean)
    ? "(" + changes.map(n => n > 0 ? "+" + n : String(n)).join("~") + ")" : "";
  const duration = seconds === undefined ? "" : "  " + seconds + "s";
  return statLabel(field) + ": " + (field.prefix ?? "") + bases.join("~") + unit + delta + duration + (field.suffix ?? "");
}

export const plainText = text => text.replace(/§./g, "").trim();

// 基础值与品质差值独立着色，负值结束后立即恢复品质色。
function colorStat(text, tone) {
  return text.replace(/\(-\d+(?:\.\d+)?(?:~-?\d+)?\)|-\d+(?:\.\d+)?%?/g,
    number => "§c§l" + number + tone + "§l");
}

const RARITY_COLORS = { E: "f", D: "a", C: "b", B: "9", A: "d", S: "6", SS: "c", SSS: "c" };
const RARITY_PREFIX = /^\[([A-Z]+[+?−-]*)\]\s*/;

export function itemTitle(name, rarity, tone = "§f") {
  const text = plainText(name);
  const prefix = text.match(RARITY_PREFIX);
  const rank = rarity || prefix?.[1];
  if (!rank) return "§r" + tone + text + "§r";
  const code = RARITY_COLORS[rank.replace(/[+?−-]+$/, "")] ?? "f";
  return "§r§" + code + "[" + rank + "] " + tone + text.replace(RARITY_PREFIX, "") + "§r";
}

export function itemCard({ name, rarity, quality, color, kind, description = [], stats = [] }) {
  const tone = qualityColor(quality, color);
  const title = itemTitle(name, rarity, tone);
  const lines = [
    "§r§f§l品质: " + tone + "§l" + plainText(quality) + "§r",
    "§r§f§l类型: " + plainText(kind) + "§r",
  ];
  if (description.length) lines.push("§r", ...description.map(line => "§r§f" + plainText(line) + "§r"));
  if (stats.length) lines.push("§r", ...stats.map(line => "§r" + tone + "§l" + colorStat(line, tone) + "§r"));
  return { title, lines };
}
