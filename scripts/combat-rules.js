function percent(value) {
  return Math.max(0, Math.min(100, value));
}

/**
 * @typedef {{attack: number, accuracy: number, criticalChance: number, criticalDamage: number,
 *   trueDamage: number, lifeSteal: number}} AttackStats
 * @typedef {{defense: number, evasion: number, shield: number, mitigation: number,
 *   criticalResistance?: number, criticalDamageReduction?: number}} DefenseStats
 */

/**
 * @param {number} incoming
 * @param {DefenseStats} target
 * @param {number} [trueDamage]
 */
function applyDefenses(incoming, target, trueDamage = 0) {
  const ordinary = Math.max(0, incoming - target.defense);
  const shield = Math.max(0, target.shield);
  const absorbed = Math.min(ordinary, shield);
  const beforeMitigation = ordinary - absorbed + Math.max(0, trueDamage);
  return {
    damage: Math.floor(beforeMitigation * (100 - percent(target.mitigation)) / 100),
    shield: shield - absorbed,
    beforeMitigation,
  };
}

/**
 * @param {AttackStats} source
 * @param {DefenseStats} target
 * @param {boolean} jumpAttack
 * @param {() => number} random
 */
export function calculateHit(source, target, jumpAttack, random = Math.random) {
  const hitChance = percent(100 - target.evasion + source.accuracy);
  if (random() * 100 >= hitChance) return undefined;

  let attack = Math.floor(source.attack * (80 + Math.floor(random() * 41)) / 100);
  if (jumpAttack) attack = Math.floor(attack * 1.5);
  const critical = random() * 100 < percent(source.criticalChance - (target.criticalResistance ?? 0));
  if (critical) {
    const bonus = source.criticalDamage * (100 - percent(target.criticalDamageReduction ?? 0)) / 100;
    attack = Math.floor(attack * (100 + bonus) / 100);
  }

  const result = applyDefenses(attack, target, source.trueDamage);
  return {
    damage: result.damage,
    shield: result.shield,
    lifeSteal: Math.floor(result.beforeMitigation * Math.max(0, source.lifeSteal) / 100),
    critical,
  };
}

/** @param {number} damage @param {DefenseStats} target */
export function calculateHazard(damage, target) {
  const { damage: finalDamage, shield } = applyDefenses(damage, target);
  return { damage: finalDamage, shield };
}
