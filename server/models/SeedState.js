const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  status: { type: String, enum: ['running', 'complete'], required: true },
  phase: { type: String, enum: ['detecting', 'seeding', 'complete'], required: true },
  owner: { type: String },
  leaseExpiresAt: { type: Date },
  mode: { type: String, enum: ['existing', 'seeded'] },
  completedAt: { type: Date },
}, {
  collection: 'seed_states',
  timestamps: true,
  versionKey: false,
});

module.exports = mongoose.models.SeedState || mongoose.model('SeedState', schema);
