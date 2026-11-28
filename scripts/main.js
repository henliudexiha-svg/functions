import { GameMode, system, world } from "@minecraft/server";
import { calculateHazard, calculateHit } from "./combat-rules.js";
import {
  brokenTridentSource, confirmRangedLaunch, DISPLAY_SLOT, equippedWeapon, equipmentKeys, isHoldingDisplay, isRangedDisplay, matchesRangedDisplay,
  migrateRangedSlot, nativeRangedWeapon, refreshDisplay, syncMeleeDisplay, syncRangedDisplayState, wasMeleeDisplayBroken,
} from "./equipment.js";
import { createEquipmentScoreReader, equipmentScore } from "./equipment-stats.js";
import { readScore, score, setScore } from "./scoreboard.js";
import { showPersonalInfo, techniqueLabel, treasureLabel } from "./cultivation-display.js";
import { playWeaponEffects } from "./weapon-effects.js";
import { FISHING_ROD, isWeaponProjectile, TRIDENT } from "./weapons.js";
import "./commands.js";
import "./consumables.js";
import "./equipment-editor.js";
import { showUsfHurt } from "./usf-menu.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Vector3} Vector */
/** @typedef {import("@minecraft/server").ItemStack} Stack */
/** @typedef {import("./combat-rules.js").AttackStats} AttackStats */
/** @typedef {import("./equipment-stats.js").EquipmentScoreReader} EquipmentScoreReader */
/** @typedef {import("./weapons.js").Weapon} Weapon */
/** @typedef {{ player: Player, stats: AttackStats, origin: Vector, direction: Vector,
 *   dimension: import("@minecraft/server").Dimension, distance: number, flintlock: boolean,
 *   weaponName: string }} Shot */
/** @typedef {{ shooter: Player, display?: Stack, stats: AttackStats, weaponName: string }} NativeShot */
/** @typedef {{ shot?: NativeShot, tick: number, type: string, hits: Set<string> }} NativeProjectile */

/** @type {Map<string, number>} */
const attackReady = new Map();
/** @type {Shot[]} */
const shots = [];
/** @type {Map<string, { tick: number, dimension: string, type: string, shot: NativeShot }>} */
const nativeLaunches = new Map();
/** @type {Map<string, { item: Stack, tick: number }>} */
const chargingNativeItems = new Map();
/** @type {Map<string, NativeProjectile>} */
const nativeProjectiles = new Map();
const DIMENSIONS = ["overworld", "nether", "the_end"];
const TRIAL_PEARL = "minecraft:ender_pearl";
const BOW = "minecraft:bow";
const SHORT_BOW_DRAW_TICKS = 3;
const FULL_BOW_DRAW_TICKS = 20;
const TRIDENT_MELEE_COOLDOWN = 6;
/** @type {Set<string>} */
let unownedStoryArrows = new Set();

/** @param {Entity} entity @returns {entity is Player} */
function isPlayer(entity) {
  return entity.typeId === "minecraft:player";
}

/** @param {string} typeId */
function isNativeSpear(typeId) {
  return typeId.startsWith("minecraft:") && typeId.endsWith("_spear");
}

/** @param {Entity} entity @param {readonly string[]} [keys] @param {EquipmentScoreReader} [readEquipment] */
function maxHealth(entity, keys, readEquipment = equipmentScore) {
  if (!isPlayer(entity)) return score(entity, "hp2");
  const base = readScore(entity, "hp2");
  if (base === undefined) return score(entity, "hp2hp2");
  return Math.max(1, Math.min(2147483647, base + score(entity, "hp2a") + readEquipment(keys ?? equipmentKeys(entity), "health")));
}

/** @param {Player} player @param {readonly string[]} [keys] @param {EquipmentScoreReader} [readEquipment] */
function maxMana(player, keys, readEquipment = equipmentScore) {
  const base = readScore(player, "ll2");
  if (base === undefined) return readScore(player, "ll2ll2");
  return Math.max(0, Math.min(2147483647, base + score(player, "ll2a") + readEquipment(keys ?? equipmentKeys(player), "mana")));
}

/** @param {Entity} entity */
function isAlive(entity) {
  return entity.isValid && score(entity, "hp") > 0
    && (entity.getComponent("minecraft:health")?.currentValue ?? 0) > 0;
}

