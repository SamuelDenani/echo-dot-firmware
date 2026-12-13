import { run } from '../src/main';
import { installable, type Workers } from './installable';
import { start } from './main';

void start().then(run);
void installable(navigator.serviceWorker as Workers | undefined, document.baseURI); // undefined off HTTPS, where it is not exposed
