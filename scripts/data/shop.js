/**
 * 商店购买与物品回收数据表（替代 sdgm.mcfunction + cs.mcfunction）。
 *
 * @typedef {{ id: number, item: string, name: string, price: number, currency: "spiritStone" | "gold" }} ShopBuyEntry
 * @typedef {{ id: number, item: string, data?: number, name: string, price: number, currency: "spiritStone" | "gold" }} ShopSellEntry
 */

/** @type {readonly ShopBuyEntry[]} */
export const SHOP_BUY_ITEMS = Object.freeze([
  { id: 1, item: "gold:hz_x", name: "基础灵符/护照凭证", price: 1, currency: "spiritStone" },
]);

/** @type {readonly ShopSellEntry[]} */
export const SHOP_SELL_ITEMS = Object.freeze([
  { id: 1, item: "gold:hz_x", name: "基础灵符", price: 1, currency: "spiritStone" },
  { id: 2, item: "minecraft:rabbit_foot", data: 0, name: "兔子脚", price: 2, currency: "spiritStone" },
  { id: 3, item: "minecraft:armadillo_scute", data: 0, name: "犰狳鳞甲", price: 3, currency: "spiritStone" },
  { id: 4, item: "minecraft:fermented_spider_eye", data: 0, name: "发酵蛛眼", price: 40, currency: "spiritStone" },
  { id: 5, item: "minecraft:phantom_membrane", data: 0, name: "幻翼膜", price: 100, currency: "spiritStone" },
  { id: 6, item: "minecraft:emerald", data: 1001, name: "高阶灵玉", price: 1000, currency: "spiritStone" },
  { id: 7, item: "minecraft:turtle_scute", data: 1001, name: "妖兽甲片", price: 70, currency: "spiritStone" },
  { id: 8, item: "minecraft:slime_ball", data: 1001, name: "灵液凝珠", price: 40, currency: "spiritStone" },
]);
