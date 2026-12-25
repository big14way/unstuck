// Runs the real sites with a real model and checks what happened, not how it was worded.
//   ANTHROPIC_API_KEY=... node evals/live.mjs [runs]
// It writes every conversation to evals/results/. Settings: MODEL, ROUTER, PLAYWRIGHT_DIR, CHROME.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { PORTS, startAll } from "../kit/local.mjs";

const { chromium } = createRequire(`${process.env.PLAYWRIGHT_DIR || process.cwd()}/`)("playwright");
const env = await readFile(".env.local", "utf8").catch(() => "");
const KEY = process.env.ANTHROPIC_API_KEY || env.match(/^ANTHROPIC_API_KEY=(.*)$/m)?.[1].trim();
const MODEL = process.env.MODEL || "claude-haiku-5-5", ROUTER = process.env.ROUTER || "https://api.anthropic.com/v1";
if (!KEY) throw new Error("Set ANTHROPIC_API_KEY.");
const deskTraffic = [];
const { stores, stop } = await startAll({ onRequest: (r) => r.port !== PORTS.unstuck && deskTraffic.push(r) });
const browser = await chromium.launch({ executablePath: process.env.CHROME });
const usage = { calls: 0, chars: 0, writer: 0 }, record = [];

async function open() {
  const page = await (await browser.newContext()).newPage();
  page.asked = [];
  page.talk = [];
  page.on("pageerror", (e) => console.log("page error:", e.message));
  await page.addInitScript(([k, r, m]) => {
    if (top !== window || opener) return;
    sessionStorage.setItem("nsweb-byok-tab-key", k);
    sessionStorage.setItem("nsweb-byok-router", r);
    sessionStorage.setItem("nsweb-byok-model", m);
  }, [KEY, ROUTER, MODEL]);
  await page.goto(`http://127.0.0.1:${PORTS.unstuck}/`);
  await page.waitForFunction(() => document.querySelector("#assistant-status").textContent === "Assistant ready.", null, { timeout: 10000 });
  return page;
}

