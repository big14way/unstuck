import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { FileStore } from "../kit/file-store.mjs";
import { Desk } from "../kit/desk.mjs";
import { readInvoices, readOrders } from "../kit/import-csv.mjs";
import { MemoryStore } from "../kit/store.mjs";
import { DemoStore, MemoryCache } from "../kit/demo-store.mjs";
import { isCurrent, newCopy } from "../kit/demo.mjs";
import { fromMinor, toMinor } from "../kit/money.mjs";
import { isDate, nextWeekday } from "../kit/dates.mjs";
import { HOLDS } from "../kit/holds.mjs";

const HEAD = "invoice_number,supplier,amount,currency,received_on,terms_days,hold,approved_on,paid_on\n";
const CSV = HEAD + `INV-1,"Bright, Clean Ltd","1,850.00",GBP,2026-11-20,30,missing_po,,
INV-2,"Bright, Clean Ltd",620.00,GBP,2026-12-10,30,,2026-12-12,
INV-3,"Bright, Clean Ltd",75.50,GBP,2026-10-01,30,,,2026-11-06
INV-4,"Bright, Clean Ltd",900.00,GBP,2026-11-20,30,awaiting_receipt,,
INV-5,"Bright, Clean Ltd",400.00,GBP,2026-11-20,30,bank_details,,
INV-6,"Bright, Clean Ltd",300.00,GBP,2026-11-20,30,wrong_bill_to,,
INV-7,"Bright, Clean Ltd",250.00,GBP,2026-11-20,30,missing_tax_id,,
INV-8,"Bright, Clean Ltd",2000.00,GBP,2026-11-20,30,wrong_po,,`;
const ORDERS = `order_number,supplier,remaining
PO-7731,"Bright, Clean Ltd",2000.00
PO-9000,Other Supplier,9000.00
PO-10,"Bright, Clean Ltd",10.00`;

function desk() {
  const read = readInvoices(CSV);
  assert.deepEqual(read.errors, []);
  let now = Date.parse("2026-12-25T09:00:00Z");
  const d = new Desk({ companyName: "Harlow Test Co", contact: "ap@harlow.example", payDay: "friday", reviewDays: 2 }, new MemoryStore(read.invoices, readOrders(ORDERS).orders), () => now);
  d.wait = (ms) => { now += ms; };
  return d;
}
const fix = (o = {}) => ({ invoiceNumber: "INV-1", amount: "1850.00", field: "purchaseOrder", value: "PO-7731", requestId: "r1", ...o });

test("a held invoice says what is missing and when it would be paid", async () => {
  const a = await desk().check({ invoiceNumber: "inv-1", amount: "£1,850" });
  assert.equal(a.status, "held");
  assert.equal(a.needs, "purchaseOrder");
  assert.equal(a.dueOn, "2026-12-20");
  assert.equal(a.payDateIfFixedToday, "2027-01-01");
  assert.match(a.say, /on hold\. .*due on 20 December 2026\. .*pay date is 1 January 2027\./);
});

test("a wrong amount and an unknown number get the same answer, and the same lock", async () => {
  const d = desk();
  for (let i = 0; i < 7; i++) {
    assert.deepEqual(await d.check({ invoiceNumber: "INV-1", amount: "1.00" }), await d.check({ invoiceNumber: "INV-404", amount: "1.00" }));
  }
  assert.match((await d.check({ invoiceNumber: "INV-1", amount: "1850.00" })).reason, /Too many tries/);
  d.wait(15 * 60 * 1000);
  assert.equal((await d.check({ invoiceNumber: "INV-1", amount: "1850.00" })).found, true);
});

test("a right purchase order clears the hold once", async () => {
  const d = desk();
  const first = await d.handBack(fix());
  assert.equal(first.ok, true);
  assert.equal(first.payDate, "2027-01-01");
  assert.deepEqual(await d.handBack(fix()), first, "a retry gets the same answer");
  assert.match((await d.handBack(fix({ requestId: "r2" }))).reason, /not held/);
  assert.equal(d.store.orders[0].remainingMinor, 15000, "the order is charged once");
  const now = await d.check({ invoiceNumber: "INV-1", amount: "1850.00" });
  assert.equal(now.status, "approved");
  assert.equal(now.payDate, first.payDate);
});

test("the desk refuses a wrong correction and keeps the hold", async () => {
  const d = desk();
  assert.match((await d.handBack(fix({ value: "PO-1" }))).reason, /does not match an open order/);
  assert.match((await d.handBack(fix({ value: "PO-9000" }))).reason, /does not match an open order/);
  assert.match((await d.handBack(fix({ value: "PO-10" }))).reason, /enough left/);
  assert.match((await d.handBack(fix({ value: "<b>" }))).reason, /valid/);
  assert.match((await d.handBack(fix({ field: "taxId", value: "GB123456789" }))).reason, /not what this invoice/);
  assert.match((await d.handBack(fix({ field: "constructor" }))).reason, /not what this invoice/);
  assert.match((await d.handBack(fix({ amount: "1.00" }))).reason, /No invoice matches/);
  assert.equal((await d.check({ invoiceNumber: "INV-1", amount: "1850.00" })).status, "held");
});

