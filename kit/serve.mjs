// Serves one built site. With a desk, it also answers the desk's two private endpoints.
import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { answer, fromOwnPage } from "./api.mjs";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

export function serve(dir, port, { desk = null, host = "127.0.0.1", onRequest = () => {} } = {}) {
  const root = path.resolve(dir);
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://local");
    let text = "";
    if (req.method === "POST") for await (const part of req) if ((text += part).length > 4000) break;
    onRequest({ port, path: url.pathname, headers: req.headers, text });
    if (desk && req.method === "POST" && url.pathname.startsWith("/api/")) {
      const { status, body } = await answer(desk, url.pathname.slice(5), text, fromOwnPage(req.headers.origin, req.headers["x-forwarded-host"] || req.headers.host));
      res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      return res.end(JSON.stringify(body));
    }
    const file = path.join(root, decodeURIComponent(url.pathname.endsWith("/") ? `${url.pathname}index.html` : url.pathname));
    try {
      if (!file.startsWith(root + path.sep)) throw new Error("outside");
      const data = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "text/plain", "Access-Control-Allow-Origin": "*" });
      res.end(data);
    } catch {
      res.writeHead(404).end("Not found");
    }
  });
  return new Promise((resolve, reject) => server.once("error", reject).listen(port, host, () => resolve(server)));
}