/** @param {Entity} attacker @param {Entity} target */
function canHit(attacker, target) {
  if (attacker.id === target.id || !isAlive(target) || target.hasTag("wy")) return false;
  if (!isPlayer(target)) return true;
  const mode = target.getGameMode();
  return mode !== GameMode.Creative && mode !== GameMode.Spectator
    && (!isPlayer(attacker) || world.gameRules.pvp);
}

/** @param {Entity} attacker @param {Weapon} [weapon] @param {readonly string[]} [keys]
 * @param {EquipmentScoreReader} [readEquipment] @returns {AttackStats} */
function attackStats(attacker, weapon, keys, readEquipment = equipmentScore) {
  const player = isPlayer(attacker);
  const equipped = keys ?? (player ? equipmentKeys(attacker, weapon) : []);
  const bonus = readEquipment(equipped, "attack");
  const buff = player && score(attacker, "ksatkt") > 0 ? score(attacker, "ksatk") : 0;
  return {
    attack: weapon?.skill === "flintlock" ? bonus : score(attacker, "atk") + bonus + buff,
    accuracy: score(attacker, "mz") + (player ? score(attacker, "mza") + readEquipment(equipped, "accuracy") : 0),
    criticalChance: score(attacker, "bj") + (player ? score(attacker, "bja") + readEquipment(equipped, "criticalChance") : 0),
    criticalDamage: score(attacker, "bs") + (player ? score(attacker, "bsa") + readEquipment(equipped, "criticalDamage") : 0),
    trueDamage: score(attacker, "zs") + (player ? score(attacker, "zsa") : 0),
    lifeSteal: player ? score(attacker, "xx") + readEquipment(equipped, "lifeSteal") : 0,
  };
}

/** @param {Entity} target @param {readonly string[]} [keys] @param {EquipmentScoreReader} [readEquipment]
 * @returns {import("./combat-rules.js").DefenseStats} */
function defenseStats(target, keys, readEquipment = equipmentScore) {
  const player = isPlayer(target);
  const equipped = keys ?? (player ? equipmentKeys(target) : []);
  const buff = player && score(target, "ksfyt") > 0 ? score(target, "ksfy") : 0;
  return {
    defense: player ? score(target, "fy") + readEquipment(equipped, "defense") + buff
      : readScore(target, "fy") ?? score(target, "fyfy"),
    evasion: score(target, "sb") + (player ? score(target, "sba") + readEquipment(equipped, "evasion") : 0),
    shield: score(target, "shxs"),
    mitigation: score(target, "atkjm"),
    criticalResistance: score(target, "mb") + readEquipment(equipped, "criticalResistance"),
    criticalDamageReduction: score(target, "bsjm") + readEquipment(equipped, "criticalDamageReduction"),
  };
}

/** @param {Player} player @param {string} cause */
function defeatPlayer(player, cause) {
  let hp = score(player, "hp");
  if (hp > 0) return;
  const dimension = player.dimension;
  const location = player.location;
  if (dimension.getEntities({ location, maxDistance: 10, name: "村长的弟弟", closest: 1 }).length) {
    hp += 100;
    setScore(player, "hp", hp);
    player.sendMessage("你使用了珍藏已久的宝药 §4♥§f +100");
    if (hp > 0) return;
  }

  const level = score(player, "dj");
  const realm = Math.max(0, Math.min(7, Math.ceil(level / 4)));
  const names = ["凡人", "§a§l练气修士", "§7§l筑基修士", "§g§l金丹修士", "§f§l元婴修士", "§6§l化神修士", "§4§l合道修士", "§4§l长生天尊"];
  const radii = [0, 100, 300, 500, 1000, 5000, Infinity, Infinity];
  const day = score(player, "day");
  if (realm > 0) {
    const radius = radii[realm];
    const audience = Number.isFinite(radius) ? dimension.getPlayers({ location, maxDistance: radius }) : dimension.getPlayers();
    const treasure = level >= 5 ? treasureLabel(score(player, "tdqw")) : "";
    const technique = level >= 9 ? techniqueLabel(score(player, "tdqw1")) || techniqueLabel(score(player, "gf")) : "";
    const achievements = `${treasure ? `，以奇物 ${treasure} 成就道基` : ""}${technique ? `，以 ${technique} 成就金丹` : ""}`;
    const message = `${names[realm]} §r§f${player.name}，凡修道 ${day} 载${achievements}，${cause}，如今身死道消，还道于天！`;
    for (const viewer of audience) viewer.sendMessage(message);
    setScore(player, "day", 0);
  }
  if (player.hasTag("tpsj")) player.sendMessage("§4突破失败，请下次做好准备再来");
  for (const tag of ["tp", "tpsj", "tpsja", "gold:trial_pressed"]) player.removeTag(tag);
  for (const objective of ["xqcd", "tpzt", "tpsh", "sskx"]) setScore(player, objective, 0);
  const vip = player.hasTag("vip");
  const health = maxHealth(player) || 200;
  setScore(player, "hp", vip ? health : Math.max(1, Math.floor(health / 2)));
  setScore(player, "ll", vip ? (maxMana(player) ?? 0) : 0);
  attackReady.delete(player.id);
  nativeLaunches.delete(player.id);
  chargingNativeItems.delete(player.id);
  player.kill();
}

