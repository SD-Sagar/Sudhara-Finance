const express = require('express');
const router = express.Router();
const { protect, admin } = require('../middleware/authMiddleware');
const { getUpiSettings, updateUpiSettings } = require('../controllers/settingsController');

router.route('/upi')
    .get(protect, getUpiSettings)
    .put(protect, admin, updateUpiSettings);

module.exports = router;
