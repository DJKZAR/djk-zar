import assert from "node:assert/strict";
import { attr, documents, read } from "./output.mjs";
import { redirects, withPreview } from "./serve.mjs";

await withPreview(async (base) => {
  const request = (path, method = "GET") => fetch(base + path, { method, redirect: "manual" });
  const pages = new Map();
  for (const { route, html } of await documents()) {
    const response = await request(route);
    assert.equal(response.status, 200, `${route} returned ${response.status}`);
    assert.equal(response.headers.get("cache-control"), "no-cache", route);
    assert.equal(response.headers.get("content-encoding"), "gzip", route);
    assert.equal(await response.text(), html, `${route}: wrong document`);
    pages.set(route, html);
  }
  for (const file of ["robots.txt", "sitemap.xml"]) {
    const response = await request(`/${file}`);
    assert.equal(response.status, 200, file);
    assert.equal(await response.text(), await read(file), file);
  }

  const targets = new Map();
  const linked = new Set(["/"]);
  for (const [route, html] of pages) {
    const candidates = attr(html, "srcset").flatMap((set) => set.split(",").map((item) => item.trim().split(/\s+/)[0]));
    for (const value of [...attr(html, "href"), ...attr(html, "src"), ...candidates]) {
      assert.ok(value && !/^javascript:/i.test(value), `${route}: invalid URL ${value}`);
      const url = new URL(value, base + route);
      if (url.origin !== base) continue;
      const target = url.pathname + url.search;
      if (!targets.has(target)) targets.set(target, new Set());
      targets.get(target).add(route);
      if (url.hash) {
        const fragment = decodeURIComponent(url.hash.slice(1));
        assert.ok(attr(pages.get(url.pathname) ?? "", "id").includes(fragment), `${route}: missing ${url.pathname}${url.hash}`);
      }
    }
    if (!html.includes('rel="canonical"')) continue;
    for (const [tag] of html.matchAll(/<a\b[^>]*>/g)) {
      const url = new URL(attr(tag, "href")[0], base + route);
      if (url.origin === base && url.pathname !== route) linked.add(url.pathname);
    }
  }
  for (const [route, html] of pages) {
    if (html.includes('rel="canonical"')) assert.ok(linked.has(route), `${route}: no incoming internal link`);
  }
  for (const [target, sources] of targets) {
    const response = await request(target, "HEAD");
    assert.equal(response.status, 200, `${target} returned ${response.status}; linked from ${[...sources].join(", ")}`);
    if (/\.(css|js|avif|webp|png|jpe?g|woff2|pdf|svg)(?:\?|$)/.test(target)) {
      assert.equal(response.headers.get("cache-control"), "public, max-age=2592000", target);
    }
  }

  async function checkRedirect(from, to) {
    const first = await request(`${from}?qa=1`, "HEAD");
    assert.equal(first.status, 301, `${from} must return 301`);
    assert.equal(first.headers.get("location"), `${to}?qa=1`, `${from}: wrong destination or lost query`);
    assert.equal((await request(to, "HEAD")).status, 200, `${from}: redirect chain or missing target`);
  }
  for (const [from, to] of redirects) {
    await checkRedirect(from, to);
    if (from.endsWith("/")) await checkRedirect(from.slice(0, -1), to);
  }
  for (const route of pages.keys()) {
    if (route !== "/" && route.endsWith("/")) await checkRedirect(route.slice(0, -1), route);
  }
  for (const path of ["/definitely-not-a-page/", "/en/missing/", "/missing.jpg", "/.htaccess", "/wp-content/uploads/2023/05/Machtiging-D.J.K.pd"]) {
    const response = await request(path);
    assert.equal(response.status, 404, `${path}: expected a real 404`);
    assert.equal(await response.text(), pages.get("/404.html"), `${path}: wrong 404 body`);
  }
  assert.match(pages.get("/404.html"), /name="robots" content="noindex, follow"/);
  assert.match(pages.get("/404.html"), /<nav\b/);
  console.log(`QA crawl passed (${pages.size} documents, ${targets.size} internal targets, ${redirects.size} redirects plus slash variants)`);
});
