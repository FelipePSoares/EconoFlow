#!/usr/bin/env node
/**
 * Guards the changed-area classifier and the GitHub Actions jobs it gates.
 *
 * Run with:  node --test scripts/detect-changes.test.mjs
 *
 * A skipped job is only safe when the map is complete. Unknown files and workflow
 * changes therefore fall back to every area, while documentation changes can run
 * the lightweight detection job alone.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { AREAS, allAreas, detectAreas, formatOutput } from './detect-changes.mjs';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const detector = join(repositoryRoot, 'scripts', 'detect-changes.mjs');
const workflowPath = join(repositoryRoot, '.github', 'workflows', 'BuildAndTests.yml');

/** Every area defaults to false; each test lists only the ones it expects to change. */
function expected(overrides = {}) {
  return { ...Object.fromEntries(AREAS.map((area) => [area, false])), ...overrides };
}

/** Runs the CLI as the workflow does and returns its stdout lines as key/value pairs. */
function runCli(args, options = {}) {
  const result = spawnSync(process.execPath, [detector, ...args], {
    encoding: 'utf8',
    ...options,
  });
  const values = Object.fromEntries(
    result.stdout
      .trimEnd()
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split('=')),
  );
  return { ...result, values };
}

/** Returns one job block from the CI workflow, without its two-space-indented header. */
function jobBlock(workflowFile, jobId) {
  const normalizedWorkflow = workflowFile.replace(/\r\n/g, '\n');
  const jobsStart = normalizedWorkflow.indexOf('\njobs:\n');
  assert.ok(jobsStart >= 0, 'BuildAndTests.yml has no jobs block');
  const jobs = normalizedWorkflow.slice(jobsStart + '\njobs:\n'.length);
  const match = new RegExp(
    `(?:^|\\r?\\n)  ${jobId}:\\r?\\n([\\s\\S]*?)(?=\\r?\\n  [a-z0-9-]+:\\r?\\n|$)`,
  ).exec(jobs);
  assert.ok(match, `BuildAndTests.yml has no ${jobId} job`);
  return match[1];
}

test('backend source changes run the backend checks and the integration stack', () => {
  assert.deepEqual(
    detectAreas(['EasyFinance.Server/Controllers/ExpensesController.cs']),
    expected({ backend: true, integration: true }),
  );
});

test('backend test-only changes run the backend checks without the integration stack', () => {
  assert.deepEqual(
    detectAreas(['EasyFinance.Application.Tests/ExpenseServiceTests.cs']),
    expected({ backend: true }),
  );
});

test('backend build inputs run backend checks and rebuild the integration app', () => {
  for (const path of [
    'Directory.Build.props',
    'Directory.Build.targets',
    'global.json',
    'nuget.config',
    'EasyFinance.sln',
    '.editorconfig',
  ]) {
    assert.deepEqual(
      detectAreas([path]),
      expected({ backend: true, integration: true }),
      path,
    );
  }
});

test('a backend source change mixed with a test change still runs integration', () => {
  assert.deepEqual(
    detectAreas([
      'EasyFinance.Domain/Expense.cs',
      'EasyFinance.Domain.Tests/ExpenseTests.cs',
    ]),
    expected({ backend: true, integration: true }),
  );
});

test('web source changes run Angular checks and the integration stack', () => {
  assert.deepEqual(
    detectAreas(['easyfinance.client/src/app/features/expense/add-expense.component.ts']),
    expected({ web: true, integration: true }),
  );
});

test('Cypress-only changes run Angular checks and the integration stack', () => {
  for (const path of [
    'easyfinance.client/cypress/e2e/auth.cy.ts',
    'easyfinance.client/cypress.config.ts',
  ]) {
    assert.deepEqual(
      detectAreas([path]),
      expected({ web: true, integration: true }),
      path,
    );
  }
});

test('Angular unit-test configuration changes run only the web checks', () => {
  for (const path of [
    'easyfinance.client/src/app/core/http.spec.ts',
    'easyfinance.client/karma.conf.js',
    'easyfinance.client/tsconfig.spec.json',
  ]) {
    assert.deepEqual(detectAreas([path]), expected({ web: true }), path);
  }
});

