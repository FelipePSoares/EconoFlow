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

The client lock file remains free of advisories. The mobile audit has one accepted
advisory:

| GHSA | Severity | Packages | Reason |
|------|----------|----------|--------|
| GHSA-rwwr-mcmf-whxp | high | plist | `expo-sharing` → `@expo/config-plugins` → `xcode` → `simple-plist` → `plist@3.1.1`. The patched `plist@5+` is ESM-only while `simple-plist@1.3.1` is CommonJS; no fixed `xcode` or `simple-plist` release exists. The package is build-time iOS project tooling, not part of the app runtime. Revisit when Expo updates the `xcode` chain. |

The previous entry (GHSA-vfj7-8cjw-p6xm, the withdrawn `braces` advisory) stopped
being reported when the withdrawal reached the registry feed, so it was deleted
rather than left behind as stale documentation.

The table format is kept here for the next advisory that genuinely cannot be patched
from inside this repository: `| GHSA | Severity | Packages | Reason |`, one row per
advisory. Only the GHSA column, the severity column and the comma-separated package
column are parsed; the last column is human-readable rationale.

## Compatibility patches

Four consumer-side incompatibilities (five patch files across the two projects) are
bridged with `patch-package`, which runs from each project's `postinstall` and applies
the files in `easyfinance.client/patches` and `econoflow-mobile/patches`. A patch is
only acceptable when the vulnerable release is gone from the lock file and the patched
consumer still passes its tests; it is never a way to keep a vulnerable version
installed.

| Project | Package | Patch | Why |
|---------|---------|-------|-----|
| client | `karma@6.4.4` | `patches/karma+6.4.4.patch` | Karma's file list reads `new Glob(pattern, { sync: true }).found` / `.statCache`, which `glob` 14+ removed. The patch resolves patterns with `hasMagic` + `globSync` (or `fs.existsSync` for literal paths), normalises separators to `/` so they still prefix-match Karma's `basePath`, and stats each file directly. |
| both | `test-exclude@6.0.0` | `patches/test-exclude+6.0.0.patch` | It calls `promisify(require('glob'))`; `glob` 9+ exports an object, not a callable. The patch uses `require('glob').glob` / `.sync` directly. `test-exclude@7` already destructures `{ glob }` and needs nothing. |
| mobile | `detox@20.51.4` | `patches/detox+20.51.4.patch` | Two consumers: `temporaryPath.js` promisifies `glob`, and `DetoxJSONLParser` uses the `stream-json` 1.x `jsonl/Parser` + `.make()` API. The patch switches to `glob.glob` and to `stream-json` 3's `jsonl/parser.js` default export with `.asStream()`. |
| mobile | `bunyamin@1.6.3` | `patches/bunyamin+1.6.3.patch` | It `require()`s `stream-json/streamers/StreamArray.js` and builds the 1.x `.withParser()` chain. The patch uses `stream-array.js`'s default export and `.withParserAsStream()`. |

The patches are version-exact on purpose: when Dependabot bumps `karma`, `detox` or
`bunyamin`, `postinstall` fails loudly instead of silently dropping a fix, and the
patch has to be regenerated against the new release. `ng test` and `npm test` cover
the Karma and test-exclude patches; the Detox ones are exercised by `require('detox')`,
`npx detox --version` and a `DetoxJSONLParser` smoke run, because the e2e suite needs
an emulator and is not part of CI.

`css-what@8.1.0` is ESM-only, so `css-select` and `css-what` are added to Jest's
`transformIgnorePatterns` allow-list in `econoflow-mobile`. That is a Jest-only
transform: Metro already consumes the ESM build (verified with
`npx expo export --platform android`), and `css-select@5` uses css-what's named
exports, so no runtime bridge is needed.

## Advisories that need no exception

Both lock files are currently free of every advisory, at every severity. The seven
Dependabot alerts that were still open after the first 2026-12-10 sweep (three
`css-what`, three `stream-json`, one `glob`) are closed by the overrides and the
compatibility patches above.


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
| `glob` (both) | mobile `6`/`7`/`8`/`10`/`13` → `15.0.3`, client `7.2.3` → `15.0.3` (GHSA-3g3m-2fjr-6pw4, GHSA-qxr8-q827-836c, GHSA-c6wh-w8c3-cv3g); the Karma and test-exclude consumers are bridged by `patches/` |
| `minimatch` (both) | `9`/`10` → `11.0.12` (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4) |
| `css-what` (both) | client `8.0.0` → `8.1.0`, mobile `6.2.2` → `8.1.0` (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff); Jest's `transformIgnorePatterns` covers the ESM build |
| `stream-json` (mobile) | `1.9.1` → `3.9.0` (GHSA-528h-pc64-c93x, GHSA-hqr4-qq8f-hg3x, GHSA-mjw6-4jj6-33hc); Detox and bunyamin are bridged by `patches/` |
| `zod` (mobile) | the leftover `3.25.76` copy is gone: `@expo/cli` `58.1.24` no longer depends on zod (GHSA-mrhx-c7xc-m3w5) |
| `decode-uri-component` / `query-string` (mobile) | the chain is gone: `@react-navigation/native` `7.5.3` → `@react-navigation/core` `7.25.1`, which drops `query-string` (GHSA-vcc3-ghjq-m6fr, GHSA-qr28-fpjm-wq7f) |
| Dead pins (client) | removed `hono` and `ip-address`, which no longer matched anything in the dependency tree |
| `jasmine-core` (client) | held at `6.3.0`: `7.0.2` and `7.1.0` make zone.js's Jasmine patch throw `Cannot assign to read only property 'describe'` before a single spec runs, and the latest `zone.js` (`0.16.4`) does not fix it |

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
