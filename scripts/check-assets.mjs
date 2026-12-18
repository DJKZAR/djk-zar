import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { attr, documents, read } from "./output.mjs";

const root = new URL("../dist/assets/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("asset-manifest.json", root), "utf8"));
const declared = new Set(["/assets/asset-manifest.json"]);
const images = new Map();
const sources = new Set();

for (const asset of manifest.assets) {
  assert.match(asset.path, /^\/assets\//);
  for (const source of asset.sourceUrls ?? []) {
    assert.ok(!sources.has(source), `duplicate asset source: ${source}`);
    sources.add(source);
  }
  for (const path of [asset.path, ...(asset.variants ?? [])]) {
    assert.ok(asset.files.some((file) => file.path === path), `missing manifest file: ${path}`);
  }
  for (const file of asset.files) {
    assert.match(file.path, /^\/assets\/[\w/-]+\.[\w]+$/);
    if (asset.kind === "image") {
      assert.ok(file.width > 0 && file.height > 0, `${file.path}: invalid image dimensions`);
      images.set(file.path, file);
    }
    assert(!declared.has(file.path), `duplicate asset path: ${file.path}`);
    declared.add(file.path);
    const local = new URL(file.path.replace("/assets/", ""), root);
    assert.equal((await stat(local)).size, file.bytes, `${file.path}: unexpected size`);
    if (file.format === "svg") {
      const svg = await readFile(local, "utf8");
      assert.doesNotMatch(svg, /<script|<foreignObject|<metadata|\son[a-z]+\s*=|(?:href|src)=["'](?:https?:|\/\/|data:|javascript:)/i, `${file.path}: unsafe or unsanitized SVG`);
    }
  }
}

function checkCss(text, path) {
  for (const [, value] of text.replaceAll("&quot;", '"').matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
    const url = new URL(value, `https://local.invalid${path}`);
    assert.ok(url.origin === "https://local.invalid" && declared.has(url.pathname), `${path}: unknown CSS asset ${value}`);
  }
}
for (const path of ["styles.css", "assets/fonts/fonts.css"]) checkCss(await read(path), `/${path}`);
for (const { route, html } of await documents()) {
  checkCss(html, route);
  const pictures = new Set([...html.matchAll(/<picture>\s*<source\b[^>]*srcset="[^"]+"[^>]*>\s*(<img\b[^>]*>)/g)].map(([, tag]) => tag));
  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
    const [src] = attr(tag, "src");
    const file = images.get(src);
    assert.ok(file, `${route}: unknown image ${src}`);
    const alt = attr(tag, "alt");
    assert.equal(alt.length, 1, `${route}: ${src} needs alt text or an explicit decorative alt`);
    assert.ok(alt[0] === "" || alt[0].trim(), `${route}: blank alt text for ${src}`);
    for (const key of ["width", "height"]) {
      assert.equal(attr(tag, key)[0], String(file[key]), `${route}: ${key} differs from manifest for ${src}`);
    }
    assert.ok(!tag.includes('loading="lazy"') || !tag.includes('fetchpriority="high"'), `${route}: conflicting image priority ${src}`);
    assert.ok(file.bytes < 150_000 || attr(tag, "srcset").length || pictures.has(tag), `${route}: large image without responsive variants ${src}`);
  }
  for (const [tag] of html.matchAll(/<(?:img|source)\b[^>]*\ssrcset=[^>]+>/g)) {
    for (const item of attr(tag, "srcset")[0].split(",")) {
      const [path, width] = item.trim().split(/\s+/);
      assert.ok(images.has(path), `${route}: missing responsive image ${path}`);
      if (width) {
        assert.equal(width, `${images.get(path).width}w`, `${route}: wrong responsive width for ${path}`);
        assert.ok(attr(tag, "sizes")[0], `${route}: missing sizes for ${path}`);
      }
    }
  }
}

const walk = async (directory, prefix = "/assets/") => {
  const paths = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = `${prefix}${entry.name}`;
    if (entry.isDirectory()) paths.push(...await walk(new URL(`${entry.name}/`, directory), `${path}/`));
    else paths.push(path);
  }
  return paths;
};

assert.deepEqual((await walk(root)).sort(), [...declared].sort(), "manifest must account for every deployed asset");

const optimizedSources = new Set();
for (const asset of manifest.assets.filter(asset => asset.optimization)) {
  const source = images.get(asset.path);
  const bytes = await readFile(new URL(asset.path.replace("/assets/", ""), root));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), asset.optimization.sourceSha256, `${asset.path}: stale derivatives; run the optimize-images skill`);
  optimizedSources.add(asset.path);
  assert.ok(asset.optimization.files.length, `${asset.path}: no optimized candidates`);
  let previousWidth = 0;
  for (const path of asset.optimization.files) {
    const file = images.get(path);
    assert.ok(file && asset.variants.includes(path), `${path}: missing optimized variant`);
    assert.ok(file.width > previousWidth && file.width <= source.width, `${path}: invalid candidate width or upscaling`);
    assert.ok(Math.abs(file.height - source.height * file.width / source.width) <= 1, `${path}: aspect ratio changed`);
    assert.ok(file.bytes < source.bytes && file.bytes <= 200_000, `${path}: optimized image exceeds byte budget`);
    assert.match(file.format, /^(?:webp|avif)$/);
    previousWidth = file.width;
  }
}

// Cover every generated document, srcset candidate and CSS/inline background, not just img.src.
const dist = new URL("../", root);
for (const path of (await readdir(dist, { recursive: true })).filter(path => /\.(?:html|css)$/.test(path))) {
  const text = await readFile(new URL(path, dist), "utf8");
  for (const [url] of text.matchAll(/\/assets\/images\/[a-zA-Z0-9_.-]+/g)) {
    const file = images.get(url);
    assert.ok(file, `${path}: undeclared image ${url}`);
    assert.ok(!optimizedSources.has(url), `${path}: original image used instead of optimized derivative: ${url}`);
    assert.ok(file.bytes <= 200_000, `${path}: image exceeds 200 KB budget: ${url}`);
    assert.doesNotMatch(url, /\.jpe?g$/i, `${path}: use a modern delivery format: ${url}`);
  }
}
console.log(`Asset checks passed (${manifest.assets.length} entries, ${declared.size} files, ${optimizedSources.size} optimized sources; all HTML/CSS images checked)`);
