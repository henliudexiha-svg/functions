import { world } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { readQuality } from "./item-quality.js";
import { getRealm } from "../data/realms.js";
import { formatTreasureLabel, TREASURE_BY_ID, TREASURE_BY_ITEM } from "../data/treasures.js";
import { getComputedStats, getProfile, saveProfile } from "./player-state.js";

/**
 * 修炼、突破与雷劫试炼后端服务（替代 djsx.mcfunction、tpsj.mcfunction、xh 回血/Buff 逻辑）。
 *
 * @typedef {{
 *   roundsLeft: number,
 *   intensity: number,
 *   divisor: number,
 *   targetPos: number,
 *   cursor: number,
 *   direction: 1 | -1,
 *   timerSeconds: number,
 *   roundDamage: number,
 * }} TrialState
 */

/** @type {Map<string, TrialState>} */
const activeTrials = new Map();

/** @param {string} playerId */
export function getTrialState(playerId) {
  return activeTrials.get(playerId);
}

/** @param {string} playerId */
export function isInTrial(playerId) {
  return activeTrials.has(playerId);
}

/** @param {string} playerId */
export function cancelTrial(playerId) {
  activeTrials.delete(playerId);
}

/**
 * 合并限时丹药 Buff（同类型取较高强度，按总量换算持续时间）。
 * 纯逻辑可离线单测。
 * @param {import("./player-state.js").TimedBuff | undefined} existing
 * @param {number} power
 * @param {number} seconds
 */
export function mergeTimedBuff(existing, power, seconds) {
  const prevRem = Math.max(0, existing?.remaining ?? 0);
  const prevPow = prevRem > 0 ? Math.max(0, existing?.power ?? 0) : 0;
  const strongest = Math.max(prevPow, power);
  if (strongest <= 0) return { power: 0, remaining: 0 };
  const duration = Math.floor((prevPow * prevRem + power * seconds) / strongest);
  return { power: strongest, remaining: duration };
}

/**
 * 结算修为增量：若瘴气 zq < 100，折算为祛除瘴气（/10）；否则计入修为并限制不超过下一境界需求的 1.5 倍。
 * direct 为 true 时跳过瘴气折算直接入账（任务奖励等明确发放场景）。
 * @param {import("@minecraft/server").Player} player
 * @param {number} amount
 * @param {boolean} [direct]
 */
export function grantCultivation(player, amount, direct = false) {
  if (amount <= 0) return;
  const profile = getProfile(player);
  if (!direct && profile.miasma < 100) {
    const cleansed = Math.floor(amount / 10);
    if (cleansed > 0) {
      profile.miasma = Math.min(100, profile.miasma + cleansed);
      saveProfile(player, profile);
      eventBus.emit("cultivation:miasmaCleansed", { player, amount: cleansed });
    }
    return;
  }
  const realm = getRealm(profile.realm);
  const cap = Math.floor(realm.expRequired * 1.5);
  profile.exp = Math.min(cap, profile.exp + amount);
  saveProfile(player, profile);
  eventBus.emit("cultivation:expGained", { player, amount });
}

/**
 * 发放灵石或耀金并通知前端。
 * @param {import("@minecraft/server").Player} player
 * @param {"spiritStone" | "gold"} currency
 * @param {number} amount
 */
export function grantCurrency(player, currency, amount) {
  if (amount === 0) return;
  const profile = getProfile(player);
  profile[currency] = Math.max(0, profile[currency] + amount);
  saveProfile(player, profile);
  eventBus.emit("player:currencyChanged", { player, currency, amount });
}

/**
 * 给玩家应用限时 Buff。
 * @param {import("@minecraft/server").Player} player
 * @param {import("./player-state.js").BuffKind} kind
 * @param {number} power
 * @param {number} seconds
 */
export function applyBuff(player, kind, power, seconds) {
  const profile = getProfile(player);
  profile.buffs[kind] = mergeTimedBuff(profile.buffs[kind], power, seconds);
  saveProfile(player, profile);
}

/**
 * 每秒结算玩家 Buff 倒计时、丹药回血/回蓝、缴械倒计时与奇物常驻效果。
 * @param {import("@minecraft/server").Player} player
 */
