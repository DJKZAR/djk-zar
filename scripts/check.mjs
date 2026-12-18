import assert from "node:assert/strict";
import { attr, documents, read } from "./output.mjs";
import { redirects } from "./serve.mjs";
import { escapeHtml } from "../src/html.mjs";

const origin = "https://www.djk-zar.nl";
const pages = await documents();
const canonicalPages = new Map();
const utilities = new Set(["/404.html", "/reference.html"]);
const forms = new Map([
  ["/contact/", "680py5"], ["/en/contact-us/", "obNkx1"],
  ["/speel-met-ons-mee/", "eqOYlo"], ["/en/join-us/", "680ppB"]
]);

function one(html, pattern, message) {
  const matches = [...html.matchAll(pattern)];
  assert.equal(matches.length, 1, message);
  return matches[0][1];
}

for (const { route, html } of pages) {
  const single = (pattern, name) => one(html, pattern, `${route}: expected exactly one ${name}`);
  assert.match(html, /^<!doctype html>/, `${route}: missing doctype`);
  const lang = single(/<html lang="(nl-NL|en-GB)">/g, "document language");
  assert.equal(lang, route.startsWith("/en/") ? "en-GB" : "nl-NL", `${route}: wrong document language`);
  const main = single(/<main[^>]*id="main">([\s\S]*?)<\/main>/g, "main landmark");
  single(/<h1\b/g, "h1");
  assert.match(main, /<h1\b[^>]*>\s*[^<\s]/, `${route}: missing visible h1 text`);
  let previous = 0;
  for (const [, level] of html.matchAll(/<h([1-6])\b/g)) {
    assert.ok(Number(level) <= previous + 1, `${route}: skipped heading level before h${level}`);
    previous = Number(level);
  }
  const ids = attr(html, "id");
  assert.equal(new Set(ids).size, ids.length, `${route}: duplicate IDs`);
  for (const [tag] of html.matchAll(/<iframe\b[^>]*>/g)) {
    assert.match(tag, /\stitle="[^"]+"/, `${route}: iframe missing title`);
    assert.doesNotMatch(tag, /\s(?:frameborder|marginheight|marginwidth)=|width="100%"/);
  }
  const embeds = attr(html, "data-tally-src");
  assert.equal(embeds.length, Number(forms.has(route)), `${route}: unexpected form count`);
  if (forms.has(route)) {
    assert.equal(new URL(embeds[0]).href.split("?")[0], `https://tally.so/embed/${forms.get(route)}`, `${route}: incorrect form`);
    assert.ok(html.includes(`href="https://tally.so/r/${forms.get(route)}"`), `${route}: missing form fallback`);
  }
  assert.doesNotMatch(html, /(?:src|style)=["']http:\/\//i, `${route}: mixed active content`);
  single(/googletagmanager\.com\/gtag\/js\?id=G-YNLVDLE9C0/g, "analytics script");
  single(/gtag\('config', 'G-YNLVDLE9C0'\)/g, "analytics config");
  assert.doesNotMatch(html, /(?:src|href)="https:\/\/www\.djk-zar\.nl\/wp-content\/|wordpress|elementor/i, `${route}: legacy WordPress reference`);
  single(/<link rel="stylesheet" href="\/styles\.css\?v=22">/g, "versioned stylesheet");
  single(/<script src="\/navigation\.js\?v=12" defer><\/script>/g, "versioned navigation script");
  assert.match(html, /<details class="mobile-nav">\s*<summary class="menu-toggle"/, `${route}: menu must work without JavaScript`);

  const title = single(/<title>([^<]+)<\/title>/g, "title");
  const meta = (key) => single(new RegExp(`<meta (?:name|property)="${key}" content="([^"]+)">`, "g"), key);
  const description = meta("description");
  const robots = meta("robots");
  if (utilities.has(route)) {
    assert.match(robots, /^noindex, (?:follow|nofollow)$/);
    assert.doesNotMatch(html, /rel="canonical"|hreflang=/);
    continue;
  }

  assert.match(robots, /^index, follow(?:,|$)/, `${route}: page must be indexable`);
  assert.doesNotMatch(robots, /noindex|nofollow|none/i);
  const canonical = single(/<link rel="canonical" href="([^"]+)">/g, "canonical");
  assert.equal(canonical, `${origin}${route}`, `${route}: incorrect canonical`);
  assert.equal(meta("og:url"), canonical);
  assert.equal(meta("og:locale"), lang.replace("-", "_"));
  assert.equal(meta("twitter:card"), "summary_large_image");
  assert.deepEqual([meta("og:image:width"), meta("og:image:height")], ["1200", "630"]);
  assert.ok(meta("og:image:alt").trim());
  for (const prefix of ["og", "twitter"]) {
    assert.equal(meta(`${prefix}:title`), title);
    assert.equal(meta(`${prefix}:description`), description);
    assert.equal(meta(`${prefix}:image`), `${origin}/assets/images/djk-zar-social.png`);
  }
  const schema = JSON.parse(single(/<script type="application\/ld\+json">([^<]+)<\/script>/g, "JSON-LD"));
  assert.equal(schema["@context"], "https://schema.org");
  const graph = schema["@graph"];
  const webPage = graph.find((item) => item["@type"] === "WebPage");
  assert.ok(webPage, `${route}: missing WebPage schema`);
  assert.deepEqual([webPage.url, webPage.inLanguage, escapeHtml(webPage.name), escapeHtml(webPage.description)],
    [canonical, lang, title, description], `${route}: JSON-LD metadata mismatch`);
  assert.ok(graph.some((item) => item["@type"] === "WebSite" && item["@id"] === webPage.isPartOf["@id"]));
  const club = graph.find((item) => Array.isArray(item["@type"]) && item["@type"].includes("SportsClub"));
  assert.ok(club && club["@id"] === webPage.about["@id"], `${route}: missing linked SportsClub schema`);
  assert.equal(club.image, meta("og:image"));
  assert.equal(club.logo.url, `${origin}/assets/images/djk-zar-logo.png`);

  const links = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)];
  assert.deepEqual(links.map(([, code]) => code).sort(), ["en", "nl"], `${route}: expected both language alternates`);
  const pair = Object.fromEntries(links.map(([, code, url]) => [code, url]));
  const locale = lang.slice(0, 2);
  assert.equal(pair[locale], canonical, `${route}: missing self alternate`);
  const other = pair[locale === "en" ? "nl" : "en"];
  const switches = [...html.matchAll(/<a class="language-link" href="([^"]+)"/g)].map(([, href]) => origin + href);
  assert.deepEqual(switches, [other, other], `${route}: language switch mismatch`);
  canonicalPages.set(canonical, { title, description, pair, locale });
}

