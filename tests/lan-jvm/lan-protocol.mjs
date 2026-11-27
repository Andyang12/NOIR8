function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const inbox = [];
    const waiters = [];
    const drain = () => {
      for (let i = 0; i < waiters.length; i += 1) {
        const waiter = waiters[i];
        const index = inbox.findIndex(waiter.predicate);
        if (index !== -1) {
          const [message] = inbox.splice(index, 1);
          waiters.splice(i, 1);
          clearTimeout(waiter.timer);
          waiter.resolve(message);
          i -= 1;
        }
      }
    };
    ws.addEventListener('message', (event) => {
      try {
        inbox.push(JSON.parse(String(event.data)));
      } catch {
        // Ignore.
      }
      drain();
    });
    ws.addEventListener('open', () => {
      const adapter = {
        ws,
        send(payload) {
          ws.send(JSON.stringify(payload));
        },
        waitFor(predicate, timeout = 5000) {
          return new Promise((resolveMessage, rejectMessage) => {
            const existing = inbox.findIndex(predicate);
            if (existing !== -1) {
              resolveMessage(inbox.splice(existing, 1)[0]);
              return;
            }
            const timer = setTimeout(() => {
              const index = waiters.findIndex((item) => item.timer === timer);
              if (index !== -1) waiters.splice(index, 1);
              rejectMessage(new Error('message timeout'));
            }, timeout);
            waiters.push({ predicate, resolve: resolveMessage, timer });
          });
        },
        close() {
          ws.close();
        },
      };
      resolve(adapter);
    });
    ws.addEventListener('error', reject);
  });
}

const host = await connect('ws://127.0.0.1:8799/ws');
await host.waitFor((message) => message.type === 'welcome');
host.send({ type: 'create' });
const hostRoom = await host.waitFor((message) => message.type === 'room');
console.log('host room', hostRoom);

const guest = await connect('ws://127.0.0.1:8799/ws');
await guest.waitFor((message) => message.type === 'welcome');
guest.send({ type: 'join', roomCode: hostRoom.roomCode });
const guestRoom = await guest.waitFor((message) => message.type === 'room');
const hostPeer = await host.waitFor((message) => message.type === 'peer-joined');
const guestPeer = await guest.waitFor((message) => message.type === 'peer-joined');
console.log('guest room', guestRoom, 'host peer', hostPeer, 'guest peer', guestPeer);

const viewer = await connect('ws://127.0.0.1:8799/ws');
await viewer.waitFor((message) => message.type === 'welcome');
viewer.send({ type: 'join', roomCode: hostRoom.roomCode, spectate: true });
const viewerRoom = await viewer.waitFor((message) => message.type === 'room');
const hostViewer = await host.waitFor((message) => message.type === 'spectator-joined');
const guestViewer = await guest.waitFor((message) => message.type === 'spectator-joined');
console.log('viewer room', viewerRoom, 'host viewers', hostViewer, 'guest viewers', guestViewer);

host.send({ type: 'relay', payload: { fromTest: 'host', shot: 1 } });
const guestRelay = await guest.waitFor((message) => message.type === 'relay');
const viewerRelay = await viewer.waitFor((message) => message.type === 'relay');
console.log('host relay ->', guestRelay, viewerRelay);

guest.send({ type: 'relay', payload: { fromTest: 'guest', shot: 2 } });
const hostRelay = await host.waitFor((message) => message.type === 'relay');
console.log('guest relay ->', hostRelay);

host.close();
guest.close();
viewer.close();
console.log('LAN protocol OK');
