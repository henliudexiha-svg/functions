import { ItemTypes, PlayerPermissionLevel, ScriptEventSource, system } from "@minecraft/server";
import { clearStoryArrows, defeatPlayer, strikePlayerWithStorm } from "./combat-service.js";
import { grantCultivation, grantCurrency, requestBreakthrough } from "./cultivation-service.js";
import { saveArmorSpec, saveWeaponSpec } from "./equipment-service.js";
import { MAX_DROP_AMOUNT, spawnItemStacks } from "./item-drops.js";
import { getProfile, resetProfile, saveProfile } from "./player-state.js";
import { acceptQuest, claimQuestReward, recordQuestEvent, resetQuests } from "./quest-service.js";
import { buyShopItem, sellAllShopItems, sellShopItem } from "./shop-service.js";
import { startLearningTechnique } from "./technique-service.js";

/**
 * @param {string} message
 * @param {import("@minecraft/server").Player} player
 */
function dropItem(message, player) {
  const [itemId, amountText = "1", extra] = message.trim().split(/\s+/u);
  if (!itemId || extra !== undefined) {
    throw new Error("用法：/scriptevent gold:drop <物品ID> [数量]");
  }

  const amount = Number(amountText);
  if (!/^\d+$/u.test(amountText) || amount < 1 || amount > MAX_DROP_AMOUNT) {
    throw new Error(`数量必须是 1 到 ${MAX_DROP_AMOUNT} 的整数。`);
  }

  const itemType = ItemTypes.get(itemId.includes(":") ? itemId : `minecraft:${itemId}`);
  if (!itemType) throw new Error(`未知物品 ${itemId}。`);

  const { x, y, z } = player.location;
  spawnItemStacks(player.dimension, { x, y: y + 0.5, z }, itemType, amount);
  return `已生成 ${amount} 个 ${itemType.id} 掉落物。`;
}

/**
 * 外部 MCFunction / 剧情命令兼容网关。
 * 所有历史地图/剧情只需通过 `scriptevent gold:<action> <payload>` 调用 SAPI 后端。
 */
export function initBridgeService() {
  system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity, sourceBlock, sourceType }) => {
    if (id === "gold:clear_story_arrows") {
      clearStoryArrows();
      return;
    }

    const player = sourceEntity?.isValid && sourceEntity.typeId === "minecraft:player"
      ? /** @type {import("@minecraft/server").Player} */ (sourceEntity)
      : undefined;

    if (id === "gold:drop") {
      try {
        if (sourceType !== ScriptEventSource.Entity || sourceBlock
            || player?.playerPermissionLevel !== PlayerPermissionLevel.Operator) {
          throw new Error("只有 OP 玩家可以在游戏聊天栏执行此命令。");
        }
        player.sendMessage(dropItem(message, player));
      } catch (error) {
        const reply = `生成掉落物失败：${error instanceof Error ? error.message : String(error)}`;
        if (player) player.sendMessage(reply);
        else console.warn(`[Gold Bridge] ${reply}`);
      }
      return;
    }

    if (id === "gold:register_weapon" || id === "gold:register_armor") {
      let reply;
      try {
        const def = JSON.parse(message);
        const saved = id === "gold:register_armor" ? saveArmorSpec(def) : saveWeaponSpec(def);
        reply = `已注册${id === "gold:register_armor" ? "防具" : "武器"} ${saved.name}（${saved.item}）。`;
      } catch (error) {
        reply = `注册装备失败：${error instanceof Error ? error.message : String(error)}`;
      }
      if (player) player.sendMessage(reply);
      else console.warn(`[Gold Bridge] ${reply}`);
      return;
    }

    if (!player) return;

    switch (id) {
      case "gold:death":
        defeatPlayer(player, message || "遭受致命伤害");
        break;
      case "gold:breakthrough":
        requestBreakthrough(player);
        break;
      case "gold:storm_strike":
        strikePlayerWithStorm(player);
        break;
      case "gold:grant_exp":
        grantCultivation(player, Number(message) || 0);
        break;
      case "gold:grant_ls":
        grantCurrency(player, "spiritStone", Number(message) || 0);
        break;
      case "gold:grant_yj":
        grantCurrency(player, "gold", Number(message) || 0);
        break;
      case "gold:shop_buy":
        buyShopItem(player, Number(message) || 0);
        break;
      case "gold:shop_sell":
        if (message === "all") sellAllShopItems(player);
        else sellShopItem(player, Number(message) || 0);
        break;
      case "gold:gf_start":
        startLearningTechnique(player);
        break;
      case "gold:reset_player":
        resetProfile(player);
        resetQuests(player);
        break;
      case "gold:quest_event":
        recordQuestEvent(player, { kind: "event", event: message.trim() });
        break;
      case "gold:quest_claim":
        claimQuestReward(player, Number(message) || 0);
        break;
      case "gold:quest_accept":
        acceptQuest(player, Number(message) || 0);
        break;
      case "gold:set_hud": {
        const profile = getProfile(player);
        if (["none", "personal", "combat", "status", "quest"].includes(message)) {
          profile.hudMode = /** @type {any} */ (message);
          saveProfile(player, profile);
        }
        break;
      }
      default:
        break;
    }
  }, { namespaces: ["gold"] });
}
