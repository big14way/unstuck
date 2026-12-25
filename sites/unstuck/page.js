// The live demo: invoice cards that ask a customer's desk directly, the record of requests, and the tabs.
import { DESKS } from "./desks.js";
import { listen } from "./ledger.js";
import { splitNumber } from "./demo.mjs";
import { copy, ledger, startOver } from "./state.js";

const $ = (s) => document.querySelector(s);
const el = (tag, text = "", className = "") => Object.assign(document.createElement(tag), { textContent: text, className });
const money = (i) => new Intl.NumberFormat("en-GB", { style: "currency", currency: i.currency }).format(i.amount);
const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const LABEL = { held: "On hold", approved: "Pay date set", paid: "Paid", not_found: "Not found", unknown: "Not sure" };
const short = (i) => splitNumber(i.number).base;
const ui = { open: ledger.invoices[0].number, permit: "", busy: "", error: "", typed: {}, prompt: null };

function button(text, className, run, id) {
  const b = Object.assign(el("button", text, className), { type: "button", id: id || "" });
  b.addEventListener("click", run);
  return b;
}
const time = (d) => Object.assign(el("time", day(d)), { dateTime: d });

function answerText(a, i) {
  const p = el("p", "", "said");
  if (a.status === "held") {
    p.append(el("b", "On hold. "), a.reason);
    if (a.payDateIfFixedToday) p.append(" If it’s fixed today, it’s paid on ", time(a.payDateIfFixedToday), ".");
    if (a.nextStep === "customer_must_act") p.append(` ${a.whoMustAct} has to act. Contact: ${a.contact}.`);
    if (a.advice) p.append(` ${a.advice}`);
  } else if (a.status === "approved") p.append(el("b", `${money(i)} will be paid on `), time(a.payDate), ".", a.reference ? ` Reference ${a.reference}.` : "");
  else if (a.status === "paid") p.append(el("b", "Paid on "), time(a.paidOn), ".");
  else p.append(a.reason);
  return p;
}

function details(i) {
  const box = el("div", "", "more"), a = i.answer, desk = DESKS[i.desk], busy = ui.busy === i.number;
  box.append(el("p", i.notes ? `Your notes: ${i.notes}` : "No notes on file.", "notes"));
  if (a) box.append(answerText(a, i));
  if (ui.error && ui.open === i.number) { const e = el("p", ui.error, "said"); e.setAttribute("role", "alert"); box.append(e); }
  const host = new URL(desk.origin).host;
  if (a?.status === "approved" || a?.status === "paid") return box;
  if (ui.permit === i.number) {
    const permit = el("div", "", "permit");
    permit.append(el("p", `This sends “${i.number}” and “${i.amount}” to ${desk.label} (${host}). Nothing else.`),
      button(busy ? "Asking…" : "Send", "do", () => ask(i), `send-${short(i)}`), button("Cancel", "do quiet", () => set({ permit: "" })));
    permit.querySelectorAll("button").forEach((b) => (b.disabled = busy));
    box.append(permit);
  } else if (a?.nextStep === "you_can_fix") {
    const label = el("label", a.needsLabel), input = Object.assign(el("input"), { id: `fix-${short(i)}`, maxLength: 80, autocomplete: "off", value: ui.typed[i.number] || "" });
    if (i.notes && a.needs !== "taxId") input.placeholder = "Look in your notes above";
    if (a.needs === "taxId") input.placeholder = `Yours is ${ledger.business.vatNumber}`;
    label.htmlFor = input.id;
    input.addEventListener("input", () => (ui.typed[i.number] = input.value));
    const go = button(busy ? "Waiting for their window…" : "Hand it back", "do", () => handBack(i, input), `back-${short(i)}`);
    go.disabled = busy;
    box.append(label, input, go);
    box.append(busy && ui.prompt ? ui.prompt : el("small", `Opens ${desk.label}’s own window, where you confirm.`));
  } else if (a?.status !== "held") box.append(button(a ? "Check again" : "Ask why it’s late", "do", () => set({ permit: i.number, focus: `send-${short(i)}` }), `ask-${short(i)}`));
  return box;
}

const FIELDS = { purchaseOrder: "purchase order", taxId: "tax number", billToName: "company name" };
const sent = ({ invoiceNumber, amount, field, value }) => `${invoiceNumber}, ${amount}${field ? `, and ${FIELDS[field]} “${value}” for you to confirm` : ""}`;

function draw() {
  const focused = document.activeElement?.id;
  $("#invoices").replaceChildren(...ledger.invoices.map((i) => {
    const li = el("li"), open = ui.open === i.number;
    li.dataset.invoice = short(i);
    li.dataset.status = i.answer?.status || "none";
    const top = button("", "top", () => set({ open: open ? "" : i.number, permit: "", error: "" }), `inv-${short(i)}`);
    top.setAttribute("aria-expanded", String(open));
    top.append(el("b", `${short(i)} · ${DESKS[i.desk].short}`), el("em", money(i)), el("small", i.work), el("span", LABEL[i.answer?.status] || "Not asked", "chip"));
    li.append(top);
    if (open) li.append(details(i));
    return li;
  }));
  const target = ui.focus || focused;
  ui.focus = "";
  if (target) document.getElementById(target)?.focus({ preventScroll: true });
  if (ledger.log.length) {
    $("#log").replaceChildren(...ledger.log.map((e) => {
      const li = el("li");
      li.append(el("time", e.at), el("b", DESKS[e.desk]?.label || e.desk), el("span", `Sent: ${sent(e.sent)}`), el("span", `Back: ${e.back}`));
      return li;
    }));
  }
}
const set = (change) => { Object.assign(ui, change); draw(); };
ledger.addEventListener("change", (e) => { if (e.detail) ui.open = e.detail; draw(); });

