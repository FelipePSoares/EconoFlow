#!/usr/bin/env node
/**
 * Classifies a pull request's changed paths into EconoFlow validation areas.
 *
 * The map lives here and is tested instead of being duplicated in workflow YAML.
 * BuildAndTests.yml resolves the PR diff, feeds the paths to this script, and gates
 * each job on the emitted `area=true|false` lines.
 *
 * Mapping:
 *
 *   EasyFinance.Server|Application|Domain|Infrastructure|Persistence/**
 *   Directory.Build.{props,targets}, EasyFinance.sln, global.json, nuget.config,
 *   .editorconfig
 *       -> backend, integration
 *   EasyFinance.*.Tests/**       -> backend only (tests do not change the app)
 *   easyfinance.client/**        -> web, integration
 *       cypress/** and cypress.config.*           -> web, integration
 *       *.spec.ts, karma.conf.js, tsconfig.spec.json -> web only
 *   econoflow-mobile/**          -> mobile
 *   scripts/**                   -> no build area (the lightweight policy-test job
 *                                   always runs); audit-gate.mjs also marks web and
 *                                   mobile, and the NuGet validation scripts also mark
 *                                   backend because those jobs execute them.
 *   docs/security/security-exceptions.md
 *       -> web, mobile (the audit gates read the register)
 *   VERSION                      -> backend, web, integration
 *   Dockerfile, .dockerignore, docker/**, docker-compose.dev.yml
 *       -> integration
 *   .github/workflows/*.yml|yaml -> every area (the pipeline itself changed)
 *   docs/**, Markdown, .claude/**, .github/CONTRIBUTING.md,
 *   .github/pull_request_template.md, .github/dependabot.yml, .env.example,
 *   LICENSE, .gitignore, .gitattributes, disabled workflow templates
 *       -> no area
 *   anything else                -> every area (fail safe: an unknown file may
 *                                   affect anything, so a skipped build is never
 *                                   preferred over an extra one)
 *
 * Usage:
 *   node scripts/detect-changes.mjs <changed-files.txt|->
 *   node scripts/detect-changes.mjs --all
 *
 * Only `key=true|false` lines are written to stdout, ready for `$GITHUB_OUTPUT`.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Stable output order; the workflow consumes the keys, not the order. */
export const AREAS = ['backend', 'web', 'mobile', 'integration'];

const PIPELINE_PATTERNS = [/^\.github\/workflows\/.*\.ya?ml$/];

const BACKEND_SOURCE_PATTERNS = [
  /^EasyFinance\.(?:Application|Domain|Infrastructure|Persistence|Server)\//,
];

const BACKEND_TEST_PATTERNS = [
  /^EasyFinance\.(?:Application|Domain|Server|Common)\.Tests\//,
];

const BACKEND_BUILD_PATTERNS = [
  /^Directory\.Build\.(props|targets)$/,
  /^global\.json$/,
  /^nuget\.config$/,
  /^EasyFinance\.sln$/,
  /^\.editorconfig$/,
];

