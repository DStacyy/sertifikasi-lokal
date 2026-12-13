# Sistem Pendaftaran Pelatihan & Sertifikasi Digital

Aplikasi backend dan dashboard web untuk mengelola pendaftaran pelatihan, penilaian kelulusan berbasis KKM, pembuatan sertifikat PDF otomatis dengan QR Code, serta verifikasi keaslian sertifikat secara publik.

Proyek ini dibangun dari rangkaian modul pembelajaran arsitektur multi-database (MySQL, Redis, MongoDB, dan Supabase) yang disesuaikan agar dapat berjalan penuh secara lokal.

---

## Fitur Utama

- **Dashboard Admin (`public/admin.html`)**
  - Pemilihan kelas dengan custom dropdown & kartu ringkasan statistik.
  - Tambah pelatihan baru dan simulasi pendaftaran peserta lokal.
  - Penilaian dengan **KKM minimal 75** (`< 75` berstatus *Tidak Lulus* dan bisa dinilai ulang; `>= 75` otomatis menghasilkan predikat *Baik*, *Memuaskan*, atau *Sangat Memuaskan*).
  - **Smart Polling (Auto-Refresh):** status baris otomatis berubah menjadi tombol **Verifikasi** dan **PDF** begitu background worker selesai membuat sertifikat.
- **Background Worker Pembuat Sertifikat (`worker.js`)**
  - Mengambil antrean job dari Redis (`queue:generate_certificate`) secara asinkron.
  - Membuat QR Code unik (`qrcode`) yang mengarah ke halaman verifikasi.
  - Merender template sertifikat modern minimalis 1 halaman A4 landscape menjadi PDF via Puppeteer dan menyimpannya di `public/certificates/`.
  - Mencatat metadata sertifikat ke MongoDB.
- **Halaman Verifikasi Publik (`public/verify.html`)**
  - Memvalidasi `verification_token` dari QR Code ke MongoDB.
  - Menampilkan detail pemilik sertifikat, nilai, predikat, dan tombol unduh PDF resmi.
  - Mencatat audit log setiap pengecekan (`VerificationLog` di MongoDB).

---

## Tech Stack

- **Backend & API:** Node.js, Express
- **Database & Queue:**
  - **MySQL** (`mysql2`) — data pelatihan & status pendaftaran/nilai (`pelatihan`, `pendaftaran_sync`, `admins`)
  - **Redis** (`ioredis`) — antrean pembuatan sertifikat & idempotency lock webhook
  - **MongoDB** (`mongoose`) — arsip metadata sertifikat & audit trail verifikasi
  - **Supabase** (`@supabase/supabase-js`) — integrasi pendaftaran mobile/webhook
- **PDF & QR:** Puppeteer, `qrcode`
- **Frontend:** HTML, Tailwind CSS (CDN), Axios (CDN)

---

## Struktur Proyek

```text
backend-sertifikasi/
├── models/
│   └── Certificate.js      # Schema Mongoose untuk Certificate & VerificationLog
├── public/
│   ├── admin.html          # Dashboard Admin (Penilaian, Simulasi Daftar, Tambah Kelas)
│   ├── verify.html         # Halaman Verifikasi Sertifikat Publik
│   └── certificates/       # Folder penyimpanan hasil PDF sertifikat lokal
├── routes/
│   ├── admin.js            # API Admin (pelatihan, peserta, KKM, simulasi daftar)
│   └── verify.js           # API Verifikasi Publik & Audit Trail
├── .env.example            # Template environment variable
├── package.json
├── server.js               # Server utama Express + Webhook Supabase
├── setup-db.js             # Script inisialisasi database & tabel MySQL
└── worker.js               # Background worker pembuat QR Code & PDF
```

---

## Cara Menjalankan Secara Lokal

### Prasyarat
- **Node.js** (disarankan v18+)
- **MySQL** (misalnya lewat Laragon / XAMPP)
- **Docker Desktop** (untuk menjalankan Redis & MongoDB dengan cepat)

### 1. Clone & Install Dependency
```bash
git clone https://github.com/DStacyy/sertifikasi-lokal.git
cd backend-sertifikasi
npm install
```

### 2. Konfigurasi Environment
Salin `.env.example` menjadi `.env`, lalu sesuaikan nilainya:
```bash
cp .env.example .env
```

### 3. Nyalakan Database & Antrean
- Nyalakan **MySQL** (misalnya lewat Laragon → *Start All*).
- Nyalakan **Redis** dan **MongoDB** lewat Docker:
  ```bash
  docker run -d --name redis-pelatihan -p 6379:6379 redis:7
  docker run -d --name mongo-sertifikasi -p 27017:27017 -v mongo_sertifikasi_data:/data/db mongo:7
  ```
  *(Jika container sudah pernah dibuat sebelumnya, cukup jalankan `docker start redis-pelatihan mongo-sertifikasi`.)*

### 4. Inisialisasi Tabel MySQL (Sekali Saja)
```bash
npm run setup-db
```

### 5. Jalankan Server & Worker
Buka **2 terminal** di folder proyek:
- **Terminal 1 (Web Server & API):**
  ```bash
  npm start
  ```
- **Terminal 2 (Background Worker PDF):**
  ```bash
  npm run worker
  ```

### 6. Akses Aplikasi
- **Dashboard Admin:** `http://localhost:3000/admin.html`
- **Halaman Verifikasi:** `http://localhost:3000/verify.html?token=<TOKEN_SERTIFIKAT>`
