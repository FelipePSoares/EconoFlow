# Security exceptions

This document is the single source of truth for the npm advisories that the
repository deliberately accepts. `scripts/audit-gate.mjs` runs on every pull
request for `easyfinance.client` and `econoflow-mobile` and **fails the build**
when `npm audit` reports a `high` or `critical` advisory that is not listed in the
table below. Adding a row here is the only way to accept an advisory, and it
should only ever be done when the advisory genuinely cannot be patched from
inside this repository.

> Adding a row is a documented decision, not a fix. Prefer upgrading.

## Accepted advisories

Every row below was re-checked against the GitHub Advisory Database and against the
lock files on 2026-12-10, after the consolidated dependency sweep that replaced the
grouped Dependabot pull requests.

| GHSA | Severity | Packages | Reason it cannot be patched here |
|------|----------|----------|----------------------------------|
| GHSA-vfj7-8cjw-p6xm | high | braces, @angular/build, chokidar, micromatch, jest-editor-support, jest-message-util, @jest/console, @jest/test-result, karma, karma-jasmine, karma-jasmine-html-reporter | `braces@3.0.3` (published 2024-05-21) is the newest release on npm and the advisory covers `<= 3.0.3` with no patched version published. Both lock files resolve that exact version, and it reaches them only through build and test tooling (`karma` → `chokidar`/`micromatch`, and the `@angular/build` watcher) as a devDependency; application code never processes brace patterns. GitHub withdrew this advisory on 2026-10-23, but it is still reported by `npm audit`, so the row has to stay until the withdrawal reaches the registry feed `npm audit` reads. |
| GHSA-c6wh-w8c3-cv3g | moderate | glob, @angular/build, karma, karma-jasmine, karma-jasmine-html-reporter, rimraf, test-exclude, babel-plugin-istanbul, jest-editor-support, jest-snapshot, @jest/transform | The mobile lock file is on `glob@15.0.3`; the client cannot move off `glob@7.2.3`. Karma 6.4.4 (`lib/file-list.js`) constructs `new (require('glob').Glob)(pattern, { sync: true })` and reads `.found` / `.statCache`, and the patched line replaced that synchronous class API with `globSync`/iteration, so pinning `14.0.6` or newer makes `ng test` resolve no file at all. The vulnerable copy is reachable only from the Karma builder and the Jest coverage chain, never from application code, and every pattern it sees is repository-controlled (`angular.json`/`tsconfig.spec.json`), not user input. Removable when the suite moves to the `@angular/build:unit-test` builder (Vitest runner, already shipped in `@angular/build` 22.3) or Karma is dropped. |
| GHSA-528h-pc64-c93x | moderate | stream-json, detox, bunyamin, jest-environment-emit | `stream-json` 3.6.0+, the first patched line, is ESM-only and renamed its entry points: `stream-json/jsonl/Parser` became `jsonl/parser.js` and `streamers/StreamArray.js` became `streamers/stream-array.js`. Detox 20.51.4 (`DetoxJSONLParser`) and `bunyamin` (through `jest-environment-emit`) `require()` the old CommonJS paths, so the pin throws `ERR_MODULE_NOT_FOUND` as soon as Detox loads. `stream-json` is a devDependency of the Detox e2e harness and application code never imports it. Removable when Detox ships a release built against `stream-json` 3. |
| GHSA-hqr4-qq8f-hg3x | moderate | stream-json, detox, bunyamin, jest-environment-emit | Same package, same ESM/entry-point incompatibility as GHSA-528h-pc64-c93x, and unresolved for the same reason. Removable with the same Detox upgrade. |
| GHSA-mjw6-4jj6-33hc | moderate | stream-json, detox, bunyamin, jest-environment-emit | Same package, same ESM/entry-point incompatibility as GHSA-528h-pc64-c93x, and unresolved for the same reason. Removable with the same Detox upgrade. |
| GHSA-4x64-245j-54h4 | moderate | css-what, css-select, react-native-svg, react-native-qrcode-svg | The mobile lock file resolves `css-what@6.2.2` under `react-native-svg@15.16.1` → `css-select@5.2.2`. The only patched release, `css-what@8.1.0`, is ESM-only while `css-select@5` is CommonJS and destructures `parse`/`SelectorType` out of `require('css-what')`, so forcing it breaks SVG rendering (the QR codes go through `react-native-svg`). `easyfinance.client` did move to `8.1.0` because `beasties` consumes the ESM build. The advisories need attacker-controlled selector text; this app never parses SVG or CSS from the network — React Native SVG only reads the QR markup the app generates itself. Removable when `react-native-svg` upgrades to `css-select` 7. |
| GHSA-2xp8-p559-r942 | moderate | css-what, css-select, react-native-svg, react-native-qrcode-svg | Same package and the same ESM-only patched release as GHSA-4x64-245j-54h4, so it is accepted for the same reason and removed by the same upgrade. |
| GHSA-9j36-46c5-8qff | moderate | css-what, css-select, react-native-svg, react-native-qrcode-svg | Same package and the same ESM-only patched release as GHSA-4x64-245j-54h4, so it is accepted for the same reason and removed by the same upgrade. |

