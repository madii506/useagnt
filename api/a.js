// AGNT data relay and agent runtime. Every number on the page comes through here, read live.
const crypto = require('crypto');
const zlib = require('zlib');
const Face = require('../assets/js/face.js');

const RPCS = [process.env.AGNT_RPC, 'https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'].filter(Boolean);
const JUP = 'https://lite-api.jup.ag';
const GATE = 'https://ai-gateway.vercel.sh/v1';
const TAG = 'FfCf6EUNKM7hKCprEDpPW7STFWUx3B1qMLj1rJS6MYaC';
const MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const SOL = 'So11111111111111111111111111111111111111112';
const AGENT_PAY = 'pUmPFn9WvfaN2WTVGnCEtJTd2ATTpvpsKRz6jVzu6u4';
const FEE_CONFIG = '8Wf5TiAheLUqBrKXeYg2JtAFFMWtKdG2BSFgqUcPVwTt';
const RENT_FLOOR = 890880;
const TIERS = { l: ['openai/gpt-4.1-nano', 'openai/gpt-4.1-mini'], m: ['openai/gpt-4.1-mini'], h: ['openai/gpt-4.1', 'openai/gpt-4.1-mini'] };
const COOL_MIN = Number(process.env.AGNT_COOLDOWN_MIN || 10);
const DAILY_USD = Number(process.env.AGNT_DAILY_USD || 2);
const JOBS = {
  scout: { label: 'Scout', task: 'You watch brand-new pump.fun launches. From the list of new coins, pick the one most worth a look and say why in one line, using only the numbers given.' },
  analyst: { label: 'Analyst', task: "You read your own coin's numbers and the market around it. Write a short, plain note on how your coin is doing right now." },
  sentinel: { label: 'Sentinel', task: 'You check trending pump.fun coins for risk signals using only the numbers given: mint authority, freeze authority, top-10 holder share, organic score. Name the cleanest-looking and the riskiest-looking, with their numbers.' },
  poet: { label: 'Poet', task: 'Write four short lines about what the numbers say today. Concrete, no rhyme needed.' },
  archivist: { label: 'Archivist', task: 'Keep a diary of your coin. Say what changed since your last note, with numbers.' },
  herald: { label: 'Herald', task: "Write one post for your coin's community: warm and honest, no promises, no price predictions." }
};
const cache = new Map();
const isB58 = s => typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
class Say extends Error {}
const say = m => { throw new Say(m); };

async function get(url, opt = {}, ttl = 0) {
  const k = url + (opt.body || '');
  const hit = cache.get(k); if (ttl && hit && Date.now() - hit.t < ttl) return hit.v;
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), opt.timeout || 9000);
  try {
    const r = await fetch(url, { ...opt, signal: ac.signal, headers: { 'content-type': 'application/json', accept: 'application/json', ...(opt.headers || {}) } });
    if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
    const v = await r.json(); if (ttl) cache.set(k, { t: Date.now(), v }); return v;
  } finally { clearTimeout(tm); }
}
async function rpc(method, params, ttl = 0) {
  let err;
  for (const u of RPCS) { try { const j = await get(u, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), timeout: 10000 }, ttl); if (j.error) throw new Error(j.error.message); return j.result; } catch (e) { err = e; } }
  throw err;
}
async function rpcBatch(calls) {
  const body = JSON.stringify(calls.map((c, i) => ({ jsonrpc: '2.0', id: i, method: c[0], params: c[1] })));
  for (const u of RPCS) { try { const out = await get(u, { method: 'POST', body, timeout: 14000 }); if (Array.isArray(out)) { const by = []; for (const r of out) by[r.id] = r.result; return by; } } catch (e) { /* next */ } }
  return [];
}
const slim = t => t && ({ id: t.id, name: t.name, symbol: t.symbol, icon: t.icon || null, mcap: t.mcap ?? null, price: t.usdPrice ?? null, liq: t.liquidity ?? null, holders: t.holderCount ?? null, organic: t.organicScore ?? null, launchpad: t.launchpad || null, created: t.firstPool && t.firstPool.createdAt || t.createdAt || null, change1h: t.stats1h && t.stats1h.priceChange != null ? t.stats1h.priceChange : null, change24h: t.stats24h && t.stats24h.priceChange != null ? t.stats24h.priceChange : null, vol24h: t.stats24h ? (t.stats24h.buyVolume || 0) + (t.stats24h.sellVolume || 0) : null, buys24h: t.stats24h ? t.stats24h.numBuys ?? null : null, sells24h: t.stats24h ? t.stats24h.numSells ?? null : null, mintOff: t.audit ? t.audit.mintAuthorityDisabled ?? null : null, freezeOff: t.audit ? t.audit.freezeAuthorityDisabled ?? null : null, top10: t.audit ? t.audit.topHoldersPercentage ?? null : null, dev: t.dev || null, complete: t.bondingCurve != null ? t.bondingCurve >= 100 : null, curve: t.bondingCurve ?? null });
const BAD = /\b(n[i1]gg|f[a@]gg?[o0]?t|k[i1]ke|ch[i1]nk|sp[i1]c|r[e3]tard|tr[a@]nn)/i;
const clean = t => t && !BAD.test(`${t.name} ${t.symbol}`);

