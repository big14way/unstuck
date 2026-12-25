// Keeps invoices in memory. update() runs without a pause, so two hand-backs cannot interleave.
export class MemoryStore {
  constructor(invoices, orders = []) {
    this.invoices = new Map(invoices.map((i) => [i.number.toUpperCase(), i]));
    this.orders = orders;
    this.guesses = new Map();
  }

  async get(number) {
    return this.invoices.get(number) || null;
  }

  async misses(number) {
    return this.guesses.get(number) || [];
  }

  async addMiss(number, at, keepAfter) {
    this.guesses.set(number, [...(this.guesses.get(number) || []).filter((t) => t > keepAfter), at]);
  }

  /** change(invoice, orders) returns {result, invoice?}; the invoice is saved when given. */
  async update(number, change) {
    const { result, invoice } = change(this.invoices.get(number), this.orders);
    if (invoice) {
      this.invoices.set(number, invoice);
      const order = this.orders.find((o) => o.number.toUpperCase() === String(invoice.purchaseOrder || "").toUpperCase());
      if (order) order.remainingMinor -= invoice.amountMinor;
    }
    return result;
  }
}
