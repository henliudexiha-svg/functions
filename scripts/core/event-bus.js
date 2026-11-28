/**
 * 强类型轻量事件总线，用于后端领域服务与前端表现层解耦通信。
 * 后端只 emit 结构化领域事件，前端订阅并渲染 HUD/播报/特效。
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<(payload: any) => void>>} */
    this._listeners = new Map();
  }

  /**
   * @param {string} event
   * @param {(payload: any) => void} handler
   * @returns {() => void} 取消订阅函数
   */
  on(event, handler) {
    let set = this._listeners.get(event);
    if (!set) {
      set = new Set();
      this._listeners.set(event, set);
    }
    set.add(handler);
    return () => set.delete(handler);
  }

  /**
   * @param {string} event
   * @param {any} payload
   */
  emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(payload);
      } catch (error) {
        console.warn(`[Gold EventBus] 事件 ${event} 处理异常: ${error}`);
      }
    }
  }
}

export const eventBus = new EventBus();
