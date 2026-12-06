/**
 * 通用数据驱动注册表。
 * 支持内置定义、运行时动态注册（DynamicProperty / 物品自定义组件）、冻结只读与查询。
 * @template K
 * @template V
 */
export class DataRegistry {
  /**
   * @param {string} name
   * @param {(raw: any) => V} [validator]
   */
  constructor(name, validator = (v) => v) {
    this.name = name;
    this._validator = validator;
    /** @type {Map<K, V>} */
    this._items = new Map();
    /** @type {Map<K, V>} */
    this._builtIns = new Map();
  }

  /**
   * 注册内置条目（不可被动态覆盖）。
   * @param {K} key
   * @param {any} raw
   * @returns {V}
   */
  registerBuiltIn(key, raw) {
    const value = Object.freeze(this._validator(raw));
    this._builtIns.set(key, value);
    this._items.set(key, value);
    return value;
  }

  /**
   * 注册或更新自定义条目。
   * @param {K} key
   * @param {any} raw
   * @param {{ allowOverrideBuiltIn?: boolean }} [options]
   * @returns {V}
   */
  register(key, raw, options = {}) {
    if (this._builtIns.has(key) && !options.allowOverrideBuiltIn) {
      throw new Error(`[${this.name}] 键 ${String(key)} 已被内置条目占用。`);
    }
    const value = Object.freeze(this._validator(raw));
    this._items.set(key, value);
    return value;
  }

  /** @param {K} key */
  get(key) {
    return this._items.get(key);
  }

  /** @param {K} key */
  has(key) {
    return this._items.has(key);
  }

  /** @param {K} key */
  isBuiltIn(key) {
    return this._builtIns.has(key);
  }

  /** @param {K} key */
  getBuiltIn(key) {
    return this._builtIns.get(key);
  }

  /** @param {K} key */
  delete(key) {
    return this._items.delete(key);
  }

  /** @returns {V[]} */
  values() {
    return Array.from(this._items.values());
  }

  /** @returns {[K, V][]} */
  entries() {
    return Array.from(this._items.entries());
  }
}
