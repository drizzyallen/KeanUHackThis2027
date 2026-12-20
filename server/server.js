require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const apiRoutes = require('./routes/apiRoutes');
const requestLog = require('./middleware/requestLog');
const { supabaseAuth, supabaseAdmin } = require('./config/supabase');

const app = express();

// Render sits in front of this server as one proxy hop. Trusting exactly one
// hop makes req.ip the real visitor IP (needed for rate limiting) without
// letting visitors fake it.
app.set('trust proxy', 1);

// Standard security headers. The API is called from the website's own domain,
// so allow cross-origin reads (CORS above still decides who may call it).
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
const port = process.env.PORT || 3001;

// Websites allowed to call this API. CLIENT_ORIGIN can hold several,
// separated by commas, e.g.
//   CLIENT_ORIGIN=https://keanuhackthis-git-alpha-you.vercel.app,http://localhost:5173
const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map(origin => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    // No Origin header = not a browser (curl, Render health checks): allow.
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(null, false);
  },
}));
app.use(requestLog);
app.use(express.json());

// Render health check. Also handy to wake the server before testing.
app.get('/api/health', (req, res) => {
  const supabaseConfigured = Boolean(supabaseAuth && supabaseAdmin);
  res.status(supabaseConfigured ? 200 : 503).json({ ok: supabaseConfigured, supabaseConfigured });
});

app.use('/api', apiRoutes);

// Turn body-parsing errors (e.g. a resume over 5 MB, broken JSON) into JSON
// responses the frontend can show, instead of Express's default HTML page.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  const status = err.status || err.statusCode || 500;
  const message = err.type === 'entity.too.large'
    ? 'File is too large (max 5 MB).'
    : status < 500 ? err.message : 'Something went wrong.';

  if (status >= 500) console.error(err);
  return res.status(status).json({ success: false, error: message });
});

app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});
