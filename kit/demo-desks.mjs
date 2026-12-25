// Reads the two made-up customers in demo/.
import { readFile } from "node:fs/promises";
import { readInvoices, readOrders } from "./import-csv.mjs";

export async function demoDesks() {
  return Promise.all(["harlow", "northgate"].map(async (name) => {
    const read = (f) => readFile(new URL(`../demo/${name}/${f}`, import.meta.url), "utf8");
    const settings = JSON.parse(await read("desk.json"));
    const { invoices, errors } = readInvoices(await read("invoices.csv"));
    const { orders, errors: more } = readOrders(await read("orders.csv"));
    if (errors.length + more.length) throw new Error(`${name}:\n${[...errors, ...more].join("\n")}`);
    return { name, settings, invoices, orders };
  }));
}
