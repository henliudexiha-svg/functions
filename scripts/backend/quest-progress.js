// 每次接取都使用独立计数。主线阶段用稳定字符串编号保存，避免插入阶段后读错检查点。
export function newRun(q) {
  return q.type === "main"
    ? { stage: q.stages[0].id, visited: [], exited: [], counts: [] }
    : { version: q.version, counts: [] };
}

export function migrate(old, sides) {
  const state = { runs: {}, claimed: [], completed: [], cooldowns: {}, variables: {}, hidden: [], paused: [] };
  if (!old) return state;
  // 旧版占位主线 1 已移除。保留历史，不让它跳过将来的正式主线 1。
  if (old.claimed?.includes(1)) state.legacyMain = true;
  for (const id of [101, 102]) {
    if (old.claimed?.includes(id)) {
      state.claimed.push(id);
      state.completed.push(id);
      continue;
    }
    if (!old.accepted?.includes(id) || !sides.has(id)) continue;
    const key = id === 101 ? "minecraft:zombie" : "name:千年僵尸";
    const n = Math.floor(Number(old.progress?.mobKills?.[key]));
    state.runs[id] = { version: 1, counts: [Number.isFinite(n) && n > 0 ? Math.min(id === 101 ? 10 : 1, n) : 0] };
  }
  return state;
}

export function currentMain(state, mains) {
  return mains.find(q => !state.claimed.includes(q.id));
}

export function finish(state, quest, now) {
  const id = quest.id;
  delete state.runs[id];
  state.hidden = state.hidden.filter(n => n !== id);
  if (!state.completed.includes(id)) state.completed.push(id);
  if (!quest.repeatable) state.claimed.push(id);
  else if (quest.cooldown) state.cooldowns[id] = now + quest.cooldown * 1000;
}

export function stageOf(q, run) {
  return q.stages.find(s => s.id === run.stage);
}

export function advance(q, run, stage, next = stage.next) {
  run.stage = next ?? q.stages[q.stages.indexOf(stage) + 1]?.id ?? "end";
  run.counts = [];
  delete run.entered;
  delete run.until;
}
