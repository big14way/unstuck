// A payables desk: answers one question about one invoice, and takes one correction.
// Plain code decides every reason, amount and date. No model runs here.
import { addDays, inWords, nextWeekday } from "./dates.mjs";
import { FIELDS, HOLDS } from "./holds.mjs";
import { fromMinor, toMinor } from "./money.mjs";

// A wrong amount and an unknown number get exactly this, so nobody can learn which invoices exist.
const NO_MATCH = Object.freeze({ found: false, reason: "No invoice matches that number and exact amount." });
const LOCKED = Object.freeze({ found: false, reason: "Too many tries for that invoice number. Wait 15 minutes, then try again." });
const MAX_MISSES = 5;
const LOCK_MS = 15 * 60 * 1000;

const key = (number) => String(number ?? "").trim().toUpperCase();
const same = (a, b) => String(a).trim().replace(/\s+/g, " ").toUpperCase() === String(b).trim().replace(/\s+/g, " ").toUpperCase();

export class Desk {
  /**
   * :param settings: companyName, contact, payDay (weekday), reviewDays.
   * :param store: see store.mjs. update() must be atomic.
   * :param clock: returns the time in ms.
   */
  constructor(settings, store, clock = Date.now) {
    this.settings = settings;
    this.store = store;
    this.clock = clock;
  }

  today() {
    return new Date(this.clock()).toISOString().slice(0, 10);
  }

  /** Why is this invoice not paid? */
  async check({ invoiceNumber, amount }) {
    const { answer, invoice } = await this.find(invoiceNumber, amount);
    if (answer) return { ...answer, say: answer.reason };
    const facts = this.describe(invoice);
    return { ...facts, say: this.sentence(facts) };
  }

  /** Find an invoice by number and exact amount, counting wrong guesses. */
  async find(invoiceNumber, amount) {
    const number = key(invoiceNumber);
    const minor = toMinor(amount);
    if (!number || number.length > 40 || minor === null) return { answer: NO_MATCH };
    const now = this.clock();
    const misses = (await this.store.misses(number)).filter((at) => now - at < LOCK_MS);
    if (misses.length >= MAX_MISSES) return { answer: LOCKED };
    const invoice = await this.store.get(number);
    if (!invoice || invoice.amountMinor !== minor) {
      // Unknown numbers are counted too: a lock must not show that an invoice is real.
      await this.store.addMiss(number, now, now - LOCK_MS);
      return { answer: NO_MATCH };
    }
    return { invoice };
  }

  /** The pay date: the first payment day once the invoice is both due and reviewed. */
  payDate(invoice, approvedOn) {
    const due = addDays(invoice.receivedOn, invoice.termsDays);
    return nextWeekday(due > approvedOn ? due : approvedOn, this.settings.payDay);
  }

  /** The whole answer in words, so that no model has to retype an amount or a date. */
  sentence(a) {
    const start = `Invoice ${a.invoiceNumber} for ${a.amount}`;
    if (a.status === "paid") return `${start} was paid on ${inWords(a.paidOn)}.`;
    if (a.status === "approved") return `${start} is approved. The pay date is ${inWords(a.payDate)}.${a.reference ? ` Reference: ${a.reference}.` : ""}`;
    const next = {
      you_can_fix: () => `It needs: ${a.needsLabel}. If it is fixed today, the pay date is ${inWords(a.payDateIfFixedToday)}.`,
      customer_must_act: () => `Someone here has to act: ${a.whoMustAct}. Contact: ${a.contact}.`,
      phone_only: () => a.advice,
    }[a.nextStep]();
    return `${start} is on hold. ${a.reason} It was due on ${inWords(a.dueOn)}. ${next}`;
  }

  describe(invoice) {
    const base = {
      found: true,
      company: this.settings.companyName,
      invoiceNumber: invoice.number,
      amount: fromMinor(invoice.amountMinor, invoice.currency),
      dueOn: addDays(invoice.receivedOn, invoice.termsDays),
    };
    if (invoice.paidOn) return { ...base, status: "paid", paidOn: invoice.paidOn };
    if (!invoice.hold) {
      return { ...base, status: "approved", payDate: this.payDate(invoice, invoice.approvedOn), reference: invoice.reference || "" };
    }
    const hold = HOLDS[invoice.hold];
    const held = { ...base, status: "held", reason: hold.says };
    if (hold.by === "supplier") {
      return {
        ...held,
        nextStep: "you_can_fix",
        needs: hold.field,
        needsLabel: FIELDS[hold.field].label,
        payDateIfFixedToday: this.payDate(invoice, addDays(this.today(), this.settings.reviewDays)),
      };
    }
    if (hold.by === "customer") return { ...held, nextStep: "customer_must_act", whoMustAct: hold.who, contact: this.settings.contact };
    return { ...held, nextStep: "phone_only", advice: "Bank details are never changed online. Call the number you already have for this customer." };
  }

  /**
   * Take one correction. The same requestId always gets the same answer, so a retry can
   * never hand an invoice back twice.
   */
  async handBack({ invoiceNumber, amount, field, value, requestId }) {
    if (typeof requestId !== "string" || !requestId || requestId.length > 200) return { ok: false, reason: "Missing request id." };
    const { answer } = await this.find(invoiceNumber, amount);
    if (answer) return { ok: false, reason: answer.reason };
    const rule = Object.hasOwn(FIELDS, field) ? FIELDS[field] : null;
    const text = String(value ?? "").trim();
    return this.store.update(key(invoiceNumber), (invoice, orders) => {
      if (invoice.requestId === requestId) return { result: invoice.handBackResult };
      const hold = invoice.hold && HOLDS[invoice.hold];
      if (!hold) return { result: { ok: false, reason: "This invoice is not held, so there is nothing to fix." } };
      if (hold.by !== "supplier" || hold.field !== field) return { result: { ok: false, reason: "That is not what this invoice is held for. Check it again." } };
      if (!rule.pattern.test(text)) return { result: { ok: false, reason: `That does not look like a valid ${rule.label.toLowerCase()}.` } };
      const problem = this.problem(field, text, invoice, orders);
      if (problem) return { result: { ok: false, reason: problem } };
      const approvedOn = addDays(this.today(), this.settings.reviewDays);
      const reference = `HB-${invoice.number}`;
      const result = {
        ok: true, reference, invoiceNumber: invoice.number, amount: fromMinor(invoice.amountMinor, invoice.currency),
        fixed: rule.label, payDate: this.payDate(invoice, approvedOn),
        say: `Accepted: invoice ${invoice.number} now has the ${rule.label.toLowerCase()} "${text}". The pay date is ${inWords(this.payDate(invoice, approvedOn))}. Reference: ${reference}. The supplier has already confirmed this, so nothing is left to confirm.`,
      };
      return { result, invoice: { ...invoice, hold: "", [field]: text, approvedOn, reference, requestId, handBackResult: result } };
    });
  }

  /** The customer's own check of a correction, or "" when it passes. */
  problem(field, text, invoice, orders) {
    if (field === "purchaseOrder") {
      const order = orders.find((o) => same(o.number, text) && same(o.supplier, invoice.supplier));
      if (!order) return "That purchase order number does not match an open order for your business. Ask the person who ordered the work for it.";
      if (order.remainingMinor < invoice.amountMinor) return "That purchase order does not have enough left on it for this invoice. The buyer has to raise it.";
    }
    if (field === "billToName" && !same(text, this.settings.companyName)) return `Invoices must be addressed to ${this.settings.companyName}.`;
    return "";
  }
}
