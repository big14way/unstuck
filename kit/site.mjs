// The parts every agent site shares: the page shell, the chat mount and the event's own build check.
import { execFile } from "node:child_process";
import { cp, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export const chat = (name, does) => `<section id="assistant" class="assistant" aria-labelledby="assistant-heading">
  <h2 id="assistant-heading">${name}</h2>
  <p>${does}</p>
  <p class="note">Your messages go to the AI provider you choose in the settings below. You confirm anything that cannot be undone before it happens.</p>
  <p id="assistant-status" role="status">Connecting the assistant… If this message stays, it could not load.</p>
  <div id="agent-app">
    <div data-ns-slot="header"></div>
    <div class="assistant-panels"><div data-ns-slot="chat"></div><div data-ns-slot="agents"></div></div>
    <details class="keys"><summary>AI Model Settings</summary><div data-ns-slot="settings"></div></details>
  </div>
</section>`;

export const page = ({ title, css, body, name, does }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="${css}">
<link rel="stylesheet" href="assistant.css">
<script type="module" src="site.js"></script>
</head>
<body>
${body}
${chat(name, does)}
</main>
</body>
</html>
`;

/** Write the network files, copy the runtime, then let the event's own builder check everything. */
export async function finishSite(out, name, net, man, greeting) {
  await cp(path.join(ROOT, "vendor/runtime"), path.join(out, "runtime"), { recursive: true });
  await cp(path.join(ROOT, "kit/fonts"), path.join(out, "fonts"), { recursive: true });
  for (const f of ["site.js", "assistant.css"]) await cp(path.join(ROOT, "kit/template", f), path.join(out, f));
  await writeFile(path.join(out, "greeting.js"), `export const GREETING = ${JSON.stringify(greeting)};\n`);
  const hocon = path.join(out, `${name}.hocon`);
  await writeFile(hocon, JSON.stringify(net, null, 2));
  await writeFile(path.join(out, "agent-manifest.json"), `${JSON.stringify(man, null, 2)}\n`);
  await writeFile(path.join(out, "links.json"), `${JSON.stringify({ version: 1, networks: { [name]: {} } }, null, 2)}\n`);
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [path.join(ROOT, "vendor/scripts/build_network.mjs"), hocon, "--manifest", path.join(out, "agent-manifest.json"), "--runtime", path.join(out, "runtime")]);
    if (process.env.VERBOSE) console.log(stdout, stderr);
  } catch (error) {
    throw new Error(`The network check failed for ${name}:\n${error.stdout || ""}${error.stderr || ""}`);
  }
}
