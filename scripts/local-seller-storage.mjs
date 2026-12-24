import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, rmdirSync, unlinkSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const roles = { bidder: 'BIDDER', 'seller-a': 'CONSIGNOR', 'seller-b': 'CONSIGNOR' };
const emailFor = (run, label) => `seller-local-${label}-${run}@example.test`;

export function localOrigin(base) {
  const origin = new URL(base);
  if (origin.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(origin.hostname) ||
      origin.pathname !== '/' || origin.username || origin.password || origin.search || origin.hash) {
    throw new Error('Only a local HTTP API origin is supported.');
  }
  return origin.origin;
}

export function createManifest(directory, run, origin) {
  if (!UUID.test(run)) throw new Error('Invalid run ID.');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, `${run}.json`);
  const state = { version: 1, run, origin, accounts: Object.entries(roles).map(([label, role]) =>
    ({ label, role, email: emailFor(run, label), id: null, attempted: false })) };
  writeFileSync(file, JSON.stringify(state, null, 2), { mode: 0o600, flag: 'wx' });
  return { file, state };
}

export function loadManifest(directory, run) {
  if (!UUID.test(run)) throw new Error('Invalid run ID.');
  const file = path.join(directory, `${run}.json`);
  const state = JSON.parse(readFileSync(file, 'utf8'));
  if (state.version !== 1 || state.run !== run || localOrigin(state.origin) !== state.origin ||
      !Array.isArray(state.accounts) || state.accounts.length !== Object.keys(roles).length) {
    throw new Error('Invalid account manifest.');
  }
  const labels = new Set();
  for (const account of state.accounts) {
    if (!Object.hasOwn(roles, account.label) || labels.has(account.label) ||
        account.role !== roles[account.label] || account.email !== emailFor(run, account.label) ||
        (account.id !== null && (!Number.isSafeInteger(account.id) || account.id <= 0)) ||
        typeof account.attempted !== 'boolean') throw new Error('Invalid account identity in manifest.');
    labels.add(account.label);
  }
  return { file, state };
}

export function saveManifest(file, state) {
  writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 2), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

function processAlive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) { if (error.code === 'ESRCH') return false; throw error; }
}

function removeOwner(lock, owner) {
  // The unique owner filename prevents a stale reaper from removing a replacement lock.
  try { unlinkSync(path.join(lock, owner)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  try { rmdirSync(lock); }
  catch (error) { if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error; }
}

export async function withManifestLock(file, fn) {
  const lock = `${file}.lock`;
  const owner = `${process.pid}-${randomUUID()}`;
  const candidate = `${lock}.${owner}`;
  mkdirSync(candidate, { mode: 0o700 });
  writeFileSync(path.join(candidate, owner), '', { mode: 0o600 });
  try {
    // Publish a nonempty directory atomically: a crash cannot leave an ownerless lock.
    for (;;) {
      try { renameSync(candidate, lock); break; }
      catch (error) {
        if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EISDIR', 'ENOTDIR'].includes(error.code)) throw error;
        let owners;
        try { owners = readdirSync(lock); }
        catch (cause) {
          if (cause.code === 'ENOENT') continue;
          if (cause.code === 'ENOTDIR') throw new Error('Legacy lock file exists. Verify no account process is running before removing it.');
          throw cause;
        }
        if (owners.length === 0) {
          try { rmdirSync(lock); }
          catch (cause) { if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(cause.code)) throw cause; }
          continue;
        }
        const match = owners.length === 1 && /^(\d+)-[0-9a-f-]{36}$/i.exec(owners[0]);
        if (!match || !Number.isSafeInteger(Number(match[1])) || Number(match[1]) <= 0) {
          throw new Error('Invalid account manifest lock.');
        }
        if (processAlive(Number(match[1]))) throw new Error('Another account process is running for this run ID.');
        removeOwner(lock, owners[0]);
      }
    }
    try { return await fn(); }
    finally { removeOwner(lock, owner); }
  } finally {
    rmSync(candidate, { recursive: true, force: true });
  }
}

export function makeLocalSql(backendDirectory) {
  if (process.env.DOCKER_HOST || process.env.DOCKER_CONTEXT) {
    throw new Error('Unset DOCKER_HOST/DOCKER_CONTEXT; only the local Docker engine is supported.');
  }
  const context = JSON.parse(execFileSync('docker', ['context', 'inspect'], { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] }))[0];
  if (!/^(npipe:\/\/|unix:\/\/)/.test(context.Endpoints.docker.Host)) throw new Error('Remote Docker contexts are not supported.');
  return (query) => execFileSync('docker', [
    'compose', 'exec', '-T', 'postgres', 'psql', '-U', 'artbid', '-d', 'artbid', '-v', 'ON_ERROR_STOP=1', '-At',
  ], { cwd: backendDirectory, input: query, encoding: 'utf8', timeout: 15000, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}

/** Exact generated addresses and returned IDs only; protect records attached after account creation. */
export function cleanupSql(accounts) {
  const attempted = accounts.filter((account) => account.attempted);
  if (!attempted.length) return null;
  const rows = attempted.map(({ email, id }) => `('${email}',${id ?? 'NULL'}::bigint)`).join(',');
  return `BEGIN;
    SET LOCAL lock_timeout = '3s';
    LOCK TABLE member IN SHARE ROW EXCLUSIVE MODE;
    CREATE TEMP TABLE seller_cleanup_expected(email text, id bigint) ON COMMIT DROP;
    INSERT INTO seller_cleanup_expected VALUES ${rows};
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM seller_cleanup_expected e JOIN member m ON m.id=e.id WHERE m.email<>e.email)
        OR EXISTS (SELECT 1 FROM seller_cleanup_expected e JOIN member m ON m.email=e.email WHERE e.id IS NOT NULL AND m.id<>e.id)
      THEN RAISE EXCEPTION 'Account identity mismatch'; END IF;
    END $$;
    CREATE TEMP TABLE seller_cleanup_target ON COMMIT DROP AS
      SELECT m.id FROM member m JOIN seller_cleanup_expected e ON m.email=e.email
      WHERE e.id IS NULL OR m.id=e.id;
    DO $$ DECLARE related record; found boolean; BEGIN
      FOR related IN SELECT table_schema, table_name, column_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name IN ('member_id','consignor_id','bidder_id','winner_id','host_id','sender_id','seller_id','buyer_id','requester_id')
      LOOP
        EXECUTE format('LOCK TABLE %I.%I IN SHARE ROW EXCLUSIVE MODE', related.table_schema, related.table_name);
        EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I WHERE %I IN (SELECT id FROM pg_temp.seller_cleanup_target))',
          related.table_schema, related.table_name, related.column_name) INTO found;
        IF found THEN RAISE EXCEPTION 'Related data exists; cleanup stopped'; END IF;
      END LOOP;
    END $$;
    DELETE FROM member WHERE id IN (SELECT id FROM seller_cleanup_target);
    COMMIT;`;
}
