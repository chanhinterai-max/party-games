import { route, json } from '@/lib/http';
import { getPetSeconds, getHomeBlurb } from '@/lib/settings';

// Public UI config: pet duration + home blurb. Nothing secret here.
export const GET = route(async () => json({ petSeconds: await getPetSeconds(), homeBlurb: await getHomeBlurb() }));
