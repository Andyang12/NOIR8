package com.noir8.pool;

import android.content.res.AssetManager;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

/** Minimal loopback HTTP server so the WebView gets a stable http origin (localStorage + WS). */
final class LocalAssetServer {
    private final AssetManager assets;
    private final int port;
    private volatile boolean running = true;
    private ServerSocket serverSocket;
    private Thread thread;

    LocalAssetServer(AssetManager assets, int port) {
        this.assets = assets;
        this.port = port;
    }

    void start() throws IOException {
        serverSocket = new ServerSocket(port, 8, InetAddress.getByName("127.0.0.1"));
        thread = new Thread(() -> {
            while (running) {
                try (Socket socket = serverSocket.accept()) {
                    serve(socket);
                } catch (Exception ignored) {
                    if (!running) return;
                }
            }
        }, "noir8-assets");
        thread.setDaemon(true);
        thread.start();
    }

    private void serve(Socket socket) {
        try {
            InputStream input = socket.getInputStream();
            byte[] request = new byte[1024];
            input.read(request);
            byte[] body = readAsset();
            String headers = "HTTP/1.1 200 OK\r\n"
                    + "Content-Type: text/html; charset=utf-8\r\n"
                    + "Content-Length: " + body.length + "\r\n"
                    + "Cache-Control: no-store\r\n"
                    + "Connection: close\r\n\r\n";
            OutputStream output = socket.getOutputStream();
            output.write(headers.getBytes(StandardCharsets.US_ASCII));
            output.write(body);
            output.flush();
        } catch (Exception ignored) {
            // Request can be aborted while the WebView closes.
        }
    }

    private byte[] readAsset() throws IOException {
        try (InputStream raw = assets.open("NOIR8.html");
             BufferedInputStream in = new BufferedInputStream(raw);
             ByteArrayOutputStream out = new ByteArrayOutputStream(1300000)) {
            byte[] buffer = new byte[16 * 1024];
            int count;
            while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
            return out.toByteArray();
        }
    }

    void stop() {
        running = false;
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (IOException ignored) {
                // Ignore close failures.
            }
            serverSocket = null;
        }
    }
}
