// Keeps corrections in one JSON file beside the spreadsheets, so they survive a restart.
// The spreadsheets are only read. Run one process per file.
import { readFile, rename, writeFile } from "node:fs/promises";
import { MemoryStore } from "./store.mjs";

export class FileStore extends MemoryStore {
  static async open(file, invoices, orders) {
    const store = new FileStore(invoices, orders);
    store.file = file;
    store.saved = JSON.parse(await readFile(file, "utf8").catch((e) => { if (e.code === "ENOENT") return "{}"; throw e; }));
    for (const [number, fixed] of Object.entries(store.saved)) {
      const now = store.invoices.get(number);
      // Once a newer export clears the hold or drops the invoice, the export wins.
      if (now?.hold) await MemoryStore.prototype.update.call(store, number, () => ({ invoice: { ...now, ...fixed } }));
    }
    return store;
  }

  /** One at a time: a correction is answered only after it is on disk. */
  update(number, change) {
    const run = async () => {
      const before = this.invoices.get(number), left = this.orders.map((o) => o.remainingMinor);
      const result = await super.update(number, change);
      const after = this.invoices.get(number);
      if (after === before) return result;
      const saved = { ...this.saved, [number]: Object.fromEntries(Object.entries(after).filter(([k, v]) => before[k] !== v)) };
      try {
        await writeFile(`${this.file}.new`, JSON.stringify(saved, null, 2), { mode: 0o600 });
        await rename(`${this.file}.new`, this.file);
      } catch (error) {
        this.invoices.set(number, before);
        this.orders.forEach((o, k) => (o.remainingMinor = left[k]));
        throw error;
      }
      this.saved = saved;
      return result;
    };
    const turn = (this.last || Promise.resolve()).then(run, run);
    this.last = turn.catch(() => {});
    return turn;
  }
}
