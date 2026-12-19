#!/usr/bin/env node
/**
 * Tests for the image tag policy.
 *
 * `latest` is production. A merge without a version bump must never produce it,
 * and a stale run must not move a mutable pointer backwards.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { branchImageTag, computeImageTags } from './image-tags.mjs';

const image = 'registry.example/econoflow';
const sha = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

function tags(overrides = {}) {
  return computeImageTags({
    event: 'push',
    ref: 'refs/heads/master',
    refName: 'master',
    sha,
    image,
    release: false,
    version: '1.2.3',
    currentTip: sha,
    currentVersion: '1.2.3',
    ...overrides,
  });
}

test('a normal master merge publishes only the commit and test tags', () => {
  const result = tags();
  assert.deepEqual(result.tags, [`${image}:${sha}`, `${image}:master`]);
  assert.equal(result.latest, false);
  assert.equal(result.master, true);
});

test('a platform version release publishes version and latest tags', () => {
  const result = tags({ release: true });
  assert.deepEqual(result.tags, [
    `${image}:${sha}`,
    `${image}:master`,
    `${image}:1.2.3`,
    `${image}:latest`,
  ]);
  assert.equal(result.latest, true);
});

test('latest is withheld while another version is current on master', () => {
  const result = tags({ release: true, currentVersion: '1.2.4' });
  assert.ok(result.tags.includes(`${image}:1.2.3`));
  assert.ok(!result.tags.includes(`${image}:latest`));
  assert.equal(result.latest, false);
});

test('master is withheld when the build is no longer the master tip', () => {
  const result = tags({ currentTip: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' });
  assert.deepEqual(result.tags, [`${image}:${sha}`]);
  assert.equal(result.master, false);
});

test('a manual run builds a branch tag and no mutable tag', () => {
  const result = tags({ event: 'workflow_dispatch', ref: 'refs/heads/feat/#42_x', refName: 'feat/#42_x' });
  assert.deepEqual(result.tags, [`${image}:${sha}`, `${image}:branch-feat-42_x`]);
  assert.equal(result.latest, false);
  assert.equal(result.master, false);
});

test('a manual run from master cannot move the master tag', () => {
  const result = tags({ event: 'workflow_dispatch', ref: 'refs/heads/master', refName: 'master' });
  assert.ok(!result.tags.includes(`${image}:master`));
  assert.ok(result.tags.includes(`${image}:branch-master`));
});

test('branch tags are valid, prefixed and bounded in length', () => {
  assert.equal(branchImageTag('latest'), 'branch-latest');
  assert.equal(branchImageTag(' release/1.0 '), 'branch-release-1.0');
  assert.match(branchImageTag('.bad'), /^branch-/);
  assert.ok(branchImageTag('x'.repeat(300)).length <= 128);
});
