// The one ledger this page, its actions and its cards share.
import { isCurrent, moveDate, newCopy } from "./demo.mjs";
import { BUSINESS, INVOICES } from "./invoices.js";
import { Ledger } from "./ledger.js";

const KEEP = "unstuck-demo-copy";

/** This visit's own copy of the sample invoices. Reloading keeps it; a new visit gets a new one. */
function copyCode() {
  try {
    const kept = sessionStorage.getItem(KEEP);
    if (isCurrent(kept)) return kept;
    const made = newCopy();
    sessionStorage.setItem(KEEP, made);
    return made;
  } catch {
    return newCopy();
  }
}
export const copy = copyCode();

export function startOver() {
  try { sessionStorage.removeItem(KEEP); } catch { /* nothing was kept */ }
  location.reload();
}

export const ledger = new Ledger(BUSINESS, INVOICES.map((i) => ({ ...i, number: `${i.number}-${copy}`, sentOn: moveDate(i.sentOn, copy) })));
