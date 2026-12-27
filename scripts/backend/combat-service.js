import { GameMode, system, world } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { MOB_COMBAT_PROPERTIES } from "../data/attributes.js";
import { BOW, FISHING_ROD, SKILL_TEMPLATES, TRIDENT } from "../data/equipment.js";
import { getRealm } from "../data/realms.js";
import { formatTreasureLabel } from "../data/treasures.js";
import { calculateHazard, calculateHit } from "./combat-rules.js";
import { cancelTrial, handleTrialInput, isInTrial } from "./cultivation-service.js";
import {
  aggregateEquipmentStats, brokenTridentSource, confirmRangedLaunch, DISPLAY_SLOT,
  equippedWeapon, isHoldingDisplay, isRangedDisplay, matchesRangedDisplay,
  nativeRangedWeapon, syncRangedDisplayState, TRIAL_ITEM, wasMeleeDisplayBroken,
} from "./equipment-service.js";
import { readMobCombatStat, readMobStat } from "./mob-service.js";
import { getComputedStats, getProfile, saveProfile } from "./player-state.js";
import { formatTechniqueLabel } from "./technique-service.js";

/** @typedef {import("@minecraft/server").Entity} Entity */
/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Vector3} Vector */
/** @typedef {import("@minecraft/server").ItemStack} Stack */
/** @typedef {import("./combat-rules.js").AttackStats} AttackStats */
/** @typedef {import("./combat-rules.js").DefenseStats} DefenseStats */
/** @typedef {import("../data/equipment.js").WeaponSpec} WeaponSpec */

/** @typedef {{
 *   player: Player, stats: AttackStats, origin: Vector, direction: Vector,
 *   dimension: import("@minecraft/server").Dimension, distance: number,
 *   maxRange: number, step: number, particle: string, weaponName: string,
 * }} RayShot */
/** @typedef {{ shooter: Player, display?: Stack, stats: AttackStats, weaponName: string }} NativeShot */
/** @typedef {{ shot?: NativeShot, tick: number, type: string, hits: Set<string> }} NativeProjectile */

const SHORT_BOW_DRAW_TICKS = 3;
const FULL_BOW_DRAW_TICKS = 20;
const TRIDENT_MELEE_COOLDOWN = 6;
const MOB_HP_KEY = "gold:mob_hp";
const MOB_MAX_HP_KEY = "gold:mob_max_hp";
const MOB_ATK_KEY = "gold:mob_atk";
const MOB_DEF_KEY = "gold:mob_def";

/** @type {Map<string, number>} */
const attackReady = new Map();
/** @type {RayShot[]} */
const rayShots = [];
/** @type {Map<string, { tick: number, dimension: string, type: string, shot: NativeShot }>} */
const nativeLaunches = new Map();
/** @type {Map<string, { item: Stack, tick: number }>} */
const chargingNativeItems = new Map();
/** @type {Map<string, NativeProjectile>} */
const nativeProjectiles = new Map();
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

/** 读取实体当前自定义血量（玩家读档案，已登记怪物读实时动态属性）。 */
/** @param {Entity} entity */
export function getEntityHp(entity) {
  if (isPlayer(entity)) return getProfile(entity).hp;
  return readMobStat(entity, MOB_HP_KEY) ?? 0;
}

/** @param {Entity} entity */
export function getEntityMaxHp(entity) {
  if (isPlayer(entity)) return getComputedStats(entity)?.final.maxHealth ?? getRealm(getProfile(entity).realm).stats.maxHealth ?? 200;
  return readMobStat(entity, MOB_MAX_HP_KEY) ?? getEntityHp(entity);
}

/** @param {Entity} entity @param {number} value */
export function setEntityHp(entity, value) {
  if (isPlayer(entity)) {
    const profile = getProfile(entity);
    profile.hp = value;
    saveProfile(entity, profile);
  } else {
    entity.setDynamicProperty(MOB_HP_KEY, value);
  }
}

/** @param {Entity} entity */
export function isEntityAlive(entity) {
  return entity.isValid && getEntityHp(entity) > 0
    && (entity.getComponent("minecraft:health")?.currentValue ?? 0) > 0;
}

/** @param {Entity} entity */
export function protectNativeHealth(entity) {
  const res = entity.getEffect("minecraft:resistance");
  if (!res || res.amplifier < 4 || (res.duration >= 0 && res.duration < 30)) {
    entity.addEffect("minecraft:resistance", 60, { amplifier: 5, showParticles: false });
  }
  const fire = entity.getEffect("minecraft:fire_resistance");
  if (!fire || (fire.duration >= 0 && fire.duration < 30)) {
    entity.addEffect("minecraft:fire_resistance", 60, { showParticles: false });
  }
}

