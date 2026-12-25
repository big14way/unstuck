// Asks this site's own server about one invoice.
export async function post(name, body) {
  const response = await fetch(new URL(`./api/${name}`, import.meta.url), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`The desk answered ${response.status}.`);
  return response.json();
}

const INVOICE = {
  invoiceNumber: { type: "string", minLength: 1, maxLength: 40, description: "The invoice number, exactly as given." },
  amount: { type: "string", minLength: 1, maxLength: 20, description: "The exact total, such as 1850.00, without a currency." },
};

export const CHECK = {
  name: "check_invoice",
  description: "Look up one invoice by its number and exact amount. Returns say (the answer in words, to pass on exactly), its status (held, approved or paid), the reason, nextStep, needs (what is missing) and the dates. Call it before saying anything about an invoice. A wrong amount and an unknown number get the same answer.",
  effect: "read",
  inputSchema: { type: "object", additionalProperties: false, required: ["invoiceNumber", "amount"], properties: INVOICE },
  execute: (args) => post("check", args),
};

export const HAND_BACK_INPUT = {
  type: "object", additionalProperties: false, required: ["invoiceNumber", "amount", "field", "value"],
  properties: {
    ...INVOICE,
    field: { type: "string", enum: ["purchaseOrder", "taxId", "billToName"], description: "The value of needs from check_invoice." },
    value: { type: "string", minLength: 1, maxLength: 80, description: "The missing detail, exactly as the supplier gave it. Never invent it." },
  },
};
