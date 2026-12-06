import { GameMode, world } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { readJsonProperty, writeJsonProperty } from "../core/storage.js";
import { MOB_COMBAT_ATTRIBUTES, MOB_COMBAT_PROPERTIES } from "../data/attributes.js";
import { getWeatherById, resolveWeatherByRoll } from "../data/weather.js";
import { protectNativeHealth, strikePlayerWithStorm } from "./combat-service.js";
import { applyNaturalRegen } from "./cultivation-service.js";
import { dropMobLoot, LEGACY_MOB_READY_TAG, loadMobSpecs, MOB_CONFIGURED_TAG, mobRegistry } from "./mob-service.js";
import { getProfile, saveProfile } from "./player-state.js";

/**
 * 世界服务：怪物初始化、自然回血、掉落与日期天气调度。
 */

const WORLD_TIME_KEY = "gold:world_time_v2";
const DIMENSIONS = ["overworld", "nether", "the_end"];
const MOB_RUNTIME_PROPERTIES = [
  "gold:mob_hp", "gold:mob_max_hp", "gold:mob_atk", "gold:mob_def", "gold:mob_hx", "gold:mob_roll",
  ...Object.values(MOB_COMBAT_PROPERTIES),
];

/** @typedef {{ day: number, daytime: number, weatherId: string, regenCounter: number, stormCounter: number }} WorldTimeState */

/** @type {WorldTimeState} */
let worldTime = { day: 1, daytime: 0, weatherId: "sunny_a", regenCounter: 0, stormCounter: 0 };
let worldLoaded = false;

export function getWorldTime() {
  return worldTime;
}

export function getCurrentWeather() {
  return getWeatherById(worldTime.weatherId);
}

/** 初始化世界时间与怪物事件监听 */
export function initWorldService() {
  world.afterEvents.worldLoad.subscribe(() => {
    worldTime = readJsonProperty(world, WORLD_TIME_KEY, worldTime);
    loadMobSpecs();
    worldLoaded = true;
  });

  world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    if (worldLoaded && entity.isValid) initializeMob(entity);
  });

  eventBus.on("mob:killed", ({ entity }) => {
    if (!entity?.isValid) return;
    dropMobLoot(entity);
    try {
      entity.kill();
    } catch {
      // 实体可能已移除
    }
  });
}

/**
 * 初始化单个自定义怪物（按数据表 + 夜晚/血月倍率）。
 * @param {import("@minecraft/server").Entity} entity
 */
export function initializeMob(entity) {
  if (!entity.isValid || entity.typeId === "minecraft:player") return false;
  const def = mobRegistry.get(entity.nameTag);
  const configured = entity.hasTag(MOB_CONFIGURED_TAG);
  if (configured && def) return true;
  const legacy = entity.hasTag(LEGACY_MOB_READY_TAG);
  if (legacy) {
    if (entity.nameTag === "§a树妖" && entity.getEffect("minecraft:speed")?.amplifier === 1) {
      entity.removeEffect("minecraft:speed");
    }
    entity.removeTag(LEGACY_MOB_READY_TAG);
  }
  if (!def) {
    if (legacy || configured) {
      for (const key of MOB_RUNTIME_PROPERTIES) {
        entity.setDynamicProperty(key, undefined);
      }
      if (configured) entity.removeTag(MOB_CONFIGURED_TAG);
    }
    return false;
  }

  const isNight = worldTime.daytime >= 13000;
  const scale = isNight ? 1.5 : 1;
  const hp = Math.floor(def.maxHealth * scale);
  const atk = Math.floor(def.attack * scale);
  const fy = Math.floor(def.defense * scale);
  const oldHp = legacy ? entity.getDynamicProperty("gold:mob_hp") : undefined;
  const oldMaxHp = legacy ? entity.getDynamicProperty("gold:mob_max_hp") : undefined;
  const hpRatio = typeof oldHp === "number" && typeof oldMaxHp === "number" && oldMaxHp > 0
    ? Math.min(1, Math.max(0, oldHp / oldMaxHp)) : 1;

  entity.setDynamicProperty("gold:mob_hp", Math.ceil(hp * hpRatio));
  entity.setDynamicProperty("gold:mob_max_hp", hp);
  entity.setDynamicProperty("gold:mob_atk", atk);
  entity.setDynamicProperty("gold:mob_def", fy);
  entity.setDynamicProperty("gold:mob_hx", def.healthRegen);
  for (const { key } of MOB_COMBAT_ATTRIBUTES) {
    entity.setDynamicProperty(MOB_COMBAT_PROPERTIES[key], def.combat[key] || undefined);
  }
  if (legacy) entity.setDynamicProperty("gold:mob_roll", undefined);

  if (isNight && getCurrentWeather().bloodMoon) {
    entity.addEffect("minecraft:speed", 20000000, { amplifier: 0, showParticles: false });
  }
  protectNativeHealth(entity);
  entity.addTag(MOB_CONFIGURED_TAG);
  return true;
}

