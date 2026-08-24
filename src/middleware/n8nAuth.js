require('dotenv').config();

const EXPECTED_KEY = process.env.N8N_API_KEY;

/**
 * Verifies inbound requests actually come from your n8n instance via a
 * shared secret header, since these routes bypass normal user JWT auth.
 */
function verifyN8nKey(req, res, next) {
  if (!EXPECTED_KEY) {
    console.warn('[n8n] N8N_API_KEY not set — rejecting inbound webhook for safety');
    return res.status(503).json({ error: 'n8n integration not configured' });
  }

  const providedKey = req.headers['x-api-key'];

  if (!providedKey || providedKey !== EXPECTED_KEY) {
    return res.status(401).json({ error: 'Invalid or missing n8n API key' });
  }

  next();
}

module.exports = { verifyN8nKey };
