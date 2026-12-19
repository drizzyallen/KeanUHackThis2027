// Only show users error messages we wrote on purpose. Raw database errors can
// reveal table/column names, so those are logged on the server and the user
// gets a plain fallback message instead.
//
// Safe to show:
//   - errors from httpError() in our own code (statusCode 4xx)
//   - errors raised on purpose inside our SQL functions (Postgres code P0001),
//     e.g. "Team is full. A team can have at most 4 members."

function publicMessage(error, fallback) {
  if (!error || !error.message) return fallback;
  if (error.statusCode >= 400 && error.statusCode < 500) return error.message;
  if (error.code === 'P0001') return error.message;
  return fallback;
}

function sendError(res, error, fallback, status) {
  const message = publicMessage(error, fallback);
  const code = status
    || (error && error.statusCode >= 400 && error.statusCode < 500 ? error.statusCode : null)
    // P0001 = our own SQL message; 22xxx/23xxx = bad input (wrong format,
    // value not allowed). Those are the user's mistake, not a server failure.
    || (error && /^(P0001|22|23)/.test(String(error.code || '')) ? 400 : 500);

  if (error && message === fallback) console.error(`[api] ${fallback}`, error);
  return res.status(code).json({ success: false, error: message });
}

module.exports = { publicMessage, sendError };
