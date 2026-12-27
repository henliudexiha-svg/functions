import { system } from "@minecraft/server";
import { initCraftBook } from "./crafting-book.js";
import { initCraftingView } from "./crafting-view.js";
import { formatQuestRewards, formatQuestType } from "../backend/quest-rules.js";
import { eventBus } from "../core/event-bus.js";
import { renderTemplate } from "../core/template.js";
import { formatRecovery, pushHurtBar, pushTransientHint } from "./hud-manager.js";

/**
 * 前端反馈与演出渲染器（完全订阅后端事件，模板化输出消息/飘字/音效/粒子/震屏）。
 */

const MESSAGES = Object.freeze({
  deathBroadcast: "{{majorName}} §r§f{{name}}，凡修道 {{days}} 载{{#if treasure}}，以奇物 {{treasure}} 成就道基{{/if}}{{#if technique}}，以 {{technique}} 成就金丹{{/if}}，{{cause}}，如今身死道消，还道于天！",
  newDay: "§l[§6玄黄日报§r§l]§r 新的一天开始了，今天是§a§l{{day}}§r天--{{weatherLabel}}{{#if desc}}§r,{{desc}}{{/if}}",
  consumed: "你食用了 §r§f§l{{name}}§r{{#if heal}} §4♥§f +{{heal}}{{/if}}",
  attrChanged: "[属性变化] {{color}}{{label}}§r 变为{{value}}",
  questAccepted: "§b[任务] 已接受{{questType}}【{{name}}】，可在任务进度面板查看进度。",
  questClaimed: "§a§l[任务] 完成{{questType}}【{{name}}】！奖励：§e{{rewards}}",
  questUnlocked: "§6[任务] 新的主线任务已解锁：§f【{{name}}】§7，可在主菜单·任务系统中查看。",
});

const TRIAL_GRADE_MESSAGES = Object.freeze({
  perfect: "§a§l全是灵力沸腾，完美减伤！",
  good: "§e气沉丹田，减伤！",
  bad: "§4灵力虚浮，走火入魔！",
});

/**
 * 收益飘字合并：同一结算时刻的多条收益（修为/灵石/耀金/瘴气）累积后
 * 合并为多行标题一次显示，避免后到的 setTitle 覆盖先到的。
 * @type {Map<string, string[]>}
 */
const pendingGainLines = new Map();

/** @param {import("@minecraft/server").Player} player @param {string} line */
function pushGainTitle(player, line) {
  if (!player?.isValid) return;
  const lines = pendingGainLines.get(player.id);
  if (lines) {
    lines.push(line);
    return;
  }
  pendingGainLines.set(player.id, [line]);
  const playerId = player.id;
  system.runTimeout(() => {
    const buffered = pendingGainLines.get(playerId);
    pendingGainLines.delete(playerId);
    if (!buffered?.length || !player.isValid) return;
    player.onScreenDisplay.setTitle(`\n\n\n\n                ${buffered.join("\n                ")}`);
  }, 2);
}

