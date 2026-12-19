import { useEffect, useRef } from 'react';

// Cloudflare Turnstile "I'm human" check. Usually finishes by itself in a
// second or two; only suspicious visitors get a checkbox to click.

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window { turnstile?: TurnstileApi }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SCRIPT_URL;
      script.async = true;
      script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile failed to load')));
      script.onerror = () => { scriptPromise = null; reject(new Error('Turnstile failed to load')); };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

type Props = {
  siteKey: string;
  onToken: (token: string) => void;
  /** Change this number to get a fresh check (tokens work only once). */
  resetSignal?: number;
};

export default function Turnstile({ siteKey, onToken, resetSignal = 0 }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const widgetRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);

  useEffect(() => { onTokenRef.current = onToken; }, [onToken]);

  useEffect(() => {
    let cancelled = false;
    loadTurnstile()
      .then(api => {
        if (cancelled || !boxRef.current) return;
        widgetRef.current = api.render(boxRef.current, {
          sitekey: siteKey,
          theme: 'light',
          // Full-width box needs 300px; very small phones get the compact one.
          size: boxRef.current.offsetWidth >= 300 ? 'flexible' : 'compact',
          callback: (token: string) => onTokenRef.current(token),
          'expired-callback': () => onTokenRef.current(''),
          'error-callback': () => onTokenRef.current(''),
        });
      })
      .catch(() => onTokenRef.current(''));
    return () => {
      cancelled = true;
      if (widgetRef.current && window.turnstile) window.turnstile.remove(widgetRef.current);
      widgetRef.current = null;
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetSignal && widgetRef.current && window.turnstile) {
      onTokenRef.current('');
      window.turnstile.reset(widgetRef.current);
    }
  }, [resetSignal]);

  return <div ref={boxRef} className="kr-captcha" />;
}