export function tickPlayerSecond(player) {
  const profile = getProfile(player);
  const stats = getComputedStats(player);
  if (!stats || profile.hp <= 0) return;

  let dirty = false;
  // 丹药持续回血回蓝
  const hxBuff = profile.buffs.healthRegen;
  if (hxBuff && hxBuff.remaining > 0) {
    profile.hp = Math.min(stats.final.maxHealth, profile.hp + hxBuff.power);
    dirty = true;
  }
  const hlBuff = profile.buffs.manaRegen;
  if (hlBuff && hlBuff.remaining > 0) {
    profile.mana = Math.min(stats.final.maxMana, profile.mana + hlBuff.power);
    dirty = true;
  }

  // 所有 Buff 倒计时 -1
  for (const kind of /** @type {const} */ (["healthRegen", "manaRegen", "attack", "defense"])) {
    const buff = profile.buffs[kind];
    if (!buff) continue;
    if (buff.remaining > 0) {
      buff.remaining -= 1;
      if (buff.remaining <= 0) delete profile.buffs[kind];
      dirty = true;
    }
  }

  // 缴械倒计时
  if (profile.disarmTicks > 0) {
    profile.disarmTicks = Math.max(0, profile.disarmTicks - 1);
    dirty = true;
  }

  // 奇物常驻药水效果
  const treasure = profile.treasureItem?.id === profile.treasure ? profile.treasureItem : TREASURE_BY_ID.get(profile.treasure);
  if (treasure?.effects) {
    for (const eff of treasure.effects) {
      player.addEffect(eff.type, 100, { amplifier: eff.amplifier, showParticles: false });
    }
  }

  // 限制修为不超过 1.5 倍需求
  const cap = Math.floor(getRealm(profile.realm).expRequired * 1.5);
  if (profile.exp > cap) {
    profile.exp = cap;
    dirty = true;
  }

  if (dirty) saveProfile(player, profile);
}

/**
 * 周期性自然回血回蓝（由天气决定的周期调用）。
 * @param {import("@minecraft/server").Player} player
 */
export function applyNaturalRegen(player) {
  const profile = getProfile(player);
  const stats = getComputedStats(player);
  if (!stats || profile.hp <= 0) return;
  // 限时药效已由 tickPlayerSecond 逐秒结算。这里即使碰到药效最后一秒，
  // 也只取基础与装备回复，避免从上一帧的 final 再加一次药效。
  const hpRegen = Math.max(0, stats.base.healthRegen + stats.equipment.healthRegen);
  const manaRegen = Math.max(0, stats.base.manaRegen + stats.equipment.manaRegen);
  const nextHp = Math.min(stats.final.maxHealth, profile.hp + hpRegen);
  const nextMana = Math.min(stats.final.maxMana, profile.mana + manaRegen);
  if (nextHp !== profile.hp || nextMana !== profile.mana) {
    profile.hp = nextHp;
    profile.mana = nextMana;
    saveProfile(player, profile);
  }
}

/**
 * 启动突破流程：若当前境界配置了雷劫则进入试炼状态机，否则直接突破。
 * @param {import("@minecraft/server").Player} player
 */
export function requestBreakthrough(player) {
  const profile = getProfile(player);
  const currentRealm = getRealm(profile.realm);
  if (profile.exp < currentRealm.expRequired) {
    eventBus.emit("ui:notice", { player, text: "§4§l[提示] 突破失败，修为不足。" });
    return false;
  }
  if (activeTrials.has(player.id)) return false;

  if (currentRealm.trial) {
    const { rounds, intensityRange, divisor } = currentRealm.trial;
    const [minI, maxI] = intensityRange;
    const intensity = minI + Math.floor(Math.random() * (maxI - minI + 1));
    const trial = createTrialState(profile.realm, rounds, intensity, divisor);
    activeTrials.set(player.id, trial);
    profile.hudMode = "trial";
    saveProfile(player, profile);
    eventBus.emit("trial:started", { player, trial });
    return true;
  }

  completeBreakthrough(player);
  return true;
}

/**
 * 纯函数初始化雷劫状态。
 * @param {number} realmLevel
 * @param {number} rounds
 * @param {number} intensity
 * @param {number} divisor
 * @returns {TrialState}
 */
export function createTrialState(realmLevel, rounds, intensity, divisor) {
  const state = {
    roundsLeft: rounds,
    intensity,
    divisor,
    targetPos: Math.floor(Math.random() * 51),
    cursor: 0,
    direction: /** @type {1 | -1} */ (1),
    timerSeconds: 20,
    roundDamage: 0,
  };
  state.roundDamage = computeTrialRoundDamage(realmLevel, state.intensity, state.divisor, state.roundsLeft);
  return state;
}

/**
 * 计算单轮雷劫基础伤害。
 * @param {number} realmLevel
 * @param {number} intensity
 * @param {number} divisor
 * @param {number} roundsLeft
 */
export function computeTrialRoundDamage(realmLevel, intensity, divisor, roundsLeft) {
  return Math.floor((10 * realmLevel * realmLevel * intensity) / Math.max(1, divisor) / Math.max(1, roundsLeft));
}

/**
 * 每 tick 推进雷劫光标位置。
 * @param {import("@minecraft/server").Player} player
 */
