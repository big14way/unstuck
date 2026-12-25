import assert from "node:assert/strict";
import test from "node:test";
import { answer, fromOwnPage } from "../kit/api.mjs";
import { checkSettings } from "../kit/build-desk.mjs";
import { next } from "../sites/unstuck/guided.js";
import { Ledger, listen } from "../sites/unstuck/ledger.js";

const settings = { companyName: "Test Ltd", shortName: "Test", network: "test_desk", contact: "a@test.example", payDay: "friday", reviewDays: 2, callers: ["https://unstuck.example"] };
const args = { invoiceNumber: "bc-1", amount: "10.00" };

/** A registry like the runtime's, holding one partner action that answers with `reply`. */
function setup(reply, { effect = "read", name = "check_invoice", base = "https://desk.example" } = {}) {
  const ledger = new Ledger({}, [{ number: "BC-1", desk: "test_desk" }, { number: "BC-2", desk: "other_desk" }]);
  const registry = { register: (scope, definition, execute) => execute };
  listen(registry, ledger, "https://unstuck.example/");
  const run = registry.register({ base, network: "test_desk" }, { name, effect }, async () => { if (reply instanceof Error) throw reply; return reply; });
  return { ledger, run, saved: () => ledger.invoices[0].answer };
}

test("the card keeps the desk's own words and date", async () => {
  const reply = { found: true, status: "approved", payDate: "2027-01-15", reason: "" };
  const { run, saved } = setup(reply);
  assert.deepEqual(await run(args), reply);
  assert.deepEqual(saved(), reply);
});

test("one customer's desk cannot change another customer's invoice", async () => {
  const { ledger, run } = setup({ found: true, status: "paid" });
  await run({ ...args, invoiceNumber: "BC-2" });
  assert.equal(ledger.invoices[1].answer, null);
});

test("this page's own actions never count as a desk's answer", async () => {
  const { run, saved } = setup({ found: true, status: "paid" }, { base: "https://unstuck.example" });
  await run(args);
  assert.equal(saved(), null);
});

test("a refused hand-back leaves the answer alone; a lost one says not sure", async () => {
  const back = { name: "hand_back_invoice", effect: "irreversible" };
  const refused = setup({ ok: false, reason: "No." }, back);
  await refused.run(args);
  assert.equal(refused.saved(), null);
  const lost = setup(new Error("Action bridge closed; outcome unknown."), back);
  await assert.rejects(lost.run(args));
  assert.equal(lost.saved().status, "unknown");
});

test("the desk's endpoints refuse what they do not expect", async () => {
  const desk = { check: async (b) => ({ got: b.invoiceNumber }) };
  assert.equal((await answer(desk, "check", '{"invoiceNumber":"A"}')).body.got, "A");
  for (const [name, text, status] of [["constructor", "{}", 404], ["check", "x", 400], ["check", "[]", 400], ["check", "null", 400], ["check", `"${"x".repeat(2001)}"`, 413]]) {
    assert.equal((await answer(desk, name, text)).status, status);
  }
});

test("desk settings are checked, and each problem is named", () => {
  checkSettings(settings);
  for (const [key, value] of [["payDay", "sunday"], ["reviewDays", "2"], ["network", "Bad Name"], ["companyName", ""], ["callers", ["https://unstuck.example/"]], ["callers", ["*"]]]) {
    assert.throws(() => checkSettings({ ...settings, [key]: value }), /desk\.json/, key);
  }
});

test("the example run copies its facts from what the tools returned", () => {
  const tools = (...names) => names.map((name) => ({ function: { name } }));
  const list = JSON.stringify({ status: "succeeded", result: { invoices: [{ number: "BC-1042-B7QXK", amount: "1850.00", desk: "harlow_hotels_desk", notes: "the order is PO-9" }] } });
  const user = (content) => ({ role: "user", content }), tool = (content) => ({ role: "tool", content });
  const mine = tools("website_list_invoices", "harlow_desk");
  assert.equal(next([user("Why is BC-1042 late?")], mine).tool, "website_list_invoices");
  assert.equal(next([user("Why is BC-1042 late?"), tool(list)], mine).args.request, "Why is BC-1042-B7QXK for 1850.00 not paid?");
  const back = next([user("Hand BC-1042 back"), tool(list)], mine).args.request;
  const desk = tools("website_check_invoice", "website_hand_back_invoice"), held = tool(JSON.stringify({ found: true, status: "held", nextStep: "you_can_fix", needs: "purchaseOrder", reason: "No order." }));
  assert.deepEqual(next([user(back)], desk).args, { invoiceNumber: "BC-1042-B7QXK", amount: "1850.00" });
  assert.deepEqual(next([user(back), held], desk).args, { invoiceNumber: "BC-1042-B7QXK", amount: "1850.00", field: "purchaseOrder", value: "PO-9" });
  assert.match(next([user(back), held, tool(JSON.stringify({ ok: false, reason: "Not that one." }))], desk).text, /Not accepted. Not that one/);
  assert.match(next([user("Why is BC-1042 late?"), tool(list), tool("The user declined")], mine).text, /nothing changed/);
});

test("a correction is taken only from the desk's own page", async () => {
  const desk = { check: async () => ({ found: true }), handBack: async () => ({ ok: true }) };
  assert.equal((await answer(desk, "hand-back", "{}", fromOwnPage("https://unlisted.example", "desk.example"))).status, 403);
  assert.equal((await answer(desk, "hand-back", "{}", fromOwnPage(undefined, "desk.example"))).status, 403);
  assert.equal((await answer(desk, "hand-back", "{}", fromOwnPage("https://desk.example", "desk.example"))).body.ok, true);
  assert.equal((await answer(desk, "check", "{}", false)).body.found, true);
});
