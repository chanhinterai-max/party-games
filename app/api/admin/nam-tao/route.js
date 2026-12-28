import { route, json, readJson } from '@/lib/http';
import { requireRole, audit } from '@/lib/auth';
import { getNamTaoFav, saveNamTaoFav } from '@/lib/settings';
import { SYMBOLS, ADVANCED_FAV_ICON_DEFAULT, ADVANCED_FAV_CHANCE_DEFAULT } from '@/lib/nam-tao-pu-pla/engine';

// Admin-only: Nam Tao Pu Pla hidden advanced-player favoured icon + chance (%).
export const GET = route(async (req) => {
  await requireRole(req, ['admin']);
  return json({ ...(await getNamTaoFav()), icons: SYMBOLS, defaults: { icon: ADVANCED_FAV_ICON_DEFAULT, chance: ADVANCED_FAV_CHANCE_DEFAULT } });
});

export const PUT = route(async (req) => {
  const user = await requireRole(req, ['admin']);
  const body = await readJson(req, 1024);
  const v = await saveNamTaoFav(body);
  await audit(user, 'nam_tao_fav_update', 'global', v, req);
  return json(v);
}, { mutation: true });
