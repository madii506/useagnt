// AGNT transactions. Everything here builds unsigned transactions with pump.fun's own SDK;
// the visitor's wallet signs in the browser. This server never holds a key.
const { Connection, PublicKey, SystemProgram, Transaction, ComputeBudgetProgram, TransactionInstruction } = require('@solana/web3.js');
const P = require('@pump-fun/pump-sdk');
const BN = require('bn.js');

const RPCS = [process.env.AGNT_RPC, 'https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'].filter(Boolean);
const CONNS = RPCS.map(u => new Connection(u, { commitment: 'confirmed' }));
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const TAG = new PublicKey('FfCf6EUNKM7hKCprEDpPW7STFWUx3B1qMLj1rJS6MYaC'); // every AGNT birth carries a 0-lamport transfer here: the chain is the index
const JOBS = ['scout', 'analyst', 'sentinel', 'poet', 'archivist', 'herald'];
const PREFUND = 1500000; // lamports: rent for the agent's wallet plus its first budget
const SOL_ZERO = PublicKey.default;
const BAD = /\b(n[i1]gg|f[a@]gg?[o0]?t|k[i1]ke|ch[i1]nk|sp[i1]c|r[e3]tard|tr[a@]nn)/i;

class Say extends Error {}
const say = m => { throw new Say(m); };
async function withConn(fn) { let err; for (const c of CONNS) { try { return await fn(c); } catch (e) { err = e; if (e instanceof Say) throw e; } } throw err; }
const pk = (s, what) => { try { const k = new PublicKey(String(s || '').trim()); return k; } catch { say(`That ${what} address is not valid.`); } };
const studio = () => { const s = process.env.AGNT_STUDIO; if (!s) return null; try { return new PublicKey(s); } catch { return null; } };
const agentOf = mint => PublicKey.createWithSeed(studio(), mint.toBase58().slice(0, 32), SystemProgram.programId);
const ser = t => t.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
const b64url = s => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const cb = (units = 300000) => [ComputeBudgetProgram.setComputeUnitLimit({ units }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 150000 })];
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f|<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const bodyOf = req => { const b = req.body; if (!b) return {}; if (typeof b === 'string') { try { return JSON.parse(b); } catch { return {}; } } return b; };
function rpcErr(e) {
  const m = String((e && (e.message || e)) || ''), logs = ((e && (e.logs || (e.data && e.data.logs))) || []).join(' ');
  if (/no record of a prior credit/i.test(m)) return 'This wallet has no SOL yet.';
  if (/insufficient (lamports|funds)|0x1\b/i.test(m + ' ' + logs)) return 'Not enough SOL in this wallet for this.';
  if (/blockhash not found|block height exceeded/i.test(m)) return 'The transaction expired before it landed. Try again.';
  if (/6095|CreatorFeesNotSwept/i.test(m + logs)) return 'Fees from recent trades must be swept first. Try again in a moment.';
  if (/NotEnoughFeesToDistribute|nothing to distribute|6024/i.test(m + logs)) return 'There are not enough fees waiting to pay out yet.';
  return m.replace(/^Transaction simulation failed:\s*/i, '').slice(0, 180) || 'Solana rejected the transaction.';
}
function memoIx(user, text) { return new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: user, isSigner: true, isWritable: false }], data: Buffer.from(text, 'utf8') }); }
function tagIx(user) { return SystemProgram.transfer({ fromPubkey: user, toPubkey: TAG, lamports: 0 }); }
function persona(b) {
  const job = JOBS.includes(b.job) ? b.job : 'scout', tier = ['l', 'm', 'h'].includes(b.tier) ? b.tier : 'm';
  const bps = Math.max(5000, Math.min(10000, Math.round(Number(b.agentBps) / 100) * 100 || 8000));
  const brief = clean(b.brief, 90); if (BAD.test(brief)) say('Pick different words for the brief.');
  return { job, tier, bps, brief };
}
const birthMemo = (mint, p) => `agnt:1:${mint.toBase58()}:${p.job}:${p.tier}:${p.bps}:${p.brief}`;

