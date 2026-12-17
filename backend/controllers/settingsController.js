const Settings = require('../models/Settings');

const DEFAULT_PAYEE_NAME = 'Shudhara Women Development Organization';

// Helper to fetch UPI settings safely with defaults
const fetchUpiSettingsDoc = async () => {
    const doc = await Settings.findOne({ key: 'global' }).lean();
    return {
        upiId: (doc?.upiId || '').trim(),
        payeeName: (doc?.payeeName || DEFAULT_PAYEE_NAME).trim()
    };
};

// @desc    Get organization UPI settings (available to logged-in Admin & Customers)
// @route   GET /api/settings/upi
// @access  Private
const getUpiSettings = async (req, res, next) => {
    try {
        const upiSettings = await fetchUpiSettingsDoc();
        res.json(upiSettings);
    } catch (error) {
        next(error);
    }
};

// @desc    Update organization UPI settings
// @route   PUT /api/settings/upi
// @access  Private/Admin
const updateUpiSettings = async (req, res, next) => {
    try {
        const cleanUpi = String(req.body.upiId || '').trim();
        const cleanPayee = String(req.body.payeeName || '').trim() || DEFAULT_PAYEE_NAME;

        if (cleanUpi && (cleanUpi.length < 4 || !cleanUpi.includes('@'))) {
            res.status(400);
            return next(new Error('Please enter a valid UPI ID (e.g. name@okaxis)'));
        }

        const updated = await Settings.findOneAndUpdate(
            { key: 'global' },
            { key: 'global', upiId: cleanUpi, payeeName: cleanPayee },
            { new: true, upsert: true, setDefaultsOnInsert: true }
        ).lean();

        res.json({
            message: 'UPI settings saved successfully',
            upiId: updated.upiId,
            payeeName: updated.payeeName
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    fetchUpiSettingsDoc,
    getUpiSettings,
    updateUpiSettings
};
