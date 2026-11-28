import { system, world } from "@minecraft/server";
import { readScore, score, setScore } from "./scoreboard.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("./equipment-stats.js").EquipmentAttribute} EquipmentAttribute */
/** @typedef {import("./equipment-stats.js").EquipmentScoreReader} EquipmentScoreReader */

/** @type {Map<number, [string, number?]>} */
const TECHNIQUES = new Map([
  [1, ["小衍水决", 2]], [2, ["玄黄清心咒", 2]], [3, ["玄黄练心决", 1]],
  [4, ["烘炉功", 5]], [5, ["云水幻梦功", 2]], [6, ["造化烘炉功", 5]],
  [7, ["破阵子", 2]], [8, ["铁布衫", 2]], [9, ["星尘引气决", 2]],
  [10, ["青木生长决", 3]], [11, ["厚土归元功", 3]], [12, ["庚金裂石决", 2]],
  [13, ["爬山诀", 1]], [14, ["风息步", 2]], [15, ["藏剑术", 2]],
  [16, ["五灵感气法", 4]], [17, ["大日金乌诀", 2]], [18, ["灵植共生法", 2]],
  [19, ["聚灵纳气诀", 2]], [20, ["八荒镇海桩", 2]],
  [99, ["生死禅功(上卷)", 7]], [100, ["生死禅功(下卷)", 2]],
  [101, ["玄黄生死禅功", 10]], [102, ["坐山决", 5]], [103, ["沧海游龙功", 6]],
  [104, ["身化他自在", 5]], [301, ["千机玉寰金章", 2]],
]);

const TREASURES = [
  "", "§a虬龙枝", "§6锈剑道玄", "§0天煞剑意", "§5附魔金苹果", "§2不眠瞳", "§b沧海珠",
  "§a青藤心露", "§c血眼", "§4黄苹果", "§f奇物4", "§f飘零梅", "§f烬海遗骨",
  "§f无相天章", "§f赤曜古藤", "§f听潮玉简", "§f山川百脉阵图", "§f烈炎羽", "§f行云碑", "§f灵怒火",
];
const ATTRIBUTES = [
  ["hp2", "§c生命上限"], ["ll2", "§9灵力上限"], ["hl", "§5回灵"], ["hx", "§c回血"],
  ["bj", "§6暴击"], ["bs", "§3暴伤"], ["zs", "§f真伤"], ["atk", "§4攻击力"],
  ["sb", "§e闪避"], ["fy", "§f防御"],
];
const REALMS = [
  "§f§l凡人",
  "§a§l练气初期", "§a§l练气中期", "§a§l练气后期", "§a§l练气圆满",
  "§7§l筑基初期", "§7§l筑基中期", "§7§l筑基后期", "§7§l筑基圆满",
  "§g§l金丹初期", "§g§l金丹中期", "§g§l金丹后期", "§g§l金丹圆满",
  "§e§l元婴初期", "§e§l元婴中期", "§e§l元婴后期", "§e§l元婴圆满",
  "§5§l化神初期", "§5§l化神中期", "§5§l化神后期", "§5§l化神圆满",
];

/** @type {Map<string, (number | undefined)[]>} */
const previousAttributes = new Map();
let previousOnlineCount;

/** @param {number} id */
export function treasureLabel(id) {
  return TREASURES[id] ? `【${TREASURES[id]}§r】` : "";
}

/** @param {number} id */
export function techniqueLabel(id) {
  const technique = TECHNIQUES.get(id);
  return technique ? `【${id >= 301 ? "§e" : "§b"}${technique[0]}§r】` : "";
}

/** @param {number} id */
function techniqueLine(id) {
  const label = techniqueLabel(id);
  const realm = id < 99 ? "§2练气" : id < 301 ? "§7筑基" : "§e元婴";
  return label ? `§4▪ ${realm}功法 §r${label}` : "";
}

/** @param {Player} player */
function notifyAttributeChanges(player) {
  const old = previousAttributes.get(player.id);
  const current = ATTRIBUTES.map(([objective]) => readScore(player, objective));
  previousAttributes.set(player.id, current);
  if (!old) return;

  const changes = [];
  for (const [index, value] of current.entries()) {
    if (value !== undefined && old[index] !== undefined && old[index] !== value) {
      changes.push(`[属性变化] ${ATTRIBUTES[index][1]}§r 变为${value}`);
    }
  }
  if (changes.length) player.sendMessage(changes.join("\n"));
}

/** @param {number} value @param {number} bonus */
function withBonus(value, bonus) {
  return `${value}(${bonus >= 0 ? "+" : ""}${bonus})`;
}