/** @param {Entity} target @param {{damage: number, shield: number}} hit @param {string} cause */
function applyDamage(target, hit, cause) {
  const hp = score(target, "hp");
  setScore(target, "shxs", hit.shield);
  setScore(target, "hp", hp - hit.damage);
  if (isPlayer(target) && hp <= hit.damage) defeatPlayer(target, cause);
  // 非玩家保留 hp <= 0，gw 先生成原有结构掉落，再移除实体。
}

/** @param {Entity} attacker @param {Entity[]} targets @param {AttackStats} stats
 * @param {boolean} jump @param {string} weaponName */
function attackTargets(attacker, targets, stats, jump, weaponName) {
  let damage = 0;
  let lifeSteal = 0;
  let critical = false;
  let hits = 0;
  let targetHP = 0;
  let targetMax = 0;
  const name = isPlayer(attacker) ? attacker.name : (attacker.nameTag || attacker.typeId);
  const cause = weaponName ? `被 ${name} 使用 ${weaponName}§r 击杀` : `不慎被 ${name} 所杀`;
  for (const target of targets) {
    if (!canHit(attacker, target)) continue;
    const hit = calculateHit(stats, defenseStats(target), jump);
    if (!hit) continue;
    damage += hit.damage;
    lifeSteal += hit.lifeSteal;
    critical ||= hit.critical;
    hits++;
    targetMax = maxHealth(target);
    targetHP = Math.max(0, score(target, "hp") - hit.damage);
    applyDamage(target, hit, cause);
  }

  if (!isPlayer(attacker) || !isAlive(attacker) || targets.length === 0) return;
  if (lifeSteal > 0) {
    const hp = score(attacker, "hp");
    lifeSteal = Math.min(lifeSteal, Math.max(0, (maxHealth(attacker) || hp) - hp));
    setScore(attacker, "hp", hp + lifeSteal);
  }
  setScore(attacker, "sjshxs", damage);
  setScore(attacker, "xxxs", lifeSteal);
  setScore(attacker, "ticka", 20);

  const damageColor = critical ? "§4" : jump ? "§6" : "§f";
  const damageWeight = critical && jump ? "§l" : "";
  const title = hits > 0 ? `              ${damageColor}${damageWeight}${damage}` : "Miss";
  let subtitle = " ";
  if (hits === 1) subtitle = `            ＨＰ:${targetHP}${targetMax > 0 ? `/${targetMax}` : ""}`;
  if (hits > 1) subtitle = `            命中 ${hits} 个目标`;
  attacker.onScreenDisplay.setTitle(title, {
    subtitle,
    fadeInDuration: 0,
    stayDuration: 12,
    fadeOutDuration: 6,
  });
  if (hits === 1) showUsfHurt(attacker, targetHP, targetMax);
}

/** @param {Player} player */
function canAttack(player) {
  return isAlive(player) && player.getGameMode() !== GameMode.Spectator
    && !player.hasTag("tpsj") && score(player, "wqjx") <= 0
    && (attackReady.get(player.id) ?? 0) <= system.currentTick;
}

/** @param {Player} player @param {string} display */
function canUse(player, display) {
  return canAttack(player) && isHoldingDisplay(player, display);
}

/** @param {Player} shooter @param {Weapon} weapon @param {Stack} item
 * @param {number} [drawTicks] @returns {NativeShot} */
