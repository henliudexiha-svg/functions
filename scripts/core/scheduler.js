import { system } from "@minecraft/server";

/**
 * 统一后端调度器。
 * 替代散落各处的 runInterval 与 tick.json 轮询，集中管理生命周期和异常隔离。
 */
class Scheduler {
  constructor() {
    /** @type {Array<{ name: string, interval: number, offset: number, fn: () => void }>} */
    this._tasks = [];
    this._started = false;
  }

  /**
   * 注册周期任务。
   * @param {string} name
   * @param {number} interval 间隔 tick 数（>=1）
   * @param {() => void} fn
   * @param {number} [offset] 相位偏移，用于错峰执行
   */
  every(name, interval, fn, offset = 0) {
    this._tasks.push({ name, interval: Math.max(1, Math.floor(interval)), offset, fn });
  }

  /** 启动统一调度主循环。 */
  start() {
    if (this._started) return;
    this._started = true;
    system.runInterval(() => {
      const tick = system.currentTick;
      for (const task of this._tasks) {
        if ((tick + task.offset) % task.interval !== 0) continue;
        try {
          task.fn();
        } catch (error) {
          console.warn(`[Gold Scheduler] 任务 ${task.name} 执行异常: ${error}`);
        }
      }
    }, 1);
  }
}

export const scheduler = new Scheduler();
