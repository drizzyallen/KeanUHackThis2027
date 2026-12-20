// Datadog Real User Monitoring: page loads, JS errors, slow requests.
// Off unless VITE_DD_APPLICATION_ID and VITE_DD_CLIENT_TOKEN are set (both are
// public, browser-safe values from Datadog's RUM application setup page).
// The SDK is only downloaded when it is turned on.

const APPLICATION_ID = import.meta.env.VITE_DD_APPLICATION_ID || '';
const CLIENT_TOKEN = import.meta.env.VITE_DD_CLIENT_TOKEN || '';
// Datadog region, from the address bar when logged in: app.datadoghq.com ->
// datadoghq.com, us5.datadoghq.com -> us5.datadoghq.com, app.datadoghq.eu -> datadoghq.eu
const SITE = import.meta.env.VITE_DD_SITE || 'datadoghq.com';
const ENV = import.meta.env.VITE_DD_ENV || 'alpha';

// Keep only origin + path. Query strings and hashes can hold password-reset
// tokens (?token_hash=..., #access_token=...), which must never leave the browser.
function stripUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  try {
    const u = new URL(url, window.location.origin);
    return u.origin + u.pathname;
  } catch {
    return url.split(/[?#]/)[0];
  }
}

export function startMonitoring() {
  if (!APPLICATION_ID || !CLIENT_TOKEN) return;

  import('@datadog/browser-rum')
    .then(({ datadogRum }) => {
      datadogRum.init({
        applicationId: APPLICATION_ID,
        clientToken: CLIENT_TOKEN,
        site: SITE as never,
        service: 'keanuhackthis-web',
        env: ENV,
        sessionSampleRate: 100,
        // No screen recordings: the forms hold personal info.
        sessionReplaySampleRate: 0,
        trackUserInteractions: true,
        trackResources: true,
        trackLongTasks: true,
        // Never record what people type, and don't name clicks after on-screen text.
        defaultPrivacyLevel: 'mask-user-input',
        enablePrivacyForActionName: true,
        beforeSend: (event) => {
          const e = event as {
            view?: { url?: string; referrer?: string };
            resource?: { url?: string };
            error?: { resource?: { url?: string } };
          };
          if (e.view) {
            e.view.url = stripUrl(e.view.url) ?? '';
            e.view.referrer = stripUrl(e.view.referrer) ?? '';
          }
          if (e.resource?.url) e.resource.url = stripUrl(e.resource.url) ?? '';
          if (e.error?.resource?.url) e.error.resource.url = stripUrl(e.error.resource.url) ?? '';
          return true;
        },
      });
    })
    .catch(() => {
      // Ad blockers often block Datadog; the site must work regardless.
    });
}
