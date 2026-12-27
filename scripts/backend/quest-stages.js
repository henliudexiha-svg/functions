import { eventBus } from "../core/event-bus.js";
import { advance, stageOf } from "./quest-progress.js";
import { evaluate } from "./quest-rules.js";
import { checkRewards, context, execute, grantRewards, withSubmission } from "./quest-rewards.js";

export function stageView(q, run, ctx) {
  const stage = stageOf(q, run);
  if (!stage) {
    const done = run.stage === "end";
    return { done, summary: done ? "已完成" : "阶段缺失，请联系管理员" };
  }
  const progress = stage.objectives && evaluate(stage, ctx, run.counts);
  const seconds = Math.max(0, Math.ceil(((run.until ?? Date.now()) - Date.now()) / 1000));
  const hint = stage.type === "delay" ? "等待 " + seconds + " 秒" :
    stage.type === "choice" ? "选择剧情" : stage.type === "dialogue" ? "阅读对话" : "剧情推进中";
  return { ...progress, stage, summary: [stage.description, progress?.summary ?? hint].filter(Boolean).join(" · "),
    done: false, manual: Boolean(run.entered && (["choice", "dialogue"].includes(stage.type)
      || (progress?.done && progress.submit.size))) };
}

// 连续自动阶段一次最多处理 32 步，对话和上交物品等玩家确认。
// 进入和退出动作先记下检查点，回到同一阶段不会重复发奖或执行命令。
export function driveStory(player, state, q, save, input) {
  const run = state.runs[q.id];
  const seen = new Set();
  while (run.stage !== "end" && seen.size < 32) {
    const s = stageOf(q, run);
    if (!s || seen.has(s.id)) return;
    seen.add(s.id);
    if (!run.entered) {
      const first = !run.visited.includes(s.id);
      if (first && s.type === "reward") checkRewards(s.rewards);
      run.entered = true;
      if (s.type === "delay") run.until = Date.now() + s.seconds * 1000;
      if (first) run.visited.push(s.id);
      Object.assign(state.variables, s.set);
      save();
      if (first) {
        execute(player, s.onEnter);
        if (s.type === "command" || s.type === "battle") execute(player, s.commands);
        if (s.type === "reward") grantRewards(player, s.rewards);
      }
      if (s.type === "choice" || s.type === "dialogue") {
        eventBus.emit("ui:notice", { player, text: "§6[主线] " + q.name + " · 请在任务中心继续剧情" });
      }
    }
    let next = s.next, submit;
    const ctx = context(player, state);
    if (s.type === "delay" && Date.now() < run.until) return;
    if (s.type === "choice" || s.type === "dialogue") {
      if (input?.stage !== s.id) return;
      if (s.type === "choice") {
        const opt = s.options[input.choice];
        if (!opt) return;
        next = opt.next;
      }
    } else if (s.type === "condition") {
      if (!evaluate({ objectives: [s.condition] }, ctx).done) {
        next = s.else;
        if (!next) return;
      }
    } else if (s.objectives) {
      const result = evaluate(s, ctx, run.counts);
      if (!result.done || (result.submit.size && input?.stage !== s.id)) return;
      submit = result.submit;
    }
    input = undefined;
    const firstExit = !run.exited.includes(s.id);
    withSubmission(player, submit, () => {
      if (firstExit) run.exited.push(s.id);
      advance(q, run, s, next);
      save();
    });
    if (firstExit) execute(player, s.onExit);
  }
}