async function launch(b, origin) {
  if (!studio()) say('Launches open once the studio address is set on this deployment.');
  const user = pk(b.user, 'wallet'), mint = pk(b.mint, 'mint');
  const name = clean(b.name, 32), symbol = clean(b.symbol, 10).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (name.length < 2) say('Give the agent a name of 2 to 32 characters.');
  if (symbol.length < 2) say('Give it a ticker of 2 to 10 letters or digits.');
  if (BAD.test(name) || BAD.test(symbol)) say('Pick a different name.');
  const p = persona(b), buy = Math.max(0, Math.min(10, Number(b.buySol) || 0));
  const agent = await agentOf(mint);
  const d = b64url([name, symbol, p.job, p.tier, p.bps].join('|'));
  const uri = `${origin}/m/${mint.toBase58()}?d=${d}`;
  if (uri.length > 200) say('That name is too long for the metadata link. Shorten it a little.');
  const S = P.PUMP_SDK;
  const [{ blockhash }, global, feeConfig] = await withConn(async c => { const o = new P.OnlinePumpSdk(c); return Promise.all([c.getLatestBlockhash('confirmed'), buy > 0 ? o.fetchGlobal() : null, buy > 0 ? o.fetchFeeConfig() : null]); });
  // 1. the coin, created by the visitor's wallet
  const t1 = new Transaction({ feePayer: user, recentBlockhash: blockhash }).add(...cb(250000), await S.createV2Instruction({ mint, name, symbol, uri, creator: user, user, mayhemMode: false }));
  // 2. the agent becomes a shareholder of the coin's creator fees
  const holders = p.bps >= 10000 ? [{ address: agent, shareBps: 10000 }] : [{ address: agent, shareBps: p.bps }, { address: user, shareBps: 10000 - p.bps }];
  const t2 = new Transaction({ feePayer: user, recentBlockhash: blockhash }).add(...cb(300000),
    await S.sweepCreatorFeeInstruction({ payer: user, mint, creator: user, quoteMint: SOL_ZERO }),
    await S.createFeeSharingConfig({ creator: user, mint, pool: null }),
    SystemProgram.transfer({ fromPubkey: user, toPubkey: agent, lamports: PREFUND }),
    await S.updateFeeShares({ authority: user, mint, currentShareholders: [user], newShareholders: holders, bondingCurveComplete: false }));
  // 3. the birth record (memo + tag), plus the first buy if asked
  const t3 = new Transaction({ feePayer: user, recentBlockhash: blockhash });
  if (buy > 0) {
    const solAmount = new BN(Math.round(buy * 1e9));
    const amount = P.getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: null, bondingCurve: null, amount: solAmount, quoteMint: SOL_ZERO });
    const { getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction, TOKEN_2022_PROGRAM_ID } = require('@solana/spl-token');
    const ata = getAssociatedTokenAddressSync(mint, user, true, TOKEN_2022_PROGRAM_ID);
    const buyIx = await S.buyInstruction({ global, mint, creator: P.feeSharingConfigPda(mint), user, associatedUser: ata, amount, solAmount, slippage: 5, tokenProgram: TOKEN_2022_PROGRAM_ID, mayhemMode: false });
    t3.add(...cb(220000), createAssociatedTokenAccountIdempotentInstruction(user, ata, user, mint, TOKEN_2022_PROGRAM_ID), buyIx);
  }
  t3.add(memoIx(user, birthMemo(mint, p)), tagIx(user));
  // the create must pass simulation before anyone signs it
  const sim = await withConn(c => c.simulateTransaction(t1, undefined, false).catch(() => c.simulateTransaction(t1)));
  if (sim && sim.value && sim.value.err) say('pump.fun refused the create: ' + rpcErr({ message: JSON.stringify(sim.value.err), logs: sim.value.logs }));
  return { txs: [ser(t1), ser(t2), ser(t3)], agent: agent.toBase58(), uri, holders: holders.map(h => ({ address: h.address.toBase58(), bps: h.shareBps })), steps: ['create', 'share', 'record'] };
}