function nativeShot(shooter, weapon, item, drawTicks = 0) {
  const stats = attackStats(shooter, weapon);
  if (weapon.item === BOW) {
    const ticks = Math.min(FULL_BOW_DRAW_TICKS, Math.max(SHORT_BOW_DRAW_TICKS, drawTicks));
    const charge = (ticks - SHORT_BOW_DRAW_TICKS) / (FULL_BOW_DRAW_TICKS - SHORT_BOW_DRAW_TICKS);
    stats.attack *= 0.1 + 0.9 * charge;
  }
  return { shooter, stats, weaponName: item.nameTag?.split("\n")[0] || weapon.name };
}

/** @param {Player} player @param {Stack} item @param {number} [drawTicks] */
function rememberNativeLaunch(player, item, drawTicks) {
  const weapon = nativeRangedWeapon(item.typeId);
  if (!weapon?.projectile || player.selectedSlotIndex !== DISPLAY_SLOT || !canAttack(player)) return;
  nativeLaunches.set(player.id, {
    tick: system.currentTick, dimension: player.dimension.id, type: weapon.projectile,
    shot: { ...nativeShot(player, weapon, item, drawTicks), display: item },
  });
}

/** @param {Entity} projectile */
function projectileOwner(projectile) {
  return projectile.isValid ? projectile.getComponent("minecraft:projectile")?.owner : undefined;
}

function clearStoryArrows() {
  const arrows = world.getDimension("overworld").getEntities({
    type: "minecraft:arrow",
    location: { x: 142, y: 58, z: 119 },
    maxDistance: 100,
    excludeTags: ["a"],
  });
  const pending = new Set();
  for (const arrow of arrows) {
    if (!arrow.isValid || nativeProjectiles.has(arrow.id)) continue;
    const owner = projectileOwner(arrow);
    if (owner && isPlayer(owner)) continue;
    // 新箭的发射者可能尚未关联，等下一次清理再判断。
    if (!owner && !unownedStoryArrows.has(arrow.id)) {
      pending.add(arrow.id);
    } else {
      arrow.kill();
    }
  }
  unownedStoryArrows = pending;
}

/** @param {Player} shooter @param {string} projectileType @param {number} spawnTick */
function recentNativeLaunch(shooter, projectileType, spawnTick) {
  const launch = nativeLaunches.get(shooter.id);
  if (launch && shooter.isValid && launch.type === projectileType && launch.dimension === shooter.dimension.id
      && Math.abs(launch.tick - spawnTick) <= 1) return launch.shot;
  return undefined;
}

/** @param {Entity} entity */
function registerNativeProjectile(entity) {
  const type = entity.typeId;
  if (!isWeaponProjectile(type)) return;
  const owner = projectileOwner(entity);
  /** @type {NativeProjectile} */
  const projectile = { tick: system.currentTick, type, hits: new Set() };
  /** @type {NativeShot | undefined} */
  let bowShotAtSpawn;
  if (owner) {
    if (!isPlayer(owner)) return;
    projectile.shot = recentNativeLaunch(owner, type, projectile.tick);
    if (!projectile.shot && owner.selectedSlotIndex === DISPLAY_SLOT && canAttack(owner)) {
      const { inventory, item, weapon } = equippedWeapon(owner);
      const charging = chargingNativeItems.get(owner.id);
      // 投掷后热栏可能已空，核对开始使用时的展示品与原件。
      const used = charging && matchesRangedDisplay(charging.item, item) ? charging : undefined;
      const held = inventory?.getItem(DISPLAY_SLOT) ?? used?.item;
      if (held && weapon.projectile === type && matchesRangedDisplay(held, item)) {
        if (weapon.item === BOW) {
          const drawTicks = used ? projectile.tick - used.tick : 0;
          bowShotAtSpawn = { ...nativeShot(owner, weapon, held, drawTicks), display: used?.item };
        } else {
          projectile.shot = { ...nativeShot(owner, weapon, held), display: used?.item };
        }
      }
    }
  }

  nativeProjectiles.set(entity.id, projectile);
  if (projectile.shot) {
    if (projectile.shot.display) confirmRangedLaunch(projectile.shot.shooter, projectile.shot.display, projectile.tick);
    return;
  }
  // 箭可能先于松手事件出现，优先取松手记录，保留出生时数据作为备用。
  system.run(() => {
    if (projectile.shot) return;
    const shooter = owner ?? projectileOwner(entity);
    if (shooter && isPlayer(shooter)) projectile.shot = recentNativeLaunch(shooter, type, projectile.tick) ?? bowShotAtSpawn;
    if (projectile.shot?.display) confirmRangedLaunch(projectile.shot.shooter, projectile.shot.display, projectile.tick);
    if (!projectile.shot) nativeProjectiles.delete(entity.id);
  });
}

