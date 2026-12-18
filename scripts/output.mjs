import { readFile, readdir } from "node:fs/promises";
import { sep } from "node:path";

export const dist = new URL("../dist/", import.meta.url);
export const read = (file) => readFile(new URL(file, dist), "utf8");

// Discover HTML independently of the sitemap so checks also cover utility pages.
export async function documents() {
  const files = (await readdir(dist, { recursive: true })).filter((file) => file.endsWith(".html")).sort();
  return Promise.all(files.map(async (file) => {
    const path = file.split(sep).join("/");
    return { file: path, route: `/${path}`.replace(/\/index\.html$/, "/"), html: await read(path) };
  }));
}

// Generated templates use quoted attributes. Match whole names, not data-src or data-id.
export function attr(html, name) {
  return [...html.matchAll(new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`, "gi"))]
    .map((match) => match[1] ?? match[2]);
}
