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
import android.util.Base64;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;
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
    private static final int SONY_DPC_STILL_IMAGE_SAVE_DEST = 0xD222; // 0x0011 = PC + Camera (SD Card)
    private static final int SONY_SAVE_DEST_PC_AND_CAMERA = 0x0011;
    private static final int SONY_EVENT_OBJECT_ADDED = 0xC201;
    private static final int SONY_OBJ_HANDLE_RAM = 0xFFFFC001;

    private static volatile boolean sKeepAliveLocked = false;
    private static volatile String sActiveModelName = "";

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

    @Override
    public void load() {
        usbManager = (UsbManager) getContext().getSystemService(Context.USB_SERVICE);
        IntentFilter filter = new IntentFilter();
        filter.addAction(ACTION_USB_PERMISSION);
        filter.addAction(UsbManager.ACTION_USB_DEVICE_ATTACHED);
        filter.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getContext().registerReceiver(usbReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getContext().registerReceiver(usbReceiver, filter);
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
        closeCamera();
        JSObject detached = new JSObject();
        detached.put("manual", true);
        notifyListeners("onCameraDisconnected", detached);
        call.resolve();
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
        closeCamera();
        if (isMassStorageOnly(device)) {
            if (call != null) {
                JSObject ret = new JSObject();
                ret.put("connected", false);
                ret.put("message", "Kamera terdeteksi dalam mode Mass Storage. Ubah USB Connection kamera ke PC Remote atau MTP.");
                call.resolve(ret);
            }
            return;
        }

        transferExecutor.execute(() -> {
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

            String modelName = device.getProductName();
            MtpDeviceInfo info = mtp.getDeviceInfo();
            if (info != null && info.getModel() != null && !info.getModel().isEmpty()) {
                modelName = info.getManufacturer() + " " + info.getModel();
            }
            if (modelName == null || modelName.trim().isEmpty()) modelName = "Kamera USB PTP";

            sKeepAliveLocked = true;
            sActiveModelName = modelName.trim();
            JSObject payload = new JSObject();
            payload.put("connected", true);
            payload.put("locked", true);
            payload.put("model", sActiveModelName);
            payload.put("mode", "MTP/PTP");
            notifyListeners("onCameraConnected", payload);
            if (call != null) call.resolve(payload);

            startZeroDelayEventLoop(mtp);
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
            return false;
        }

        UsbDeviceConnection conn = usbManager.openDevice(device);
        if (conn == null) return false;
        if (!conn.claimInterface(ptpIntf, true)) {
            conn.close();
            return false;
        }

        sonyTxId = 1;
        try {
            // 1. OpenSession(1)
            PtpResult rOpen = ptpCommand(conn, epOut, epIn, PTP_OC_OPEN_SESSION, new int[]{1}, 3000);
            if (rOpen.responseCode != PTP_RC_OK && rOpen.responseCode != PTP_RC_SESSION_ALREADY_OPEN) {
                conn.releaseInterface(ptpIntf);
                conn.close();
                return false;
            }

            // 2. Sony SDIO_Connect Phase 1 & Phase 2
            PtpResult r1 = ptpCommand(conn, epOut, epIn, SONY_OC_SDIO_CONNECT, new int[]{1, 0, 0}, 3000);
            if (r1.responseCode != PTP_RC_OK) {
                // Kemungkinan Sony sedang mode MTP (bukan PC Remote) -> fallback ke MtpDevice
                try { ptpCommand(conn, epOut, epIn, PTP_OC_CLOSE_SESSION, new int[]{}, 1000); } catch (Exception ignored) {}
                conn.releaseInterface(ptpIntf);
                conn.close();
                return false;
            }
            PtpResult r2 = ptpCommand(conn, epOut, epIn, SONY_OC_SDIO_CONNECT, new int[]{2, 0, 0}, 3000);
            if (r2.responseCode != PTP_RC_OK) {
                try { ptpCommand(conn, epOut, epIn, PTP_OC_CLOSE_SESSION, new int[]{}, 1000); } catch (Exception ignored) {}
                conn.releaseInterface(ptpIntf);
                conn.close();
                return false;
            }

            // 3. Sony SDIO_GetExtDeviceInfo (protocol version 200 / 0x00C8 untuk A7 III)
            ptpCommand(conn, epOut, epIn, SONY_OC_SDIO_GET_EXT_DEVICE_INFO, new int[]{0x00C8}, 3000);

            // 4. Sony SDIO_Connect Phase 3 (siap menerima event foto PC Remote)
            PtpResult r3 = ptpCommand(conn, epOut, epIn, SONY_OC_SDIO_CONNECT, new int[]{3, 0, 0}, 3000);
            if (r3.responseCode != PTP_RC_OK) {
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
            isMonitoring.set(true);

            String modelName = device.getProductName();
            if (modelName == null || modelName.trim().isEmpty()) modelName = "Sony Alpha (PC Remote)";

            sKeepAliveLocked = true;
            sActiveModelName = modelName.trim();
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
                        int n = conn.bulkTransfer(epInt, intBuf, intBuf.length, 300);
                        if (n >= 12) {
                            ByteBuffer bb = ByteBuffer.wrap(intBuf, 0, n).order(ByteOrder.LITTLE_ENDIAN);
                            int len = bb.getInt();
                            int type = bb.getShort() & 0xFFFF;
                            int code = bb.getShort() & 0xFFFF;
                            bb.getInt(); // txId
                            if (type == PTP_CONTAINER_EVENT && (code == SONY_EVENT_OBJECT_ADDED || code == PTP_EVENT_OBJECT_ADDED)) {
                                objectReady = true;
                                if (len >= 16 && n >= 16) {
                                    targetHandle = bb.getInt();
                                }
                            }
                            consecutiveErrors = 0;
                        }
                    } else {
                        Thread.sleep(250);
                    }

                    // 2. Fallback polling ringan SDIO_GetAllExtDevicePropInfo untuk menjaga sesi tetap hidup
                    if (!objectReady) {
                        synchronized (conn) {
                            PtpResult propRes = ptpCommand(conn, epOut, epIn, SONY_OC_SDIO_GET_ALL_EXT_DEVICE_PROP_INFO, new int[]{}, 2000);
                            if (propRes.responseCode == PTP_RC_OK) {
                                consecutiveErrors = 0;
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
                    try { Thread.sleep(200); } catch (InterruptedException ignored) { break; }
                }
            }
        }, "LensaLink-Sony-SDIO");
        sonyThread.setPriority(Thread.MAX_PRIORITY);
        sonyThread.start();
    }

    private void fetchSonyObject(UsbDeviceConnection conn, UsbEndpoint epOut, UsbEndpoint epIn, int handle) {
        synchronized (conn) {
            try {
                PtpResult infoRes = ptpCommand(conn, epOut, epIn, PTP_OC_GET_OBJECT_INFO, new int[]{handle}, 5000);
                if (infoRes.responseCode != PTP_RC_OK) return;

                String filename = parsePtpObjectInfoFilename(infoRes.data);
                if (filename == null || filename.isEmpty()) {
                    filename = "SONY_" + System.currentTimeMillis() + ".jpg";
                }
                String lower = filename.toLowerCase();
                // Prioritaskan JPEG agar langsung tampil instan
                if (!(lower.endsWith(".jpg") || lower.endsWith(".jpeg"))) {
                    return;
                }

                PtpResult objRes = ptpCommand(conn, epOut, epIn, PTP_OC_GET_OBJECT, new int[]{handle}, 15000);
                if (objRes.responseCode != PTP_RC_OK || objRes.data == null || objRes.data.length == 0) {
                    return;
                }

                String b64 = Base64.encodeToString(objRes.data, Base64.NO_WRAP);
                JSObject photoEvent = new JSObject();
                photoEvent.put("filename", filename);
                photoEvent.put("mimeType", "image/jpeg");
                photoEvent.put("sizeBytes", objRes.data.length);
                photoEvent.put("base64", b64);
                notifyListeners("onPhotoReceived", photoEvent);
            } catch (Exception e) {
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
            throw new IOException("PTP bulk OUT gagal untuk opcode 0x" + Integer.toHexString(opCode));
        }

        PtpResult result = new PtpResult();
        ByteArrayOutputStream dataStream = new ByteArrayOutputStream();
        byte[] readBuf = new byte[65536];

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
                dataStream.write(readBuf, 12, n - 12);
                int remaining = totalLen - n;
                while (remaining > 0) {
                    int r = conn.bulkTransfer(epIn, readBuf, Math.min(readBuf.length, remaining), timeoutMs);
                    if (r <= 0) throw new IOException("PTP data read terputus.");
                    dataStream.write(readBuf, 0, r);
                    remaining -= r;
                }
            } else if (type == PTP_CONTAINER_RESPONSE) {
                result.responseCode = code;
                result.data = dataStream.toByteArray();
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

            String b64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
            JSObject photoEvent = new JSObject();
            photoEvent.put("filename", name);
            photoEvent.put("mimeType", "image/jpeg");
            photoEvent.put("sizeBytes", bytes.length);
            photoEvent.put("base64", b64);
            notifyListeners("onPhotoReceived", photoEvent);
        } catch (Exception e) {
            Log.e(TAG, "Gagal menarik foto dari kamera PTP", e);
        }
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

    @Override
    protected void handleOnDestroy() {
        try { getContext().unregisterReceiver(usbReceiver); } catch (Exception ignored) {}
        if (!sKeepAliveLocked) {
            closeCamera();
            transferExecutor.shutdownNow();
        }
        super.handleOnDestroy();
    }
}
