#!/usr/bin/env node
/**
 * Computes the container tags for one image build.
 *
 *   commit SHA            always; immutable handle
 *   master                current test-server pointer, only from a push to master
 *   <version>             platform release version, only on a version release
 *   latest                production pointer, only while that version is current
 *   branch-<name>         manual test build, never a mutable production pointer
 *
 * The current tip and current version are supplied by the workflow from a fresh
 * fetch of the default branch. A stale re-run therefore cannot move a mutable tag
 * backwards.
 *
 * Usage:
 *   node scripts/image-tags.mjs --event push --ref refs/heads/master --ref-name master \
 *     --sha <sha> --image <image> --release true --version 1.2.3 \
 *     --current-tip <sha> --current-version 1.2.3 [--github-output <file>]
 */

import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function branchImageTag(refName) {
  const sanitized = String(refName ?? '')
    .trim()
    .replace(/[^A-Za-z0-9_.-]+/g, '-')
    .replace(/^[-.]+/, '')
    .replace(/[-.]+$/, '');
  return `branch-${sanitized || 'build'}`.slice(0, 128).replace(/[-.]+$/, '');
}

export function computeImageTags({
  event,
  ref,
  refName,
  sha,
  image,
  release,
  version,
  currentTip,
  currentVersion,
}) {
  const tags = [`${image}:${sha}`];
  let master = false;
  let latest = false;

  if (event === 'push' && ref === 'refs/heads/master') {
    if (currentTip && currentTip === sha) {
      tags.push(`${image}:master`);
      master = true;
    }

    if (release) {
      tags.push(`${image}:${version}`);
      if (currentVersion && currentVersion === version) {
        tags.push(`${image}:latest`);
        latest = true;
      }
    }
  } else {
    tags.push(`${image}:${branchImageTag(refName || ref)}`);
  }

  return { tags: [...new Set(tags)], master, latest };
}

function argumentValue(args, flag) {
  const index = args.indexOf(flag);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    console.error(`[image-tags] ${flag} requires a value`);
    process.exit(2);
  }
  return value;
}

function main() {
  const args = process.argv.slice(2);
  const image = argumentValue(args, '--image');
  const sha = argumentValue(args, '--sha');
  if (!image || !sha) {
    console.error('[image-tags] --image and --sha are required');
    process.exit(2);
  }

  const result = computeImageTags({
    event: argumentValue(args, '--event') ?? 'workflow_dispatch',
    ref: argumentValue(args, '--ref') ?? '',
    refName: argumentValue(args, '--ref-name') ?? '',
    sha,
    image,
    release: argumentValue(args, '--release') === 'true',
    version: argumentValue(args, '--version') ?? '',
    currentTip: argumentValue(args, '--current-tip') ?? '',
    currentVersion: argumentValue(args, '--current-version') ?? '',
  });

  const outputFile = argumentValue(args, '--github-output');
  if (outputFile) {
    const lines = [
      'tags<<EOF',
      ...result.tags,
      'EOF',
      `master=${result.master}`,
      `latest=${result.latest}`,
    ];
    appendFileSync(resolve(outputFile), `${lines.join('\n')}\n`, 'utf8');
  } else {
    for (const tag of result.tags) console.log(tag);
  }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath && invokedPath.toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main();
}
