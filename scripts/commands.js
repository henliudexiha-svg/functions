import {
  CommandPermissionLevel, CustomCommandParamType, CustomCommandSource, CustomCommandStatus,
  PlayerPermissionLevel, system, world,
} from "@minecraft/server";
import { readScore } from "./scoreboard.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").CustomCommandOrigin} CommandOrigin */

const SNAPSHOT_KEY = "gold:bugshuju";
const SNAPSHOT_VERSION = 1;
const PROGRESS_FIELDS = [
  ["dj", "境界"], ["jy", "修为"], ["rw", "已完成任务"], ["rwa", "当前任务"],
  ["ls", "灵石"], ["yj", "耀金"], ["jq", "已完成剧情"], ["jqa", "剧情目标"],
  ["tdqw", "筑基奇物"], ["tdqw2", "元婴洞天"], ["tdqw3", "化神天之髓"],
  ["tdqw4", "合道天地之魄"], ["gf", "功法"], ["day", "修道天数"], ["uuid", "玩家编号"],
];
const ACTION_ENUM = "gold:bugshuju_action";
const SEE_MODE_ENUM = "gold:bugsee_mode";
const PLAYER_PARAMETER = { name: "player", type: CustomCommandParamType.PlayerSelector };

/** @param {Player} player */
function readCurrentProgress(player) {
  /** @type {Record<string, number>} */
  const scores = {};
  for (const [objective] of PROGRESS_FIELDS) {
    const value = readScore(player, objective);
    if (value !== undefined) scores[objective] = value;
  }
  return scores;
}

/** @param {Player} player */
function saveProgress(player) {
  const scores = readCurrentProgress(player);
  if (Object.keys(scores).length === 0) throw new Error("没有可保存的玩家进度。");
  player.setDynamicProperty(SNAPSHOT_KEY, JSON.stringify({ version: SNAPSHOT_VERSION, scores }));
  return `已保存 ${player.name} 的玩家进度。`;
}

/** @param {Player} player */
function readSavedProgress(player) {
  const data = player.getDynamicProperty(SNAPSHOT_KEY);
  if (typeof data !== "string") throw new Error("该玩家没有已保存的快照。");

  const snapshot = JSON.parse(data);
  if (snapshot?.version !== SNAPSHOT_VERSION || !snapshot.scores
      || typeof snapshot.scores !== "object" || Array.isArray(snapshot.scores)) {
    throw new Error("快照格式无效。");
  }

  /** @type {Record<string, number>} */
  const scores = {};
  for (const [name] of PROGRESS_FIELDS) {
    const value = snapshot.scores[name];
    if (value === undefined) continue;
    if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) {
      throw new Error(`快照里的 ${name} 分数无效。`);
    }
    scores[name] = value;
  }
  if (Object.keys(scores).length === 0) throw new Error("快照里没有已保存的玩家进度。");
  return scores;
}

/** @param {Player} player */
function restoreProgress(player) {
  const updates = Object.entries(readSavedProgress(player)).map(([name, value]) => {
    const objective = world.scoreboard.getObjective(name);
    if (!objective) throw new Error(`计分板缺少 ${name}，请先初始化计分板。`);
    return { objective, value, previous: objective.getScore(player) };
  });

  let applied = 0;
  try {
    for (const { objective, value } of updates) {
      objective.setScore(player, value);
      applied++;
    }
    player.addTag("属性校准");
  } catch (error) {
    let rollbackFailed = false;
    for (const { objective, previous } of updates.slice(0, applied).reverse()) {
      try {
        if (previous === undefined) objective.removeParticipant(player);
        else objective.setScore(player, previous);
      } catch {
        rollbackFailed = true;
      }
    }
    if (rollbackFailed) throw new Error("恢复中断，部分分数未能回滚。");
    throw error;
  }
  return `已恢复 ${player.name} 的玩家进度，并触发属性校准。`;
}

