// Short-lived HMAC token for the quiet Farmer's Dinner advanced-player perk.
// The Next.js app signs it; the Worker verifies it. The client never chooses the multiplier.

const enc = new TextEncoder();

function b64url(bytes) {
  let s = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromB64url(s) {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(pad + '==='.slice((pad.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export function cleanMultiplier(v) {
  const n = Math.round(Number(v) * 10) / 10;
  if (!Number.isFinite(n)) return 1;
  return Math.min(2, Math.max(1, n));
}

export async function signPerk(secret, { m, device, exp }) {
  const payload = b64url(enc.encode(JSON.stringify({ m: cleanMultiplier(m), d: String(device || ''), exp: Number(exp) })));
  const sig = b64url(await hmac(secret, payload));
  return payload + '.' + sig;
}

export async function verifyPerk(secret, token, device, now = Date.now()) {
  if (!secret || typeof token !== 'string' || !token.includes('.')) return 1;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return 1;
  let expected;
  try { expected = await hmac(secret, payload); } catch { return 1; }
  let got;
  try { got = fromB64url(sig); } catch { return 1; }
  if (!same(expected, got)) return 1;
  let data;
  try { data = JSON.parse(new TextDecoder().decode(fromB64url(payload))); } catch { return 1; }
  if (!data || data.d !== String(device || '')) return 1;
  if (!Number.isFinite(data.exp) || data.exp < now) return 1;
  return cleanMultiplier(data.m);
}