export function tickTrialCursor(player) {
  const trial = activeTrials.get(player.id);
  if (!trial) return;
  if (trial.direction === 1) {
    trial.cursor += 2;
    if (trial.cursor >= 50) {
      trial.cursor = 50;
      trial.direction = -1;
    }
  } else {
    trial.cursor -= 1;
    if (trial.cursor <= 0) {
      trial.cursor = 0;
      trial.direction = 1;
    }
  }
}

/**
 * 玩家在雷劫中按下末影珍珠：按光标误差调整本轮雷劫伤害并立即结算。
 * @param {import("@minecraft/server").Player} player
 * @param {(player: import("@minecraft/server").Player, damage: number, cause: string) => void} applyHazard
 */
export function handleTrialInput(player, applyHazard) {
  const trial = activeTrials.get(player.id);
  if (!trial) return;
  const diff = Math.abs(trial.targetPos - trial.cursor);
  let grade = "normal";
  if (diff === 0) {
    trial.roundDamage = Math.floor(trial.roundDamage / 5);
    grade = "perfect";
  } else if (diff <= 2) {
    trial.roundDamage = Math.floor(trial.roundDamage / 2);
    grade = "good";
  } else if (diff >= 30) {
    trial.roundDamage = trial.roundDamage * 2;
    grade = "bad";
  }
  eventBus.emit("trial:judged", { player, diff, grade });
  triggerTrialStrike(player, applyHazard);
}

/**
 * 每秒推进雷劫倒计时，归零时触发天雷。
 * @param {import("@minecraft/server").Player} player
 * @param {(player: import("@minecraft/server").Player, damage: number, cause: string) => void} applyHazard
 */
export function tickTrialSecond(player, applyHazard) {
  const trial = activeTrials.get(player.id);
  if (!trial) return;
  trial.timerSeconds -= 1;
  if (trial.timerSeconds <= 0) {
    triggerTrialStrike(player, applyHazard);
  }
}

/**
 * 执行一轮雷劫天雷打击。
 * @param {import("@minecraft/server").Player} player
 * @param {(player: import("@minecraft/server").Player, damage: number, cause: string) => void} applyHazard
 */
function triggerTrialStrike(player, applyHazard) {
  const trial = activeTrials.get(player.id);
  if (!trial) return;
  const damage = trial.roundDamage;
  trial.roundsLeft -= 1;
  player.dimension.spawnEntity("minecraft:lightning_bolt", player.location);
  applyHazard(player, damage, "渡天劫失败");

  // 若在雷击中死亡，combat-service 会取消试炼；若存活则继续或突破
  if (!activeTrials.has(player.id) || getProfile(player).hp <= 0) return;

  if (trial.roundsLeft <= 0) {
    activeTrials.delete(player.id);
    completeBreakthrough(player);
  } else {
    const profile = getProfile(player);
    trial.timerSeconds = 20;
    trial.targetPos = Math.floor(Math.random() * 51);
    trial.roundDamage = computeTrialRoundDamage(profile.realm, trial.intensity, trial.divisor, trial.roundsLeft);
  }
}

/**
 * 完成境界突破：提升境界、扣除修为、消耗筑基奇物（若到达筑基初期）、给予速度急迫并触发播报。
 * @param {import("@minecraft/server").Player} player
 */
export function completeBreakthrough(player) {
  const profile = getProfile(player);
  const prevRealm = getRealm(profile.realm);
  if (profile.exp < prevRealm.expRequired) return;

  profile.exp = Math.max(0, profile.exp - prevRealm.expRequired);
  profile.realm += 1;
  const nextRealm = getRealm(profile.realm);

  // 筑基初期消耗背包中的筑基奇物
  if (nextRealm.requiresTreasure && profile.treasure === 0) {
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (inv) {
      for (let i = 0; i < inv.size; i++) {
        const stack = inv.getItem(i);
        const found = stack && TREASURE_BY_ITEM.get(stack.typeId);
        if (!found) continue;
        profile.treasure = found.id;
        try {
          const custom = readQuality(stack)?.treasureItem;
          profile.treasureItem = custom?.id === found.id ? custom : undefined;
        } catch {
          profile.treasureItem = undefined;
          eventBus.emit("ui:notice", { player, text: "§e奇物属性记录无效，按基础奇物筑基。" });
        }
        if (stack.amount <= 1) inv.setItem(i);
        else {
          stack.amount -= 1;
          inv.setItem(i, stack);
        }
        break;
      }
    }
  }

  profile.hudMode = "personal";
  saveProfile(player, profile);

  player.addEffect("minecraft:speed", 12000, { amplifier: 1, showParticles: false });
  player.addEffect("minecraft:haste", 12000, { amplifier: 1, showParticles: false });

  eventBus.emit("cultivation:breakthrough", {
    player,
    realm: nextRealm,
    treasureLabel: formatTreasureLabel(profile.treasure),
    audience: world.getPlayers(),
  });
}
