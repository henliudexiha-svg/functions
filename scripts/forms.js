import { system } from "@minecraft/server";
import { FormCancelationReason } from "@minecraft/server-ui";

/** @template {import("@minecraft/server-ui").FormResponse} Response
 * @param {import("@minecraft/server").Player} player
 * @param {{show: (player: import("@minecraft/server").Player) => Promise<Response>}} form
 */
export async function showForm(player, form) {
  for (let attempt = 0; player.isValid; attempt++) {
    const result = await form.show(player);
    if (result.cancelationReason !== FormCancelationReason.UserBusy) return result;
    if (attempt === 9) throw new Error("请关闭聊天栏或其他界面后重试。");
    await system.waitTicks(5);
  }
  return undefined;
}
