// Builds and serves Unstuck and the two demo customers on this computer: node kit/local.mjs
import { fileURLToPath } from "node:url";
import { buildDesk } from "./build-desk.mjs";
import { buildUnstuck } from "./build-unstuck.mjs";
import { demoDesks } from "./demo-desks.mjs";
import { DemoStore, MemoryCache } from "./demo-store.mjs";
import { Desk } from "./desk.mjs";
import { serve } from "./serve.mjs";

export const PORTS = { unstuck: 8180, harlow: 8181, northgate: 8183 };

export async function startAll({ onRequest, clock } = {}) {
  const stores = {}, desks = {}, servers = [];
  for (const { name, settings, invoices, orders } of await demoDesks()) {
    await buildDesk(settings, `dist/${name}`);
    stores[name] = new DemoStore(name, invoices, orders, new MemoryCache(), clock);
    desks[settings.network] = `http://localhost:${PORTS[name]}`;
    servers.push(await serve(`dist/${name}`, PORTS[name], { desk: new Desk(settings, stores[name], clock), host: "localhost", onRequest }));
  }
  await buildUnstuck(desks, "dist/unstuck");
  servers.push(await serve("dist/unstuck", PORTS.unstuck, { onRequest }));
  return { stores, stop: () => servers.forEach((s) => s.close()) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await startAll();
  console.log(`Unstuck: http://127.0.0.1:${PORTS.unstuck}/\nHarlow Hotels desk: http://localhost:${PORTS.harlow}/\nNorthgate Offices desk: http://localhost:${PORTS.northgate}/`);
}
