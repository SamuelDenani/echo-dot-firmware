/* Starts the hub. Everything worth testing is in hub.ts and config.ts; this only joins them. */
import { resolve } from 'node:path';
import { configure } from './config.ts';
import { createHub } from './hub.ts';

const { options, port } = configure(process.env, resolve(import.meta.dirname, '..'));

export const hub = createHub(options);
hub.listen(port, () => console.log(`hub: no ar na porta ${port}`));
console.log(options.router ? `hub: roteador ligado, pela ponte em ${options.router.url}` : 'hub: roteador desligado');
