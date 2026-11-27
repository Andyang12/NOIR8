package com.noir8.pool;

import android.app.Activity;
import android.graphics.Color;
import android.net.wifi.WifiManager;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final int PORT = 8765;
    private static final int LAN_PORT = LanRoomServer.DEFAULT_PORT;
    private WebView webView;
    private LocalAssetServer assetServer;
    private LanRoomServer lanServer;
    private WifiManager.MulticastLock multicastLock;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUi();

        try {
            WifiManager wifi = (WifiManager) getApplicationContext()
                    .getSystemService(WIFI_SERVICE);
            if (wifi != null) {
                multicastLock = wifi.createMulticastLock("noir8-lan");
                multicastLock.setReferenceCounted(false);
                multicastLock.acquire();
            }
        } catch (Exception ignored) {
            // Broadcast discovery can still work on many devices without the lock.
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(5, 6, 6));
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient());
        webView.addJavascriptInterface(new LanBridge(), "NoirNative");

        try {
            assetServer = new LocalAssetServer(getAssets(), PORT);
            assetServer.start();
        } catch (Exception ignored) {
            assetServer = null;
        }

        try {
            lanServer = new LanRoomServer(LAN_PORT);
            lanServer.start();
        } catch (Exception ignored) {
            lanServer = null;
        }

        setContentView(webView);
        webView.loadUrl(assetServer != null
                ? "http://127.0.0.1:" + PORT + "/"
                : "file:///android_asset/NOIR8.html");

        if (lanServer != null) {
            String lanUrl = lanServer.getLanUrl();
            Toast.makeText(
                    this,
                    "局域网联机地址：" + lanUrl + "\n另一台手机在「联机房间 → 自定义服务器」填这个地址",
                    Toast.LENGTH_LONG
            ).show();
        } else {
            Toast.makeText(this, "局域网房间服务启动失败，将只能连接外部服务器", Toast.LENGTH_LONG).show();
        }
    }

    private final class LanBridge {
        @JavascriptInterface
        public String getWsUrl() {
            return lanServer == null ? "" : lanServer.getWebSocketUrl();
        }

        @JavascriptInterface
        public String getLanUrl() {
            return lanServer == null ? "" : lanServer.getLanUrl();
        }

        @JavascriptInterface
        public String findRoomHost(String roomCode) {
            return LanRoomServer.discoverRoomHost(roomCode);
        }
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        );
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (multicastLock != null && multicastLock.isHeld()) multicastLock.release();
        if (lanServer != null) lanServer.stop();
        if (assetServer != null) assetServer.stop();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
