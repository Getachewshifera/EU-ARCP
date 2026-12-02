// Purpose: Grants time-limited academic-material access for verified payments.
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  payment: { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentTransaction', required: true, unique: true },
  startsAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, index: true },
}, { timestamps: true, versionKey: false });

module.exports = mongoose.models.Subscription || mongoose.model('Subscription', schema);
