// The desk's two private endpoints. The invoice list stays here and is never published.
const ROUTES = { check: (desk, body) => desk.check(body), "hand-back": (desk, body) => desk.handBack(body) };

/** Answer POST /api/<name>. Returns {status, body}. */
export async function answer(desk, name, text) {
  if (!Object.hasOwn(ROUTES, name)) return { status: 404, body: { error: "Not found" } };
  if (text.length > 2000) return { status: 413, body: { error: "Too large" } };
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return { status: 400, body: { error: "Send JSON" } };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return { status: 400, body: { error: "Send a JSON object" } };
  return { status: 200, body: await ROUTES[name](desk, body) };
}