async function readCoin(mint) {
  const sc = P.feeSharingConfigPda(mint), agent = studio() ? await agentOf(mint) : null;
  const keys = [P.bondingCurvePda(mint), sc, agent || sc];
  const [bcI, scI, agI] = await withConn(c => c.getMultipleAccountsInfo(keys));
  if (!bcI) return { exists: false };
  const bc = P.PUMP_SDK.decodeBondingCurve(bcI);
  const out = { exists: true, creator: bc.creator.toBase58(), complete: !!bc.complete, quote: bc.quoteMint && !bc.quoteMint.equals(SOL_ZERO) ? bc.quoteMint.toBase58() : 'SOL', agent: agent && agent.toBase58(), agentLamports: agent && agI ? agI.lamports : 0, sharing: null };
  if (scI) {
    const s = P.PUMP_SDK.decodeSharingConfig(scI);
    out.sharing = { admin: s.admin.toBase58(), editable: P.isSharingConfigEditable({ sharingConfig: s }), version: s.version, holders: s.shareholders.map(h => ({ address: h.address.toBase58(), bps: h.shareBps })) };
    out.agentBps = agent ? (s.shareholders.find(h => h.address.equals(agent)) || { shareBps: 0 }).shareBps : 0;
  }
  return out;
}

async function pair(b) {
  if (!studio()) say('Pairing opens once the studio address is set on this deployment.');
  const user = pk(b.user, 'wallet'), mint = pk(b.mint, 'mint'), p = persona(b), agent = await agentOf(mint);
  const coin = await readCoin(mint);
  if (!coin.exists) say('That mint has no pump.fun bonding curve.');
  if (coin.quote !== 'SOL') say('Only SOL-paired coins can be paired for now.');
  const S = P.PUMP_SDK, ixs = [];
  let current;
  if (coin.sharing) {
    if (coin.sharing.admin !== user.toBase58()) say(`Only this coin's fee admin can pair it. Admin: ${coin.sharing.admin.slice(0, 4)}…${coin.sharing.admin.slice(-4)}`);
    if (!coin.sharing.editable) say('This coin locked its fee split. It can no longer be changed.');
    current = coin.sharing.holders.map(h => ({ address: new PublicKey(h.address), shareBps: h.bps }));
    ixs.push(await S.sweepCreatorFeeInstruction({ payer: user, mint, creator: P.feeSharingConfigPda(mint), quoteMint: SOL_ZERO }));
  } else {
    if (coin.creator !== user.toBase58()) say(`Only this coin's creator can pair it. Creator: ${coin.creator.slice(0, 4)}…${coin.creator.slice(-4)}`);
    ixs.push(await S.sweepCreatorFeeInstruction({ payer: user, mint, creator: user, quoteMint: SOL_ZERO }));
    if (coin.complete) {
      const pool = P.canonicalPumpPoolPda(mint);
      ixs.push(await S.sweepPoolCreatorFeeInstruction({ payer: user, mint, coinCreator: user, quoteMint: SOL_ZERO }));
      ixs.push(await S.createFeeSharingConfig({ creator: user, mint, pool }));
    } else ixs.push(await S.createFeeSharingConfig({ creator: user, mint, pool: null }));
    current = [{ address: user, shareBps: 10000 }];
  }
  // the agent takes its share; everyone else keeps their proportions of the rest
  const rest = 10000 - p.bps, others = current.filter(h => !h.address.equals(agent));
  const next = [{ address: agent, shareBps: p.bps }];
  if (rest > 0) {
    const base = others.length ? others : [{ address: user, shareBps: 10000 }], tot = base.reduce((a, h) => a + h.shareBps, 0);
    const scaled = base.map(h => ({ address: h.address, shareBps: Math.floor(h.shareBps * rest / tot) }));
    scaled[0].shareBps += rest - scaled.reduce((a, h) => a + h.shareBps, 0);
    next.push(...scaled.filter(h => h.shareBps > 0));
  }
  if (next.length > 10) say('This coin already pays 10 wallets, the most pump.fun allows.');
  if (!coin.agentLamports) ixs.push(SystemProgram.transfer({ fromPubkey: user, toPubkey: agent, lamports: PREFUND }));
  ixs.push(await S.updateFeeShares({ authority: user, mint, currentShareholders: current.map(h => h.address), newShareholders: next, bondingCurveComplete: coin.complete }));
  const { blockhash } = await withConn(c => c.getLatestBlockhash('confirmed'));
  const t1 = new Transaction({ feePayer: user, recentBlockhash: blockhash }).add(...cb(400000), ...ixs);
  const t2 = new Transaction({ feePayer: user, recentBlockhash: blockhash }).add(memoIx(user, birthMemo(mint, p)), tagIx(user));
  const sim = await withConn(c => c.simulateTransaction(t1));
  if (sim && sim.value && sim.value.err) say('pump.fun refused the pairing: ' + rpcErr({ message: JSON.stringify(sim.value.err), logs: sim.value.logs }));
  return { txs: [ser(t1), ser(t2)], agent: agent.toBase58(), before: current.map(h => ({ address: h.address.toBase58(), bps: h.shareBps })), after: next.map(h => ({ address: h.address.toBase58(), bps: h.shareBps })) };
}

