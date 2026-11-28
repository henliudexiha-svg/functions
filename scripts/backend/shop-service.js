import { ItemStack, ItemTypes } from "@minecraft/server";
import { eventBus } from "../core/event-bus.js";
import { SHOP_BUY_ITEMS, SHOP_SELL_ITEMS } from "../data/shop.js";
import { grantCurrency } from "./cultivation-service.js";
import { getProfile, saveProfile } from "./player-state.js";

/**
 * 统一商店购买与回收服务（替代 sdgm.mcfunction + cs.mcfunction）。
 */

/**
 * 购买指定编号商品。
 * @param {import("@minecraft/server").Player} player
 * @param {number} buyId
 */
export function buyShopItem(player, buyId) {
  const entry = SHOP_BUY_ITEMS.find((e) => e.id === buyId);
  if (!entry) return false;
  const profile = getProfile(player);
  if (profile[entry.currency] < entry.price) {
    eventBus.emit("shop:buyFailed", { player, entry });
    return false;
  }
  const itemType = ItemTypes.get(entry.item);
  if (!itemType) return false;
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return false;

  profile[entry.currency] -= entry.price;
  saveProfile(player, profile);
  inv.addItem(new ItemStack(itemType, 1));
  eventBus.emit("shop:bought", { player, entry });
  return true;
}

/**
 * 出售指定编号物品（最多 1 个）。
 * @param {import("@minecraft/server").Player} player
 * @param {number} sellId
 */
export function sellShopItem(player, sellId) {
  const entry = SHOP_SELL_ITEMS.find((e) => e.id === sellId);
  if (!entry) return false;
  try {
    const cmd = `clear @s ${entry.item} ${entry.data ?? 0} 1`;
    if (!player.runCommand(cmd).successCount) return false;
  } catch {
    return false;
  }
  grantCurrency(player, entry.currency, entry.price);
  eventBus.emit("shop:sold", { player, entry, count: 1 });
  return true;
}

/**
 * 一键出售背包中所有可回收物品。
 * @param {import("@minecraft/server").Player} player
 */
export function sellAllShopItems(player) {
  let totalStone = 0;
  let totalGold = 0;
  let soldCount = 0;
  for (const entry of SHOP_SELL_ITEMS) {
    while (true) {
      try {
        const res = player.runCommand(`clear @s ${entry.item} ${entry.data ?? 0} 1`);
        if (!res.successCount) break;
      } catch {
        break;
      }
      soldCount++;
      if (entry.currency === "spiritStone") totalStone += entry.price;
      else totalGold += entry.price;
    }
  }
  if (totalStone > 0) grantCurrency(player, "spiritStone", totalStone);
  if (totalGold > 0) grantCurrency(player, "gold", totalGold);
  eventBus.emit("ui:notice", {
    player,
    text: soldCount > 0
      ? `§a[回收] 共出售 ${soldCount} 件物品，获得 灵石+${totalStone}${totalGold > 0 ? ` 耀金+${totalGold}` : ""}。`
      : "§7[回收] 背包中没有可出售的物品。",
  });
  return soldCount;
}
