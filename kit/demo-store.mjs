// The demo desks' store: one copy of the sample invoices per visitor, kept in a small cache.
// A cache can forget, which only puts a sample invoice back on hold. A real desk needs a
// database whose update() is one transaction.
import { moveDate, splitNumber } from "./demo.mjs";
import { MemoryStore } from "./store.mjs";

const MONTH = 30 * 86400;

export class DemoStore {
  /** :param cache: get(key) and set(key, value, {ttl}) in seconds. */
  constructor(name, invoices, orders, cache, clock = Date.now) {
    Object.assign(this, { name, orders, cache, clock, queue: new Map() });
    this.invoices = new Map(invoices.map((i) => [i.number.toUpperCase(), i]));
  }

  async load(copy) {
    return (copy && (await this.cache.get(`${this.name}:copy:${copy}`))) || { invoices: {}, spent: {} };
  }

  /** The sample invoice with this copy's number and dates, before any correction. */
  sample({ base, copy }, number) {
    const i = this.invoices.get(base);
    if (!i) return null;
    const move = (d) => moveDate(d, copy, this.clock());
    return { ...i, number, receivedOn: move(i.receivedOn), approvedOn: move(i.approvedOn), paidOn: move(i.paidOn) };
  }

  async get(number) {
    const at = splitNumber(number);
    return (await this.load(at.copy)).invoices[number] || this.sample(at, number);
  }

  async misses(number) {
    return (await this.cache.get(`${this.name}:miss:${number}`)) || [];
  }

  async addMiss(number, at, keepAfter) {
    const list = (await this.misses(number)).filter((t) => t > keepAfter);
    await this.cache.set(`${this.name}:miss:${number}`, [...list, at], { ttl: 1800 });
  }

  /** Corrections to one copy run one after another. */
  update(number, change) {
    const at = splitNumber(number);
    if (!at.copy) return { ok: false, reason: "This sample invoice is shared, so it can't be changed. Open Unstuck to get your own copy." };
    const run = async () => {
      const saved = await this.load(at.copy);
      const orders = this.orders.map((o) => ({ ...o, remainingMinor: o.remainingMinor - (saved.spent[o.number] || 0) }));
      const mine = new MemoryStore([saved.invoices[number] || this.sample(at, number)], orders);
      const before = await mine.get(number), result = await mine.update(number, change), after = await mine.get(number);
      if (after !== before) {
        const spent = Object.fromEntries(orders.map((o, k) => [o.number, this.orders[k].remainingMinor - o.remainingMinor]).filter(([, n]) => n));
        await this.cache.set(`${this.name}:copy:${at.copy}`, { invoices: { ...saved.invoices, [number]: after }, spent }, { ttl: MONTH });
      }
      return result;
    };
    const turn = (this.queue.get(at.copy) || Promise.resolve()).then(run, run);
    this.queue.set(at.copy, turn);
    const clear = () => this.queue.get(at.copy) === turn && this.queue.delete(at.copy);
    turn.then(clear, clear);
    return turn;
  }
}

/** The same cache in memory, for running the demo on one computer. */
export class MemoryCache {
  constructor() { this.data = new Map(); }
  async get(key) { return structuredClone(this.data.get(key)); }
  async set(key, value) { this.data.set(key, structuredClone(value)); }
}
