// The desk's two private endpoints. The invoice list stays here and is never published.
const ROUTES = { check: (desk, body) => desk.check(body), "hand-back": (desk, body) => desk.handBack(body) };

/** Whether a request came from a page on this desk's own address, which includes its confirm window. */
export function fromOwnPage(origin, host) {
  try { return !!host && new URL(origin).host === host; } catch { return false; }
}

/**
 * Answer POST /api/<name>. Returns {status, body}.
 *
 * :param own: true when the request came from this desk's own page. A correction needs it, so
 *   another website cannot send one behind the visitor's back. It does not stop a program that is
 *   not a browser: that still needs the invoice number, the exact amount and the right detail.
 */
export async function answer(desk, name, text, own) {
  if (!Object.hasOwn(ROUTES, name)) return { status: 404, body: { error: "Not found" } };
  if (text.length > 2000) return { status: 413, body: { error: "Too large" } };
  if (name === "hand-back" && !own) return { status: 403, body: { error: "Corrections are taken only in this desk's own window" } };
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return { status: 400, body: { error: "Send JSON" } };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return { status: 400, body: { error: "Send a JSON object" } };
  return { status: 200, body: await ROUTES[name](desk, body) };
}
