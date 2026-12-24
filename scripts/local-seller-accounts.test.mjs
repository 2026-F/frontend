import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createLocalSellerAccounts, cleanupLocalSellerAccounts } from './local-seller-accounts.mjs';
import { localOrigin, loadManifest, withManifestLock } from './local-seller-storage.mjs';

function fixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'seller-accounts-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const sqlCalls = [];
  const sql = (query) => {
    sqlCalls.push(query);
    if (query === 'SELECT 1;') return '1';
    return /^(UPDATE|SELECT id)/.test(query) ? query.match(/id=(\d+)/)[1] : '';
  };
  let count = 0;
  const okSignup = async (_, options) => {
    const body = JSON.parse(options.body);
    return new Response(JSON.stringify({ id: ++count, email: body.email, name: body.name }), { status: 201 });
  };
  const manifest = () => {
    const file = readdirSync(directory).find((name) => name.endsWith('.json'));
    return JSON.parse(readFileSync(path.join(directory, file), 'utf8'));
  };
  return { directory, sql, sqlCalls, okSignup, manifest };
}

test('기본 생성은 가입한 계정만 역할을 바꾸고 실행 ID로 정리한다', async (t) => {
  const f = fixture(t);
  const result = await createLocalSellerAccounts('http://127.0.0.1:8080', 'test-password', {
    directory: f.directory, sql: f.sql, fetcher: f.okSignup,
  });
  assert.equal(result.accounts.length, 3);
  const state = f.manifest();
  assert.equal(state.run, result.run);
  assert.deepEqual(state.accounts.map((a) => a.id), [1, 2, 3]);
  assert.doesNotMatch(JSON.stringify(state), /test-password/);
  assert.equal(f.sqlCalls.length, 4);
  await result.cleanup();
  assert.match(f.sqlCalls.at(-1), /seller_cleanup_expected/);
  assert.match(f.sqlCalls.at(-1), /Related data exists/);
  for (const account of state.accounts) assert.ok(f.sqlCalls.at(-1).includes(account.email));
});

test('가입 요청 제한 시간이 지나면 실행 ID와 생성 시도 기록을 남긴다', async (t) => {
  const f = fixture(t);
  const delayed = async (_, options) => {
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.ok(options.signal.aborted);
    throw options.signal.reason;
  };
  await assert.rejects(createLocalSellerAccounts('http://localhost:8080', 'test-password', {
    directory: f.directory, sql: f.sql, fetcher: delayed, timeoutMs: 5,
  }), /Account signup failed \(bidder\): request timed out.*Run ID/);
  const state = f.manifest();
  assert.equal(state.accounts[0].attempted, true);
  assert.equal(state.accounts[0].id, null);
  assert.equal(state.accounts[1].attempted, false);
  // 응답 유실 계정의 정확한 이메일만 다음 정리 요청에서 조회한다.
  await cleanupLocalSellerAccounts(state.run, { directory: f.directory, sql: f.sql });
  assert.ok(f.sqlCalls.at(-1).includes(state.accounts[0].email));
  assert.ok(!f.sqlCalls.at(-1).includes(state.accounts[1].email));
});

test('일부 계정만 생성되고 정리도 실패하면 양쪽 오류와 기록을 유지한다', async (t) => {
  const f = fixture(t);
  let attempts = 0;
  const fetcher = (...args) => ++attempts === 1 ? f.okSignup(...args) : new Response(null, { status: 409 });
  const sql = (query) => {
    if (query === 'SELECT 1;' || query.startsWith('SELECT id')) return '1';
    throw new Error('database unavailable');
  };
  await assert.rejects(createLocalSellerAccounts('http://localhost:8080', 'test-password', {
    directory: f.directory, sql, fetcher,
  }), /Account signup failed \(seller-a\): HTTP 409[\s\S]*Account cleanup failed/);
  const state = f.manifest();
  assert.equal(state.accounts[0].id, 1);
  assert.equal(state.accounts[1].id, null);
  assert.equal(state.accounts[2].attempted, false);
  const expected = f.sqlCalls.length;
  await cleanupLocalSellerAccounts(state.run, { directory: f.directory, sql: f.sql });
  assert.equal(f.sqlCalls.length, expected + 1);
  assert.ok(!f.sqlCalls.at(-1).includes(state.accounts[2].email));
});

test('원격 주소와 변조된 실행 ID, 계정 이메일은 거절한다', async (t) => {
  const f = fixture(t);
  assert.throws(() => localOrigin('https://example.com'), /local HTTP/);
  await assert.rejects(cleanupLocalSellerAccounts('../other', { directory: f.directory, sql: f.sql }), /Invalid run ID/);
  const result = await createLocalSellerAccounts('http://localhost:8080', 'test-password', {
    directory: f.directory, sql: f.sql, fetcher: f.okSignup,
  });
  const { state, file } = loadManifest(f.directory, result.run);
  state.accounts[0].email = 'another@example.test';
  writeFileSync(file, JSON.stringify(state));
  await assert.rejects(cleanupLocalSellerAccounts(result.run, { directory: f.directory, sql: f.sql }), /Invalid account identity/);
});


test('ArtBid 로컬 DB가 없어도 다른 로컬 API로 가입 요청을 보내지 않는다', async (t) => {
  const f = fixture(t);
  let requested = false;
  await assert.rejects(createLocalSellerAccounts('http://localhost:8080', 'test-password', {
    directory: f.directory, sql: () => { throw new Error('unavailable'); },
    fetcher: async () => { requested = true; throw new Error(); },
  }), /Compose database is unavailable/);
  assert.equal(requested, false);
  assert.equal(readdirSync(f.directory).length, 0);
});


test('강제 종료된 잠금은 회수하고 실행 중인 보유자의 잠금은 유지한다', async (t) => {
  const f = fixture(t);
  const file = path.join(f.directory, 'run.json');
  const module = new URL('./local-seller-storage.mjs', import.meta.url).href;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e',
    `import { withManifestLock } from ${JSON.stringify(module)}; await withManifestLock(process.argv[1], () => process.exit(42));`, file]);
  assert.equal(child.status, 42);
  await withManifestLock(file, async () => {
    await assert.rejects(withManifestLock(file, () => assert.fail('live lock was stolen')), /Another account process/);
  });
  await withManifestLock(file, async () => {});
  assert.deepEqual(readdirSync(f.directory), []);
});