/** 每秒执行：推进世界时间、天气效果、玩家自然回复与怪物维护 */
export function tickWorldSecond() {
  if (!worldLoaded) return;
  const overworld = world.getDimension("overworld");
  worldTime.daytime += 20;
  try {
    overworld.runCommand("time add 20");
  } catch {
    // 忽略
  }

  // 每天中段 6000 刷新矿场
  if (worldTime.daytime === 6000) {
    const miners = overworld.getPlayers({ location: { x: 1, y: 51, z: 246 }, maxDistance: 50 });
    if (miners.length) {
      try {
        overworld.runCommand("function kw/fr");
      } catch {
        // 若地图未含结构则跳过
      }
      eventBus.emit("world:mineRefreshed", { audience: miners });
    }
  }

  // 夜晚播报
  if (worldTime.daytime === 13000) {
    eventBus.emit("world:nightStarted", { audience: world.getPlayers() });
  }

  // 跨日结算
  if (worldTime.daytime >= 24000) {
    worldTime.daytime = 0;
    worldTime.day += 1;
    const weather = resolveWeatherByRoll(1 + Math.floor(Math.random() * 1000));
    worldTime.weatherId = weather.id;
    worldTime.stormCounter = 0;

    try {
      overworld.runCommand(`weather ${weather.weatherCommand} 24000`);
      overworld.runCommand("fog @a remove day");
      if (weather.fog) overworld.runCommand(`fog @a push ${weather.fog} day`);
    } catch {
      // 忽略天气命令权限异常
    }

    // 每日修道天数与清修瘴气削减
    for (const player of world.getPlayers()) {
      const profile = getProfile(player);
      if (profile.realm > 0) profile.days += 1;
      if (player.hasTag("xhqxz") && profile.miasma <= 50) {
        const delta = profile.miasma <= 19 ? 10 : profile.miasma <= 29 ? 5 : profile.miasma <= 40 ? 3 : 2;
        profile.miasma = Math.min(100, profile.miasma + delta);
        eventBus.emit("cultivation:miasmaCleansed", { player, amount: delta });
      }
      saveProfile(player, profile);
    }

    eventBus.emit("world:newDay", { day: worldTime.day, weather, audience: world.getPlayers() });
  }

  const weather = getCurrentWeather();
  // 天气持续药水与雷阵雨雷击
  if (weather.playerEffect) {
    for (const player of world.getPlayers()) {
      if (player.getGameMode() === GameMode.Adventure) {
        player.addEffect(weather.playerEffect.type, 60, { amplifier: weather.playerEffect.amplifier, showParticles: false });
      }
    }
  }
  if (weather.stormStrikeIntervalSeconds) {
    worldTime.stormCounter += 1;
    if (worldTime.stormCounter >= weather.stormStrikeIntervalSeconds) {
      worldTime.stormCounter = 0;
      const candidates = world.getPlayers().filter((p) => p.getGameMode() === GameMode.Adventure && getProfile(p).hp > 0);
      if (candidates.length) {
        strikePlayerWithStorm(candidates[Math.floor(Math.random() * candidates.length)]);
      }
    }
  }

  // 自然回复（按天气周期）
  worldTime.regenCounter += 1;
  if (worldTime.regenCounter >= weather.regenIntervalSeconds) {
    worldTime.regenCounter = 0;
    for (const player of world.getPlayers()) applyNaturalRegen(player);
  }

  // 怪物保护、延迟初始化与自然回血
  for (const dimId of DIMENSIONS) {
    const dim = world.getDimension(dimId);
    for (const mob of dim.getEntities({ families: ["mob"], excludeTypes: ["minecraft:player"] })) {
      if (!initializeMob(mob)) continue;
      const hp = mob.getDynamicProperty("gold:mob_hp");
      if (typeof hp !== "number" || hp <= 0) continue;
      protectNativeHealth(mob);
      const hx = Number(mob.getDynamicProperty("gold:mob_hx") ?? 0);
      const maxHp = Number(mob.getDynamicProperty("gold:mob_max_hp") ?? hp);
      if (hx > 0 && hp < maxHp) mob.setDynamicProperty("gold:mob_hp", Math.min(maxHp, hp + hx));
    }
  }

  writeJsonProperty(world, WORLD_TIME_KEY, worldTime);
}
