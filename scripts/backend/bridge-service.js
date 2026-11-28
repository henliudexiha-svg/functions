import { system } from "@minecraft/server";
import { clearStoryArrows, defeatPlayer, strikePlayerWithStorm } from "./combat-service.js";
import { grantCultivation, grantCurrency, requestBreakthrough } from "./cultivation-service.js";
import { saveArmorSpec, saveWeaponSpec } from "./equipment-service.js";
import { getProfile, resetProfile, saveProfile } from "./player-state.js";
import { buyShopItem, sellAllShopItems, sellShopItem } from "./shop-service.js";
import { startLearningTechnique } from "./technique-service.js";

/**
 * 外部 MCFunction / 剧情命令兼容网关。
 * 所有历史地图/剧情只需通过 `scriptevent gold:<action> <payload>` 调用 SAPI 后端。
 */
export function initBridgeService() {
  system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity }) => {
    if (id === "gold:clear_story_arrows") {
      clearStoryArrows();
      return;
    }

    const player = sourceEntity?.isValid && sourceEntity.typeId === "minecraft:player"
      ? /** @type {import("@minecraft/server").Player} */ (sourceEntity)
      : undefined;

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
        break;
      case "gold:set_hud": {
        const profile = getProfile(player);
        if (["none", "personal", "combat", "status"].includes(message)) {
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
