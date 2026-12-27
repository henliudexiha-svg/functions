import { makeOutput } from "./item-quality.js";

// 同种物品在同一份共用抽取。按成品数据判断兼容性，保存槽号和总数，发放时按上限拆栈。
export function planDrops(samples, result, types = [], codes = {}) {
  const counts = new Map(types.map((item, i) => {
    const byTier = new Map();
    for (let j = i; j < result.qualities.length; j += types.length) {
      const tier = result.qualities[j];
      byTier.set(tier, (byTier.get(tier) ?? 0) + 1);
    }
    return [item, byTier];
  }));
  const groups = [], outputs = [];
  function add(side, slot, item, n, code) {
    const output = code ? makeOutput(item, code, item.amount) : item;
    const index = item.maxAmount > 1 ? groups.findIndex((g, i) =>
      g.side === side && g.code === code && outputs[i].typeId === output.typeId && output.isStackableWith(outputs[i])) : -1;
    if (index >= 0) groups[index].amount += item.amount * n;
    else {
      outputs.push(output);
      groups.push({ side, slot, code, amount: item.amount * n });
    }
  }
  for (const side of ["success", "failure"]) {
    const count = side === "success" ? result.wins : result.losses;
    if (!count) continue;
    samples[side].forEach((item, slot) => {
      if (!item) return;
      const tiers = side === "success" && counts.get(item.typeId);
      if (!tiers) return add(side, slot, item, count);
      for (const [tier, n] of tiers) {
        const code = codes[slot]?.[tier];
        if (!code) throw new Error("产物缺少品质短码 " + item.typeId);
        add(side, slot, item, n, code);
      }
    });
  }
  return groups;
}

export function consume(container, slots, grid, count) {
  const changed = [];
  try {
    grid.forEach((need, i) => {
      if (!need) return;
      const left = slots[i].amount - need.amount * count;
      const stack = left ? slots[i].clone() : undefined;
      if (stack) stack.amount = left;
      changed.push(i);
      container.setItem(i, stack);
      if ((container.getItem(i)?.amount ?? 0) !== left) throw new Error("扣料核验失败 " + i);
    });
  } catch (error) {
    let restored = true;
    for (const i of changed) {
      try { container.setItem(i, slots[i]); } catch { restored = false; }
    }
    if (!restored) throw new Error("扣料回滚待核实 " + error);
    return String(error);
  }
}