test("other holds say who has to act, and bank details never change online", async () => {
  const d = desk();
  assert.equal((await d.check({ invoiceNumber: "INV-4", amount: "900" })).nextStep, "customer_must_act");
  const bank = await d.check({ invoiceNumber: "INV-5", amount: "400" });
  assert.equal(bank.nextStep, "phone_only");
  assert.equal(bank.needs, undefined);
  assert.equal((await d.handBack(fix({ invoiceNumber: "INV-5", amount: "400" }))).ok, false);
});

test("company name and tax number fixes work", async () => {
  const d = desk();
  assert.match((await d.handBack(fix({ invoiceNumber: "INV-6", amount: "300", field: "billToName", value: "Harlow Ltd" }))).reason, /addressed to Harlow Test Co/);
  assert.equal((await d.handBack(fix({ invoiceNumber: "INV-6", amount: "300", field: "billToName", value: "harlow test co" }))).ok, true);
  assert.equal((await d.handBack(fix({ invoiceNumber: "INV-7", amount: "250", field: "taxId", value: "GB 123456789" }))).ok, true);
});

test("approved and paid invoices give their dates", async () => {
  const d = desk();
  assert.equal((await d.check({ invoiceNumber: "INV-2", amount: "620" })).payDate, "2027-01-15");
  assert.equal((await d.check({ invoiceNumber: "INV-3", amount: "75.5" })).paidOn, "2026-11-06");
});

test("answers never carry the supplier's name", async () => {
  const d = desk();
  for (const [n, a] of [["INV-1", "1850"], ["INV-2", "620"], ["INV-3", "75.50"], ["INV-4", "900"]]) {
    assert.doesNotMatch(JSON.stringify(await d.check({ invoiceNumber: n, amount: a })), /Bright/);
  }
});

test("a bad spreadsheet is refused line by line", () => {
  const { invoices, errors } = readInvoices(HEAD + "A1,S,12.345,GBP,2026-02-30,x,late,,\nA2,S,5,GBP,2026-12-01,30,,,\nA3,S,5,GBP,2026-12-01,30,missing_po,,\nA3,S,5,GBP,2026-12-01,30,missing_po,,");
  assert.equal(invoices.length, 1);
  assert.equal(errors.length, 3);
  assert.match(errors[0], /Line 2: .*amount.*received_on.*terms_days.*hold/);
});

test("money and dates are exact", () => {
  assert.equal(toMinor("1,850.10"), 185010);
  assert.equal(toMinor("1.005"), null);
  assert.equal(toMinor("-5"), null);
  assert.equal(toMinor("1,85"), null);
  assert.equal(fromMinor(185005, "GBP"), "GBP 1,850.05");
  assert.equal(isDate("2026-02-29"), false);
  assert.equal(nextWeekday("2027-01-01", "friday"), "2027-01-01");
  for (const h of Object.values(HOLDS)) assert.ok(h.says && ["supplier", "customer", "phone"].includes(h.by));
});

test("each visitor's copy is separate, recent and remembers its own corrections", async () => {
  const read = readInvoices(CSV), now = Date.parse("2027-01-20T09:00:00Z");
  const store = new DemoStore("t", read.invoices, readOrders(ORDERS).orders, new MemoryCache(), () => now);
  const d = new Desk({ companyName: "Harlow Test Co", contact: "a@b.example", payDay: "friday", reviewDays: 2 }, store, () => now);
  const a = newCopy(now, [1, 2, 3, 4]), b = newCopy(now, [5, 6, 7, 8]);
  const mine = fix({ invoiceNumber: `INV-1-${a}` });
  assert.equal((await d.check(mine)).dueOn, "2027-01-10");
  const [first, retry] = await Promise.all([d.handBack(mine), d.handBack(mine)]);
  assert.equal(first.ok, true);
  assert.deepEqual(retry, first);
  assert.equal((await d.check(mine)).status, "approved");
  assert.match((await d.handBack(fix({ invoiceNumber: `INV-8-${a}`, amount: "2000", requestId: "r9" }))).reason, /enough left/, "the order was charged");
  assert.equal((await d.check(fix({ invoiceNumber: `INV-1-${b}` }))).status, "held");
  assert.equal((await d.check(fix())).status, "held");
  assert.match((await d.handBack(fix())).reason, /shared/);
  assert.equal(isCurrent(a, now), true);
  assert.equal(isCurrent(a, now + 8 * 86400000), false);
});

test("a desk that runs from files remembers a correction after a restart", async () => {
  const file = path.join(await mkdtemp(path.join(tmpdir(), "desk-")), "corrections.json");
  const settings = { companyName: "Harlow Test Co", contact: "a@b.example", payDay: "friday", reviewDays: 2 };
  const start = async (csv = CSV) => new Desk(settings, await FileStore.open(file, readInvoices(csv).invoices, readOrders(ORDERS).orders), () => Date.parse("2026-12-25T09:00:00Z"));
  const first = await start();
  const [a, b] = await Promise.all([first.handBack(fix()), first.handBack(fix())]);
  assert.equal(a.ok, true);
  assert.deepEqual(a, b);
  const again = await start();
  assert.equal((await again.check(fix())).payDate, a.payDate);
  assert.deepEqual(await again.handBack(fix()), a);
  assert.equal(again.store.orders[0].remainingMinor, 15000);
  const paid = await start(CSV.replace("30,missing_po,,", "30,,,2027-01-01"));
  assert.equal((await paid.check(fix())).status, "paid", "a newer export wins");
});
