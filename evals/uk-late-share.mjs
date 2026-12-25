// Recounts the three figures on the Unstuck page from the UK government's payment practices data.
//   curl -L -o reports.csv https://check-payment-practices.service.gov.uk/export/csv/
//   node evals/uk-late-share.mjs reports.csv [year]
import { readFile } from "node:fs/promises";
import { parseCsv } from "../kit/import-csv.mjs";

const [file, year = "2026"] = process.argv.slice(2);
const latest = new Map();
for (const r of parseCsv(await readFile(file, "utf8"))) {
  const late = r["%_invoices_not_paid_within_agreed_terms"], id = r.company_number;
  if (!r.end_date.startsWith(year) || late === "" || !Number.isFinite(Number(late))) continue;
  // One report per company: the latest period, then the latest filing.
  const key = r.end_date + r.filing_date;
  if (!latest.has(id) || latest.get(id).key < key) latest.set(id, { key, late: Number(late) });
}
const shares = [...latest.values()].map((r) => r.late).sort((a, b) => a - b);
const quarter = shares.filter((s) => s >= 25).length;
console.log(`${shares.length} companies with a report for a period ending in ${year}`);
console.log(`Middle company: ${shares[Math.floor(shares.length / 2)]}% of invoices not paid within agreed terms`);
console.log(`${quarter} companies (${Math.round((100 * quarter) / shares.length)}%) paid 25% or more of invoices outside agreed terms`);
