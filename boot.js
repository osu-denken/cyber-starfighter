const status=document.getElementById('offline-status'), loading=document.getElementById('loading-overlay'), message=document.getElementById('loading-message'), bar=document.getElementById('loading-bar'), skip=document.getElementById('loading-skip');
const title=document.getElementById('start-overlay');
const timeout=(promise,ms)=>Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(new Error('timeout')),ms))]);
const load=src=>timeout(new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=reject;document.head.append(s);}),30000);
const tacticSelect=document.getElementById('tactic-model');tacticSelect.value=localStorage.getItem('cyber-tactic-model')||'mobilebert';if(!tacticSelect.value)tacticSelect.value='mobilebert';
let worker, pending=new Map(), sequence=0, modelLoadPromise=null;
function stopWorker(){worker?.terminate();worker=null;for(const p of pending.values())p.reject(new Error('AI worker stopped'));pending.clear();}
function request(type,args={},progress){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject,progress});worker.postMessage({id,type,...args});});}
window.resetAiModel=()=>{stopWorker();modelLoadPromise=null;};
window.loadAiModel=()=>{
 if(tacticSelect.value==='rules')return Promise.resolve();
 if(modelLoadPromise)return modelLoadPromise;
 modelLoadPromise=(async()=>{
 stopWorker();worker=new Worker('./ai-worker.js?v=69',{type:'module'});
 worker.onmessage=({data:m})=>{if(m.type==='progress'){for(const p of pending.values())p.progress?.(m.progress);return;}const p=pending.get(m.id);if(!p)return;pending.delete(m.id);m.ok?p.resolve(m.result):p.reject(new Error(m.error));};
 worker.onerror=()=>stopWorker();
 window.TransformersLib={pipeline:async(_task,_model,opts)=>{await timeout(request('init',{model:tacticSelect.value},p=>{opts.progress_callback?.(p);if(Number.isFinite(p.progress)){message.textContent='AIモデルを準備中… '+Math.round(p.progress)+'%';bar.style.width=(60+p.progress*.4)+'%';}}),120000);return (input,labels)=>timeout(request('infer',{input,labels}),20000);}};
 await window.initLocalAI();
 })().catch(e=>{stopWorker();modelLoadPromise=null;document.getElementById('btn-retry-ai').hidden=false;console.warn(e);});
 return modelLoadPromise;
};
document.getElementById('btn-retry-ai').onclick=()=>window.loadAiModel();
tacticSelect.onchange=async()=>{tacticSelect.disabled=true;try{localStorage.setItem('cyber-tactic-model',tacticSelect.value);await modelLoadPromise;window.resetAiModel();window.clearTacticClassifier?.();if(tacticSelect.value!=='rules'&&document.getElementById('btn-toggle-ai').getAttribute('aria-pressed')==='true')await window.loadAiModel();else document.getElementById('ai-advice-text').textContent='ルールベースで戦術を判断する。';}finally{tacticSelect.disabled=false;}};
let titleShown=false;
function showTitle(){if(titleShown)return;titleShown=true;loading.classList.add('hidden');title.classList.remove('hidden');}
skip.onclick=()=>{stopWorker();showTitle();};
if('serviceWorker'in navigator){navigator.serviceWorker.register('./sw.js').then(()=>{status.textContent='オフライン保存を準備中';return navigator.serviceWorker.ready;}).then(()=>status.textContent='ゲーム本体を保存済み').catch(()=>status.textContent='オフライン準備失敗');}
try{
 message.textContent='3Dエンジンを読み込み中…';bar.style.width='15%';
 await load('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js');
 message.textContent='ゲームを準備中…';bar.style.width='40%';
 try{await load('https://cdnjs.cloudflare.com/ajax/libs/tone/14.8.49/Tone.js');}catch{}
 window.cyberGameModules=Object.assign({},await import('./game/controllers.js?v=69'),await import('./game/stages.js?v=69'),await import('./game/ranking.js?v=69'),await import('./game/resources.js?v=69'),await import('./game/players.js?v=69'));
 await load('./game.js?v=69');
 const start=document.getElementById('btn-start-game');start.disabled=false;start.textContent='出撃する';
 if(document.getElementById('btn-toggle-ai').getAttribute('aria-pressed')==='true'){
 message.textContent='AIモデルを準備中…';bar.style.width='60%';skip.hidden=false;
 await window.loadAiModel();
 }
 bar.style.width='100%';showTitle();
}catch(e){message.textContent='読み込みに失敗した。再読み込みしてください。';console.error(e);}
let installPrompt;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;document.getElementById('install').hidden=false;});document.getElementById('install').onclick=()=>installPrompt?.prompt();