/** @param {Entity} attacker @param {Entity} target */
function canHit(attacker, target) {
  if (attacker.id === target.id || !isEntityAlive(target) || target.hasTag("wy")) return false;
  if (!isPlayer(target)) return true;
  const mode = target.getGameMode();
  return mode !== GameMode.Creative && mode !== GameMode.Spectator
    && (!isPlayer(attacker) || world.gameRules.pvp);
}

/** @param {Entity} attacker @param {WeaponSpec} [weapon] @returns {AttackStats} */
function readAttackStats(attacker, weapon) {
  if (!isPlayer(attacker)) {
    return {
      attack: readMobStat(attacker, MOB_ATK_KEY) ?? 0,
      accuracy: readMobCombatStat(attacker, "accuracy"),
      criticalChance: readMobCombatStat(attacker, "criticalChance"),
      criticalDamage: readMobCombatStat(attacker, "criticalDamage"),
      trueDamage: readMobCombatStat(attacker, "trueDamage"),
      lifeSteal: readMobCombatStat(attacker, "lifeSteal"),
    };
  }
  const computed = getComputedStats(attacker);
  const skill = weapon?.skill ? SKILL_TEMPLATES[weapon.skill] : undefined;
  const eqStats = weapon ? aggregateEquipmentStats(attacker, weapon) : computed?.equipment ?? {};
  const final = computed?.final;
  return {
    attack: skill?.ignorePlayerBaseAttack ? (eqStats.attack ?? 0) : (final?.attack ?? 1),
    accuracy: final?.accuracy ?? 0,
    criticalChance: final?.criticalChance ?? 0,
    criticalDamage: final?.criticalDamage ?? 0,
    trueDamage: final?.trueDamage ?? 0,
    lifeSteal: final?.lifeSteal ?? 0,
  };
}

/** @param {Entity} target @returns {DefenseStats} */
function readDefenseStats(target) {
  if (!isPlayer(target)) {
    return {
      defense: readMobStat(target, MOB_DEF_KEY) ?? 0,
      evasion: readMobCombatStat(target, "evasion"),
      shield: readMobCombatStat(target, "shield"),
      mitigation: readMobCombatStat(target, "mitigation"),
      criticalResistance: readMobCombatStat(target, "criticalResistance"),
      criticalDamageReduction: readMobCombatStat(target, "criticalDamageReduction"),
    };
  }
  const profile = getProfile(target);
  const final = getComputedStats(target)?.final;
  return {
    defense: final?.defense ?? 0,
    evasion: final?.evasion ?? 0,
    shield: profile.shield,
    mitigation: final?.mitigation ?? 0,
    criticalResistance: final?.criticalResistance ?? 0,
    criticalDamageReduction: final?.criticalDamageReduction ?? 0,
  };
}

/**
 * 玩家死亡结算：保命药判定 → 境界播报事件 → 清理试炼与战斗会话 → 复活恢复 → player.kill()。
 * @param {Player} player
 * @param {string} cause
 */
export function defeatPlayer(player, cause) {
  const profile = getProfile(player);
  if (profile.hp > 0) return;

  // 剧情保命：村长的弟弟在附近 10 格内触发宝药
  if (player.dimension.getEntities({ location: player.location, maxDistance: 10, name: "村长的弟弟", closest: 1 }).length) {
    profile.hp += 100;
    saveProfile(player, profile);
    eventBus.emit("ui:notice", { player, text: "你使用了珍藏已久的宝药 §4♥§f +100" });
    if (profile.hp > 0) return;
  }

  const realm = getRealm(profile.realm);
  const wasInTrial = isInTrial(player.id);
  if (profile.realm > 0) {
    const radius = realm.deathBroadcastRadius;
    const audience = Number.isFinite(radius) && radius > 0
      ? player.dimension.getPlayers({ location: player.location, maxDistance: radius })
      : player.dimension.getPlayers();
    eventBus.emit("player:defeated", {
      player,
      realm,
      days: profile.days,
      treasureLabel: profile.realm >= 5 ? formatTreasureLabel(profile.treasure) : "",
      techniqueLabel: profile.realm >= 9 ? formatTechniqueLabel(profile.technique) : "",
      cause,
      wasInTrial,
      audience,
    });
    profile.days = 0;
  } else if (wasInTrial) {
    eventBus.emit("ui:notice", { player, text: "§4突破失败，请下次做好准备再来" });
  }

  cancelTrial(player.id);
  const vip = player.hasTag("vip");
  const maxHp = getEntityMaxHp(player) || 200;
  const maxMana = getComputedStats(player)?.final.maxMana ?? 0;
  profile.hp = vip ? maxHp : Math.max(1, Math.floor(maxHp / 2));
  profile.mana = vip ? maxMana : 0;
  profile.shield = 0;
  profile.hudMode = "personal";
  saveProfile(player, profile);

  clearCombatSession(player.id);
  player.kill();
}

