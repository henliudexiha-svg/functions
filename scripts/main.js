import { system, world } from "@minecraft/server";
import { initCraftingService, tickCrafting } from "./backend/crafting-service.js";
import { initBridgeService } from "./backend/bridge-service.js";
import {
  applyHazardDamage, clearCombatSession, initCombatService,
  defeatPlayer, protectNativeHealth, stepRayShots,
} from "./backend/combat-service.js";
import { initConsumableService } from "./backend/consumable-service.js";
import { initDefinitionService } from "./backend/definition-service.js";
import {
  cancelTrial, isInTrial, tickPlayerSecond, tickTrialCursor, tickTrialSecond,
} from "./backend/cultivation-service.js";
import {
  aggregateEquipmentStats, equippedWeapon, initEquipmentService,
  refreshDisplay, syncMeleeDisplay,
} from "./backend/equipment-service.js";
import { initPlayerScores } from "./backend/player-scores.js";
import { applyComputedStats, getProfile, unloadProfile } from "./backend/player-state.js";
import { getQuestState, initQuestService, tickQuests, unloadQuestState } from "./backend/quest-service.js";
import { computePlayerStats } from "./backend/stat-pipeline.js";
import {
  getTechnique, groupTechniquePeers, initTechniqueService, tickTechniqueLearning,
} from "./backend/technique-service.js";
import { initWorldService, tickWorldSecond } from "./backend/world-service.js";
import { scheduler } from "./core/scheduler.js";
import { initEditorsAndCommands } from "./frontend/editors.js";
import { initFeedbackRenderer } from "./frontend/feedback-renderer.js";
import { renderPlayerHud } from "./frontend/hud-manager.js";
import { ensureMenuItem, initUnifiedMenu } from "./frontend/unified-menu.js";

/**
 * 纯启动入口（Bootstrap）。
 * 负责装配后端领域服务、前端表现层与统一调度器，不包含具体玩法逻辑。
 */

// 1. 装配后端服务
world.afterEvents.worldLoad.subscribe(initPlayerScores);
initTechniqueService();
initEquipmentService();
initConsumableService();
initCombatService();
initWorldService();
initBridgeService();
initDefinitionService();
initQuestService();

// 2. 装配前端表现层与统一表单交互
initFeedbackRenderer();
initUnifiedMenu();
initEditorsAndCommands();

/**
 * 同步单个玩家的装备、属性管线与 HUD。
 * @param {import("@minecraft/server").Player} player
 * @param {Map<number, import("@minecraft/server").Player[]>} peerGroups
 * @param {number} onlineCount
 */
function syncPlayer(player, peerGroups, onlineCount) {
  if (!player.isValid || (player.getComponent("minecraft:health")?.currentValue ?? 0) <= 0) return;
  const profile = getProfile(player);
  // 命令方块也可以扣血，归零时走与战斗相同的结算。
  if (profile.hp <= 0) {
    defeatPlayer(player, "生命耗尽");
    return;
  }
  protectNativeHealth(player);
  const weakness = player.getEffect("minecraft:weakness");
  if (weakness?.amplifier === 1 && weakness.duration < 0) player.removeEffect("minecraft:weakness");

  syncMeleeDisplay(player);
  ensureMenuItem(player);

  const gear = equippedWeapon(player);
  const trial = isInTrial(player.id);
  const disarmed = profile.disarmTicks > 0;
  refreshDisplay(player, gear, trial, disarmed);

  const peers = peerGroups.get(profile.technique) ?? [];
  const computed = computePlayerStats({
    realmLevel: profile.realm,
    treasureId: profile.treasure,
    treasureItem: profile.treasureItem,
    technique: getTechnique(profile.technique, profile.techniqueItem),
    learningTechnique: profile.learningTechnique || profile.techniqueRemaining > 0,
    techniquePeers: Math.max(1, peers.length),
    onlineCount,
    equipmentStats: aggregateEquipmentStats(player, gear.weapon),
    buffs: profile.buffs,
    extraStats: { ...profile.extraStats, attack: profile.attackPlus },
  });

  applyComputedStats(player, computed, disarmed && !trial ? 99 : gear.weapon.type);
  renderPlayerHud(player, peers);
}

// 3. 玩家生命周期事件
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
  unloadProfile(playerId);
  unloadQuestState(playerId);
  clearCombatSession(playerId);
  cancelTrial(playerId);
});

world.afterEvents.playerSpawn.subscribe(({ player }) => {
  clearCombatSession(player.id);
  try { getQuestState(player); }
  catch (error) { console.warn("[任务] " + player.name + " " + error); }
  const all = world.getPlayers();
  syncPlayer(player, groupTechniquePeers(all), all.length);
});

// 4. 统一调度任务
scheduler.every("combat_and_trial_tick", 1, () => {
  stepRayShots();
  const players = world.getPlayers();
  tickCrafting(players, system.currentTick);
  for (const player of players) {
    if (!player.isValid) continue;
    tickTrialCursor(player);
    const profile = getProfile(player);
    if (profile.lastCombat.ttl > 0) profile.lastCombat.ttl -= 1;
  }
});

scheduler.every("player_sync_and_hud", 5, () => {
  const players = world.getPlayers();
  const peerGroups = groupTechniquePeers(players);
  for (const player of players) {
    syncPlayer(player, peerGroups, players.length);
  }
});

scheduler.every("world_and_cultivation_second", 20, () => {
  for (const player of world.getPlayers()) {
    if (!player.isValid) continue;
    tickPlayerSecond(player);
    tickTechniqueLearning(player);
    tickTrialSecond(player, applyHazardDamage);
    try { tickQuests(player); }
    catch (error) { console.warn("[任务] " + player.name + " " + error); }
  }
  tickWorldSecond();
});

scheduler.start();
