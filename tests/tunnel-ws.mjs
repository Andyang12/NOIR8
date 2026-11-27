const ws = new WebSocket('wss://d05e395d00b523.lhr.life/ws');
const timer=setTimeout(()=>{console.log('timeout');process.exit(2)},10000);
ws.addEventListener('open',()=>{console.log('open');ws.send(JSON.stringify({type:'create'}));});
ws.addEventListener('message',(e)=>{console.log('message',String(e.data).slice(0,180));clearTimeout(timer);ws.close();process.exit(0)});
ws.addEventListener('error',()=>{console.log('error');clearTimeout(timer);process.exit(1)});
