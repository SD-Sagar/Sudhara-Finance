const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true, default: 'global' },
    upiId: { type: String, default: '', trim: true },
    payeeName: { type: String, default: 'Shudhara Women Development Organization', trim: true }
}, { timestamps: true });

const Settings = mongoose.model('Settings', settingsSchema);
module.exports = Settings;
