#!/usr/bin/env node
/**
 * Tests for the platform/app version sources.
 *
 * The platform version is the release switch. The web build carries a generated
 * copy of it and the app carries its own version in app.json. These tests pin the
 * consistency checks that make those files safe to compare when deciding whether
 * a merge is a release.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import {
  checkVersions,
  compareVersions,
  parseVersion,
  readAppInfo,
  readPlatformVersion,
  syncPlatformVersion,
} from './version.mjs';

function repository(platform, webVersion, app = { version: '1.0.0', versionCode: 2 }) {
  const root = mkdtempSync(join(tmpdir(), 'econoflow-version-'));
  mkdirSync(join(root, 'easyfinance.client/src/assets'), { recursive: true });
  mkdirSync(join(root, 'econoflow-mobile'), { recursive: true });
  writeFileSync(join(root, 'VERSION'), `${platform}\n`, 'utf8');
  writeFileSync(
    join(root, 'easyfinance.client/src/assets/version.json'),
    `${JSON.stringify({ versionNumber: webVersion }, null, 2)}\n`,
    'utf8',
  );
  writeFileSync(
    join(root, 'econoflow-mobile/app.json'),
    `${JSON.stringify({ expo: { version: app.version, android: { versionCode: app.versionCode } } }, null, 2)}\n`,
    'utf8',
  );
  return root;
}

function withRepository(platform, webVersion, run) {
  const root = repository(platform, webVersion);
  try {
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('parseVersion accepts a stable semantic version', () => {
  assert.equal(parseVersion(' 1.2.3 '), '1.2.3');
  assert.equal(parseVersion('0.0.1'), '0.0.1');
});

test('parseVersion rejects values that are not stable semantic versions', () => {
  for (const value of ['', '1.2', '1.2.3.4', 'v1.2.3', '1.2.3-beta.1', '01.2.3']) {
    assert.throws(() => parseVersion(value), /Invalid version/, value);
  }
});

test('compareVersions orders semantic versions numerically', () => {
  assert.equal(compareVersions('1.9.9', '1.10.0'), -1);
  assert.equal(compareVersions('2.0.0', '1.99.99'), 1);
  assert.equal(compareVersions('1.2.3', '1.2.3'), 0);
});

test('syncPlatformVersion generates the web version without losing other fields', () => {
  withRepository('1.2.0', '1.1.72', (root) => {
    const file = join(root, 'easyfinance.client/src/assets/version.json');
    writeFileSync(file, '{\n  "versionNumber": "1.1.72",\n  "cached": true\n}\n', 'utf8');

    syncPlatformVersion(root);

    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), {
      versionNumber: '1.2.0',
      cached: true,
    });
  });
});

test('checkVersions reports drift between VERSION and version.json', () => {
  withRepository('1.2.0', '1.1.72', (root) => {
    const errors = checkVersions(root);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /version\.json.*1\.1\.72.*1\.2\.0/);

    syncPlatformVersion(root);
    assert.deepEqual(checkVersions(root), []);
  });
});

test('readAppInfo reads the version and Android versionCode from app.json', () => {
  withRepository('1.2.0', '1.2.0', (root) => {
    assert.equal(readPlatformVersion(root), '1.2.0');
    assert.deepEqual(readAppInfo(root), { version: '1.0.0', versionCode: 2 });
  });
});

test('checkVersions rejects an app versionCode that is not a positive integer', () => {
  const root = repository('1.2.0', '1.2.0', { version: '1.0.0', versionCode: 0 });
  try {
    const errors = checkVersions(root);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /versionCode/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
