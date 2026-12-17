package com.lensalink.pro;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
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

import java.io.IOException;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * UsbPtpCameraPlugin - Zero-Delay Realtime USB OTG PTP/MTP Camera Ingestion
 * Mendukung Canon (700D, 1300D, EOS M, EOS R), Sony, Nikon, & Fujifilm.
 * Menggunakan MtpDevice.readEvent() (USB Interrupt Endpoint) tanpa delay/polling tidur.
 */
@CapacitorPlugin(name = "UsbPtpCamera")
public class UsbPtpCameraPlugin extends Plugin {
    private static final String TAG = "LensaLinkPTP";
    private static final String ACTION_USB_PERMISSION = "com.lensalink.pro.USB_PERMISSION";

    // Supported Camera Vendor IDs: Canon, Sony, Nikon, Fujifilm
    private static final Set<Integer> CAMERA_VENDORS = new HashSet<>(Arrays.asList(
            0x04A9, // Canon
            0x054C, // Sony
            0x04B0, // Nikon
            0x04CB  // Fujifilm
    ));

    private UsbManager usbManager;
    private MtpDevice activeMtpDevice;
    private UsbDeviceConnection activeConnection;
    private CancellationSignal eventCancelSignal;
    private final AtomicBoolean isMonitoring = new AtomicBoolean(false);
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
                notifyListeners("onCameraDisconnected", new JSObject());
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
            ret.put("message", "Kamera tidak ditemukan. Pastikan kabel OTG terpasang & Wi-Fi kamera OFF (mode PTP).");
            call.resolve(ret);
            return;
        }
        requestOrOpenCamera(camera, call);
    }

    @PluginMethod
    public void disconnectCamera(PluginCall call) {
        closeCamera();
        call.resolve();
    }

    private UsbDevice findConnectedCamera() {
        HashMap<String, UsbDevice> devices = usbManager.getDeviceList();
        for (UsbDevice dev : devices.values()) {
            if (isSupportedCamera(dev)) return dev;
        }
        return null;
    }

    private boolean isSupportedCamera(UsbDevice device) {
        if (CAMERA_VENDORS.contains(device.getVendorId())) return true;
        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface intf = device.getInterface(i);
            if (intf.getInterfaceClass() == UsbConstants.USB_CLASS_STILL_IMAGE) return true;
        }
        return false;
    }

    private void requestOrOpenCamera(UsbDevice device, PluginCall call) {
        if (usbManager.hasPermission(device)) {
            openAndMonitorCamera(device, call);
        } else {
            pendingConnectCall = call;
            int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                    ? PendingIntent.FLAG_MUTABLE
                    : 0;
            PendingIntent pi = PendingIntent.getBroadcast(getContext(), 0, new Intent(ACTION_USB_PERMISSION), flags);
            usbManager.requestPermission(device, pi);
        }
    }

    private void openAndMonitorCamera(UsbDevice device, PluginCall call) {
        closeCamera();
        UsbDeviceConnection conn = usbManager.openDevice(device);
        if (conn == null) {
            if (call != null) call.reject("Gagal membuka koneksi USB kamera.");
            return;
        }
        MtpDevice mtp = new MtpDevice(device);
        if (!mtp.open(conn)) {
            conn.close();
            if (call != null) call.reject("Kamera menolak sesi PTP/MTP. Pastikan Wi-Fi kamera OFF.");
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

        JSObject payload = new JSObject();
        payload.put("connected", true);
        payload.put("model", modelName.trim());
        notifyListeners("onCameraConnected", payload);
        if (call != null) call.resolve(payload);

        startZeroDelayEventLoop(mtp);
    }

    /**
     * Zero-delay event loop: langsung menunggu interrupt event dari kamera via MtpDevice.readEvent().
     * Begitu shutter ditekan -> EVENT_OBJECT_ADDED diterima seketika -> langsung tarik JPEG & kirim ke WebView.
     */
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
                            // Eksekusi penarikan file secara paralel agar loop event tidak pernah terblokir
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

            // Prioritaskan JPEG agar langsung tampil tanpa delay menunggu file RAW 25MB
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
        if (eventCancelSignal != null) {
            try { eventCancelSignal.cancel(); } catch (Exception ignored) {}
            eventCancelSignal = null;
        }
        if (activeMtpDevice != null) {
            try { activeMtpDevice.close(); } catch (Exception ignored) {}
            activeMtpDevice = null;
        }
        if (activeConnection != null) {
            try { activeConnection.close(); } catch (Exception ignored) {}
            activeConnection = null;
        }
    }

    @Override
    protected void handleOnDestroy() {
        closeCamera();
        try { getContext().unregisterReceiver(usbReceiver); } catch (Exception ignored) {}
        super.handleOnDestroy();
    }
}
