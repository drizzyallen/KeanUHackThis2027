// Where the Express API lives.
// - Local dev: falls back to http://localhost:3001/api
// - Vercel: set VITE_API_URL (e.g. https://your-app.onrender.com/api) in the
//   project's Environment Variables. Vite bakes it in at build time, so
//   redeploy after changing it.
export const BACKEND_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3001/api').replace(/\/+$/, '');

// Home page switch:
// - VITE_REGISTRATION_OPEN=true  -> hero shows "Register" + "Log in" buttons
// - unset / anything else        -> hero shows the waitlist form (production today)
// Set it in client/.env locally and in Vercel (Preview for the alpha;
// Production on launch day). Redeploy after changing it.
export const REGISTRATION_OPEN = import.meta.env.VITE_REGISTRATION_OPEN === 'true';

// Cloudflare Turnstile ("I'm human" check on signup). Public site key, safe to
// expose. Leave unset to turn the check off; the server's
// TURNSTILE_SECRET_KEY must be set (or unset) together with it.
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';