test('mobile-only changes run only the mobile checks', () => {
  assert.deepEqual(
    detectAreas(['econoflow-mobile/src/screens/ExpenseFormScreen.tsx']),
    expected({ mobile: true }),
  );
});

test('markdown inside a build area follows that area instead of the documentation rule', () => {
  assert.deepEqual(
    detectAreas(['easyfinance.client/README.md', 'econoflow-mobile/setup.md']),
    expected({ web: true, integration: true, mobile: true }),
  );
});

test('script-only changes need no build or test job (policy tests are always on)', () => {
  assert.deepEqual(
    detectAreas(['scripts/version.mjs']),
    expected(),
  );
});

test('audit-gate changes run both npm audit jobs', () => {
  assert.deepEqual(
    detectAreas(['scripts/audit-gate.mjs']),
    expected({ web: true, mobile: true }),
  );
});

test('NuGet validation-script changes run the backend job', () => {
  for (const path of [
    'scripts/nuget-source-mapping.test.ps1',
    'scripts/nuget-vulnerability-pinning.test.ps1',
  ]) {
    assert.deepEqual(
      detectAreas([path]),
      expected({ backend: true }),
      path,
    );
  }
});

test('the security-exception register reruns the audit jobs that read it', () => {
  assert.deepEqual(
    detectAreas(['docs/security/security-exceptions.md']),
    expected({ web: true, mobile: true }),
  );
});

test('documentation-only changes run no validation job', () => {
  assert.deepEqual(
    detectAreas([
      'README.md',
      'AGENTS.md',
      'architecture.md',
      'requirements.md',
      'SECURITY.md',
      'CHANGELOG.md',
      'docs/README.md',
      'docs/architecture/backend/hosting.md',
      'docs/development/workflow.md',
      '.claude/agents/codereview.md',
      '.github/CONTRIBUTING.md',
      '.github/pull_request_template.md',
      '.github/dependabot.yml',
      '.env.example',
      'LICENSE',
      '.gitignore',
      '.gitattributes',
      '.github/workflows/old-template.yml.disabled',
    ]),
    expected(),
  );
});

test('container files run the integration stack', () => {
  for (const path of [
    'Dockerfile',
    '.dockerignore',
    'docker/Dockerfile.dev',
    'docker-compose.dev.yml',
  ]) {
    assert.deepEqual(detectAreas([path]), expected({ integration: true }), path);
  }
});

test('platform VERSION changes run platform checks and integration', () => {
  assert.deepEqual(
    detectAreas(['VERSION']),
    expected({ backend: true, web: true, integration: true }),
  );
});

test('an executable workflow change runs every area', () => {
  for (const path of ['.github/workflows/BuildAndTests.yml', '.github/workflows/Release.yml']) {
    assert.deepEqual(detectAreas([path]), allAreas(), path);
  }
});

test('an unknown root or shared file is conservative and runs every area', () => {
  assert.deepEqual(detectAreas(['some-new-root-file.txt']), allAreas());
});

test('mixed changes only run the areas they need', () => {
  assert.deepEqual(
    detectAreas([
      'econoflow-mobile/app.json',
      'docs/development/commands.md',
    ]),
    expected({ mobile: true }),
  );
  assert.deepEqual(
    detectAreas([
      'EasyFinance.Application/ExpenseService.cs',
      'econoflow-mobile/app.json',
    ]),
    expected({ backend: true, mobile: true, integration: true }),
  );
  assert.deepEqual(
    detectAreas([
      'EasyFinance.Server/Program.cs',
      'easyfinance.client/src/main.ts',
    ]),
    expected({ backend: true, web: true, integration: true }),
  );
});

test('empty input and blank lines run nothing', () => {
  assert.deepEqual(detectAreas([]), expected());
  assert.deepEqual(detectAreas(['', '   ', '\t']), expected());
});

test('Windows path separators and leading ./ are normalised', () => {
  assert.deepEqual(
    detectAreas(['.\\EasyFinance.Server\\Program.cs', './docs/README.md']),
    expected({ backend: true, integration: true }),
  );
});

