// The window where the supplier checks a correction and sends it.
import { post } from "../desk-client.js";
import { SETTINGS } from "../desk-settings.js";

const el = (tag, text = "", className = "") => Object.assign(document.createElement(tag), { textContent: text, className });
const day = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export async function handBack(args, { requestId, callerOrigin }) {
  const { invoiceNumber, amount, field, value } = args;
  const now = await post("check", { invoiceNumber, amount });
  if (!now.found) return { ok: false, reason: now.reason };
  if (now.status !== "held") return { ok: false, reason: "This invoice is not held, so there is nothing to fix.", status: now.status, payDate: now.payDate, paidOn: now.paidOn };
  if (now.nextStep !== "you_can_fix" || now.needs !== field) return { ok: false, reason: `That is not what this invoice is held for. ${now.reason}` };
  return new Promise((resolve) => show({ now, amount, field, value, requestId, caller: new URL(callerOrigin).host }, resolve));
}

function show({ now, amount, field, value, requestId, caller }, resolve) {
  document.title = `Hand back ${now.invoiceNumber} · ${SETTINGS.shortName}`;
  document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("../desk.css", import.meta.url).href }));
  const main = el("main", "", "window");
  const form = el("form", "", "card");
  const list = el("dl");
  for (const [k, v] of [["Invoice", now.invoiceNumber], ["Amount", now.amount], ["Held because", now.reason]]) list.append(el("dt", k), el("dd", v));
  const label = el("label", now.needsLabel);
  const input = Object.assign(el("input"), { id: "value", value, required: true, maxLength: 80, autocomplete: "off" });
  label.htmlFor = "value";
  const problem = Object.assign(el("p", "", "problem"), { id: "problem", hidden: true });
  problem.setAttribute("role", "alert");
  input.setAttribute("aria-describedby", "problem");
  const send = Object.assign(el("button", "Hand back this invoice"), { type: "submit", id: "send" });
  const cancel = Object.assign(el("button", "Cancel", "quiet"), { type: "button", id: "cancel" });
  form.append(list, label, input, problem, el("p", `If it is accepted today, the pay date is ${day(now.payDateIfFixedToday)}.`, "note"), send, cancel);
  const brand = el("p", "", "brand");
  brand.append(el("span", SETTINGS.shortName[0], "initial"), SETTINGS.shortName);
  main.append(brand, el("h1", "Check and hand back"), el("p", `${caller} asked us to add this for you. Nothing changes until you press the button.`), form);
  document.body.append(main);
  input.focus();
  cancel.onclick = () => resolve({ ok: false, reason: "The supplier cancelled. Nothing changed." });
  form.onsubmit = async (event) => {
    event.preventDefault();
    send.disabled = true;
    problem.hidden = true;
    try {
      const result = await post("hand-back", { invoiceNumber: now.invoiceNumber, amount, field, value: input.value, requestId });
      if (result.ok) return resolve(result);
      problem.textContent = result.reason;
    } catch {
      problem.textContent = "We could not reach the desk. Try again: the same request is never counted twice.";
    }
    problem.hidden = false;
    send.disabled = false;
    input.focus();
  };
}
