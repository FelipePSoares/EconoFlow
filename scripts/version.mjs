#!/usr/bin/env node
/**
 * Owns the two release-line versions.
 *
 *   Platform  VERSION                     (API + Angular image)
 *   App       econoflow-mobile/app.json   (expo.version + Android versionCode)
 *
 * The platform version is generated into the web build's version.json: it is what
 * the update check and the Settings version display read. The app version stays in
 * app.json because Expo, the Android build and the runtime version display all use
 * that file.
 *
 * Usage:
 *   node scripts/version.mjs --check
 *   node scripts/version.mjs --sync
 *   node scripts/version.mjs --print platform|app|code
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export const PLATFORM_VERSION_FILE = 'VERSION';
export const WEB_VERSION_FILE = 'easyfinance.client/src/assets/version.json';
export const APP_CONFIG_FILE = 'econoflow-mobile/app.json';

/** Parses a stable, build-safe MAJOR.MINOR.PATCH string. */
export function parseVersion(value) {
  const text = String(value).trim();
  if (!SEMVER.test(text)) {
    throw new Error(`Invalid version "${text}": expected stable MAJOR.MINOR.PATCH`);
  }
  return text;
}

export function compareVersions(left, right) {
  const a = parseVersion(left).split('.').map(Number);
  const b = parseVersion(right).split('.').map(Number);

  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
  }
  return 0;
}

function readText(root, relativePath) {
  const file = join(root, relativePath);
  if (!existsSync(file)) {
    throw new Error(`${relativePath}: file is missing`);
  }
  return readFileSync(file, 'utf8');
}

function readJson(root, relativePath) {
  const text = readText(root, relativePath);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${relativePath}: not valid JSON`);
  }
}

export function readPlatformVersion(root = repositoryRoot) {
  return parseVersion(readText(root, PLATFORM_VERSION_FILE));
}

/** Parses the app manifest fields that drive the APK release. */
export function parseAppConfig(text) {
  let config;
  try {
    config = JSON.parse(text);
  } catch {
    throw new Error(`${APP_CONFIG_FILE}: not valid JSON`);
  }

  const version = parseVersion(config?.expo?.version);
  const versionCode = config?.expo?.android?.versionCode;

  if (!Number.isInteger(versionCode) || versionCode <= 0) {
    throw new Error(`${APP_CONFIG_FILE}: expo.android.versionCode must be a positive integer`);
  }

  return { version, versionCode };
}

export function readAppInfo(root = repositoryRoot) {
  return parseAppConfig(readText(root, APP_CONFIG_FILE));
}

/** Writes the platform version into the generated web version file. */
export function syncPlatformVersion(root = repositoryRoot) {
  const version = readPlatformVersion(root);
  const file = join(root, WEB_VERSION_FILE);
  let current = {};

  if (existsSync(file)) {
    try {
      current = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      current = {};
    }
  }

  writeFileSync(file, `${JSON.stringify({ ...current, versionNumber: version }, null, 2)}\n`, 'utf8');
  return [WEB_VERSION_FILE];
}

/** Returns every version mismatch without throwing; an empty array is consistent. */
export function checkVersions(root = repositoryRoot) {
  const errors = [];

  let platform;
  try {
    platform = readPlatformVersion(root);
  } catch (error) {
    errors.push(error.message);
  }

  if (platform) {
    try {
      const web = readJson(root, WEB_VERSION_FILE);
      if (web.versionNumber !== platform) {
        errors.push(
          `${WEB_VERSION_FILE}: versionNumber is ${JSON.stringify(web.versionNumber)}, expected ${JSON.stringify(platform)}`,
        );
      }
    } catch (error) {
      errors.push(error.message);
    }
  }

  try {
    readAppInfo(root);
  } catch (error) {
    errors.push(error.message);
  }

  return errors;
}

function argumentValue(args, flag) {
  const index = args.indexOf(flag);
  if (index === -1) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    console.error(`[version] ${flag} requires a value`);
    process.exit(2);
  }
  return value;
}

function main() {
  const args = process.argv.slice(2);
  const rootArgument = argumentValue(args, '--root');
  const root = rootArgument ? resolve(rootArgument) : repositoryRoot;

  try {
    if (args.includes('--print')) {
      const line = argumentValue(args, '--print');
      if (line === 'platform') {
        process.stdout.write(`${readPlatformVersion(root)}\n`);
      } else if (line === 'app') {
        process.stdout.write(`${readAppInfo(root).version}\n`);
      } else if (line === 'code') {
        process.stdout.write(`${readAppInfo(root).versionCode}\n`);
      } else {
        console.error('[version] --print expects "platform", "app" or "code"');
        process.exit(2);
      }
      return;
    }

    if (args.includes('--check')) {
      const errors = checkVersions(root);
      if (errors.length > 0) {
        for (const error of errors) console.error(`[version] ${error}`);
        process.exit(1);
      }
      console.log('[version] Platform and app versions are consistent.');
      return;
    }

    if (args.includes('--sync')) {
      for (const file of syncPlatformVersion(root)) {
        console.log(`[version] Wrote ${file}`);
      }
      return;
    }

    console.error(
      'usage: node scripts/version.mjs [--root <dir>] [--check|--sync|--print platform|app|code]',
    );
    process.exit(2);
  } catch (error) {
    console.error(`[version] ${error.message}`);
    process.exit(1);
  }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath && invokedPath.toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  main();
}
