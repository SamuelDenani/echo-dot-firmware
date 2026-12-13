/* The app is the page's device with different ears: everything else is the same code. */
import { boot, type Page } from '../src/main';
import { holdToTalk } from './ears';

export async function start(root: Document = document): Promise<Page> {
  const page = await boot(root);
  holdToTalk(root, page.device);
  return page;
}
