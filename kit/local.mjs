// Builds and serves Unstuck and the two demo customers on this computer: node kit/local.mjs
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { buildDesk } from "./build-desk.mjs";
import { buildUnstuck } from "./build-unstuck.mjs";
import { Desk } from "./desk.mjs";
import { readInvoices, readOrders } from "./import-csv.mjs";
import { serve } from "./serve.mjs";
import { MemoryStore } from "./store.mjs";

export const PORTS = { unstuck: 8180, harlow: 8181, northgate: 8183 };

export async function startAll({ onRequest, clock } = {}) {
  const stores = {}, desks = {}, servers = [], resets = [];
  for (const name of ["harlow", "northgate"]) {
    const read = (f) => readFile(new URL(`../demo/${name}/${f}`, import.meta.url), "utf8");
    const settings = JSON.parse(await read("desk.json"));
    const invoices = readInvoices(await read("invoices.csv")), orders = readOrders(await read("orders.csv"));
    const errors = [...invoices.errors, ...orders.errors];
    if (errors.length) throw new Error(`${name}:\n${errors.join("\n")}`);
    await buildDesk(settings, `dist/${name}`);
    const fresh = () => { const s = new MemoryStore(structuredClone(invoices.invoices), structuredClone(orders.orders)); stores[name] ? Object.assign(stores[name], s) : (stores[name] = s); };
    fresh();
    resets.push(fresh);
    desks[settings.network] = `http://localhost:${PORTS[name]}`;
    servers.push(await serve(`dist/${name}`, PORTS[name], { desk: new Desk(settings, stores[name], clock), host: "localhost", onRequest }));
  }
  await buildUnstuck(desks, "dist/unstuck");
  servers.push(await serve("dist/unstuck", PORTS.unstuck, { onRequest }));
  return { stores, reset: () => resets.forEach((r) => r()), stop: () => servers.forEach((s) => s.close()) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await startAll();
  console.log(`Unstuck: http://127.0.0.1:${PORTS.unstuck}/\nHarlow Hotels desk: http://localhost:${PORTS.harlow}/\nNorthgate Offices desk: http://localhost:${PORTS.northgate}/`);
}
