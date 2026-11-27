const endpoint = process.env.NOIR_WS || 'ws://127.0.0.1:4173/ws';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const open = () => new Promise((resolve, reject) => {
  const socket = new WebSocket(endpoint);
  const messages = [];
  socket.addEventListener('message', (event) => messages.push(JSON.parse(event.data)));
  socket.addEventListener('open', () => resolve({ socket, messages }));
  socket.addEventListener('error', () => reject(new Error('WebSocket connection failed')));
});

const host = await open();
const guest = await open();
const viewer = await open();
host.socket.send(JSON.stringify({ type: 'create' }));
await wait(120);
const room = host.messages.find((message) => message.type === 'room');
if (!room) throw new Error('host did not receive a room');

guest.socket.send(JSON.stringify({ type: 'join', roomCode: room.roomCode }));
await wait(120);
viewer.socket.send(JSON.stringify({ type: 'join', roomCode: room.roomCode, spectate: true }));
await wait(180);
const spectatorRoom = viewer.messages.find((message) => message.type === 'room');
if (spectatorRoom?.role !== 'spectator') throw new Error('spectator role missing');
if (!host.messages.some((message) => message.type === 'spectator-joined')) {
  throw new Error('host did not get spectator-joined');
}

host.socket.send(JSON.stringify({ type: 'relay', payload: { kind: 'sync', snapshot: { phase: 'aiming' } } }));
await wait(150);
if (!guest.messages.some((message) => message.type === 'relay')) throw new Error('guest sync missing');
if (!viewer.messages.some((message) => message.type === 'relay')) throw new Error('spectator sync missing');

guest.socket.send(JSON.stringify({ type: 'relay', payload: { kind: 'shot', power: 0.5 } }));
await wait(150);
if (!host.messages.some((message) => message.type === 'relay' && message.payload.kind === 'shot')) {
  throw new Error('host did not receive guest shot');
}
if (viewer.messages.some((message) => message.type === 'relay' && message.payload.kind === 'shot')) {
  throw new Error('spectator received a player-only shot message');
}

viewer.socket.close();
await wait(180);
const finalCount = host.messages.filter((message) => message.type === 'spectator-count').at(-1);
if (finalCount?.count !== 0) throw new Error('spectator count did not reset');

console.log('spectator smoke passed:', room.roomCode);
host.socket.close();
guest.socket.close();