const dialogueSelect=document.getElementById('dialogue-model');dialogueSelect.value=localStorage.getItem('cyber-dialogue-model')==='smol'?'smol':'qwen';dialogueSelect.onchange=()=>{localStorage.setItem('cyber-dialogue-model',dialogueSelect.value);if(dialogueToggle.checked)startDialogue();};
const dialogueToggle=document.getElementById('dialogue-enabled'),dialogueStatus=document.getElementById('dialogue-status');let dialogueWorker,dialogueReady=false,dialoguePending=null,dialogueId=0,dialogueTimer;
function stopDialogue(){clearTimeout(dialogueTimer);dialogueWorker?.terminate();dialogueWorker=null;dialogueReady=false;dialoguePending?.resolve('');dialoguePending=null;}
function startDialogue(){stopDialogue();dialogueStatus.textContent='モデル準備中…';try{dialogueWorker=new Worker('./dialogue-worker.js?v=69',{type:'module'});dialogueWorker.onmessage=({data:m})=>{if(m.progress){dialogueStatus.textContent=m.progress.status==='progress'?'ダウンロード中：'+(m.progress.file||'モデル')+' '+Math.round(m.progress.progress||0)+'%':m.progress.status==='done'?'ファイル取得完了・初期化中…':'モデル準備中：'+(m.progress.file||m.progress.status||'初期化');return;}if(m.ready){clearTimeout(dialogueTimer);dialogueReady=true;dialogueStatus.textContent='生成AI準備完了';return;}if(m.error){stopDialogue();dialogueStatus.textContent='生成AIエラー（定型文を使用）：'+m.error;return;}if(dialoguePending?.id===m.id){clearTimeout(dialogueTimer);dialoguePending.resolve(m.line||'');dialoguePending=null;}};dialogueWorker.onerror=e=>{stopDialogue();dialogueStatus.textContent='読み込み失敗（定型文を使用）：'+(e.message||'Workerエラー');};dialogueTimer=setTimeout(()=>{stopDialogue();dialogueStatus.textContent='準備タイムアウト（定型文を使用）';},240000);dialogueWorker.postMessage({type:'init',model:dialogueSelect.value});}catch{stopDialogue();dialogueStatus.textContent='利用不可';}}
dialogueToggle.checked=localStorage.getItem('cyber-dialogue')==='true';dialogueToggle.onchange=()=>{localStorage.setItem('cyber-dialogue',String(dialogueToggle.checked));if(dialogueToggle.checked)startDialogue();else{stopDialogue();dialogueStatus.textContent='無効';}};if(dialogueToggle.checked)startDialogue();
window.dialogueAvailable=()=>dialogueReady&&!dialoguePending;
window.generateDialogue=message=>{if(!dialogueReady||dialoguePending){window.dialogueLastReason=dialoguePending?'生成処理中':'モデル未準備';return Promise.resolve('');}window.dialogueLastReason='生成失敗';return new Promise(resolve=>{const id=++dialogueId;dialoguePending={id,resolve};dialogueTimer=setTimeout(()=>{window.dialogueLastReason='タイムアウト';stopDialogue();dialogueStatus.textContent='生成タイムアウト（定型文を使用）';},120000);dialogueWorker.postMessage({type:'generate',id,message});});};

document.getElementById('offline-check').onclick=async()=>{const el=document.getElementById('offline-report');try{const urls=['./game/players.js?v=69','./game/resources.js?v=69','./game/controllers.js?v=69','./game/stages.js?v=69','./game/ranking.js?v=69','./index.html','./style.css?v=69','./boot.js?v=69','./game.js?v=69','./ai-worker.js?v=69','./dialogue-worker.js?v=69','https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js','https://cdnjs.cloudflare.com/ajax/libs/tone/14.8.49/Tone.js'];const rows=await Promise.all(urls.map(async u=>(await caches.match(new URL(u,location.href).href)?'保存あり ':'未確認 ')+u));const estimate=await navigator.storage?.estimate?.();el.textContent=['SW制御: '+(navigator.serviceWorker?.controller?'あり':'なし'),...rows,'戦術AI: '+(document.getElementById('ai-tactic-badge')?.textContent||'状態不明'),'文章生成AI: '+dialogueStatus.textContent,estimate?'保存容量: '+Math.round(estimate.usage/1048576)+' MB':'','完全なオフライン動作は通信を切って再起動し確認すること'].join('\n');}catch(e){el.textContent=String(e);}};

