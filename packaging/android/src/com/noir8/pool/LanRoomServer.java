package com.noir8.pool;

import android.util.Base64;
import android.util.Log;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketAddress;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Self-contained RFC6455 WebSocket room server for two phones on the same LAN.
 * It implements the same message protocol as server/roomServer.js.
 */
public final class LanRoomServer {
    public static final int DEFAULT_PORT = 8766;
    public static final int DISCOVERY_PORT = 8767;
    private static final String TAG = "NOIR8-LAN";
    private static final String DISCOVERY_PREFIX = "NOIR8_DISCOVER|";
    private static final String WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    private static final int MAX_PAYLOAD = 96 * 1024;
    private static final int MAX_SPECTATORS = 8;
    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final int port;
    private final Set<Client> clients = Collections.synchronizedSet(new HashSet<>());
    private final Map<String, Room> rooms = new HashMap<>();
    private final Object hubLock = new Object();

    private ServerSocket serverSocket;
    private DatagramSocket discoverySocket;
    private volatile boolean running = false;
    private Thread acceptThread;
    private Thread discoveryThread;

    public LanRoomServer(int port) {
        this.port = port;
    }

    public void start() throws IOException {
        if (running) return;
        serverSocket = new ServerSocket();
        serverSocket.setReuseAddress(true);
        serverSocket.bind(new InetSocketAddress(port));
        running = true;
        acceptThread = new Thread(this::acceptLoop, "noir8-lan-accept");
        acceptThread.setDaemon(true);
        acceptThread.start();
        startDiscoveryResponder();
        Log.i(TAG, "LAN room server listening on " + port);
    }

    public String getWebSocketUrl() {
        return "ws://127.0.0.1:" + port + "/ws";
    }

    public String getLanUrl() {
        return "http://" + findLanIp() + ":" + port;
    }

    public void stop() {
        running = false;
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (IOException ignored) {
            // Closing is best-effort.
        }
        serverSocket = null;
        try {
            if (discoverySocket != null) discoverySocket.close();
        } catch (Exception ignored) {
            // Closing is best-effort.
        }
        discoverySocket = null;

        List<Client> copy;
        synchronized (clients) {
            copy = new ArrayList<>(clients);
        }
        for (Client client : copy) client.shutdown();
        clients.clear();
        synchronized (hubLock) {
            rooms.clear();
        }
    }

