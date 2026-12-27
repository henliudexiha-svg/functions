import {
  abandonQuest, acceptQuest, claimQuestReward, continueQuest, getAcceptedQuests,
  getQuestOverview, questList, toggleTracking,
} from "../backend/quest-service.js";
import { formatQuestRewards, formatQuestType, objectiveLabel } from "../backend/quest-rules.js";
import { confirm, menu } from "./form-controls.js";

const labels = { locked: "§8未解锁", active: "§e进行中", available: "§b可接取", claimable: "§a★ 可领取", claimed: "§7已完成" };
const button = v => labels[v.status] + " §f" + v.quest.name + (v.status === "active" ? "\n§7" + v.summary : "");

async function story(player, q, stage) {
  if (stage.type === "dialogue") {
    for (const line of stage.text) {
      if (await menu(player, stage.speaker || q.name, line, ["继续"]) !== 0) return;
    }
  } else if (stage.type === "choice") {
    const choice = await menu(player, q.name, stage.text || "请做出选择", stage.options.map(o => o.text));
    if (choice === undefined) return;
    return continueQuest(player, q.id, { stage: stage.id, choice });
  } else if (!await confirm(player, "确认上交当前阶段所需物品？", "上交")) return;
  continueQuest(player, q.id, { stage: stage.id });
}

async function detail(player, v) {
  const q = v.quest;
  const body = [q.description, v.summary];
  if (q.repeatable) body.push("可重复接取 · 冷却 " + (q.cooldown ?? 0) + " 秒");
  if (v.rows) {
    for (const r of v.rows) body.push((r.done ? "§a✔ " : "§7○ ") + r.text);
  } else if (q.type === "side") {
    body.push(q.mode === "any" ? "任一目标" : "全部目标");
    for (const o of q.objectives) body.push(objectiveLabel(o) + " " + (o.operator || "×") + " " + o.target);
  }
  body.push("§e奖励：" + formatQuestRewards(q.rewards));
  const actions = [];
  if (v.status === "available") actions.push(["接取任务", () => acceptQuest(player, q.id, q.version)]);
  if (v.manual) actions.push([v.rows ? "上交物品" : "继续剧情", () => story(player, q, v.stage)]);
  if (v.done) actions.push([v.submit?.size ? "上交物品并领奖" : "领取奖励", () => claimQuestReward(player, q.id)]);
  if (v.tracked !== undefined) {
    actions.push([v.tracked ? "取消 HUD 追踪" : "开启 HUD 追踪", () => toggleTracking(player, q.id)]);
    if (q.type === "side") actions.push(["放弃任务", async () => {
      if (await confirm(player, "清除本次进度，停止自动接取，直到你手动重接。", "放弃")) abandonQuest(player, q.id);
    }]);
  }
  const i = await menu(player, formatQuestType(q) + " · " + q.name, body.join("\n"), actions.map(a => a[0]));
  if (i !== undefined) await actions[i][1]();
}

function rows(player, section) {
  if (section === 0) return getAcceptedQuests(player);
  if (section === 1) return questList(player, "main");
  const sides = questList(player, "side");
  if (section === 2) return sides.filter(v => v.quest.published || v.tracked !== undefined);
  return [...questList(player, "main"), ...sides].filter(v => v.completed);
}

const sections = ["当前任务", "主线任务", "支线任务", "已完成任务"];
async function browse(player, section) {
  const key = section === 1 ? "chapterName" : "category";
  let group;
  if (section === 1 || section === 2) {
    const groups = [...new Set(rows(player, section).map(v => v.quest[key]))];
    if (groups.length) {
      const i = await menu(player, sections[section], "选择分类", ["全部", ...groups]);
      if (i === undefined) return;
      group = groups[i - 1];
    }
  }
  while (player.isValid) {
    const list = rows(player, section).filter(v => !group || v.quest[key] === group);
    const i = await menu(player, group || sections[section], list.length ? "选择任务查看详情" : "暂无任务", list.map(button));
    if (i === undefined) return;
    await detail(player, list[i]);
  }
}

export async function openQuestMenu(player) {
  while (player.isValid) {
    const o = getQuestOverview(player);
    const body = [
      o.current ? "§6" + o.current.chapterName + " · " + o.current.name : o.mainCount ? "主线已全部完成" : "暂无主线",
      "主线进度 " + o.mainDone + "/" + o.mainCount, "进行中 " + o.acceptedCount + " · 可领奖 " + o.claimableCount,
      "已完成一次性任务 " + o.claimedCount,
    ];
    const i = await menu(player, "任务中心", body.join("\n"), sections);
    if (i === undefined) return;
    await browse(player, i);
  }
}
