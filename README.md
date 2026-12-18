<p align="center">
  <img src="docs/images/djk-zar-logo-250.png" alt="DJK-ZAR logo" width="250" height="250">
</p>

# DJK-ZAR Water Polo Amsterdam

DJK-ZAR is a historic water polo club in Amsterdam West and a seven-time Dutch national champion.
Since 2018, the club has focused entirely on water polo, with five men’s teams and one women’s team competing at multiple levels.
The teams train and play at the Mercatorbad, combining competitive sport with a welcoming social community for new members.

Dependency-free static site for [djk-zar.nl](https://www.djk-zar.nl/), generated with a small Node.js build step.

## Requirements

- Node.js 22 or newer

No package installation is required.

## Development

```sh
npm run build       # clean build into dist/
npm run check       # build, structural checks, asset checks, and secret scan
npm run qa          # check plus a crawl of all HTML, assets, redirects and 404s
npm run preview     # serve dist/ at http://127.0.0.1:4173
```

Source pages live in `src/pages/`, shared rendering in `src/layout.mjs`, and static files in `src/static/`. The generated `dist/` directory is disposable and is not committed.

See [`docs/architecture-hosting.md`](docs/architecture-hosting.md) for the page and hosting contract. Assets are documented in [`docs/assets.md`](docs/assets.md).

## Local Lighthouse audit

The optional audit needs recent Chrome or Chromium and a Lighthouse CLI on `PATH`. Set `CHROME_PATH` to select the browser executable. Run `npm run lighthouse`, or use a temporary CLI without adding a site dependency:

```sh
npm exec --yes --package=lighthouse@13.0.3 -- npm run lighthouse
```

This runs `npm run qa` first. It then tests every generated HTML file in sequence using the default mobile profile. Do not rebuild `dist/` during the audit. The preview uses a free loopback port unless you set `QA_PORT`. It serves gzip and cache headers, but does not execute Apache rules. The browser requests real third-party resources, including Analytics, Maps and Tally.

Read `qa/lighthouse/summary.json` for scores, transfer sizes, LCP and layout shifts. The full JSON reports contain request details. Keep them private and out of Git. The command fails on audit errors, performance below 90, or accessibility, best practices or indexable SEO below 100. It allows the expected crawlability failure on the two `noindex` documents. Check diagnostics even when the scores pass. Local lab results do not measure production latency or field Core Web Vitals.

## Agent-first workflow

Repository rules are in [`AGENTS.md`](AGENTS.md). Substantial features use one task at a time from [`plan/`](plan/README.md), created from [`plan/TEMPLATE.md`](plan/TEMPLATE.md). Page work treats SEO, sitemap membership, language alternates, accessibility, and browser verification as acceptance requirements.

## Deployment

Deploy only the contents of `dist/`, including `.htaccess`, to an Apache document root. Local FTP credentials belong in the ignored `.env.deploy`, copied from `.env.deploy.example`. Never commit the populated file.

## Security

`npm run check` scans tracked and non-ignored untracked files for common credential patterns. Before making the repository public, review the full Git history as well. If a real credential has ever been committed, revoke it and rewrite the history before publishing.

## License

Copyright DJK-ZAR. All rights reserved. See [`LICENSE`](LICENSE). Third-party fonts retain their own licenses under `src/static/assets/fonts/`.
