const express = require('express');
const { receiveAiSummary } = require('../controllers/webhookController');
const { verifyN8nKey } = require('../middleware/n8nAuth');

const router = express.Router();

// These bypass normal user JWT auth — protected by shared API key instead.
router.use(verifyN8nKey);

router.post('/ai-summary', receiveAiSummary);

module.exports = router;