// ---------- live numbers ----------
async function solPrice() { const j = await get(`${JUP}/price/v3?ids=${SOL}`, {}, 20000); return j && j[SOL] && j[SOL].usdPrice || null; }
async function network() {
  const [slot, perf] = await Promise.all([rpc('getSlot', [{ commitment: 'confirmed' }], 4000).catch(() => null), rpc('getRecentPerformanceSamples', [6], 20000).catch(() => [])]);
  const p = (perf || []).filter(x => x.samplePeriodSecs);
  const secs = p.reduce((a, x) => a + x.samplePeriodSecs, 0), tx = p.reduce((a, x) => a + x.numTransactions, 0), nv = p.reduce((a, x) => a + (x.numNonVoteTransactions || 0), 0), slots = p.reduce((a, x) => a + x.numSlots, 0);
  return { slot, tps: secs ? Math.round(tx / secs) : null, userTps: secs && nv ? Math.round(nv / secs) : null, slotMs: slots ? Math.round(secs * 1000 / slots) : null };
}
async function pumpRecent() {
  const j = await get(`${JUP}/tokens/v2/recent`, {}, 6000);
  return (Array.isArray(j) ? j : []).filter(t => t.launchpad === 'pump.fun' && clean(t)).map(slim).slice(0, 30);
}
async function pumpTrending() {
  const j = await get(`${JUP}/tokens/v2/toptrending/1h?limit=60`, {}, 30000);
  return (Array.isArray(j) ? j : []).filter(t => t.launchpad === 'pump.fun' && clean(t)).map(slim).slice(0, 12);
}
async function feeTiers() {
  const hit = cache.get('tiers'); if (hit && Date.now() - hit.t < 600000) return hit.v;
  const r = await rpc('getAccountInfo', [FEE_CONFIG, { encoding: 'base64' }]);
  if (!r || !r.value) return null;
  const P = require('@pump-fun/pump-sdk');
  const fc = P.PUMP_SDK.decodeFeeConfig({ data: Buffer.from(r.value.data[0], 'base64'), owner: null, lamports: r.value.lamports, executable: false });
  const bps = f => f ? { lp: Number(f.lpFeeBps), protocol: Number(f.protocolFeeBps), creator: Number(f.creatorFeeBps) } : null;
  const v = { flat: bps(fc.flatFees), tiers: (fc.feeTiers || []).map(t => ({ fromSol: Number(t.marketCapLamportsThreshold) / 1e9, ...bps(t.fees) })) };
  cache.set('tiers', { t: Date.now(), v }); return v;
}
async function tokenizedAgents() {
  const hit = cache.get('tagents'); if (hit && Date.now() - hit.t < 900000) return hit.v;
  const r = await rpc('getProgramAccounts', [AGENT_PAY, { encoding: 'base64', dataSlice: { offset: 0, length: 0 }, filters: [{ memcmp: { offset: 0, bytes: 'PuYGdcSCaVP' } }] }]);
  const v = Array.isArray(r) ? r.length : null; cache.set('tagents', { t: Date.now(), v }); return v;
}
async function models() {
  const hit = cache.get('models'); if (hit && Date.now() - hit.t < 3600000) return hit.v;
  const tok = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || '';
  const j = await get(`${GATE}/models`, tok ? { headers: { authorization: `Bearer ${tok}` } } : {}, 0).catch(() => get(`${GATE}/models`, {}, 0));
  const want = new Set([...TIERS.l, ...TIERS.m, ...TIERS.h]);
  const v = ((j && j.data) || []).filter(m => want.has(m.id)).map(m => ({ id: m.id, name: m.name || m.id, in: m.pricing ? Number(m.pricing.input) * 1e6 : null, out: m.pricing ? Number(m.pricing.output) * 1e6 : null, ctx: m.context_window || null }));
  cache.set('models', { t: Date.now(), v }); return v;
}

