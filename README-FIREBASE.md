# LensaLink Pro v3.5 — Login Google + Kontrol Akses Per HP (Firebase)

Konfigurasi Firebase sudah **tertanam permanen** di dalam APK:
- **Project ID:** `lensalink-pro-d4213`
- **Provider Login:** Google Sign-In (`signInWithIdp`) + otomatis terhubung ke Google Drive (`QR Code Tamu`).

## Yang Wajib Aktif di Firebase Console
1. **Authentication → Sign-in method → Google**: **Enabled** (Support email sudah terisi).
2. **Project settings → Your apps → Android** (`com.lensalink.pro`):
   Tambahkan SHA-1 APK:
   `C9:A8:28:89:29:69:7A:4E:12:6B:D7:7A:00:25:7F:2F:35:DD:28:36`
3. **Firestore Database → Create database** (Production mode) → tab **Rules**, tempel:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /devices/{deviceId} {
      allow read: if request.auth != null && resource.data.ownerUid == request.auth.uid;

      allow create: if request.auth != null
                    && request.resource.data.ownerUid == request.auth.uid
                    && request.resource.data.status == 'pending';

      allow update: if request.auth != null
                    && resource.data.ownerUid == request.auth.uid
                    && request.resource.data.ownerUid == resource.data.ownerUid
                    && request.resource.data.status == resource.data.status;

      allow delete: if false;
    }
  }
}
```

## Cara Menyetujui / Memblokir HP
1. Operator menekan **Masuk dengan Google**.
2. HP baru otomatis masuk ke **Firestore → `devices/{LLP-XXXX-YYYY}`** dengan `status: "pending"`.
3. Di Firebase Console, ubah `status`:
   - `"active"` → HP diizinkan masuk.
   - `"blocked"` → HP langsung terkunci dan otomatis keluar saat membuka aplikasi kembali.