/**
 * 对实体扣血并处理死亡。
 * @param {Entity} target
 * @param {{ damage: number, shield: number }} hit
 * @param {string} cause
 * @param {Entity} [killer] 造成击杀的来源实体（用于任务等归属统计）
 */
export function applyDamage(target, hit, cause, killer) {
  const hp = getEntityHp(target);
  if (killer?.typeId === "minecraft:player" && hp > 0 && hit.damage > 0) {
    eventBus.emit("combat:damage", { player: killer, amount: Math.min(hp, hit.damage) });
  }
  if (isPlayer(target)) {
    const profile = getProfile(target);
    profile.shield = hit.shield;
    profile.hp = hp - hit.damage;
    saveProfile(target, profile);
    if (profile.hp <= 0) defeatPlayer(target, cause);
  } else {
    if (hit.shield !== readMobCombatStat(target, "shield")) {
      target.setDynamicProperty(MOB_COMBAT_PROPERTIES.shield, hit.shield || undefined);
    }
    setEntityHp(target, hp - hit.damage);
    if (hp - hit.damage <= 0) {
      eventBus.emit("mob:killed", {
        entity: target, mob: target.typeId, name: target.nameTag,
        killer: killer?.typeId === "minecraft:player" ? killer : undefined,
      });
    }
  }
}

/** 对玩家施加环境/天劫类非闪避伤害 */
/** @param {Player} player @param {number} damage @param {string} cause */
export function applyHazardDamage(player, damage, cause) {
  if (!isEntityAlive(player)) return;
  applyDamage(player, calculateHazard(Math.max(0, damage), readDefenseStats(player)), cause);
}

/** 雷阵雨随机天雷打击 */
/** @param {Player} player */
export function strikePlayerWithStorm(player) {
  if (!isEntityAlive(player)) return;
  const hp = getEntityMaxHp(player);
  const tier = hp >= 10000 ? 100 : hp >= 1000 ? 10 : 1;
  const damage = tier * (50 + Math.floor(Math.random() * 951));
  player.dimension.spawnEntity("minecraft:lightning_bolt", player.location);
  applyHazardDamage(player, damage, "被天雷击中");
}

/**
 * 对一组目标结算伤害、吸血，并发出前端渲染事件。
 * @param {Entity} attacker
 * @param {Entity[]} targets
 * @param {AttackStats} stats
 * @param {boolean} jump
 * @param {string} weaponName
 */
function attackTargets(attacker, targets, stats, jump, weaponName) {
  let damage = 0;
  let lifeSteal = 0;
  let critical = false;
  let hits = 0;
  let targetHp = 0;
  let targetMax = 0;
  const attackerName = isPlayer(attacker) ? attacker.name : (attacker.nameTag || attacker.typeId);
  const cause = weaponName ? `被 ${attackerName} 使用 ${weaponName}§r 击杀` : `不慎被 ${attackerName} 所杀`;

  for (const target of targets) {
    if (!canHit(attacker, target)) continue;
    const hit = calculateHit(stats, readDefenseStats(target), jump);
    if (!hit) continue;
    damage += hit.damage;
    lifeSteal += hit.lifeSteal;
    critical ||= hit.critical;
    hits++;
    targetMax = getEntityMaxHp(target);
    targetHp = Math.max(0, getEntityHp(target) - hit.damage);
    applyDamage(target, hit, cause, attacker);
  }

  if (!isPlayer(attacker)) {
    if (lifeSteal > 0 && isEntityAlive(attacker)) {
      setEntityHp(attacker, Math.min(getEntityMaxHp(attacker), getEntityHp(attacker) + lifeSteal));
    }
    return;
  }
  if (!isEntityAlive(attacker) || targets.length === 0) return;
  const profile = getProfile(attacker);
  if (lifeSteal > 0) {
    const maxHp = getEntityMaxHp(attacker);
    lifeSteal = Math.min(lifeSteal, Math.max(0, maxHp - profile.hp));
    profile.hp += lifeSteal;
  }
  profile.lastCombat = { damage, lifeSteal, ttl: 20 };
  saveProfile(attacker, profile);

  eventBus.emit("combat:hit", {
    attacker, damage, lifeSteal, critical, jump, hits, targetHp, targetMax,
  });
}

