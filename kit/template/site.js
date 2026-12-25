// Mounts the assistant in the page.
import { GREETING } from "./greeting.js";

const status = document.querySelector("#assistant-status");
const base = new URL("./", import.meta.url).href;

export let engine = null;

try {
  const { boot } = await import("./runtime/index.js");
  ({ engine } = await boot("#agent-app", { originUrl: base, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href }));
  const needsKey = !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
  status.textContent = needsKey ? "Needs your own AI key." : "Assistant ready.";
  const first = document.querySelector("#ns-msgs .ns-msg.bot");
  if (first) first.textContent = needsKey ? `${GREETING}\n\nTo chat, open AI Model Settings below and add your own AI key.` : GREETING;
  // The runtime opens the settings by itself when there is no key. Leave that to the visitor.
  const keys = document.querySelector("details.keys");
  if (keys) keys.open = false;
  // Name the consent card for screen readers, and put focus on it when the visitor is in the chat.
  const consent = engine.onConsent;
  engine.onConsent = async (info) => {
    const answer = consent(info);
    const card = [...document.querySelectorAll("#ns-msgs .ns-consent")].at(-1);
    const title = card?.querySelector(".ns-consent-title");
    if (title) {
      card.setAttribute("role", "group");
      card.setAttribute("aria-label", title.textContent);
      const active = document.activeElement;
      if (!active || active === document.body || active.closest("#agent-app")) {
        title.tabIndex = -1;
        title.focus();
      }
    }
    return answer;
  };
} catch (error) {
  status.textContent = "The assistant could not load. The rest of the page still works.";
  console.error("Assistant startup failed", error);
}
