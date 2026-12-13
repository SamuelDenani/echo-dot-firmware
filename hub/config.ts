/* The hub's configuration, read from the environment Compose gives it (hub/compose.yml). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { vocabularyFrom } from '../src/vocabulary.ts';
import type { HubOptions } from './hub.ts';

type Environment = Record<string, string | undefined>;

/** `root` is the repository as the image carries it: the firmware headers and the built site. */
export function configure(env: Environment, root: string): { options: HubOptions; port: number } {
  if (!env.WHISPER_API_KEY) {
    throw new Error('hub: falta WHISPER_API_KEY. Suba com --env-file apontando para o .env do homelab-whisper.');
  }
  const header = (path: string) => readFileSync(resolve(root, path), 'utf8');
  return {
    port: Number(env.PORT ?? 8787),
    options: {
      whisperUrl: env.WHISPER_URL ?? 'http://host.docker.internal:8000',
      whisperKey: env.WHISPER_API_KEY,
      whisperModel: env.WHISPER_MODEL ?? 'deepdml/faster-whisper-large-v3-turbo-ct2', // homelab-whisper's own default
      vocabulary: vocabularyFrom(header('firmware/main/commands.h'), header('core/aro.h')),
      staticDir: resolve(root, 'dist'),
    },
  };
}
