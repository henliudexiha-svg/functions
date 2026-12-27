// 模拟同一个世界中命令和 SAPI 共用的计分板。
export function createScoreboard() {
  const boards = new Map();
  const key = p => typeof p === "string" ? p : p.id;
  return {
    getObjective: id => boards.get(id),
    addObjective(id) {
      if (boards.has(id)) throw new Error("重复创建 " + id);
      const scores = new Map();
      const board = {
        isValid: true,
        getScore: p => scores.get(key(p)),
        setScore(p, n) {
          if (n !== (n | 0)) throw new Error("非整数分数");
          scores.set(key(p), n);
        },
      };
      boards.set(id, board);
      return board;
    },
  };
}
