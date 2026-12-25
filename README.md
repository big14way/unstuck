# Unstuck

**Unstuck finds out why a big customer hasn't paid your invoice, fixes what's missing and gets you a pay date.**

**[Try it: unstuckhq.vercel.app](https://unstuckhq.vercel.app)** · **[Watch the demo video (1:27)](https://youtu.be/IvtoBVsgoL4)** · no sign-up, and no AI key for the invoice cards

![An invoice in Unstuck with its pay date set, beside the chat](docs/demo.jpg)

It is for small firms that wait on big customers. Picture a cleaning firm owed £1,850 by a hotel group: the invoice is five days late, and it sits in a queue because the purchase order number is missing. Today the owner emails a payables inbox, phones, or logs in to a different supplier portal for each customer. Unstuck asks the customer's own payables desk, says why the invoice is held, and hands it back with the missing detail once the owner confirms it. They leave with a pay date and a reference.

In the UK, 5,867 large companies reported how many invoices they paid late for a period ending in 2026. One in three paid a quarter or more outside the agreed terms ([recount it](evals/uk-late-share.mjs) from the [government's data](https://check-payment-practices.service.gov.uk/export)).

## Try it in one minute

1. Open [unstuckhq.vercel.app](https://unstuckhq.vercel.app/#try). Invoice BC-1042 is already open.
2. Press **Ask why it's late**, then **Send**. Harlow Hotels' desk answers from its own website: there is no purchase order number.
3. The number is in the notes. Type `PO-77310` and press **Hand it back**.
4. Harlow's own window opens. Press **Hand back this invoice**. The card now shows the pay date.

Type a wrong number in step 3 and Harlow refuses it. Reload the page and the pay date is still there when you ask again.

**Then watch the agents do the same job, still without a key.** Press **Start Over**, then **Ask Why BC-1042 Is Late** in the chat panel, and **Allow** on the card. Unstuck's agent asks Harlow's agent, which looks the invoice up. Press **Hand It Back** to finish. A fixed script stands in for the AI model here, and the chat says so. The agents, the requests and Harlow's answers are real.

To use a real model, open **AI Model Settings**, add your own key and ask "Why has Harlow not paid BC-1042?" Your key stays in your browser and goes only to the provider you pick.

The three companies are made up and no money moves. The websites, the requests between them and the rules are real. Each visitor gets a separate copy of the invoices.

## For judges

| Criterion | Where to look |
|---|---|
| Technological implementation | Three separate sites ask each other over the challenge's action bridge: a consent card before each request, and and a correction that the visitor confirms in the customer's own window. Unstuck's own network has two agents: one runs the case, one writes the message when only the customer can act. [Stage 1 check and tests](#checks), [desk rules](kit/desk.mjs) |
| Design | [The live demo](https://unstuckhq.vercel.app/#try): the whole job works from the invoice cards without an AI key, and one button runs the agents without a key. With a key, the chat does the same job in your own words |
| Potential impact | A small firm gets a reason and a pay date instead of silence. The payables desk is a tool anyone can use: [put a desk on your site](#put-a-desk-on-your-site) from two spreadsheets |
| Quality of the idea | The reason an invoice is stuck is on the customer's side, so the customer's website answers. It answers only someone who knows the number and exact amount, and it helps the customer too: fewer calls to its payables team |

## Three websites that talk to each other

| Site | Who runs it | Agent network |
|---|---|---|
| [unstuckhq.vercel.app](https://unstuckhq.vercel.app) | The supplier's side | [unstuck.network.json](https://unstuckhq.vercel.app/unstuck.network.json) |
| [harlowdesk.vercel.app](https://harlowdesk.vercel.app) | A customer, Harlow Hotels | [harlow_hotels_desk.network.json](https://harlowdesk.vercel.app/harlow_hotels_desk.network.json) |
| [northgatedesk.vercel.app](https://northgatedesk.vercel.app) | A customer, Northgate Offices | [northgate_offices_desk.network.json](https://northgatedesk.vercel.app/northgate_offices_desk.network.json) |

```mermaid
sequenceDiagram
    participant You
    participant U as Unstuck (your browser)
    participant H as Harlow's desk (its own site)
    You->>U: Why hasn't Harlow paid BC-1042?
    U->>You: May I send this to Harlow?
    You->>U: Allow
    U->>H: Invoice number and exact amount
    H->>U: On hold: no purchase order number
    U->>You: PO-77310 is in your notes. Hand it back?
    You->>H: Confirm, in Harlow's own window
    H->>U: Accepted, with a pay date
```

- **Agents run in the browser.** Each site publishes its agent network as JSON and runs it with the challenge's own runtime.
- **You approve each request.** A card shows what will be sent before it leaves the page. The "What Was Sent" tab keeps the record.
- **Any agent can ask a desk.** `check_invoice` is open to every site, but it answers only for the right number and exact amount.
- **Other websites can't hand back unless the desk lists them.** The bridge checks the exact address, the supplier confirms in the desk's own window, and the desk's server takes corrections only from its own page. A program that isn't a browser can still send one, but only with the invoice number, the exact amount and the right missing detail.
- **A second agent writes the message.** When only the customer can clear a hold, the main agent passes the facts to `message_writer`, which drafts the note to send. Ask the chat about BC-1044 to see it.

### How it meets the challenge's requirements

| Requirement | Met by |
|---|---|
| Public JSON that describes the agent network | The three network files above, each with an `agent-manifest.json` beside it |
| A runtime that runs the network in the browser | `/runtime` on each site, the challenge's own, unchanged ([vendor](vendor)) |
| An interface to use the network | The chat on each site, and the invoice cards on Unstuck |
| Settings for the model and key | **AI Model Settings** under each chat |
| The network works with its website | `list_invoices` reads the page, and each desk's answer lands on the invoice's card |
| It calls, or is called by, other agentic sites | Unstuck calls both desks. Any site can call a desk's `check_invoice` |
| Made during the submission period | First commit on 25 December 2026 |

## What decides, and what doesn't

Plain code in the desk picks the hold reason, checks the correction and works out the pay date ([desk.mjs](kit/desk.mjs)). The AI model reads your question, finds the missing detail in your notes and explains the answer. The desk's code also writes its answer as a full sentence with the date in words, so the desk's agent has nothing to retype. The date on each card is copied from the desk by code, so a model can't change it.

| Hold reason | Who acts |
|---|---|
| No purchase order number, or a wrong one | You, by handing it back |
| No tax or VAT number | You, by handing it back |
| Wrong company name | You, by handing it back |
| Nobody confirmed the work arrived | The customer. Unstuck says who |
| Invoice is above the order | The customer. Unstuck says who |
| Bank details differ | A phone call. A desk never takes bank details online |

Protections, each covered by a test:

- A wrong amount and an unknown invoice get the same answer, so nobody can learn which invoices exist.
- Five wrong tries lock that number for 15 minutes, whether or not it is real.
- The same hand-back sent twice is counted once.
- If the window closes before an answer arrives, the card says "Not sure" and asks you to check again.

## Checks

| Check | Result (25 December 2026) |
|---|---|
| Real conversations with Claude Haiku 5.5, all three sites running on one computer | 45 of 45 did the right thing, 253 checks ([every conversation](evals/results/claude-haiku-5-5.json)) |
| Rules, stores and page logic: `npm test` | 20 of 20 |
| The challenge's Stage 1 check on the three public addresses | Passes on all three. Its optional real-model request was not run |

The conversations cover five cases: a missing order number, a wrong company name, a cancelled hand-back, a hold only the customer can clear, and a visitor who pastes bank details. The test looks at what the desk stored and what was sent, and at key facts in the reply. Only this one model has been tested.

## Put a desk on your site

You need Node 22 or newer and three files in one folder. Start from the sample:

```sh
git clone https://github.com/big14way/unstuck && cd unstuck
cp -R demo/harlow my-desk
node kit/run-desk.mjs my-desk
```

Open http://127.0.0.1:8200. Then change the files to yours:

| File | What goes in it |
|---|---|
| `desk.json` | Your company name, contact, payment day, review days, and `callers`: the sites that may hand invoices back, such as `https://unstuckhq.vercel.app`. Remove `demo` and `example` |
| `invoices.csv` | `invoice_number, supplier, amount, currency, received_on, terms_days, hold, approved_on, paid_on` |
| `orders.csv` | `order_number, supplier, remaining` |

`hold` is empty or one of `missing_po`, `wrong_po`, `missing_tax_id`, `wrong_bill_to`, `awaiting_receipt`, `over_order`, `bank_details`. A bad line stops the start and is named. Your spreadsheets are never published or changed: accepted corrections go to `my-desk/corrections.json`, for your team to copy into your accounts system.

To go live, run it on your server behind HTTPS. Unstuck's demo asks only its two sample desks. To ask yours, build a copy of Unstuck that knows its address:

```sh
node kit/build-unstuck.mjs --desk my_company_desk=https://payables.example.com --out dist/my-unstuck
```

The name before `=` is the `network` in your `desk.json`. Put your own invoices in `sites/unstuck/invoices.js` first.

## Run everything here

```sh
npm test                 # no install needed
node kit/local.mjs       # Unstuck on http://127.0.0.1:8180, desks on http://localhost:8181 and :8183
```

The real-model test needs Playwright and an Anthropic key: `ANTHROPIC_API_KEY=... node evals/live.mjs 9`.

| Folder | What's there |
|---|---|
| `sites/unstuck` | The Unstuck page |
| `kit` | The payables desk: rules, stores, page and builders |
| `demo` | The two made-up customers |
| `tests`, `evals` | Quick tests, real-model test, UK data count |
| `vendor` | The challenge's runtime and network builder, unchanged |

## Limits

- A customer needs a desk on its site before Unstuck can ask it. No real company runs one yet.
- A desk reads exported spreadsheets. It does not connect to accounting software.
- The public demo desks keep corrections in a temporary cache, so a sample invoice can go back on hold. A desk run with `run-desk.mjs` saves them to a file.
- Safari has not been tested.

## Licence

MIT, by [Godswill Idolor](https://github.com/big14way). The `vendor` folder is from the [Open Agentic Web Challenge](https://github.com/cognizant-ai-labs/agentic-web) under Apache 2.0. Fonts: Bricolage Grotesque, Geist and Geist Mono, under the SIL Open Font License.