document.getElementById('dialogue-test').onclick=async()=>{const el=document.getElementById('dialogue-test-result');if(!dialogueToggle.checked){el.textContent='文章生成AIをONにしてください';return;}el.textContent='生成中…';const t=performance.now();try{const line=await window.generateDialogue('敵機3機を発見。自機HP80、僚機HP90。援護を開始する。');el.textContent=line?'【AI生成】'+line+'（'+((performance.now()-t)/1000).toFixed(1)+'秒）':'生成できなかった：'+(window.dialogueLastReason||'不明')+' / '+dialogueStatus.textContent;}catch(e){el.textContent=String(e);}};

const musicToggle=document.getElementById('music-enabled');musicToggle.checked=localStorage.getItem('cyber-music')!=='false';musicToggle.onchange=()=>localStorage.setItem('cyber-music',String(musicToggle.checked));

const settingsTabs=[...document.querySelectorAll('[data-settings-tab]')];for(const tab of settingsTabs)tab.onclick=()=>{for(const t of settingsTabs)t.setAttribute('aria-pressed',String(t===tab));for(const page of document.querySelectorAll('[data-settings-page]'))page.hidden=page.dataset.settingsPage!==tab.dataset.settingsTab;document.querySelector('.settings-scroll').scrollTop=0;};

const tacticSizes={mobilebert:'約 25–40 MB',distilbert:'約 65–90 MB',bart:'約 400–500 MB',rules:'0 MB'};
const dialogueSizes={qwen:'約 300–500 MB',smol:'約 100–200 MB'};
function showModelSizes(){document.getElementById('tactic-size').textContent='モデル容量の目安（q8）：'+tacticSizes[tacticSelect.value];document.getElementById('dialogue-size').textContent='モデル容量の目安（q4）：'+dialogueSizes[dialogueSelect.value];}
tacticSelect.addEventListener('change',showModelSizes);dialogueSelect.addEventListener('change',showModelSizes);showModelSizes();
document.getElementById('tactic-test').onclick=async()=>{const button=document.getElementById('tactic-test'),out=document.getElementById('tactic-test-result');button.disabled=true;tacticSelect.disabled=true;try{if(tacticSelect.value==='rules'){out.textContent='ルールベース：モデル推論なし';return;}out.textContent='モデル準備中…';await window.loadAiModel();if(!worker)throw Error('モデルを準備できなかった');const samples=[];for(const hp of [20,80,45]){out.textContent='計測中 '+(samples.length+1)+'/3';const t=performance.now();await timeout(request('infer',{input:'Starfighter shield health is '+hp+' percent. Active enemy targets: 3.',labels:['critical danger and low health requiring defensive evasion','safe condition ready for aggressive attack','final seconds urgent rush']}),30000);samples.push(performance.now()-t);}out.textContent='平均 '+Math.round(samples.reduce((a,b)=>a+b,0)/samples.length)+' ms / 3回（初回 '+Math.round(samples[0])+' ms）';}catch(e){out.textContent='計測失敗：'+e.message;}finally{button.disabled=false;tacticSelect.disabled=false;}};
document.getElementById('model-cache-check').onclick=async()=>{const out=document.getElementById('model-cache-report');out.textContent='確認中…';try{const models=new Map(),seen=new Set();for(const name of await caches.keys()){const cache=await caches.open(name);for(const req of await cache.keys()){const u=new URL(req.url);if(u.hostname!=='huggingface.co'||!u.pathname.includes('/resolve/')||seen.has(req.url))continue;seen.add(req.url);const key=u.pathname.split('/resolve/')[0].slice(1);const res=await cache.match(req);const n=Number(res?.headers.get('content-length'));const row=models.get(key)||{bytes:0,unknown:0,files:0};row.files++;if(n>0)row.bytes+=n;else row.unknown++;models.set(key,row);}}const rows=[...models].map(([key,v])=>key+'：'+(v.bytes/1048576).toFixed(1)+' MiB'+(v.unknown?'（容量不明 '+v.unknown+' ファイルを除く）':'')+' / '+v.files+' ファイル');const estimate=await navigator.storage?.estimate?.();out.textContent=[...rows.length?rows:['Cache Storage内のモデルを確認できなかった'],estimate?'サイト全体の保存量：'+Math.round(estimate.usage/1048576)+' MiB':'','容量は取得可能なヘッダーから集計。完全な保存・オフライン動作を保証しない。'].join('\n');}catch(e){out.textContent='確認失敗：'+e.message;}};
