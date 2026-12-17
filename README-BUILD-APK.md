# Panduan Build APK LensaLink Pro + Login Google + USB PTP Realtime (0ms Delay)

Paket ini berisi seluruh source code **LensaLink Pro v2.3** (Mode Terang Merah Maroon & Putih, Halaman Login, Pengaturan Drive/Preset/Kompresi, FTP Lokal, Sesi Monitoring, Layar TV) beserta **Plugin Native Android USB PTP Tanpa Delay** untuk Canon (700D, 1300D, EOS M, EOS R), Sony, Nikon, dan Fujifilm.

## 1. Pasang Plugin Native USB PTP Zero-Delay di Android Studio
Setelah menjalankan `npm install` dan `npx cap add android`:
1. Salin `android-plugin/UsbPtpCameraPlugin.java` dan `android-plugin/MainActivity.java` ke:
   `android/app/src/main/java/com/lensalink/pro/`
2. Buat folder `android/app/src/main/res/xml/` lalu salin `android-plugin/device_filter.xml` ke dalamnya.
3. Buka `android/app/src/main/AndroidManifest.xml` dan tambahkan isi `android-plugin/AndroidManifest-USB-snippet.xml`.
4. **Cara kerja Zero-Delay:** `UsbPtpCameraPlugin` menggunakan `MtpDevice.readEvent()` langsung pada USB Interrupt Endpoint dengan prioritas thread tinggi (`THREAD_PRIORITY_URGENT_DISPLAY`), tanpa timer polling atau delay. Begitu shutter Canon 700D/1300D/EOS M ditekan, JPEG langsung ditarik dan langsung tampil di Sesi Monitoring (upload Google Drive berjalan asinkron di belakang agar tampilan tetap 0ms delay).
5. **Wajib di Kamera Canon:** Untuk seri yang memiliki Wi-Fi (1300D, EOS M50, dll.), pastikan **Wi-Fi: Disable / OFF** di menu kamera agar port USB PTP aktif.

## 2. Siapkan Google OAuth Client ID (Untuk Login Google Asli)
1. Buka **Google Cloud Console** -> aktifkan **Google Drive API**.
2. Buat **OAuth Client ID** tipe **Web application** (salin ke `capacitor.config.json` -> `serverClientId`) dan tipe **Android** (`com.lensalink.pro` + SHA-1 dari `debug.keystore`).
3. Alternatif tanpa popup OAuth: deploy `GoogleAppsScript-DriveUpload.gs` di `script.google.com` sebagai Web App (Anyone), lalu tempel URL-nya di menu **Pengaturan Projek -> Drive**.

## 3. Build File APK
```bash
npm install
npx cap add android
npx cap sync android
npx cap open android
```
Di Android Studio klik **Build -> Build Bundle(s) / APK(s) -> Build APK(s)**.