/** @param {NativeProjectile} projectile @param {Entity | undefined} source @param {Entity} target @param {string} dimension */
function hitNativeProjectile(projectile, source, target, dimension) {
  if (!projectile.shot && source && isPlayer(source)) {
    projectile.shot = recentNativeLaunch(source, projectile.type, projectile.tick);
    if (projectile.shot?.display) confirmRangedLaunch(source, projectile.shot.display, projectile.tick);
  }
  if (!projectile.shot) return false;
  const { shooter, stats, weaponName } = projectile.shot;
  if ((!source || source.id === shooter.id) && isAlive(shooter) && shooter.dimension.id === dimension
      && canHit(shooter, target) && !projectile.hits.has(target.id)) {
    projectile.hits.add(target.id);
    attackTargets(shooter, [target], stats, false, weaponName);
  }
  return true;
}

/** @param {Vector} origin @param {Vector} direction @param {number} distance */
function along(origin, direction, distance) {
  return { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance, z: origin.z + direction.z * distance };
}

/** @param {Player} player */
function sabreTargets(player) {
  const dimension = player.dimension;
  const origin = player.getHeadLocation();
  const facing = player.getViewDirection();
  const targets = dimension.getEntities({ location: player.location, maxDistance: 5 });
  return targets.filter((target) => {
    if (!canHit(player, target)) return false;
    const head = target.getHeadLocation();
    const dx = head.x - origin.x;
    const dy = head.y - origin.y;
    const dz = head.z - origin.z;
    const distance = Math.hypot(dx, dy, dz);
    if (distance < 0.01 || (dx * facing.x + dy * facing.y + dz * facing.z) / distance < Math.SQRT1_2) return false;
    return !dimension.getBlockFromRay(origin, { x: dx / distance, y: dy / distance, z: dz / distance }, { maxDistance: distance });
  });
}

/** @param {Player} player */
function fireWeapon(player) {
  if (!canUse(player, FISHING_ROD)) return;
  const { item, weapon } = equippedWeapon(player);
  if (!weapon.skill) return;
  const cost = weapon.skill === "spirit" ? 7 : weapon.skill === "sabre" ? 10 : 0;
  const mana = score(player, "ll");
  if (mana < cost) {
    player.onScreenDisplay.setActionBar("§7灵力不足");
    return;
  }
  if (weapon.skill === "flintlock") {
    try {
      if (!player.runCommand("clear @s minecraft:iron_nugget 10 1").successCount) return;
    } catch {
      player.onScreenDisplay.setActionBar("§7弹药不足");
      return;
    }
  }
  attackReady.set(player.id, system.currentTick + weapon.cooldown);
  if (cost > 0) setScore(player, "ll", mana - cost);
  const stats = attackStats(player, weapon);
  const weaponName = item?.nameTag?.split("\n")[0] || weapon.name;
  const origin = player.getHeadLocation();
  const direction = player.getViewDirection();
  const dimension = player.dimension;
  if (weapon.skill === "sabre") {
    attackTargets(player, sabreTargets(player), stats, false, weaponName);
  } else {
    shots.push({ player, stats, origin, direction, dimension, distance: 0, flintlock: weapon.skill === "flintlock", weaponName });
  }
  playWeaponEffects(player, weapon.skill, direction);
}