for (const route of [...utilities, ...forms.keys()]) {
  assert.ok(pages.some((page) => page.route === route), `missing required route ${route}`);
}
for (const key of ["title", "description"]) {
  const values = [...canonicalPages.values()].map((page) => page[key]);
  assert.equal(new Set(values).size, values.length, `canonical ${key} values must be unique`);
}
for (const [canonical, { pair }] of canonicalPages) {
  for (const [code, url] of Object.entries(pair)) {
    const target = canonicalPages.get(url);
    assert.equal(target?.locale, code, `${canonical}: wrong alternate target ${url}`);
    assert.deepEqual(target.pair, pair, `${canonical}: non-reciprocal alternate ${url}`);
  }
}

const sitemapUrls = [...(await read("sitemap.xml")).matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
assert.deepEqual(sitemapUrls.sort(), [...canonicalPages.keys()].sort(), "sitemap must contain every canonical exactly once");
assert.equal((await read("robots.txt")).trim(), `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml`);

const apache = await read(".htaccess");
for (const [from, to] of redirects) {
  const pattern = from.slice(1).replaceAll(".", "\\.").replace(/\/$/, "/?");
  assert.ok(apache.includes(`RewriteRule ^${pattern}$ ${origin}${to} [R=301,L,NE]`), `.htaccess: expected direct redirect ${from} → ${to}`);
}
assert.match(apache, /ErrorDocument 404 \/404\.html/);
assert.match(apache, /RewriteRule \^\(\.\+\)\$ https:\/\/www\.djk-zar\.nl\/\$1\/ \[R=301,L,NE\]/);
assert.match(apache, /\(\?:www\|static\)\\\.djk-zar/);
assert.match(apache, /HTTP:X-Forwarded-Proto/);
assert.match(apache, /Content-Security-Policy "frame-src https:\/\/tally\.so https:\/\/www\.google\.com"/);
assert.match(apache, /FilesMatch "\\\.\(\?:avif\|.*woff2\?\)\$"[\s\S]*Cache-Control "public, max-age=2592000"/);
assert.match(apache, /AddOutputFilterByType DEFLATE text\/html text\/css/);

const home = await read("index.html");
assert.match(home, /<link rel="icon" type="image\/png" href="\/assets\/images\/favicon-96\.png" sizes="96x96">/);
assert.match(home, /<a class="mobile-training-link" href="\/contact\/">.*Keertje meetrainen\?.*mobile-training-arrow.*<svg /);
assert.match(await read("en/water-polo-amsterdam/index.html"), /<a class="mobile-training-link" href="\/en\/contact-us\/">.*Join a training\?/);
for (const file of ["contact/index.html", "en/contact-us/index.html"]) assert.doesNotMatch(await read(file), /mobile-training-link/);
const navigation = await read("navigation.js");
assert.match(navigation, /scrollY >= innerHeight/);
assert.match(navigation, /addEventListener\("scroll", setTrainingLink, \{ passive: true \}\)/);
const styles = await read("styles.css");
assert.match(styles, /\.mobile-training-link \{ position: fixed; z-index: 19; top: 88px;[\s\S]*transform: translateY\(-100%\);/);
assert.match(styles, /\.mobile-training-link\.is-visible \{ visibility: visible; opacity: 1;[\s\S]*transform: translateY\(0\);/);
assert.match(styles, /\.mobile-training-arrow \{ display: grid; flex: 0 0 1\.7rem;/);
assert.match(styles, /\.mobile-training-arrow svg \{ width: \.75rem; height: \.75rem;/);
console.log(`Static build checks passed (${canonicalPages.size} canonical pages, ${pages.length} generated documents)`);
