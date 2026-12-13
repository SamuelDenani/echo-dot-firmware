import { run } from '../src/main';
import { installable } from './installable';
import { start } from './main';

void start().then(run);
void installable();
