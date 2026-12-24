// Repository root: ARTBID_TEST_PASSWORD=... node scripts/local-seller-accounts.mjs
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  cleanupSql, createManifest, loadManifest, localOrigin, makeLocalSql, saveManifest, withManifestLock,
} from './local-seller-storage.mjs';

const backendDirectory = fileURLToPath(new URL('../../Artbid/', import.meta.url));
const manifestDirectory = fileURLToPath(new URL('../.local-dev/seller-accounts/', import.meta.url));

function failure(stage, detail, run) {
  return new Error(`${stage}: ${detail}. Run ID: ${run}. Check the local manifest.`);
}

async function signup(origin, account, password, timeoutMs, fetcher) {
  let response;
  try {
    response = await fetcher(`${origin}/api/auth/signup`, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        email: account.email, password,
        name: account.role === 'BIDDER' ? '검증 일반회원' : `검증 판매자 ${account.label.endsWith('a') ? 'A' : 'B'}`,
      }),
    });
  } catch (cause) {
    throw new Error(cause?.name === 'TimeoutError' ? 'request timed out' : 'network request failed');
  }
  if (response.status !== 201) throw new Error(`HTTP ${response.status}`);
  const member = await response.json().catch(() => null);
  if (!Number.isSafeInteger(member?.id) || member.id <= 0 || member.email !== account.email) {
    throw new Error('unexpected signup response');
  }
  return member;
}

function cleanupRecorded(state, sql) {
  const query = cleanupSql(state.accounts);
  if (query) {
    try { sql(query); }
    catch { throw failure('Account cleanup failed', 'database operation stopped; related data or identity mismatch may exist', state.run); }
  }
}

export async function createLocalSellerAccounts(base, password, options = {}) {
  const origin = localOrigin(base);
  if (!password || password.length < 8 || password.length > 64) {
    throw new Error('ARTBID_TEST_PASSWORD must contain 8–64 characters.');
  }
  const directory = options.directory ?? manifestDirectory;
  const fetcher = options.fetcher ?? fetch;
  const sql = options.sql ?? makeLocalSql(backendDirectory);
  const timeoutMs = options.timeoutMs ?? 15000;
  try {
    if (sql('SELECT 1;') !== '1') throw new Error();
  } catch {
    throw new Error('Local ArtBid Compose database is unavailable; signup was not requested.');
  }
  const { file, state } = createManifest(directory, randomUUID(), origin);
  const accounts = [];

  // Store each email before sending signup, including requests whose responses are lost.
  return withManifestLock(file, async () => {
    try {
      for (const account of state.accounts) {
        account.attempted = true;
        saveManifest(file, state);
        let member;
        try {
          member = await signup(origin, account, password, timeoutMs, fetcher);
        } catch (cause) {
          throw failure(`Account signup failed (${account.label})`, cause.message, state.run);
        }
        account.id = member.id;
        saveManifest(file, state);
        try {
          const identity = `id=${member.id} AND email='${account.email}'`;
          const query = account.role === 'CONSIGNOR'
            ? `UPDATE member SET role='CONSIGNOR' WHERE ${identity} RETURNING id;`
            : `SELECT id FROM member WHERE ${identity};`;
          const matched = sql(query);
          if (!matched.split(/\r?\n/).includes(String(member.id))) throw new Error();
        } catch {
          throw failure(`Account verification/role update failed (${account.label})`, 'local API and Compose database could not be matched', state.run);
        }
        accounts.push({ ...member, role: account.role, password });
      }
      return { accounts, run: state.run, cleanup: () => cleanupLocalSellerAccounts(state.run, { directory, sql }) };
    } catch (cause) {
      // Do not hide the original failure. An ambiguous request may still complete later;
      // retain the manifest for an explicit cleanup after checking the local DB.
      try { cleanupRecorded(state, sql); }
      catch (cleanupError) { throw new Error(`${cause.message}\n${cleanupError.message}`); }
      throw cause;
    }
  });
}

export async function cleanupLocalSellerAccounts(run, options = {}) {
  const directory = options.directory ?? manifestDirectory;
  const { file } = loadManifest(directory, run);
  const sql = options.sql ?? makeLocalSql(backendDirectory);
  return withManifestLock(file, async () => {
    const { state } = loadManifest(directory, run);
    cleanupRecorded(state, sql);
    // Keep the manifest: repeated cleanup can catch a signup whose response was delayed.
    return state.accounts.filter((account) => account.attempted).map(({ email }) => email);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const command = process.argv[2] ?? 'create';
    if (command === 'cleanup') {
      const emails = await cleanupLocalSellerAccounts(process.argv[3] ?? '');
      console.log(`Cleanup completed for ${emails.length} recorded account(s). Manifest retained for verification.`);
    } else if (command === 'create') {
      const { accounts, run } = await createLocalSellerAccounts(
        process.env.ARTBID_TEST_API_ORIGIN ?? 'http://127.0.0.1:8080',
        process.env.ARTBID_TEST_PASSWORD,
      );
      console.log('Local accounts created. Use ARTBID_TEST_PASSWORD and log in again after role changes.');
      console.log(`Run ID: ${run}`);
      for (const { email, role } of accounts) console.log(`${role}: ${email}`);
      console.log(`Cleanup: node scripts/local-seller-accounts.mjs cleanup ${run}`);
    } else throw new Error('Use create or cleanup <run-id>.');
  } catch (cause) {
    console.error(cause.message);
    process.exitCode = 1;
  }
}
