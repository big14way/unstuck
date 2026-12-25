// Builds Unstuck and the two demo desks for Vercel: node kit/build-hosted.mjs
// Then, in each folder it prints: vercel deploy --prebuilt --prod
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { buildDesk } from "./build-desk.mjs";
import { buildUnstuck } from "./build-unstuck.mjs";
import { demoDesks } from "./demo-desks.mjs";

const SITES = { unstuck: "unstuckhq", harlow: "harlowdesk", northgate: "northgatedesk" };
const address = (name) => `https://${SITES[name]}.vercel.app`;

async function output(name, build, desk) {
  const root = `dist/hosted/${SITES[name]}/.vercel/output`;
  await rm(root, { recursive: true, force: true });
  await mkdir(root, { recursive: true });
  await build(`${root}/static`);
  const routes = [{ src: "/(.*)", headers: { "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff" }, continue: true }, { handle: "filesystem" }];
  if (desk) {
    routes.splice(0, 0, { src: "/api/[a-z-]+", dest: "/api/desk" });
    const fn = `${root}/functions/api/desk.func`;
    await mkdir(fn, { recursive: true });
    await cp("kit/hosted/index.mjs", `${fn}/index.mjs`);
    for (const f of ["api", "dates", "demo", "demo-store", "desk", "holds", "money", "store"]) await cp(`kit/${f}.mjs`, `${fn}/${f}.mjs`);
    await cp("node_modules", `${fn}/node_modules`, { recursive: true, filter: (path) => !path.endsWith(".bin") });
    await writeFile(`${fn}/desk.json`, JSON.stringify(desk));
    // One region, because the cache is kept per region.
    await writeFile(`${fn}/.vc-config.json`, JSON.stringify({ runtime: "nodejs24.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, maxDuration: 10, regions: ["iad1"] }));
  }
  await writeFile(`${root}/config.json`, JSON.stringify({ version: 3, routes }));
  console.log(`dist/hosted/${SITES[name]}  ${address(name)}`);
}

const desks = {};
for (const desk of await demoDesks()) {
  desk.settings.callers = [address("unstuck")];
  desks[desk.settings.network] = address(desk.name);
  await output(desk.name, (out) => buildDesk(desk.settings, out), desk);
}
await output("unstuck", (out) => buildUnstuck(desks, out));