/** @param {Player} player */
function canAttack(player) {
  const profile = getProfile(player);
  return isEntityAlive(player)
    && player.getGameMode() !== GameMode.Spectator
    && !isInTrial(player.id)
    && profile.disarmTicks <= 0
    && (attackReady.get(player.id) ?? 0) <= system.currentTick;
}

/** @param {Player} player @param {WeaponSpec} weapon @param {Stack | undefined} item @param {boolean} jump */
function attackWithMelee(attacker, target, weapon, item, jump) {
  const cooldown = weapon.item === TRIDENT ? TRIDENT_MELEE_COOLDOWN : weapon.cooldown;
  attackReady.set(attacker.id, system.currentTick + cooldown);
  const weaponName = weapon.type === 0 ? weapon.name : item?.nameTag?.split("\n")[0] || weapon.name;
  attackTargets(attacker, [target], readAttackStats(attacker, weapon), jump, weaponName);
}

/** 数据驱动技能释放（射线/扇形统一执行） */
/** @param {Player} player */
function fireSkillWeapon(player) {
  if (!canAttack(player) || !isHoldingDisplay(player, FISHING_ROD)) return;
  const { item, weapon } = equippedWeapon(player);
  const skill = weapon.skill ? SKILL_TEMPLATES[weapon.skill] : undefined;
  if (!skill) return;

  const profile = getProfile(player);
  if (profile.mana < skill.manaCost) {
    eventBus.emit("ui:actionBarHint", { player, text: "§7灵力不足" });
    return;
  }
  if (skill.ammo) {
    try {
      const cmd = `clear @s ${skill.ammo.item} ${skill.ammo.data ?? 0} ${skill.ammo.amount}`;
      if (!player.runCommand(cmd).successCount) {
        eventBus.emit("ui:actionBarHint", { player, text: "§7弹药不足" });
        return;
      }
    } catch {
      eventBus.emit("ui:actionBarHint", { player, text: "§7弹药不足" });
      return;
    }
  }

  attackReady.set(player.id, system.currentTick + weapon.cooldown);
  if (skill.manaCost > 0) {
    profile.mana -= skill.manaCost;
    saveProfile(player, profile);
  }

  const stats = readAttackStats(player, weapon);
  const weaponName = item?.nameTag?.split("\n")[0] || weapon.name;
  const origin = player.getHeadLocation();
  const direction = player.getViewDirection();
  const dimension = player.dimension;

  if (skill.mode === "arc") {
    const targets = dimension.getEntities({ location: player.location, maxDistance: skill.range }).filter((target) => {
      if (!canHit(player, target)) return false;
      const head = target.getHeadLocation();
      const dx = head.x - origin.x;
      const dy = head.y - origin.y;
      const dz = head.z - origin.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 0.01 || (dx * direction.x + dy * direction.y + dz * direction.z) / dist < (skill.arcCos ?? Math.SQRT1_2)) return false;
      return !dimension.getBlockFromRay(origin, { x: dx / dist, y: dy / dist, z: dz / dist }, { maxDistance: dist });
    });
    attackTargets(player, targets, stats, false, weaponName);
  } else {
    rayShots.push({
      player, stats, origin, direction, dimension,
      distance: 0, maxRange: skill.range, step: skill.step ?? 0.8, particle: skill.particle, weaponName,
    });
  }

  eventBus.emit("combat:skillCast", { player, skill, direction });
}

