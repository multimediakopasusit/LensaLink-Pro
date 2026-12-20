package com.lensalink.pro;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.mtp.MtpConstants;
import android.mtp.MtpDevice;
import android.mtp.MtpDeviceInfo;
import android.mtp.MtpEvent;
import android.mtp.MtpObjectInfo;
import android.os.Build;
import android.os.CancellationSignal;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import java.io.OutputStream;
import java.io.BufferedReader;
import java.net.InetSocketAddress;
import java.io.OutputStreamWriter;
import java.io.BufferedWriter;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Enumeration;
import android.util.Base64;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * UsbPtpCameraPlugin - Realtime USB OTG PTP/MTP + Sony Alpha SDIO PC Remote
 * - Canon (700D, 1300D, EOS M, EOS R), Nikon, Fujifilm & Sony (mode MTP): MtpDevice interrupt loop
 * - Sony Alpha (A7 III, A6400, A7 IV, dll. mode PC Remote): handshake SDIO_Connect (0x9201) via raw PTP USB bulk
 */
@CapacitorPlugin(name = "UsbPtpCamera")
public class UsbPtpCameraPlugin extends Plugin {
    private static final String TAG = "LensaLinkPTP";
    private static final String ACTION_USB_PERMISSION = "com.lensalink.pro.USB_PERMISSION";

    private static final int VENDOR_SONY = 0x054C;

    // Supported Camera Vendor IDs: Canon, Sony, Nikon, Fujifilm
    private static final Set<Integer> CAMERA_VENDORS = new HashSet<>(Arrays.asList(
            0x04A9, // Canon
            VENDOR_SONY, // Sony
            0x04B0, // Nikon
            0x04CB  // Fujifilm
    ));

    // Standard PTP Container Types
    private static final int PTP_CONTAINER_COMMAND = 1;
    private static final int PTP_CONTAINER_DATA = 2;
    private static final int PTP_CONTAINER_RESPONSE = 3;
    private static final int PTP_CONTAINER_EVENT = 4;

    // Standard PTP OpCodes & Responses
    private static final int PTP_OC_OPEN_SESSION = 0x1002;
    private static final int PTP_OC_CLOSE_SESSION = 0x1003;
    private static final int PTP_OC_GET_OBJECT_INFO = 0x1008;
    private static final int PTP_OC_GET_OBJECT = 0x1009;
    private static final int PTP_RC_OK = 0x2001;
    private static final int PTP_RC_SESSION_ALREADY_OPEN = 0x201E;
    private static final int PTP_EVENT_OBJECT_ADDED = 0x4002;

    // Sony SDIO PC Remote OpCodes, Events & RAM Buffer Object Handle
    private static final int SONY_OC_SDIO_CONNECT = 0x9201;
    private static final int SONY_OC_SDIO_GET_EXT_DEVICE_INFO = 0x9202;
    private static final int SONY_OC_SDIO_SET_EXT_DEVICE_PROP_VALUE = 0x9205;
    private static final int SONY_OC_SDIO_GET_ALL_EXT_DEVICE_PROP_INFO = 0x9209;
    private static final int SONY_OC_SDIO_CONTROL_DEVICE = 0x9207;
    private static final int SONY_DPC_SHUTTER_HALF = 0xD2C1;
    private static final int SONY_DPC_SHUTTER_FULL = 0xD2C2;
    private static final int SONY_DPC_STILL_IMAGE_SAVE_DEST = 0xD222; // 0x0011 = PC + Camera (SD Card)
    private static final int SONY_SAVE_DEST_PC_AND_CAMERA = 0x0011;
    private static final int SONY_EVENT_OBJECT_ADDED = 0xC201;
    private static final int SONY_OBJ_HANDLE_RAM = 0xFFFFC001;

    private static volatile boolean sKeepAliveLocked = false;
    private static volatile String sActiveModelName = "";
    private static volatile UsbPtpCameraPlugin sInstance = null;

    // Diagnostik ringkas realtime agar mudah melihat di mana transfer foto berhenti
    private static volatile String sDiagMode = "-";
    private static volatile int sDiagEvents = 0;
    private static volatile int sDiagPolls = 0;
    private static volatile String sDiagD215 = "-";
    private static volatile int sDiagFetchTry = 0;
    private static volatile int sDiagFetchOk = 0;
    private static volatile String sDiagLastCode = "-";
    private static volatile String sDiagLastErr = "-";
    private static volatile long sDiagLastEmitMs = 0;

    private void emitDiag(boolean force) {
        long now = System.currentTimeMillis();
        if (!force && (now - sDiagLastEmitMs) < 900) return;
        sDiagLastEmitMs = now;
        try {
            JSObject d = new JSObject();
            d.put("text", sDiagMode + " • evt:" + sDiagEvents + " • d215:" + sDiagD215
                    + " • try:" + sDiagFetchTry + " • ok:" + sDiagFetchOk
                    + " • rc:" + sDiagLastCode + (sDiagLastErr.equals("-") ? "" : (" • " + sDiagLastErr)));
            notifyListeners("onCameraDiag", d);
        } catch (Exception ignored) {}
    }

    public static void forceDisconnectFromAppClose(Context ctx) {
        sKeepAliveLocked = false;
        sActiveModelName = "";
        UsbPtpCameraPlugin inst = sInstance;
        if (inst != null) {
            try { inst.closeCamera(); } catch (Exception ignored) {}
        }
        CameraKeepAliveService.stop(ctx);
    }

    private UsbManager usbManager;
    private MtpDevice activeMtpDevice;
    private UsbDeviceConnection activeConnection;
    private UsbInterface activeSonyInterface;
    private UsbEndpoint sonyEpOut;
    private UsbEndpoint sonyEpIn;
    private UsbEndpoint sonyEpInt;
    private int sonyTxId = 1;
    private CancellationSignal eventCancelSignal;
    private final AtomicBoolean isMonitoring = new AtomicBoolean(false);
    private final AtomicBoolean isConnecting = new AtomicBoolean(false);
    private final AtomicBoolean isSonySdioActive = new AtomicBoolean(false);
    private final ExecutorService transferExecutor = Executors.newFixedThreadPool(2);
    private PluginCall pendingConnectCall;

