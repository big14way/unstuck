// What this desk shares with other sites: one private question for anyone who already
// knows the invoice, and one correction for the sites listed in desk-settings.js.
import { CHECK, HAND_BACK_INPUT } from "../desk-client.js";
import { SETTINGS } from "../desk-settings.js";
import { handBack } from "./hand-back-window.js";

export function registerActions(actions) {
  actions.register({ ...CHECK, availability: "bridge", callerOrigins: ["*"] });
  actions.register({
    name: "hand_back_invoice",
    description: "Hand a held invoice back with the missing detail added. Call check_invoice first, and only when nextStep is you_can_fix. A window opens on this site, where the supplier checks it and confirms. Returns ok true with a reference and the pay date once accepted, or ok false with the reason.",
    effect: "irreversible",
    availability: "bridge",
    callerOrigins: SETTINGS.callers,
    confirmsInWindow: true,
    inputSchema: HAND_BACK_INPUT,
    execute: handBack,
  });
}