// ---------- the registry: every AGNT birth is a memo next to a 0-lamport transfer to TAG ----------
let W = null; const web3 = () => W || (W = require('@solana/web3.js'));
async function agentOf(mint) { const { PublicKey, SystemProgram } = web3(); return (await PublicKey.createWithSeed(new PublicKey(process.env.AGNT_STUDIO), mint.slice(0, 32), SystemProgram.programId)).toBase58(); }
async function registry(force) {
  const hit = cache.get('reg'); if (hit && Date.now() - hit.t < (force ? 4000 : 20000)) return hit.v;
  if (!process.env.AGNT_STUDIO) return { rows: [], studio: false };
  const sigs = ((await rpc('getSignaturesForAddress', [TAG, { limit: 300 }]).catch(() => [])) || []).filter(x => !x.err).map(x => x.signature).slice(0, 200);
  const recs = [];
  for (let i = 0; i < sigs.length; i += 30) {
    const out = await rpcBatch(sigs.slice(i, i + 30).map(s => ['getTransaction', [s, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]]));
    out.forEach((t, k) => {
      if (!t || (t.meta && t.meta.err)) return;
      const msg = t.transaction && t.transaction.message, keys = (msg && msg.accountKeys) || [], payer = keys[0] && (keys[0].pubkey || keys[0]);
      for (const ix of (msg && msg.instructions) || []) {
        if (!(ix.programId === MEMO || ix.program === 'spl-memo') || typeof ix.parsed !== 'string') continue;
        const m = /^agnt:1:([1-9A-HJ-NP-Za-km-z]{32,44}):(scout|analyst|sentinel|poet|archivist|herald):([lmh]):(\d{4,5}):(.{0,90})$/.exec(ix.parsed.trim());
        if (m) recs.push({ mint: m[1], job: m[2], tier: m[3], bps: Number(m[4]), brief: m[5].trim(), payer, time: t.blockTime || null, sig: sigs[i + k] });
      }
    });
  }
  const byMint = new Map(); for (const r of recs.sort((a, b) => (b.time || 0) - (a.time || 0))) if (!byMint.has(r.mint)) byMint.set(r.mint, r); // newest record wins (a re-pair updates the brief)
  const list = [...byMint.values()].slice(0, 120);
  const P = list.length ? require('@pump-fun/pump-sdk') : null, { PublicKey } = web3();
  const rows = [];
  for (let i = 0; i < list.length; i += 30) {
    const part = list.slice(i, i + 30);
    const agents = await Promise.all(part.map(r => agentOf(r.mint)));
    const keys = []; part.forEach((r, k) => { keys.push(P.feeSharingConfigPda(new PublicKey(r.mint)).toBase58(), agents[k]); });
    const infos = await rpc('getMultipleAccounts', [keys, { encoding: 'base64' }]).catch(() => null);
    const vals = (infos && infos.value) || [];
    part.forEach((r, k) => {
      const sc = vals[k * 2], ag = vals[k * 2 + 1];
      let agentBps = 0, holders = [], admin = null, editable = null;
      if (sc) { try { const s = P.PUMP_SDK.decodeSharingConfig({ data: Buffer.from(sc.data[0], 'base64') }); admin = s.admin.toBase58(); editable = P.isSharingConfigEditable({ sharingConfig: s }); holders = s.shareholders.map(h => ({ address: h.address.toBase58(), bps: h.shareBps })); agentBps = (holders.find(h => h.address === agents[k]) || { bps: 0 }).bps; } catch (e) { /* unreadable */ } }
      rows.push({ ...r, agent: agents[k], lamports: ag ? ag.lamports : 0, agentBps, holders, admin, editable, paired: agentBps > 0 });
    });
  }
  const mints = rows.map(r => r.mint), tok = new Map();
  for (let i = 0; i < mints.length; i += 90) { const j = await get(`${JUP}/tokens/v2/search?query=${mints.slice(i, i + 90).join(',')}`, {}, 15000).catch(() => []); for (const t of (Array.isArray(j) ? j : [])) tok.set(t.id, slim(t)); }
  for (const r of rows) r.token = tok.get(r.mint) || null;
  const v = { rows: rows.filter(r => r.paired || (r.token && r.token.dev === r.payer)), studio: true };
  cache.set('reg', { t: Date.now(), v }); return v;
}