function moveShots() {
  const step = 0.8;
  for (let index = shots.length - 1; index >= 0; index--) {
    const shot = shots[index];
    const { player, stats, origin, direction, dimension, flintlock, weaponName } = shot;
    if (!isAlive(player) || player.dimension.id !== dimension.id) {
      shots.splice(index, 1);
      continue;
    }
    const position = along(origin, direction, shot.distance);
    const nextPosition = along(origin, direction, shot.distance + step);
    if (!dimension.isChunkLoaded(position) || !dimension.isChunkLoaded(nextPosition)) {
      shots.splice(index, 1);
      continue;
    }
    // 射线每刻扫过完整的一段；原生射线会在固体方块处停止。
    const hits = dimension.getEntitiesFromRay(position, direction, { maxDistance: step })
      .filter(({ entity }) => canHit(player, entity))
      .sort((a, b) => a.distance - b.distance);
    const wall = dimension.getBlockFromRay(position, direction, { maxDistance: step });
    shot.distance += step;
    if (hits.length || wall || shot.distance >= 20) {
      shots.splice(index, 1);
      if (hits.length) attackTargets(player, [hits[0].entity], stats, false, weaponName);
    } else {
      dimension.spawnParticle(flintlock ? "minecraft:basic_crit_particle" : "minecraft:endrod", nextPosition);
    }
  }
}

/** @param {Entity} entity */
function protectNativeHealth(entity) {
  const effect = entity.getEffect("minecraft:resistance");
  if (!effect || effect.amplifier < 4 || (effect.duration >= 0 && effect.duration < 30)) {
    entity.addEffect("minecraft:resistance", 60, { amplifier: 5, showParticles: false });
  }
  const fire = entity.getEffect("minecraft:fire_resistance");
  if (!fire || (fire.duration >= 0 && fire.duration < 30)) {
    entity.addEffect("minecraft:fire_resistance", 60, { showParticles: false });
  }
}

/** @param {Player} player @param {EquipmentScoreReader} [readEquipment] */
function syncPlayer(player, readEquipment = createEquipmentScoreReader()) {
  if (!isAlive(player)) return;
  protectNativeHealth(player);
  const weakness = player.getEffect("minecraft:weakness");
  if (weakness?.amplifier === 1 && weakness.duration < 0) player.removeEffect("minecraft:weakness");
  migrateRangedSlot(player);
  syncMeleeDisplay(player);
  const gear = equippedWeapon(player);
  const trial = player.hasTag("tpsj");
  const disarmed = score(player, "wqjx") > 0;
  refreshDisplay(player, gear, trial, disarmed);
  const keys = equipmentKeys(player, gear.weapon);
  const attack = attackStats(player, gear.weapon, keys, readEquipment);
  const defense = defenseStats(player, keys, readEquipment);
  const health = maxHealth(player, keys, readEquipment);
  const mana = maxMana(player, keys, readEquipment);
  if (health > 0) {
    setScore(player, "hp2hp2", health);
    if (score(player, "hp") > health) setScore(player, "hp", health);
  }
  if (mana !== undefined) {
    setScore(player, "ll2ll2", mana);
    if (score(player, "ll") > mana) setScore(player, "ll", mana);
  }
  setScore(player, "wqlx", disarmed && !trial ? 99 : gear.weapon.type);
  setScore(player, "atka", readEquipment(keys, "attack"));
  setScore(player, "fya", readEquipment(keys, "defense"));
  setScore(player, "atkatk", attack.attack);
  setScore(player, "fyfy", defense.defense);
  setScore(player, "xxxx", attack.lifeSteal);
  setScore(player, "bjbj", attack.criticalChance);
  setScore(player, "bsbs", attack.criticalDamage);
  setScore(player, "mzmz", attack.accuracy);
  setScore(player, "sbsb", defense.evasion);
  setScore(player, "mbmb", defense.criticalResistance ?? 0);
  setScore(player, "bsjmbsjm", defense.criticalDamageReduction ?? 0);
  if (!trial && score(player, "xqcd") === 1 && score(player, "cd") <= 0) {
    showPersonalInfo(player, keys, readEquipment);
  }
}

