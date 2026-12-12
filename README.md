# LensaLink Pro — Versi Web / iOS (GitHub + Vercel + Auto Google Drive)

Paket proyek ini siap di-upload ke **GitHub** dan di-deploy ke **Vercel** agar dapat dijalankan langsung di **iPhone / iPad (iOS Safari & PWA)** dengan fitur **auto-upload ke Google Drive**.

## 1. Upload ke GitHub
1. Buat repository baru di GitHub (misalnya `lensalink-pro-ios`).
2. Ekstrak seluruh isi file ZIP ini dan upload ke repository tersebut (atau `git push`).

## 2. Deploy ke Vercel
1. Buka [vercel.com](https://vercel.com), pilih **Add New... -> Project**.
2. Import repository GitHub `lensalink-pro-ios`.
3. Biarkan pengaturan build sesuai `vercel.json`, lalu klik **Deploy**.
4. Anda akan mendapatkan link HTTPS (contoh: `https://lensalink-pro-ios.vercel.app`).

## 3. Pasang di iOS (iPhone / iPad)
1. Buka link Vercel di **Safari** iOS.
2. Ketuk tombol **Bagikan (Share)** -> **Tambah ke Layar Utama (Add to Home Screen)**.
3. Buka ikon **LensaLink** dari layar utama iPhone seperti aplikasi native.

## 4. Aktifkan Auto-Upload Google Drive
1. Buka [script.google.com](https://script.google.com) -> **New Project**.
2. Salin seluruh isi file `google-apps-script/Code.gs` ke editor Apps Script.
3. Klik **Deploy -> New deployment -> Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
4. Salin **Web App URL** yang muncul.
5. Di aplikasi LensaLink Pro (iOS), buka **Pengaturan -> Google Drive**:
   - Aktifkan **Auto-Upload Google Drive**.
   - Tempel **Web App URL** dan klik **Tes Koneksi**.
   - Setiap foto yang diimpor dari **Galeri / File / SD Card Reader iPhone** maupun kamera akan otomatis terunggah ke Google Drive.

> **Catatan iOS:** Fitur *FTP Server* native khusus Android tidak tersedia di browser iOS karena pembatasan sistem iOS. Gunakan tombol **Galeri** / **File** (termasuk SD Card Reader Lightning/USB-C di aplikasi *Files* iPhone) untuk impor foto & RAW sekaligus auto-upload ke Google Drive.