test('the manual-dispatch fallback marks every area changed', () => {
  assert.deepEqual(
    allAreas(),
    expected(Object.fromEntries(AREAS.map((area) => [area, true]))),
  );
});

test('the output is one key=value line per area and ends with a newline', () => {
  const output = formatOutput(expected({ mobile: true }));
  assert.ok(output.endsWith('\n'));
  assert.deepEqual(
    output.trimEnd().split('\n'),
    AREAS.map((area) => `${area}=${area === 'mobile' ? 'true' : 'false'}`),
  );
});

test('the CLI prints every area for --all', () => {
  const { status, values } = runCli(['--all']);
  assert.equal(status, 0);
  for (const area of AREAS) assert.equal(values[area], 'true', area);
});

test('the CLI reads a changed-files file', () => {
  const directory = mkdtempSync(join(tmpdir(), 'econoflow-detect-'));
  try {
    const file = join(directory, 'changed.txt');
    writeFileSync(file, 'econoflow-mobile/src/App.tsx\n', 'utf8');
    const { status, values } = runCli([file]);
    assert.equal(status, 0);
    assert.equal(values.mobile, 'true');
    assert.equal(values.backend, 'false');
    assert.equal(values.integration, 'false');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the CLI reads changed paths from stdin', () => {
  const { status, values } = runCli(['-'], { input: 'easyfinance.client/src/main.ts\n' });
  assert.equal(status, 0);
  assert.equal(values.web, 'true');
  assert.equal(values.integration, 'true');
});

test('the CLI fails with exit 2 when the changed-files file is missing', () => {
  const directory = mkdtempSync(join(tmpdir(), 'econoflow-detect-missing-'));
  try {
    const { status, stderr } = runCli([join(directory, 'missing.txt')]);
    assert.equal(status, 2);
    assert.match(stderr, /\[detect-changes\]/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the MR workflow has one change-detection job that tests and runs the classifier', () => {
  const workflow = readFileSync(workflowPath, 'utf8');
  const changes = jobBlock(workflow, 'changes');

  assert.match(changes, /node --test scripts\/detect-changes\.test\.mjs/);
  assert.match(changes, /node --test scripts\/docs-organization\.test\.mjs/);
  assert.match(changes, /node scripts\/detect-changes\.mjs/);
  assert.match(changes, /--all/);
  assert.match(changes, /git diff --name-only/);
  assert.match(changes, /\$GITHUB_OUTPUT/);
  assert.match(changes, /GITHUB_STEP_SUMMARY/);
});

test('the MR validation jobs are gated by the detected areas', () => {
  const workflow = readFileSync(workflowPath, 'utf8');
  const gates = [
    ['backend-build', /needs\.changes\.outputs\.(?:backend|integration) == 'true'/],
    ['backend-tests', /needs\.changes\.outputs\.backend == 'true'/],
    ['web-tests', /needs\.changes\.outputs\.web == 'true'/],
    ['mobile-check', /needs\.changes\.outputs\.mobile == 'true'/],
    ['integration-tests', /needs\.changes\.outputs\.integration == 'true'/],
  ];

  for (const [jobId, gate] of gates) {
    const block = jobBlock(workflow, jobId);
    assert.match(block, /needs:/, `${jobId} does not depend on the changes job`);
    assert.match(block, gate, `${jobId} is not gated on its changed area`);
  }
});

test('the lightweight policy script tests stay always-on', () => {
  const workflow = readFileSync(workflowPath, 'utf8');
  const scripts = jobBlock(workflow, 'script-tests');

  assert.doesNotMatch(scripts, /needs:/);
  assert.doesNotMatch(scripts, /if: needs\.changes\.outputs/);
  assert.match(scripts, /node --test "scripts\/\*\.test\.mjs"/);
});

test('the MR workflow no longer uses a separate mobile paths-filter', () => {
  const workflow = readFileSync(workflowPath, 'utf8');
  assert.doesNotMatch(workflow, /dorny\/paths-filter|mobile-changes/);
});