/** 注册所有前端事件订阅 */
export function initFeedbackRenderer() {
  initCraftingView(pushTransientHint);
  initCraftBook();
  eventBus.on("ui:notice", ({ player, text }) => {
    if (player?.isValid) player.sendMessage(text);
  });

  eventBus.on("ui:actionBarHint", ({ player, text }) => {
    if (!player?.isValid) return;
    pushTransientHint(player.id, text);
    player.onScreenDisplay.setActionBar(text);
  });

  eventBus.on("player:attributesChanged", ({ player, changes }) => {
    if (!player?.isValid || !changes.length) return;
    const text = changes.map((c) => renderTemplate(MESSAGES.attrChanged, c)).join("\n");
    player.sendMessage(text);
  });

  eventBus.on("combat:hit", ({ attacker, damage, critical, jump, hits, targetHp, targetMax }) => {
    if (!attacker?.isValid) return;
    const color = critical ? "§4" : jump ? "§6" : "§f";
    const weight = critical && jump ? "§l" : "";
    const title = hits > 0 ? `              ${color}${weight}${damage}` : "Miss";
    let subtitle = " ";
    if (hits === 1) subtitle = `            ＨＰ:${targetHp}${targetMax > 0 ? `/${targetMax}` : ""}`;
    if (hits > 1) subtitle = `            命中 ${hits} 个目标`;
    attacker.onScreenDisplay.setTitle(title, { subtitle, fadeInDuration: 0, stayDuration: 12, fadeOutDuration: 6 });
    if (hits === 1) pushHurtBar(attacker, targetHp, targetMax);
  });

  eventBus.on("combat:skillCast", ({ player, skill, direction }) => {
    if (!player?.isValid) return;
    const dim = player.dimension;
    const loc = player.location;
    if (skill.cameraShake) {
      try {
        player.runCommand(skill.cameraShake);
      } catch {
        // 忽略权限限制
      }
    }
    const listeners = skill.sound.radius > 0
      ? dim.getPlayers({ location: loc, maxDistance: skill.sound.radius })
      : [player];
    for (const listener of listeners) {
      listener.playSound(skill.sound.id, { location: loc, volume: skill.sound.volume, pitch: skill.sound.pitch });
    }
    if (skill.sound.extraCommand) {
      try {
        player.runCommand(skill.sound.extraCommand);
      } catch {
        // 忽略
      }
    }
    if (skill.mode === "arc") {
      const origin = { x: loc.x, y: loc.y + 1, z: loc.z };
      const radius = skill.arcRadius ?? 3;
      for (let deg = -45; deg <= 45; deg += 15) {
        const rad = (deg * Math.PI) / 180;
        const arcDir = {
          x: direction.x * Math.cos(rad) - direction.z * Math.sin(rad),
          y: direction.y,
          z: direction.x * Math.sin(rad) + direction.z * Math.cos(rad),
        };
        const pos = { x: origin.x + arcDir.x * radius, y: origin.y + arcDir.y * radius, z: origin.z + arcDir.z * radius };
        if (!dim.isChunkLoaded(pos) || dim.getBlockFromRay(origin, arcDir, { maxDistance: radius })) continue;
        dim.spawnParticle(skill.particle, pos);
      }
    }
  });

  eventBus.on("player:defeated", ({ player, realm, days, treasureLabel, techniqueLabel, cause, wasInTrial, audience }) => {
    const msg = renderTemplate(MESSAGES.deathBroadcast, {
      majorName: realm.majorName,
      name: player.name,
      days,
      treasure: treasureLabel,
      technique: techniqueLabel,
      cause,
    });
    for (const viewer of audience) {
      if (viewer?.isValid) viewer.sendMessage(msg);
    }
    if (wasInTrial && player?.isValid) {
      player.sendMessage("§4突破失败，请下次做好准备再来");
    }
  });

  eventBus.on("cultivation:breakthrough", ({ player, realm, treasureLabel, audience }) => {
    if (player?.isValid) {
      player.playSound("random.levelup", { location: player.location, volume: 1, pitch: 0.2 });
    }
    if (realm.breakthroughTemplate) {
      const text = renderTemplate(realm.breakthroughTemplate, {
        player: player.name,
        treasure: treasureLabel,
      });
      for (const viewer of audience) {
        if (viewer?.isValid) viewer.sendMessage(text);
      }
    }
  });

  eventBus.on("trial:judged", ({ player, grade }) => {
    const msg = TRIAL_GRADE_MESSAGES[grade];
    if (msg && player?.isValid) player.sendMessage(msg);
  });

  eventBus.on("cultivation:expGained", ({ player, amount }) => {
    pushGainTitle(player, `§e§l修为+${amount}`);
  });

  eventBus.on("cultivation:miasmaCleansed", ({ player, amount }) => {
    if (!player?.isValid) return;
    pushGainTitle(player, `§e§l瘴气-${amount}`);
    player.playSound("item.trident.thunder", { location: player.location, volume: 2, pitch: 2 });
  });

  eventBus.on("player:currencyChanged", ({ player, currency, amount }) => {
    if (!player?.isValid || amount <= 0) return;
    const label = currency === "spiritStone" ? "§b§l灵石+" : "§e§l耀金+";
    pushGainTitle(player, `${label}${amount}`);
    if (currency === "gold") player.playSound("item.trident.thunder", { location: player.location, volume: 2, pitch: 2 });
  });

  eventBus.on("item:consumed", ({ player, spec, recovery }) => {
    if (!player?.isValid) return;
    const message = renderTemplate(MESSAGES.consumed, {
      name: spec.name,
      heal: (spec.hp ?? 0) > 0 ? spec.hp : "",
    });
    const timed = formatRecovery(recovery);
    player.sendMessage(timed ? message + "\n" + timed : message);
  });

  eventBus.on("technique:learningStarted", ({ player, technique }) => {
    if (!player?.isValid) return;
    player.sendMessage(`§a[功法] 开始领悟 ${technique.tier}功法【${technique.name}】§r，需 ${technique.duration} 秒。`);
  });

  eventBus.on("technique:learned", ({ player, technique }) => {
    if (!player?.isValid) return;
    player.playSound("random.totem", { location: player.location, volume: 1, pitch: 1 });
    player.dimension.spawnParticle("minecraft:totem_particle", player.location);
    player.sendMessage(`§a§l[功法] 你已彻底领悟【${technique.name}】！`);
  });

  eventBus.on("technique:abandoned", ({ player, technique }) => {
    if (!player?.isValid) return;
    player.sendMessage(`§e[功法] 已散去功法${technique ? `【${technique.name}】` : ""}。`);
  });

  eventBus.on("shop:bought", ({ player, entry }) => {
    if (!player?.isValid) return;
    player.onScreenDisplay.setTitle("§a§l购买成功");
    player.sendMessage(`§a[商店] 购买了 ${entry.name}`);
  });

  eventBus.on("shop:buyFailed", ({ player }) => {
    if (!player?.isValid) return;
    player.onScreenDisplay.setTitle("§4§l购买失败");
    player.playSound("mob.villager.no", { location: player.location, volume: 1, pitch: 1.2 });
  });

  eventBus.on("quest:accepted", ({ player, quest }) => {
    if (!player?.isValid) return;
    player.sendMessage(renderTemplate(MESSAGES.questAccepted, {
      questType: formatQuestType(quest),
      name: quest.name,
    }));
  });

  eventBus.on("quest:claimed", ({ player, quest, rewards }) => {
    if (!player?.isValid) return;
    player.playSound("random.levelup", { location: player.location, volume: 1, pitch: 1.2 });
    player.sendMessage(renderTemplate(MESSAGES.questClaimed, {
      questType: formatQuestType(quest),
      name: quest.name,
      rewards: formatQuestRewards(rewards),
    }));
  });

  eventBus.on("quest:unlocked", ({ player, quest }) => {
    if (!player?.isValid) return;
    player.sendMessage(renderTemplate(MESSAGES.questUnlocked, { name: quest.name }));
  });

  eventBus.on("world:newDay", ({ day, weather, audience }) => {
    const msg = renderTemplate(MESSAGES.newDay, {
      day,
      weatherLabel: weather.label,
      desc: weather.description ?? "",
    });
    for (const viewer of audience) {
      if (viewer?.isValid) viewer.sendMessage(msg);
    }
  });

  eventBus.on("world:nightStarted", ({ audience }) => {
    for (const viewer of audience) {
      if (viewer?.isValid) viewer.sendMessage("§l[§6玄黄晚报§r§l]§r 夜晚开始了");
    }
  });

  eventBus.on("world:mineRefreshed", ({ audience }) => {
    for (const viewer of audience) {
      if (viewer?.isValid) viewer.sendMessage("§l[§6矿场§r§l]: §r矿场已更新");
    }
  });
}
