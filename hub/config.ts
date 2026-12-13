/* The hub's configuration, read from the environment Compose gives it (hub/compose.yml). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { vocabularyFrom } from '../src/vocabulary.ts';
import type { HubOptions } from './hub.ts';
import type { Limits, RouterOptions } from './router.ts';

type Environment = Record<string, string | undefined>;

/** `root` is the repository as the image carries it: the firmware headers and the built site. */
export function configure(env: Environment, root: string): { options: HubOptions; port: number } {
  if (!env.WHISPER_API_KEY) {
    throw new Error('hub: falta WHISPER_API_KEY. Suba com --env-file apontando para o .env do homelab-whisper.');
  }
  const header = (path: string) => readFileSync(resolve(root, path), 'utf8');
  const aro = header('core/aro.h');
  return {
    port: Number(env.PORT ?? 8787),
    options: {
      whisperUrl: env.WHISPER_URL ?? 'http://host.docker.internal:8000',
      whisperKey: env.WHISPER_API_KEY,
      whisperModel: env.WHISPER_MODEL ?? 'deepdml/faster-whisper-large-v3-turbo-ct2', // homelab-whisper's own default
      vocabulary: vocabularyFrom(header('firmware/main/commands.h'), aro),
      staticDir: resolve(root, 'dist'),
      router: router(env, aro),
    },
  };
}

/** The line the hub logs at start, so `docker compose logs` shows whether Haiku is asked. */
export const routerLine = (router: RouterOptions | undefined): string =>
  router ? `hub: roteador ligado, pela ponte em ${router.url}` : 'hub: roteador desligado';

/** `#define ARO_VOLUME_MAX 10` as 10: the router's bounds are the firmware's, never typed again here. */
export function limitsFrom(aro: string): Limits {
  const define = (name: string) => {
    const value = new RegExp(`#define ${name} (\\d+)`).exec(aro)?.[1];
    if (value === undefined) throw new Error(`hub: core/aro.h não define ${name}`);
    return Number(value);
  };
  return { timerMaxS: define('ARO_TIMER_MAX_S'), volumeMax: define('ARO_VOLUME_MAX') };
}

/** On unless ROUTER=off, and only with a bridge to ask. No secret: the tailnet login is the identity. */
function router(env: Environment, aro: string): RouterOptions | undefined {
  const switched = env.ROUTER ?? 'on';
  if (switched !== 'on' && switched !== 'off') throw new Error(`hub: ROUTER é on ou off, não "${switched}".`);
  if (switched === 'off' || !env.BRIDGE_URL) return undefined;
  let url: URL;
  try {
    url = new URL(env.BRIDGE_URL);
  } catch {
    throw new Error(`hub: BRIDGE_URL não é um endereço: ${env.BRIDGE_URL}`);
  }
  if (url.protocol !== 'https:') throw new Error('hub: BRIDGE_URL precisa ser https, o endereço da ponte na tailnet.');
  return { url: url.origin, limits: limitsFrom(aro) };
}
