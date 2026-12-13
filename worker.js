// worker.js - Background Worker Pembuat Sertifikat (Desain Gelap Elegan + Oranye Gelap, Pas 1 Halaman)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Redis = require('ioredis');
const mongoose = require('mongoose');
const QRCode = require('qrcode');
const puppeteer = require('puppeteer');
const { Certificate } = require('./models/Certificate');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/sertifikasi_db';
const APP_URL = process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`;
const CERT_DIR = path.join(__dirname, 'public', 'certificates');

fs.mkdirSync(CERT_DIR, { recursive: true });

const redis = new Redis(REDIS_URL);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function generateCertificatePdf(job) {
  const token = 'v1_' + crypto.randomBytes(8).toString('hex');
  const year = new Date().getFullYear();
  const randCode = crypto.randomInt(1000, 9999);
  const certNumber = `CERT-${year}-${randCode}-${Date.now().toString().slice(-4)}`;
  const verifyUrl = `${APP_URL}/verify.html?token=${token}`;
  const issuedDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const qrCodeDataUrl = await QRCode.toDataURL(verifyUrl, {
    margin: 1,
    color: { dark: '#18181b', light: '#ffffff' },
  });

  const scoreText = job.score != null ? Number(job.score).toFixed(0) : '-';
  const predicateText = job.predicate || 'Lulus';

  const browser = await puppeteer.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const htmlContent = `
      <!DOCTYPE html>
      <html lang="id">
      <head>
        <meta charset="UTF-8" />
        <style>
          @page { size: A4 landscape; margin: 0; }
          * { box-sizing: border-box; margin: 0; padding: 0; }
          html, body {
            width: 297mm;
            height: 209.5mm;
            overflow: hidden;
            font-family: 'Segoe UI', Arial, sans-serif;
            background: radial-gradient(circle at 50% 35%, #27272a 0%, #18181b 55%, #09090b 100%);
            color: #f4f4f5;
            position: relative;
          }
          /* Bingkai hairline tipis agar komposisi terasa terikat */
          .inner-border {
            position: absolute;
            inset: 9mm;
            border: 1px solid rgba(251, 146, 60, 0.22);
            border-radius: 6px;
            pointer-events: none;
            z-index: 1;
          }
          /* Glow halus oranye gelap di bagian bawah */
          .bottom-glow {
            position: absolute;
            left: 0; right: 0; bottom: -25mm;
            height: 70mm;
            background: radial-gradient(ellipse at center, rgba(194, 65, 12, 0.32) 0%, rgba(194, 65, 12, 0) 70%);
            pointer-events: none;
          }
          /* Jaringan garis geometris tipis & rendah di paling bawah */
          .mesh-svg {
            position: absolute;
            left: 0;
            right: 0;
            bottom: 0;
            width: 100%;
            height: 28mm;
            opacity: 0.38;
            pointer-events: none;
          }
          .content {
            position: relative;
            z-index: 2;
            width: 100%;
            height: 100%;
            padding: 16mm 22mm 17mm 22mm;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
          }
          .top-row {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
          }
          .cert-heading {
            font-size: 30px;
            font-weight: 300;
            letter-spacing: 5px;
            color: #ffffff;
            text-transform: uppercase;
            line-height: 1.15;
          }
          .cert-subheading {
            font-size: 11px;
            font-weight: 600;
            letter-spacing: 3px;
            color: #fb923c;
            text-transform: uppercase;
            margin-top: 6px;
          }
          .laurel-wrap {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 4px;
          }
          .laurel-badge {
            position: relative;
            width: 104px;
            height: 88px;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .laurel-text {
            text-align: center;
            font-size: 13px;
            font-weight: 700;
            color: #fdba74;
            line-height: 1.15;
            letter-spacing: 1.2px;
          }
          .serial-no {
            font-size: 10px;
            color: #a1a1aa;
            letter-spacing: 0.8px;
          }
          .center-block {
            text-align: center;
            margin: 0 auto;
            max-width: 225mm;
          }
          .course-tag {
            font-size: 17px;
            font-weight: 700;
            letter-spacing: 2.5px;
            color: #fb923c;
            text-transform: uppercase;
            margin-bottom: 10px;
          }
          .presented-to {
            font-size: 11px;
            font-weight: 600;
            letter-spacing: 3px;
            color: #d4d4d8;
            text-transform: uppercase;
            margin-bottom: 6px;
          }
          .recipient-name {
            font-family: Georgia, 'Times New Roman', serif;
            font-size: 56px;
            font-weight: 700;
            font-style: italic;
            color: #ffffff;
            margin: 2px 0 12px 0;
            letter-spacing: 0.5px;
            line-height: 1.1;
          }
          .desc-text {
            font-size: 13.5px;
            color: #d4d4d8;
            line-height: 1.55;
          }
          .score-line {
            margin-top: 14px;
            display: inline-block;
            background: rgba(24, 24, 27, 0.9);
            padding: 7px 22px;
            border-radius: 999px;
            font-size: 13.5px;
            color: #f4f4f5;
            letter-spacing: 0.5px;
          }
          .score-line strong {
            color: #fb923c;
          }
          .bottom-row {
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            padding-bottom: 3mm;
          }
          .sig-group {
            display: flex;
            align-items: flex-end;
            gap: 20mm;
          }
          .sig-item {
            width: 52mm;
            text-align: center;
          }
          .sig-date-val {
            font-size: 13px;
            font-weight: 500;
            color: #f4f4f5;
            margin-bottom: 6px;
          }
          .sig-svg-wrap {
            height: 36px;
            display: flex;
            align-items: flex-end;
            justify-content: center;
            margin-bottom: 4px;
          }
          .sig-line {
            border-top: 1px solid #71717a;
            padding-top: 5px;
            font-size: 10px;
            font-weight: 700;
            letter-spacing: 1.5px;
            color: #a1a1aa;
            text-transform: uppercase;
          }
          .qr-wrap {
            display: flex;
            align-items: center;
            gap: 10px;
            background: rgba(24, 24, 27, 0.88);
            padding: 7px 12px;
            border-radius: 8px;
          }
          .qr-wrap img {
            width: 68px;
            height: 68px;
            border-radius: 4px;
            background: #ffffff;
            padding: 3px;
          }
          .qr-meta {
            font-size: 9.5px;
            color: #d4d4d8;
            line-height: 1.45;
            text-align: left;
          }
          .qr-meta strong {
            display: block;
            color: #fb923c;
            font-size: 10px;
            letter-spacing: 0.8px;
            text-transform: uppercase;
          }
        </style>
      </head>
      <body>
        <div class="inner-border"></div>
        <div class="bottom-glow"></div>

        <!-- Garis jaringan geometris tipis di bagian paling bawah -->
        <svg class="mesh-svg" viewBox="0 0 1200 140" preserveAspectRatio="none">
          <g stroke="#ea580c" stroke-width="1" fill="none" opacity="0.55">
            <polyline points="0,120 90,75 210,115 340,65 470,110 610,70 750,115 890,68 1030,108 1150,72 1200,98" />
            <polyline points="0,95 140,130 280,85 410,132 540,88 680,130 820,82 960,128 1100,86 1200,124" />
            <line x1="90" y1="75" x2="140" y2="130" />
            <line x1="210" y1="115" x2="280" y2="85" />
            <line x1="340" y1="65" x2="410" y2="132" />
            <line x1="470" y1="110" x2="540" y2="88" />
            <line x1="610" y1="70" x2="680" y2="130" />
            <line x1="750" y1="115" x2="820" y2="82" />
            <line x1="890" y1="68" x2="960" y2="128" />
            <line x1="1030" y1="108" x2="1100" y2="86" />
          </g>
          <g fill="#fb923c" opacity="0.8">
            <circle cx="90" cy="75" r="2.5" /><circle cx="210" cy="115" r="2" />
            <circle cx="340" cy="65" r="2.5" /><circle cx="470" cy="110" r="2" />
            <circle cx="610" cy="70" r="2.5" /><circle cx="750" cy="115" r="2" />
            <circle cx="890" cy="68" r="2.5" /><circle cx="1030" cy="108" r="2" />
            <circle cx="1150" cy="72" r="2.5" /><circle cx="280" cy="85" r="2" />
            <circle cx="540" cy="88" r="2" /><circle cx="820" cy="82" r="2" />
          </g>
        </svg>

        <div class="content">
          <div class="top-row">
            <div>
              <div class="cert-heading">Sertifikat<br />Kelulusan</div>
              <div class="cert-subheading">Lembaga Sertifikasi Kompetensi</div>
            </div>

            <div class="laurel-wrap">
              <div class="laurel-badge">
                <svg viewBox="0 0 120 100" width="104" height="88" style="position:absolute;inset:0;">
                  <g fill="#c2410c" opacity="0.9">
                    <ellipse cx="26" cy="70" rx="7" ry="3.5" transform="rotate(-35 26 70)" />
                    <ellipse cx="19" cy="58" rx="7.5" ry="3.5" transform="rotate(-15 19 58)" />
                    <ellipse cx="17" cy="45" rx="7.5" ry="3.5" transform="rotate(5 17 45)" />
                    <ellipse cx="20" cy="32" rx="7" ry="3.5" transform="rotate(25 20 32)" />
                    <ellipse cx="27" cy="20" rx="6.5" ry="3" transform="rotate(42 27 20)" />
                    <ellipse cx="37" cy="12" rx="5.5" ry="2.8" transform="rotate(58 37 12)" />

                    <ellipse cx="94" cy="70" rx="7" ry="3.5" transform="rotate(35 94 70)" />
                    <ellipse cx="101" cy="58" rx="7.5" ry="3.5" transform="rotate(15 101 58)" />
                    <ellipse cx="103" cy="45" rx="7.5" ry="3.5" transform="rotate(-5 103 45)" />
                    <ellipse cx="100" cy="32" rx="7" ry="3.5" transform="rotate(-25 100 32)" />
                    <ellipse cx="93" cy="20" rx="6.5" ry="3" transform="rotate(-42 93 20)" />
                    <ellipse cx="83" cy="12" rx="5.5" ry="2.8" transform="rotate(-58 83 12)" />
                  </g>
                </svg>
                <div class="laurel-text">${year}<br />LULUS</div>
              </div>
              <div class="serial-no">${escapeHtml(certNumber)}</div>
            </div>
          </div>

          <div class="center-block">
            <div class="course-tag">${escapeHtml(job.pelatihan_title)}</div>
            <div class="presented-to">Sertifikat ini diberikan kepada</div>
            <div class="recipient-name">${escapeHtml(job.user_name)}</div>
            <div class="desc-text">
              Atas keberhasilannya menyelesaikan seluruh rangkaian materi dan uji kompetensi<br />
              pada program pelatihan teknologi tersebut dengan hasil yang diakui secara resmi.
            </div>
            <div class="score-line">
              Nilai Akhir: <strong>${escapeHtml(scoreText)} / 100</strong>
              &nbsp;&bull;&nbsp;
              Predikat: <strong>${escapeHtml(predicateText)}</strong>
            </div>
          </div>

          <div class="bottom-row">
            <div class="sig-group">
              <div class="sig-item">
                <div class="sig-date-val">${escapeHtml(issuedDate)}</div>
                <div class="sig-line">Tanggal Terbit</div>
              </div>
              <div class="sig-item">
                <div class="sig-svg-wrap">
                  <svg viewBox="0 0 140 42" width="120" height="36" fill="none">
                    <path d="M12 30 C24 8, 34 8, 30 28 C28 36, 42 18, 54 16 C60 15, 55 28, 66 26 C78 24, 92 14, 104 20 C112 24, 120 18, 130 16" stroke="#fdba74" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>
                  </svg>
                </div>
                <div class="sig-line">Direktur Sertifikasi</div>
              </div>
            </div>

            <div class="qr-wrap">
              <img src="${qrCodeDataUrl}" alt="QR Verifikasi" />
              <div class="qr-meta">
                <strong>Verifikasi Resmi</strong>
                Pindai QR untuk validasi<br />
                keaslian sertifikat.<br />
                ${escapeHtml(token)}
              </div>
            </div>
          </div>
        </div>
      </body>
      </html>
    `;

    await page.setContent(htmlContent, { waitUntil: 'networkidle0' });
    const fileName = `${certNumber}.pdf`;
    const filePath = path.join(CERT_DIR, fileName);
    await page.pdf({
      path: filePath,
      format: 'A4',
      landscape: true,
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
    });

    const downloadUrl = `/certificates/${fileName}`;
    await Certificate.create({
      certificate_number: certNumber,
      verification_token: token,
      recipient: { name: job.user_name, email: job.user_email },
      course: { title: job.pelatihan_title },
      score: job.score != null ? Number(job.score) : null,
      predicate: predicateText,
      download_url: downloadUrl,
    });

    console.log(`[OK] Sertifikat ${certNumber} (${predicateText}, Nilai ${scoreText}) -> ${verifyUrl}`);
  } finally {
    await browser.close();
  }
}

async function startWorker() {
  await mongoose.connect(MONGO_URI);
  console.log('Worker terhubung ke MongoDB:', MONGO_URI);
  console.log('Worker aktif mendengarkan antrean queue:generate_certificate...');

  while (true) {
    const [, data] = await redis.blpop('queue:generate_certificate', 0);
    const job = JSON.parse(data);
    console.log(`Memproses sertifikat untuk: ${job.user_name} (${job.pelatihan_title})`);

    try {
      await generateCertificatePdf(job);
    } catch (err) {
      console.error('Gagal memproses antrean sertifikat:', err);
    }
  }
}

startWorker().catch((err) => {
  console.error('Worker gagal dijalankan:', err);
  process.exit(1);
});
