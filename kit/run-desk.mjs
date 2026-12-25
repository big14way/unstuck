// Runs one company's desk from a folder with desk.json, invoices.csv and orders.csv:
//   node kit/run-desk.mjs my-desk [--port 8200] [--host 127.0.0.1]
import { readFile } from "node:fs/promises";
import path from "node:path";
import { buildDesk } from "./build-desk.mjs";
import { Desk } from "./desk.mjs";
import { FileStore } from "./file-store.mjs";
import { readInvoices, readOrders } from "./import-csv.mjs";
import { serve } from "./serve.mjs";

const [dir, ...rest] = process.argv.slice(2);
const opt = (name, otherwise) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : otherwise);
try {
  if (!dir) throw new Error("Give the folder that holds desk.json, invoices.csv and orders.csv.");
  const read = (f) => readFile(path.join(dir, f), "utf8");
  const settings = JSON.parse(await read("desk.json"));
  const { invoices, errors } = readInvoices(await read("invoices.csv"));
  const { orders, errors: more } = readOrders(await read("orders.csv"));
  if (errors.length || more.length) throw new Error([...errors.map((e) => `invoices.csv ${e}`), ...more.map((e) => `orders.csv ${e}`)].join("\n"));
  const out = `dist/${settings.network}`, port = Number(opt("--port", 8200)), host = opt("--host", "127.0.0.1");
  await buildDesk(settings, out);
  const store = await FileStore.open(path.join(dir, "corrections.json"), invoices, orders);
  await serve(out, port, { host, desk: new Desk(settings, store) });
  console.log(`${settings.shortName} desk: http://${host}:${port}/\n${invoices.length} invoices, ${orders.length} orders. Corrections are saved in ${path.join(dir, "corrections.json")}`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
