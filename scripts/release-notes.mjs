#!/usr/bin/env node
/**
 * Validates and extracts the two Keep-a-Changelog documents.
 *
 *   Platform  VERSION                     + CHANGELOG.md
 *   App       econoflow-mobile/app.json   + econoflow-mobile/CHANGELOG.md
 *
 * A released section needs a date, at least one recognised category and at least
 * one entry. The Unreleased section must exist and may be empty. The current
 * version must have a section so a version bump cannot ship without release notes.
 *
 * Usage:
 *   node scripts/release-notes.mjs --check --all
 *   node scripts/release-notes.mjs --check --line platform|app
 *   node scripts/release-notes.mjs --line platform|app [--output <file>]
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseVersion, readAppInfo, readPlatformVersion } from './version.mjs';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const RELEASE_LINES = {
  platform: {
    changelog: 'CHANGELOG.md',
    version: (root) => readPlatformVersion(root),
  },
  app: {
    changelog: 'econoflow-mobile/CHANGELOG.md',
    version: (root) => readAppInfo(root).version,
  },
};

const BRACKET_HEADING = /^##\s+\[([^\]]+)\](?:\s+-\s+(\d{4}-\d{2}-\d{2}))?\s*$/;
const CATEGORIES = new Set(['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function parseSections(markdown) {
  const sections = [];
  let current = null;

  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      const match = BRACKET_HEADING.exec(line);
      if (!match) {
        current = null;
        if (line.startsWith('## [') || /^##\s+\d/.test(line)) {
          sections.push({ invalid: line });
        }
        continue;
      }

      const rawVersion = match[1];
      const version = /^unreleased$/i.test(rawVersion) ? 'Unreleased' : rawVersion;
      current = { version, date: match[2] ?? null, body: [] };
      sections.push(current);
      continue;
    }

    if (current) current.body.push(line);
  }

  return sections;
}

function sectionErrors(section) {
  const errors = [];
  const body = section.body.join('\n');

  if (section.version === 'Unreleased') return errors;

  try {
    parseVersion(section.version);
  } catch (error) {
    errors.push(`invalid version heading "${section.version}": ${error.message}`);
  }

  if (!section.date) {
    errors.push(`section ${section.version} is missing a YYYY-MM-DD date`);
  } else if (!DATE.test(section.date)) {
    errors.push(`section ${section.version} has an invalid date "${section.date}"`);
  }

  const categories = [...body.matchAll(/^###\s+(.+?)\s*$/gm)].map((match) => match[1]);
  if (categories.length === 0) {
    errors.push(`section ${section.version} has no category (### Added, ### Changed, ...)`);
  }
  for (const category of categories) {
    if (!CATEGORIES.has(category)) {
      errors.push(`section ${section.version} has an unrecognised category "${category}"`);
    }
  }

  if (!/^\s*[-*]\s+\S/m.test(body)) {
    errors.push(`section ${section.version} has no entries`);
  }

  return errors;
}

/** Returns every changelog problem; an empty array means the document is releasable. */
export function validateChangelog(markdown, version) {
  const sections = parseSections(markdown);
  const errors = [];

  for (const section of sections) {
    if (section.invalid) {
      errors.push(`unrecognized heading "${section.invalid}"`);
    }
  }

  const versioned = sections.filter((section) => section.version);

  if (!versioned.some((section) => section.version === 'Unreleased')) {
    errors.push('missing the ## [Unreleased] section');
  }

  if (!versioned.some((section) => section.version === version)) {
    errors.push(`missing the ## [${version}] section`);
  }

  const counts = new Map();
  for (const section of versioned) {
    counts.set(section.version, (counts.get(section.version) ?? 0) + 1);
  }
  for (const [heading, count] of counts) {
    if (count > 1) errors.push(`duplicate version heading "${heading}"`);
  }

  for (const section of versioned) {
    errors.push(...sectionErrors(section));
  }

  return [...new Set(errors)];
}

/** Returns the release body without its `## [version]` heading. */
export function extractReleaseNotes(markdown, version) {
  const section = parseSections(markdown).find((entry) => entry.version === version);
  if (!section) throw new Error(`Changelog has no section for ${version}`);

  const body = section.body.join('\n').trim();
  if (!body) throw new Error(`Changelog section ${version} is empty`);
  return body;
}

function readRequired(root, relativePath) {
  const file = join(root, relativePath);
  if (!existsSync(file)) throw new Error(`${relativePath}: file is missing`);
  return readFileSync(file, 'utf8');
}

function argumentValue(args, flag) {
  const index = args.indexOf(flag);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    console.error(`[release-notes] ${flag} requires a value`);
    process.exit(2);
  }
  return value;
}

function configuredLine(name, root) {
  const config = RELEASE_LINES[name];
  if (!config) throw new Error(`Unknown release line "${name}"; expected platform or app`);
  return { ...config, version: config.version(root) };
}

function main() {
  const args = process.argv.slice(2);
  const rootArgument = argumentValue(args, '--root');
  const root = rootArgument ? resolve(rootArgument) : repositoryRoot;
  const requestedLine = argumentValue(args, '--line');
  const check = args.includes('--check');

  try {
    if (check) {
      const names = args.includes('--all')
        ? Object.keys(RELEASE_LINES)
        : requestedLine
          ? [requestedLine]
          : [];

      if (names.length === 0) {
        console.error('[release-notes] --check requires --line platform|app or --all');
        process.exit(2);
      }

      let failed = false;
      for (const name of names) {
        try {
          const line = configuredLine(name, root);
          const errors = validateChangelog(readRequired(root, line.changelog), line.version);
          if (errors.length > 0) {
            failed = true;
            for (const error of errors) console.error(`[release-notes] ${name}: ${error}`);
          }
        } catch (error) {
          failed = true;
          console.error(`[release-notes] ${name}: ${error.message}`);
        }
      }

      if (failed) process.exit(1);
      console.log('[release-notes] Release metadata is valid.');
      return;
    }

    if (!requestedLine) {
      console.error('[release-notes] Specify --line platform|app to extract the release notes');
      process.exit(2);
    }

    const line = configuredLine(requestedLine, root);
    const notes = extractReleaseNotes(readRequired(root, line.changelog), line.version);
    const output = argumentValue(args, '--output');
    if (output) {
      writeFileSync(resolve(output), `${notes}\n`, 'utf8');
    } else {
      process.stdout.write(`${notes}\n`);
    }
  } catch (error) {
    console.error(`[release-notes] ${error.message}`);
    process.exit(1);
  }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath && invokedPath.toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main();
}
