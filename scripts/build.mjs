import { cp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderPage } from "../src/layout.mjs";
import { dist as out } from "./output.mjs";
const pagesDir = new URL("../src/pages/", import.meta.url);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(new URL("../src/static/", import.meta.url), out, { recursive: true });

const routes = new Set();
const canonicals = [];
for (const file of (await readdir(pagesDir)).filter((name) => name.endsWith(".mjs")).sort()) {
  const { default: page } = await import(new URL(file, pagesDir));
  if (routes.has(page.route)) throw new Error(`Duplicate route: ${page.route}`);
  if (!/^\/(?:[a-z0-9-]+\/)*(?:[a-z0-9-]+\.html)?$/.test(page.route) || page.route.endsWith("/index.html")) {
    throw new Error(`${file}: invalid or ambiguous output route: ${page.route}`);
  }
  routes.add(page.route);
  if (page.canonical) canonicals.push(page.canonical);

  const relative = page.route.slice(1) + (page.route.endsWith("/") ? "index.html" : "");
  const destination = join(fileURLToPath(out), relative);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, renderPage(page));
}

await writeFile(new URL("sitemap.xml", out), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${canonicals.map((url) => `  <url><loc>${url}</loc></url>`).join("\n")}\n</urlset>\n`);

console.log(`Built ${routes.size} pages in dist/`);
