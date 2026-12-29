import { route, json, readJson } from '@/lib/http';
import { requireRole, audit } from '@/lib/auth';
import { getFarmersDinnerPerk, saveFarmersDinnerPerk, FD_PERK_DEFAULT } from '@/lib/settings';

export const GET = route(async (req) => {
  await requireRole(req, ['admin']);
  return json({ ...(await getFarmersDinnerPerk()), defaults: FD_PERK_DEFAULT });
});

export const PUT = route(async (req) => {
  const user = await requireRole(req, ['admin']);
  const body = await readJson(req, 1024);
  const v = await saveFarmersDinnerPerk(body);
  await audit(user, 'farmers_dinner_perk_update', 'global', v, req);
  return json(v);
}, { mutation: true });