    private final BroadcastReceiver usbReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String action = intent.getAction();
            if (ACTION_USB_PERMISSION.equals(action)) {
                UsbDevice device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE);
                boolean granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false);
                if (granted && device != null) {
                    openAndMonitorCamera(device, pendingConnectCall);
                } else if (pendingConnectCall != null) {
                    JSObject ret = new JSObject();
                    ret.put("connected", false);
                    ret.put("message", "Izin akses USB OTG ditolak pengguna.");
                    pendingConnectCall.resolve(ret);
                }
                pendingConnectCall = null;
            } else if (UsbManager.ACTION_USB_DEVICE_ATTACHED.equals(action)) {
                UsbDevice device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE);
                if (device != null && isSupportedCamera(device)) {
                    requestOrOpenCamera(device, null);
                }
            } else if (UsbManager.ACTION_USB_DEVICE_DETACHED.equals(action)) {
                closeCamera();
                JSObject detached = new JSObject();
                detached.put("detached", true);
                notifyListeners("onCameraDisconnected", detached);
            }
        }
    };

    public static void handleIntentFromActivity(Intent intent) {
        UsbPtpCameraPlugin inst = sInstance;
        if (inst != null && intent != null) {
            inst.handleUsbIntent(intent);
        }
    }

    private void handleUsbIntent(Intent intent) {
        if (intent == null || usbManager == null) return;
        String action = intent.getAction();
        if (UsbManager.ACTION_USB_DEVICE_ATTACHED.equals(action)) {
            UsbDevice device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE);
            if (device != null && isSupportedCamera(device)) {
                requestOrOpenCamera(device, null);
                return;
            }
        }
        if (!isMonitoring.get() && !isConnecting.get()) {
            UsbDevice cam = findConnectedCamera();
            if (cam != null) {
                requestOrOpenCamera(cam, null);
            }
        }
    }

    @Override
    public void load() {
        sInstance = this;
        usbManager = (UsbManager) getContext().getSystemService(Context.USB_SERVICE);
        IntentFilter permFilter = new IntentFilter(ACTION_USB_PERMISSION);
        IntentFilter sysFilter = new IntentFilter();
        sysFilter.addAction(UsbManager.ACTION_USB_DEVICE_ATTACHED);
        sysFilter.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            // Permission broadcast internal -> NOT_EXPORTED; system USB attach/detach -> EXPORTED
            getContext().registerReceiver(usbReceiver, permFilter, Context.RECEIVER_NOT_EXPORTED);
            getContext().registerReceiver(usbReceiver, sysFilter, Context.RECEIVER_EXPORTED);
        } else {
            getContext().registerReceiver(usbReceiver, permFilter);
            getContext().registerReceiver(usbReceiver, sysFilter);
        }
        if (getActivity() != null) {
            handleUsbIntent(getActivity().getIntent());
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        handleUsbIntent(intent);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (!isMonitoring.get() && !isConnecting.get() && usbManager != null) {
            UsbDevice cam = findConnectedCamera();
            if (cam != null) {
                requestOrOpenCamera(cam, null);
            }
        }
    }

    @PluginMethod
    public void connectCamera(PluginCall call) {
        if (usbManager == null) {
            call.reject("USB Host tidak tersedia di perangkat ini.");
            return;
        }
        UsbDevice camera = findConnectedCamera();
        if (camera == null) {
            JSObject ret = new JSObject();
            ret.put("connected", false);
            ret.put("message", "Kamera tidak ditemukan. Pastikan kabel OTG terpasang & Wi-Fi kamera OFF.");
            call.resolve(ret);
            return;
        }
        requestOrOpenCamera(camera, call);
    }

    @PluginMethod
    public void getConnectionStatus(PluginCall call) {
        JSObject ret = new JSObject();
        boolean alive = (isMonitoring.get() && (activeMtpDevice != null || isSonySdioActive.get()));
        ret.put("connected", alive);
        ret.put("locked", sKeepAliveLocked);
        ret.put("model", sActiveModelName != null ? sActiveModelName : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void disconnectCamera(PluginCall call) {
        sKeepAliveLocked = false;
        sActiveModelName = "";
        CameraKeepAliveService.stop(getContext());
        closeCamera();
        JSObject detached = new JSObject();
        detached.put("manual", true);
        notifyListeners("onCameraDisconnected", detached);
        call.resolve();
    }

    @PluginMethod
    public void saveImageToGallery(PluginCall call) {
        String b64 = call.getString("base64", "");
        String filename = call.getString("filename", "LensaLink_QR_" + System.currentTimeMillis() + ".png");
        String mimeType = call.getString("mimeType", "image/png");
        if (b64 == null || b64.isEmpty()) {
            call.reject("Data gambar kosong.");
            return;
        }
        try {
            int commaIdx = b64.indexOf(',');
            if (commaIdx >= 0) b64 = b64.substring(commaIdx + 1);
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            if (bytes == null || bytes.length == 0) {
                call.reject("Gagal membaca data gambar.");
                return;
            }

            ContentResolver resolver = getContext().getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME, filename);
            values.put(MediaStore.Images.Media.MIME_TYPE, mimeType);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/LensaLink Pro");
                values.put(MediaStore.Images.Media.IS_PENDING, 1);
            }

            Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (uri == null) {
                call.reject("Tidak dapat membuat file di Galeri HP.");
                return;
            }

            try (OutputStream os = resolver.openOutputStream(uri)) {
                if (os == null) {
                    call.reject("Tidak dapat menulis file ke Galeri HP.");
                    return;
                }
                os.write(bytes);
                os.flush();
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.clear();
                values.put(MediaStore.Images.Media.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
            }

            JSObject ret = new JSObject();
            ret.put("saved", true);
            ret.put("uri", uri.toString());
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "saveImageToGallery error", e);
            call.reject("Gagal menyimpan ke Galeri HP: " + e.getMessage());
        }
    }

    @PluginMethod
    public void ackPhoto(PluginCall call) {
        String id = call.getString("id", "");
        if (id != null && !id.isEmpty()) {
            File dir = getPendingDir();
            File[] files = dir.listFiles();
            if (files != null) {
                for (File f : files) {
                    if (f.getName().startsWith(id + "__")) {
                        //noinspection ResultOfMethodCallIgnored
                        f.delete();
                    }
                }
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void flushPendingPhotos(PluginCall call) {
        transferExecutor.execute(() -> {
            int sent = 0;
            try {
                File dir = getPendingDir();
                File[] files = dir.listFiles();
                if (files != null && files.length > 0) {
                    Arrays.sort(files, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
                    for (File f : files) {
                        if (!f.isFile() || f.length() <= 0) continue;
                        String rawName = f.getName();
                        int sep = rawName.indexOf("__");
                        String ptpId = sep > 0 ? rawName.substring(0, sep) : rawName;
                        String origName = sep > 0 ? rawName.substring(sep + 2) : rawName;
                        byte[] bytes = readFileBytes(f);
                        if (bytes == null || bytes.length == 0) continue;
                        String b64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
                        JSObject photoEvent = new JSObject();
                        photoEvent.put("ptpId", ptpId);
                        photoEvent.put("filename", origName);
                        photoEvent.put("mimeType", "image/jpeg");
                        photoEvent.put("sizeBytes", bytes.length);
                        photoEvent.put("base64", b64);
                        notifyListeners("onPhotoReceived", photoEvent);
                        sent++;
                    }
                }
            } catch (Exception e) {
                Log.w(TAG, "flushPendingPhotos error: " + e.getMessage());
            }
            JSObject ret = new JSObject();
            ret.put("flushed", sent);
            call.resolve(ret);
        });
    }

    private File getPendingDir() {
        File dir = new File(getContext().getCacheDir(), "pending_ptp");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    private byte[] readFileBytes(File f) {
        try (FileInputStream fis = new FileInputStream(f); ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = fis.read(buf)) > 0) bos.write(buf, 0, n);
            return bos.toByteArray();
        } catch (Exception e) {
            return null;
        }
    }

    private void emitPhotoSafely(String filename, byte[] bytes) {
        if (bytes == null || bytes.length == 0) return;
        String safeName = (filename != null && !filename.trim().isEmpty())
                ? filename.replaceAll("[^a-zA-Z0-9._-]", "_")
                : ("IMG_" + System.currentTimeMillis() + ".jpg");
        String ptpId = "ptp_" + System.currentTimeMillis() + "_" + Math.abs(safeName.hashCode());
        // Simpan ke cache sementara agar tidak hilang jika WebView sempat tertidur saat layar mati
        try {
            File out = new File(getPendingDir(), ptpId + "__" + safeName);
            try (FileOutputStream fos = new FileOutputStream(out)) {
                fos.write(bytes);
            }
        } catch (Exception e) {
            Log.w(TAG, "Gagal menulis cache pending photo: " + e.getMessage());
        }

        String b64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
        JSObject photoEvent = new JSObject();
        photoEvent.put("ptpId", ptpId);
        photoEvent.put("filename", safeName);
        photoEvent.put("mimeType", "image/jpeg");
        photoEvent.put("sizeBytes", bytes.length);
        photoEvent.put("base64", b64);
        notifyListeners("onPhotoReceived", photoEvent);
    }

    private UsbDevice findConnectedCamera() {
        HashMap<String, UsbDevice> devices = usbManager.getDeviceList();
        for (UsbDevice dev : devices.values()) {
            if (isSupportedCamera(dev)) return dev;
        }
        return null;
    }

    private boolean hasPtpInterface(UsbDevice device) {
        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface intf = device.getInterface(i);
            if (intf.getInterfaceClass() == UsbConstants.USB_CLASS_STILL_IMAGE) return true;
        }
        return false;
    }

    private boolean isMassStorageOnly(UsbDevice device) {
        boolean hasMsc = false;
        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface intf = device.getInterface(i);
            if (intf.getInterfaceClass() == UsbConstants.USB_CLASS_STILL_IMAGE) return false;
            if (intf.getInterfaceClass() == UsbConstants.USB_CLASS_MASS_STORAGE) hasMsc = true;
        }
        return hasMsc;
    }

    private boolean isSupportedCamera(UsbDevice device) {
        return hasPtpInterface(device) || CAMERA_VENDORS.contains(device.getVendorId());
    }

    private void requestOrOpenCamera(UsbDevice device, PluginCall call) {
        if (isMonitoring.get() || isConnecting.get()) {
            if (call != null) {
                JSObject ret = new JSObject();
                ret.put("connected", isMonitoring.get());
                ret.put("connecting", isConnecting.get());
                ret.put("model", sActiveModelName != null ? sActiveModelName : "");
                call.resolve(ret);
            }
            return;
        }
        if (usbManager.hasPermission(device)) {
            openAndMonitorCamera(device, call);
        } else {
            pendingConnectCall = call;
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                    ? PendingIntent.FLAG_MUTABLE
                    : 0;
            Intent permIntent = new Intent(ACTION_USB_PERMISSION);
            permIntent.setPackage(getContext().getPackageName());
            PendingIntent pi = PendingIntent.getBroadcast(getContext(), 0, permIntent, flags);
            usbManager.requestPermission(device, pi);
        }
    }

    private void openAndMonitorCamera(final UsbDevice device, final PluginCall call) {
        if (!isConnecting.compareAndSet(false, true)) {
            return;
        }
        closeCamera();
        if (isMassStorageOnly(device)) {
            isConnecting.set(false);
            if (call != null) {
                JSObject ret = new JSObject();
                ret.put("connected", false);
                ret.put("message", "Kamera terdeteksi dalam mode Mass Storage. Ubah USB Connection kamera ke PC Remote atau MTP.");
                call.resolve(ret);
            }
            return;
        }

        transferExecutor.execute(() -> {
            try {
            // Untuk Sony Alpha (mis. A7 III), coba handshake SDIO PC Remote dulu
            if (device.getVendorId() == VENDOR_SONY) {
                if (tryOpenSonySdioPcRemote(device, call)) {
                    return;
                }
            }

            // Fallback standar MtpDevice (Canon, Nikon, Fujifilm, atau Sony mode MTP)
            UsbDeviceConnection conn = usbManager.openDevice(device);
            if (conn == null) {
                if (call != null) call.reject("Gagal membuka koneksi USB kamera.");
                return;
            }
            MtpDevice mtp = new MtpDevice(device);
            if (!mtp.open(conn)) {
                conn.close();
                if (call != null) {
                    JSObject ret = new JSObject();
                    ret.put("connected", false);
                    ret.put("message", "Kamera menolak sesi PTP/MTP. Pada Sony A7 III: matikan Ctrl w/ Smartphone & USB Power Supply, lalu atur USB Connection ke PC Remote (untuk foto real-time) atau MTP.");
                    call.resolve(ret);
                }
                return;
            }

            activeConnection = conn;
            activeMtpDevice = mtp;
            sDiagMode = "MTP";
            if (device.getVendorId() != VENDOR_SONY) {
                sDiagLastErr = "-";
            }
            emitDiag(true);

            String modelName = device.getProductName();
            MtpDeviceInfo info = mtp.getDeviceInfo();
            if (info != null && info.getModel() != null && !info.getModel().isEmpty()) {
                modelName = info.getManufacturer() + " " + info.getModel();
            }
            if (modelName == null || modelName.trim().isEmpty()) modelName = "Kamera USB PTP";

            sKeepAliveLocked = true;
            sActiveModelName = modelName.trim();
            CameraKeepAliveService.start(getContext(), sActiveModelName);
            JSObject payload = new JSObject();
            payload.put("connected", true);
            payload.put("locked", true);
            payload.put("model", sActiveModelName);
            payload.put("mode", "MTP/PTP");
            notifyListeners("onCameraConnected", payload);
            if (call != null) call.resolve(payload);

            startZeroDelayEventLoop(mtp);
            } finally {
                isConnecting.set(false);
            }
        });
    }

    // =========================================================================
    // SONY ALPHA SDIO PC REMOTE (USB-C / PTP VENDOR HANDSHAKE)
    // =========================================================================
    private boolean tryOpenSonySdioPcRemote(UsbDevice device, PluginCall call) {
        UsbInterface ptpIntf = null;
        UsbEndpoint epOut = null, epIn = null, epInt = null;
        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface intf = device.getInterface(i);
            if (intf.getInterfaceClass() == UsbConstants.USB_CLASS_STILL_IMAGE) {
                ptpIntf = intf;
                for (int j = 0; j < intf.getEndpointCount(); j++) {
                    UsbEndpoint ep = intf.getEndpoint(j);
                    if (ep.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK) {
                        if (ep.getDirection() == UsbConstants.USB_DIR_OUT) epOut = ep;
                        else epIn = ep;
                    } else if (ep.getType() == UsbConstants.USB_ENDPOINT_XFER_INT
                            && ep.getDirection() == UsbConstants.USB_DIR_IN) {
                        epInt = ep;
                    }
                }
                break;
            }
        }
        if (ptpIntf == null || epOut == null || epIn == null) {
            sDiagLastErr = "sdio:noEp";
            return false;
        }

        UsbDeviceConnection conn = usbManager.openDevice(device);
        if (conn == null) return false;
        if (!conn.claimInterface(ptpIntf, true)) {
            sDiagLastErr = "sdio:claimFail";
            conn.close();
            return false;
        }

        // Handshake bersih Sony A7 III (tanpa setInterface / CLEAR_HALT yang bikin LCD tertahan 'Connecting...')
        sonyTxId = 1;
        try {
            // 1. OpenSession(1) langsung (aman karena sudah dijaga AtomicBoolean isConnecting)
            PtpResult rOpen = ptpCommand(conn, epOut, epIn, PTP_OC_OPEN_SESSION, new int[]{1}, 3000);
            if (rOpen.responseCode != PTP_RC_OK && rOpen.responseCode != PTP_RC_SESSION_ALREADY_OPEN) {
                sDiagLastErr = "sdio:open=0x" + Integer.toHexString(rOpen.responseCode);
                conn.releaseInterface(ptpIntf);
                conn.close();
                return false;
            }

            // 2. Sony SDIO_Connect Phase 1 & Phase 2
            PtpResult r1 = ptpCommand(conn, epOut, epIn, SONY_OC_SDIO_CONNECT, new int[]{1, 0, 0}, 3000);
            if (r1.responseCode != PTP_RC_OK) {
                // Kemungkinan Sony sedang mode MTP (bukan PC Remote) -> fallback ke MtpDevice
                sDiagLastErr = "sdio:r1=0x" + Integer.toHexString(r1.responseCode);
                try { ptpCommand(conn, epOut, epIn, PTP_OC_CLOSE_SESSION, new int[]{}, 1000); } catch (Exception ignored) {}
                conn.releaseInterface(ptpIntf);
                conn.close();
                return false;
            }
            PtpResult r2 = ptpCommand(conn, epOut, epIn, SONY_OC_SDIO_CONNECT, new int[]{2, 0, 0}, 3000);
            if (r2.responseCode != PTP_RC_OK) {
                sDiagLastErr = "sdio:r2=0x" + Integer.toHexString(r2.responseCode);
                try { ptpCommand(conn, epOut, epIn, PTP_OC_CLOSE_SESSION, new int[]{}, 1000); } catch (Exception ignored) {}
                conn.releaseInterface(ptpIntf);
                conn.close();
                return false;
            }

            // 3. Sony SDIO_GetExtDeviceInfo (protocol version 200 / 0x00C8 untuk A7 III; jangan batalkan handshake bila gagal)
            try {
                ptpCommand(conn, epOut, epIn, SONY_OC_SDIO_GET_EXT_DEVICE_INFO, new int[]{0x00C8}, 3000);
            } catch (Exception eExt) {
                Log.w(TAG, "SDIO_GetExtDeviceInfo warning: " + eExt.getMessage());
            }

            // 4. Sony SDIO_Connect Phase 3 (siap menerima event foto PC Remote)
            PtpResult r3 = ptpCommand(conn, epOut, epIn, SONY_OC_SDIO_CONNECT, new int[]{3, 0, 0}, 3000);
            if (r3.responseCode != PTP_RC_OK) {
                sDiagLastErr = "sdio:r3=0x" + Integer.toHexString(r3.responseCode);
                try { ptpCommand(conn, epOut, epIn, PTP_OC_CLOSE_SESSION, new int[]{}, 1000); } catch (Exception ignored) {}
                conn.releaseInterface(ptpIntf);
                conn.close();
                return false;
            }

            // 5. Set Still Image Save Dest = PC + Camera (0x0011) agar foto juga tersimpan di SD Card kamera
            try {
                byte[] saveDestVal = new byte[]{
                    (byte) (SONY_SAVE_DEST_PC_AND_CAMERA & 0xFF),
                    (byte) ((SONY_SAVE_DEST_PC_AND_CAMERA >> 8) & 0xFF)
                };
                ptpCommandWithData(conn, epOut, epIn, SONY_OC_SDIO_SET_EXT_DEVICE_PROP_VALUE, new int[]{SONY_DPC_STILL_IMAGE_SAVE_DEST}, saveDestVal, 2000);
            } catch (Exception e) {
                Log.w(TAG, "Tidak bisa mengubah Save Dest via SDIO (atur PC+Camera di menu kamera): " + e.getMessage());
            }

            activeConnection = conn;
            activeSonyInterface = ptpIntf;
            sonyEpOut = epOut;
            sonyEpIn = epIn;
            sonyEpInt = epInt;
            isSonySdioActive.set(true);
            sDiagMode = "SDIO"; sDiagEvents = 0; sDiagPolls = 0; sDiagD215 = "-"; sDiagFetchTry = 0; sDiagFetchOk = 0; sDiagLastCode = "-"; sDiagLastErr = "-";
            emitDiag(true);
            isMonitoring.set(true);

            String modelName = device.getProductName();
            if (modelName == null || modelName.trim().isEmpty()) modelName = "Sony Alpha (PC Remote)";

            sKeepAliveLocked = true;
            sActiveModelName = modelName.trim();
            CameraKeepAliveService.start(getContext(), sActiveModelName);
            JSObject payload = new JSObject();
            payload.put("connected", true);
            payload.put("locked", true);
            payload.put("model", sActiveModelName);
            payload.put("mode", "Sony SDIO PC Remote");
            notifyListeners("onCameraConnected", payload);
            if (call != null) call.resolve(payload);

            startSonySdioEventLoop(conn, epOut, epIn, epInt);
            return true;
        } catch (Exception e) {
            sDiagLastErr = "sdio:ex:" + (e.getMessage() != null ? e.getMessage() : "err");
            Log.w(TAG, "Sony SDIO PC Remote handshake gagal, fallback MTP: " + e.getMessage());
            try { conn.releaseInterface(ptpIntf); } catch (Exception ignored) {}
            try { conn.close(); } catch (Exception ignored) {}
            return false;
        }
    }

    private void startSonySdioEventLoop(final UsbDeviceConnection conn, final UsbEndpoint epOut, final UsbEndpoint epIn, final UsbEndpoint epInt) {
        Thread sonyThread = new Thread(() -> {
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_URGENT_DISPLAY);
            byte[] intBuf = new byte[Math.max(epInt != null ? epInt.getMaxPacketSize() : 64, 64)];
            int consecutiveErrors = 0;

            while (isMonitoring.get() && isSonySdioActive.get() && activeConnection == conn) {
                try {
                    boolean objectReady = false;
                    int targetHandle = SONY_OBJ_HANDLE_RAM;

                    // 1. Cek Interrupt-IN endpoint untuk event Sony 0xC201 atau PTP 0x4002
                    if (epInt != null) {
                        int n = conn.bulkTransfer(epInt, intBuf, intBuf.length, 15);
                        if (n >= 12) {
                            ByteBuffer bb = ByteBuffer.wrap(intBuf, 0, n).order(ByteOrder.LITTLE_ENDIAN);
                            int len = bb.getInt();
                            int type = bb.getShort() & 0xFFFF;
                            int code = bb.getShort() & 0xFFFF;
                            bb.getInt(); // txId
                            if (type == PTP_CONTAINER_EVENT && (code == SONY_EVENT_OBJECT_ADDED || code == PTP_EVENT_OBJECT_ADDED)) {
                                objectReady = true;
                                sDiagEvents++;
                                sDiagLastCode = "evt:0x" + Integer.toHexString(code);
                                emitDiag(true);
                                if (len >= 16 && n >= 16) {
                                    targetHandle = bb.getInt();
                                }
                            }
                            consecutiveErrors = 0;
                        }
                    } else {
                        Thread.sleep(15);
                    }

                    // 2. Fallback polling SDIO_GetAllExtDevicePropInfo (0x9209) + cek properti 0xD215 (ObjectInMemory)
                    // Sony A7 III sering menandakan foto siap di RAM (0xFFFFC001) lewat 0xD215 tanpa event interrupt
                    if (!objectReady) {
                        synchronized (conn) {
                            PtpResult propRes = ptpCommand(conn, epOut, epIn, SONY_OC_SDIO_GET_ALL_EXT_DEVICE_PROP_INFO, new int[]{}, 250);
                            if (propRes.responseCode == PTP_RC_OK) {
                                consecutiveErrors = 0;
                                sDiagPolls++; emitDiag(false);
                                if (isSonyObjectInMemoryReady(propRes.data)) {
                                    objectReady = true;
                                    targetHandle = SONY_OBJ_HANDLE_RAM;
                                }
                            }
                        }
                    }

                    if (objectReady) {
                        fetchSonyObject(conn, epOut, epIn, targetHandle);
                    }
                } catch (Exception e) {
                    consecutiveErrors++;
                    Log.w(TAG, "Sony SDIO loop error (" + consecutiveErrors + "): " + e.getMessage());
                    if (consecutiveErrors >= 5) {
                        if (isMonitoring.get()) {
                            closeCamera();
                            notifyListeners("onCameraDisconnected", new JSObject());
                        }
                        break;
                    }
                    try { Thread.sleep(80); } catch (InterruptedException ignored) { break; }
                }
            }
        }, "LensaLink-Sony-SDIO");
        sonyThread.setPriority(Thread.MAX_PRIORITY);
        sonyThread.start();
    }

    /**
     * Cek properti Sony SDIO 0xD215 (ObjectInMemory, UINT16 = 0x0004) di dataset 0x9209.
     * Bit 0x8000 (nilai >= 0x8000) menandakan ada foto siap diambil dari handle RAM 0xFFFFC001.
     */
    private boolean isSonyObjectInMemoryReady(byte[] data) {
        if (data == null || data.length < 10) return false;
        try {
            // Cari pola little-endian: propCode 0xD215 (0x15, 0xD2) + dataType UINT16 (0x04, 0x00)
            for (int i = 0; i <= data.length - 10; i++) {
                if ((data[i] & 0xFF) == 0x15
                        && (data[i + 1] & 0xFF) == 0xD2
                        && (data[i + 2] & 0xFF) == 0x04
                        && (data[i + 3] & 0xFF) == 0x00) {
                    int currentVal = (data[i + 8] & 0xFF) | ((data[i + 9] & 0xFF) << 8);
                    sDiagD215 = "0x" + Integer.toHexString(currentVal);
                    return (currentVal & 0x8000) != 0;
                }
            }
        } catch (Exception ignored) {}
        return false;
    }

    private void fetchSonyObject(UsbDeviceConnection conn, UsbEndpoint epOut, UsbEndpoint epIn, int handle) {
        synchronized (conn) {
            try {
                sDiagFetchTry++; emitDiag(true);
                String filename = null;
                boolean isJpegFormat = false;
                PtpResult infoRes = ptpCommand(conn, epOut, epIn, PTP_OC_GET_OBJECT_INFO, new int[]{handle}, 600);
                sDiagLastCode = "i:0x" + Integer.toHexString(infoRes.responseCode);
                if (infoRes.responseCode == PTP_RC_OK && infoRes.data != null && infoRes.data.length >= 6) {
                    int objFormat = (infoRes.data[4] & 0xFF) | ((infoRes.data[5] & 0xFF) << 8);
                    if (objFormat == 0x3801) isJpegFormat = true; // EXIF/JPEG
                    filename = parsePtpObjectInfoFilename(infoRes.data);
                } else if (handle != SONY_OBJ_HANDLE_RAM) {
                    return;
                }

                if (filename == null || filename.isEmpty()) {
                    filename = "SONY_" + System.currentTimeMillis() + ".jpg";
                }
                String lower = filename.toLowerCase();
                // Lewati file RAW/video agar antrean RAM tidak macet
                if (!isJpegFormat && (lower.endsWith(".arw") || lower.endsWith(".mp4") || lower.endsWith(".mov"))) {
                    return;
                }

                PtpResult objRes = ptpCommand(conn, epOut, epIn, PTP_OC_GET_OBJECT, new int[]{handle}, 8000);
                sDiagLastCode = "o:0x" + Integer.toHexString(objRes.responseCode) + "/" + (objRes.data != null ? objRes.data.length : 0);
                if (objRes.responseCode != PTP_RC_OK || objRes.data == null || objRes.data.length < 4) {
                    emitDiag(true);
                    return;
                }
                // Verifikasi header JPEG (FF D8) supaya foto non-JPEG tidak merusak preview
                if ((objRes.data[0] & 0xFF) != 0xFF || (objRes.data[1] & 0xFF) != 0xD8) {
                    sDiagLastErr = "nonJPEG"; emitDiag(true);
                    return;
                }
                if (!(lower.endsWith(".jpg") || lower.endsWith(".jpeg"))) {
                    filename = filename + ".jpg";
                }

                sDiagFetchOk++; sDiagLastErr = "-"; emitDiag(true);
                final String finalFilename = filename;
                final byte[] finalBytes = objRes.data;
                new Thread(() -> emitPhotoSafely(finalFilename, finalBytes), "LensaLink-Emit").start();
            } catch (Exception e) {
                sDiagLastErr = e.getMessage() != null ? e.getMessage() : "err"; emitDiag(true);
                Log.e(TAG, "Gagal menarik foto dari Sony SDIO PC Remote", e);
            }
        }
    }

    private String parsePtpObjectInfoFilename(byte[] data) {
        if (data == null || data.length < 56) return null;
        try {
            // Offset Filename PTP ObjectInfo = 52 bytes fixed header -> uint8 numChars -> UTF-16LE chars
            int offset = 52;
            int numChars = data[offset] & 0xFF;
            if (numChars <= 1) return null;
            int strBytes = (numChars - 1) * 2; // exclude null terminator
            if (offset + 1 + strBytes > data.length) return null;
            return new String(data, offset + 1, strBytes, "UTF-16LE");
        } catch (Exception e) {
            return null;
        }
    }

    private static class PtpResult {
        int responseCode = 0;
        byte[] data = new byte[0];
    }

    private PtpResult ptpCommand(UsbDeviceConnection conn, UsbEndpoint epOut, UsbEndpoint epIn, int opCode, int[] params, int timeoutMs) throws IOException {
        int txId = sonyTxId++;
        int paramCount = (params != null) ? params.length : 0;
        int cmdLen = 12 + (paramCount * 4);
        ByteBuffer cmd = ByteBuffer.allocate(cmdLen).order(ByteOrder.LITTLE_ENDIAN);
        cmd.putInt(cmdLen);
        cmd.putShort((short) PTP_CONTAINER_COMMAND);
        cmd.putShort((short) opCode);
        cmd.putInt(txId);
        for (int i = 0; i < paramCount; i++) {
            cmd.putInt(params[i]);
        }

        byte[] cmdBytes = cmd.array();
        int sent = conn.bulkTransfer(epOut, cmdBytes, cmdBytes.length, timeoutMs);
        if (sent != cmdBytes.length) {
            throw new IOException("PTP bulk OUT gagal (sent=" + sent + "/" + cmdBytes.length + ", ep=0x" + Integer.toHexString(epOut.getAddress()) + ") opcode 0x" + Integer.toHexString(opCode));
        }

        PtpResult result = new PtpResult();
        byte[] directData = null;
        ByteArrayOutputStream dataStream = null;
        byte[] readBuf = new byte[131072];

        while (true) {
            int n = conn.bulkTransfer(epIn, readBuf, readBuf.length, timeoutMs);
            if (n < 12) {
                throw new IOException("PTP bulk IN timeout/pendek: " + n);
            }
            ByteBuffer hdr = ByteBuffer.wrap(readBuf, 0, 12).order(ByteOrder.LITTLE_ENDIAN);
            int totalLen = hdr.getInt();
            int type = hdr.getShort() & 0xFFFF;
            int code = hdr.getShort() & 0xFFFF;
            hdr.getInt(); // txId

            if (type == PTP_CONTAINER_DATA) {
                int payloadLen = totalLen - 12;
                int firstChunk = n - 12;
                if (payloadLen > 0 && payloadLen <= 64 * 1024 * 1024 && directData == null && dataStream == null) {
                    directData = new byte[payloadLen];
                    int copyLen = Math.min(firstChunk, payloadLen);
                    if (copyLen > 0) System.arraycopy(readBuf, 12, directData, 0, copyLen);
                    int offset = copyLen;
                    int remaining = totalLen - n;
                    while (remaining > 0) {
                        int want = Math.min(readBuf.length, remaining);
                        int r = conn.bulkTransfer(epIn, readBuf, want, timeoutMs);
                        if (r <= 0) throw new IOException("PTP data read terputus.");
                        int toCopy = Math.min(r, payloadLen - offset);
                        if (toCopy > 0) {
                            System.arraycopy(readBuf, 0, directData, offset, toCopy);
                            offset += toCopy;
                        }
                        remaining -= r;
                    }
                } else {
                    if (dataStream == null) {
                        dataStream = new ByteArrayOutputStream(Math.max(payloadLen, 4096));
                    }
                    if (firstChunk > 0) dataStream.write(readBuf, 12, firstChunk);
                    int remaining = totalLen - n;
                    while (remaining > 0) {
                        int r = conn.bulkTransfer(epIn, readBuf, Math.min(readBuf.length, remaining), timeoutMs);
                        if (r <= 0) throw new IOException("PTP data read terputus.");
                        dataStream.write(readBuf, 0, r);
                        remaining -= r;
                    }
                }
            } else if (type == PTP_CONTAINER_RESPONSE) {
                result.responseCode = code;
                if (directData != null) {
                    result.data = directData;
                } else if (dataStream != null) {
                    result.data = dataStream.toByteArray();
                } else {
                    result.data = new byte[0];
                }
                return result;
            } else {
                throw new IOException("Tipe container PTP tidak terduga: " + type);
            }
        }
    }

    private PtpResult ptpCommandWithData(UsbDeviceConnection conn, UsbEndpoint epOut, UsbEndpoint epIn, int opCode, int[] params, byte[] outData, int timeoutMs) throws IOException {
        int txId = sonyTxId++;
        int paramCount = (params != null) ? params.length : 0;
        int cmdLen = 12 + (paramCount * 4);
        ByteBuffer cmd = ByteBuffer.allocate(cmdLen).order(ByteOrder.LITTLE_ENDIAN);
        cmd.putInt(cmdLen);
        cmd.putShort((short) PTP_CONTAINER_COMMAND);
        cmd.putShort((short) opCode);
        cmd.putInt(txId);
        for (int i = 0; i < paramCount; i++) {
            cmd.putInt(params[i]);
        }
        byte[] cmdBytes = cmd.array();
        if (conn.bulkTransfer(epOut, cmdBytes, cmdBytes.length, timeoutMs) != cmdBytes.length) {
            throw new IOException("PTP cmd OUT gagal: 0x" + Integer.toHexString(opCode));
        }

        int dataLen = 12 + outData.length;
        ByteBuffer dataPkt = ByteBuffer.allocate(dataLen).order(ByteOrder.LITTLE_ENDIAN);
        dataPkt.putInt(dataLen);
        dataPkt.putShort((short) PTP_CONTAINER_DATA);
        dataPkt.putShort((short) opCode);
        dataPkt.putInt(txId);
        dataPkt.put(outData);
        byte[] dataBytes = dataPkt.array();
        if (conn.bulkTransfer(epOut, dataBytes, dataBytes.length, timeoutMs) != dataBytes.length) {
            throw new IOException("PTP data OUT gagal: 0x" + Integer.toHexString(opCode));
        }

        PtpResult result = new PtpResult();
        byte[] readBuf = new byte[512];
        int n = conn.bulkTransfer(epIn, readBuf, readBuf.length, timeoutMs);
        if (n < 12) {
            throw new IOException("PTP resp IN timeout: " + n);
        }
        ByteBuffer hdr = ByteBuffer.wrap(readBuf, 0, 12).order(ByteOrder.LITTLE_ENDIAN);
        hdr.getInt(); // len
        hdr.getShort(); // type
        result.responseCode = hdr.getShort() & 0xFFFF;
        return result;
    }

    // =========================================================================
    // STANDARD MTP/PTP LOOP (CANON, NIKON, FUJIFILM, SONY MODE MTP)
    // =========================================================================
    private void startZeroDelayEventLoop(final MtpDevice mtp) {
        isMonitoring.set(true);
        eventCancelSignal = new CancellationSignal();

        Thread eventThread = new Thread(() -> {
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_URGENT_DISPLAY);
            while (isMonitoring.get() && activeMtpDevice == mtp) {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                        MtpEvent event = mtp.readEvent(eventCancelSignal);
                        if (event != null && event.getEventCode() == MtpEvent.EVENT_OBJECT_ADDED) {
                            final int objectHandle = event.getObjectHandle();
                            transferExecutor.execute(() -> fetchAndEmitPhotoInstant(mtp, objectHandle));
                        }
                    }
                } catch (IOException e) {
                    if (isMonitoring.get()) {
                        Log.w(TAG, "USB PTP event stream ended: " + e.getMessage());
                        closeCamera();
                        notifyListeners("onCameraDisconnected", new JSObject());
                    }
                    break;
                } catch (Exception ex) {
                    Log.e(TAG, "PTP event error", ex);
                }
            }
        }, "LensaLink-PTP-ZeroDelay");
        eventThread.setPriority(Thread.MAX_PRIORITY);
        eventThread.start();
    }

    private void fetchAndEmitPhotoInstant(MtpDevice mtp, int handle) {
        try {
            MtpObjectInfo objInfo = mtp.getObjectInfo(handle);
            if (objInfo == null) return;
            int format = objInfo.getFormat();
            String name = objInfo.getName() != null ? objInfo.getName() : ("IMG_" + System.currentTimeMillis() + ".jpg");
            String lower = name.toLowerCase();

            boolean isJpeg = (format == MtpConstants.FORMAT_EXIF_JPEG || format == MtpConstants.FORMAT_JFIF
                    || lower.endsWith(".jpg") || lower.endsWith(".jpeg"));
            if (!isJpeg) return;

            int size = objInfo.getCompressedSize();
            if (size <= 0) return;

            byte[] bytes = mtp.getObject(handle, size);
            if (bytes == null || bytes.length == 0) return;

            emitPhotoSafely(name, bytes);
        } catch (Exception e) {
            Log.e(TAG, "Gagal menarik foto dari kamera PTP", e);
        }
    }


    @PluginMethod
    public void capturePhoto(PluginCall call) {
        if (!isSonySdioActive.get() || activeConnection == null || sonyEpOut == null || sonyEpIn == null) {
            call.reject("Kamera USB belum siap untuk shutter jarak jauh.");
            return;
        }
        transferExecutor.execute(() -> {
            final byte[] press = new byte[]{0x02, 0x00};
            final byte[] release = new byte[]{0x01, 0x00};
            boolean pressedAny = false;
            try {
                pressedAny = true;
                synchronized (activeConnection) {
                    // Half-press S1 (autofokus singkat 100ms)
                    ptpCommandWithData(activeConnection, sonyEpOut, sonyEpIn,
                            SONY_OC_SDIO_CONTROL_DEVICE, new int[]{SONY_DPC_SHUTTER_HALF}, press, 2000);
                }
                Thread.sleep(100);
                synchronized (activeConnection) {
                    // Full-press S2 (jepret 80ms)
                    ptpCommandWithData(activeConnection, sonyEpOut, sonyEpIn,
                            SONY_OC_SDIO_CONTROL_DEVICE, new int[]{SONY_DPC_SHUTTER_FULL}, press, 2500);
                }
                Thread.sleep(80);
                JSObject ret = new JSObject();
                ret.put("triggered", true);
                call.resolve(ret);
            } catch (Exception e) {
                Log.e(TAG, "Gagal memicu shutter USB", e);
                call.reject("Gagal memicu shutter kamera USB: " + e.getMessage());
            } finally {
                // Pastikan S2 lalu S1 selalu dilepas agar kamera tidak nyangkut half-press
                if (pressedAny && activeConnection != null && sonyEpOut != null && sonyEpIn != null) {
                    try {
                        synchronized (activeConnection) {
                            try {
                                ptpCommandWithData(activeConnection, sonyEpOut, sonyEpIn,
                                        SONY_OC_SDIO_CONTROL_DEVICE, new int[]{SONY_DPC_SHUTTER_FULL}, release, 1500);
                            } catch (Exception ignored) {}
                            try {
                                ptpCommandWithData(activeConnection, sonyEpOut, sonyEpIn,
                                        SONY_OC_SDIO_CONTROL_DEVICE, new int[]{SONY_DPC_SHUTTER_HALF}, release, 1500);
                            } catch (Exception ignored) {}
                        }
                    } catch (Exception ignored) {}
                }
            }
        });
    }

    private void closeCamera() {
        isMonitoring.set(false);
        boolean wasSony = isSonySdioActive.getAndSet(false);

        if (eventCancelSignal != null) {
            try { eventCancelSignal.cancel(); } catch (Exception ignored) {}
            eventCancelSignal = null;
        }
        if (wasSony && activeConnection != null && sonyEpOut != null && sonyEpIn != null) {
            try {
                synchronized (activeConnection) {
                    ptpCommand(activeConnection, sonyEpOut, sonyEpIn, PTP_OC_CLOSE_SESSION, new int[]{}, 1000);
                }
            } catch (Exception ignored) {}
        }
        if (activeSonyInterface != null && activeConnection != null) {
            try { activeConnection.releaseInterface(activeSonyInterface); } catch (Exception ignored) {}
            activeSonyInterface = null;
        }
        if (activeMtpDevice != null) {
            try { activeMtpDevice.close(); } catch (Exception ignored) {}
            activeMtpDevice = null;
        }
        if (activeConnection != null) {
            try { activeConnection.close(); } catch (Exception ignored) {}
            activeConnection = null;
        }
        sonyEpOut = null;
        sonyEpIn = null;
        sonyEpInt = null;
    }


    // =========================================================================
    // EMBEDDED LIVE TV HTTP SERVER (PORT 8080, LOCAL WI-FI / HOTSPOT)
    // =========================================================================
    private static final int DEFAULT_TV_PORT = 8080;
    private static volatile ServerSocket sTvServerSocket = null;
    private static volatile Thread sTvServerThread = null;
    private static volatile boolean sTvServerRunning = false;
    private static volatile int sTvServerPort = DEFAULT_TV_PORT;

    private static volatile byte[] sTvPhotoBytes = null;
    private static volatile String sTvPhotoMime = "image/jpeg";
    private static volatile String sTvPhotoId = "";
    private static volatile String sTvPhotoName = "";
    private static volatile String sTvProjectName = "LensaLink Pro";
    private static volatile String sTvFolderUrl = "";
    private static volatile byte[] sTvQrBytes = null;
    private static volatile byte[] sTvLogoBytes = null;

    private static byte[] decodeDataUrl(String raw) {
        if (raw == null || raw.isEmpty()) return null;
        try {
            int comma = raw.indexOf(',');
            String b64 = (comma >= 0) ? raw.substring(comma + 1) : raw;
            return Base64.decode(b64, Base64.DEFAULT);
        } catch (Exception e) {
            return null;
        }
    }

    private static String detectMimeFromDataUrl(String raw) {
        if (raw == null) return "image/jpeg";
        if (raw.startsWith("data:image/png")) return "image/png";
        if (raw.startsWith("data:image/webp")) return "image/webp";
        return "image/jpeg";
    }

    private static String jsonEscape(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r");
    }

    private static boolean isPrivateLanIp(String ip) {
        if (ip == null || ip.isEmpty()) return false;
        if (ip.startsWith("192.168.") || ip.startsWith("10.")) return true;
        if (ip.startsWith("172.")) {
            String[] parts = ip.split("\\.");
            if (parts.length >= 2) {
                try {
                    int second = Integer.parseInt(parts[1]);
                    return second >= 16 && second <= 31;
                } catch (Exception ignored) {}
            }
        }
        return false;
    }

    private static String findLocalIpAddress() {
        String preferredLan = null;
        String otherLan = null;
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            for (NetworkInterface nif : Collections.list(ifaces)) {
                if (!nif.isUp() || nif.isLoopback()) continue;
                String name = nif.getName() != null ? nif.getName().toLowerCase() : "";
                // Abaikan antarmuka seluler / VPN / virtual agar tidak menampilkan IP yang tak bisa diakses TV
                if (name.startsWith("rmnet") || name.startsWith("ccmni") || name.startsWith("pdp")
                        || name.startsWith("wwan") || name.startsWith("tun") || name.startsWith("ppp")
                        || name.startsWith("dummy") || name.startsWith("v4-") || name.startsWith("ip_vti")
                        || name.startsWith("sit") || name.startsWith("lo")) {
                    continue;
                }
                boolean preferred = name.startsWith("wlan") || name.startsWith("ap")
                        || name.startsWith("swlan") || name.startsWith("softap")
                        || name.startsWith("tether") || name.startsWith("rndis")
                        || name.startsWith("eth") || name.startsWith("bridge");
                for (InetAddress addr : Collections.list(nif.getInetAddresses())) {
                    if (addr.isLoopbackAddress() || !(addr instanceof Inet4Address)) continue;
                    String ip = addr.getHostAddress();
                    if (ip == null || ip.startsWith("169.254.") || ip.startsWith("127.")) continue;
                    if (preferred && isPrivateLanIp(ip)) {
                        if (preferredLan == null) preferredLan = ip;
                    } else if (preferred && preferredLan == null) {
                        preferredLan = ip;
                    } else if (isPrivateLanIp(ip) && otherLan == null) {
                        otherLan = ip;
                    }
                }
            }
        } catch (Exception ignored) {}
        if (preferredLan != null) return preferredLan;
        return otherLan != null ? otherLan : "";
    }

    private static volatile File sTvGalleryDir = null;

    private static class TvGalleryItem {
        final String id;
        final String name;
        final String project;
        final String mime;
        final String fileName;
        final long ts;
        TvGalleryItem(String id, String name, String project, String mime, String fileName, long ts) {
            this.id = id;
            this.name = name;
            this.project = project;
            this.mime = mime;
            this.fileName = fileName;
            this.ts = ts;
        }
    }
    private static final List<TvGalleryItem> sTvGallery = new ArrayList<>();

    private File ensureTvGalleryDir() {
        if (sTvGalleryDir == null) {
            File dir = new File(getContext().getFilesDir(), "tv_gallery");
            if (!dir.exists()) dir.mkdirs();
            sTvGalleryDir = dir;
        } else if (!sTvGalleryDir.exists()) {
            sTvGalleryDir.mkdirs();
        }
        return sTvGalleryDir;
    }

    private static String makeSafeTvFileName(String id, String mime) {
        String ext = (mime != null && mime.toLowerCase().contains("png")) ? ".png" : ".jpg";
        String safe = (id == null ? "img" : id).replaceAll("[^a-zA-Z0-9_-]", "_");
        if (safe.length() > 64) safe = safe.substring(0, 64);
        int hash = id == null ? 0 : Math.abs(id.hashCode());
        return safe + "_" + hash + ext;
    }

    private void pushTvPhotoToGallery(String id, String name, String project, String mime, byte[] bytes, long ts) {
        if (bytes == null || bytes.length == 0 || id == null || id.isEmpty()) return;
        String safeMime = (mime != null && !mime.isEmpty()) ? mime : "image/jpeg";
        String fileName = makeSafeTvFileName(id, safeMime);
        try {
            File dir = ensureTvGalleryDir();
            File outFile = new File(dir, fileName);
            FileOutputStream fos = new FileOutputStream(outFile);
            fos.write(bytes);
            fos.flush();
            fos.close();
        } catch (Exception e) {
            Log.w(TAG, "Gagal menyimpan foto galeri TV ke disk", e);
            return;
        }
        long itemTs = ts > 0 ? ts : System.currentTimeMillis();
        synchronized (sTvGallery) {
            for (int i = 0; i < sTvGallery.size(); i++) {
                if (id.equals(sTvGallery.get(i).id)) {
                    sTvGallery.remove(i);
                    break;
                }
            }
            TvGalleryItem item = new TvGalleryItem(
                    id,
                    name != null ? name : "",
                    project != null ? project : "",
                    safeMime,
                    fileName,
                    itemTs
            );
            int insertAt = 0;
            while (insertAt < sTvGallery.size() && sTvGallery.get(insertAt).ts > itemTs) {
                insertAt++;
            }
            sTvGallery.add(insertAt, item);
        }
    }

    private void removeTvPhotoFromGallery(String id) {
        if (id == null || id.isEmpty()) return;
        String removedFile = null;
        synchronized (sTvGallery) {
            for (int i = 0; i < sTvGallery.size(); i++) {
                if (id.equals(sTvGallery.get(i).id)) {
                    removedFile = sTvGallery.get(i).fileName;
                    sTvGallery.remove(i);
                    break;
                }
            }
        }
        if (removedFile != null && sTvGalleryDir != null) {
            try {
                File f = new File(sTvGalleryDir, removedFile);
                if (f.exists()) f.delete();
            } catch (Exception ignored) {}
        }
    }

    private void clearTvGallery() {
        synchronized (sTvGallery) {
            sTvGallery.clear();
        }
        try {
            File dir = sTvGalleryDir != null ? sTvGalleryDir : ensureTvGalleryDir();
            File[] files = dir.listFiles();
            if (files != null) {
                for (File f : files) {
                    try { f.delete(); } catch (Exception ignored) {}
                }
            }
        } catch (Exception ignored) {}
    }

    private static TvGalleryItem findTvGalleryItem(String id) {
        if (id == null || id.isEmpty()) return null;
        synchronized (sTvGallery) {
            for (TvGalleryItem item : sTvGallery) {
                if (id.equals(item.id)) return item;
            }
        }
        return null;
    }

    private static byte[] readTvGalleryBytes(TvGalleryItem item) {
        if (item == null || sTvGalleryDir == null || item.fileName == null) return null;
        File f = new File(sTvGalleryDir, item.fileName);
        if (!f.exists() || !f.isFile()) return null;
        try {
            java.io.FileInputStream fis = new java.io.FileInputStream(f);
            java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = fis.read(buf)) != -1) {
                baos.write(buf, 0, n);
            }
            fis.close();
            return baos.toByteArray();
        } catch (Exception e) {
            return null;
        }
    }

    private static int getTvGalleryCount() {
        synchronized (sTvGallery) {
            return sTvGallery.size();
        }
    }

    private static org.json.JSONArray getTvGalleryIdsJsonArray() {
        org.json.JSONArray arr = new org.json.JSONArray();
        synchronized (sTvGallery) {
            for (TvGalleryItem item : sTvGallery) {
                arr.put(item.id);
            }
        }
        return arr;
    }

    private static String buildTvGalleryJson() {
        StringBuilder sb = new StringBuilder("[");
        synchronized (sTvGallery) {
            for (int i = 0; i < sTvGallery.size(); i++) {
                TvGalleryItem item = sTvGallery.get(i);
                if (i > 0) sb.append(",");
                sb.append("{\"id\":\"").append(jsonEscape(item.id))
                  .append("\",\"name\":\"").append(jsonEscape(item.name))
                  .append("\",\"project\":\"").append(jsonEscape(item.project))
                  .append("\"}");
            }
        }
        sb.append("]");
        return sb.toString();
    }

    private static String buildTvHtml() {
        return "<!DOCTYPE html><html lang=\"id\"><head><meta charset=\"UTF-8\">"
            + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            + "<title>LensaLink Pro — Live TV Display</title>"
            + "<style>"
            + "*{box-sizing:border-box;margin:0;padding:0;user-select:none}"
            + "html,body{width:100%;height:100%;background:#000;color:#fff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;overflow:hidden}"
            + "#topNav{position:fixed;top:14px;left:14px;z-index:40;display:flex;gap:6px;padding:5px;border-radius:999px;background:rgba(15,15,18,.82);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(10px)}"
            + ".navBtn{border:0;background:transparent;color:#d1d5db;font-size:12px;font-weight:700;padding:7px 14px;border-radius:999px;cursor:pointer;transition:all .15s ease}"
            + ".navBtn.active{background:#800000;color:#fff}"
            + ".view{position:fixed;inset:0;display:none}"
            + ".view.active{display:flex}"
            + "#liveView{align-items:center;justify-content:center;background:#000}"
            + "#photo{max-width:100vw;max-height:100vh;width:auto;height:auto;object-fit:contain;display:none;transition:opacity .25s ease}"
            + "#empty{text-align:center;padding:24px;color:#d1d5db}"
            + "#empty .brand{color:#fff;font-size:28px;font-weight:800;letter-spacing:.5px;margin-bottom:8px}"
            + "#empty .sub{font-size:15px;color:#9ca3af}"
            + "#empty .badge{display:inline-block;margin-bottom:14px;padding:6px 14px;border-radius:999px;background:#800000;color:#fff;font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase}"
            + "#qrCard{position:fixed;right:20px;bottom:20px;width:190px;background:rgba(12,12,14,.92);border:2px solid #800000;border-radius:16px;padding:8px 10px 10px;box-shadow:0 12px 32px rgba(0,0,0,.6);display:none;cursor:grab;z-index:20;touch-action:none}"
            + "#qrCard:active{cursor:grabbing}"
            + "#qrHead{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;color:#e5e7eb;font-size:9px;font-weight:800;letter-spacing:.6px}"
            + "#qrHead .btns{display:flex;gap:4px}"
            + "#qrHead button{width:20px;height:20px;border-radius:999px;border:1px solid #4b5563;background:#1f2937;color:#fff;font-size:13px;font-weight:700;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center}"
            + "#qrWrap{background:#fff;border-radius:10px;padding:6px;display:flex;align-items:center;justify-content:center}"
            + "#qrImg{width:100%;height:auto;display:block;border-radius:6px}"
            + "#qrFoot{margin-top:6px;text-align:center;color:#fca5a5;font-size:10px;font-weight:800;letter-spacing:.8px}"
            + "#galleryView{flex-direction:column;background:#0a0a0c;padding:68px 18px 20px;overflow-y:auto}"
            + "#galleryHead{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;gap:12px}"
            + "#galleryTitle{font-size:18px;font-weight:800;color:#fff}"
            + "#galleryCount{font-size:12px;font-weight:700;color:#fca5a5}"
            + "#galleryGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px;width:100%}"
            + ".gItem{position:relative;aspect-ratio:4/3;background:#141418;border:1px solid #26262c;border-radius:12px;overflow:hidden;cursor:pointer}"
            + ".gItem img{width:100%;height:100%;object-fit:cover;display:block}"
            + ".gName{position:absolute;left:0;right:0;bottom:0;padding:6px 8px;background:linear-gradient(transparent,rgba(0,0,0,.85));font-size:10px;font-weight:600;color:#e5e7eb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
            + "#galleryEmpty{width:100%;text-align:center;color:#9ca3af;padding:60px 16px;font-size:14px}"
            + "#qrView{flex-direction:column;align-items:center;justify-content:center;background:#fff;color:#111318;padding:68px 24px 24px;text-align:center;gap:16px}"
            + "#qrBigTag{font-size:11px;font-weight:800;letter-spacing:2px;color:#800000;text-transform:uppercase}"
            + "#qrBigTitle{font-size:26px;font-weight:800;color:#111318}"
            + "#qrBigProj{font-size:14px;font-weight:600;color:#6b7280}"
            + "#qrBigBox{width:min(360px,78vw);aspect-ratio:1/1;background:#fff;border:3px solid #800000;border-radius:24px;padding:16px;display:flex;align-items:center;justify-content:center;box-shadow:0 16px 40px rgba(128,0,0,.14)}"
            + "#qrBigImg{width:100%;height:100%;object-fit:contain;display:none}"
            + "#qrBigEmpty{font-size:13px;color:#6b7280;font-weight:600}"
            + "#lightbox{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.95);display:none;flex-direction:column;align-items:center;justify-content:center;padding:18px;gap:12px}"
            + "#lightbox.open{display:flex}"
            + "#lbImg{max-width:94vw;max-height:78vh;object-fit:contain;border-radius:8px}"
            + "#lbBar{display:flex;align-items:center;gap:10px}"
            + ".lbBtn{padding:9px 18px;border-radius:999px;border:1px solid #4b5563;background:#1f2937;color:#fff;font-size:12px;font-weight:700;text-decoration:none;cursor:pointer}"
            + ".lbBtn.primary{background:#800000;border-color:#800000}"
            + "</style></head><body>"
            + "<div id=\"topNav\">"
            + "<button type=\"button\" class=\"navBtn active\" data-tab=\"live\">Live</button>"
            + "<button type=\"button\" class=\"navBtn\" data-tab=\"gallery\">Galeri <span id=\"navCount\"></span></button>"
            + "<button type=\"button\" class=\"navBtn\" data-tab=\"qr\">QR Code</button>"
            + "</div>"
            + "<div id=\"liveView\" class=\"view active\">"
            + "<img id=\"photo\" alt=\"Live Photo\" />"
            + "<div id=\"empty\"><div class=\"badge\">LIVE TV DISPLAY</div><div class=\"brand\" id=\"projTitle\">LensaLink Pro</div><div class=\"sub\">Menunggu foto pertama masuk dari kamera...</div></div>"
            + "<div id=\"qrCard\">"
            + "<div id=\"qrHead\"><span>GESER / UKURAN</span><div class=\"btns\"><button id=\"qrMinus\" type=\"button\">-</button><button id=\"qrPlus\" type=\"button\">+</button></div></div>"
            + "<div id=\"qrWrap\"><img id=\"qrImg\" alt=\"QR Download\" /></div>"
            + "<div id=\"qrFoot\">SCAN DOWNLOAD FOTO</div>"
            + "</div></div>"
            + "<div id=\"galleryView\" class=\"view\">"
            + "<div id=\"galleryHead\"><div id=\"galleryTitle\">Semua Foto di Aplikasi</div><div id=\"galleryCount\">0 foto</div></div>"
            + "<div id=\"galleryGrid\"></div>"
            + "<div id=\"galleryEmpty\">Belum ada foto yang tersimpan di aplikasi.</div>"
            + "</div>"
            + "<div id=\"qrView\" class=\"view\">"
            + "<div id=\"qrBigTag\">LENSALINK LIVE GALLERY</div>"
            + "<div id=\"qrBigTitle\">Scan QR untuk Download Foto</div>"
            + "<div id=\"qrBigProj\">LensaLink Pro</div>"
            + "<div id=\"qrBigBox\"><img id=\"qrBigImg\" alt=\"QR Tamu\" /><div id=\"qrBigEmpty\">QR Code Google Drive belum aktif.</div></div>"
            + "</div>"
            + "<div id=\"lightbox\">"
            + "<img id=\"lbImg\" alt=\"Preview\" />"
            + "<div id=\"lbBar\"><a id=\"lbDl\" class=\"lbBtn primary\" download=\"photo.jpg\" href=\"#\">Download JPG</a><button id=\"lbClose\" class=\"lbBtn\" type=\"button\">Tutup</button></div>"
            + "</div>"
            + "<script>"
            + "var lastId='';var lastGalKey='';var lastHasQr=false;var qrScale=190;var activeTab='live';"
            + "var card=document.getElementById('qrCard');var photo=document.getElementById('photo');var empty=document.getElementById('empty');"
            + "var qrImg=document.getElementById('qrImg');var qrBigImg=document.getElementById('qrBigImg');var qrBigEmpty=document.getElementById('qrBigEmpty');"
            + "var projTitle=document.getElementById('projTitle');var qrBigProj=document.getElementById('qrBigProj');"
            + "var navCount=document.getElementById('navCount');var galCount=document.getElementById('galleryCount');"
            + "var galGrid=document.getElementById('galleryGrid');var galEmpty=document.getElementById('galleryEmpty');"
            + "var lb=document.getElementById('lightbox');var lbImg=document.getElementById('lbImg');var lbDl=document.getElementById('lbDl');"
            + "document.getElementById('lbClose').onclick=function(){lb.classList.remove('open');};"
            + "lb.onclick=function(e){if(e.target===lb)lb.classList.remove('open');};"
            + "function switchTab(tab){activeTab=tab;"
            + "document.querySelectorAll('.navBtn').forEach(function(b){b.classList.toggle('active',b.getAttribute('data-tab')===tab);});"
            + "document.getElementById('liveView').classList.toggle('active',tab==='live');"
            + "document.getElementById('galleryView').classList.toggle('active',tab==='gallery');"
            + "document.getElementById('qrView').classList.toggle('active',tab==='qr');"
            + "if(tab==='gallery')loadGallery(true);}"
            + "document.querySelectorAll('.navBtn').forEach(function(b){b.onclick=function(){switchTab(b.getAttribute('data-tab'));};});"
            + "document.getElementById('qrMinus').onclick=function(e){e.stopPropagation();qrScale=Math.max(120,qrScale-24);card.style.width=qrScale+'px';};"
            + "document.getElementById('qrPlus').onclick=function(e){e.stopPropagation();qrScale=Math.min(420,qrScale+24);card.style.width=qrScale+'px';};"
            + "var dragging=false,ox=0,oy=0;"
            + "card.addEventListener('pointerdown',function(e){if(e.target.tagName==='BUTTON')return;dragging=true;var r=card.getBoundingClientRect();ox=e.clientX-r.left;oy=e.clientY-r.top;card.setPointerCapture(e.pointerId);});"
            + "card.addEventListener('pointermove',function(e){if(!dragging)return;var x=Math.max(8,Math.min(window.innerWidth-card.offsetWidth-8,e.clientX-ox));var y=Math.max(8,Math.min(window.innerHeight-card.offsetHeight-8,e.clientY-oy));card.style.left=x+'px';card.style.top=y+'px';card.style.right='auto';card.style.bottom='auto';});"
            + "card.addEventListener('pointerup',function(){dragging=false;});"
            + "var galBusy=false,pollBusy=false;"
            + "function loadGallery(force){if(galBusy&&!force)return;galBusy=true;fetch('/gallery.json?t='+Date.now(),{cache:'no-store'}).then(function(r){return r.json();}).then(function(items){"
            + "var key=items.map(function(x){return x.id;}).join(',');"
            + "if(!force&&key===lastGalKey)return;lastGalKey=key;"
            + "galCount.textContent=items.length+' foto';"
            + "navCount.textContent=items.length>0?'('+items.length+')':'';"
            + "if(!items.length){galGrid.innerHTML='';galEmpty.style.display='block';return;}"
            + "galEmpty.style.display='none';galGrid.innerHTML='';"
            + "items.forEach(function(it){var box=document.createElement('div');box.className='gItem';"
            + "var im=document.createElement('img');im.loading='lazy';im.src='/photo/'+encodeURIComponent(it.id);im.alt=it.name||'Foto';"
            + "var nm=document.createElement('div');nm.className='gName';nm.textContent=(it.project?('['+it.project+'] '):'')+(it.name||it.id);"
            + "box.appendChild(im);box.appendChild(nm);"
            + "box.onclick=function(){var u='/photo/'+encodeURIComponent(it.id);lbImg.src=u;lbDl.href=u;lbDl.download=(it.name||'foto.jpg');lb.classList.add('open');};"
            + "galGrid.appendChild(box);});"
            + "}).catch(function(){}).finally(function(){galBusy=false;});}"
            + "function poll(){if(pollBusy)return;pollBusy=true;fetch('/state.json?t='+Date.now(),{cache:'no-store'}).then(function(r){return r.json();}).then(function(s){"
            + "if(s.projectName){projTitle.textContent=s.projectName;qrBigProj.textContent='Projek: '+s.projectName;document.title=s.projectName+' — LensaLink Live TV';}"
            + "if(typeof s.galleryCount==='number'){navCount.textContent=s.galleryCount>0?'('+s.galleryCount+')':'';}"
            + "if(s.hasPhoto&&s.photoId&&s.photoId!==lastId){lastId=s.photoId;var img=new Image();img.onload=function(){photo.src=img.src;photo.style.display='block';empty.style.display='none';};img.src='/latest.jpg?v='+encodeURIComponent(s.photoId);if(activeTab==='gallery')loadGallery(true);}"
            + "else if(!s.hasPhoto){photo.style.display='none';empty.style.display='block';lastId='';}"
            + "if(s.hasQr){var qsrc='/qr.png?v='+encodeURIComponent(s.qrVersion||'1');if(!lastHasQr||qrImg.src.indexOf(qsrc)<0){qrImg.src=qsrc;qrBigImg.src=qsrc;}card.style.display='block';qrBigImg.style.display='block';qrBigEmpty.style.display='none';lastHasQr=true;}"
            + "else{card.style.display='none';qrBigImg.style.display='none';qrBigEmpty.style.display='block';lastHasQr=false;}"
            + "}).catch(function(){}).finally(function(){pollBusy=false;});}"
            + "poll();loadGallery(true);setInterval(poll,500);setInterval(function(){if(activeTab==='gallery')loadGallery(false);},1500);"
            + "</script></body></html>";
    }

    private static volatile String sTvQrVersion = "1";

    private static void writeHttpResponse(OutputStream out, String status, String contentType, byte[] body) {
        try {
            if (body == null) body = new byte[0];
            String headers = "HTTP/1.1 " + status + "\r\n"
                    + "Content-Type: " + contentType + "\r\n"
                    + "Content-Length: " + body.length + "\r\n"
                    + "Cache-Control: no-store, no-cache, must-revalidate\r\n"
                    + "Access-Control-Allow-Origin: *\r\n"
                    + "Connection: close\r\n\r\n";
            out.write(headers.getBytes(StandardCharsets.UTF_8));
            if (body.length > 0) out.write(body);
            out.flush();
        } catch (Exception ignored) {}
    }

    private static void handleHttpClient(Socket socket) {
        try {
            socket.setSoTimeout(5000);
            try { socket.setTcpNoDelay(true); } catch (Exception ignored) {}
            InputStream in = socket.getInputStream();
            OutputStream out = socket.getOutputStream();
            BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            String reqLine = reader.readLine();
            if (reqLine == null || reqLine.isEmpty()) return;
            // Baca & buang seluruh header HTTP agar browser tidak mendapat TCP RST (ERR_CONNECTION_RESET)
            int hCount = 0;
            String hLine;
            while (hCount < 100 && (hLine = reader.readLine()) != null && !hLine.isEmpty()) {
                hCount++;
            }
            String[] parts = reqLine.split(" ");
            String method = parts.length >= 1 ? parts[0].toUpperCase() : "GET";
            String fullPath = parts.length >= 2 ? parts[1] : "/";
            int q = fullPath.indexOf('?');
            String path = q >= 0 ? fullPath.substring(0, q) : fullPath;
            if ("OPTIONS".equals(method)) {
                writeHttpResponse(out, "204 No Content", "text/plain", new byte[0]);
                return;
            }

            if ("/state.json".equals(path)) {
                String json = "{"
                        + "\"photoId\":\"" + jsonEscape(sTvPhotoId) + "\","
                        + "\"photoName\":\"" + jsonEscape(sTvPhotoName) + "\","
                        + "\"projectName\":\"" + jsonEscape(sTvProjectName) + "\","
                        + "\"folderUrl\":\"" + jsonEscape(sTvFolderUrl) + "\","
                        + "\"qrVersion\":\"" + jsonEscape(sTvQrVersion) + "\","
                        + "\"hasPhoto\":" + (sTvPhotoBytes != null && sTvPhotoBytes.length > 0) + ","
                        + "\"hasQr\":" + (sTvQrBytes != null && sTvQrBytes.length > 0) + ","
                        + "\"galleryCount\":" + getTvGalleryCount()
                        + "}";
                writeHttpResponse(out, "200 OK", "application/json; charset=utf-8", json.getBytes(StandardCharsets.UTF_8));
            } else if ("/gallery.json".equals(path)) {
                String gJson = buildTvGalleryJson();
                writeHttpResponse(out, "200 OK", "application/json; charset=utf-8", gJson.getBytes(StandardCharsets.UTF_8));
            } else if (path.startsWith("/photo/")) {
                String pid = path.substring("/photo/".length());
                try { pid = java.net.URLDecoder.decode(pid, "UTF-8"); } catch (Exception ignored) {}
                TvGalleryItem item = findTvGalleryItem(pid);
                byte[] imgBytes = readTvGalleryBytes(item);
                if (item != null && imgBytes != null && imgBytes.length > 0) {
                    writeHttpResponse(out, "200 OK", item.mime, imgBytes);
                } else {
                    writeHttpResponse(out, "404 Not Found", "text/plain", new byte[0]);
                }
            } else if ("/latest.jpg".equals(path)) {
                byte[] b = sTvPhotoBytes;
                if (b != null && b.length > 0) {
                    writeHttpResponse(out, "200 OK", sTvPhotoMime, b);
                } else {
                    writeHttpResponse(out, "404 Not Found", "text/plain", new byte[0]);
                }
            } else if ("/qr.png".equals(path)) {
                byte[] b = sTvQrBytes;
                if (b != null && b.length > 0) {
                    writeHttpResponse(out, "200 OK", "image/png", b);
                } else {
                    writeHttpResponse(out, "404 Not Found", "text/plain", new byte[0]);
                }
            } else if ("/logo.png".equals(path)) {
                byte[] b = sTvLogoBytes;
                if (b != null && b.length > 0) {
                    writeHttpResponse(out, "200 OK", "image/png", b);
                } else {
                    writeHttpResponse(out, "404 Not Found", "text/plain", new byte[0]);
                }
            } else {
                byte[] html = buildTvHtml().getBytes(StandardCharsets.UTF_8);
                writeHttpResponse(out, "200 OK", "text/html; charset=utf-8", html);
            }
        } catch (Exception ignored) {
        } finally {
            try { socket.close(); } catch (Exception ignored) {}
        }
    }

    private synchronized int startTvHttpServer(int port) throws Exception {
        if (sTvServerRunning && sTvServerSocket != null && !sTvServerSocket.isClosed()) {
            return sTvServerPort;
        }
        stopTvHttpServer();
        ServerSocket ss = null;
        Exception lastErr = null;
        int boundPort = port;
        for (int p = port; p <= port + 5; p++) {
            ServerSocket candidate = null;
            try {
                candidate = new ServerSocket();
                candidate.setReuseAddress(true);
                candidate.bind(new java.net.InetSocketAddress("0.0.0.0", p), 50);
                ss = candidate;
                boundPort = p;
                break;
            } catch (Exception e) {
                lastErr = e;
                if (candidate != null) {
                    try { candidate.close(); } catch (Exception ignored) {}
                }
            }
        }
        if (ss == null) {
            throw (lastErr != null ? lastErr : new Exception("Tidak bisa membuka port " + port));
        }
        sTvServerPort = boundPort;
        final ServerSocket serverSock = ss;
        sTvServerSocket = serverSock;
        sTvServerRunning = true;
        sTvServerThread = new Thread(() -> {
            while (sTvServerRunning && !serverSock.isClosed()) {
                try {
                    final Socket client = serverSock.accept();
                    new Thread(() -> handleHttpClient(client), "LensaLink-TV-Client").start();
                } catch (Exception e) {
                    if (!sTvServerRunning) break;
                }
            }
        }, "LensaLink-TV-Server");
        sTvServerThread.setDaemon(true);
        sTvServerThread.start();
        return sTvServerPort;
    }

    private synchronized void stopTvHttpServer() {
        sTvServerRunning = false;
        if (sTvServerSocket != null) {
            try { sTvServerSocket.close(); } catch (Exception ignored) {}
            sTvServerSocket = null;
        }
        if (sTvServerThread != null) {
            sTvServerThread.interrupt();
            sTvServerThread = null;
        }
    }

    @PluginMethod
    public void getLocalIp(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("ip", findLocalIpAddress());
        call.resolve(ret);
    }

    @PluginMethod
    public void startTvServer(PluginCall call) {
        int port = call.getInt("port", DEFAULT_TV_PORT);
        if (call.getData().has("projectName")) sTvProjectName = call.getString("projectName", "LensaLink Pro");
        if (call.getData().has("folderUrl")) sTvFolderUrl = call.getString("folderUrl", "");
        if (call.getData().has("qrBase64")) {
            byte[] qr = decodeDataUrl(call.getString("qrBase64"));
            if (qr != null && qr.length > 0) {
                sTvQrBytes = qr;
                sTvQrVersion = String.valueOf(System.currentTimeMillis());
            }
        }
        if (call.getData().has("photoBase64")) {
            String raw = call.getString("photoBase64");
            byte[] pb = decodeDataUrl(raw);
            if (pb != null && pb.length > 0) {
                sTvPhotoBytes = pb;
                sTvPhotoMime = detectMimeFromDataUrl(raw);
                sTvPhotoId = call.getString("photoId", String.valueOf(System.currentTimeMillis()));
                sTvPhotoName = call.getString("photoName", "");
                long sTs = call.getLong("ts", System.currentTimeMillis());
                pushTvPhotoToGallery(sTvPhotoId, sTvPhotoName, sTvProjectName, sTvPhotoMime, pb, sTs);
            }
        }
        try {
            int actualPort = startTvHttpServer(port);
            String ip = findLocalIpAddress();
            JSObject ret = new JSObject();
            ret.put("running", true);
            ret.put("ip", ip);
            ret.put("port", actualPort);
            ret.put("url", ip.isEmpty() ? "" : ("http://" + ip + ":" + actualPort));
            ret.put("galleryCount", getTvGalleryCount());
            ret.put("galleryIds", getTvGalleryIdsJsonArray());
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Gagal menjalankan TV HTTP server", e);
            call.reject("Gagal menjalankan server Layar TV: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopTvServer(PluginCall call) {
        stopTvHttpServer();
        JSObject ret = new JSObject();
        ret.put("running", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void updateTvState(PluginCall call) {
        boolean galleryOnly = call.getData().has("galleryOnly") && Boolean.TRUE.equals(call.getBoolean("galleryOnly", false));
        String itemProject = call.getData().has("projectName")
                ? call.getString("projectName", "LensaLink Pro")
                : sTvProjectName;
        if (!galleryOnly && call.getData().has("projectName")) {
            sTvProjectName = itemProject;
        }
        if (call.getData().has("folderUrl")) {
            sTvFolderUrl = call.getString("folderUrl", "");
        }
        if (call.getData().has("clearGallery") && Boolean.TRUE.equals(call.getBoolean("clearGallery", false))) {
            clearTvGallery();
        }
        if (call.getData().has("removePhotoId")) {
            String rid = call.getString("removePhotoId", "");
            if (rid != null && !rid.isEmpty()) {
                removeTvPhotoFromGallery(rid);
                if (rid.equals(sTvPhotoId)) {
                    sTvPhotoBytes = null;
                    sTvPhotoId = "";
                    sTvPhotoName = "";
                }
            }
        }
        if (call.getData().has("clearPhoto") && Boolean.TRUE.equals(call.getBoolean("clearPhoto", false))) {
            sTvPhotoBytes = null;
            sTvPhotoId = "";
            sTvPhotoName = "";
        }
        if (call.getData().has("photoBase64")) {
            String raw = call.getString("photoBase64");
            if (raw != null && !raw.isEmpty()) {
                byte[] pb = decodeDataUrl(raw);
                if (pb != null && pb.length > 0) {
                    String pid = call.getString("photoId", String.valueOf(System.currentTimeMillis()));
                    String pname = call.getString("photoName", "");
                    String pmime = detectMimeFromDataUrl(raw);
                    long pts = call.getLong("ts", System.currentTimeMillis());
                    pushTvPhotoToGallery(pid, pname, itemProject, pmime, pb, pts);
                    if (!galleryOnly) {
                        sTvPhotoBytes = pb;
                        sTvPhotoMime = pmime;
                        sTvPhotoId = pid;
                        sTvPhotoName = pname;
                    }
                }
            }
        }
        if (call.getData().has("qrBase64")) {
            String qrRaw = call.getString("qrBase64");
            if (qrRaw == null || qrRaw.isEmpty()) {
                sTvQrBytes = null;
            } else {
                byte[] qr = decodeDataUrl(qrRaw);
                if (qr != null && qr.length > 0) {
                    sTvQrBytes = qr;
                    sTvQrVersion = String.valueOf(System.currentTimeMillis());
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("running", sTvServerRunning);
        call.resolve(ret);
    }


    // =========================================================================
    // EMBEDDED WI-FI FTP SERVER (PURE JAVA, PASV/EPSV/PORT, CONFIGURABLE PORT)
    // =========================================================================
    private static final int DEFAULT_FTP_PORT = 2221;
    private static volatile ServerSocket sFtpServerSocket = null;
    private static volatile Thread sFtpServerThread = null;
    private static volatile boolean sFtpRunning = false;
    private static volatile int sFtpPort = DEFAULT_FTP_PORT;
    private static volatile String sFtpUser = "lensalink";
    private static volatile String sFtpPass = "pro2026";
    private static volatile int sFtpPhotoCount = 0;

    private static String extractFilenameOnly(String rawPath) {
        if (rawPath == null) return "FTP_" + System.currentTimeMillis() + ".jpg";
        String clean = rawPath.trim().replace('\\', '/');
        int slash = clean.lastIndexOf('/');
        if (slash >= 0) clean = clean.substring(slash + 1);
        if (clean.isEmpty()) clean = "FTP_" + System.currentTimeMillis() + ".jpg";
        return clean;
    }

    private void handleFtpClient(Socket ctrl) {
        BufferedReader reader = null;
        BufferedWriter writer = null;
        ServerSocket pasvSocket = null;
        String activeDataHost = null;
        int activeDataPort = -1;
        String pendingUser = "";
        boolean authed = false;
        String cwd = "/";

        try {
            ctrl.setSoTimeout(120000);
            reader = new BufferedReader(new InputStreamReader(ctrl.getInputStream(), StandardCharsets.UTF_8));
            writer = new BufferedWriter(new OutputStreamWriter(ctrl.getOutputStream(), StandardCharsets.UTF_8));

            final BufferedWriter out = writer;
            sendFtpLine(out, "220 LensaLink Pro FTP Server Ready");

            String line;
            while (sFtpRunning && (line = reader.readLine()) != null) {
                line = line.trim();
                if (line.isEmpty()) continue;
                int sp = line.indexOf(' ');
                String cmd = (sp >= 0 ? line.substring(0, sp) : line).toUpperCase();
                String arg = (sp >= 0 ? line.substring(sp + 1) : "").trim();

                switch (cmd) {
                    case "USER":
                        pendingUser = arg;
                        sendFtpLine(out, "331 Password required for " + arg);
                        break;
                    case "PASS":
                        if (pendingUser.equals(sFtpUser) && arg.equals(sFtpPass)) {
                            authed = true;
                            sendFtpLine(out, "230 User logged in");
                        } else if (sFtpUser.isEmpty() && sFtpPass.isEmpty()) {
                            authed = true;
                            sendFtpLine(out, "230 Anonymous login ok");
                        } else {
                            authed = false;
                            sendFtpLine(out, "530 Login incorrect");
                        }
                        break;
                    case "SYST":
                        sendFtpLine(out, "215 UNIX Type: L8");
                        break;
                    case "FEAT":
                        sendFtpLine(out, "211-Features:");
                        sendFtpLine(out, " UTF8");
                        sendFtpLine(out, " SIZE");
                        sendFtpLine(out, " PASV");
                        sendFtpLine(out, " EPSV");
                        sendFtpLine(out, " MDTM");
                        sendFtpLine(out, "211 End");
                        break;
                    case "OPTS":
                        sendFtpLine(out, "200 OK");
                        break;
                    case "TYPE":
                    case "MODE":
                    case "STRU":
                    case "NOOP":
                        sendFtpLine(out, "200 OK");
                        break;
                    case "PWD":
                    case "XPWD":
                        sendFtpLine(out, "257 \"" + cwd + "\" is current directory");
                        break;
                    case "CWD":
                    case "XCWD":
                        if (!arg.isEmpty()) {
                            cwd = arg.startsWith("/") ? arg : (cwd.endsWith("/") ? cwd + arg : cwd + "/" + arg);
                        }
                        sendFtpLine(out, "250 Directory changed to " + cwd);
                        break;
                    case "CDUP":
                        cwd = "/";
                        sendFtpLine(out, "250 OK");
                        break;
                    case "MKD":
                    case "XMKD":
                        sendFtpLine(out, "257 \"" + arg + "\" created");
                        break;
                    case "DELE":
                    case "RMD":
                    case "XRMD":
                        sendFtpLine(out, "250 OK");
                        break;
                    case "SIZE":
                        sendFtpLine(out, "550 File not found");
                        break;
                    case "PASV": {
                        if (pasvSocket != null) {
                            try { pasvSocket.close(); } catch (Exception ignored) {}
                        }
                        activeDataHost = null;
                        activeDataPort = -1;
                        pasvSocket = new ServerSocket(0);
                        pasvSocket.setSoTimeout(15000);
                        int p = pasvSocket.getLocalPort();
                        String ip = findLocalIpAddress();
                        if (ip.isEmpty() && ctrl.getLocalAddress() != null) {
                            ip = ctrl.getLocalAddress().getHostAddress();
                        }
                        if (ip == null || ip.isEmpty() || ip.contains(":")) ip = "127.0.0.1";
                        String[] parts = ip.split("\\.");
                        if (parts.length != 4) parts = new String[]{"127", "0", "0", "1"};
                        sendFtpLine(out, "227 Entering Passive Mode ("
                                + parts[0] + "," + parts[1] + "," + parts[2] + "," + parts[3] + ","
                                + (p >> 8) + "," + (p & 0xFF) + ")");
                        break;
                    }
                    case "EPSV": {
                        if (pasvSocket != null) {
                            try { pasvSocket.close(); } catch (Exception ignored) {}
                        }
                        activeDataHost = null;
                        activeDataPort = -1;
                        pasvSocket = new ServerSocket(0);
                        pasvSocket.setSoTimeout(15000);
                        int p = pasvSocket.getLocalPort();
                        sendFtpLine(out, "229 Entering Extended Passive Mode (|||" + p + "|)");
                        break;
                    }
                    case "PORT": {
                        String[] nums = arg.split(",");
                        if (nums.length == 6) {
                            try {
                                activeDataHost = nums[0] + "." + nums[1] + "." + nums[2] + "." + nums[3];
                                activeDataPort = (Integer.parseInt(nums[4]) << 8) | Integer.parseInt(nums[5]);
                                sendFtpLine(out, "200 PORT command successful");
                            } catch (Exception ex) {
                                sendFtpLine(out, "501 Invalid PORT argument");
                            }
                        } else {
                            sendFtpLine(out, "501 Invalid PORT argument");
                        }
                        break;
                    }
                    case "LIST":
                    case "NLST": {
                        if (!authed) { sendFtpLine(out, "530 Not logged in"); break; }
                        sendFtpLine(out, "150 Opening data connection");
                        Socket dataSock = openFtpDataSocket(pasvSocket, activeDataHost, activeDataPort);
                        pasvSocket = null;
                        activeDataHost = null;
                        activeDataPort = -1;
                        if (dataSock != null) {
                            try { dataSock.close(); } catch (Exception ignored) {}
                        }
                        sendFtpLine(out, "226 Transfer complete");
                        break;
                    }
                    case "STOR":
                    case "STOU":
                    case "APPE": {
                        if (!authed) { sendFtpLine(out, "530 Not logged in"); break; }
                        String fname = extractFilenameOnly(arg);
                        sendFtpLine(out, "150 Opening binary data connection for " + fname);
                        Socket dataSock = openFtpDataSocket(pasvSocket, activeDataHost, activeDataPort);
                        pasvSocket = null;
                        activeDataHost = null;
                        activeDataPort = -1;
                        if (dataSock == null) {
                            sendFtpLine(out, "425 Can't open data connection");
                            break;
                        }
                        ByteArrayOutputStream bos = new ByteArrayOutputStream();
                        try (InputStream din = dataSock.getInputStream()) {
                            byte[] buf = new byte[32768];
                            int r;
                            while ((r = din.read(buf)) > 0) {
                                bos.write(buf, 0, r);
                            }
                        } finally {
                            try { dataSock.close(); } catch (Exception ignored) {}
                        }
                        byte[] fileBytes = bos.toByteArray();
                        sendFtpLine(out, "226 Transfer complete");

                        if (fileBytes.length >= 4 && (fileBytes[0] & 0xFF) == 0xFF && (fileBytes[1] & 0xFF) == 0xD8) {
                            String lower = fname.toLowerCase();
                            if (!(lower.endsWith(".jpg") || lower.endsWith(".jpeg"))) {
                                fname = fname + ".jpg";
                            }
                            sFtpPhotoCount++;
                            emitPhotoSafely(fname, fileBytes);
                        }
                        break;
                    }
                    case "QUIT":
                        sendFtpLine(out, "221 Goodbye");
                        return;
                    default:
                        sendFtpLine(out, "502 Command not implemented: " + cmd);
                        break;
                }
            }
        } catch (Exception e) {
            Log.d(TAG, "FTP client closed: " + e.getMessage());
        } finally {
            if (pasvSocket != null) { try { pasvSocket.close(); } catch (Exception ignored) {} }
            try { ctrl.close(); } catch (Exception ignored) {}
        }
    }

    private Socket openFtpDataSocket(ServerSocket pasvSocket, String activeHost, int activePort) {
        try {
            if (pasvSocket != null) {
                Socket s = pasvSocket.accept();
                s.setSoTimeout(30000);
                try { pasvSocket.close(); } catch (Exception ignored) {}
                return s;
            }
            if (activeHost != null && activePort > 0) {
                Socket s = new Socket();
                s.connect(new InetSocketAddress(activeHost, activePort), 8000);
                s.setSoTimeout(30000);
                return s;
            }
        } catch (Exception e) {
            Log.w(TAG, "FTP data connection error: " + e.getMessage());
        }
        return null;
    }

    private static void sendFtpLine(BufferedWriter out, String msg) throws IOException {
        out.write(msg);
        out.write("\r\n");
        out.flush();
    }

    private synchronized void startFtpSocketServer(int port, String user, String pass) throws Exception {
        stopFtpSocketServer();
        sFtpPort = port;
        sFtpUser = (user != null) ? user : "";
        sFtpPass = (pass != null) ? pass : "";
        ServerSocket ss = new ServerSocket();
        ss.setReuseAddress(true);
        ss.bind(new InetSocketAddress("0.0.0.0", port));
        sFtpServerSocket = ss;
        sFtpRunning = true;
        sFtpServerThread = new Thread(() -> {
            while (sFtpRunning && !ss.isClosed()) {
                try {
                    Socket client = ss.accept();
                    new Thread(() -> handleFtpClient(client), "LensaLink-FTP-Client").start();
                } catch (Exception e) {
                    if (!sFtpRunning) break;
                }
            }
        }, "LensaLink-FTP-Server");
        sFtpServerThread.setDaemon(true);
        sFtpServerThread.start();
    }

    private synchronized void stopFtpSocketServer() {
        sFtpRunning = false;
        if (sFtpServerSocket != null) {
            try { sFtpServerSocket.close(); } catch (Exception ignored) {}
            sFtpServerSocket = null;
        }
        if (sFtpServerThread != null) {
            sFtpServerThread.interrupt();
            sFtpServerThread = null;
        }
    }

    @PluginMethod
    public void startFtpServer(PluginCall call) {
        int port = call.getInt("port", DEFAULT_FTP_PORT);
        if (port < 1024 || port > 65535) {
            call.reject("Port FTP harus di antara 1024 sampai 65535 (Android tidak mengizinkan port di bawah 1024).");
            return;
        }
        String user = call.getString("username", "lensalink");
        String pass = call.getString("password", "pro2026");
        try {
            startFtpSocketServer(port, user, pass);
            sKeepAliveLocked = true;
            CameraKeepAliveService.start(getContext(), "FTP :" + port);
            String ip = findLocalIpAddress();
            JSObject ret = new JSObject();
            ret.put("running", true);
            ret.put("ip", ip);
            ret.put("port", port);
            ret.put("username", user);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Gagal menjalankan FTP server di port " + port, e);
            call.reject("Gagal menjalankan server FTP di port " + port + ": " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopFtpServer(PluginCall call) {
        stopFtpSocketServer();
        if (!isMonitoring.get()) {
            sKeepAliveLocked = false;
            CameraKeepAliveService.stop(getContext());
        }
        JSObject ret = new JSObject();
        ret.put("running", false);
        call.resolve(ret);
    }

    @Override
    protected void handleOnDestroy() {
        try { getContext().unregisterReceiver(usbReceiver); } catch (Exception ignored) {}
        boolean appClosing = (getActivity() == null || getActivity().isFinishing());
        if (appClosing || !sKeepAliveLocked) {
            sKeepAliveLocked = false;
            sActiveModelName = "";
            CameraKeepAliveService.stop(getContext());
            stopFtpSocketServer();
            stopTvHttpServer();
            closeCamera();
            transferExecutor.shutdownNow();
            if (sInstance == this) sInstance = null;
        }
        super.handleOnDestroy();
    }
}
