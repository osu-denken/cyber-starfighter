const $=id=>document.getElementById(id);
let pc=new RTCPeerConnection({iceServers:[]});
let latencyTimer;
const encode=d=>btoa(JSON.stringify(d)),decode=s=>JSON.parse(atob(s.trim()));
const status=s=>{$('remote-status').textContent=s};
async function gather(){if(pc.iceGatheringState==='complete')return;await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pc.removeEventListener('icegatheringstatechange',fn);reject(Error('候補の取得がタイムアウトした'));},15000);const fn=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',fn);resolve();}};pc.addEventListener('icegatheringstatechange',fn);fn();});}
let channel;
function bind(c){channel=c;c.onopen=()=>{status('接続済み');if(document.body.dataset.controller)document.querySelector('details').open=false;clearInterval(latencyTimer);latencyTimer=setInterval(async()=>{try{const stats=await pc.getStats();for(const s of stats.values())if(s.type==='candidate-pair'&&s.state==='succeeded'&&s.nominated&&Number.isFinite(s.currentRoundTripTime)){status('接続済み · RTT '+Math.round(s.currentRoundTripTime*1000)+' ms');break;}}catch{}},1500);};c.onclose=()=>{clearInterval(latencyTimer);window.remoteInput=null;status('切断');};c.onerror=()=>status('通信エラー');if(!document.body.dataset.controller)c.onmessage=e=>{try{const d=JSON.parse(e.data);const axis=k=>Number.isFinite(d[k])?Math.max(-1,Math.min(1,d[k])):0;window.remoteInput={x:axis('x'),z:axis('z'),a:axis('a'),b:axis('b'),up:!!d.up,down:!!d.down,fire:!!d.fire,boost:!!d.boost,missile:!!d.missile,time:performance.now()};}catch{}};}
const run=fn=>async()=>{try{await fn();}catch(e){status('接続エラー: '+e.message);}};
if(document.body.dataset.controller){
pc.ondatachannel=e=>bind(e.channel);
$('remote-create').onclick=run(async()=>{await pc.setRemoteDescription(decode($('remote-in').value));await pc.setLocalDescription(await pc.createAnswer());await gather();$('remote-out').value=encode(pc.localDescription);status('応答コードをPCへ貼り付けてください');});
const state={x:0,z:0,a:0,b:0};
for(const el of document.querySelectorAll('[data-axis]')){let pointer=null;const [x,y]=el.dataset.axis.split(',');const update=e=>{const r=el.getBoundingClientRect();state[x]=Math.max(-1,Math.min(1,(e.clientX-r.left-r.width/2)/(r.width/2)));state[y]=Math.max(-1,Math.min(1,(e.clientY-r.top-r.height/2)/(r.height/2)));el.firstElementChild.style.transform='translate('+state[x]*35+'px,'+state[y]*35+'px)';};el.onpointerdown=e=>{if(pointer!==null)return;pointer=e.pointerId;el.setPointerCapture(pointer);update(e);};el.onpointermove=e=>{if(e.pointerId===pointer)update(e);};el.onlostpointercapture=()=>{pointer=null;state[x]=state[y]=0;el.firstElementChild.style.transform='';};}
for(const el of document.querySelectorAll('[data-action]')){el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);state[el.dataset.action]=true;};el.onlostpointercapture=()=>state[el.dataset.action]=false;}
function reset(){for(const k in state)state[k]=typeof state[k]==='boolean'?false:0;}
window.addEventListener('blur',reset);document.addEventListener('visibilitychange',reset);
setInterval(()=>{if(channel?.readyState==='open'&&channel.bufferedAmount<4096)channel.send(JSON.stringify(state));},33);
}else{
$('remote-create').onclick=run(async()=>{if(channel)throw Error('再接続するにはページを再読み込みしてください');bind(pc.createDataChannel('controls',{ordered:false,maxRetransmits:0}));await pc.setLocalDescription(await pc.createOffer());await gather();$('remote-out').value=encode(pc.localDescription);status('接続コードをスマホへ貼り付けてください');});
$('remote-connect').onclick=run(async()=>{await pc.setRemoteDescription(decode($('remote-in').value));status('接続中…');});
}

pc.onconnectionstatechange=()=>{if(['failed','disconnected','closed'].includes(pc.connectionState)){window.remoteInput=null;status('接続が途絶えた。Bluetooth PANの接続を確認してください。');}};
$('remote-copy').onclick=run(async()=>{await navigator.clipboard.writeText($('remote-out').value);status('コードをコピーした');});
$('remote-reset').onclick=()=>location.reload();
if(document.body.dataset.controller){$('remote-fullscreen').onclick=run(async()=>{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else status('ホーム画面に追加して全画面で起動してください');});if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});}
