import { ItemStack } from "@minecraft/server";

export const MAX_DROP_AMOUNT = 255;

/**
 * @param {import("@minecraft/server").Dimension} dimension
 * @param {import("@minecraft/server").Vector3} location
 * @param {import("@minecraft/server").ItemType} itemType
 * @param {number} amount
 */
export function spawnItemStacks(dimension, location, itemType, amount) {
  const { maxAmount } = new ItemStack(itemType);
  let dropped = 0;
  try {
    while (dropped < amount) {
      const size = Math.min(amount - dropped, maxAmount);
      dimension.spawnItem(new ItemStack(itemType, size), location);
      dropped += size;
    }
  } catch (error) {
    if (dropped === 0) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`已生成 ${dropped}/${amount} 个 ${itemType.id}。${reason}`);
  }
}
