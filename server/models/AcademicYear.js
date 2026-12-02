// Purpose: Academic years belonging to academic programs.
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  university: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true },
  college: { type: mongoose.Schema.Types.ObjectId, ref: 'College', required: true },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true },
  program: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', required: true },
  description: { type: String, trim: true, maxlength: 2000 },
}, { timestamps: true });

schema.index({ name: 1, program: 1 }, { unique: true });

module.exports = mongoose.models.AcademicYear || mongoose.model('AcademicYear', schema);