async function feed(b) {
  const user = pk(b.user, 'wallet'), mint = pk(b.mint, 'mint');
  return withConn(async c => {
    const o = new P.OnlinePumpSdk(c);
    const min = await o.getMinimumDistributableFee(mint, user).catch(() => null);
    if (min && !min.canDistribute) say(`Not enough fees waiting yet: ${(Number(min.distributableFees) / 1e9).toFixed(6)} SOL, needs ${(Number(min.minimumRequired) / 1e9).toFixed(6)}.`);
    const r = await o.buildDistributeCreatorFeesInstructions(mint, { payer: user });
    const { blockhash } = await c.getLatestBlockhash('confirmed');
    const t = new Transaction({ feePayer: user, recentBlockhash: blockhash }).add(...cb(400000), ...r.instructions);
    return { tx: ser(t), waiting: min ? Number(min.distributableFees) / 1e9 : null, graduated: r.isGraduated };
  });
}

async function send(b) {
  const raw = Buffer.from(String(b.tx || ''), 'base64'); if (raw.length < 100 || raw.length > 1232) say('That transaction is not valid.');
  try { const sig = await withConn(c => c.sendRawTransaction(raw, { skipPreflight: false, preflightCommitment: 'confirmed', maxRetries: 3 })); return { sig }; }
  catch (e) { say(rpcErr(e)); }
}
async function sig(q) {
  const s = String(q.s || ''); if (!/^[1-9A-HJ-NP-Za-km-z]{60,90}$/.test(s)) say('Not a signature.');
  const r = await withConn(c => c.getSignatureStatuses([s], { searchTransactionHistory: true }));
  const v = r && r.value && r.value[0];
  return { status: v ? (v.err ? 'failed' : v.confirmationStatus || 'processed') : 'unknown', err: v && v.err ? JSON.stringify(v.err) : null };
}

module.exports = async (req, res) => {
  const q = req.query || {}, a = String(q.a || '');
  res.setHeader('cache-control', 'no-store');
  const origin = process.env.AGNT_ORIGIN || `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
  try {
    if (a === 'status') { const m = pk(q.m, 'mint'); return res.status(200).json(await readCoin(m)); }
    if (a === 'sig') return res.status(200).json(await sig(q));
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    const b = bodyOf(req);
    if (a === 'launch') return res.status(200).json(await launch(b, origin));
    if (a === 'pair') return res.status(200).json(await pair(b));
    if (a === 'feed') return res.status(200).json(await feed(b));
    if (a === 'send') return res.status(200).json(await send(b));
    return res.status(404).json({ error: 'Unknown action.' });
  } catch (e) {
    const msg = e instanceof Say ? e.message : rpcErr(e);
    return res.status(e instanceof Say ? 400 : 502).json({ error: msg });
  }
};
module.exports.agentOf = agentOf;
