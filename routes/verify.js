// routes/verify.js - API Verifikasi Publik & Audit Trail (Modul 18 + 10)
const express = require('express');
const { Certificate, VerificationLog } = require('../models/Certificate');

const router = express.Router();

router.get('/public/verify/:token', async (req, res) => {
  const { token } = req.params;
  const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
  const userAgent = req.headers['user-agent'] || 'Unknown';
  const referrer = req.headers['referer'] || 'Direct Scan';

  try {
    const cert = await Certificate.findOne({ verification_token: token });

    if (!cert) {
      await VerificationLog.create({
        certificate_id: null,
        certificate_number: 'UNKNOWN',
        checked_by: { ip_address: clientIp, user_agent: userAgent, referrer },
        status: 'NOT_FOUND',
      });

      return res.status(404).json({
        success: false,
        message: 'Sertifikat TIDAK DITEMUKAN. Waspada terhadap potensi pemalsuan!',
      });
    }

    await VerificationLog.create({
      certificate_id: cert._id,
      certificate_number: cert.certificate_number,
      checked_by: { ip_address: clientIp, user_agent: userAgent, referrer },
      status: 'SUCCESS',
    });

    res.json({
      success: true,
      message: 'Sertifikat Valid & Terverifikasi Resmi.',
      data: {
        certificate_number: cert.certificate_number,
        recipient_name: cert.recipient.name,
        course_title: cert.course.title,
        score: cert.score,
        predicate: cert.predicate,
        issued_at: cert.issued_at,
        download_url: cert.download_url,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Terjadi kesalahan sistem internal.' });
  }
});

module.exports = router;