    public static String findLanIp() {
        String fallback = null;
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface network = interfaces.nextElement();
                if (!network.isUp() || network.isLoopback()) continue;
                String name = network.getName().toLowerCase();
                for (NetworkInterface iface : Collections.list(network.getSubInterfaces())) {
                    if (!iface.isUp()) continue;
                }
                Enumeration<InetAddress> addresses = network.getInetAddresses();
                while (addresses.hasMoreElements()) {
                    InetAddress address = addresses.nextElement();
                    if (!(address instanceof Inet4Address)) continue;
                    if (!address.isSiteLocalAddress()) continue;
                    String ip = address.getHostAddress();
                    if (ip == null) continue;
                    if (name.startsWith("wlan") || name.startsWith("ap") || name.startsWith("rndis")) {
                        return ip;
                    }
                    if (fallback == null) fallback = ip;
                }
            }
        } catch (Exception error) {
            Log.w(TAG, "Unable to enumerate LAN addresses", error);
        }
        return fallback == null ? "127.0.0.1" : fallback;
    }

    private void acceptLoop() {
        while (running) {
            try {
                Socket socket = serverSocket.accept();
                Thread thread = new Thread(() -> handleSocket(socket), "noir8-lan-client");
                thread.setDaemon(true);
                thread.start();
            } catch (IOException error) {
                if (running) Log.w(TAG, "LAN accept failed", error);
                if (!running) return;
            }
        }
    }

    private void handleSocket(Socket socket) {
        Client client = null;
        try {
            socket.setTcpNoDelay(true);
            InputStream input = socket.getInputStream();
            OutputStream output = socket.getOutputStream();
            String header = readHttpHeader(input);
            if (header == null) {
                socket.close();
                return;
            }

            String[] lines = header.split("\r\n");
            String requestLine = lines.length > 0 ? lines[0] : "";
            String[] requestParts = requestLine.split(" ");
            String path = requestParts.length > 1 ? requestParts[1] : "/";
            String key = null;
            for (int i = 1; i < lines.length; i += 1) {
                int colon = lines[i].indexOf(':');
                if (colon <= 0) continue;
                String name = lines[i].substring(0, colon).trim();
                if (name.equalsIgnoreCase("Sec-WebSocket-Key")) {
                    key = lines[i].substring(colon + 1).trim();
                    break;
                }
            }

            if (!"/ws".equals(path) || key == null) {
                output.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n"
                        .getBytes(StandardCharsets.US_ASCII));
                output.flush();
                socket.close();
                return;
            }

            String accept = websocketAccept(key);
            String response = "HTTP/1.1 101 Switching Protocols\r\n"
                    + "Upgrade: websocket\r\n"
                    + "Connection: Upgrade\r\n"
                    + "Sec-WebSocket-Accept: " + accept + "\r\n\r\n";
            output.write(response.getBytes(StandardCharsets.US_ASCII));
            output.flush();

            client = new Client(socket, input, output);
            clients.add(client);
            JSONObject welcome = new JSONObject();
            welcome.put("type", "welcome");
            client.sendJson(welcome);
            client.readLoop();
        } catch (Exception error) {
            // A phone leaving Wi-Fi can abort a socket at any point.
        } finally {
            if (client != null) {
                clients.remove(client);
                client.shutdown();
                handleClose(client);
            } else {
                try {
                    socket.close();
                } catch (IOException ignored) {
                    // Ignore.
                }
            }
        }
    }

    private static String websocketAccept(String key) throws NoSuchAlgorithmException {
        MessageDigest digest = MessageDigest.getInstance("SHA-1");
        byte[] hash = digest.digest((key + WS_GUID).getBytes(StandardCharsets.US_ASCII));
        return Base64.encodeToString(hash, Base64.NO_WRAP);
    }

    private static String readHttpHeader(InputStream input) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        int value;
        while ((value = input.read()) != -1) {
            buffer.write(value);
            if (buffer.size() > 16 * 1024) return null;
            if (buffer.size() >= 4) {
                byte[] bytes = buffer.toByteArray();
                int n = bytes.length;
                if (bytes[n - 4] == '\r' && bytes[n - 3] == '\n'
                        && bytes[n - 2] == '\r' && bytes[n - 1] == '\n') {
                    return new String(bytes, StandardCharsets.US_ASCII);
                }
            }
        }
        return null;
    }

    private void startDiscoveryResponder() {
        try {
            discoverySocket = new DatagramSocket((SocketAddress) null);
            discoverySocket.setReuseAddress(true);
            discoverySocket.bind(new InetSocketAddress(DISCOVERY_PORT));
            discoverySocket.setBroadcast(true);
            discoveryThread = new Thread(this::discoveryLoop, "noir8-lan-discovery");
            discoveryThread.setDaemon(true);
            discoveryThread.start();
        } catch (Exception error) {
            Log.w(TAG, "LAN discovery responder unavailable", error);
            if (discoverySocket != null) discoverySocket.close();
            discoverySocket = null;
        }
    }

    private void discoveryLoop() {
        byte[] buffer = new byte[512];
        while (running && discoverySocket != null) {
            try {
                DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                discoverySocket.receive(packet);
                String text = new String(packet.getData(), packet.getOffset(), packet.getLength(),
                        StandardCharsets.UTF_8);
                if (!text.startsWith(DISCOVERY_PREFIX)) continue;
                String code = cleanCode(text.substring(DISCOVERY_PREFIX.length()));
                if (code.length() != 4) continue;
                boolean exists;
                synchronized (hubLock) {
                    exists = rooms.containsKey(code);
                }
                if (!exists) continue;

                JSONObject response = new JSONObject();
                response.put("type", "noir8-host");
                response.put("port", port);
                response.put("room", code);
                byte[] bytes = response.toString().getBytes(StandardCharsets.UTF_8);
                DatagramPacket reply = new DatagramPacket(
                        bytes,
                        bytes.length,
                        packet.getAddress(),
                        packet.getPort()
                );
                discoverySocket.send(reply);
            } catch (SocketTimeoutException ignored) {
                // Re-check the running flag.
            } catch (Exception error) {
                if (running) Log.w(TAG, "LAN discovery receive failed", error);
            }
        }
    }

    /**
     * Broadcast a room-code lookup and return the first host that owns it.
     * Runs on the WebView's Java bridge thread; keep the wait short.
     */
    public static String discoverRoomHost(String roomCode) {
        String code = cleanCode(roomCode);
        if (code.length() != 4) return "";
        DatagramSocket socket = null;
        try {
            socket = new DatagramSocket();
            socket.setBroadcast(true);
            byte[] request = (DISCOVERY_PREFIX + code).getBytes(StandardCharsets.UTF_8);
            List<InetAddress> broadcasts = discoveryBroadcasts();
            for (int attempt = 0; attempt < 3; attempt += 1) {
                for (InetAddress address : broadcasts) {
                    try {
                        socket.send(new DatagramPacket(request, request.length, address, DISCOVERY_PORT));
                    } catch (Exception ignored) {
                        // Try the remaining broadcast addresses.
                    }
                }
                long deadline = System.currentTimeMillis() + 160;
                while (System.currentTimeMillis() < deadline) {
                    try {
                        socket.setSoTimeout((int) Math.max(25, deadline - System.currentTimeMillis()));
                    } catch (Exception ignored) {
                        break;
                    }
                    byte[] buffer = new byte[512];
                    DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                    try {
                        socket.receive(packet);
                    } catch (SocketTimeoutException timeout) {
                        break;
                    }
                    try {
                        String text = new String(packet.getData(), packet.getOffset(), packet.getLength(),
                                StandardCharsets.UTF_8);
                        JSONObject response = new JSONObject(text);
                        if (!"noir8-host".equals(response.optString("type", ""))) continue;
                        if (!code.equals(cleanCode(response.optString("room", "")))) continue;
                        int hostPort = response.optInt("port", DEFAULT_PORT);
                        String host = packet.getAddress().getHostAddress();
                        return "ws://" + host + ":" + hostPort + "/ws";
                    } catch (Exception ignored) {
                        // Ignore unrelated UDP traffic.
                    }
                }
            }
        } catch (Exception error) {
            Log.w(TAG, "LAN room discovery failed", error);
        } finally {
            if (socket != null) socket.close();
        }
        return "";
    }

    private static List<InetAddress> discoveryBroadcasts() {
        List<InetAddress> result = new ArrayList<>();
        try {
            InetAddress all = InetAddress.getByName("255.255.255.255");
            result.add(all);
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface network = interfaces.nextElement();
                if (!network.isUp() || network.isLoopback()) continue;
                for (InterfaceAddress interfaceAddress : network.getInterfaceAddresses()) {
                    InetAddress broadcast = interfaceAddress.getBroadcast();
                    if (broadcast != null && !result.contains(broadcast)) {
                        result.add(broadcast);
                    }
                }
            }
        } catch (Exception ignored) {
            // 255.255.255.255 is enough on most LANs.
        }
        return result;
    }

    private void handleMessage(Client client, String raw) {
        if (raw == null || raw.length() > MAX_PAYLOAD) {
            sendError(client, "消息过大或为空");
            return;
        }

        JSONObject message;
        try {
            message = new JSONObject(raw);
        } catch (JSONException error) {
            sendError(client, "无法解析消息");
            return;
        }

        synchronized (hubLock) {
            if (client.closed) return;
            if (client.roomCode != null) {
                Room active = rooms.get(client.roomCode);
                if (active != null) active.updatedAt = System.currentTimeMillis();
            }

            String type = message.optString("type", "");
            if ("ping".equals(type)) {
                sendJson(client, "pong");
                return;
            }

            if ("create".equals(type)) {
                if (client.roomCode != null) {
                    sendError(client, "你已经在房间中");
                    return;
                }
                String code = generateRoomCode();
                Room room = new Room(code, client);
                rooms.put(code, room);
                client.roomCode = code;
                client.role = "host";
                send(client, roomInfo(room, "host"));
                return;
            }

            if ("join".equals(type)) {
                if (client.roomCode != null) {
                    sendError(client, "你已经在房间中");
                    return;
                }
                String code = cleanCode(message.optString("roomCode", ""));
                Room room = rooms.get(code);
                if (room == null) {
                    sendError(client, "房间不存在或已关闭");
                    return;
                }

                if (message.optBoolean("spectate", false)) {
                    if (room.spectators.size() >= MAX_SPECTATORS) {
                        sendError(client, "观战席位已满");
                        return;
                    }
                    room.spectators.add(client);
                    room.updatedAt = System.currentTimeMillis();
                    client.roomCode = code;
                    client.role = "spectator";
                    send(client, roomInfo(room, "spectator"));
                    JSONObject joined = new JSONObject();
                    try {
                        joined.put("type", "spectator-joined");
                        joined.put("count", room.spectators.size());
                    } catch (JSONException ignored) {
                        return;
                    }
                    send(room.host, joined);
                    send(room.guest, joined);
                    return;
                }

                if (room.guest != null) {
                    sendError(client, "房间已满");
                    return;
                }
                room.guest = client;
                room.updatedAt = System.currentTimeMillis();
                client.roomCode = code;
                client.role = "guest";
                send(client, roomInfo(room, "guest"));
                JSONObject peerJoined = new JSONObject();
                try {
                    peerJoined.put("type", "peer-joined");
                    peerJoined.put("playerIndex", 1);
                } catch (JSONException ignored) {
                    return;
                }
                send(room.host, peerJoined);
                JSONObject peerPresent = new JSONObject();
                try {
                    peerPresent.put("type", "peer-joined");
                    peerPresent.put("playerIndex", 0);
                } catch (JSONException ignored) {
                    return;
                }
                send(client, peerPresent);
                return;
            }

            if ("relay".equals(type)) {
                if (client.roomCode == null) {
                    sendError(client, "尚未加入房间");
                    return;
                }
                Room room = rooms.get(client.roomCode);
                if (room == null) {
                    JSONObject closed = new JSONObject();
                    try {
                        closed.put("type", "closed");
                        closed.put("message", "房间已关闭");
                    } catch (JSONException ignored) {
                        return;
                    }
                    send(client, closed);
                    return;
                }
                if ("spectator".equals(client.role)) {
                    sendError(client, "观战者不能操作球局");
                    return;
                }

                JSONObject relay = new JSONObject();
                try {
                    relay.put("type", "relay");
                    relay.put("payload", message.opt("payload"));
                    relay.put("from", client.role);
                } catch (JSONException ignored) {
                    return;
                }
                if ("host".equals(client.role)) {
                    send(room.guest, relay);
                    for (Client spectator : room.spectators) send(spectator, relay);
                } else {
                    if (room.host == null) {
                        JSONObject left = new JSONObject();
                        try {
                            left.put("type", "peer-left");
                            left.put("message", "房主不在房间中");
                        } catch (JSONException ignored) {
                            return;
                        }
                        send(client, left);
                    } else {
                        send(room.host, relay);
                    }
                }
                return;
            }

            if ("leave".equals(type)) {
                detach(client, "对方已离开房间");
                sendJson(client, "left");
                return;
            }

            sendError(client, "未知消息类型");
        }
    }

    private void handleClose(Client client) {
        synchronized (hubLock) {
            if (!clients.remove(client)) {
                detach(client, "对方已离开房间");
                return;
            }
            detach(client, "对方已离开房间");
        }
    }

    private void detach(Client client, String reason) {
        if (client == null || client.roomCode == null) return;
        Room room = rooms.get(client.roomCode);
        String previousRole = client.role;
        client.roomCode = null;
        client.role = null;
        if (room == null) return;

        if ("spectator".equals(previousRole)) {
            room.spectators.remove(client);
            notifySpectatorCount(room);
            room.updatedAt = System.currentTimeMillis();
            return;
        }

        if ("host".equals(previousRole)) {
            if (room.guest != null) {
                sendClosed(room.guest, "房主已离开房间");
                room.guest.roomCode = null;
                room.guest.role = null;
            }
            for (Client spectator : room.spectators) {
                sendClosed(spectator, "房主已离开，观战结束");
                spectator.roomCode = null;
                spectator.role = null;
            }
            room.spectators.clear();
            rooms.remove(room.code);
            return;
        }

        room.guest = null;
        JSONObject peerLeft = new JSONObject();
        try {
            peerLeft.put("type", "peer-left");
            peerLeft.put("message", reason);
        } catch (JSONException ignored) {
            return;
        }
        send(room.host, peerLeft);
        JSONObject spectatorLeft = new JSONObject();
        try {
            spectatorLeft.put("type", "peer-left");
            spectatorLeft.put("message", "挑战者已离开，等待下一局");
        } catch (JSONException ignored) {
            return;
        }
        for (Client spectator : room.spectators) send(spectator, spectatorLeft);
        room.updatedAt = System.currentTimeMillis();
    }

    private void notifySpectatorCount(Room room) {
        if (room == null) return;
        JSONObject count = new JSONObject();
        try {
            count.put("type", "spectator-count");
            count.put("count", room.spectators.size());
        } catch (JSONException ignored) {
            return;
        }
        send(room.host, count);
        send(room.guest, count);
        for (Client spectator : room.spectators) send(spectator, count);
    }

    private JSONObject roomInfo(Room room, String role) {
        JSONObject info = new JSONObject();
        try {
            info.put("type", "room");
            info.put("roomCode", room.code);
            info.put("role", role);
            info.put("playerIndex", "host".equals(role) ? 0 : "guest".equals(role) ? 1 : 2);
            info.put("peerPresent", "host".equals(role) ? room.guest != null : room.host != null);
            info.put("spectatorCount", room.spectators.size());
        } catch (JSONException ignored) {
            // JSONObject values here are all supported.
        }
        return info;
    }

    private void sendClosed(Client client, String message) {
        if (client == null) return;
        JSONObject payload = new JSONObject();
        try {
            payload.put("type", "closed");
            payload.put("message", message);
        } catch (JSONException ignored) {
            return;
        }
        send(client, payload);
    }

    private void sendError(Client client, String message) {
        if (client == null) return;
        JSONObject payload = new JSONObject();
        try {
            payload.put("type", "error");
            payload.put("message", message);
        } catch (JSONException ignored) {
            return;
        }
        send(client, payload);
    }

    private void sendJson(Client client, String type) {
        if (client == null) return;
        JSONObject payload = new JSONObject();
        try {
            payload.put("type", type);
        } catch (JSONException ignored) {
            return;
        }
        send(client, payload);
    }

    private void send(Client client, JSONObject payload) {
        if (client != null) client.sendJson(payload);
    }

    private String generateRoomCode() {
        for (int attempt = 0; attempt < 100; attempt += 1) {
            StringBuilder code = new StringBuilder(4);
            for (int i = 0; i < 4; i += 1) {
                code.append(CODE_ALPHABET.charAt((int) (Math.random() * CODE_ALPHABET.length())));
            }
            if (!rooms.containsKey(code.toString())) return code.toString();
        }
        return "NOIR";
    }

    private static String cleanCode(String value) {
        if (value == null) return "";
        String cleaned = value.toUpperCase().replaceAll("[^A-Z0-9]", "");
        return cleaned.length() > 4 ? cleaned.substring(0, 4) : cleaned;
    }

    private static final class Room {
        final String code;
        final Client host;
        Client guest;
        final Set<Client> spectators = new HashSet<>();
        long updatedAt;

        Room(String code, Client host) {
            this.code = code;
            this.host = host;
            this.updatedAt = System.currentTimeMillis();
        }
    }

    private final class Client {
        private final Socket socket;
        private final InputStream input;
        private final OutputStream output;
        private final Object writeLock = new Object();
        private volatile boolean closed = false;
        private String roomCode;
        private String role;

        Client(Socket socket, InputStream input, OutputStream output) {
            this.socket = socket;
            this.input = input;
            this.output = output;
        }

        void sendJson(JSONObject payload) {
            try {
                byte[] data = payload.toString().getBytes(StandardCharsets.UTF_8);
                if (data.length > MAX_PAYLOAD) return;
                sendFrame(0x1, data);
            } catch (Exception ignored) {
                // A broken peer is cleaned up when its socket closes.
            }
        }

        private boolean sendFrame(int opcode, byte[] payload) {
            synchronized (writeLock) {
                if (closed) return false;
                try {
                    output.write(0x80 | opcode);
                    int length = payload.length;
                    if (length < 126) {
                        output.write(length);
                    } else if (length < 65536) {
                        output.write(126);
                        output.write((length >> 8) & 0xff);
                        output.write(length & 0xff);
                    } else {
                        output.write(127);
                        for (int shift = 56; shift >= 0; shift -= 8) {
                            output.write((int) (((long) length >> shift) & 0xff));
                        }
                    }
                    output.write(payload);
                    output.flush();
                    return true;
                } catch (IOException error) {
                    return false;
                }
            }
        }

        void readLoop() {
            try {
                while (!closed) {
                    int first = input.read();
                    if (first == -1) return;
                    int second = input.read();
                    if (second == -1) return;

                    boolean fin = (first & 0x80) != 0;
                    int opcode = first & 0x0f;
                    boolean masked = (second & 0x80) != 0;
                    long length = second & 0x7f;

                    if (length == 126) {
                        byte[] extended = new byte[2];
                        if (!readFully(extended, 2)) return;
                        length = ((extended[0] & 0xff) << 8) | (extended[1] & 0xff);
                    } else if (length == 127) {
                        byte[] extended = new byte[8];
                        if (!readFully(extended, 8)) return;
                        length = 0;
                        for (byte b : extended) length = (length << 8) | (b & 0xffL);
                    }

                    if (!masked || length > MAX_PAYLOAD || length < 0) {
                        close();
                        return;
                    }

                    byte[] mask = new byte[4];
                    if (!readFully(mask, 4)) return;
                    byte[] payload = new byte[(int) length];
                    if (!readFully(payload, payload.length)) return;
                    for (int i = 0; i < payload.length; i += 1) {
                        payload[i] ^= mask[i & 3];
                    }

                    if (opcode == 0x8) {
                        close();
                        return;
                    }
                    if (opcode == 0x9) {
                        sendFrame(0xA, payload);
                        continue;
                    }
                    if (opcode == 0xA) continue;
                    if (opcode == 0x2) {
                        close();
                        return;
                    }
                    if (opcode == 0x1) {
                        if (!fin) {
                            close();
                            return;
                        }
                        handleMessage(this, new String(payload, StandardCharsets.UTF_8));
                    }
                }
            } catch (Exception ignored) {
                // Socket closed or phone left the network.
            } finally {
                close();
            }
        }

        private boolean readFully(byte[] buffer, int length) {
            int offset = 0;
            while (offset < length) {
                try {
                    int read = input.read(buffer, offset, length - offset);
                    if (read == -1) return false;
                    offset += read;
                } catch (IOException error) {
                    return false;
                }
            }
            return true;
        }

        void shutdown() {
            if (closed) return;
            closed = true;
            try {
                socket.close();
            } catch (IOException ignored) {
                // Ignore.
            }
        }

        void close() {
            if (closed) return;
            closed = true;
            try {
                socket.close();
            } catch (IOException ignored) {
                // Ignore.
            }
            handleClose(this);
        }
    }
}
