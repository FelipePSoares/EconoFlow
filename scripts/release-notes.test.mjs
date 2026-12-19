#!/usr/bin/env node
/**
 * Tests for the two Keep-a-Changelog documents.
 *
 * A release is driven by metadata, so the changelog has to be as strict as the
 * version file: the release section for the current version must exist before
 * an artifact can be built.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractReleaseNotes, validateChangelog } from './release-notes.mjs';

const valid = `# Changelog

## [Unreleased]

### Added

- Something waiting for release.

## [1.2.3] - 2026-12-19

### Fixed

- A real fix.
`;

test('a complete changelog for the current version is valid', () => {
  assert.deepEqual(validateChangelog(valid, '1.2.3'), []);
});

test('the Unreleased section may be empty', () => {
  const markdown = `# Changelog

## [Unreleased]

## [1.2.3] - 2026-12-19

### Added

- A release entry.
`;
  assert.deepEqual(validateChangelog(markdown, '1.2.3'), []);
});

test('the Unreleased section is required', () => {
  const errors = validateChangelog(
    '# Changelog\n\n## [1.2.3] - 2026-12-19\n\n### Added\n\n- A release entry.\n',
    '1.2.3',
  );
  assert.ok(errors.some((error) => /Unreleased/.test(error)));
});

test('the section for the current version is required', () => {
  const errors = validateChangelog(valid, '1.2.4');
  assert.ok(errors.some((error) => /missing the ## \[1\.2\.4\] section/.test(error)));
});

test('a released section requires a date', () => {
  const errors = validateChangelog(
    '# Changelog\n\n## [Unreleased]\n\n## [1.2.3]\n\n### Added\n\n- A release entry.\n',
    '1.2.3',
  );
  assert.ok(errors.some((error) => /missing a YYYY-MM-DD date/.test(error)));
});

test('a released section requires an entry and a recognised category', () => {
  const withoutEntry = validateChangelog(
    '# Changelog\n\n## [Unreleased]\n\n## [1.2.3] - 2026-12-19\n\n### Added\n',
    '1.2.3',
  );
  assert.ok(withoutEntry.some((error) => /has no entries/.test(error)));

  const unknownCategory = validateChangelog(
    '# Changelog\n\n## [Unreleased]\n\n## [1.2.3] - 2026-12-19\n\n### Notes\n\n- A release entry.\n',
    '1.2.3',
  );
  assert.ok(unknownCategory.some((error) => /unrecognised category "Notes"/.test(error)));
});

test('duplicate version headings are rejected', () => {
  const duplicated = `${valid}\n## [1.2.3] - 2026-12-20\n\n### Added\n\n- Duplicate.\n`;
  const errors = validateChangelog(duplicated, '1.2.3');
  assert.ok(errors.some((error) => /duplicate version heading "1\.2\.3"/.test(error)));
});

test('extractReleaseNotes returns the body without its heading', () => {
  const notes = extractReleaseNotes(valid, '1.2.3');
  assert.match(notes, /^### Fixed/);
  assert.match(notes, /A real fix\./);
  assert.doesNotMatch(notes, /## \[1\.2\.3\]/);
});

test('extracting a missing section fails', () => {
  assert.throws(() => extractReleaseNotes(valid, '9.9.9'), /no section for 9\.9\.9/);
});
