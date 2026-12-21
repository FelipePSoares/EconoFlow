#!/usr/bin/env node
/**
 * Guards the documentation map.
 *
 * Run with:  node --test scripts/docs-organization.test.mjs
 *
 * The repository keeps its agent-facing documentation split into small,
 * discoverable pages. This test makes sure the entry points stay maps rather
 * than growing back into monoliths, and that internal links do not rot when a
 * page moves.
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, '..');

const ROOT_MAPS = {
  'architecture.md': 'docs/architecture/_index.md',
  'requirements.md': 'docs/requirements/_index.md',
};

const REQUIRED_PAGES = [
  'docs/README.md',
  'docs/architecture/_index.md',
  'docs/architecture/backend/_index.md',
  'docs/architecture/backend/overview.md',
  'docs/architecture/backend/persistence.md',
  'docs/architecture/backend/hosting.md',
  'docs/architecture/backend/authentication.md',
  'docs/architecture/backend/api-conventions.md',
  'docs/architecture/backend/api-reference.md',
  'docs/architecture/backend/background-services.md',
  'docs/architecture/backend/attachments.md',
  'docs/architecture/backend/feature-flags.md',
  'docs/architecture/backend/configuration.md',
  'docs/architecture/backend/company-projects-contract.md',
  'docs/architecture/web/overview.md',
  'docs/architecture/mobile/overview.md',
  'docs/architecture/shared/overview.md',
  'docs/architecture/shared/data-model.md',
  'docs/architecture/shared/supply-chain-security.md',
  'docs/architecture/shared/testing.md',
  'docs/architecture/shared/deployment.md',
  'docs/architecture/shared/decisions.md',
  'docs/requirements/_index.md',
  'docs/requirements/shared/overview.md',
  'docs/requirements/shared/accounts.md',
  'docs/requirements/shared/projects-and-categories.md',
  'docs/requirements/shared/expenses.md',
  'docs/requirements/shared/incomes.md',
  'docs/requirements/shared/savings-plans.md',
  'docs/requirements/shared/tax-years.md',
  'docs/requirements/shared/notifications.md',
  'docs/requirements/shared/support.md',
  'docs/requirements/shared/non-functional.md',
  'docs/requirements/web/screens.md',
  'docs/requirements/mobile/screens.md',
  'docs/development/_index.md',
  'docs/development/workflow.md',
  'docs/development/commands.md',
  'docs/development/local-development.md',
  'docs/development/docker.md',
  'docs/development/releasing.md',
  'docs/security/_index.md',
  'docs/security/security-user-guide.md',
  'docs/security/security-exceptions.md',
  'docs/security/cra-compliance-assessment.md',
  'docs/security/cra-incident-reporting.md',
];

const DOCUMENTATION_ENTRY_POINTS = [
  'README.md',
  'AGENTS.md',
  'CLAUDE.md',
  'SECURITY.md',
  ...Object.keys(ROOT_MAPS),
];

const ADDITIONAL_DOC_LOCATIONS = [
  '.claude/agents/codereview.md',
  '.github/CONTRIBUTING.md',
  'easyfinance.client/README.md',
  'econoflow-mobile/AGENTS.md',
  'econoflow-mobile/setup.md',
  'econoflow-mobile/e2e/ENVIRONMENT.md',
  'econoflow-mobile/e2e/README.md',
];

const read = (relativePath) => readFileSync(resolve(repositoryRoot, relativePath), 'utf8');

/** Removes fenced code blocks so examples are not parsed as documentation links. */
function withoutCodeFences(markdown) {
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  let fenceMarker = '';
  const kept = [];

  for (const line of lines) {
    const match = /^\s*(`{3,}|~{3,})/.exec(line);

    if (match) {
      if (!inFence) {
        inFence = true;
        fenceMarker = match[1][0];
      } else if (match[1][0] === fenceMarker) {
        inFence = false;
      }

      continue;
    }

    if (!inFence) kept.push(line);
  }

  return kept.join('\n');
}

function markdownLinks(markdown) {
  const links = [];
  const pattern = /!?\[[^\]]*\]\(\s*(?:<([^>]+)>|([^)\s]+))(?:\s+["'][^"']*["'])?\s*\)/g;

  for (const match of withoutCodeFences(markdown).matchAll(pattern)) {
    links.push(match[1] ?? match[2]);
  }

  return links;
}

function walkMarkdown(directory, found = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = resolve(directory, entry.name);

    if (entry.isDirectory()) {
      walkMarkdown(absolutePath, found);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      found.push(relative(repositoryRoot, absolutePath).replaceAll('\\', '/'));
    }
  }

  return found;
}

function documentationFiles() {
  return [
    ...DOCUMENTATION_ENTRY_POINTS,
    ...walkMarkdown(resolve(repositoryRoot, 'docs')),
    ...ADDITIONAL_DOC_LOCATIONS.filter((path) => existsSync(resolve(repositoryRoot, path))),
  ].sort();
}

function githubHeadingSlug(heading) {
  return heading
    .replace(/<[^>]+>/g, '')
    .replace(/`/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

function anchorsIn(markdown) {
  const anchors = new Set();

  for (const match of withoutCodeFences(markdown).matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    const base = githubHeadingSlug(match[1]);
    const seen = anchors[`base:${base}`] ?? 0;
    anchors.add(seen === 0 ? base : `${base}-${seen}`);
    anchors[`base:${base}`] = seen + 1;
  }

  return anchors;
}

test('the documentation tree keeps its compatibility maps and required pages', () => {
  for (const path of REQUIRED_PAGES) {
    assert.ok(existsSync(resolve(repositoryRoot, path)), `${path} is missing from the documentation map`);
  }
});

test('architecture.md and requirements.md stay small maps into the split documentation', () => {
  for (const [mapPath, indexTarget] of Object.entries(ROOT_MAPS)) {
    const absoluteMap = resolve(repositoryRoot, mapPath);
    const markdown = read(mapPath);
    const lineCount = markdown.split(/\r?\n/).length;
    const resolvedLinks = markdownLinks(markdown).map((target) => {
      const localPath = target.split('#')[0];
      return relative(repositoryRoot, resolve(dirname(absoluteMap), localPath)).replaceAll('\\', '/');
    });

    assert.ok(
      lineCount <= 140,
      `${mapPath} has grown back to ${lineCount} lines; move detail to ${dirname(indexTarget)}/ and keep the root file a map`,
    );
    assert.ok(
      resolvedLinks.includes(indexTarget),
      `${mapPath} must link to ${indexTarget}`,
    );
  }
});

test('relative links in the documentation resolve to existing files and headings', () => {
  const brokenLinks = [];

  for (const documentPath of documentationFiles()) {
    const absoluteDocument = resolve(repositoryRoot, documentPath);
    const markdown = readFileSync(absoluteDocument, 'utf8');

    for (const target of markdownLinks(markdown)) {
      if (!target || target.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(target)) {
        if (target?.startsWith('#')) {
          const anchor = decodeURIComponent(target.slice(1));
          if (!anchorsIn(markdown).has(anchor)) {
            brokenLinks.push(`${documentPath} -> ${target} (missing heading)`);
          }
        }

        continue;
      }

      const [rawPath, rawAnchor] = target.split('#');
      let linkPath;

      try {
        linkPath = decodeURIComponent(rawPath);
      } catch {
        brokenLinks.push(`${documentPath} -> ${target} (invalid URL encoding)`);
        continue;
      }

      const absoluteTarget = resolve(dirname(absoluteDocument), linkPath);

      if (!existsSync(absoluteTarget)) {
        brokenLinks.push(`${documentPath} -> ${target} (missing file)`);
        continue;
      }

      if (
        rawAnchor
        && statSync(absoluteTarget).isFile()
        && absoluteTarget.toLowerCase().endsWith('.md')
      ) {
        const anchors = anchorsIn(readFileSync(absoluteTarget, 'utf8'));
        const anchor = decodeURIComponent(rawAnchor);

        if (!anchors.has(anchor)) {
          brokenLinks.push(`${documentPath} -> ${target} (missing heading)`);
        }
      }
    }
  }

  assert.deepEqual(
    brokenLinks,
    [],
    `broken documentation links:\n${brokenLinks.map((entry) => `  - ${entry}`).join('\n')}`,
  );
});