// ---------- storage for thoughts (Neon Postgres, optional) ----------
let SQL = null, ready = false;
const dbUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_DATABASE_URL || '';
async function db() {
  if (!dbUrl()) return null;
  if (!SQL) { const { neon } = require('@neondatabase/serverless'); SQL = neon(dbUrl()); }
  if (!ready) {
    await SQL.query('CREATE TABLE IF NOT EXISTS ag_thoughts (id BIGSERIAL PRIMARY KEY, mint TEXT NOT NULL, body TEXT NOT NULL, pick TEXT, model TEXT, tin INT, tout INT, cost_usd DOUBLE PRECISION, cost_lamports BIGINT, inputs TEXT, created_at TIMESTAMPTZ DEFAULT now())');
    await SQL.query('CREATE INDEX IF NOT EXISTS ag_thoughts_mint ON ag_thoughts (mint, id DESC)');
    await SQL.query('CREATE TABLE IF NOT EXISTS ag_state (mint TEXT PRIMARY KEY, busy_until TIMESTAMPTZ, last_at TIMESTAMPTZ, spent_lamports BIGINT DEFAULT 0, withdrawn_lamports BIGINT DEFAULT 0)');
    ready = true;
  }
  return SQL;
}
const gatewayToken = req => process.env.AI_GATEWAY_API_KEY || (req && req.headers && req.headers['x-vercel-oidc-token']) || process.env.VERCEL_OIDC_TOKEN || '';

async function thoughts(mint, limit = 30) {
  const sql = await db(); if (!sql) return null;
  const r = mint ? await sql.query('SELECT id, mint, body, pick, model, tin, tout, cost_usd, cost_lamports, created_at FROM ag_thoughts WHERE mint = $1 ORDER BY id DESC LIMIT $2', [mint, limit])
    : await sql.query('SELECT id, mint, body, pick, model, tin, tout, cost_usd, cost_lamports, created_at FROM ag_thoughts ORDER BY id DESC LIMIT $1', [limit]);
  return (r.rows || r).map(x => ({ ...x, cost_usd: Number(x.cost_usd), cost_lamports: Number(x.cost_lamports) }));
}

