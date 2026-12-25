// The visitor's invoices and what each customer's desk last said. It lives in the page only.
export class Ledger extends EventTarget {
  constructor(business, invoices) {
    super();
    this.business = business;
    this.invoices = invoices.map((i) => ({ ...i, answer: null }));
  }

  list() {
    return { business: this.business, invoices: this.invoices };
  }

  /** Keep a desk's own answer, word for word. No model touches it. */
  fromDesk(desk, action, args, result) {
    const invoice = this.invoices.find((i) => i.desk === desk && i.number.toUpperCase() === String(args.invoiceNumber).trim().toUpperCase());
    if (!invoice) return;
    if (action === "check_invoice") invoice.answer = result.found ? { ...result } : { status: "not_found", reason: result.reason };
    else if (action === "hand_back_invoice" && result.ok) invoice.answer = { status: "approved", payDate: result.payDate, reference: result.reference, fixed: result.fixed };
    else if (action === "hand_back_invoice") invoice.lastTry = result.reason;
    this.dispatchEvent(new Event("change"));
  }

  /** The desk's window closed before it answered, so nobody here knows whether it was saved. */
  unknown(desk, args) {
    const invoice = this.invoices.find((i) => i.desk === desk && i.number.toUpperCase() === String(args.invoiceNumber).trim().toUpperCase());
    if (!invoice) return;
    invoice.answer = { status: "unknown", reason: "The desk's window closed before it answered. Check this invoice again." };
    this.dispatchEvent(new Event("change"));
  }
}

/** Listen to what partner desks return, at the point where the runtime receives it. */
export function listen(registry, ledger, pageBase) {
  const register = registry.register.bind(registry);
  registry.register = (scope, definition, execute, ...rest) => {
    if (new URL(scope.base).origin === new URL(pageBase).origin || !execute) return register(scope, definition, execute, ...rest);
    return register(scope, definition, async (args, context) => {
      try {
        const result = await execute(args, context);
        ledger.fromDesk(scope.network, definition.name, args, result);
        return result;
      } catch (error) {
        if (definition.effect !== "read" && /unknown/i.test(error.message)) ledger.unknown(scope.network, args);
        throw error;
      }
    }, ...rest);
  };
}
