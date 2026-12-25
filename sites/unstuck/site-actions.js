import { ledger } from "./state.js";

export function registerActions(actions) {
  actions.register({
    name: "list_invoices",
    description: "Read the visitor's unpaid invoices: number, exact amount, customer, desk (the partner tool to ask) and notes. notes is what the business has on file, such as emails that may hold a missing detail. business holds its name and VAT number. answer is what that customer's desk last said, copied by this page from the desk itself. Call it first in every message about an invoice.",
    effect: "read",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: () => ledger.list(),
  });
}
