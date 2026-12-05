// Where the Express API lives.
// - Local dev: falls back to http://localhost:3001/api
// - Vercel: set VITE_API_URL (e.g. https://your-app.onrender.com/api) in the
//   project's Environment Variables. Vite bakes it in at build time, so
//   redeploy after changing it.
export const BACKEND_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3001/api').replace(/\/+$/, '');