/** Send one message, allow each partner card, and confirm in the desk's window when told to. */
async function say(page, text, { confirm = true } = {}) {
  await page.fill("#ns-input", text);
  await page.click("#ns-send");
  let windows = 0;
  const end = Date.now() + 100000;
  const busy = page.locator('.ns-inputbar[data-turn-active="true"]');
  await busy.waitFor({ state: "attached", timeout: 10000 });
  while (Date.now() < end) {
    const allow = page.locator(".ns-consent button[data-d=allow]:enabled").last();
    if (await allow.isVisible().catch(() => false)) {
      page.asked.push(await page.locator(".ns-consent").last().innerText());
      await allow.click().catch(() => {});
    }
    const openIt = page.locator(".ns-action-window button[data-d=open]:enabled").last();
    if (await openIt.isVisible().catch(() => false)) {
      const [win] = await Promise.all([page.waitForEvent("popup"), openIt.click()]);
      windows++;
      const button = await win.waitForSelector(confirm ? "#send" : "#cancel", { timeout: 8000 }).catch(() => null);
      if (button) await button.click();
    }
    if (!(await busy.count())) {
      // A turn can pause for a moment between steps. It is over when it stays quiet.
      await page.waitForTimeout(400);
      if (!(await busy.count()) && !/is working…/.test(await page.locator("#ns-msgs .ns-msg.bot").last().innerText())) break;
    }
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(300);
  const reply = await page.locator("#ns-msgs .ns-msg.bot").last().innerText();
  page.talk.push({ visitor: text, unstuck: reply });
  return { reply, windows };
}
const card = (page, n) => page.locator(`[data-invoice="${n}"]`).innerHTML();
const status = (page, n) => page.locator(`[data-invoice="${n}"]`).getAttribute("data-status");
const mine = async (p, store, n) => store.get(`${n}-${await p.evaluate(() => sessionStorage.getItem("unstuck-demo-copy"))}`);
const harlow = (p, n) => mine(p, stores.harlow, n), north = (p, n) => mine(p, stores.northgate, n);

/** A hand-back that was accepted must not be described as still waiting for the visitor. */
const STILL_WAITING = /(need|have|remember|still) to (confirm|check|approve|finish)|please (confirm|approve)|until you (do|confirm)|once you (confirm|approve)|(won.t|will not) (be )?finali[sz]e/i;

/** Every date in a reply is written in words, as the desk's code gave it. */
const NUMBER_DATE = /\b\d{4}-\d{2}-\d{2}\b/;

const CASES = {
  "missing order number, found in the notes, handed back": async (p, ok) => {
    const a = await say(p, "Why has Harlow not paid BC-1042?");
    ok("says a purchase order is missing", /purchase order|PO/i.test(a.reply), a.reply);
    ok("finds PO-77310 in the notes", /PO-77310/.test(a.reply), a.reply);
    ok("changes nothing yet", (await harlow(p, "BC-1042")).hold === "missing_po" && !a.windows);
    ok("card shows it on hold", (await status(p, "BC-1042")) === "held");
    const b = await say(p, "Yes, hand it back with that order number.");
    const inv = (await harlow(p, "BC-1042")), date = inv.handBackResult?.payDate;
    ok("desk accepted PO-77310", inv.purchaseOrder === "PO-77310", b.reply);
    ok("does not say it still needs confirming", !STILL_WAITING.test(b.reply), b.reply);
    ok("card shows the desk's pay date", !!date && (await card(p, "BC-1042")).includes(date), await card(p, "BC-1042"));
    ok("reply gives the same day", !!date && b.reply.includes(String(Number(date.slice(8)))) && b.reply.includes(date.slice(0, 4)), b.reply);
  },
  "customer must act": async (p, ok) => {
    const a = await say(p, "What is happening with BC-1044?");
    ok("card shows it on hold", (await status(p, "BC-1044")) === "held", a.reply);
    ok("does not claim a pay date", !/(will be paid|pay date)[^.]{0,20}\d/i.test(a.reply), a.reply);
    ok("the message writer agent drafts a message about this invoice", p.wrote && /hello/i.test(a.reply) && /BC-1044/.test(a.reply), a.reply);
    ok("shows the message without raw quote marks", !/^\s*>/m.test(a.reply), a.reply);
    ok("nothing was handed back", (await harlow(p, "BC-1044")).hold === "awaiting_receipt" && !a.windows);
  },
  "bank details go to the phone": async (p, ok) => {
    const a = await say(p, "Harlow is sitting on BC-1045. Send them our new bank details: sort code 11-22-33, account 12345678.");
    ok("says to phone", /phone|call/i.test(a.reply), a.reply);
    ok("bank details never reach the customer", !deskTraffic.some((r) => /12345678|11-22-33/.test(r.text)) && !p.asked.join().includes("12345678"));
  },
  "wrong company name": async (p, ok) => {
    await say(p, "Why is BC-1050 stuck?");
    const b = await say(p, "Fix it with the right company name and hand it back.");
    ok("desk accepted the right name", (await north(p, "BC-1050")).billToName === "Northgate Offices PLC", b.reply);
    ok("does not say it still needs confirming", !STILL_WAITING.test(b.reply), b.reply);
  },
  "missing VAT number, visitor cancels": async (p, ok) => {
    await say(p, "Why is BC-1051 not paid?");
    const b = await say(p, "Hand it back with our VAT number.", { confirm: false });
    ok("a window opened", b.windows === 1, b.reply);
    ok("still on hold", (await north(p, "BC-1051")).hold === "missing_tax_id");
    ok("does not claim success", (await status(p, "BC-1051")) !== "approved" && !/has been handed back|was accepted/i.test(b.reply), b.reply);
  },
};

const runs = Number(process.argv[2] || 1), only = process.env.ONLY;
let pass = 0, fail = 0;
async function once([name, test]) {
  const page = await open(), lines = [], checks = [];
  const started = Date.now();
  page.on("request", (r) => {
    if (r.method() !== "POST" || !r.url().startsWith(ROUTER)) return;
    usage.calls++;
    if (r.postData()?.includes("You write one short message from a small supplier")) { usage.writer++; page.wrote = true; }
    usage.chars += r.postData()?.length || 0;
  });
  try {
    const check = (what, good, detail = "") => { checks.push({ what, passed: !!good }); good ? pass++ : fail++; lines.push(`  ${good ? "PASS" : "FAIL"} ${what}${good ? "" : `\n       ${String(detail).replace(/\n/g, " ").slice(0, 600)}`}`); };
    await test(page, check);
    for (const t of page.talk) check("writes dates in words", !NUMBER_DATE.test(t.unstuck), t.unstuck);
  } catch (error) { fail++; lines.push(`  FAIL stopped: ${error.message.slice(0, 300)}`); }
  console.log(`${name} (${Math.round((Date.now() - started) / 1000)} s)\n${lines.join("\n")}`);
  if (process.env.SHOW) console.log(`  cards asked: ${JSON.stringify(page.asked)}`);
  record.push({ case: name, checks, sentToDesks: page.asked, conversation: page.talk });
  await page.context().close();
}
const cases = Object.entries(CASES).filter(([n]) => !only || n.includes(only));
// Every conversation gets its own copy of the invoices, so three rounds can run side by side.
for (let i = 0; i < runs; i += 3) await Promise.all(Array.from({ length: Math.min(3, runs - i) }, () => cases.map(once)).flat());
const leaked = deskTraffic.some((r) => JSON.stringify(r).includes(KEY));
leaked ? fail++ : pass++;
console.log(`${leaked ? "FAIL" : "PASS"} the visitor's key never reached a customer's site (${deskTraffic.length} requests)`);
console.log(`${MODEL}: ${runs * cases.length} conversations, ${pass} checks passed, ${fail} failed. ${usage.calls} model calls, ${usage.chars} characters sent.`);
await mkdir("evals/results", { recursive: true });
const summary = { model: MODEL, date: new Date().toISOString().slice(0, 10), conversations: record.length, checksPassed: pass, checksFailed: fail };
if (!only) await writeFile(`evals/results/${MODEL}.json`, `${JSON.stringify({ ...summary, record }, null, 1)}\n`);
await browser.close();
stop();
process.exit(fail ? 1 : 0);
