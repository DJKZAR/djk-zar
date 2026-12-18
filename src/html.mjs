import { imageSource } from "./images.mjs";

export function image(src, alt, { sizes, className, priority = false } = {}) {
  if (typeof alt !== "string") throw new Error(`Missing alt text: ${src}`);
  const css = className ? ` class="${escapeHtml(className)}"` : "";
  const loading = priority ? 'fetchpriority="high"' : 'loading="lazy"';
  return `<img ${imageSource(src, sizes)} alt="${escapeHtml(alt)}"${css} ${loading}>`;
}

export function escapeHtml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
