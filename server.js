// server.js
require('dotenv').config();

const path = require('path');
const express = require('express');
const mysql = require('mysql2/promise');
const Redis = require('ioredis');
const mongoose = require('mongoose');
// Supabase client disiapkan untuk langkah berikutnya (update status di tabel pendaftaran)
const { createClient } = require('@supabase/supabase-js');
const createAdminRouter = require('./routes/admin');
const verifyRouter = require('./routes/verify');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
  next();
});

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
});

const redis = new Redis(process.env.REDIS_URL);

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/sertifikasi_db';
mongoose
  .connect(MONGO_URI)
  .then(() => console.log('Terhubung ke MongoDB:', MONGO_URI))
  .catch((err) => console.error('Gagal koneksi MongoDB:', err.message));

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// Middleware sederhana: cek header rahasia
function requireSecret(headerName, envName) {
  return (req, res, next) => {
    const expected = process.env[envName];
    if (!expected || req.get(headerName) !== expected) {
      return res.status(401).json({ success: false, message: 'Tidak diizinkan' });
    }
    next();
  };
}

// 1. Katalog pelatihan untuk mobile
app.get('/api/pelatihan', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, judul, deskripsi, kuota_sisa, tanggal_mulai FROM pelatihan WHERE kuota_sisa > 0'
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 2. Webhook dari Supabase saat ada pendaftaran baru
app.post(
  '/api/webhook/pendaftaran',
  requireSecret('x-webhook-secret', 'WEBHOOK_SECRET'),
  async (req, res) => {
    const record = req.body?.record;
    if (!record || !record.id || record.pelatihan_id == null) {
      return res.status(400).json({ success: false, message: 'Payload tidak valid' });
    }

    const lockKey = `webhook:pendaftaran:${record.id}`;

    try {
      // Idempotensi: kalau webhook yang sama datang lagi, lewati
      const locked = await redis.set(lockKey, '1', 'NX', 'EX', 86400);
      if (!locked) {
        return res.json({ success: true, message: 'Sudah diproses sebelumnya' });
      }

      const [result] = await pool.query(
        'UPDATE pelatihan SET kuota_sisa = kuota_sisa - 1 WHERE id = ? AND kuota_sisa > 0',
        [record.pelatihan_id]
      );

      if (result.affectedRows === 0) {
        await redis.del(lockKey);
        return res.status(409).json({
          success: false,
          message: 'Kuota habis atau pelatihan tidak ditemukan',
        });
      }

      await pool.query(
        `INSERT IGNORE INTO pendaftaran_sync (id, supabase_user_id, user_name, user_email, pelatihan_id, status_bayar, status_lulus, nilai_akhir)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(record.id),
          record.user_id ? String(record.user_id) : 'unknown',
          record.user_name || 'Peserta Mobile',
          record.user_email || 'peserta@example.com',
          record.pelatihan_id,
          record.status_bayar || 'pending',
          record.status_lulus || 'belum_mulai',
          record.nilai_akhir || 0,
        ]
      );

      res.json({ success: true, message: 'Kuota berhasil diperbarui di MySQL' });
    } catch (error) {
      await redis.del(lockKey).catch(() => {});
      res.status(500).json({ success: false, message: error.message });
    }
  }
);

// 3. Endpoint kelulusan admin: masukkan job ke antrean sertifikat
app.post(
  '/api/admin/kelulusan',
  requireSecret('x-admin-key', 'ADMIN_API_KEY'),
  async (req, res) => {
    const { pendaftaran_id, user_name, user_email, pelatihan_title, mysql_pelatihan_id } = req.body;

    if (!pendaftaran_id || !user_name || !user_email || !pelatihan_title || !mysql_pelatihan_id) {
      return res.status(400).json({ success: false, message: 'Data kelulusan tidak lengkap' });
    }

    const payload = { pendaftaran_id, user_name, user_email, pelatihan_title, mysql_pelatihan_id };

    try {
      await redis.rpush('queue:generate_certificate', JSON.stringify(payload));
      res.json({
        success: true,
        message: 'Peserta lulus! Sertifikat sedang diproses di antrean background.',
      });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  }
);

// 4. Rute Admin (Modul 16) & Verifikasi Publik (Modul 18)
app.use('/api', createAdminRouter({ pool, redis }));
app.use('/api', verifyRouter);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Backend berjalan pada port ${PORT}`));