Only the GHSA column, the severity column and the comma-separated package column
are parsed; the last column is human-readable rationale. Carriers (`karma`,
`detox`, `bunyamin`, `@angular/build`, `react-native-svg`, `react-native-qrcode-svg`)
are named because they appear in the `npm audit` trace, not because they carry an
advisory of their own.

## Advisories that need no exception

The audit gate fails only on `high` and `critical`. After the 2026-12-10 sweep
neither lock file reports an advisory in those bands: `easyfinance.client` is down
to the `glob` chain above and `econoflow-mobile` to the `stream-json` and
`css-what` rows, every one of them `moderate` and confined to build/test tooling
except `css-what`, which the app cannot reach with untrusted input.

A row should be deleted rather than rewritten when its advisory stops being
reported - the gate fails on anything not listed, so a stale row costs nothing
until somebody assumes it is still accurate.

## Advisories fixed on 2026-12-10

The consolidated sweep replaced the nine grouped Dependabot pull requests and
pinned the patched releases in the `overrides` block where no dependency range
admits them.

| Area | Change |
|------|--------|
| Dependency sweep (client) | Angular `22.3.0`/`22.3.2` → `22.3.1`/`22.3.3`, TypeScript-ESLint `8.72.0` → `8.74.0`, Cypress `16.2.1` → `16.5.1`, and the 29 minor/patch bumps of the grouped PR |
| Dependency sweep (mobile) | Expo `58.0.20` → `58.1.2`, React Native `0.88.0` → `0.88.1`, Sentry `8.28.0` → `8.37.0`, and the 39 minor/patch bumps of the grouped PR |
| `ws` (both) | `7.5.11` → `7.5.15` and `8.21.0`/`8.23.0` → `8.23.2` (memory exhaustion DoS, GHSA-37g9-w4hg-h9qr) |
| `cross-spawn` (both) | `7.0.6` → `7.1.2` (Windows command injection, GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f) |
| `node-forge` (mobile) | `1.4.2` → `1.4.4` (GHSA-86w9-cpqp-85rv, GHSA-6889-vf6x-f3g5, GHSA-w4xr-hqv8-ch44, GHSA-j8rw-jp99-435v, GHSA-6cv4-p8m7-4r25, GHSA-w73w-hhm4-q25p) |
| `terser` (mobile) | `5.48.0` → `5.51.4` (sourcemap `sourcesContent` leak, GHSA-6jpm-p5cq-9q44) |
| `fast-xml-parser` (mobile) | `5.11.2` → `5.12.1` (GHSA-474x-hrwr-fgx4, GHSA-7cfw-w2rf-f3jc) |
| `glob` (mobile) | `6`/`7`/`8`/`10`/`13` → `15.0.3` (GHSA-3g3m-2fjr-6pw4, GHSA-qxr8-q827-836c, GHSA-c6wh-w8c3-cv3g) |
| `minimatch` (both) | `9`/`10` → `11.0.12` (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4) |
| `css-what` (client) | `8.0.0` → `8.1.0` (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff) |
| `zod` (mobile) | the leftover `3.25.76` copy is gone: `@expo/cli` `58.1.24` no longer depends on zod (GHSA-mrhx-c7xc-m3w5) |
| `decode-uri-component` / `query-string` (mobile) | the chain is gone: `@react-navigation/native` `7.5.3` → `@react-navigation/core` `7.25.1`, which drops `query-string` (GHSA-vcc3-ghjq-m6fr, GHSA-qr28-fpjm-wq7f) |
| Dead pins (client) | removed `hono` and `ip-address`, which no longer matched anything in the dependency tree |
| `jasmine-core` (client) | held at `6.3.0`: `7.0.2` makes zone.js's Jasmine patch throw `Cannot assign to read only property 'describe'` before a single spec runs, and the latest `zone.js` (`0.16.4`) does not fix it |

