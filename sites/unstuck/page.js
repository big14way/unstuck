import { listen } from "./ledger.js";
import { ledger } from "./state.js";

const LABEL = { held: "On hold", approved: "Pay date set", paid: "Paid", not_found: "Not found", unknown: "Not sure" };

function draw() {
  document.querySelector("#invoices").replaceChildren(...ledger.invoices.map((i) => {
    const card = document.createElement("li");
    card.dataset.invoice = i.number;
    card.dataset.status = i.answer?.status || "unknown";
    const line = (tag, text) => card.append(Object.assign(document.createElement(tag), { textContent: text }));
    line("h3", `${i.number} · ${i.amount} ${i.currency}`);
    line("p", `${i.customer}. ${i.work}.`);
    line("p", i.answer ? [LABEL[i.answer.status], i.answer.payDate || i.answer.paidOn, i.answer.reason].filter(Boolean).join(": ") : "Not asked yet");
    return card;
  }));
}
ledger.addEventListener("change", draw);
draw();
// The cards work even when the assistant cannot load.
const { engine } = await import("./site.js");
if (engine) listen(engine.actions, ledger, new URL("./", import.meta.url).href);
