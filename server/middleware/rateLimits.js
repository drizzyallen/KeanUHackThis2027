const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

// Limits are per visitor IP. They are generous on purpose: at a campus
// tabling event many students share one Wi-Fi IP address.

function limiter({ windowMs, limit, message, keyGenerator, skipSuccessfulRequests = false }) {
  return rateLimit({
    windowMs,
    limit,
    keyGenerator,
    skipSuccessfulRequests,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ success: false, error: message }),
  });
}

const MINUTE = 60 * 1000;

// Every API call, as a backstop against floods.
const apiLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 600,
  message: 'Too many requests. Please wait a few minutes and try again.',
});

// Failed logins for one email from one IP: slows down password guessing.
// Successful logins do not count.
const loginLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    return `${ipKeyGenerator(req.ip)}|${email}`;
  },
  message: 'Too many failed log-in attempts. Please wait 15 minutes, or use "Forgot password?".',
});

// New accounts from one IP: stops scripted mass signups.
const signupLimiter = limiter({
  windowMs: 60 * MINUTE,
  limit: 300,
  message: 'Too many accounts created from this network. Please try again later.',
});

// Resume uploads (up to 5 MB each).
const resumeLimiter = limiter({
  windowMs: 60 * MINUTE,
  limit: 30,
  message: 'Too many resume uploads. Please try again later.',
});

module.exports = { apiLimiter, loginLimiter, signupLimiter, resumeLimiter };
