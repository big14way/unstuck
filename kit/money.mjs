// Money as whole minor units (pence, cents), so no amount is ever rounded.

/**
 * Read an amount such as "1,850.00", "1850" or "£1,850.5" as minor units.
 * Returns null for anything that is not a plain positive amount.
 */
export function toMinor(text) {
  const clean = String(text ?? "").trim().replace(/^[^\d.-]+/, "").replace(/\s/g, "");
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, part = ""] = clean.replace(/,/g, "").split(".");
  const minor = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

export function fromMinor(minor, currency) {
  const text = `${Math.floor(minor / 100).toLocaleString("en-US")}.${String(minor % 100).padStart(2, "0")}`;
  return currency ? `${currency} ${text}` : text;
}
