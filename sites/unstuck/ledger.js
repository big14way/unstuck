// The visitor's invoices and what each customer's desk last said. It lives in the page only.
export class Ledger extends EventTarget {
  constructor(business, invoices) {
    super();
    this.business = business;
    this.invoices = invoices.map((i) => ({ ...i, answer: null }));
    this.log = [];
  }

  list() {
    return { business: this.business, invoices: this.invoices };
  }

  /** Note one request to a desk, for the visitor's record. */
  note(desk, sent, back) {
    this.log.unshift({ at: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }), desk, sent, back });
  }

  changed(number) {
    this.dispatchEvent(new CustomEvent("change", { detail: number }));
  }

  /** Keep a desk's own answer, word for word. No model touches it. */
  fromDesk(desk, action, args, result) {
    const invoice = this.invoices.find((i) => i.desk === desk && i.number.toUpperCase() === String(args.invoiceNumber).trim().toUpperCase());
    this.note(desk, args, outcome(result));
    if (!invoice) return this.changed();
    if (action === "check_invoice") invoice.answer = result.found ? { ...result } : { status: "not_found", reason: result.reason };
    else if (action === "hand_back_invoice" && result.ok) invoice.answer = { status: "approved", payDate: result.payDate, reference: result.reference, fixed: result.fixed };
    else if (action === "hand_back_invoice") invoice.lastTry = result.reason;
    this.changed(invoice.number);
  }

  /** The desk's window closed before it answered, so nobody here knows whether it was saved. */
  unknown(desk, args) {
    const invoice = this.invoices.find((i) => i.desk === desk && i.number.toUpperCase() === String(args.invoiceNumber).trim().toUpperCase());
    this.note(desk, args, "The window closed before an answer came back");
    if (!invoice) return this.changed();
    invoice.answer = { status: "unknown", reason: "The desk's window closed before it answered. Check this invoice again." };
    this.changed(invoice.number);
  }
}

function outcome({ ok, status, reason, payDate, paidOn }) {
  if (ok && payDate) return `Accepted after you confirmed it. Pay date ${payDate}`;
  return { held: "On hold. ", approved: `Pay date ${payDate}`, paid: `Paid on ${paidOn}` }[status]?.concat(status === "held" ? reason : "") || reason || "No answer";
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
