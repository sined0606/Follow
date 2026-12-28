import { useSyncExternalStore, type AnchorHTMLAttributes } from 'react';

const GEWECHSELT = 'follow-seite';

export function gehe(pfad: string, { ersetzen = false } = {}): void {
  if (ersetzen) history.replaceState(null, '', pfad);
  else history.pushState(null, '', pfad);
  window.dispatchEvent(new Event(GEWECHSELT));
  window.scrollTo(0, 0);
}

function beobachte(melde: () => void): () => void {
  window.addEventListener('popstate', melde);
  window.addEventListener(GEWECHSELT, melde);
  return () => {
    window.removeEventListener('popstate', melde);
    window.removeEventListener(GEWECHSELT, melde);
  };
}

export const usePfad = (): string => useSyncExternalStore(beobachte, () => location.pathname);

export function Link({ href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        gehe(href);
      }}
      {...rest}
    />
  );
}
