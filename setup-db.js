// setup-db.js - Inisialisasi tabel MySQL (Modul 1 + pendaftaran_sync untuk Modul 16)
require('dotenv').config();
const mysql = require('mysql2/promise');

async function setup() {
  const dbName = process.env.DB_NAME || 'db_web_backend';
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
  });

  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
  await conn.query(`USE \`${dbName}\``);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS admins (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nama VARCHAR(150) NOT NULL,
      email VARCHAR(150) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('admin', 'instruktur') DEFAULT 'instruktur',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS pelatihan (
      id INT AUTO_INCREMENT PRIMARY KEY,
      judul VARCHAR(255) NOT NULL,
      deskripsi TEXT,
      kuota_maksimal INT NOT NULL,
      kuota_sisa INT NOT NULL,
      tanggal_mulai DATE NOT NULL,
      instruktur_id INT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (instruktur_id) REFERENCES admins(id) ON DELETE SET NULL
    )
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS pendaftaran_sync (
      id VARCHAR(64) PRIMARY KEY,
      supabase_user_id VARCHAR(64) NOT NULL,
      user_name VARCHAR(150) NOT NULL DEFAULT 'Peserta',
      user_email VARCHAR(150) NOT NULL DEFAULT 'peserta@example.com',
      pelatihan_id INT NOT NULL,
      status_bayar ENUM('pending', 'lunas', 'expired') DEFAULT 'pending',
      status_lulus ENUM('belum_mulai', 'proses', 'lulus', 'tidak_lulus') DEFAULT 'belum_mulai',
      nilai_akhir DECIMAL(5,2) DEFAULT 0.00,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (pelatihan_id) REFERENCES pelatihan(id) ON DELETE CASCADE
    )
  `);

  const [existing] = await conn.query('SELECT COUNT(*) AS cnt FROM pelatihan');
  if (existing[0].cnt === 0) {
    await conn.query(`
      INSERT INTO pelatihan (judul, deskripsi, kuota_maksimal, kuota_sisa, tanggal_mulai) VALUES
      ('Fullstack Web Developer (Node.js & SQL)', 'Pelatihan membangun REST API dan database modern.', 30, 30, '2026-12-20'),
      ('Cloud & Docker Fundamentals', 'Pelatihan containerization dan deployment aplikasi.', 25, 25, '2027-01-10')
    `);
    console.log('Data contoh pelatihan berhasil ditambahkan.');
  }

  console.log(`Database '${dbName}' dan tabel-tabel siap digunakan!`);
  await conn.end();
}

setup().catch((err) => {
  console.error('Gagal setup MySQL:', err.message);
  process.exit(1);
});
