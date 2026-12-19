#!/usr/bin/env node
/**
 * Decides whether a push to master is a release.
 *
 * A release is a version increase, not a push. The version files are read at the
 * base and head commits; the current git tag is checked so an existing version is
 * never moved to another commit.
 *
 * Usage:
 *   node scripts/release-plan.mjs --event push --base <sha> --ref refs/heads/master \
 *     [--github-output <file>]
 *   node scripts/release-plan.mjs --event check --base origin/master
 *   node scripts/release-plan.mjs --event workflow_dispatch
 */

import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APP_CONFIG_FILE,
  PLATFORM_VERSION_FILE,
  compareVersions,
  parseAppConfig,
  parseVersion,
  readAppInfo,
  readPlatformVersion,
} from './version.mjs';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function platformTagFor(version) {
  return `platform-v${parseVersion(version)}`;
}

export function appTagFor(version) {
  return `app-v${parseVersion(version)}`;
}

/**
 * Plans the two release lines. `publish` false still validates version increases
 * (useful for pull requests) but never marks a release.
 */
export function planRelease({ base = null, head, publish = false }) {
  if (!head) throw new Error('A head version set is required');

  const headPlatform = parseVersion(head.platform);
  const headAppVersion = parseVersion(head.app?.version);
  const headAppCode = head.app?.versionCode;
  if (!Number.isInteger(headAppCode) || headAppCode <= 0) {
    throw new Error('App versionCode must be a positive integer');
  }

  const platform = {
    release: false,
    version: headPlatform,
    previousVersion: base?.platform ?? null,
    tag: platformTagFor(headPlatform),
  };
  const app = {
    release: false,
    version: headAppVersion,
    versionCode: headAppCode,
    previousVersion: base?.app?.version ?? null,
    previousVersionCode: base?.app?.versionCode ?? null,
    tag: appTagFor(headAppVersion),
  };

  if (base?.platform) {
    const comparison = compareVersions(headPlatform, base.platform);
    if (comparison < 0) {
      throw new Error(
        `Platform version must increase: base ${base.platform}, head ${headPlatform}`,
      );
    }
    if (comparison > 0 && publish) platform.release = true;
  }

  if (base?.app) {
    if (headAppCode < base.app.versionCode) {
      throw new Error(
        `App versionCode must not decrease: base ${base.app.versionCode}, head ${headAppCode}`,
      );
    }
    const comparison = compareVersions(headAppVersion, base.app.version);
    if (comparison < 0) {
      throw new Error(
        `App version must increase: base ${base.app.version}, head ${headAppVersion}`,
      );
    }
    if (comparison > 0) {
      if (headAppCode <= base.app.versionCode) {
        throw new Error(
          `App versionCode must increase when the app version changes: base ${base.app.versionCode}, head ${headAppCode}`,
        );
      }
      if (publish) app.release = true;
    }
  }

  return { platform, app };
}

/**
 * Parses `git ls-remote --tags` output for one tag. An annotated tag has a peeled
 * entry, which is the commit the tag points at.
 */
export function parseRemoteTag(output) {
  const rows = String(output ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts.length >= 2);
  const peeled = rows.find((parts) => parts[1].endsWith('^{}'));
  return (peeled ?? rows[0])?.[0] ?? null;
}

export function assertTagCanBeCreated({ remoteSha, headSha }) {
  if (!remoteSha) return 'new';
  if (remoteSha === headSha) return 'same';
  throw new Error(
    'The release tag already exists at another commit; bump the version instead of moving the tag',
  );
}

function git(args, { allowFailure = false } = {}) {
  try {
    return execFileSync('git', args, {
      cwd: repositoryRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (error) {
    if (allowFailure) return null;
    const detail = error.stderr?.trim() || error.message;
    throw new Error(`git ${args.join(' ')} failed: ${detail}`);
  }
}

function readAtCommit(ref, relativePath) {
  const text = git(['show', `${ref}:${relativePath}`], { allowFailure: true });
  return text ?? null;
}

function commitExists(ref) {
  try {
    execFileSync('git', ['cat-file', '-e', `${ref}^{commit}`], {
      cwd: repositoryRoot,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

function baseVersions(baseRef) {
  if (!baseRef) throw new Error('--base is required for this event');
  if (!commitExists(baseRef)) {
    throw new Error(`Base commit ${baseRef} is not available`);
  }

  const platformText = readAtCommit(baseRef, PLATFORM_VERSION_FILE);
  const appText = readAtCommit(baseRef, APP_CONFIG_FILE);

  return {
    platform: platformText === null ? null : parseVersion(platformText),
    app: appText === null ? null : parseAppConfig(appText),
  };
}

function headVersions(root) {
  const app = readAppInfo(root);
  return {
    platform: readPlatformVersion(root),
    app,
  };
}

function remoteTagState(tag, headSha) {
  const output = git(['ls-remote', '--tags', 'origin', `refs/tags/${tag}`]);
  return assertTagCanBeCreated({ remoteSha: parseRemoteTag(output), headSha });
}

function argumentValue(args, flag) {
  const index = args.indexOf(flag);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    console.error(`[release-plan] ${flag} requires a value`);
    process.exit(2);
  }
  return value;
}

function main() {
  const args = process.argv.slice(2);
  const event = argumentValue(args, '--event') ?? 'check';
  const ref = argumentValue(args, '--ref') ?? 'refs/heads/master';
  const baseRef = argumentValue(args, '--base');
  const outputFile = argumentValue(args, '--github-output');

  try {
    const head = headVersions(repositoryRoot);

    const validateOnly = event === 'check';
    const publish = event === 'push' && ref === 'refs/heads/master';
    const needsBase = publish || validateOnly;
    const base = needsBase ? baseVersions(baseRef) : null;
    const plan = planRelease({ base, head, publish });
    const headSha = git(['rev-parse', 'HEAD']);

    const states = {
      platform: 'not-applicable',
      app: 'not-applicable',
    };

    if (publish) {
      if (plan.platform.release) {
        states.platform = remoteTagState(plan.platform.tag, headSha);
      }
      if (plan.app.release) {
        states.app = remoteTagState(plan.app.tag, headSha);
      }
    }

    const outputs = {
      platform_release: String(plan.platform.release),
      app_release: String(plan.app.release),
      platform_version: plan.platform.version,
      app_version: plan.app.version,
      app_version_code: String(plan.app.versionCode),
      platform_tag: plan.platform.tag,
      app_tag: plan.app.tag,
      platform_tag_state: states.platform,
      app_tag_state: states.app,
    };

    if (outputFile) {
      const lines = Object.entries(outputs).map(([key, value]) => `${key}=${value}`);
      appendFileSync(resolve(outputFile), `${lines.join('\n')}\n`, 'utf8');
    } else {
      for (const [key, value] of Object.entries(outputs)) {
        console.log(`${key}=${value}`);
      }
    }
  } catch (error) {
    console.error(`[release-plan] ${error.message}`);
    process.exit(1);
  }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath && invokedPath.toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main();
}
