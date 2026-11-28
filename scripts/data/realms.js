/**
 * 境界数据表（单一数据源）。
 * 整合了原 djsx.mcfunction、cultivation-display.js、main.js 中的三份重复境界定义。
 *
 * @typedef {{
 *   level: number,
 *   name: string,
 *   majorName: string,
 *   deathBroadcastRadius: number,
 *   expRequired: number,
 *   stats: Record<string, number>,
 *   requiresTreasure?: boolean,
 *   trial?: { rounds: number, intensityRange: [number, number], divisor: number },
 *   breakthroughTemplate?: string,
 * }} RealmDefinition
 */

/** @type {readonly RealmDefinition[]} */
export const REALMS = Object.freeze([
  {
    level: 0, name: "§f§l凡人", majorName: "凡人", deathBroadcastRadius: 0, expRequired: 100,
    stats: { maxHealth: 200, maxMana: 0, attack: 1, defense: 0, healthRegen: 1, manaRegen: 0, criticalChance: 0, criticalDamage: 0, evasion: 1, trueDamage: 1 },
  },
  {
    level: 1, name: "§a§l练气初期", majorName: "§a§l练气修士", deathBroadcastRadius: 100, expRequired: 150,
    stats: { maxHealth: 150, maxMana: 150, attack: 7, defense: 2, healthRegen: 2, manaRegen: 1, criticalChance: 2, criticalDamage: 10, evasion: 1, trueDamage: 1 },
    breakthroughTemplate: "§3§l修士 §l§6{{player}}§l§f洗去凡人§0瘴气§f，突破到练气初期，从此§4仙§3凡§f两立",
  },
  {
    level: 2, name: "§a§l练气中期", majorName: "§a§l练气修士", deathBroadcastRadius: 100, expRequired: 200,
    stats: { maxHealth: 250, maxMana: 165, attack: 12, defense: 3, healthRegen: 2, manaRegen: 1, criticalChance: 2, criticalDamage: 15, evasion: 1, trueDamage: 1 },
    breakthroughTemplate: "§3§l修士 §l§6{{player}}§l§f吸天地之灵，突破到练气中期",
  },
  {
    level: 3, name: "§a§l练气后期", majorName: "§a§l练气修士", deathBroadcastRadius: 100, expRequired: 600,
    stats: { maxHealth: 350, maxMana: 225, attack: 17, defense: 5, healthRegen: 3, manaRegen: 2, criticalChance: 3, criticalDamage: 20, evasion: 1, trueDamage: 1 },
    breakthroughTemplate: "§3§l修士 §l§6{{player}}§l§f吸天地之灵，突破到练气后期",
  },
  {
    level: 4, name: "§a§l练气圆满", majorName: "§a§l练气修士", deathBroadcastRadius: 100, expRequired: 2000,
    stats: { maxHealth: 450, maxMana: 300, attack: 23, defense: 8, healthRegen: 4, manaRegen: 2, criticalChance: 3, criticalDamage: 25, evasion: 1, trueDamage: 1 },
    trial: { rounds: 5, intensityRange: [3, 5], divisor: 2 },
    breakthroughTemplate: "§3§l修士 §l§6{{player}}§l§f吸天地之灵，突破到练气圆满，即将展望筑基大道",
  },
  {
    level: 5, name: "§7§l筑基初期", majorName: "§7§l筑基修士", deathBroadcastRadius: 300, expRequired: 2500,
    requiresTreasure: true,
    stats: { maxHealth: 1000, maxMana: 800, attack: 70, defense: 20, healthRegen: 15, manaRegen: 3, criticalChance: 3, criticalDamage: 30, evasion: 1, trueDamage: 1 },
    breakthroughTemplate: "§3§l修士 §l§6{{player}}§l§f假天地之奇，{{#if treasure}}奇物{{treasure}}成就道基，{{/if}}突破到筑基初期!",
  },
  {
    level: 6, name: "§7§l筑基中期", majorName: "§7§l筑基修士", deathBroadcastRadius: 300, expRequired: 3800,
    stats: { maxHealth: 1500, maxMana: 1000, attack: 105, defense: 30, healthRegen: 20, manaRegen: 4, criticalChance: 4, criticalDamage: 35, evasion: 1, trueDamage: 1 },
    breakthroughTemplate: "§3§l修士 §l§6{{player}}§l§f假天地之奇，突破到筑基中期",
  },
  {
    level: 7, name: "§7§l筑基后期", majorName: "§7§l筑基修士", deathBroadcastRadius: 300, expRequired: 6800,
    stats: { maxHealth: 2000, maxMana: 1200, attack: 140, defense: 40, healthRegen: 30, manaRegen: 5, criticalChance: 4, criticalDamage: 39, evasion: 2, trueDamage: 1 },
    breakthroughTemplate: "§3§l修士 §l§6{{player}}§l§f假天地之奇，突破到筑基后期",
  },
  {
    level: 8, name: "§7§l筑基圆满", majorName: "§7§l筑基修士", deathBroadcastRadius: 300, expRequired: 12000,
    stats: { maxHealth: 2500, maxMana: 1400, attack: 175, defense: 50, healthRegen: 40, manaRegen: 6, criticalChance: 4, criticalDamage: 44, evasion: 2, trueDamage: 1 },
    breakthroughTemplate: "§3§l修士 §l§6{{player}}§l§f假天地之奇，突破到筑基圆满，即将展望金丹大道!!",
  },
  {
    level: 9, name: "§g§l金丹初期", majorName: "§g§l金丹修士", deathBroadcastRadius: 500, expRequired: 7500,
    stats: { maxHealth: 3500, maxMana: 1000, attack: 100, defense: 30, healthRegen: 20, manaRegen: 10, criticalChance: 5, criticalDamage: 60, evasion: 2, trueDamage: 1 },
    breakthroughTemplate: "§3§l修士 §l§6{{player}}§l§f大道初成，突破到金丹初期!",
  },
  { level: 10, name: "§g§l金丹中期", majorName: "§g§l金丹修士", deathBroadcastRadius: 500, expRequired: 15000, stats: { maxHealth: 4200, maxMana: 1300, attack: 130, defense: 40, healthRegen: 25, manaRegen: 12, criticalChance: 5, criticalDamage: 65, evasion: 2, trueDamage: 1 } },
  { level: 11, name: "§g§l金丹后期", majorName: "§g§l金丹修士", deathBroadcastRadius: 500, expRequired: 25000, stats: { maxHealth: 5000, maxMana: 1600, attack: 160, defense: 50, healthRegen: 30, manaRegen: 15, criticalChance: 6, criticalDamage: 70, evasion: 3, trueDamage: 1 } },
  { level: 12, name: "§g§l金丹圆满", majorName: "§g§l金丹修士", deathBroadcastRadius: 500, expRequired: 40000, stats: { maxHealth: 6000, maxMana: 2000, attack: 200, defense: 65, healthRegen: 35, manaRegen: 18, criticalChance: 6, criticalDamage: 75, evasion: 3, trueDamage: 1 } },
  { level: 13, name: "§e§l元婴初期", majorName: "§f§l元婴修士", deathBroadcastRadius: 1000, expRequired: 60000, stats: { maxHealth: 8000, maxMana: 3000, attack: 260, defense: 85, healthRegen: 50, manaRegen: 24, criticalChance: 8, criticalDamage: 85, evasion: 4, trueDamage: 5 } },
  { level: 14, name: "§e§l元婴中期", majorName: "§f§l元婴修士", deathBroadcastRadius: 1000, expRequired: 85000, stats: { maxHealth: 10000, maxMana: 3600, attack: 320, defense: 105, healthRegen: 60, manaRegen: 28, criticalChance: 8, criticalDamage: 90, evasion: 4, trueDamage: 5 } },
  { level: 15, name: "§e§l元婴后期", majorName: "§f§l元婴修士", deathBroadcastRadius: 1000, expRequired: 120000, stats: { maxHealth: 12500, maxMana: 4300, attack: 390, defense: 130, healthRegen: 75, manaRegen: 32, criticalChance: 9, criticalDamage: 95, evasion: 5, trueDamage: 5 } },
  { level: 16, name: "§e§l元婴圆满", majorName: "§f§l元婴修士", deathBroadcastRadius: 1000, expRequired: 160000, stats: { maxHealth: 15000, maxMana: 5000, attack: 460, defense: 155, healthRegen: 90, manaRegen: 38, criticalChance: 10, criticalDamage: 100, evasion: 5, trueDamage: 5 } },
  { level: 17, name: "§5§l化神初期", majorName: "§6§l化神修士", deathBroadcastRadius: 5000, expRequired: 220000, stats: { maxHealth: 20000, maxMana: 7000, attack: 600, defense: 200, healthRegen: 120, manaRegen: 50, criticalChance: 12, criticalDamage: 120, evasion: 6, trueDamage: 10 } },
  { level: 18, name: "§5§l化神中期", majorName: "§6§l化神修士", deathBroadcastRadius: 5000, expRequired: 300000, stats: { maxHealth: 26000, maxMana: 8500, attack: 750, defense: 250, healthRegen: 150, manaRegen: 60, criticalChance: 12, criticalDamage: 130, evasion: 6, trueDamage: 10 } },
  { level: 19, name: "§5§l化神后期", majorName: "§6§l化神修士", deathBroadcastRadius: 5000, expRequired: 400000, stats: { maxHealth: 33000, maxMana: 10000, attack: 920, defense: 310, healthRegen: 180, manaRegen: 72, criticalChance: 14, criticalDamage: 140, evasion: 7, trueDamage: 10 } },
  { level: 20, name: "§5§l化神圆满", majorName: "§6§l化神修士", deathBroadcastRadius: 5000, expRequired: 550000, stats: { maxHealth: 42000, maxMana: 12000, attack: 1100, defense: 380, healthRegen: 220, manaRegen: 85, criticalChance: 15, criticalDamage: 150, evasion: 8, trueDamage: 10 } },
]);

/** @param {number} level */
export function getRealm(level) {
  return REALMS[Math.max(0, Math.min(REALMS.length - 1, level))] ?? REALMS[0];
}