/** @param {Player} player @param {readonly string[]} keys @param {EquipmentScoreReader} readEquipment */
export function showPersonalInfo(player, keys, readEquipment) {
  /** @param {string} objective */
  const value = (objective) => score(player, objective);
  /** @param {string} base @param {EquipmentAttribute} attribute @param {string} [extra] */
  const equipped = (base, attribute, extra) =>
    withBonus(value(base) + (extra ? value(extra) : 0), readEquipment(keys, attribute));
  const realm = REALMS[value("dj")] ?? "敬请期待";
  const health = readScore(player, "hp2") === undefined
    ? withBonus(value("hp2hp2"), 0) : equipped("hp2", "health", "hp2a");
  const mana = readScore(player, "ll2") === undefined
    ? withBonus(value("ll2ll2"), 0) : equipped("ll2", "mana", "ll2a");
  const lines = [
    ` §f[ §b还真面板 §f]  §8-§f  ${player.name}§7`,
    " §f▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁",
    `§0▪ §cHP: §f${value("hp")}/${health}§e   ▪ 境界: ${realm}`,
    `§r§0▪ §3MP: §f${value("ll")}/${mana}§b   ▪ 修为: §f${value("jy")}/${value("jy2")}`,
    `§3▪ §3攻击力: §f${equipped("atk", "attack")}     §3▪ §3防御力: §f${equipped("fy", "defense")}`,
    `§4▪ §4暴击率: §f${equipped("bj", "criticalChance", "bja")}%    §4▪ §4闪避率: §f${equipped("sb", "evasion", "sba")}%`,
    `§4▪ §4暴击加成: §f${equipped("bs", "criticalDamage", "bsa")}%    §4▪ §4爆伤减免: §f${equipped("bsjm", "criticalDamageReduction")}%`,
    `§4▪ §4命中加成: §f${equipped("mz", "accuracy", "mza")}%    §4▪ §4免暴率: §f${equipped("mb", "criticalResistance")}%`,
    `§4▪ §4吸血率: §f${equipped("xx", "lifeSteal")}%`,
    `§d▪ §dHPR:    §f${withBonus(value("hx"), value("hxa"))}     §d▪ §dMPR:    §f${withBonus(value("hl"), value("hla"))}`,
  ];
  player.onScreenDisplay.setActionBar(lines.join("\n") + "\n\n\n\n\n");
}

/** @param {Player} player @param {number} technique @param {Player[]} peers */
function showCultivationStatus(player, technique, peers) {
  const lines = [
    `§f[§c修仙状态§f]§8 -- §f${player.name}§7`,
    "§f▁▁▁▁▁▁▁▁▁▁▁▁▁▁",
    `§0▪ §b灵石: §f${score(player, "ls")}    §0▪ §e耀金: §f${score(player, "yj")}`,
    `§1▪ §3修道: §f${score(player, "day")} 载`,
    `§2▪ §d剧情: §f${score(player, "jq")}    §2▪ §5任务: §f${score(player, "rw")}`,
  ];
  const treasure = treasureLabel(score(player, "tdqw"));
  if (treasure) lines.push(`§3▪ §a筑基奇物：  §r ${treasure}`);
  const techniqueText = techniqueLine(technique);
  if (techniqueText) lines.push(techniqueText);
  lines.push(`§f当前功法修炼人数: §e§l${Math.max(1, score(player, "gfrs"))}§r`);
  const names = peers.filter((peer) => peer.id !== player.id).map((peer) => peer.name);
  if (names.length) lines.push(`§3▪ §l§f修行玩家 §r${names.join("§7, §f")}`);
  player.onScreenDisplay.setActionBar(lines.join("\n"));
}

/** @param {Player} player @param {number} technique @param {number} remaining */
function showLearning(player, technique, remaining) {
  const mana = score(player, "ll");
  const maxMana = readScore(player, "ll2ll2") ?? score(player, "ll2");
  const lines = [
    "--------[领悟功法中]--------",
    `§0▪ §f时间 ${remaining}s`,
    `§3▪ §b灵力 §f${mana}/${maxMana}`,
  ];
  const manaCost = TECHNIQUES.get(technique)?.[1];
  if (manaCost !== undefined && mana < manaCost) lines.push("§4▪ §f当前灵力过低，无法继续领悟功法！");
  const techniqueText = techniqueLine(technique);
  if (techniqueText) lines.push(techniqueText);
  player.onScreenDisplay.setActionBar(lines.join("\n"));
}

/** @param {Player} player */
function tickLearning(player) {
  if (!player.hasTag("gf")) return;
  const remaining = score(player, "gftime");
  if (remaining <= 0) return;
  const manaCost = TECHNIQUES.get(score(player, "gf"))?.[1];
  if (manaCost === undefined) return;
  const mana = score(player, "ll");
  if (mana < manaCost) return;
  setScore(player, "gftime", remaining - 1);
  setScore(player, "ll", mana - manaCost);
}

system.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity }) => {
  if (id === "gold:gf_tick" && sourceEntity?.isValid && sourceEntity.typeId === "minecraft:player") {
    tickLearning(/** @type {Player} */ (sourceEntity));
  }
}, { namespaces: ["gold"] });

world.afterEvents.playerLeave.subscribe(({ playerId }) => previousAttributes.delete(playerId));
system.runInterval(() => {
  const players = world.getPlayers().map((player) => ({ player, technique: score(player, "gf") }));
  /** @type {Map<number, Player[]>} */
  const groups = new Map();
  for (const { player, technique } of players) {
    if (technique <= 0) continue;
    const group = groups.get(technique) ?? [];
    group.push(player);
    groups.set(technique, group);
  }

  const peerObjective = world.scoreboard.getObjective("gfrs");
  if (players.length !== previousOnlineCount) {
    const onlineObjective = world.scoreboard.getObjective("rs");
    if (onlineObjective) {
      onlineObjective.setScore("rs", players.length);
      previousOnlineCount = players.length;
    }
  }

  for (const { player, technique } of players) {
    const peers = groups.get(technique) ?? [];
    if (peerObjective) {
      const count = Math.max(1, peers.length);
      const previous = peerObjective.getScore(player);
      if (previous !== count) {
        peerObjective.setScore(player, count);
        if ((previous ?? 1) !== count) player.addTag("法不可同修");
      }
    }
    notifyAttributeChanges(player);
    if (player.hasTag("tpsj") || score(player, "cd") > 0) continue;
    const panel = score(player, "xqcd");
    if (panel === 4) {
      showCultivationStatus(player, technique, peers);
    } else if (panel === 0 && player.hasTag("gf")) {
      const remaining = score(player, "gftime");
      if (remaining > 0) showLearning(player, technique, remaining);
    }
  }
}, 5);
