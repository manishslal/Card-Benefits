/** Test-only Next router adapter. Production auth/routing remain untouched. */
export function useRouter() {
  return { push: (url: string) => { window.history.pushState({}, '', url); window.dispatchEvent(new PopStateEvent('popstate')); }, replace: (url: string) => window.history.replaceState({}, '', url), refresh: () => {}, back: () => window.history.back(), prefetch: () => {} };
}
export function usePathname() { return window.location.pathname; }
export function useSearchParams() { return new URLSearchParams(window.location.search); }