async function think(mint, req) {
  if (!isB58(mint)) say('Not a mint address.');
  const sql = await db(); if (!sql) say('The agent runtime is not connected on this deployment yet.');
  const token = gatewayToken(req); if (!token) say('The model gateway is not connected on this deployment yet.');
  const reg = await registry(); const me = reg.rows.find(r => r.mint === mint); if (!me) say('That coin is not an AGNT agent.');
  if (!me.paired) say('This agent is not a shareholder of its coin any more, so it cannot be paid.');
  const day = await sql.query("SELECT coalesce(sum(cost_usd),0) AS s FROM ag_thoughts WHERE created_at > now() - interval '1 day'");
  if (Number((day.rows || day)[0].s) >= DAILY_USD) say("Today's thinking budget for all agents is spent. They wake again as the 24-hour window rolls.");
  await sql.query('INSERT INTO ag_state (mint) VALUES ($1) ON CONFLICT (mint) DO NOTHING', [mint]);
  const lock = await sql.query(`UPDATE ag_state SET busy_until = now() + interval '90 seconds' WHERE mint = $1 AND (busy_until IS NULL OR busy_until < now()) AND (last_at IS NULL OR last_at < now() - make_interval(mins => $2)) RETURNING spent_lamports, withdrawn_lamports, last_at`, [mint, COOL_MIN]);
  const row = (lock.rows || lock)[0];
  if (!row) { const s = await sql.query('SELECT last_at FROM ag_state WHERE mint = $1', [mint]); const last = (s.rows || s)[0]; const wait = last && last.last_at ? Math.max(1, Math.ceil(COOL_MIN - (Date.now() - new Date(last.last_at).getTime()) / 60000)) : 1; say(`It just thought. Next thought in about ${wait} min.`); }
  const release = () => sql.query('UPDATE ag_state SET busy_until = NULL WHERE mint = $1', [mint]).catch(() => {});
  try {
    const [sol, list, bal, trend, recent, past] = await Promise.all([solPrice(), models().catch(() => []), rpc('getBalance', [me.agent, { commitment: 'confirmed' }]), pumpTrending().catch(() => []), pumpRecent().catch(() => []), thoughts(mint, 3)]);
    const lamports = bal && bal.value != null ? bal.value : 0;
    const spent = Number(row.spent_lamports || 0) - Number(row.withdrawn_lamports || 0);
    const pickModel = () => { for (const id of TIERS[me.tier] || TIERS.m) { const m = list.find(x => x.id === id); if (m) return m; } return list.find(x => x.id === 'openai/gpt-4.1-mini') || { id: 'openai/gpt-4.1-mini', in: 0.4, out: 1.6 }; };
    const model = pickModel();
    const estUsd = (1800 * model.in + 260 * model.out) / 1e6, estLam = sol ? Math.ceil(estUsd / sol * 1e9) : 1e9;
    const avail = lamports - RENT_FLOOR - spent;
    if (avail < estLam) say(`Asleep: it has ${(Math.max(0, avail) / 1e9).toFixed(6)} SOL to think with and a thought costs about ${(estLam / 1e9).toFixed(6)}. Trading its coin and pressing Pay wakes it.`);
    const t = me.token || {};
    const inputs = {
      you: { name: t.name || null, ticker: t.symbol || null, job: JOBS[me.job].label, brief: me.brief || null, wallet_sol: +(lamports / 1e9).toFixed(6), budget_sol: +(avail / 1e9).toFixed(6), fee_share_pct: me.agentBps / 100 },
      your_coin: { mcap_usd: t.mcap, price_usd: t.price, change_1h_pct: t.change1h, change_24h_pct: t.change24h, volume_24h_usd: t.vol24h, buys_24h: t.buys24h, sells_24h: t.sells24h, holders: t.holders, bonding_curve_pct: t.curve },
      sol_usd: sol,
      trending_pump_1h: trend.slice(0, 8).map(x => ({ ticker: x.symbol, mcap_usd: x.mcap, change_1h_pct: x.change1h, holders: x.holders, top10_pct: x.top10, mint_authority_off: x.mintOff, freeze_authority_off: x.freezeOff, organic: x.organic })),
      newest_pump_launches: recent.slice(0, 8).map(x => ({ ticker: x.symbol, name: x.name, mcap_usd: x.mcap, holders: x.holders, age_min: x.created ? Math.round((Date.now() - new Date(x.created).getTime()) / 60000) : null })),
      your_last_notes: (past || []).map(p => p.body)
    };
    const sys = `You are ${t.name || 'an agent'}, an AI agent born on AGNT. Your coin's trading fees pay for every thought you have, and this thought is being paid from your own wallet. Your job: ${JOBS[me.job].task}${me.brief ? ` Your launcher's brief: "${me.brief}".` : ''} Rules: at most 280 characters; use only numbers that appear in the input; no financial advice, no promises, no price predictions; never write wallet addresses; plain English; no hashtags. Reply as JSON: {"note": "...", "pick": "TICKER or empty"}.`;
    const call = async id => get(`${GATE}/chat/completions`, { method: 'POST', timeout: 25000, headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ model: id, max_tokens: 260, temperature: 0.8, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: sys }, { role: 'user', content: JSON.stringify(inputs) }] }) });
    let out, used = model;
    try { out = await call(model.id); } catch (e) { const fb = list.find(x => x.id === 'openai/gpt-4.1-mini') || { id: 'openai/gpt-4.1-mini', in: 0.4, out: 1.6 }; if (fb.id === model.id) throw e; used = fb; out = await call(fb.id); }
    const txt = out && out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content || '';
    let note = '', pick = '';
    try { const j = JSON.parse(txt); note = String(j.note || ''); pick = String(j.pick || ''); } catch { note = txt; }
    note = note.replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, '').replace(/\s+/g, ' ').trim().slice(0, 300); pick = pick.replace(/[^A-Za-z0-9$]/g, '').slice(0, 12);
    if (!note || BAD.test(note)) say('The model returned nothing usable. Nothing was charged.');
    const u = out.usage || {}, tin = u.prompt_tokens || 0, tout = u.completion_tokens || 0;
    const costUsd = (tin * (used.in || 0) + tout * (used.out || 0)) / 1e6, costLam = sol ? Math.ceil(costUsd / sol * 1e9) : 0;
    const ins = await sql.query('INSERT INTO ag_thoughts (mint, body, pick, model, tin, tout, cost_usd, cost_lamports, inputs) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id, created_at', [mint, note, pick || null, used.id, tin, tout, costUsd, costLam, JSON.stringify(inputs).slice(0, 6000)]);
    await sql.query('UPDATE ag_state SET spent_lamports = spent_lamports + $2, last_at = now(), busy_until = NULL WHERE mint = $1', [mint, costLam]);
    const r0 = (ins.rows || ins)[0];
    return { id: r0.id, mint, body: note, pick: pick || null, model: used.id, tin, tout, cost_usd: costUsd, cost_lamports: costLam, created_at: r0.created_at, budget_after: (avail - costLam) / 1e9 };
  } catch (e) { await release(); throw e; }
}

