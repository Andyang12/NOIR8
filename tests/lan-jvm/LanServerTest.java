package com.noir8.pool;

public final class LanServerTest {
    public static void main(String[] args) throws Exception {
        LanRoomServer server = new LanRoomServer(8799);
        server.start();
        System.out.println("READY " + server.getWebSocketUrl());
        long until = System.currentTimeMillis() + 30000;
        while (System.currentTimeMillis() < until) {
            Thread.sleep(500);
        }
        server.stop();
    }
}