/** 每 tick 步进射线技能弹道 */
export function stepRayShots() {
  for (let i = rayShots.length - 1; i >= 0; i--) {
    const shot = rayShots[i];
    const { player, stats, origin, direction, dimension, step, maxRange, particle, weaponName } = shot;
    if (!isEntityAlive(player) || player.dimension.id !== dimension.id) {
      rayShots.splice(i, 1);
      continue;
    }
    const pos = { x: origin.x + direction.x * shot.distance, y: origin.y + direction.y * shot.distance, z: origin.z + direction.z * shot.distance };
    const next = { x: origin.x + direction.x * (shot.distance + step), y: origin.y + direction.y * (shot.distance + step), z: origin.z + direction.z * (shot.distance + step) };
    if (!dimension.isChunkLoaded(pos) || !dimension.isChunkLoaded(next)) {
      rayShots.splice(i, 1);
      continue;
    }
    const hits = dimension.getEntitiesFromRay(pos, direction, { maxDistance: step })
      .filter(({ entity }) => canHit(player, entity))
      .sort((a, b) => a.distance - b.distance);
    const wall = dimension.getBlockFromRay(pos, direction, { maxDistance: step });
    shot.distance += step;
    if (hits.length || wall || shot.distance >= maxRange) {
      rayShots.splice(i, 1);
      if (hits.length) attackTargets(player, [hits[0].entity], stats, false, weaponName);
    } else {
      dimension.spawnParticle(particle, next);
    }
  }
}

/** 清理剧情区域的无主箭矢 */
export function clearStoryArrows() {
  const arrows = world.getDimension("overworld").getEntities({
    type: "minecraft:arrow",
    location: { x: 142, y: 58, z: 119 },
    maxDistance: 100,
    excludeTags: ["a"],
  });
  const pending = new Set();
  for (const arrow of arrows) {
    if (!arrow.isValid || nativeProjectiles.has(arrow.id)) continue;
    const owner = arrow.getComponent("minecraft:projectile")?.owner;
    if (owner && isPlayer(owner)) continue;
    if (!owner && !unownedStoryArrows.has(arrow.id)) pending.add(arrow.id);
    else arrow.kill();
  }
  unownedStoryArrows = pending;
}

/** @param {string} playerId */
export function clearCombatSession(playerId) {
  attackReady.delete(playerId);
  nativeLaunches.delete(playerId);
  chargingNativeItems.delete(playerId);
}

/** @param {Player} shooter @param {WeaponSpec} weapon @param {Stack} item @param {number} [drawTicks] */
function createNativeShot(shooter, weapon, item, drawTicks = 0) {
  const stats = readAttackStats(shooter, weapon);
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
    shot: { ...createNativeShot(player, weapon, item, drawTicks), display: item },
  });
}

/** @param {Player} shooter @param {string} projectileType @param {number} spawnTick */
function recentNativeLaunch(shooter, projectileType, spawnTick) {
  const launch = nativeLaunches.get(shooter.id);
  if (launch && shooter.isValid && launch.type === projectileType && launch.dimension === shooter.dimension.id
      && Math.abs(launch.tick - spawnTick) <= 1) return launch.shot;
  return undefined;
}

/** @param {NativeProjectile} projectile @param {Entity | undefined} source @param {Entity} target @param {string} dimension */
function hitNativeProjectile(projectile, source, target, dimension) {
  if (!projectile.shot && source && isPlayer(source)) {
    projectile.shot = recentNativeLaunch(source, projectile.type, projectile.tick);
    if (projectile.shot?.display) confirmRangedLaunch(source, projectile.shot.display, projectile.tick);
  }
  if (!projectile.shot) return false;
  const { shooter, stats, weaponName } = projectile.shot;
  if ((!source || source.id === shooter.id) && isEntityAlive(shooter) && shooter.dimension.id === dimension
      && canHit(shooter, target) && !projectile.hits.has(target.id)) {
    projectile.hits.add(target.id);
    attackTargets(shooter, [target], stats, false, weaponName);
  }
  return true;
}

