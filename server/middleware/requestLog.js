// One JSON line per API request, e.g.
//   {"msg":"request","method":"POST","route":"/api/signup","status":201,"duration_ms":412}
// Render forwards these logs to Datadog, which reads JSON lines as fields.
// Logs the route pattern (/api/teams/:teamId), never IDs, query strings,
// bodies, emails or tokens.

function requestLog(req, res, next) {
  if (req.path === '/api/health') return next(); // Render pings this constantly.

  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const route = req.route ? `${req.baseUrl}${req.route.path}` : 'unmatched';
    const entry = {
      msg: 'request',
      method: req.method,
      route,
      status: res.statusCode,
      duration_ms: Math.round(Number(process.hrtime.bigint() - start) / 1e6),
    };
    const line = JSON.stringify(entry);
    if (res.statusCode >= 500) console.error(line);
    else console.log(line);
  });
  next();
}

module.exports = requestLog;
