import dgram from 'node:dgram';

const ws = new WebSocket('ws://127.0.0.1:8799/ws');
const messages = [];
ws.addEventListener('message', (event) => messages.push(JSON.parse(String(event.data))));
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
ws.send(JSON.stringify({ type: 'create' }));
const deadline = Date.now() + 3000;
let room = null;
while (Date.now() < deadline) {
  room = messages.find((message) => message.type === 'room');
  if (room) break;
  await new Promise((resolve) => setTimeout(resolve, 30));
}
if (!room) throw new Error('no room');
console.log('room', room.roomCode);

const udp = dgram.createSocket('udp4');
udp.bind(0, '0.0.0.0');
await new Promise((resolve) => udp.once('listening', resolve));
udp.send(Buffer.from(`NOIR8_DISCOVER|${room.roomCode}`), 8767, '127.0.0.1');
const response = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('discovery timeout')), 3000);
  udp.once('message', (data) => {
    clearTimeout(timer);
    resolve(JSON.parse(String(data)));
  });
});
console.log('discovery', response);
udp.close();
ws.close();