/** 初始化战斗事件监听 */
export function initCombatService() {
  world.afterEvents.entityHitEntity.subscribe(({ damagingEntity: attacker, hitEntity: target }) => {
    if (!isEntityAlive(attacker) || !canHit(attacker, target)) return;
    if (!isPlayer(attacker)) {
      attackTargets(attacker, [target], readAttackStats(attacker), false, "");
      return;
    }
    const { inventory, item, weapon } = equippedWeapon(attacker);
    const trident = weapon.item === TRIDENT;
    const charging = chargingNativeItems.get(attacker.id);
    if (weapon.skill || (weapon.projectile && !trident) || !canAttack(attacker)
        || (charging?.item.typeId === weapon.item && isNativeSpear(weapon.item))) return;
    const jump = attacker.hasTag("critical_hit") || attacker.isFalling;
    const held = inventory?.getItem(DISPLAY_SLOT);
    const holding = trident
      ? attacker.selectedSlotIndex === DISPLAY_SLOT && matchesRangedDisplay(held, item)
      : isHoldingDisplay(attacker, weapon.display, item);
    if (holding) {
      attackWithMelee(attacker, target, weapon, item, jump);
      if (trident && held) system.run(() => syncRangedDisplayState(attacker, held));
    } else if (attacker.selectedSlotIndex === DISPLAY_SLOT && !held
        && ((weapon.type !== 0 && item) || brokenTridentSource(attacker))) {
      const hitTick = system.currentTick;
      system.run(() => {
        if (!canAttack(attacker) || !canHit(attacker, target)) return;
        const brokenTrident = brokenTridentSource(attacker);
        const tridentWeapon = brokenTrident && nativeRangedWeapon(TRIDENT);
        if (tridentWeapon?.projectile && !recentNativeLaunch(attacker, tridentWeapon.projectile, hitTick)) {
          attackWithMelee(attacker, target, tridentWeapon, brokenTrident, jump);
        } else if (wasMeleeDisplayBroken(attacker, weapon.display, item)) {
          attackWithMelee(attacker, target, weapon, item, jump);
        }
      });
    }
  });

  world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    const type = entity.typeId;
    if (!entity.isValid) return;
    const owner = entity.getComponent("minecraft:projectile")?.owner;
    if (!owner || !isPlayer(owner)) return;
    const { inventory, item, weapon } = equippedWeapon(owner);
    if (weapon.projectile !== type) return;
    /** @type {NativeProjectile} */
    const projectile = { tick: system.currentTick, type, hits: new Set() };
    projectile.shot = recentNativeLaunch(owner, type, projectile.tick);
    if (!projectile.shot && owner.selectedSlotIndex === DISPLAY_SLOT && canAttack(owner)) {
      const charging = chargingNativeItems.get(owner.id);
      const used = charging && matchesRangedDisplay(charging.item, item) ? charging : undefined;
      const held = inventory?.getItem(DISPLAY_SLOT) ?? used?.item;
      if (held && matchesRangedDisplay(held, item)) {
        const drawTicks = weapon.item === BOW && used ? projectile.tick - used.tick : 0;
        projectile.shot = { ...createNativeShot(owner, weapon, held, drawTicks), display: used?.item };
      }
    }
    nativeProjectiles.set(entity.id, projectile);
    if (projectile.shot?.display) confirmRangedLaunch(projectile.shot.shooter, projectile.shot.display, projectile.tick);
  });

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
      chargingNativeItems.delete(source.id);
      return;
    }
    const fired = itemStack ?? charging?.item;
    chargingNativeItems.delete(source.id);
    if (!fired || !isRangedDisplay(fired)) return;
    const drawTicks = charging?.item.typeId === fired.typeId ? system.currentTick - charging.tick : 0;
    rememberNativeLaunch(source, fired, drawTicks);
    system.run(() => syncRangedDisplayState(source, fired));
  });

  world.afterEvents.itemStopUse.subscribe(({ source }) => {
    const charging = chargingNativeItems.get(source.id);
    if (charging) system.run(() => { if (chargingNativeItems.get(source.id) === charging) chargingNativeItems.delete(source.id); });
  });

  world.afterEvents.projectileHitEntity.subscribe((event) => {
    const projectile = event.projectile;
    const source = event.source ?? projectile.getComponent("minecraft:projectile")?.owner;
    const target = event.getEntityHit().entity;
    if (!target) return;
    const native = nativeProjectiles.get(projectile.id);
    if (native && (native.shot || !source || isPlayer(source))) {
      if (!hitNativeProjectile(native, source, target, event.dimension.id)) {
        system.run(() => hitNativeProjectile(native, source, target, event.dimension.id));
      }
      return;
    }
    if (source && !isPlayer(source) && isEntityAlive(source) && canHit(source, target)) {
      attackTargets(source, [target], readAttackStats(source), false, "");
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
    if (type === TRIAL_ITEM && isInTrial(player.id) && isHoldingDisplay(player, type)) {
      event.cancel = true;
      system.run(() => {
        if (isEntityAlive(player) && isInTrial(player.id)) handleTrialInput(player, applyHazardDamage);
      });
    } else if (type === FISHING_ROD && isHoldingDisplay(player, type) && isEntityAlive(player)) {
      event.cancel = true;
      system.run(() => fireSkillWeapon(player));
    }
  });

  world.afterEvents.playerHotbarSelectedSlotChange.subscribe(({ player, newSlotSelected }) => {
    const charging = chargingNativeItems.get(player.id);
    if (newSlotSelected !== DISPLAY_SLOT && charging && isNativeSpear(charging.item.typeId)) {
      chargingNativeItems.delete(player.id);
    }
  });
}
