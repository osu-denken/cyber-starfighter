const status=document.getElementById('offline-status'), loading=document.getElementById('loading-overlay'), message=document.getElementById('loading-message'), bar=document.getElementById('loading-bar'), skip=document.getElementById('loading-skip');
const title=document.getElementById('start-overlay');
const timeout=(promise,ms)=>Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(new Error('timeout')),ms))]);
const load=src=>timeout(new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=reject;document.head.append(s);}),30000);
let worker, pending=new Map(), sequence=0, modelLoadPromise=null;
function stopWorker(){worker?.terminate();worker=null;for(const p of pending.values())p.reject(new Error('AI worker stopped'));pending.clear();}
function request(type,args={},progress){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject,progress});worker.postMessage({id,type,...args});});}
window.resetAiModel=()=>{stopWorker();modelLoadPromise=null;};
window.loadAiModel=()=>{
 if(modelLoadPromise)return modelLoadPromise;
 modelLoadPromise=(async()=>{
 stopWorker();worker=new Worker('./ai-worker.js',{type:'module'});
 worker.onmessage=({data:m})=>{if(m.type==='progress'){for(const p of pending.values())p.progress?.(m.progress);return;}const p=pending.get(m.id);if(!p)return;pending.delete(m.id);m.ok?p.resolve(m.result):p.reject(new Error(m.error));};
 worker.onerror=()=>stopWorker();
 window.TransformersLib={pipeline:async(_task,_model,opts)=>{await timeout(request('init',{},p=>{opts.progress_callback?.(p);if(Number.isFinite(p.progress)){message.textContent='AIモデルを準備中… '+Math.round(p.progress)+'%';bar.style.width=(60+p.progress*.4)+'%';}}),120000);return (input,labels)=>timeout(request('infer',{input,labels}),20000);}};
 await window.initLocalAI();
 })().catch(e=>{stopWorker();modelLoadPromise=null;document.getElementById('btn-retry-ai').hidden=false;console.warn(e);});
 return modelLoadPromise;
};
document.getElementById('btn-retry-ai').onclick=()=>window.loadAiModel();
let titleShown=false;
function showTitle(){if(titleShown)return;titleShown=true;loading.classList.add('hidden');title.classList.remove('hidden');}
skip.onclick=()=>{stopWorker();showTitle();};
if('serviceWorker'in navigator){navigator.serviceWorker.register('./sw.js').then(()=>{status.textContent='オフライン保存を準備中';return navigator.serviceWorker.ready;}).then(()=>status.textContent='ゲーム本体を保存済み').catch(()=>status.textContent='オフライン準備失敗');}
try{
 message.textContent='3Dエンジンを読み込み中…';bar.style.width='15%';
 await load('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js');
 message.textContent='ゲームを準備中…';bar.style.width='40%';
 try{await load('https://cdnjs.cloudflare.com/ajax/libs/tone/14.8.49/Tone.js');}catch{}
 await load('./game.js?v=18');
 const start=document.getElementById('btn-start-game');start.disabled=false;start.textContent='出撃する';
 if(document.getElementById('btn-toggle-ai').getAttribute('aria-pressed')==='true'){
 message.textContent='AIモデルを準備中…';bar.style.width='60%';skip.hidden=false;
 await window.loadAiModel();
 }
 bar.style.width='100%';showTitle();
}catch(e){message.textContent='読み込みに失敗した。再読み込みしてください。';console.error(e);}
let installPrompt;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;document.getElementById('install').hidden=false;});document.getElementById('install').onclick=()=>installPrompt?.prompt();
