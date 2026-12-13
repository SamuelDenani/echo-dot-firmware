/* What lets a phone's browser offer "Install app": the manifest index.html links to, and a service worker answering the page's requests. */

/** The one part of navigator.serviceWorker this needs, so a test can stand in for it. */
export type Workers = Pick<ServiceWorkerContainer, 'register'>;

/**
 * Hands the app at `base` to its service worker (public/app/sw.js, beside index.html), and says whether that
 * worked. Where it cannot, the app still runs: it only cannot be installed. A browser without service workers,
 * or a page not served over HTTPS (the tailnet's address is), is that case: there `workers` is undefined.
 */
export async function installable(workers: Workers | undefined, base: string): Promise<boolean> {
  if (!workers) return false;
  try {
    await workers.register(new URL('sw.js', base));
    return true;
  } catch (refused) {
    console.warn('aro: o app roda, mas não dá para instalar', refused);
    return false;
  }
}
