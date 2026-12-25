// Every reason a desk can hold an invoice for, and who can clear it.
// "supplier": the business that sent the invoice can fix it here.
// "customer": someone at the customer has to act, so the desk says who.
// "phone": never changed online, because that is how invoice fraud works.
export const HOLDS = {
  missing_po: { by: "supplier", field: "purchaseOrder", says: "The invoice has no purchase order number." },
  wrong_po: { by: "supplier", field: "purchaseOrder", says: "The purchase order number on the invoice does not match an open order." },
  missing_tax_id: { by: "supplier", field: "taxId", says: "The invoice does not show your tax or VAT number." },
  wrong_bill_to: { by: "supplier", field: "billToName", says: "The invoice is addressed to the wrong company name." },
  awaiting_receipt: { by: "customer", who: "the person who ordered the work", says: "Nobody has confirmed yet that the goods or work arrived." },
  over_order: { by: "customer", who: "the buyer who raised the order", says: "The invoice is for more than the purchase order allows." },
  bank_details: { by: "phone", says: "The bank details on the invoice differ from the ones on file." },
};

export const FIELDS = {
  purchaseOrder: { label: "Purchase order number", pattern: /^[A-Z0-9][A-Z0-9 /-]{1,29}$/i },
  taxId: { label: "Tax or VAT number", pattern: /^[A-Z0-9][A-Z0-9 -]{4,19}$/i },
  billToName: { label: "Company name on the invoice", pattern: /^[\p{L}\p{N}][\p{L}\p{N} .,&'()-]{1,79}$/u },
};
