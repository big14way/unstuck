// Reads the two spreadsheets a finance team can already export: held invoices and open orders.
import { isDate } from "./dates.mjs";
import { HOLDS } from "./holds.mjs";
import { toMinor } from "./money.mjs";

/** Split CSV text into rows, with quoted fields, doubled quotes and CRLF. */
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (quoted) throw new Error("The file ends inside a quoted value.");
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((v) => v.trim()));
  if (!head) throw new Error("The file is empty.");
  const names = head.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  return body.map((r) => Object.fromEntries(names.map((n, i) => [n, (r[i] ?? "").trim()])));
}

/** Turn rows into invoices. Every problem is reported with its line, and nothing is guessed. */
export function readInvoices(text) {
  const errors = [], invoices = [], seen = new Set();
  parseCsv(text).forEach((r, i) => {
    const at = `Line ${i + 2}`;
    const bad = [];
    const number = (r.invoice_number || "").toUpperCase();
    const amountMinor = toMinor(r.amount);
    const termsDays = Number(r.terms_days);
    const hold = (r.hold || "").toLowerCase();
    if (!number || number.length > 40) bad.push("invoice_number is missing or too long");
    if (seen.has(number)) bad.push(`${number} appears twice`);
    if (amountMinor === null) bad.push(`amount "${r.amount || ""}" is not an amount`);
    if (!/^[A-Z]{3}$/.test(r.currency || "")) bad.push("currency must be three letters, such as GBP");
    if (!r.supplier) bad.push("supplier is missing");
    if (!isDate(r.received_on)) bad.push("received_on must be a date like 2026-12-01");
    if (!/^\d{1,3}$/.test(r.terms_days || "")) bad.push("terms_days must be a whole number");
    if (hold && !Object.hasOwn(HOLDS, hold)) bad.push(`hold "${hold}" is not one of ${Object.keys(HOLDS).join(", ")}`);
    if (r.paid_on && !isDate(r.paid_on)) bad.push("paid_on must be a date");
    if (!hold && !r.paid_on && !isDate(r.approved_on)) bad.push("an invoice with no hold needs approved_on or paid_on");
    if (hold && r.paid_on) bad.push("a paid invoice cannot be on hold");
    seen.add(number);
    if (bad.length) errors.push(`${at}: ${bad.join("; ")}.`);
    else invoices.push({ number, supplier: r.supplier, amountMinor, currency: r.currency, receivedOn: r.received_on, termsDays, hold, approvedOn: r.approved_on || "", paidOn: r.paid_on || "" });
  });
  return { invoices, errors };
}

export function readOrders(text) {
  const errors = [], orders = [];
  parseCsv(text).forEach((r, i) => {
    const remainingMinor = toMinor(r.remaining);
    if (!r.order_number || !r.supplier || remainingMinor === null) errors.push(`Line ${i + 2}: needs order_number, supplier and remaining.`);
    else orders.push({ number: r.order_number, supplier: r.supplier, remainingMinor });
  });
  return { orders, errors };
}