world.afterEvents.entityHitEntity.subscribe(({ damagingEntity: attacker, hitEntity: target }) => {
  if (!isAlive(attacker) || !canHit(attacker, target)) return;
  if (!isPlayer(attacker)) {
    attackTargets(attacker, [target], attackStats(attacker), false, "");
    return;
  }
  const { inventory, item, weapon } = equippedWeapon(attacker);
  const trident = weapon.item === TRIDENT;
  const charging = chargingNativeItems.get(attacker.id);
  // 举矛产生的原版命中应跳过普通刺击结算。
  if (weapon.skill || (weapon.projectile && !trident) || !canAttack(attacker)
      || (charging?.item.typeId === weapon.item && isNativeSpear(weapon.item))) return;
  const jump = attacker.hasTag("critical_hit") || attacker.isFalling;
  const held = inventory?.getItem(DISPLAY_SLOT);
  const holding = trident
    ? attacker.selectedSlotIndex === DISPLAY_SLOT && matchesRangedDisplay(held, item)
    : isHoldingDisplay(attacker, weapon.display, item);
  if (holding) {
    attackWithMeleeWeapon(attacker, target, weapon, item, jump);
    if (trident && held) system.run(() => syncRangedDisplayState(attacker, held));
  } else if (attacker.selectedSlotIndex === DISPLAY_SLOT && !held
      && ((weapon.type !== 0 && item) || brokenTridentSource(attacker))) {
    // 原版可能先碎掉展示品，等同一击的背包事件确认后再结算。
    const hitTick = system.currentTick;
    system.run(() => {
      if (!canAttack(attacker) || !canHit(attacker, target)) return;
      const brokenTrident = brokenTridentSource(attacker);
      const tridentWeapon = brokenTrident && nativeRangedWeapon(TRIDENT);
      if (tridentWeapon?.projectile && !recentNativeLaunch(attacker, tridentWeapon.projectile, hitTick)) {
        attackWithMeleeWeapon(attacker, target, tridentWeapon, brokenTrident, jump);
      } else if (wasMeleeDisplayBroken(attacker, weapon.display, item)) {
        attackWithMeleeWeapon(attacker, target, weapon, item, jump);
      }
    });
  }
});

/** @param {Player} attacker @param {Entity} target @param {Weapon} weapon
 * @param {import("@minecraft/server").ItemStack | undefined} item @param {boolean} jump */
function attackWithMeleeWeapon(attacker, target, weapon, item, jump) {
  const cooldown = weapon.item === TRIDENT ? TRIDENT_MELEE_COOLDOWN : weapon.cooldown;
  attackReady.set(attacker.id, system.currentTick + cooldown);
  const weaponName = weapon.type === 0 ? weapon.name : item?.nameTag?.split("\n")[0] || weapon.name;
  attackTargets(attacker, [target], attackStats(attacker, weapon), jump, weaponName);
}

world.afterEvents.entitySpawn.subscribe(({ entity }) => registerNativeProjectile(entity));
world.afterEvents.itemStartUse.subscribe(({ source, itemStack }) => {
  chargingNativeItems.delete(source.id);
  const spear = isNativeSpear(itemStack.typeId);
  if (source.selectedSlotIndex !== DISPLAY_SLOT || (!spear && !isRangedDisplay(itemStack))) return;
  const { item, weapon } = equippedWeapon(source);
  const matches = spear
    ? weapon.item === itemStack.typeId && isHoldingDisplay(source, weapon.display, item)
    : matchesRangedDisplay(itemStack, item);
  if (matches) chargingNativeItems.set(source.id, { item: itemStack, tick: system.currentTick });
});
world.afterEvents.itemReleaseUse.subscribe(({ source, itemStack }) => {
  const charging = chargingNativeItems.get(source.id);
  if (charging && isNativeSpear(charging.item.typeId)) {
    clearStoppedUse(source.id);
    return;
  }
  // 生存模式抛出三叉戟后，松手事件可能已拿不到原来的物品。
  const fired = itemStack ?? charging?.item;
  chargingNativeItems.delete(source.id);
  if (!fired || !isRangedDisplay(fired)) return;
  const drawTicks = charging?.item.typeId === fired.typeId ? system.currentTick - charging.tick : 0;
  rememberNativeLaunch(source, fired, drawTicks);
  system.run(() => syncRangedDisplayState(source, fired));
});
world.afterEvents.itemStopUse.subscribe(({ source }) => {
  clearStoppedUse(source.id);
});

/** @param {string} playerId */
function clearStoppedUse(playerId) {
  const charging = chargingNativeItems.get(playerId);
  if (!charging) return;
  // 同一轮的松手、停止和命中事件可能先后到达。
  system.run(() => {
    if (chargingNativeItems.get(playerId) === charging) chargingNativeItems.delete(playerId);
  });
}