/** @param {Player} player @param {"cur" | "hold"} mode */
function viewProgress(player, mode) {
  const scores = mode === "hold" ? readSavedProgress(player) : readCurrentProgress(player);
  const title = mode === "hold" ? "已保存的快照（hold）" : "当前数据（cur）";
  const lines = PROGRESS_FIELDS.map(([name, label]) => `§7${label} (${name}) §f${scores[name] ?? "未记录"}`);
  return [`§a[Gold] §f${player.name} 的${title}`, ...lines].join("\n");
}

/** @param {Player} player */
function repairPlayer(player) {
  if (!world.scoreboard.getObjective("xqcd")) throw new Error("请先初始化计分板。");
  player.runCommand("function bughf");
  return `已为 ${player.name} 补发缺失的护照并触发属性校准。`;
}

/**
 * @param {CommandOrigin} origin
 * @param {Player[] | undefined} targets
 * @param {(player: Player) => string} action
 * @param {boolean} notifyTarget
 */
function runForPlayer(origin, targets, action, notifyTarget = true) {
  const entity = origin.sourceEntity;
  const caller = origin.sourceType === CustomCommandSource.Entity && entity?.typeId === "minecraft:player"
    ? /** @type {Player} */ (entity) : undefined;
  const fromConsole = origin.sourceType === CustomCommandSource.Server;
  if (!caller && !fromConsole) {
    return { status: CustomCommandStatus.Failure, message: "请从玩家聊天栏或服务器控制台执行。" };
  }
  if (targets && targets.length !== 1) {
    return { status: CustomCommandStatus.Failure, message: "请指定一名在线玩家。" };
  }
  const target = targets?.[0] ?? caller;
  if (!target) {
    return { status: CustomCommandStatus.Failure, message: "控制台必须指定一名在线玩家。" };
  }
  if (caller && caller.id !== target.id && caller.playerPermissionLevel !== PlayerPermissionLevel.Operator) {
    return { status: CustomCommandStatus.Failure, message: "只有管理员可以操作其他玩家。" };
  }

  system.run(() => {
    let message;
    try {
      if (!target.isValid) throw new Error("目标玩家已离线。");
      message = action(target);
      if (notifyTarget && caller?.id !== target.id) target.sendMessage(message);
    } catch (error) {
      message = `操作失败：${error instanceof Error ? error.message : String(error)}`;
    }
    if (caller?.isValid) caller.sendMessage(message);
    else console.warn(`[Gold] ${message}`);
  });
  return { status: CustomCommandStatus.Success };
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry }) => {
  customCommandRegistry.registerEnum(ACTION_ENUM, ["save", "load"]);
  customCommandRegistry.registerEnum(SEE_MODE_ENUM, ["cur", "hold"]);
  customCommandRegistry.registerCommand({
    name: "gold:bughf",
    description: "补发护照并校准玩家属性",
    permissionLevel: CommandPermissionLevel.Any,
    cheatsRequired: false,
    optionalParameters: [PLAYER_PARAMETER],
  }, (origin, targets) => runForPlayer(origin, targets, repairPlayer));

  customCommandRegistry.registerCommand({
    name: "gold:bugshuju",
    description: "保存或恢复玩家计分板进度",
    permissionLevel: CommandPermissionLevel.Any,
    cheatsRequired: false,
    mandatoryParameters: [{ name: ACTION_ENUM, type: CustomCommandParamType.Enum }],
    optionalParameters: [PLAYER_PARAMETER],
  }, (origin, action, targets) => runForPlayer(origin, targets, action === "save" ? saveProgress : restoreProgress));

  customCommandRegistry.registerCommand({
    name: "gold:bugsee",
    description: "查看玩家当前数据或已保存的快照",
    permissionLevel: CommandPermissionLevel.Admin,
    cheatsRequired: false,
    optionalParameters: [PLAYER_PARAMETER, { name: SEE_MODE_ENUM, type: CustomCommandParamType.Enum }],
  }, (origin, targets, mode = "cur") => runForPlayer(origin, targets, (player) => viewProgress(player, mode), false));
});
