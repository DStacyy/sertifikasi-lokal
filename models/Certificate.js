const mongoose = require('mongoose');

const CertificateSchema = new mongoose.Schema({
  certificate_number: { type: String, required: true, unique: true },
  verification_token: { type: String, required: true, unique: true, index: true },
  recipient: {
    name: { type: String, required: true },
    email: { type: String, required: true },
  },
  course: {
    title: { type: String, required: true },
  },
  score: { type: Number, default: null },
  predicate: { type: String, default: null },
  download_url: { type: String, required: true },
  issued_at: { type: Date, default: Date.now },
});

const VerificationLogSchema = new mongoose.Schema({
  certificate_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Certificate', default: null },
  certificate_number: { type: String, default: 'UNKNOWN' },
  checked_by: {
    ip_address: String,
    user_agent: String,
    referrer: String,
  },
  status: { type: String, enum: ['SUCCESS', 'NOT_FOUND'], required: true },
  verified_at: { type: Date, default: Date.now },
});

const Certificate =
  mongoose.models.Certificate || mongoose.model('Certificate', CertificateSchema);
const VerificationLog =
  mongoose.models.VerificationLog || mongoose.model('VerificationLog', VerificationLogSchema);

module.exports = { Certificate, VerificationLog };
