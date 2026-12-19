#!/usr/bin/env node
/**
 * Tests for deciding whether a merge is a release.
 *
 * The dangerous failure is publishing something when nothing was bumped. These
 * tests pin that a release requires an actual version increase and that a moved
 * version tag is never silently reused.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  appTagFor,
  assertTagCanBeCreated,
  parseRemoteTag,
  planRelease,
  platformTagFor,
} from './release-plan.mjs';

const base = {
  platform: '1.2.0',
  app: { version: '1.0.0', versionCode: 2 },
};

test('no version change plans no release', () => {
  const plan = planRelease({ base, head: base, publish: true });
  assert.equal(plan.platform.release, false);
  assert.equal(plan.app.release, false);
});

test('a platform version increase plans a platform release only', () => {
  const plan = planRelease({
    base,
    head: { ...base, platform: '1.3.0' },
    publish: true,
  });
  assert.equal(plan.platform.release, true);
  assert.equal(plan.platform.tag, 'platform-v1.3.0');
  assert.equal(plan.app.release, false);
});

test('an app version increase with a higher versionCode plans an app release', () => {
  const plan = planRelease({
    base,
    head: { ...base, app: { version: '1.0.1', versionCode: 3 } },
    publish: true,
  });
  assert.equal(plan.platform.release, false);
  assert.equal(plan.app.release, true);
  assert.equal(plan.app.tag, 'app-v1.0.1');
});

test('an app version increase without a higher versionCode is rejected', () => {
  assert.throws(
    () => planRelease({
      base,
      head: { ...base, app: { version: '1.0.1', versionCode: 2 } },
      publish: true,
    }),
    /versionCode/,
  );
});

test('an app versionCode may not decrease without a version change either', () => {
  assert.throws(
    () => planRelease({
      base,
      head: { ...base, app: { version: '1.0.0', versionCode: 1 } },
      publish: true,
    }),
    /must not decrease/,
  );
});

test('a version may not move backwards', () => {
  assert.throws(
    () => planRelease({ base, head: { ...base, platform: '1.1.0' }, publish: true }),
    /must increase/,
  );
  assert.throws(
    () => planRelease({
      base,
      head: { ...base, app: { version: '0.9.9', versionCode: 3 } },
      publish: true,
    }),
    /must increase/,
  );
});

test('validation still rejects a bad app bump when nothing is published', () => {
  assert.throws(
    () => planRelease({
      base,
      head: { ...base, app: { version: '1.0.1', versionCode: 2 } },
      publish: false,
    }),
    /versionCode/,
  );
});

test('an unknown base is not treated as a release', () => {
  const plan = planRelease({ base: null, head: { ...base, platform: '1.3.0' }, publish: true });
  assert.equal(plan.platform.release, false);
  assert.equal(plan.app.release, false);
});

test('release tags are line-specific', () => {
  assert.equal(platformTagFor('1.2.3'), 'platform-v1.2.3');
  assert.equal(appTagFor('1.2.3'), 'app-v1.2.3');
});

test('a remote tag is peeled and compared with the head commit', () => {
  const peeled = [
    '1111111111111111111111111111111111111111\trefs/tags/platform-v1.2.3',
    '2222222222222222222222222222222222222222\trefs/tags/platform-v1.2.3^{}',
  ].join('\n');
  assert.equal(parseRemoteTag(peeled), '2222222222222222222222222222222222222222');
  assert.equal(assertTagCanBeCreated({ remoteSha: null, headSha: 'abc' }), 'new');
  assert.equal(assertTagCanBeCreated({ remoteSha: 'abc', headSha: 'abc' }), 'same');
});

test('a tag at another commit blocks the release', () => {
  assert.throws(
    () => assertTagCanBeCreated({ remoteSha: 'abc', headSha: 'def' }),
    /already exists at another commit/,
  );
});
