import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { documents } from "./output.mjs";
import { withPreview } from "./serve.mjs";

const run = promisify(execFile);
const dir = resolve("qa/lighthouse");
const summary = [];
await mkdir(dir, { recursive: true });
await run("lighthouse", ["--version"]).catch(() => {
  throw new Error("Install the Lighthouse CLI or use the temporary npm exec command in README.md.");
});

await withPreview(async (base) => {
  console.log("Route | Performance | Accessibility | Best practices | SEO | Failed audits");
  for (const { route, file, html } of await documents()) {
    const report = resolve(dir, file.replaceAll("/", "_") + ".json");
    try {
      await run("lighthouse", [base + route, "--chrome-flags=--headless=new", "--quiet", "--output=json", `--output-path=${report}`], { timeout: 120_000 });
      const { categories, audits, runtimeError, finalDisplayedUrl, lighthouseVersion, runWarnings } = JSON.parse(await readFile(report, "utf8"));
      if (runtimeError || finalDisplayedUrl !== base + route) throw new Error(runtimeError?.message ?? `Unexpected URL: ${finalDisplayedUrl}`);
      const scores = {};
      for (const id of ["performance", "accessibility", "best-practices", "seo"]) {
        if (!Number.isFinite(categories[id]?.score)) throw new Error(`Missing ${id} score`);
        scores[id] = Math.round(categories[id].score * 100);
      }
      const noindex = html.includes('name="robots" content="noindex');
      const failed = Object.values(audits).filter((a) => a.scoreDisplayMode === "binary" && a.score === 0).map((a) => a.id);
      summary.push({
        route, ...scores, noindex, failed, lighthouseVersion, runWarnings,
        lcpMs: Math.round(audits["largest-contentful-paint"].numericValue),
        cls: audits["cumulative-layout-shift"].numericValue,
        bytes: audits["total-byte-weight"].numericValue
      });
      console.log(route, ...Object.values(scores), failed.join(", "));
      if (scores.performance < 90 || scores.accessibility < 100 || scores["best-practices"] < 100 ||
          (!noindex && scores.seo < 100) || failed.some((id) => !noindex || id !== "is-crawlable")) process.exitCode = 1;
    } catch (error) {
      console.error(route, error.message);
      summary.push({ route, error: error.message });
      process.exitCode = 1;
    }
  }
});
await writeFile(resolve(dir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(`Lighthouse: ${summary.length} documents. Reports: ${dir}`);
