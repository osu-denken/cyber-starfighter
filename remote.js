const $=id=>document.getElementById(id);
const encode=d=>btoa(JSON.stringify(d)),decode=s=>JSON.parse(atob(s.trim()));
const mobile=!!document.body.dataset.controller;
const slots=Array.from({length:2},()=>({pc:null,channel:null,input:null,out:'',in:'',status:'未接続',timer:null}));
window.remoteSlots=slots;
let selected=0;
const current=()=>slots[mobile?0:selected];
function paint(){renderQR();const s=current();$('remote-status').textContent=s.status;$('remote-out').value=s.out;$('remote-in').value=s.in;if(!mobile)$('remote-summary').textContent=slots.map((s,i)=>'スマホ'+(i+1)+'：'+(s.channel?.readyState==='open'?'接続済み':'未接続')).join(' / ');}
function status(s,msg){s.status=msg;if(s===current())$('remote-status').textContent=msg;if(!mobile)$('remote-summary').textContent=slots.map((s,i)=>'スマホ'+(i+1)+'：'+(s.channel?.readyState==='open'?'接続済み':'未接続')).join(' / ');}
function close(s){clearInterval(s.timer);const pc=s.pc,ch=s.channel;s.pc=null;s.channel=null;s.input=null;s.out='';s.in='';s.status='未接続';ch?.close();pc?.close();}
function create(s){close(s);const pc=new RTCPeerConnection({iceServers:[]});s.pc=pc;pc.onconnectionstatechange=()=>{if(s.pc!==pc)return;if(['failed','disconnected','closed'].includes(pc.connectionState)){s.input=null;status(s,'接続が途絶えた');}};return pc;}
async function gather(pc){if(pc.iceGatheringState==='complete')return;await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pc.removeEventListener('icegatheringstatechange',fn);reject(Error('候補の取得がタイムアウトした'));},15000);const fn=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',fn);resolve();}};pc.addEventListener('icegatheringstatechange',fn);fn();});}
function bind(s,c){s.channel=c;c.onopen=()=>{if(s.channel!==c)return;status(s,'接続済み');if(mobile)document.querySelector('details').open=false;stopScan();clearInterval(s.timer);s.timer=setInterval(async()=>{try{for(const r of (await s.pc.getStats()).values())if(r.type==='candidate-pair'&&r.state==='succeeded'&&r.nominated&&Number.isFinite(r.currentRoundTripTime)){status(s,'接続済み · RTT '+Math.round(r.currentRoundTripTime*1000)+' ms');break;}}catch{}},1500);};c.onclose=()=>{if(s.channel!==c)return;clearInterval(s.timer);s.input=null;status(s,'切断');};c.onerror=()=>{if(s.channel===c)status(s,'通信エラー');};if(!mobile)c.onmessage=e=>{if(s.channel!==c||typeof e.data!=='string'||e.data.length>2048)return;try{const d=JSON.parse(e.data),axis=k=>Number.isFinite(d[k])?Math.max(-1,Math.min(1,d[k])):0;s.input={x:axis('x'),z:axis('z'),a:axis('a'),b:axis('b'),up:!!d.up,down:!!d.down,fire:!!d.fire,boost:!!d.boost,missile:!!d.missile,back:!!d.back,pause:!!d.pause,time:performance.now()};}catch{}};}
const run=fn=>async()=>{const s=current();try{await fn(s);}catch(e){status(s,'接続エラー: '+e.message);}};
if(mobile){
$('remote-create').onclick=run(async s=>{const offer=decode($('remote-in').value);const pc=create(s);pc.ondatachannel=e=>bind(s,e.channel);await pc.setRemoteDescription(offer);await pc.setLocalDescription(await pc.createAnswer());await gather(pc);s.out=encode(pc.localDescription);paint();status(s,'PCで応答QRを読み取ってください');});
let channel;Object.defineProperty(window,'remoteMobileChannel',{get:()=>slots[0].channel});
const state={x:0,z:0,a:0,b:0};
for(const el of document.querySelectorAll('[data-axis]')){let pointer=null;const [x,y]=el.dataset.axis.split(',');const update=e=>{const r=el.getBoundingClientRect();state[x]=Math.max(-1,Math.min(1,(e.clientX-r.left-r.width/2)/(r.width/2)));state[y]=Math.max(-1,Math.min(1,(e.clientY-r.top-r.height/2)/(r.height/2)));el.firstElementChild.style.transform='translate('+state[x]*35+'px,'+state[y]*35+'px)';};el.onpointerdown=e=>{if(pointer!==null)return;pointer=e.pointerId;el.setPointerCapture(pointer);update(e);};el.onpointermove=e=>{if(e.pointerId===pointer)update(e);};el.onlostpointercapture=()=>{pointer=null;state[x]=state[y]=0;el.firstElementChild.style.transform='';};}
for(const el of document.querySelectorAll('[data-action]')){el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);state[el.dataset.action]=true;};el.onlostpointercapture=()=>state[el.dataset.action]=false;}
function reset(){for(const k in state)state[k]=typeof state[k]==='boolean'?false:0;}
window.addEventListener('blur',reset);document.addEventListener('visibilitychange',reset);
setInterval(()=>{if(window.remoteMobileChannel?.readyState==='open'&&window.remoteMobileChannel.bufferedAmount<4096)window.remoteMobileChannel.send(JSON.stringify(state));},33);
}else{
$('remote-slot').onchange=()=>{current().in=$('remote-in').value;selected=Number($('remote-slot').value);paint();};
$('remote-in').oninput=()=>current().in=$('remote-in').value;
$('remote-create').onclick=run(async s=>{const pc=create(s);bind(s,pc.createDataChannel('controls',{ordered:false,maxRetransmits:0}));await pc.setLocalDescription(await pc.createOffer());await gather(pc);if(s.pc!==pc)return;s.out=encode(pc.localDescription);if(s===current())paint();status(s,'スマホで接続QRを読み取ってください');});
$('remote-connect').onclick=run(async s=>{if(!s.pc)throw Error('先に接続コードを生成してください');await s.pc.setRemoteDescription(decode($('remote-in').value));status(s,'接続中…');});
}
$('remote-copy').onclick=run(async s=>{await navigator.clipboard.writeText(s.out);status(s,'コードをコピーした');});
$('remote-reset').onclick=()=>{close(current());paint();};
if(mobile){$('remote-fullscreen').onclick=run(async s=>{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else status(s,'ホーム画面に追加して全画面で起動してください');});if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});}
let stream=null,scanToken=0;
async function pack(value){if(!window.CompressionStream)return 'CS1:'+value;const bytes=new TextEncoder().encode(value);const compressed=await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();return 'CS2:'+btoa(String.fromCharCode(...new Uint8Array(compressed)));}
async function unpack(value){if(value.startsWith('CS1:'))return value.slice(4);if(!value.startsWith('CS2:'))throw Error('ゲームの接続QRではありません');const bytes=Uint8Array.from(atob(value.slice(4)),c=>c.charCodeAt(0));return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text();}
let qrToken=0;
async function renderQR(){const token=++qrToken,s=current(),box=$('remote-qr');box.hidden=true;if(!s.out)return;try{const payload=await pack(s.out);if(token!==qrToken)return;if(typeof window.qrcode!=='function')throw Error('QRライブラリ未取得');const q=window.qrcode(0,'L');q.addData(payload);q.make();$('remote-qr-image').src=q.createDataURL(5,20);$('remote-qr-hint').textContent=mobile?'PCでこの応答QRを読み取る':'スマホのコントローラー画面で読み取る';box.hidden=false;}catch(e){if(token===qrToken)status(s,'QR生成不可。手動接続を利用してください。');}}
function stopScan(){scanToken++;stream?.getTracks().forEach(t=>t.stop());stream=null;$('remote-video').srcObject=null;$('remote-scan').hidden=true;}
$('remote-stop-scan').onclick=stopScan;
$('remote-scan-button').onclick=run(async s=>{stopScan();const token=scanToken;if(!navigator.mediaDevices?.getUserMedia)throw Error('カメラ非対応。手動接続を利用してください');if(typeof window.jsQR!=='function')throw Error('QRライブラリ未取得');const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});if(token!==scanToken){media.getTracks().forEach(t=>t.stop());return;}stream=media;const video=$('remote-video');video.srcObject=media;$('remote-scan').hidden=false;await video.play();const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});async function scan(){if(token!==scanToken)return;try{if(video.readyState>=2){canvas.width=video.videoWidth;canvas.height=video.videoHeight;ctx.drawImage(video,0,0);const data=ctx.getImageData(0,0,canvas.width,canvas.height),result=window.jsQR(data.data,data.width,data.height,{inversionAttempts:'dontInvert'});if(result&&/^CS[12]:/.test(result.data)){const code=await unpack(result.data);if(token!==scanToken)return;stopScan();if(s!==current())return;$('remote-in').value=code;s.in=code;$(mobile?'remote-create':'remote-connect').click();return;}}}catch(e){stopScan();status(s,'QR読み取りエラー: '+e.message);return;}setTimeout(scan,150);}scan();});
window.addEventListener('pagehide',stopScan);
if(!mobile)$('remote-slot').addEventListener('change',stopScan);
paint();
