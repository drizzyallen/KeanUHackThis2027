// Cloudflare Turnstile ("I'm human" check) for signups.
// Off until TURNSTILE_SECRET_KEY is set, so nothing breaks before setup.
// The website needs the matching VITE_TURNSTILE_SITE_KEY.

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const turnstileEnabled = () => Boolean(process.env.TURNSTILE_SECRET_KEY);

async function verifyTurnstile(token, ip) {
  if (!turnstileEnabled()) return { ok: true, skipped: true };
  if (typeof token !== 'string' || !token || token.length > 2048) return { ok: false };

  const form = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY, response: token });
  if (ip) form.set('remoteip', ip);

  try {
    const response = await fetch(VERIFY_URL, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(8000),
    });
    const result = await response.json();
    if (!result.success) console.warn('[turnstile] rejected:', result['error-codes']);
    return { ok: Boolean(result.success) };
  } catch (error) {
    // Cloudflare unreachable: fail closed, the user can simply retry.
    console.error('[turnstile] verify failed:', error.message);
    return { ok: false };
  }
}

module.exports = { turnstileEnabled, verifyTurnstile };
