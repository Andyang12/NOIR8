import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { createRoomServer } from './server/roomServer.js';

function roomServerPlugin() {
  return {
    name: 'noir-room-server',
    configureServer(server) {
      const roomServer = createRoomServer({ httpServer: server.httpServer, path: '/ws' });
      server.httpServer.on('close', () => roomServer.close());
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [roomServerPlugin(), viteSingleFile()],
  build: {
    target: 'es2020',
    cssCodeSplit: false,
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 6000,
  },
  server: {
    host: '0.0.0.0',
  },
});