## Advisories fixed on 2026-10-02

Every other advisory that was open on 2026-10-02 is fixed by pinning the patched
releases in the `overrides` block of `easyfinance.client/package.json` and
`econoflow-mobile/package.json`, together with the version bumps in the
`dependencies`/`devDependencies` blocks:

| Area | Change |
|------|--------|
| Angular SSR | `@angular/*` `22.1.2` → `22.2.1` (SSR XSS, SSRF, DoS, router matrix-parameter DoS) |
| Dev server (Vite) | `vite` → `8.3.5` (launch-editor command execution, `fs.existsSync` bypass on Windows, cross-origin script execution, out-of-scope file disclosure; all cover `8.3.0`–`8.3.2`) |
| HTTP request parsing | `qs` → `6.17.1` |
| URL parsing | `fast-uri@3` → `3.1.9`, `browserslist` → `4.29.5`, `baseline-browser-mapping` → `2.11.34` |
| Build workers | `piscina` → `5.3.2` |
| Dev server / SSR helpers | `engine.io` → `6.6.11` |
| Brace expansion | `brace-expansion@1` → `1.1.21`, `brace-expansion@5` → `5.0.12` |
| YAML parsing | `js-yaml@3` → `3.15.2` |
| Datetime formatting | `moment` → `^2.31.0` |
| IP spoofing via IPv4-mapped IPv6 trust subnets (`express` → `proxy-addr`) | `proxy-addr` → `2.0.8` |
| Event-loop DoS through indexed source-map sections (`postcss`/`sass` → `source-map-js`) | `source-map-js` → `1.2.2` |
| HTTP client (mobile) | `axios` → `^1.20.0` |
| XML parsing (mobile) | `@xmldom/xmldom@0.8` → `0.8.15`, `@xmldom/xmldom@0.9` → `0.9.12` |
| Fetch/HTTP stack (mobile) | `undici@6` → `6.29.0` |
| YAML parsing (mobile) | `js-yaml@3` → `3.15.2`, `js-yaml@4` → `4.3.2` |
| Response memory-leak DoS (mobile, `@expo/cli` → `compression`) | `compression` → `1.8.2` |
| Command injection in `quote()` (mobile, `react-devtools-core` → `shell-quote`) | `shell-quote` → `1.12.0` |
| Event-loop DoS through indexed source-map sections (mobile, `postcss` → `source-map-js`) | `source-map-js` → `1.2.2` |
| UUID generation (mobile build tooling) | `uuid` → `14.0.3` (via the `@expo/ngrok` and `xcode` overrides) |

## Compatibility floors (not advisories)

`scripts/npm-override-freshness.test.mjs` requires every `overrides` pin to sit on the
latest published release, unless it is listed in that script's `COMPATIBILITY_FLOORS`.
A floor records that a newer major cannot be used, and why.

A floor does **not** suppress anything: the audit gate still fails on every fixable
advisory regardless of what is in this list, so a floor can never be used to silence a
security finding. It only stops the freshness check from demanding a bump that would
break the build.

There are currently **no** compatibility floors. The three Metro floors that used to
live here were removed with the Expo SDK 58 / React Native 0.88 upgrade, which moved
Expo onto a Metro line that no longer needs them.

## Why `overrides` instead of plain dependabot bumps

Several of the advisories live in packages that no dependency in this repository
requests with a range that admits the patched release (`glob` pins
`brace-expansion@^1.1.7`, `express` requests `qs@^6.14.0`, `@expo/plist` requests
`@xmldom/xmldom@^0.8.8`). npm `overrides` is therefore the supported mechanism to
force the patched release across the whole tree. The lock files remain the
authority for what actually installs, and `npm ci` reproduces it exactly.
