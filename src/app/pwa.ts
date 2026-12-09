/** The part of `navigator` that registering a worker needs. */
export interface WorkerHost {
  serviceWorker?: { register(url: string): Promise<unknown> };
}

/**
 * Register the offline worker. Never throws: a browser without service workers, private mode or a
 * blocked script just leaves the app running as a plain web page. Resolves to whether it registered.
 */
export async function registerServiceWorker(host: WorkerHost, url: string): Promise<boolean> {
  try {
    if (!host.serviceWorker) return false;
    await host.serviceWorker.register(url);
    return true;
  } catch {
    return false;
  }
}

/** Register once the page has loaded, so the worker's precaching does not compete with the first paint. */
export function registerWhenLoaded(host: WorkerHost, url: string): void {
  const go = () => void registerServiceWorker(host, url);
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go, { once: true });
}
