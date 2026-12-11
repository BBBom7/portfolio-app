// Tests for the public privacy check. Token-shaped strings are built at run time so this file passes the check itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathProblem, secretProblems, check } from '../privacy-check.mjs';

test('flags personal-data folders and PLAN.md anywhere in the tree', () => {
  assert.match(pathProblem('data/x.json') ?? '', /data/);
  assert.match(pathProblem('tmp/test-fixtures/a.json') ?? '', /test-fixtures/);
  assert.match(pathProblem('a/legacy/calc.js') ?? '', /legacy/);
  assert.match(pathProblem('evidence/phase-0/x.png') ?? '', /evidence/);
  assert.match(pathProblem('docs/PLAN.md') ?? '', /PLAN\.md/);
  assert.equal(pathProblem('app/index.html'), null);
  assert.equal(pathProblem('app/database.js'), null);
});

test('flags token patterns and private keys without echoing them', () => {
  const classic = 'gh' + 'p_' + 'a'.repeat(36);
  const fine = 'github' + '_pat_' + 'B'.repeat(30);
  const oauth = 'gh' + 'o_' + '1'.repeat(36);
  const key = '-----BEGIN ' + 'EC PRIVATE KEY-----';
  const found = secretProblems(['ok', classic, fine, oauth, key].join('\n'));
  assert.deepEqual(found.map((f) => f.line), [2, 3, 4, 5]);
  assert.ok(!JSON.stringify(found).includes(classic));
  assert.deepEqual(secretProblems('ghp_short and github_pat_'), []);
});

test('check walks the tree, including ignored files, but skips node_modules', () => {
  const root = mkdtempSync(join(tmpdir(), 'privacy-'));
  try {
    mkdirSync(join(root, 'node_modules', 'data'), { recursive: true });
    writeFileSync(join(root, 'node_modules', 'data', 'x.json'), '{}');
    writeFileSync(join(root, 'ok.js'), 'export {};');
    assert.deepEqual(check(root).problems, []);
    mkdirSync(join(root, 'tmp', 'data'), { recursive: true });
    writeFileSync(join(root, 'tmp', 'data', 'buys.json'), '[]');
    assert.deepEqual(check(root).problems, ['tmp/data/buys.json: inside a folder named data/']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
