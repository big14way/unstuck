// The example run: the site's real agents, consent card, bridge and desks, for a visitor with no
// AI key. Only the model is replaced, by the fixed steps in next(). They read the same tool
// results a model would, so every number and date still comes from the page and the desk.
const FIELD = { purchaseOrder: "Purchase order number", taxId: "Tax or VAT number", billToName: "Company name on the invoice" };
const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const parse = (text) => { try { const v = JSON.parse(text); return v?.result ?? v; } catch { return null; } };

/** One step in place of the model: {tool, args} or {text}. */
export function next(messages, tools) {
  const names = (tools || []).map((t) => t.function.name);
  const from = messages.findLastIndex((m) => m.role === "user");
  const asked = String(messages[from]?.content || ""), results = messages.slice(from + 1).filter((m) => m.role === "tool").map((m) => String(m.content));
  return names.includes("website_check_invoice") ? deskStep(asked, results, names) : unstuckStep(asked, results, names);
}

function unstuckStep(asked, results, names) {
  if (!results.length) return { tool: "website_list_invoices", args: {} };
  const invoice = parse(results[0])?.invoices?.find((i) => asked.includes(i.number.split("-").slice(0, 2).join("-")));
  if (!invoice) return { text: "I could not find that invoice." };
  const order = /\bPO-\d+/.exec(invoice.notes)?.[0], back = /hand/i.test(asked);
  if (results.length === 1) {
    const desk = names.find((n) => n.includes(invoice.desk.split("_")[0]));
    if (!desk) return { text: "I could not reach that customer's desk." };
    return { tool: desk, args: { request: back ? `Hand back ${invoice.number} for ${invoice.amount}. ${FIELD.purchaseOrder}: ${order}.` : `Why is ${invoice.number} for ${invoice.amount} not paid?` } };
  }
  const said = parse(results[1])?.text || results[1];
  if (/^(The user declined|Skipped|Error from)/.test(said)) return { text: "The desk was not asked, so nothing changed." };
  return { text: back || !/on hold/i.test(said) ? said : `${said}\n\nYour notes have the number: ${order}. Shall I hand the invoice back with it?` };
}

function deskStep(asked, results, names) {
  const [, number, amount] = /([A-Z]+-\d+(?:-\w+)?) for ([\d.]+?)\.?(?:\s|$)/.exec(asked) || [];
  const args = { invoiceNumber: number || "", amount: amount || "" };
  if (!results.length) return { tool: "website_check_invoice", args };
  const seen = parse(results[0]), value = /: ([^:]+)\.$/.exec(asked)?.[1];
  if (!seen?.found) return { text: seen?.reason || "The desk could not check that invoice." };
  if (seen.status === "approved") return { text: `Invoice ${number} is approved. Pay date: ${day(seen.payDate)}.` };
  if (/^Hand back/.test(asked) && seen.nextStep === "you_can_fix" && names.includes("website_hand_back_invoice")) {
    if (results.length === 1) return { tool: "website_hand_back_invoice", args: { ...args, field: seen.needs, value } };
    const done = parse(results[1]);
    return { text: done?.ok ? `Invoice ${number} is accepted with ${value}. Pay date: ${day(done.payDate)}. Reference: ${done.reference}.` : `Not accepted. ${done?.reason || "Check the invoice again."}` };
  }
  return { text: `Invoice ${number} is on hold. ${seen.reason}${seen.payDateIfFixedToday ? ` If it is fixed today, the pay date is ${day(seen.payDateIfFixedToday)}.` : ""}` };
}

/** Answer in the format the runtime expects from an AI provider. */
function reply(step) {
  const delta = step.tool ? { tool_calls: [{ index: 0, id: `call_${crypto.randomUUID()}`, type: "function", function: { name: step.tool, arguments: JSON.stringify(step.args) } }] } : { content: step.text };
  const chunk = (d, finish) => `data: ${JSON.stringify({ model: "example-run", choices: [{ index: 0, delta: d, finish_reason: finish }] })}\n\n`;
  return new Response(`${chunk(delta, null)}${chunk({}, step.tool ? "tool_calls" : "stop")}data: [DONE]\n\n`, { headers: { "Content-Type": "text/event-stream", "X-Nsdeploy-LLM-Route": "mock" } });
}

/** Send one message through the real chat, with next() standing in for the model until the turn ends. */
export async function runExample(engine, text) {
  const router = `${location.origin}/example-run/v1`, realFetch = window.fetch, llm = engine.top.llm;
  const before = { key: engine.byokKey, model: engine.modelOverride, user: engine.userRouter, mock: engine.mockLLM, url: llm.baseUrl, llmKey: llm.apiKey };
  window.fetch = async (input, init) => {
    const url = String(input?.url || input);
    if (!url.startsWith(router)) return realFetch.call(window, input, init);
    const body = JSON.parse(init?.body ?? (await input.text()));
    await new Promise((r) => setTimeout(r, 500));
    return reply(next(body.messages, body.tools));
  };
  // mockLLM makes the runtime show its own "no real model" badge.
  Object.assign(engine, { mockLLM: true, byokKey: "example-run", modelOverride: "example-run", userRouter: { baseUrl: router, mock: true, publisherFunded: false } });
  Object.assign(llm, { baseUrl: router, apiKey: "example-run" });
  const bar = document.querySelector("#agent-app .ns-inputbar"), active = () => bar.dataset.turnActive === "true";
  try {
    const input = document.querySelector("#ns-input");
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector("#ns-send").click();
    const wait = async (test, ms) => { const end = Date.now() + ms; while (!test() && Date.now() < end) await new Promise((r) => setTimeout(r, 100)); };
    await wait(active, 3000);
    await wait(() => !active(), 180000);
  } finally {
    window.fetch = realFetch;
    Object.assign(engine, { mockLLM: before.mock, byokKey: before.key, modelOverride: before.model, userRouter: before.user });
    Object.assign(llm, { baseUrl: before.url, apiKey: before.llmKey });
  }
}
