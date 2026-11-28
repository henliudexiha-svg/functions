import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateHazard, calculateHit } from "../scripts/backend/combat-rules.js";

const attacker = { attack: 100, accuracy: 0, criticalChance: 0, criticalDamage: 50, trueDamage: 7, lifeSteal: 25 };
const defender = { defense: 20, evasion: 0, shield: 10, mitigation: 20 };
const middle = () => 0.5;

test("20% mitigation keeps 80% damage; life steal uses pre-mitigation damage", () => {
  assert.deepEqual(calculateHit(attacker, defender, false, middle), {
    damage: 61, shield: 0, lifeSteal: 19, critical: false,
  });
});

test("true damage bypasses defense and shielding exactly once", () => {
  const target = { ...defender, defense: 120, shield: 100, mitigation: 0 };
  assert.deepEqual(calculateHit(attacker, target, false, middle), {
    damage: 7, shield: 100, lifeSteal: 1, critical: false,
  });
  assert.equal(calculateHit(attacker, { ...target, defense: 0 }, false, middle).shield, 0);
});

test("a miss leaves both shield and life steal untouched", () => {
  assert.equal(calculateHit(attacker, { ...defender, evasion: 50 }, false, middle), undefined);
  assert.ok(calculateHit({ ...attacker, accuracy: 1 }, { ...defender, evasion: 50 }, false, middle));
});

test("jump and critical multipliers apply before defense and shields", () => {
  const source = { ...attacker, criticalChance: 100, trueDamage: 0, lifeSteal: 0 };
  assert.deepEqual(calculateHit(source, defender, true, middle), {
    damage: 156, shield: 0, lifeSteal: 0, critical: true,
  });
});

test("attack variance includes both the 80% and 120% rolls", () => {
  const source = { ...attacker, trueDamage: 0 };
  const target = { ...defender, defense: 0, shield: 0, mitigation: 0 };
  assert.equal(calculateHit(source, target, false, () => 0).damage, 80);
  assert.equal(calculateHit(source, target, false, () => 0.999).damage, 120);
});

test("trial damage is mitigated once and consumes the same shield", () => {
  assert.deepEqual(calculateHazard(100, defender), { damage: 56, shield: 0 });
  assert.deepEqual(calculateHazard(24, defender), { damage: 0, shield: 6 });
});
