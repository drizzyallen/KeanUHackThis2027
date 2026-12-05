require('dotenv').config();

const express = require('express');
const cors = require('cors');
const apiRoutes = require('./routes/apiRoutes');

const app = express();
const port = process.env.PORT || 3001;
const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

app.use(cors({ origin: clientOrigin }));
app.use(express.json());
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
