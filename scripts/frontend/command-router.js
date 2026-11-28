import {
  CommandPermissionLevel, CustomCommandSource, CustomCommandStatus,
  PlayerPermissionLevel, system,
} from "@minecraft/server";
import { runFormSession } from "./form-engine.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").CustomCommandOrigin} CommandOrigin */

/**
 * 仅允许玩家在聊天栏执行的表单/交互命令包装器。
 * @param {CommandOrigin} origin
 * @param {string} scopeLabel
 * @param {boolean} requireOp
 * @param {(player: Player) => Promise<void> | void} action
 */
export function runPlayerCommand(origin, scopeLabel, requireOp, action) {
  const entity = origin.sourceEntity;
  if (origin.sourceType !== CustomCommandSource.Entity || entity?.typeId !== "minecraft:player") {
    return { status: CustomCommandStatus.Failure, message: "请在游戏内从玩家聊天栏执行。" };
  }
  const player = /** @type {Player} */ (entity);
  if (requireOp && player.playerPermissionLevel !== PlayerPermissionLevel.Operator) {
    return { status: CustomCommandStatus.Failure, message: "只有管理员可以执行此操作。" };
  }
  runFormSession(player, scopeLabel, () => action(player));
  return { status: CustomCommandStatus.Success };
}

/**
 * 支持指定单个目标玩家（或控制台指定）的通用管理命令包装器。
 * @param {CommandOrigin} origin
 * @param {Player[] | undefined} targets
 * @param {(player: Player) => string} action
 * @param {boolean} [notifyTarget]
 */
export function runTargetCommand(origin, targets, action, notifyTarget = true) {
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
    else console.warn(`[Gold Command] ${message}`);
  });
  return { status: CustomCommandStatus.Success };
}

export { CommandPermissionLevel };
