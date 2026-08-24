/**
 * Thin wrapper around outbound calls to n8n.
 * Fire-and-forget: a failed/slow n8n workflow should never block or break
 * the main API response, so errors are logged, not thrown.
 */
require('dotenv').config();

const BASE_URL = process.env.N8N_WEBHOOK_BASE_URL;
const API_KEY = process.env.N8N_API_KEY;

/**
 * @param {string} path - webhook path segment, e.g. 'appointment-created'
 * @param {object} payload - JSON body to send
 */
async function triggerN8n(path, payload) {
  if (!BASE_URL) {
    console.warn(`[n8n] N8N_WEBHOOK_BASE_URL not set — skipping webhook "${path}"`);
    return;
  }

  const url = `${BASE_URL.replace(/\/$/, '')}/${path}`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(API_KEY ? { 'X-API-Key': API_KEY } : {}),
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      console.error(`[n8n] Webhook "${path}" responded with status ${res.status}`);
    }
  } catch (err) {
    // Network error, n8n down, etc. — log and move on.
    console.error(`[n8n] Failed to call webhook "${path}":`, err.message);
  }
}

module.exports = { triggerN8n };
