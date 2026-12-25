// One demo desk's private endpoints on Vercel. The invoices sit beside this file, not in the public site.
import { readFileSync } from "node:fs";
import { getCache } from "@vercel/functions";
import { answer, fromOwnPage } from "./api.mjs";
import { DemoStore } from "./demo-store.mjs";
import { Desk } from "./desk.mjs";

const { name, settings, invoices, orders } = JSON.parse(readFileSync(new URL("./desk.json", import.meta.url), "utf8"));
const cache = { get: (key) => getCache().get(key), set: (key, value, options) => getCache().set(key, value, options) };
const desk = new Desk(settings, new DemoStore(name, invoices, orders, cache));

export default {
  async fetch(request) {
    const headers = { "Cache-Control": "no-store" };
    if (request.method !== "POST") return Response.json({ error: "Send a POST request" }, { status: 405, headers });
    const { status, body } = await answer(desk, new URL(request.url).pathname.split("/").pop(), await request.text(),
      fromOwnPage(request.headers.get("origin"), request.headers.get("host") || new URL(request.url).host));
    return Response.json(body, { status, headers });
  },
};
