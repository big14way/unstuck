// Turns one settings file into a payables desk site.
//   node kit/build-desk.mjs demo/harlow/desk.json --out dist/harlow [--caller https://supplier-tool.example]
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { finishSite, page } from "./site.mjs";
import { RESULT_RULES, manifest, network } from "./network.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday"];

export function checkSettings(s) {
  const bad = [];
  for (const k of ["companyName", "shortName", "contact"]) if (typeof s[k] !== "string" || !s[k].trim()) bad.push(`${k} is missing`);
  if (!/^[a-z][a-z0-9_]{2,40}$/.test(s.network || "")) bad.push("network must be lowercase letters, digits and _");
  if (!DAYS.includes(s.payDay)) bad.push(`payDay must be one of ${DAYS.join(", ")}`);
  if (!Number.isInteger(s.reviewDays) || s.reviewDays < 0 || s.reviewDays > 60) bad.push("reviewDays must be 0 to 60");
  for (const c of s.callers || []) {
    let url = null;
    try { url = new URL(c); } catch { /* reported below */ }
    if (!url || url.origin !== c) bad.push(`caller "${c}" must be an exact address such as https://example.com`);
  }
  if (bad.length) throw new Error(`desk.json: ${bad.join("; ")}.`);
}

export async function buildDesk(settings, out) {
  checkSettings(settings);
  const { companyName, shortName, contact, callers = [] } = settings;
  await rm(out, { recursive: true, force: true });
  await mkdir(path.join(out, "bridge"), { recursive: true });
  const T = path.join(HERE, "template");
  for (const f of ["desk-client.js", "site-actions.js", "desk.css"]) await cp(path.join(T, f), path.join(out, f));
  for (const f of ["bridge-actions.js", "hand-back-window.js"]) await cp(path.join(T, f), path.join(out, "bridge", f));
  // Only what the browser needs is published. Invoices and orders never are.
  await writeFile(path.join(out, "desk-settings.js"), `export const SETTINGS = ${JSON.stringify({ companyName, shortName, contact, callers }, null, 2)};\n`);
  const samples = ["Why is my invoice not paid? Give your invoice number and the exact amount."];
  const description = `Ask ${shortName} why an invoice is not paid, with its number and exact amount.`;
  const net = network({
    description, samples, name: "payables_desk", does: `Says why one supplier invoice to ${shortName} is unpaid, what would fix it and the pay date, and takes a correction the supplier confirms.`,
    instructions: `You are the payables desk of ${companyName}. Suppliers, or their assistants, ask about one invoice.
1. You need the invoice number and the exact amount. If either is missing, ask for it. Never guess.
2. If the request is only a question, call website_check_invoice once and answer from its result.
3. If the request asks to hand the invoice back and gives the missing detail, call website_check_invoice first. If nextStep is you_can_fix, and needs matches the detail given, call website_hand_back_invoice with the detail exactly as written. The supplier confirms in a window, so do not ask them to confirm in the chat. When the result has ok true, they have already confirmed: say it is accepted and that nothing is left to confirm. If website_hand_back_invoice is not among your tools, say this site can answer questions here, but corrections come through an approved supplier tool.
4. If nextStep is customer_must_act, say who must act and give the contact. If it is phone_only, pass on the advice, and never take bank details.
Answer in at most five short lines: invoice number, status, reason, what is needed, and the date, copied exactly as given (YYYY-MM-DD). Give payDateIfFixedToday only as the date it would be paid if fixed today.
${RESULT_RULES}`,
    tools: ["website_check_invoice", ...(callers.length ? ["website_hand_back_invoice"] : [])],
  });
  const man = manifest({ brand: `${shortName} payables desk`, network: settings.network, frontMan: "payables_desk", description, samples, agentTools: ["check_invoice", ...(callers.length ? ["hand_back_invoice"] : [])], color: "#1f5c46" });
  await writeFile(path.join(out, "index.html"), page({
    title: `Supplier payables desk · ${companyName}`, css: "desk.css",
    body: `<header class="bar"><span class="initial" aria-hidden="true">${esc(shortName[0])}</span>${esc(shortName)}<small>Supplier payables desk</small></header>
<main class="desk">
<div><p class="eyebrow">For Our Suppliers</p>
<h1>Waiting On An Invoice?</h1>
<p class="lead">Ask with your invoice number and its exact amount. We’ll say why it’s held, what would fix it and when it will be paid.</p>${settings.demo ? `
<p class="note">${esc(companyName)} is a made-up company for the Unstuck demo.${settings.example ? ` To try this desk, ask about ${esc(settings.example)}.` : ""}</p>` : ""}</div>
<div class="need"><h2>Before You Ask</h2><ol><li>You need<b>Invoice number and exact amount</b></li><li>We pay on<b>${settings.payDay[0].toUpperCase()}${settings.payDay.slice(1)}s</b></li><li>A person can help at<b>${esc(contact)}</b></li></ol><p class="note">We never take bank details here. A wrong amount and an unknown number get the same answer.</p></div>`,
    name: `${shortName} payables desk`, does: "Ask about one invoice at a time.",
  }));
  await finishSite(out, settings.network, net, man, "I can say why an invoice is not paid. Give me its number and exact amount.");
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, ...rest] = process.argv.slice(2);
  const opt = (n) => rest.flatMap((v, i) => (v === n ? [rest[i + 1]] : []));
  const settings = JSON.parse(await readFile(file, "utf8"));
  if (opt("--caller").length) settings.callers = opt("--caller");
  const out = opt("--out")[0] || `dist/${path.basename(path.dirname(file))}`;
  await buildDesk(settings, out);
  console.log(`Built ${settings.shortName} in ${out}`);
}
