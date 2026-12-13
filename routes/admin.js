// routes/admin.js - API Khusus Admin (Modul 16 + KKM & Tambah Pelatihan)
const express = require('express');
const crypto = require('crypto');
const { Certificate } = require('../models/Certificate');

const KKM_MIN_SCORE = 75;

function hitungPredikat(nilai) {
  if (nilai >= 90) return 'Sangat Memuaskan';
  if (nilai >= 80) return 'Memuaskan';
  if (nilai >= KKM_MIN_SCORE) return 'Baik';
  return 'Tidak Lulus';
}

function createAdminRouter({ pool, redis }) {
  const router = express.Router();

  // 0. Daftar semua pelatihan untuk dropdown admin
  router.get('/admin/pelatihan', async (req, res) => {
    try {
      const [rows] = await pool.query(
        'SELECT id, judul, deskripsi, kuota_maksimal, kuota_sisa, tanggal_mulai FROM pelatihan ORDER BY id ASC'
      );
      res.json({ success: true, data: rows });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  // 0b. Tambah pelatihan baru dari Dashboard Admin
  router.post('/admin/pelatihan', async (req, res) => {
    const { judul, deskripsi, kuota_maksimal, tanggal_mulai } = req.body;
    const kuota = Number(kuota_maksimal);

    if (!judul || !tanggal_mulai || !Number.isInteger(kuota) || kuota <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Judul, tanggal mulai, dan kuota (> 0) wajib diisi.',
      });
    }

    try {
      const [result] = await pool.query(
        `INSERT INTO pelatihan (judul, deskripsi, kuota_maksimal, kuota_sisa, tanggal_mulai)
         VALUES (?, ?, ?, ?, ?)`,
        [judul.trim(), (deskripsi || '').trim(), kuota, kuota, tanggal_mulai]
      );
      res.json({
        success: true,
        message: `Pelatihan "${judul.trim()}" berhasil ditambahkan!`,
        id: result.insertId,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  // 1. Ambil daftar peserta berdasarkan ID Pelatihan
  router.get('/admin/pelatihan/:id/peserta', async (req, res) => {
    const kelasId = req.params.id;
    try {
      const queryStr = `
        SELECT p.id AS pendaftaran_id, p.supabase_user_id, p.user_name, p.user_email,
               p.status_bayar, p.status_lulus, p.nilai_akhir, k.judul AS judul_pelatihan
        FROM pendaftaran_sync p
        JOIN pelatihan k ON p.pelatihan_id = k.id
        WHERE p.pelatihan_id = ?
        ORDER BY p.created_at DESC
      `;
      const [rows] = await pool.query(queryStr, [kelasId]);

      const enriched = await Promise.all(
        rows.map(async (row) => {
          const cert = await Certificate.findOne({
            'recipient.email': row.user_email,
            'course.title': row.judul_pelatihan,
          }).lean();
          return {
            ...row,
            verification_token: cert ? cert.verification_token : null,
            download_url: cert ? cert.download_url : null,
            predicate: cert ? cert.predicate : null,
          };
        })
      );

      res.json({ success: true, data: enriched, kkm: KKM_MIN_SCORE });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  // 2. Aksi Admin: Berikan Nilai & Cek KKM (Lulus -> Antrean Redis, < KKM -> Tidak Lulus)
  router.post('/admin/kelulusan/proses', async (req, res) => {
    const {
      pendaftaran_id,
      supabase_user_id,
      mysql_pelatihan_id,
      judul_pelatihan,
      nama_peserta,
      email_peserta,
      nilai_akhir,
    } = req.body;

    const nilai = Number(nilai_akhir);
    if (!pendaftaran_id || !judul_pelatihan || !nama_peserta || !email_peserta || Number.isNaN(nilai) || nilai < 0 || nilai > 100) {
      return res.status(400).json({ success: false, message: 'Data kelulusan atau nilai (0-100) tidak valid.' });
    }

    try {
      if (nilai < KKM_MIN_SCORE) {
        await pool.query(
          "UPDATE pendaftaran_sync SET status_lulus = 'tidak_lulus', nilai_akhir = ? WHERE id = ?",
          [nilai, pendaftaran_id]
        );
        return res.json({
          success: true,
          passed: false,
          message: `Nilai ${nilai} di bawah KKM (${KKM_MIN_SCORE}). ${nama_peserta} berstatus Tidak Lulus (sertifikat tidak dicetak).`,
        });
      }

      const predikat = hitungPredikat(nilai);
      await pool.query(
        "UPDATE pendaftaran_sync SET status_lulus = 'lulus', nilai_akhir = ? WHERE id = ?",
        [nilai, pendaftaran_id]
      );

      const payloadJob = {
        pendaftaran_id,
        user_id: supabase_user_id,
        mysql_pelatihan_id,
        pelatihan_title: judul_pelatihan,
        user_name: nama_peserta,
        user_email: email_peserta,
        score: nilai,
        predicate: predikat,
      };

      await redis.rpush('queue:generate_certificate', JSON.stringify(payloadJob));

      res.json({
        success: true,
        passed: true,
        message: `${nama_peserta} LULUS (${predikat}, Nilai ${nilai}). Sertifikat masuk antrean cetak!`,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  // 3. Helper simulasi pendaftaran peserta (untuk testing lokal)
  router.post('/admin/simulasi-daftar', async (req, res) => {
    const { pelatihan_id, user_name, user_email } = req.body;
    if (!pelatihan_id || !user_name || !user_email) {
      return res.status(400).json({ success: false, message: 'Pelatihan, nama, dan email wajib diisi.' });
    }

    try {
      const [updateResult] = await pool.query(
        'UPDATE pelatihan SET kuota_sisa = kuota_sisa - 1 WHERE id = ? AND kuota_sisa > 0',
        [pelatihan_id]
      );
      if (updateResult.affectedRows === 0) {
        return res.status(409).json({ success: false, message: 'Kuota habis atau pelatihan tidak ditemukan.' });
      }

      const id = crypto.randomUUID();
      const supabaseUserId = crypto.randomUUID();
      await pool.query(
        `INSERT INTO pendaftaran_sync (id, supabase_user_id, user_name, user_email, pelatihan_id, status_bayar, status_lulus, nilai_akhir)
         VALUES (?, ?, ?, ?, ?, 'lunas', 'proses', 0)`,
        [id, supabaseUserId, user_name.trim(), user_email.trim(), pelatihan_id]
      );

      res.json({ success: true, message: `${user_name.trim()} berhasil didaftarkan!`, pendaftaran_id: id });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  return router;
}

module.exports = createAdminRouter;
