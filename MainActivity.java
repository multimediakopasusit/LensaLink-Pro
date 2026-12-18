package com.lensalink.pro;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(UsbPtpCameraPlugin.class);
        super.onCreate(savedInstanceState);
        UsbPtpCameraPlugin.handleIntentFromActivity(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        UsbPtpCameraPlugin.handleIntentFromActivity(intent);
    }

    @Override
    public void onPause() {
        super.onPause();
        // Pertahankan timer WebView agar penerimaan foto & upload Google Drive tetap jalan saat layar mati
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView wv = getBridge().getWebView();
                wv.onResume();
                wv.resumeTimers();
            }
        } catch (Exception ignored) {}
    }
}