const WEB_PATTERNS = [/^easyfinance\.client\//];

const WEB_INTEGRATION_PATTERNS = [
  /^easyfinance\.client\/cypress\//,
  /^easyfinance\.client\/cypress\.config\.(?:ts|js|mjs|cjs)$/,
];

// Suite configuration and Karma specs exercise the web job but do not change the
// shipped Angular bundle, so they do not need the integration stack.
const WEB_UNIT_TEST_PATTERNS = [
  /^easyfinance\.client\/.*\.spec\.ts$/,
  /^easyfinance\.client\/karma\.conf\.js$/,
  /^easyfinance\.client\/tsconfig\.spec\.json$/,
];

const MOBILE_PATTERNS = [/^econoflow-mobile\//];
const SCRIPT_PATTERNS = [/^scripts\//];
const AUDIT_GATE_PATTERNS = [/^scripts\/audit-gate\.mjs$/];

// These PowerShell guards run inside the backend job, not in script-tests.
const BACKEND_VALIDATION_SCRIPT_PATTERNS = [
  /^scripts\/nuget-(?:source-mapping|vulnerability-pinning)\.test\.ps1$/,
];

const AUDIT_EXCEPTION_DOC_PATTERN = /^docs\/security\/security-exceptions\.md$/;

const CONTAINER_PATTERNS = [
  /^Dockerfile$/,
  /^\.dockerignore$/,
  /^docker\//,
  /^docker-compose\.dev\.yml$/,
];

const DOCUMENTATION_PATTERNS = [
  /^docs\//,
  /^\.claude\//,
  /^(?:[^/]+\/)*[^/]+\.md$/,
  /^\.github\/pull_request_template\.md$/,
  /^\.github\/dependabot\.yml$/,
  /^\.github\/workflows\/.*\.disabled$/,
  /^\.env\.example$/,
  /^LICENSE$/,
  /^\.gitignore$/,
  /^\.gitattributes$/,
];

function matches(patterns, path) {
  return patterns.some((pattern) => pattern.test(path));
}

function emptyAreas() {
  return Object.fromEntries(AREAS.map((area) => [area, false]));
}

/** Every area changed: the manual-dispatch and fail-safe fallback. */
export function allAreas() {
  return Object.fromEntries(AREAS.map((area) => [area, true]));
}

/**
 * Returns one boolean per area for the given changed paths.
 *
 * Paths are normalised to forward slashes so the script behaves the same on Windows and
 * Linux. Blank lines are ignored.
 */
export function detectAreas(paths) {
  const areas = emptyAreas();
  let unknown = false;
  let backendSources = false;
  let webSources = false;

  for (const raw of paths) {
    const path = String(raw).trim().replace(/\\/g, '/').replace(/^\.\//, '');
    if (!path) continue;

    // A workflow change must validate every area because it can change how any job runs.
    if (matches(PIPELINE_PATTERNS, path)) return allAreas();

    // VERSION is baked into the platform bundle and release metadata. It is not a mobile
    // input and does not need the script job.
    if (path === 'VERSION') {
      areas.backend = true;
      areas.web = true;
      areas.integration = true;
      continue;
    }

    // The audit gate and its allow-list test read the exception register from docs/.
    // Editing the register must therefore re-run the audits that consult it.
    if (AUDIT_EXCEPTION_DOC_PATTERN.test(path)) {
      areas.web = true;
      areas.mobile = true;
      continue;
    }

    let matched = false;

    if (matches(BACKEND_TEST_PATTERNS, path)) {
      areas.backend = true;
      matched = true;
    } else if (matches(BACKEND_SOURCE_PATTERNS, path) || matches(BACKEND_BUILD_PATTERNS, path)) {
      areas.backend = true;
      backendSources = true;
      matched = true;
    }

    if (matches(WEB_PATTERNS, path)) {
      areas.web = true;
      matched = true;

      if (matches(WEB_INTEGRATION_PATTERNS, path)) {
        areas.integration = true;
      } else if (!matches(WEB_UNIT_TEST_PATTERNS, path)) {
        webSources = true;
      }
    }

    if (matches(MOBILE_PATTERNS, path)) {
      areas.mobile = true;
      matched = true;
    }

    if (matches(CONTAINER_PATTERNS, path)) {
      areas.integration = true;
      matched = true;
    }

    if (matches(SCRIPT_PATTERNS, path)) {
      matched = true;

      if (matches(AUDIT_GATE_PATTERNS, path)) {
        areas.web = true;
        areas.mobile = true;
      }

      if (matches(BACKEND_VALIDATION_SCRIPT_PATTERNS, path)) {
        areas.backend = true;
      }
    }

    if (!matched && !matches(DOCUMENTATION_PATTERNS, path)) unknown = true;
  }

  if (unknown) return allAreas();

  // Backend and web source changes feed the integration stack. Test-only backend
  // changes and web unit-test-only changes do not.
  areas.integration = areas.integration || backendSources || webSources;

  return areas;
}

/** Formats the areas as the `key=value` lines consumed through `$GITHUB_OUTPUT`. */
export function formatOutput(areas) {
  return `${AREAS.map((area) => `${area}=${areas[area] === true}`).join('\n')}\n`;
}

function main() {
  const args = process.argv.slice(2);

  if (args.length === 1 && args[0] === '--all') {
    process.stdout.write(formatOutput(allAreas()));
    return;
  }

  if (args.length !== 1) {
    console.error('usage: node scripts/detect-changes.mjs <changed-files.txt|-> [--all]');
    process.exit(2);
  }

  let content;
  try {
    content = readFileSync(args[0] === '-' ? 0 : args[0], 'utf8');
  } catch (error) {
    console.error(`[detect-changes] ${error.message}`);
    process.exit(2);
  }

  process.stdout.write(formatOutput(detectAreas(content.split(/\r?\n/))));
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath && invokedPath.toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main();
}
