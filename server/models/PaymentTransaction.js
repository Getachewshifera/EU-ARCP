// Purpose: Records provider payment attempts and verified outcomes.
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  provider: { type: String, enum: ['telebirr'], required: true },
  merchantOrderId: { type: String, required: true, unique: true, trim: true, maxlength: 64 },
  amountETB: { type: Number, required: true, min: 0.01 },
  currency: { type: String, enum: ['ETB'], default: 'ETB', required: true },
  status: { type: String, enum: ['pending', 'paid', 'failed', 'expired'], default: 'pending', index: true },
  prepayId: { type: String, trim: true, maxlength: 128 },
  paymentOrderId: { type: String, trim: true, maxlength: 128 },
  transactionId: { type: String, trim: true, maxlength: 128 },
  paidAt: { type: Date },
  completedAt: { type: Date },
  verifiedAt: { type: Date },
}, { timestamps: true, versionKey: false });

schema.index({ user: 1, provider: 1, status: 1, createdAt: -1 });

module.exports = mongoose.models.PaymentTransaction || mongoose.model('PaymentTransaction', schema);
