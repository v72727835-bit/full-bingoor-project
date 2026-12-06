/**
 * One-tap "Add to Home Screen".
 *
 * Chrome/Edge/Samsung Internet fire beforeinstallprompt once, early. Buttons
 * mounted later missed it, so an inline head script (INSTALL_BOOT in
 * layout.tsx) catches it before React starts and buttons read it from here.
 */
export interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type W = Window & { __bingoorInstall?: InstallPrompt | null };

export const INSTALL_READY = 'bingoor:install-ready';

/** Runs in <head> before the app: keeps the install event for later. */
export const INSTALL_BOOT = `(function(){window.__bingoorInstall=null;window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__bingoorInstall=e;window.dispatchEvent(new Event('${INSTALL_READY}'))});window.addEventListener('appinstalled',function(){window.__bingoorInstall=null;window.dispatchEvent(new Event('${INSTALL_READY}'))})})()`;

export function installPrompt(): InstallPrompt | null {
  if (typeof window === 'undefined') return null;
  return (window as W).__bingoorInstall ?? null;
}

export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function isIosSafari(): boolean {
  if (!isIos()) return false;
  const ua = navigator.userAgent;
  return /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Open the install dialog, waiting up to `waitMs` if the browser hasn't offered
 * it yet (still within the tap). Returns:
 *  - 'accepted' / 'dismissed': the user answered
 *  - 'unavailable': not supported (iPhone, Firefox, already installed)
 */
export async function promptInstall(waitMs = 3500): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  let ev = installPrompt();
  if (!ev && !isIos()) {
    ev = await new Promise<InstallPrompt | null>((resolve) => {
      const done = () => {
        window.removeEventListener(INSTALL_READY, done);
        clearTimeout(t);
        resolve(installPrompt());
      };
      const t = setTimeout(done, waitMs);
      window.addEventListener(INSTALL_READY, done);
    });
  }
  if (!ev) return 'unavailable';
  // The event can be used once; the browser fires a fresh one if it is needed again.
  (window as W).__bingoorInstall = null;
  window.dispatchEvent(new Event(INSTALL_READY));
  await ev.prompt();
  const choice = await ev.userChoice?.catch(() => undefined);
  return choice?.outcome ?? 'accepted';
}
