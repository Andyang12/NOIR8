const endpoint = process.env.NOIR_WS || 'ws://127.0.0.1:4173/ws';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function open() {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(endpoint);
    const messages = [];
    socket.addEventListener('message', (event) => messages.push(JSON.parse(event.data)));
    socket.addEventListener('open', () => resolve({ socket, messages }));
    socket.addEventListener('error', () => reject(new Error('WebSocket connection failed')));
  });
}

const host = await open();
const guest = await open();
host.socket.send(JSON.stringify({ type: 'create' }));
await wait(150);
const room = host.messages.find((message) => message.type === 'room');
if (!room) throw new Error('host did not receive a room');
guest.socket.send(JSON.stringify({ type: 'join', roomCode: room.roomCode }));
await wait(150);
host.socket.send(JSON.stringify({ type: 'relay', payload: { kind: 'ping' } }));
await wait(150);
if (!guest.messages.some((message) => message.type === 'relay')) {
  throw new Error('guest did not receive relay');
}
console.log('room smoke passed:', room.roomCode);
host.socket.close();
guest.socket.close();
