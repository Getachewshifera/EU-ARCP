// Purpose: Stores the singleton global payment configuration.
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  _id: { type: String, default: 'global' },
  paymentsEnabled: { type: Boolean, default: false },
  subscriptionPriceETB: { type: Number, min: 0.01, max: 1000000, default: 10 },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true, versionKey: false });

module.exports = mongoose.models.PaymentSettings || mongoose.model('PaymentSettings', schema);
