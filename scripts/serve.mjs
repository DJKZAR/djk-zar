import { once } from "node:events";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";
import { dist } from "./output.mjs";

const root = fileURLToPath(dist);
export const redirects = new Map([
  ["/index.html", "/"],
  ["/wp-content/uploads/2021/06/Gedragsregels-en-vertrouwenspersoon-DJK-ZAR-20210620.pdf", "/assets/documents/gedragsregels-en-vertrouwenspersoon.pdf"],
  ["/wp-content/uploads/2023/05/Machtiging-D.J.K.pdf", "/assets/documents/machtiging-djk.pdf"],
  ["/en/", "/en/water-polo-amsterdam/"],
  ["/elementor-802/", "/gedragsregels/"],
  ["/en/sponsors-2/", "/en/sponsors/"]
]);
const types = {
  ".avif": "image/avif", ".css": "text/css", ".html": "text/html", ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg", ".js": "text/javascript", ".json": "application/json", ".pdf": "application/pdf",
  ".png": "image/png", ".svg": "image/svg+xml", ".txt": "text/plain", ".webp": "image/webp",
  ".woff2": "font/woff2", ".xml": "application/xml"
};

async function serve(request, response) {
  try {
    const { pathname, search } = new URL(request.url, "http://localhost");
    const path = decodeURIComponent(pathname);
    if (path.includes("\\") || path.includes("\0") || path.startsWith("//")) {
      response.writeHead(400).end();
      return;
    }
    const needsSlash = !pathname.endsWith("/") && !/\.[^/]+$/.test(pathname);
    const normalized = needsSlash ? `${pathname}/` : pathname;
    const destination = redirects.get(normalized) ?? (needsSlash ? normalized : null);
    if (destination) {
      response.writeHead(301, { Location: destination + search }).end();
      return;
    }

    const requested = join(root, path, path.endsWith("/") ? "index.html" : "");
    const found = !path.split("/").some((part) => part.startsWith(".")) &&
      (await stat(requested).catch(() => null))?.isFile();
    const file = found ? requested : join(root, "404.html");
    const ext = extname(file);
    const type = types[ext] ?? "application/octet-stream";
    const compressible = [".html", ".css", ".js", ".xml", ".svg"].includes(ext);
    const gzip = compressible && /\bgzip\b/.test(request.headers["accept-encoding"] ?? "");
    response.writeHead(found ? 200 : 404, {
      "Content-Type": type.startsWith("text/") ? `${type}; charset=utf-8` : type,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": /\.(?:avif|css|jpe?g|js|pdf|png|svg|webp|woff2)$/.test(file) ? "public, max-age=2592000" : "no-cache",
      ...(compressible && { Vary: "Accept-Encoding" }),
      ...(gzip && { "Content-Encoding": "gzip" })
    });
    if (request.method === "HEAD") response.end();
    else await pipeline(createReadStream(file), ...(gzip ? [createGzip()] : []), response);
  } catch (error) {
    if (response.headersSent) response.destroy();
    else response.writeHead(error instanceof URIError ? 400 : 500).end();
  }
}

// Bind first, then give QA the actual port. Never crawl a different process by accident.
export async function withPreview(run, port = Number(process.env.QA_PORT || 0)) {
  const server = createServer(serve).listen(port, "127.0.0.1");
  await once(server, "listening");
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173);
  createServer(serve).listen(port, "127.0.0.1", () => console.log(`Preview: http://127.0.0.1:${port}`));
}
