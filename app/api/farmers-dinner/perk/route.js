import { route, json } from '@/lib/http';
import { getUser } from '@/lib/auth';
import { getFarmersDinnerPerk } from '@/lib/settings';
import { signPerk } from '@/workers/farmers-dinner/perk.js';

// Issues a short-lived signed perk token for the signed-in phone. The multiplier is decided here, never by the client.
export const GET = route(async (req) => {
  const device = new URL(req.url).searchParams.get('device') || '';
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(device)) return json({ error: 'bad_device' }, 400);
  const secret = process.env.FD_PERK_SECRET;
  const user = await getUser(req).catch(() => null);
  const cfg = await getFarmersDinnerPerk().catch(() => ({ enabled: true, multiplier: 1.5 }));
  const advanced = !!(user && ['advanced', 'admin'].includes(user.role));
  const m = advanced && cfg.enabled ? cfg.multiplier : 1;
  if (!secret) return json({ token: null, m: 1 });
  const exp = Date.now() + 5 * 60 * 1000;
  const token = await signPerk(secret, { m, device, exp });
  return json({ token, exp });
});