world.afterEvents.projectileHitEntity.subscribe((event) => {
  const projectile = event.projectile;
  const source = event.source ?? projectileOwner(projectile);
  const target = event.getEntityHit().entity;
  if (!target) return;

  const native = nativeProjectiles.get(projectile.id);
  if (native && (native.shot || !source || isPlayer(source))) {
    const dimension = event.dimension.id;
    if (!hitNativeProjectile(native, source, target, dimension)) {
      system.run(() => hitNativeProjectile(native, source, target, dimension));
    }
    return;
  }
  if (source && !isPlayer(source) && isAlive(source) && canHit(source, target)) {
    attackTargets(source, [target], attackStats(source), false, "");
  }
});

world.afterEvents.entityRemove.subscribe(({ removedEntityId }) => {
  if (nativeProjectiles.has(removedEntityId)) system.run(() => nativeProjectiles.delete(removedEntityId));
});

world.beforeEvents.itemUse.subscribe((event) => {
  const player = event.source;
  const type = event.itemStack.typeId;
  if (isRangedDisplay(event.itemStack)) {
    const { item } = equippedWeapon(player);
    if (player.selectedSlotIndex !== DISPLAY_SLOT || !matchesRangedDisplay(event.itemStack, item) || !canAttack(player)) {
      event.cancel = true;
      return;
    }
    if (type !== BOW) rememberNativeLaunch(player, event.itemStack);
  }
  if (type === TRIAL_PEARL && player.hasTag("tpsj") && isHoldingDisplay(player, type)) {
    event.cancel = true;
    system.run(() => {
      if (isAlive(player) && player.hasTag("tpsj")) player.addTag("gold:trial_pressed");
    });
  } else if (type === FISHING_ROD && isHoldingDisplay(player, type) && isAlive(player)) {
    event.cancel = true;
    system.run(() => fireWeapon(player));
  }
});

system.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity: player }) => {
  if (id === "gold:clear_story_arrows") {
    clearStoryArrows();
    return;
  }
  if (!player?.isValid || !isPlayer(player)) return;
  if (id === "gold:death") {
    if (readScore(player, "hp") !== undefined) defeatPlayer(player, "遭受致命伤害");
  } else if (id === "gold:trial_damage" && player.hasTag("tpsj") && isAlive(player)) {
    const damage = Math.max(0, score(player, "sskx"));
    setScore(player, "sskx", 0);
    applyDamage(player, calculateHazard(damage, defenseStats(player)), "渡天劫失败");
    if (player.hasTag("tpsj") && score(player, "tp") <= 0) {
      player.removeTag("tpsj");
      player.addTag("tp");
      setScore(player, "xqcd", 1);
    }
  } else if (id === "gold:storm_strike" && isAlive(player)) {
    const hp = maxHealth(player);
    const tier = hp >= 10000 ? 100 : hp >= 1000 ? 10 : 1;
    const damage = tier * (50 + Math.floor(Math.random() * 951));
    player.dimension.spawnEntity("minecraft:lightning_bolt", player.location);
    applyDamage(player, calculateHazard(damage, defenseStats(player)), "被天雷击中");
  }
}, { namespaces: ["gold"] });

world.afterEvents.playerLeave.subscribe(({ playerId }) => {
  attackReady.delete(playerId);
  nativeLaunches.delete(playerId);
  chargingNativeItems.delete(playerId);
});
world.afterEvents.playerSpawn.subscribe(({ player }) => {
  attackReady.delete(player.id);
  nativeLaunches.delete(player.id);
  chargingNativeItems.delete(player.id);
  syncPlayer(player);
});
world.afterEvents.playerHotbarSelectedSlotChange.subscribe(({ player, newSlotSelected }) => {
  const charging = chargingNativeItems.get(player.id);
  if (newSlotSelected !== DISPLAY_SLOT && charging && isNativeSpear(charging.item.typeId)) {
    chargingNativeItems.delete(player.id);
  }
});
system.runInterval(moveShots, 1);
system.runInterval(() => {
  const readEquipment = createEquipmentScoreReader();
  for (const player of world.getPlayers()) syncPlayer(player, readEquipment);
}, 5);
system.runInterval(() => {
  if (!world.scoreboard.getObjective("hp")) return;
  for (const id of DIMENSIONS) {
    const dimension = world.getDimension(id);
    const mobs = dimension.getEntities({
      families: ["mob"], excludeTypes: ["minecraft:player"], scoreOptions: [{ objective: "hp", minScore: 1 }],
    });
    for (const mob of mobs) protectNativeHealth(mob);
  }
}, 20);