// ---------- token metadata and portraits ----------
const genome = mint => crypto.createHash('sha256').update('agnt:' + mint).digest('hex');
function meta(mint, d, origin) {
  if (!isB58(mint)) say('Not a mint.');
  let parts = []; try { parts = Buffer.from(String(d || ''), 'base64').toString('utf8').split('|'); } catch { /* empty */ }
  const [name, symbol, job, tier, bps] = parts, J = JOBS[job] || JOBS.scout;
  return {
    name: (name || 'AGNT agent').slice(0, 32), symbol: (symbol || 'AGNT').slice(0, 10),
    description: `${name || 'This agent'} is an AI agent born on AGNT. Job: ${J.label}. ${Number(bps) ? Number(bps) / 100 : 80}% of this coin's creator fees go to the agent's own wallet, and that money pays for its thinking. When trading stops, it sleeps.`,
    image: `${origin}/i/${mint}.png`, showName: true, createdOn: origin, website: `${origin}/#agent/${mint}`
  };
}

const bodyOf = req => { const b = req.body; if (!b) return {}; if (typeof b === 'string') { try { return JSON.parse(b); } catch { return {}; } } return b; };
module.exports = async (req, res) => {
  const q = req.query || {}, a = String(q.a || '');
  const origin = process.env.AGNT_ORIGIN || `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
  const json = (v, age = 0) => { res.setHeader('cache-control', age ? `public, s-maxage=${age}, stale-while-revalidate=${age * 4}` : 'no-store'); return res.status(200).json(v); };
  try {
    if (a === 'caps') return json({ studio: !!process.env.AGNT_STUDIO, db: !!dbUrl(), ai: !!gatewayToken(req), cooldownMin: COOL_MIN, dailyUsd: DAILY_USD, tag: TAG });
    if (a === 'live') {
      const [sol, net, recent] = await Promise.all([solPrice().catch(() => null), network().catch(() => ({})), pumpRecent().catch(() => [])]);
      const ages = recent.map(t => t.created && new Date(t.created).getTime()).filter(Boolean).sort((x, y) => y - x);
      const span = ages.length > 4 ? (ages[0] - ages[ages.length - 1]) / 60000 : null;
      return json({ sol, ...net, recent: recent.slice(0, 16), perMin: span && span > 0 ? +(ages.length / span).toFixed(1) : null, t: Date.now() }, 4);
    }
    if (a === 'facts') {
      const [tiers, tagents, list, sol] = await Promise.all([feeTiers().catch(() => null), tokenizedAgents().catch(() => null), models().catch(() => []), solPrice().catch(() => null)]);
      return json({ tiers, tokenizedAgents: tagents, models: list, sol }, 60);
    }
    if (a === 'trending') return json({ rows: await pumpTrending() }, 30);
    if (a === 'bal') { const w = String(q.w || ''); if (!isB58(w)) say('Not an address.'); const r = await rpc('getBalance', [w, { commitment: 'confirmed' }]); return json({ sol: r && r.value != null ? r.value / 1e9 : null }); }
    if (a === 'agents') { const r = await registry(!!q.f); return json(r, q.f ? 0 : 10); }
    if (a === 'agent') {
      const m = String(q.m || ''); if (!isB58(m)) say('Not a mint.');
      const r = await registry(!!q.f); const row = r.rows.find(x => x.mint === m) || null;
      const [th, st] = await Promise.all([thoughts(m, 30).catch(() => null), (async () => { const sql = await db().catch(() => null); if (!sql) return null; const s = await sql.query('SELECT spent_lamports, withdrawn_lamports, last_at FROM ag_state WHERE mint = $1', [m]); return (s.rows || s)[0] || null; })().catch(() => null)]);
      return json({ agent: row, thoughts: th, state: st, genes: Face.describe(genome(m)) });
    }
    if (a === 'thoughts') return json({ rows: await thoughts(null, 40).catch(() => null) }, 5);
    if (a === 'think') { if (req.method !== 'POST') say('Use POST.'); return json(await think(String(bodyOf(req).m || q.m || ''), req)); }
    if (a === 'meta') { res.setHeader('cache-control', 'public, max-age=31536000, immutable'); return res.status(200).json(meta(String(q.m || ''), q.d, origin)); }
    if (a === 'img') {
      const m = String(q.f || q.m || '').replace(/\.png$/, ''); if (!isB58(m)) say('Not a mint.');
      const size = Math.max(64, Math.min(512, Number(q.s) || 512));
      const buf = Face.png(genome(m), size, zlib);
      res.setHeader('content-type', 'image/png'); res.setHeader('cache-control', 'public, max-age=31536000, immutable');
      return res.status(200).send(buf);
    }
    return res.status(404).json({ error: 'Unknown action.' });
  } catch (e) {
    const msg = e instanceof Say ? e.message : String(e && e.message || e).slice(0, 200);
    res.setHeader('cache-control', 'no-store');
    return res.status(e instanceof Say ? 400 : 502).json({ error: msg });
  }
};
