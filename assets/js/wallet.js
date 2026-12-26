// AGNT wallet layer: Wallet Standard discovery and connect, plus the raw Solana wire format (no web3.js).
const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function b58enc(u8) {
  let n = 0n; for (const b of u8) n = n * 256n + BigInt(b);
  let s = ''; while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n; }
  for (const b of u8) { if (b) break; s = '1' + s; }
  return s;
}
export function b58dec(s) {
  let n = 0n; for (const c of s) { const i = A.indexOf(c); if (i < 0) throw new Error('Not base58'); n = n * 58n + BigInt(i); }
  const o = []; while (n > 0n) { o.unshift(Number(n % 256n)); n /= 256n; }
  for (const c of s) { if (c !== '1') break; o.unshift(0); }
  return Uint8Array.from(o);
}
export const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// compact-u16, the length prefix Solana uses everywhere
function cu16(buf, o) { let v = 0, sh = 0, b; do { b = buf[o++]; v |= (b & 0x7f) << sh; sh += 7; } while (b & 0x80); return [v, o]; }
function enc16(n) { const o = []; do { let b = n & 0x7f; n >>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; }

// read a wire transaction: signature slots, the message, and who has to sign it
export function txParts(bytes) {
  const [n, sigOff] = cu16(bytes, 0), msgOff = sigOff + 64 * n, msg = bytes.subarray(msgOff);
  let p = (msg[0] & 0x80) ? 1 : 0; const nSig = msg[p]; p += 3;
  const [nKeys, q] = cu16(msg, p); p = q; const keys = [];
  for (let i = 0; i < nKeys; i++) { keys.push(b58enc(msg.subarray(p, p + 32))); p += 32; }
  if (n !== nSig) throw new Error('Malformed transaction');
  return { n, sigOff, msg, keys, signers: keys.slice(0, nSig) };
}
export const sigAt = (bytes, i) => { const t = txParts(bytes); return bytes.subarray(t.sigOff + 64 * i, t.sigOff + 64 * (i + 1)); };
export function withSig(bytes, i, sig) { const t = txParts(bytes), out = bytes.slice(); out.set(sig, t.sigOff + 64 * i); return out; }

// Wallet Standard: wallets announce themselves, the page lists them
const found = new Map(), subs = new Set();
export const W = { wallet: null, account: null };
const emit = () => subs.forEach(f => { try { f(); } catch { } });
export const onWallet = f => { subs.add(f); return () => subs.delete(f); };
const fits = w => w && w.features && w.features['standard:connect'] && w.features['solana:signTransaction'] && (w.chains || []).some(c => String(c).startsWith('solana:'));
const api = Object.freeze({ register(...ws) { for (const w of ws) if (fits(w)) found.set(w.name, w); emit(); return () => { for (const w of ws) found.delete(w.name); emit(); }; } });
try { addEventListener('wallet-standard:register-wallet', e => { try { e.detail(api); } catch { } }); dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api })); } catch { }
export const wallets = () => [...found.values()];

let offChange = null;
export async function connect(name, silent) {
  const w = found.get(name); if (!w) throw new Error('That wallet is not installed in this browser.');
  const r = await w.features['standard:connect'].connect(silent ? { silent: true } : undefined);
  const acc = ((r && r.accounts) || w.accounts || [])[0]; if (!acc) throw new Error('The wallet shared no account.');
  W.wallet = w; W.account = acc; try { localStorage.setItem('agnt:wallet', name); } catch { }
  if (offChange) offChange();
  const ev = w.features['standard:events'];
  offChange = ev ? ev.on('change', ({ accounts }) => { if (!accounts) return; W.account = accounts[0] || null; if (!W.account) W.wallet = null; emit(); }) : null;
  emit(); return acc.address;
}
export async function disconnect() {
  try { if (W.wallet && W.wallet.features['standard:disconnect']) await W.wallet.features['standard:disconnect'].disconnect(); } catch { }
  if (offChange) { offChange(); offChange = null; }
  W.wallet = W.account = null; try { localStorage.removeItem('agnt:wallet'); } catch { } emit();
}
// reconnect quietly to the wallet used last time, once it has announced itself
export function resume() {
  let name = null; try { name = localStorage.getItem('agnt:wallet'); } catch { }
  if (!name) return; const tryIt = () => { if (W.wallet || !found.has(name)) return; connect(name, true).catch(() => { }); };
  tryIt(); const off = onWallet(() => { tryIt(); if (W.wallet) off(); }); setTimeout(off, 4000);
}
export async function sign(list) {
  if (!W.wallet || !W.account) throw new Error('Connect a wallet first.');
  const f = W.wallet.features['solana:signTransaction'], chain = 'solana:mainnet';
  const inputs = list.map(t => ({ account: W.account, transaction: t, chain }));
  try { return (await f.signTransaction(...inputs)).map(o => o.signedTransaction); }
  catch (e) {
    if (list.length < 2 || /reject|cancel|denied|declined/i.test(e.message || '')) throw e;
    const out = []; for (const i of inputs) out.push((await f.signTransaction(i))[0].signedTransaction); return out;
  }
}
export const short = a => a ? a.slice(0, 4) + '…' + a.slice(-4) : '—';
export const phone = () => /iphone|ipad|android/i.test(navigator.userAgent);
export const openIn = {
  Phantom: () => `https://phantom.app/ul/browse/${encodeURIComponent(location.href)}?ref=${encodeURIComponent(location.origin)}`,
  Solflare: () => `https://solflare.com/ul/v1/browse/${encodeURIComponent(location.href)}?ref=${encodeURIComponent(location.origin)}`,
};
export const install = { Phantom: 'https://phantom.com', Solflare: 'https://solflare.com', Backpack: 'https://backpack.app' };
