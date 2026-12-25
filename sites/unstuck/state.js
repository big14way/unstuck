// The one ledger this page, its actions and its cards share.
import { BUSINESS, INVOICES } from "./invoices.js";
import { Ledger } from "./ledger.js";

export const ledger = new Ledger(BUSINESS, INVOICES);