let engine = null;
/** The desk's shared actions, over the same bridge the assistant uses. */
async function partner(i, name) {
  if (!engine) throw new Error("The connection to customers’ sites did not load. Reload the page and try again.");
  const base = DESKS[i.desk].origin;
  const { registerRemoteActions } = await import("./runtime/action-transport.js");
  const response = await fetch(`${base}/agent-manifest.json`);
  if (!response.ok) throw new Error(`${DESKS[i.desk].label} is not answering. Try again in a minute.`);
  await registerRemoteActions(engine.actions, { base, network: i.desk }, await response.json());
  const entry = [...engine.actions.entries.values()].find((e) => e.base === base && e.network === i.desk && e.name === name);
  if (!entry) throw new Error("That desk does not accept corrections from this site.");
  return entry;
}
/**
 * The runtime asks in the chat before it opens a desk's window. When a card started the
 * request, show that question on the card, and answer it with the click just made. If the
 * browser blocks the window, the question stays there with its button.
 */
function promptOnCard() {
  const watch = new MutationObserver(() => {
    const question = document.querySelector("#ns-msgs .ns-action-window:last-child");
    if (!question) return;
    watch.disconnect();
    set({ prompt: question });
    question.querySelector('[data-d="open"]')?.click();
  });
  watch.observe($("#ns-msgs"), { childList: true });
  return () => { watch.disconnect(); ui.prompt = null; };
}
async function run(i, name, args) {
  if (ui.busy) return;
  set({ busy: i.number, error: "" });
  const done = name === "hand_back_invoice" ? promptOnCard() : () => {};
  try {
    const entry = await partner(i, name);
    const result = await entry.execute(args, { requestId: crypto.randomUUID() });
    done();
    set({ busy: "", permit: "", error: result.ok === false ? result.reason : "", focus: `inv-${short(i)}` });
  } catch (error) {
    done();
    // After a lost window the card itself says "not sure", so no second message is needed.
    set({ busy: "", permit: "", error: i.answer?.status === "unknown" ? "" : error.message });
  }
}
const ask = (i) => run(i, "check_invoice", { invoiceNumber: i.number, amount: i.amount });
function handBack(i, input) {
  const value = input.value.trim();
  if (!value) { set({ error: `Type the ${i.answer.needsLabel.toLowerCase()} first.`, focus: input.id }); return; }
  run(i, "hand_back_invoice", { invoiceNumber: i.number, amount: i.amount, field: i.answer.needs, value });
}

const CAPS = ["Pick an invoice and ask why it’s late.", "Check exactly what was shared.", "Know who has to act.", "See why a customer would run one."];
const tabs = [...document.querySelectorAll("[role=tab]")];
function show(k) {
  tabs.forEach((t, j) => {
    t.setAttribute("aria-selected", String(j === k));
    t.tabIndex = j === k ? 0 : -1;
    document.getElementById(t.getAttribute("aria-controls")).hidden = j !== k;
  });
  $("#cap").textContent = CAPS[k];
}
tabs.forEach((t, k) => {
  t.addEventListener("click", () => show(k));
  t.addEventListener("keydown", (e) => {
    const to = { ArrowRight: k + 1, ArrowLeft: k - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + tabs.length) % tabs.length;
    show(next);
    tabs[next].focus();
  });
});

const REASONS = [
  ["No purchase order number", "You", "Finds it in your notes and hands the invoice back"],
  ["Wrong purchase order number", "You", "Asks you for the right one and hands it back"],
  ["No VAT or tax number", "You", "Adds yours and hands it back"],
  ["Billed to the wrong company name", "You", "Corrects the name and hands it back"],
  ["Nobody confirmed the work arrived", "Customer", "Says who must confirm it. The chat can draft your message"],
  ["Invoice is above the order", "Customer", "Says who must raise the order. The chat can draft your message"],
  ["Bank details do not match", "Phone call", "Never sends bank details. Tells you to call a number you already have"],
];
$("#reasons").replaceChildren(...REASONS.map((r) => { const tr = el("tr"); tr.append(...r.map((c) => el("td", c))); return tr; }));
$("#desks").replaceChildren(...Object.values(DESKS).map((d) => { const li = el("li"); li.append(el("b", d.label), Object.assign(el("a", new URL(d.origin).host), { href: d.origin })); return li; }));
$("#copy").textContent = copy;
$("#again").addEventListener("click", startOver);
draw();

// The cards show even when the assistant cannot load.
({ engine } = await import("./site.js"));
if (engine) listen(engine.actions, ledger, new URL("./", import.meta.url).href);

// Without a key, the chat can still run its real agents once, with a script in place of the model.
if (engine && !engine.mockLLM && (!engine.byokKey || engine.byokKey === "demo")) {
  const { runExample } = await import("./guided.js");
  const box = $("#example"), ask1 = $("#ex-ask"), back = $("#ex-back"), invoice = ledger.invoices[0];
  box.hidden = false;
  const go = async (text) => {
    ask1.disabled = back.disabled = true;
    try { await runExample(engine, text); } finally {
      ask1.disabled = back.disabled = false;
      const fixable = invoice.answer?.nextStep === "you_can_fix";
      back.hidden = !fixable;
      ask1.hidden = fixable;
    }
  };
  ask1.addEventListener("click", () => go("Why has Harlow not paid BC-1042?"));
  back.addEventListener("click", () => go("Hand BC-1042 back with the order number in my notes."));
}
