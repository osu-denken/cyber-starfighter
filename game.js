const {connectedPads,controllerSources,remotePad,sourcePad,sourceConnected,stages,rankings,addRanking,renameRanking,createResourceManager,applyDamage,updateRescue,resetRescue,createPlayerState}=window.cyberGameModules;

        /**
         * 3D Gamepad Tester & Cyber Starfighter
         * Nintendo Switch Joy-Con や各種Bluetoothコントローラーの動作検証用3D戦闘機ゲーム
         */

        // --- グローバル変数・状態管理 ---
        let scene, camera, renderer;
        let droneCore, leftWing, rightWing, thrusterLight;
        let leftFlame, rightFlame, shieldAuraMesh;
        let targets = [];
        let lasers = [];
        let enemyBullets = [];
        let dropItems = [];
        let particles = [];
        let boostTrails = [];
        let gridHelper;
        let aiWingman = null;
        let aiWingmanState = {
            velocity: new THREE.Vector3(),
            shootCooldown: 0,
            orbitAngle: 0
        };

        let activeGamepadIndex = null;
        let score = 0;
        let killsCount = 0;
        const GAME_DURATION = 300.0;
        const WAVE_COUNT = 10;
        let wave = 1, waveDelay = 0;
        let gameMode='stage', routeIndex=0, routeFighting=false, routeWorld=null, routeGate=null;
        let stageIndex=0;
        let routePoints=stages[0].points.map(p=>new THREE.Vector3(...p));
        let routeNames=stages[0].areas;
        function selectStage(index){
            stageIndex=index;routePoints=stages[index].points.map(p=>new THREE.Vector3(...p));routeNames=stages[index].areas;
            gameMode='stage';document.getElementById('stage-overlay').classList.add('hidden');startNewGame();
        }
        function openStageSelect(){
            const unlocked=Math.max(0,Math.min(stages.length-1,Number(localStorage.getItem('cyber-unlocked-stage'))||0));
            const list=document.getElementById('stage-list');list.replaceChildren();
            stages.forEach((stage,i)=>{
                const b=document.createElement('button');b.type='button';b.disabled=i>unlocked;
                const cleared=localStorage.getItem('cyber-cleared-'+i)==='true';
                b.textContent=String(i+1).padStart(2,'0')+'　'+stage.name+(cleared?'　CLEAR':i>unlocked?'　未解放':'');
                const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 140 60');svg.setAttribute('aria-hidden','true');const line=document.createElementNS(svg.namespaceURI,'polyline');line.setAttribute('points',[[0,0,0],...stage.points].map(p=>`${70+p[0]*.8},${5-p[2]*.09}`).join(' '));line.setAttribute('fill','none');line.setAttribute('stroke','#'+stage.color.toString(16));line.setAttribute('stroke-width','2');svg.append(line);b.prepend(svg);b.classList.add('stage-preview');b.onclick=()=>selectStage(i);list.append(b);
            });
            document.getElementById('start-overlay').classList.add('hidden');document.getElementById('stage-overlay').classList.remove('hidden');
        }
        let wingmanHP=100,wingmanInvulnerable=0,radioSequence=0;
        function restoreWingman(full=false){if(full){humanPlayers[0].rescuePoint=null;humanPlayers[0].rescueTicks=0;}else if(coop&&humanPlayers[0].hp<=0&&humanPlayers[1].ship){reviveP1(30);}wingmanHP=full?100:Math.min(100,wingmanHP+30);wingmanInvulnerable=0;if(isAiEnabled)spawnAiWingman();if(coop){humanPlayers[1].rescuePoint=null;humanPlayers[1].rescueTicks=0;humanPlayers[1].hp=full?100:Math.min(100,humanPlayers[1].hp+30);humanPlayers[1].invulnerable=0;spawnCoop();}}
        function damageWingman(){if(!aiWingman||wingmanInvulnerable>0)return;wingmanHP=Math.max(0,wingmanHP-15);wingmanInvulnerable=45;createExplosion(aiWingman.position,0xb8a2ff);if(!wingmanHP){removeAiWingman();radio('僚機が撃墜された。次のエリアで復帰する。',false);}else if(wingmanHP<=30)radio('損傷が大きい。回避を優先する。');}
        let radioUntil=0;
        let radioGeneration=null;
        function radio(message,generate=true,generatedOnly=false){
            const el=document.getElementById('mission-radio'),seq=++radioSequence;
            const show=(line,kind='定型文')=>{if(!isGameActive)return;el.dataset.source=kind;el.textContent=(isAiEnabled&&wingmanHP>0?'AI：':'管制：')+line;el.hidden=false;radioUntil=performance.now()+10000;};
            if(!demoMode&&localStorage.getItem('cyber-dialogue')==='true'&&isAiEnabled&&generate&&wingmanHP>0&&window.generateDialogue&&window.dialogueAvailable?.()&&!radioGeneration){
                const token={};radioGeneration=token;
                window.generateDialogue('状況: '+message+'。自機HP '+humanPlayers[0].hp+(coop?'、2PのHP '+humanPlayers[1].hp:'')+'、僚機HP '+wingmanHP+'、残敵 '+targets.length+'、戦術 '+({AGGRESSIVE:'積極攻撃',EVASIVE:'回避と護衛',FINAL_RUSH:'総攻撃',BALANCED:'攻守の均衡'}[currentTacticMode]||'通常戦術')).then(line=>{if(radioGeneration!==token)return;if(line)show(line,'AI生成');else if(!generatedOnly&&seq===radioSequence)show(message);}).catch(()=>{if(!generatedOnly&&radioGeneration===token&&seq===radioSequence)show(message);}).finally(()=>{if(radioGeneration===token)radioGeneration=null;});
            }else if(!generatedOnly)show(message);
        }
        function addStructure(p,kind){
            const group=new THREE.Group();group.position.copy(p);routeWorld.add(group);
            const hull=new THREE.MeshPhongMaterial({color:[0x34485e,0x60403a,0x41385f][stageIndex],emissive:[0x0c1828,0x281008,0x1a1034][stageIndex],shininess:70});
            const light=new THREE.MeshBasicMaterial({color:kind===2?0xff5267:0x6de6ff});
            function part(geo,mat,x,y,z){const mesh=new THREE.Mesh(geo,mat);mesh.position.set(x,y,z);group.add(mesh);return mesh;}
            if(kind===0){
                for(const sign of [-1,1]){
                    part(new THREE.BoxGeometry(7,22,12),hull,sign*19,0,0);
                    part(new THREE.BoxGeometry(.4,17,.5),light,sign*15.3,0,6.1);
                }
                part(new THREE.BoxGeometry(45,4,12),hull,0,15,0);
            }else if(kind===2){
                for(const sign of [-1,1]){
                    part(new THREE.BoxGeometry(12,28,22),hull,sign*30,0,0);
                    for(let j=0;j<5;j++)part(new THREE.BoxGeometry(8,.5,.3),light,sign*30,j*4-8,11.2);
                }
            }else{
                part(new THREE.CylinderGeometry(10,16,22,8),hull,0,0,-28).rotation.x=Math.PI/2;
                for(let i=0;i<8;i++){const a=i*Math.PI/4;part(new THREE.BoxGeometry(3,3,14),light,Math.cos(a)*20,Math.sin(a)*20,-28);}
            }
        }
        let hazardNext=0,coopHazardNext=0;
        function updateStageHazards(now){if(!isGameActive||gameMode!=='stage'||!routeWorld)return;let danger=false,coopDanger=false;for(const o of routeWorld.children){if(!o.userData.hazard)continue;o.rotation.z=now*.0005;const d=humanPlayers[0].position.distanceTo(o.position);if(d<o.userData.hazard){danger=true;if(now>hazardNext){hazardNext=now+1200;damagePlayer(6);}}if(humanPlayers[1].ship&&humanPlayers[1].ship.position.distanceTo(o.position)<o.userData.hazard){coopDanger=true;if(now>coopHazardNext){coopHazardNext=now+1200;damageCoop(6);}}}const warning=document.getElementById('hazard-warning');warning.hidden=!danger&&!coopDanger;warning.textContent=(coop?(danger&&coopDanger?'1P・2P：':danger?'1P：':'2P：'):'')+'危険宙域 — 離脱せよ';}
        function resolveRouteCollision(position=humanPlayers[0].position,velocity=humanPlayers[0].velocity,damage=damagePlayer){
            if(!routeWorld||gameMode!=='stage')return;
            for(const rock of routeWorld.children){
                const radius=rock.userData.collisionRadius;
                if(!radius)continue;
                const delta=position.clone().sub(rock.position);
                const distance=delta.length(), min=radius+1.1;
                if(distance>=min)continue;
                if(distance<.001)delta.set(1,0,0);else delta.divideScalar(distance);
                position.copy(rock.position).addScaledVector(delta,min);
                velocity.multiplyScalar(.15);
                damage(8);
                break;
            }
        }
        const resourceManager=createResourceManager(()=>scene);
        function retireObject(object){resourceManager.retire(object);}
        function releaseRetired(){resourceManager.release();}
        function clearRouteWorld(){
            if(routeWorld){scene.remove(routeWorld);routeWorld.traverse(o=>{o.geometry?.dispose();if(o.material&&!Array.isArray(o.material))o.material.dispose();});routeWorld=null;routeGate=null;}
        }
        function buildRouteWorld(){
            clearRouteWorld();
            if(gameMode!=='stage')return;
            routeWorld=new THREE.Group();scene.add(routeWorld);
            const path=[new THREE.Vector3(0,4,18),...routePoints];
            const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(path),new THREE.LineDashedMaterial({color:0x4fcbe7,dashSize:3,gapSize:6,transparent:true,opacity:.35}));line.computeLineDistances();routeWorld.add(line);
            for(let i=0;i<routePoints.length;i++){
                const p=routePoints[i];
                const gate=new THREE.Mesh(new THREE.TorusGeometry(11,.25,8,48),new THREE.MeshBasicMaterial({color:stages[stageIndex].color,transparent:true,opacity:i===0?.85:.3}));
                gate.position.copy(p);routeWorld.add(gate);gate.userData.routeIndex=i;
                if(i!==1)addStructure(p,i);
                for(let j=0;j<(i===1?[30,22,38][stageIndex]:[5,8,10][stageIndex]);j++){
                    const angle=j*2.39996+i;
                    const rock=new THREE.Mesh(new THREE.IcosahedronGeometry(3+(j%4)*2,0),new THREE.MeshPhongMaterial({color:[0x344454,0x62443c,0x514565][stageIndex],flatShading:true}));
                    rock.position.copy(p).add(new THREE.Vector3(Math.cos(angle)*(24+j%3*10),Math.sin(angle)*25,(j-(i===1?15:2))*7));rock.rotation.set(j,i,j*.7);rock.userData.collisionRadius=3+(j%4)*2;routeWorld.add(rock);
                }
            }
            if(stageIndex>0){for(let i=0;i<3;i++){const p=routePoints[i].clone().lerp(routePoints[i+1],.5).add(new THREE.Vector3(i%2?8:-8,0,0));const field=new THREE.Mesh(new THREE.SphereGeometry(13,16,12),new THREE.MeshBasicMaterial({color:stageIndex===1?0xff7040:0xb48aff,wireframe:true,transparent:true,opacity:.22}));field.position.copy(p);field.userData.hazard=13;routeWorld.add(field);}}
            const station=new THREE.Mesh(new THREE.TorusGeometry(24,2,8,48),new THREE.MeshPhongMaterial({color:0x3b536c,emissive:0x17394c}));station.position.copy(routePoints[3]).add(new THREE.Vector3(0,0,-30));routeWorld.add(station);
        }
        function updateRouteHUD(){
            const progress=document.getElementById('route-progress');progress.hidden=gameMode!=='stage';for(const [i,node] of Array.from(progress.children).entries()){node.classList.toggle('done',i<routeIndex);node.classList.toggle('current',i===routeIndex);node.textContent=(i+1)+' '+(routeNames[i]||'');}
            const el=document.getElementById('route-objective');
            el.hidden=gameMode!=='stage';
            if(el.hidden)return;
            const p=routePoints[routeIndex];
            document.getElementById('route-text').textContent=(!coop&&routeInstruction(humanPlayers[0].ship.position).startsWith('先行'))?'先行しすぎ — '+routeNames[routeIndex]+'へ戻れ':routeFighting?(routeIndex===3?'敵旗艦を撃破せよ':'敵部隊を撃破せよ'):routeNames[routeIndex]+'へ向かえ';
            document.getElementById('route-distance').textContent=routeFighting?'':Math.round(humanPlayers[0].ship.position.distanceTo(p))+' m';
            document.getElementById('wave-display').textContent=(routeIndex+1)+' / '+routePoints.length;
            if(routeWorld)routeWorld.children.forEach(o=>{if(o.userData.routeIndex!==undefined){o.visible=o.userData.routeIndex>=routeIndex;o.material.opacity=o.userData.routeIndex===routeIndex?.95:.15;}});
        }
        function beginMission(){
            arenaDecor.visible=gameMode==='challenge';scene.fog.density=gameMode==='stage'?.0018:.005;
            if(gameMode==='challenge'){deployWave();return;}
            routeIndex=0;routeFighting=false;if(!routeWorld)buildRouteWorld();updateWaveHUD();radio(stages[stageIndex].name+'へ出撃。ゲートを目印に進もう。');
        }
        function updateRoute(){
            if(routeFighting){
                if(routeIndex===routePoints.length-1?targets.some(t=>t.userData.isBoss):targets.length)return;
                if(routeIndex===routePoints.length-1){localStorage.setItem('cyber-cleared-'+stageIndex,'true');localStorage.setItem('cyber-unlocked-stage',String(Math.max(Number(localStorage.getItem('cyber-unlocked-stage'))||0,Math.min(stageIndex+1,stages.length-1))));endGame('MISSION COMPLETE');return;}
                routeIndex++;routeFighting=false;restoreWingman();humanPlayers[0].hp=Math.min(MAX_PLAYER_HP,humanPlayers[0].hp+20);if(humanPlayers[1].ship)humanPlayers[1].hp=Math.min(100,humanPlayers[1].hp+20);updatePlayerHPUI();radio(['','小惑星帯に入る。岩にぶつからないように。','敵の防衛施設が見えてきた。警戒して進もう。','敵旗艦を捕捉した。最後の戦闘だ。'][routeIndex]);
            }else if((humanPlayers[0].hp>0&&humanPlayers[0].ship.position.distanceTo(routePoints[routeIndex])<12)||(humanPlayers[1].ship&&humanPlayers[1].ship.position.distanceTo(routePoints[routeIndex])<12)){
                routeFighting=true;wave=routeIndex+1;
                const p=routePoints[routeIndex];
                for(let i=0;i<3+routeIndex+stageIndex;i++){
                    spawnTarget(routeIndex===3&&i===0);
                    targets[targets.length-1].position.copy(p).add(new THREE.Vector3(Math.cos(i*2.4)*22,Math.sin(i*2.4)*6,-25-Math.sin(i*2.4)*12));
                }
                updateWaveHUD();radio(routeIndex===3?'敵旗艦だ。集中攻撃で撃破しよう。':'敵部隊を捕捉。援護する。');
            }
        }
        function updateWaveHUD() {
            document.getElementById('wave-display').textContent = `${wave} / ${WAVE_COUNT}`;
            document.getElementById('enemy-count').textContent = targets.length;
        }
        function deployWave() {
            for (let i = 0; i < Math.min(10,3 + wave); i++) spawnTarget(wave === WAVE_COUNT && i === 0);
            updateWaveHUD();
            showToast(wave === WAVE_COUNT ? 'FINAL WAVE — DREADNOUGHT' : `WAVE ${wave} — ENGAGE`);
        }
        let timeLeft = GAME_DURATION;
        let isGameActive = false;
        let isGameOver = false;
        let lastFrameTime = performance.now();
        let gameOverTimestamp = 0;

        // 自機シールド（体力）管理
        const MAX_PLAYER_HP = 100;
        const humanPlayers=[createPlayerState(0,MAX_PLAYER_HP,THREE.Vector3),createPlayerState(1,MAX_PLAYER_HP,THREE.Vector3)];

        

        // ブースターエネルギー管理
        const MAX_BOOST = 100;
        let boostEnergy = MAX_BOOST;
        let boostOverheat = false;
        let unlimitedBoostTimer = 0;

        let audioInitialized = false;
        let shootSynth, hitSynth, explosionSynth, damageSynth, pickupSynth;

        // 自機の物理・姿勢状態
        

        // --- Transformers.js ローカルAI副官システム ---
        let aiClassifier = null;
        let isAiEnabled = localStorage.getItem('cyber-ai-enabled') !== 'false';
        let isAiLoading = false;
        let isAiThinking = false;
        let currentTacticMode = 'BALANCED'; // 'AGGRESSIVE' | 'EVASIVE' | 'FINAL_RUSH' | 'BALANCED'
        let lastAiEvalTime = 0;

        // 僚機は標準で有効。推論モデルを読み込む前もルールベースで援護する。
        async function initLocalAI() {
            if (isAiLoading || aiClassifier || !window.TransformersLib) return;
            isAiLoading = true;
            const progressWrap = document.getElementById('ai-progress-wrap');
            const progressBar = document.getElementById('ai-progress-bar');
            progressWrap.classList.remove('hidden');
            document.getElementById('btn-retry-ai').hidden = true;
            updateAiToggleButton();

            try {
                aiClassifier = await window.TransformersLib.pipeline(
                    'zero-shot-classification',
                    'Xenova/mobilebert-uncased-mnli',
                    {
                        progress_callback: info => {
                            if (info.status === 'progress' && Number.isFinite(info.progress)) {
                                progressBar.style.width = `${Math.round(info.progress)}%`;
                            }
                        }
                    }
                );
                isAiLoading = false;
                progressWrap.classList.add('hidden');
                updateAiToggleButton();
                // 推論は出撃後に開始する。
            } catch (err) {
                console.warn('Transformers.js model unavailable; continuing with fallback tactics:', err);
                isAiLoading = false;
                progressWrap.classList.add('hidden');
                document.getElementById('btn-retry-ai').hidden = false;
                updateAiToggleButton();
                document.getElementById('ai-advice-text').textContent =
                    '推論モデルの取得に失敗したため、ルールベースの戦術AIで援護中。';
                throw err; // 取得の再試行が可能なよう起動側にも失敗を通知する。
            }
        }

        function updateAiToggleButton() {
            const button = document.getElementById('btn-toggle-ai');
            const badge = document.getElementById('ai-tactic-badge');
            const advice = document.getElementById('ai-advice-text');
            const intro = document.getElementById('wingman-status');
            const indicator = document.querySelector('.wingman-dot');
            button.textContent = isAiEnabled ? 'ON' : 'OFF';
            button.setAttribute('aria-pressed', String(isAiEnabled));
            indicator.classList.toggle('inactive', !isAiEnabled);
            document.getElementById('ai-status-dot').classList.toggle('inactive', !isAiEnabled);

            if (isAiEnabled) {
                spawnAiWingman();
                const state = aiClassifier ? 'ローカルAI稼働中'
                    : isAiLoading ? 'モデル準備中・僚機は援護中'
                    : '戦術AIで援護中';
                intro.textContent = 'AI僚機：' + state;
                badge.textContent = state;
                advice.textContent = aiClassifier
                    ? 'ブラウザ内の推論モデルが戦況に応じて行動する。'
                    : 'モデル準備中もルールベースで援護する。';
            } else {
                intro.textContent = 'AI僚機：OFF';
                badge.textContent = '僚機は待機中';
                advice.textContent = 'ONにすると僚機が援護する。';
                removeAiWingman();
            }
        }

        window.initLocalAI = initLocalAI;
        window.clearTacticClassifier=()=>{aiClassifier=null;updateAiToggleButton();};

        async function evaluateTacticsWithAI(force = false) {
            if (!isGameActive || !isAiEnabled || isAiThinking || wingmanCommand !== 0) return;
            const now = performance.now();
            if (!force && now - lastAiEvalTime < 12000) return; // 4.5秒ごとに戦況判断

            lastAiEvalTime = now;
            if (!aiClassifier) {
                currentTacticMode = humanPlayers[0].hp < 45 ? 'EVASIVE'
                    : timeLeft < 15 ? 'FINAL_RUSH' : 'AGGRESSIVE';
                return;
            }
            isAiThinking = true;

            const badge = document.getElementById('ai-tactic-badge');
            const advice = document.getElementById('ai-advice-text');

            // 現在の戦況を英語プロンプトとして構築（MNLIモデルが最も高精度に判定できる形式）
            const situationText =
                `Starfighter shield health is ${humanPlayers[0].hp} percent. ` +
                `Remaining mission time is ${Math.ceil(timeLeft)} seconds. ` +
                `Boost energy is ${Math.round(boostEnergy)} percent. ` +
                `Active enemy targets on radar: ${targets.length}.`;

            const candidateLabels = [
                'critical danger and low health requiring defensive evasion and healing',
                'final seconds urgent rush requiring maximum speed and overdrive',
                'safe condition with high health ready for aggressive attack'
            ];

            try {
                const startT = performance.now();
                const classifier=aiClassifier;const output = await classifier(situationText, candidateLabels);if(classifier!==aiClassifier)return;
                const elapsedMs = Math.round(performance.now() - startT);document.getElementById('tactic-benchmark').textContent='直近の戦術推論：'+elapsedMs+' ms';

                if (!isAiEnabled || wingmanCommand !== 0) return;
                const topLabel = output.labels[0];
                const confidence = Math.round(output.scores[0] * 100);

                if (topLabel.includes('critical danger')) {
                    currentTacticMode = 'EVASIVE';
                    badge.textContent = '護衛・迎撃';
                    badge.className = 'text-xs font-cyber font-bold text-rose-400 truncate';
                    advice.textContent = '【戦術: 護衛＆迎撃】僚機が自機周辺を護衛し飛来する敵弾を撃墜！緑の回復アイテムを優先回収せよ。';
                } else if (topLabel.includes('final seconds')) {
                    currentTacticMode = 'FINAL_RUSH';
                    badge.textContent = '全力攻撃';
                    badge.className = 'text-xs font-cyber font-bold text-amber-400 truncate';
                    advice.textContent = '【戦術: 僚機フルバースト】残り時間わずか！僚機と連動し全火力でターゲットを殲滅せよ！';
                } else {
                    currentTacticMode = 'AGGRESSIVE';
                    badge.textContent = '援護射撃';
                    badge.className = 'text-xs font-cyber font-bold text-sky-400 truncate';
                    advice.textContent = '【戦術: 連携猛攻】僚機が敵陣へ突入し援護射撃を実行中！高得点の紫ターゲットを狙え！';
                }
            } catch (e) {
                console.warn('AI inference skipped:', e);
                aiClassifier=null;window.resetAiModel?.();updateAiToggleButton();document.getElementById('btn-retry-ai').hidden=false;
            } finally {
                isAiThinking = false;
            }
        }

        // キーボード・マウスフォールバック入力状態
        const keys = {};
        let isMouseDragging = false;
        let prevMouse = { x: 0, y: 0 };

        // --- トースト通知表示 ---
        let toastTimeout;
        function showToast(msg, colorClass = 'bg-sky-500 text-slate-950') {
            const toast = document.getElementById('toast-msg');
            toast.textContent = msg;
            toast.className = `fixed top-24 left-1/2 transform -translate-x-1/2 z-20 font-bold px-4 py-2 rounded-full text-xs shadow-lg transition-opacity duration-300 pointer-events-none ${colorClass}`;
            toast.style.opacity = '1';
            clearTimeout(toastTimeout);
            toastTimeout = setTimeout(() => {
                toast.style.opacity = '0';
            }, 3000);
        }

        // --- サウンド初期化 (Tone.js) ---
        async function initAudio() {
            if (audioInitialized) return;
            try {
                await Tone.start();
                shootSynth = new Tone.Synth({
                    oscillator: { type: 'sawtooth' },
                    envelope: { attack: 0.005, decay: 0.08, sustain: 0, release: 0.05 }
                }).toDestination();
                shootSynth.volume.value = -14;

                hitSynth = new Tone.Synth({
                    oscillator: { type: 'square' },
                    envelope: { attack: 0.005, decay: 0.1, sustain: 0, release: 0.08 }
                }).toDestination();
                hitSynth.volume.value = -10;

                explosionSynth = new Tone.NoiseSynth({
                    noise: { type: 'white' },
                    envelope: { attack: 0.01, decay: 0.25, sustain: 0, release: 0.1 }
                }).toDestination();
                explosionSynth.volume.value = -8;

                damageSynth = new Tone.Synth({
                    oscillator: { type: 'triangle' },
                    envelope: { attack: 0.01, decay: 0.25, sustain: 0, release: 0.1 }
                }).toDestination();
                damageSynth.volume.value = -6;

                pickupSynth = new Tone.Synth({
                    oscillator: { type: 'sine' },
                    envelope: { attack: 0.005, decay: 0.15, sustain: 0.05, release: 0.15 }
                }).toDestination();
                pickupSynth.volume.value = -8;

                audioInitialized = true;
            } catch (e) {
                console.warn('Audio init skipped:', e);
            }
        }

        let musicSynth=null,musicNext=0,musicBeat=0;
        function updateMusic(now){if(!audioInitialized||!isGameActive||demoMode||document.hidden||localStorage.getItem('cyber-music')==='false'||now<musicNext)return;try{if(!musicSynth){musicSynth=new Tone.Synth({oscillator:{type:'triangle'},envelope:{attack:.025,decay:.15,sustain:.12,release:.15}}).toDestination();musicSynth.volume.value=-25;}const boss=targets.some(t=>t.userData.isBoss);const notes=boss?['D3','D3','F3','D3','Eb3','D3','A2','C3']:['A3','E3','G3','E3','C4','E3','G3','B3'];musicSynth.triggerAttackRelease(notes[musicBeat++%notes.length],boss?.13:.22);musicNext=now+(boss?180:330);}catch{musicNext=now+1000;}}
        function playSound(type) {
            if(demoMode)return;
            if (!audioInitialized) return;
            try {
                if (type === 'shoot') {
                    shootSynth.triggerAttackRelease('C6', '32n');
                } else if (type === 'hit') {
                    hitSynth.triggerAttackRelease('G4', '16n');
                } else if (type === 'explosion') {
                    explosionSynth.triggerAttackRelease('8n');
                } else if (type === 'damage') {
                    damageSynth.triggerAttackRelease('C2', '8n');
                } else if (type === 'pickup') {
                    pickupSynth.triggerAttackRelease('E5', '16n');
                    setTimeout(() => {
                        try { pickupSynth.triggerAttackRelease('B5', '16n'); } catch(e) {}
                    }, 70);
                }
            } catch (e) {}
        }

        // --- 振動テスト（Gamepad Haptics API） ---
        function triggerVibration(duration = 250, weak = 0.5, strong = 0.8, player=0) {
            if(demoMode)return false;
            const source=coop?coopPads[player]:controllerSources().find(s=>s.type==='remote');if(source?.type==='remote'&&(coop||activeGamepadIndex==null)){const channel=window.remoteSlots?.[source.index]?.channel;if(channel?.readyState==='open'&&channel.bufferedAmount<4096){try{channel.send(JSON.stringify({type:'rumble',duration:Math.min(400,duration)}));return true;}catch{}}}
            const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
            const targetIndex=coop? (coopPads[player]?.type==='pad'?coopPads[player].index:-1):activeGamepadIndex;
            let vibrated = false;
            for (let i = 0; i < gamepads.length; i++) {
                const gp = gamepads[i];
                if (i===targetIndex && gp && gp.vibrationActuator) {
                    gp.vibrationActuator.playEffect('dual-rumble', {
                        startDelay: 0,
                        duration: duration,
                        weakMagnitude: weak,
                        strongMagnitude: strong
                    }).catch(() => {});
                    vibrated = true;
                }
            }
            return vibrated;
        }

        // --- Three.js 3D空間のセットアップ ---
        let arenaDecor, starField,coop=false,coopCamera=null,coopPads=[],coopBoost=100;
        function spawnCoop(){if(!coop||humanPlayers[1].ship||humanPlayers[1].hp<=0)return;humanPlayers[1].velocity=new THREE.Vector3();humanPlayers[1].ship=humanPlayers[0].ship.clone(true);humanPlayers[1].ship.visible=true;humanPlayers[1].ship.position.set(0,0,0);humanPlayers[1].ship.rotation.set(0,0,0);humanPlayers[1].ship.scale.set(1,1,1);const originals=new Map();humanPlayers[1].ship.traverse(o=>{if(o.isLight){o.color.setHex(0x55ddba);o.intensity=1.8;}if(!o.isMesh)return;o.geometry=o.geometry.clone();const old=o.material;if(!originals.has(old)){const m=old.clone();if(m.color&&[0x38bdf8,0x62f5ff,0x0284c7].includes(m.color.getHex()))m.color.setHex(0x55ddba);if(m.emissive&&m.emissive.getHex()!==0)m.emissive.setHex(0x087e68);if(m.specular&&m.specular.getHex()===0x38bdf8)m.specular.setHex(0x55ddba);originals.set(old,m);}o.material=originals.get(old);if(o.geometry.type==='SphereGeometry'&&o.material.wireframe){o.material.opacity=0;o.name='coop-shield';}if(o.geometry.type==='ConeGeometry'&&o.material.transparent&&o.material.type==='MeshBasicMaterial'){o.name='coop-flame';o.scale.set(1,1,1);o.material.opacity=.85;}});humanPlayers[1].ship.position.copy(humanPlayers[0].ship.position).add(new THREE.Vector3(-4,1.5,2));scene.add(humanPlayers[1].ship);}
        function removeCoop(){if(humanPlayers[1].ship){retireObject(humanPlayers[1].ship);humanPlayers[1].ship=null;}}
        function fireCoopLaser(target){if(!humanPlayers[1].ship)return;playSound('shoot');const geo=new THREE.CylinderGeometry(.08,.08,2.8,8);geo.rotateX(Math.PI/2);const laser=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0x55ddba}));laser.position.copy(humanPlayers[1].ship.position);const dir=target.sub(humanPlayers[1].ship.position).normalize();laser.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,-1),dir);laser.userData={velocity:dir.multiplyScalar(2),life:75,owner:1};scene.add(laser);lasers.push(laser);}
        let combatStats=Array.from({length:3},()=>({kills:0,damage:0,rescues:0}));
        
        function damageCoop(amount){damageHuman(1,amount);}
        function setCoop(active){coop=active;if(!active)removeCoop();coopPads=active?controllerSources().slice(0,2):[];document.body.classList.toggle('coop',active);if(active)activeGamepadIndex=coopPads[0]?.type==='pad'?coopPads[0].index:null;if(camera){camera.aspect=(innerWidth/innerHeight)*(active?.5:1);camera.updateProjectionMatrix();}}
        function routeInstruction(position){if(gameMode!=='stage'||!position||!routePoints[routeIndex])return '';const p=routePoints[routeIndex],distance=Math.round(position.distanceTo(p));const ahead=routePoints.slice(routeIndex+1).some(q=>position.distanceTo(q)<35)||position.z<p.z-65;return ahead?'先行しすぎ — '+routeNames[routeIndex]+'へ戻れ（'+distance+' m）':routeFighting?'敵部隊を撃破せよ':routeNames[routeIndex]+'へ向かえ（'+distance+' m）';}
 function drawSharedRadar(ctx,position,yaw,other,accent){ctx.clearRect(0,0,160,160);if(!position)return;ctx.strokeStyle='#82d7e64d';ctx.lineWidth=1;for(const r of [25,50,75]){ctx.beginPath();ctx.arc(80,80,r,0,Math.PI*2);ctx.stroke();}ctx.beginPath();ctx.moveTo(5,80);ctx.lineTo(155,80);ctx.moveTo(80,5);ctx.lineTo(80,155);ctx.stroke();const dot=(o,color,r)=>{if(!o)return;const p=o.position.clone().sub(position).applyAxisAngle(new THREE.Vector3(0,1,0),-yaw);const scale=75/Math.max(65,Math.hypot(p.x,p.z));ctx.fillStyle=color;ctx.beginPath();ctx.arc(80+p.x*scale,80+p.z*scale,r,0,Math.PI*2);ctx.fill();};targets.forEach(t=>dot(t,t.userData.isBoss?'#ffbd67':t.userData.interceptor?'#60e6bc':'#ff647f',t.userData.isBoss?5:3));dot(other,accent==='#55ddba'?'#78e9f5':'#55ddba',3);dot(aiWingman,'#b8a2ff',3);if(humanPlayers[1].rescuePoint)dot({position:humanPlayers[1].rescuePoint},'#55ddba',5);if(humanPlayers[0].rescuePoint)dot({position:humanPlayers[0].rescuePoint},'#78e9f5',5);dropItems.forEach(d=>dot(d,d.userData.type==='heal'?'#60e6bc':d.userData.type==='boost'?'#67c9ff':'#facc15',2.5));if(gameMode==='stage'&&routePoints[routeIndex])dot({position:routePoints[routeIndex]},'#fff',4);ctx.fillStyle=accent;ctx.beginPath();ctx.moveTo(80,74);ctx.lineTo(76,85);ctx.lineTo(84,85);ctx.closePath();ctx.fill();}
 function updateSplitHUD(){
 const layer=document.getElementById('split-labels');layer.hidden=!coop||!isGameActive;const panel=document.getElementById('split-status');panel.hidden=layer.hidden;if(layer.hidden||!coopCamera)return;if(!panel.children.length){for(let i=0;i<2;i++){const el=document.createElement('div');el.className='split-player p'+(i+1);el.innerHTML='<strong>'+(i+1)+'P</strong><small>SHIELD <b></b></small><div class="track"><i></i></div><small>BOOST <b></b></small><div class="track"><i></i></div><p></p>';panel.append(el);}}for(const [i,hp,boost,pos] of [[0,humanPlayers[0].hp,boostEnergy,humanPlayers[0].hp>0?humanPlayers[0].ship.position:null],[1,humanPlayers[1].hp,coopBoost,humanPlayers[1].ship?.position]]){const el=panel.children[i];let hint=el.querySelector('.split-guide');if(!hint){hint=document.createElement('small');hint.className='split-guide';el.append(hint);}const step=i?coopGuideStep:guideStep;const enabled=i?(guideEnabled||coopGuideStep>0&&coopGuideStep<7):guideEnabled;const source=coopPads[i];hint.hidden=!enabled||step<0||step>=7;hint.textContent=hint.hidden?'':(source?.type==='remote'?['MOVEで移動','AIMで照準','上昇 / 下降','BOOSTで加速','FIREで射撃','MISSILEで攻撃','アイテムに接近']:['左スティックで移動','右スティックで照準','L1 / R1で上下移動','L2で加速','R2で射撃','L3でミサイル','アイテムに接近'])[step];const nums=el.querySelectorAll('b'),bars=el.querySelectorAll('.track i');nums[0].textContent=Math.round(hp)+'%';nums[1].textContent=Math.round(boost)+'%';bars[0].style.width=hp+'%';bars[1].style.width=boost+'%';el.querySelector('p').textContent=pos?routeInstruction(pos):'撃墜 — '+(i===0?'2P':'1P')+'を観戦中';if(i===1&&humanPlayers[0].rescuePoint&&humanPlayers[1].ship)el.querySelector('p').textContent='1P救援地点 '+Math.round(humanPlayers[1].ship.position.distanceTo(humanPlayers[0].rescuePoint))+' m / 救援 '+Math.floor(humanPlayers[0].rescueTicks/180*100)+'%';if(i===0&&humanPlayers[1].rescuePoint&&!humanPlayers[1].ship)el.querySelector('p').textContent='2P救援地点 '+Math.round(humanPlayers[0].ship.position.distanceTo(humanPlayers[1].rescuePoint))+' m'+(humanPlayers[1].rescueTicks?' / 救援 '+Math.floor(humanPlayers[1].rescueTicks/180*100)+'%':'');}
 for(const [view,cam] of [[0,camera],[1,coopCamera]]){cam.updateMatrixWorld(true);const marker=document.getElementById('split-goal-'+view),pos=view?humanPlayers[1].ship?.position:humanPlayers[0].hp>0?humanPlayers[0].ship.position:null,goal=(view?humanPlayers[0].rescuePoint:humanPlayers[1].rescuePoint)||routePoints[routeIndex];marker.hidden=(gameMode!=='stage'&&!(view?humanPlayers[0].rescuePoint:humanPlayers[1].rescuePoint))||!pos||!goal;if(!marker.hidden){const local=goal.clone().applyMatrix4(cam.matrixWorldInverse),p=goal.clone().project(cam);const visible=local.z<0&&Math.abs(p.x)<.85&&Math.abs(p.y)<.75;let x=p.x,y=p.y;if(!visible){x=local.x;y=local.y;if(local.z>=0&&Math.abs(x)+Math.abs(y)<.01)y=-1;const scale=Math.max(Math.abs(x)/.85,Math.abs(y)/.75,.001);x/=scale;y/=scale;}marker.style.left=(view*50+(x+1)*25)+'%';marker.style.top=((1-y)*50)+'%';marker.style.transform='translate(-50%,-50%) rotate('+(visible?0:Math.atan2(x,y)*180/Math.PI)+'deg)';marker.textContent=visible?'◇':'▲';marker.classList.toggle('returning',routeInstruction(pos).startsWith('先行'));marker.hidden=routeFighting&&!routeInstruction(pos).startsWith('先行')&&!(view?humanPlayers[0].rescuePoint:humanPlayers[1].rescuePoint);if(view?humanPlayers[0].rescuePoint:humanPlayers[1].rescuePoint){marker.classList.add('returning');marker.textContent=visible?'＋':'▲';}}for(const [key,unit,hp] of [['p1',humanPlayers[0].hp>0?humanPlayers[0].ship:null,humanPlayers[0].hp],['p2',humanPlayers[1].ship,humanPlayers[1].hp],['ai',aiWingman,wingmanHP]]){const el=document.getElementById('split-'+view+'-'+key);el.hidden=!unit;if(!unit)continue;const p=unit.position.clone().add(new THREE.Vector3(0,1.5,0)).project(cam);el.hidden=p.z< -1||p.z>1||Math.abs(p.x)>1||Math.abs(p.y)>1;if(!el.hidden){el.style.left=(view*50+(p.x+1)*25)+'%';el.style.top=((1-p.y)*50)+'%';el.textContent=({p1:'1P',p2:'2P',ai:'AI'})[key]+' '+hp+'%';}}}
 for(const [i,cam,target,cooldown,alive] of [[0,camera,lockedTarget,missileCooldown,humanPlayers[0].hp>0],[1,coopCamera,coopLockedTarget,coopMissileCooldown,!!humanPlayers[1].ship]]){const marker=document.getElementById('split-lock-'+i),status=document.getElementById('split-missile-'+i);marker.hidden=true;status.hidden=!alive;status.textContent=cooldown>0?'MISSILE '+(cooldown/60).toFixed(1)+'s':target&&targets.includes(target)?'MISSILE READY':'MISSILE';if(alive&&target&&targets.includes(target)){const p=target.position.clone().project(cam);if(p.z>=-1&&p.z<=1&&Math.abs(p.x)<=1&&Math.abs(p.y)<=1){marker.style.left=(i*50+(p.x+1)*25)+'%';marker.style.top=((1-p.y)*50)+'%';marker.hidden=false;}}}
 drawSharedRadar(radarCtx,humanPlayers[0].ship.position,humanPlayers[0].yaw,humanPlayers[1].ship,'#78e9f5');drawSharedRadar(document.getElementById('coop-radar').getContext('2d'),humanPlayers[1].ship?.position,humanPlayers[1].yaw,humanPlayers[0].ship,'#55ddba');
 }
 let splitHudAt=0;
 function renderViews(){if(!coop){renderer.setScissorTest(false);renderer.setViewport(0,0,innerWidth,innerHeight);renderer.render(scene,camera);return;}if(!coopCamera)coopCamera=new THREE.PerspectiveCamera(65,1,.1,1000);const w=Math.floor(innerWidth/2),h=innerHeight;if(camera.aspect!==w/h){camera.aspect=w/h;camera.updateProjectionMatrix();}if(coopCamera.aspect!==(innerWidth-w)/h){coopCamera.aspect=(innerWidth-w)/h;coopCamera.updateProjectionMatrix();}const pos=humanPlayers[1].ship?.position||humanPlayers[0].ship.position;if(!humanPlayers[1].ship){humanPlayers[1].yaw=humanPlayers[0].yaw;humanPlayers[1].pitch=humanPlayers[0].pitch||0;}const offset=new THREE.Vector3(0,2,9).applyAxisAngle(new THREE.Vector3(1,0,0),humanPlayers[1].pitch*.6).applyAxisAngle(new THREE.Vector3(0,1,0),humanPlayers[1].yaw);coopCamera.position.copy(pos).add(offset);coopCamera.lookAt(pos.clone().add(new THREE.Vector3(0,0,-16).applyAxisAngle(new THREE.Vector3(1,0,0),humanPlayers[1].pitch).applyAxisAngle(new THREE.Vector3(0,1,0),humanPlayers[1].yaw)));renderer.setScissorTest(true);renderer.setViewport(0,0,w,h);renderer.setScissor(0,0,w,h);starField.position.copy(camera.position);renderer.render(scene,camera);renderer.setViewport(w,0,innerWidth-w,h);renderer.setScissor(w,0,innerWidth-w,h);starField.position.copy(coopCamera.position);renderer.render(scene,coopCamera);renderer.setScissorTest(false);if(performance.now()-splitHudAt>50){splitHudAt=performance.now();updateSplitHUD();}}
        function updateCoopMissile(gp){if(coopMissileCooldown>0)coopMissileCooldown--;coopLockedTarget=null;const forward=new THREE.Vector3(0,0,-1).applyAxisAngle(new THREE.Vector3(1,0,0),humanPlayers[1].pitch).applyAxisAngle(new THREE.Vector3(0,1,0),humanPlayers[1].yaw);let best=.88;for(const t of targets){const delta=t.position.clone().sub(humanPlayers[1].ship.position);if(delta.lengthSq()>10000||delta.lengthSq()<.001)continue;const alignment=delta.normalize().dot(forward);if(alignment>best){best=alignment;coopLockedTarget=t;}}if(!gp.buttons[10]?.pressed||!coopLockedTarget||coopMissileCooldown>0)return;coopMissileCooldown=180;coopGuideMissile=true;const m=new THREE.Mesh(new THREE.CylinderGeometry(.14,.24,1.8,8).rotateX(Math.PI/2),new THREE.MeshBasicMaterial({color:0xffd477}));m.position.copy(humanPlayers[1].ship.position);m.userData={velocity:forward.multiplyScalar(1.3),life:150,target:coopLockedTarget,damage:4,owner:1};scene.add(m);lasers.push(m);playSound('shoot');noteActivity();}
        let coopTurbo=0;
        function reviveP1(hp){humanPlayers[0].hp=hp;humanPlayers[0].rescuePoint=null;humanPlayers[0].rescueTicks=0;humanPlayers[0].position.copy(humanPlayers[1].ship.position).add(new THREE.Vector3(4,1,2));humanPlayers[0].velocity.set(0,0,0);humanPlayers[0].ship.position.copy(humanPlayers[0].position);humanPlayers[0].ship.visible=true;humanPlayers[0].invulnerable=120;updatePlayerHPUI();}
        function updateCoop(){if(!coop||!isGameActive||!humanPlayers[1].ship)return;const gp=sourcePad(coopPads[1]);if(!gp){humanPlayers[1].velocity.set(0,0,0);return;}const dz=v=>Math.abs(v||0)<.14?0:v;const pressed=i=>!!gp.buttons[i]?.pressed;humanPlayers[1].yaw-=dz(gp.axes[2])*.045;humanPlayers[1].pitch=THREE.MathUtils.clamp(humanPlayers[1].pitch-dz(gp.axes[3])*.035,-1.2,1.2);if(coopTurbo>0)coopTurbo--;const boost=(pressed(6)||pressed(2))&&(coopBoost>1||coopTurbo>0);coopBoost=coopTurbo>0?100:THREE.MathUtils.clamp(coopBoost+(boost?-.85:.55),0,100);const v=new THREE.Vector3(dz(gp.axes[0])+Number(pressed(15))-Number(pressed(14)),Number(pressed(5))-Number(pressed(4)),dz(gp.axes[1])+Number(pressed(13))-Number(pressed(12)));if(boost&&v.lengthSq()<.01)v.z=-1;if(v.lengthSq()>1)v.normalize();v.applyAxisAngle(new THREE.Vector3(0,1,0),humanPlayers[1].yaw).multiplyScalar(boost?.85:.42);humanPlayers[1].velocity.lerp(v,.2);humanPlayers[1].ship.position.add(humanPlayers[1].velocity);resolveRouteCollision(humanPlayers[1].ship.position,humanPlayers[1].velocity,damageCoop);if(!humanPlayers[1].ship)return;humanPlayers[1].ship.position.x=THREE.MathUtils.clamp(humanPlayers[1].ship.position.x,gameMode==='stage'?-110:-62,gameMode==='stage'?110:62);humanPlayers[1].ship.position.y=THREE.MathUtils.clamp(humanPlayers[1].ship.position.y,1.8,36);humanPlayers[1].ship.position.z=THREE.MathUtils.clamp(humanPlayers[1].ship.position.z,gameMode==='stage'?-610:-62,62);humanPlayers[1].ship.rotation.set(humanPlayers[1].pitch,humanPlayers[1].yaw,-dz(gp.axes[0])*.25,'YXZ');humanPlayers[1].ship.traverse(o=>{if(o.name==='coop-flame'){o.scale.z=boost?2.2:1;o.material.opacity=boost?1:.85;}if(o.name==='coop-shield')o.material.opacity=humanPlayers[1].invulnerable>0?.35:0;});updateCoopMissile(gp);if(humanPlayers[1].shootCooldown>0)humanPlayers[1].shootCooldown--;if((pressed(0)||pressed(1)||pressed(7))&&humanPlayers[1].shootCooldown<=0){humanPlayers[1].shootCooldown=10;fireCoopLaser(humanPlayers[1].ship.position.clone().add(new THREE.Vector3(0,0,-100).applyAxisAngle(new THREE.Vector3(1,0,0),humanPlayers[1].pitch).applyAxisAngle(new THREE.Vector3(0,1,0),humanPlayers[1].yaw)));}if(v.lengthSq()>.01||pressed(0)||pressed(7))noteActivity();if(guideEnabled||coopGuideStep>0&&coopGuideStep<7){const now=performance.now(),done=[Math.hypot(dz(gp.axes[0]),dz(gp.axes[1]))>.2,Math.abs(dz(gp.axes[2]))+Math.abs(dz(gp.axes[3]))>.2,pressed(4)||pressed(5),boost,pressed(0)||pressed(1)||pressed(7),coopGuideMissile,coopGuidePicked][coopGuideStep];if(coopGuideStep<7&&((done&&now-coopGuideSince>800)||now-coopGuideSince>10000)){coopGuideStep++;coopGuideSince=now;}}}

        function initThree() {
            const container = document.getElementById('canvas-container');
            scene = new THREE.Scene();
            scene.background = new THREE.Color(0x030711);
            scene.fog = new THREE.FogExp2(0x030711, 0.005);

            camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 1000);

            renderer = new THREE.WebGLRenderer({ antialias: true });
            renderer.setSize(window.innerWidth, window.innerHeight);
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, matchMedia('(pointer:coarse)').matches?1:1.5));
            container.appendChild(renderer.domElement);

            // ライティング
            const ambientLight = new THREE.AmbientLight(0x406080, 1.4);
            scene.add(ambientLight);

            const dirLight = new THREE.DirectionalLight(0x38bdf8, 1.5);
            dirLight.position.set(25, 45, 25);
            scene.add(dirLight);

            const backLight = new THREE.DirectionalLight(0xf43f5e, 0.8);
            backLight.position.set(-25, 20, -30);
            scene.add(backLight);

            // サイバー空間のグリッド床
            gridHelper = new THREE.GridHelper(220, 55, 0x38bdf8, 0x1e293b);
            gridHelper.position.y = 0;
            arenaDecor=new THREE.Group();scene.add(arenaDecor);arenaDecor.add(gridHelper);

            // 天井グリッド（上下の空間認識用）
            const topGrid = new THREE.GridHelper(220, 28, 0xf43f5e, 0x0f172a);
            topGrid.position.y = 40;
            topGrid.material.transparent = true;
            topGrid.material.opacity = 0.12;
            arenaDecor.add(topGrid);
            gridHelper.material.transparent = true;
            gridHelper.material.opacity = 0.30;

            // 背景のスターフィールド（宇宙空間・サイバー粒子）
            const starsGeo = new THREE.BufferGeometry();
            const starCount = 2400;
            const starPositions = new Float32Array(starCount * 3);
            for (let i = 0; i < starCount * 3; i += 3) {
                starPositions[i] = (Math.random() - 0.5) * 240;
                starPositions[i + 1] = (Math.random() - 0.5) * 240;
                starPositions[i + 2] = (Math.random() - 0.5) * 240;
            }
            starsGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
            const starsMat = new THREE.PointsMaterial({ color: 0x7dd3fc, size: 0.24, transparent: true, opacity: 0.85, fog: false });
            starField = new THREE.Points(starsGeo, starsMat);starField.frustumCulled=false;
            scene.add(starField);

            // 周囲のネオンタワー（距離感の把握用）
            const towerGeo = new THREE.BoxGeometry(2, 35, 2);
            const towerMat = new THREE.MeshPhongMaterial({ 
                color: 0x0f172a, 
                emissive: 0x0284c7, 
                emissiveIntensity: 0.35
            });
            for (let i = 0; i < 24; i++) {
                const angle = (i / 24) * Math.PI * 2;
                const radius = 68 + Math.random() * 20;
                const tower = new THREE.Mesh(towerGeo, towerMat);
                tower.position.set(Math.cos(angle) * radius, 17.5, Math.sin(angle) * radius);
                arenaDecor.add(tower);
            }

            // 自機（SF戦闘機・サイバースターファイター）の構築
            humanPlayers[0].ship = new THREE.Group();

            // 1. 流線型のメイン胴体（フューゼラージ）
            const fuselageGeo = new THREE.ConeGeometry(0.55, 3.4, 8);
            fuselageGeo.rotateX(-Math.PI / 2);
            fuselageGeo.scale(1.15, 0.55, 1.0);
            const fuselageMat = new THREE.MeshPhongMaterial({ 
                color: 0xf1f5f9, 
                specular: 0x38bdf8,
                shininess: 120 
            });
            droneCore = new THREE.Mesh(fuselageGeo, fuselageMat);
            droneCore.position.set(0, 0, -0.2);
            humanPlayers[0].ship.add(droneCore);

            // 機首の鋭いノーズコーン
            const noseGeo = new THREE.ConeGeometry(0.22, 1.2, 6);
            noseGeo.rotateX(-Math.PI / 2);
            noseGeo.scale(1.1, 0.5, 1.0);
            const noseMat = new THREE.MeshPhongMaterial({ color: 0x1e293b, shininess: 90 });
            const noseMesh = new THREE.Mesh(noseGeo, noseMat);
            noseMesh.position.set(0, -0.02, -2.1);
            humanPlayers[0].ship.add(noseMesh);

            // 2. コックピットキャノピー（グラス風ネオン）
            const canopyGeo = new THREE.SphereGeometry(0.32, 16, 12);
            canopyGeo.scale(0.85, 0.65, 2.3);
            const canopyMat = new THREE.MeshPhongMaterial({
                color: 0x0284c7,
                emissive: 0x0369a1,
                emissiveIntensity: 0.6,
                specular: 0xffffff,
                shininess: 150,
                transparent: true,
                opacity: 0.88
            });
            const canopy = new THREE.Mesh(canopyGeo, canopyMat);
            canopy.position.set(0, 0.22, -0.45);
            humanPlayers[0].ship.add(canopy);

            // 3. 主翼（デルタ・後退翼＋Joy-Conカラーのネオンライン）
            const createFighterWing = (isLeft) => {
                const wingGroup = new THREE.Group();
                const sign = isLeft ? -1 : 1;
                const accentColor = isLeft ? 0x62f5ff : 0x62f5ff; // Joy-Con ネオンブルー / ネオンレッド
                const accentEmissive = 0x0088aa;

                // 主翼ブレード
                const mainWingGeo = new THREE.BoxGeometry(1.75, 0.08, 1.1);
                const mainWingMat = new THREE.MeshPhongMaterial({ color: 0x334155, shininess: 80 });
                const mainWing = new THREE.Mesh(mainWingGeo, mainWingMat);
                mainWing.position.set(sign * 1.05, -0.02, 0.35);
                mainWing.rotation.y = sign * -0.38; // 後退角
                wingGroup.add(mainWing);

                // 翼端レーザーポッド＆発光ライン
                const podGeo = new THREE.CylinderGeometry(0.08, 0.1, 1.5, 8);
                podGeo.rotateX(Math.PI / 2);
                const podMat = new THREE.MeshPhongMaterial({
                    color: accentColor,
                    emissive: accentEmissive,
                    emissiveIntensity: 0.7
                });
                const pod = new THREE.Mesh(podGeo, podMat);
                pod.position.set(sign * 1.85, -0.02, 0.3);
                wingGroup.add(pod);

                // 翼のネオンエッジ
                const edgeGeo = new THREE.BoxGeometry(1.6, 0.09, 0.14);
                const edgeMesh = new THREE.Mesh(edgeGeo, podMat);
                edgeMesh.position.set(sign * 1.05, -0.01, -0.15);
                edgeMesh.rotation.y = sign * -0.38;
                wingGroup.add(edgeMesh);

                // 垂直尾翼（V字ツインテール）
                const tailGeo = new THREE.BoxGeometry(0.07, 0.65, 0.7);
                const tailMat = new THREE.MeshPhongMaterial({ color: 0x1e293b, shininess: 80 });
                const tail = new THREE.Mesh(tailGeo, tailMat);
                tail.position.set(sign * 0.45, 0.28, 1.05);
                tail.rotation.z = sign * -0.32;
                tail.rotation.x = -0.25;
                wingGroup.add(tail);

                // 尾翼先端のアクセント
                const tailTipGeo = new THREE.BoxGeometry(0.08, 0.15, 0.65);
                const tailTip = new THREE.Mesh(tailTipGeo, podMat);
                tailTip.position.set(sign * 0.54, 0.55, 1.12);
                tailTip.rotation.z = sign * -0.32;
                tailTip.rotation.x = -0.25;
                wingGroup.add(tailTip);

                return wingGroup;
            };

            leftWing = createFighterWing(true);
            rightWing = createFighterWing(false);
            humanPlayers[0].ship.add(leftWing);
            humanPlayers[0].ship.add(rightWing);

            // 4. 双発ジェットエンジンノズル＆アフターバーナー炎
            const createEngine = (offsetX) => {
                const nozzleGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.4, 12);
                nozzleGeo.rotateX(Math.PI / 2);
                const nozzleMat = new THREE.MeshPhongMaterial({ color: 0x0f172a, shininess: 100 });
                const nozzle = new THREE.Mesh(nozzleGeo, nozzleMat);
                nozzle.position.set(offsetX, 0, 1.35);
                humanPlayers[0].ship.add(nozzle);

                const flameGeo = new THREE.ConeGeometry(0.16, 1.1, 10);
                flameGeo.rotateX(Math.PI / 2);
                const flameMat = new THREE.MeshBasicMaterial({
                    color: 0x38bdf8,
                    transparent: true,
                    opacity: 0.85
                });
                const flame = new THREE.Mesh(flameGeo, flameMat);
                flame.position.set(offsetX, 0, 1.95);
                humanPlayers[0].ship.add(flame);
                return flame;
            };

            leftFlame = createEngine(-0.26);
            rightFlame = createEngine(0.26);

            // 5. 無敵・被弾時のエネルギーシールドドーム
            const shieldGeo = new THREE.SphereGeometry(2.3, 20, 16);
            const shieldMat = new THREE.MeshBasicMaterial({
                color: 0x38bdf8,
                wireframe: true,
                transparent: true,
                opacity: 0.0
            });
            shieldAuraMesh = new THREE.Mesh(shieldGeo, shieldMat);
            humanPlayers[0].ship.add(shieldAuraMesh);

            // スラスター発光
            thrusterLight = new THREE.PointLight(0x38bdf8, 1.8, 10);
            thrusterLight.position.set(0, 0, 2.2);
            humanPlayers[0].ship.add(thrusterLight);

            scene.add(humanPlayers[0].ship);

            // 破壊ターゲットを初期配置
            for (let i = 0; i < 10; i++) {
                spawnTarget();
            }
        }

        // --- AI僚機（ウイングマン戦闘機）の生成・出撃・帰還 ---
        function spawnAiWingman() {
            if (aiWingman || !scene || wingmanHP<=0) return;

            const wingman = new THREE.Group();

            // 胴体（AI専用のダークパープル＆メタリック仕様）
            const bodyGeo = new THREE.ConeGeometry(0.45, 2.8, 8);
            bodyGeo.rotateX(-Math.PI / 2);
            bodyGeo.scale(1.15, 0.55, 1.0);
            const bodyMat = new THREE.MeshPhongMaterial({
                color: 0x3b0764,
                emissive: 0x6b21a8,
                emissiveIntensity: 0.4,
                specular: 0xe879f9,
                shininess: 120
            });
            const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
            wingman.add(bodyMesh);

            // キャノピー（ネオンピンク発光）
            const canopyGeo = new THREE.SphereGeometry(0.26, 12, 10);
            canopyGeo.scale(0.85, 0.65, 2.2);
            const canopyMat = new THREE.MeshPhongMaterial({
                color: 0xf472b6,
                emissive: 0xdb2777,
                emissiveIntensity: 0.8
            });
            const canopy = new THREE.Mesh(canopyGeo, canopyMat);
            canopy.position.set(0, 0.18, -0.35);
            wingman.add(canopy);

            // 前進翼＆ネオンエッジ
            [-1, 1].forEach(sign => {
                const wingGeo = new THREE.BoxGeometry(1.45, 0.07, 0.85);
                const wingMat = new THREE.MeshPhongMaterial({ color: 0x1e1b4b, shininess: 90 });
                const wing = new THREE.Mesh(wingGeo, wingMat);
                wing.position.set(sign * 0.85, 0, 0.25);
                wing.rotation.y = sign * 0.35; // 前進翼デザイン
                wingman.add(wing);

                const edgeGeo = new THREE.CylinderGeometry(0.06, 0.08, 1.2, 8);
                edgeGeo.rotateX(Math.PI / 2);
                const edgeMat = new THREE.MeshBasicMaterial({ color: 0xe879f9 });
                const pod = new THREE.Mesh(edgeGeo, edgeMat);
                pod.position.set(sign * 1.5, 0, 0.15);
                wingman.add(pod);
            });

            // エンジン炎
            const flameGeo = new THREE.ConeGeometry(0.18, 1.0, 8);
            flameGeo.rotateX(Math.PI / 2);
            const flameMat = new THREE.MeshBasicMaterial({ color: 0xe879f9, transparent: true, opacity: 0.85 });
            const flame = new THREE.Mesh(flameGeo, flameMat);
            flame.position.set(0, 0, 1.65);
            wingman.add(flame);

            // 味方識別用の頭上ホログラムリング
            const idRingGeo = new THREE.RingGeometry(0.55, 0.72, 20);
            idRingGeo.rotateX(Math.PI / 2);
            const idRingMat = new THREE.MeshBasicMaterial({
                color: 0xc084fc,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.85
            });
            const idRing = new THREE.Mesh(idRingGeo, idRingMat);
            idRing.position.set(0, 0.9, 0);
            wingman.add(idRing);

            wingman.position.copy(humanPlayers[0].ship.position).add(new THREE.Vector3(4, 1.5, 2));
            wingman.userData = { flame, idRing };

            scene.add(wingman);
            aiWingman = wingman;
            aiWingmanState.velocity.set(0, 0, 0);
            aiWingmanState.shootCooldown = 15;
            createExplosion(wingman.position, 0xc084fc);
            showToast('AI僚機 (UNIT-02) が戦線に合流しました！', 'bg-purple-400 text-slate-950');
        }

        function removeAiWingman() {
            if (!aiWingman) return;
            createExplosion(aiWingman.position, 0xc084fc);
            retireObject(aiWingman);
            aiWingman = null;
        }

        function fireAiWingmanLaser(targetPos) {
            if (!aiWingman) return;
            const laserGeo = new THREE.CylinderGeometry(0.07, 0.07, 2.8, 8);
            laserGeo.rotateX(Math.PI / 2);
            const laserMat = new THREE.MeshBasicMaterial({ color: 0xe879f9 });
            const laser = new THREE.Mesh(laserGeo, laserMat);

            laser.position.copy(aiWingman.position);
            const dir = targetPos.clone().sub(aiWingman.position).normalize();
            laser.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);

            laser.userData = {
                velocity: dir.multiplyScalar(1.85),
                life: 75,
                isAiWingmanShot: true,owner:2
            };
            scene.add(laser);
            lasers.push(laser);
        }

        function updateAiWingman(timeSec) {
            if (!aiWingman || !isAiEnabled) return;

            const protectedShip=humanPlayers[1].ship&&(humanPlayers[0].hp<=0||humanPlayers[1].hp<humanPlayers[0].hp&&humanPlayers[1].hp<=50)?humanPlayers[1].ship:humanPlayers[0].ship;
            aiWingmanState.orbitAngle += 0.035;
            aiWingman.userData.idRing.rotation.z += 0.05;
            aiWingman.userData.flame.scale.z = 0.9 + Math.random() * 0.45;

            // 1. 回避・護衛モード（EVASIVE）時は飛来する敵弾を最優先で迎撃！
            if ((currentTacticMode === 'EVASIVE'||Math.min(humanPlayers[0].hp,humanPlayers[1].ship?humanPlayers[1].hp:100)<=30) && enemyBullets.length > 0 && isGameActive) {
                let nearestBullet = null;
                let minBdist = 32;
                for (let b of enemyBullets) {
                    const d = b.position.distanceTo(protectedShip.position);
                    if (d < minBdist) {
                        minBdist = d;
                        nearestBullet = b;
                    }
                }
                if (nearestBullet && aiWingmanState.shootCooldown <= 0) {
                    aiWingmanState.shootCooldown = 24;
                    // 敵弾をレーザーで撃ち落として自機を守る
                    createExplosion(nearestBullet.position, 0xe879f9);
                    fireAiWingmanLaser(nearestBullet.position);
                    const idx = enemyBullets.indexOf(nearestBullet);
                    if (idx !== -1) {
                        retireObject(nearestBullet);
                        enemyBullets.splice(idx, 1);
                    }
                }
            }

            // 2. ターゲット選定（高耐久ターゲットや近いターゲットを狙う）
            let bestTarget = null;
            let bestDist = Infinity;
            for (let t of targets) {
                const d = t.position.distanceTo(aiWingman.position);
                const weight = t===lockedTarget?d*.25:(currentTacticMode === 'AGGRESSIVE' && t.userData.isHeavy) ? d * 0.65 : d;
                if (weight < bestDist) {
                    bestDist = weight;
                    bestTarget = t;
                }
            }

            // 3. 目標移動座標の決定
            let desiredPos = protectedShip.position.clone().add(
                new THREE.Vector3(
                    Math.cos(aiWingmanState.orbitAngle) * 5.5,
                    1.8 + Math.sin(timeSec * 2) * 0.8,
                    Math.sin(aiWingmanState.orbitAngle) * 5.5
                )
            );

            if(gameMode==='stage'&&!routeFighting){
                const direction=routePoints[routeIndex].clone().sub(protectedShip.position);
                desiredPos=protectedShip.position.clone().add(direction.setLength(Math.min(14,direction.length()))).add(new THREE.Vector3(3,1,0));
            }
            if (bestTarget && currentTacticMode !== 'EVASIVE' && wingmanHP>30 && Math.min(humanPlayers[0].hp,humanPlayers[1].ship?humanPlayers[1].hp:100)>30) {
                // 敵の周囲を旋回しながら攻撃するポジションへ移動
                const flankOffset = new THREE.Vector3(
                    Math.cos(aiWingmanState.orbitAngle * 1.3) * 11,
                    2.2,
                    Math.sin(aiWingmanState.orbitAngle * 1.3) * 11
                );
                desiredPos = bestTarget.position.clone().add(flankOffset);
            }

            // スムーズな飛行制御
            const steer = desiredPos.sub(aiWingman.position).multiplyScalar(0.045);
            aiWingmanState.velocity.lerp(steer, 0.14);
            aiWingman.position.add(aiWingmanState.velocity);

            // 機首の向き制御（ターゲット方向または進行方向）
            const lookPoint = bestTarget ? bestTarget.position : aiWingman.position.clone().add(aiWingmanState.velocity);
            aiWingman.lookAt(lookPoint);
            // Three.jsのlookAtは+Zが正面になるためY軸180度反転して機首(-Z)を向ける
            aiWingman.rotateY(Math.PI);

            // 4. 自律援護射撃
            if (isGameActive) {
                if (aiWingmanState.shootCooldown > 0) {
                    aiWingmanState.shootCooldown--;
                } else if (bestTarget) {
                    fireAiWingmanLaser(bestTarget.position);
                    // 戦術モードに応じて連射速度が変化
                    if (currentTacticMode === 'FINAL_RUSH') {
                        aiWingmanState.shootCooldown = 18;
                    } else if (currentTacticMode === 'AGGRESSIVE') {
                        aiWingmanState.shootCooldown = 26;
                    } else {
                        aiWingmanState.shootCooldown = 36;
                    }
                }
            }
        }

        // --- 破壊ターゲット生成（HPゲージ・射撃タイマー付き） ---
        function spawnTarget(isBoss = false) {
            const isHeavy = isBoss || Math.random() < Math.min(0.65, 0.15 + wave * 0.08); // 30%の確率で高耐久ヘビーターゲット
            const interceptor=!isBoss&&!isHeavy&&Math.random()<.35;
            const maxHp = isBoss ? (gameMode==='stage'?[36,48,60][stageIndex]:36) : isHeavy ? 5 + Math.floor(wave / 2) : interceptor?2:3;
            const radius = isBoss ? 5 : isHeavy ? 2.1 : interceptor?1.2:1.5;

            const group = new THREE.Group();

            // 機体は機首を -Z に向ける。HPバーは機体と独立させる。
            const baseColor = isBoss ? 0xffb454 : isHeavy ? 0xa855f7 : interceptor?0x60e6bc:0xf43f5e;
            const hull = new THREE.Group();
            group.add(hull);
            const mat = new THREE.MeshPhongMaterial({color:0x293548, emissive:baseColor, emissiveIntensity:0.22, shininess:100});
            const glow = new THREE.MeshBasicMaterial({color:baseColor});
            const coreMesh = new THREE.Mesh(new THREE.CylinderGeometry(radius*.22,radius*.48,radius*2.4,6),mat);
            coreMesh.rotation.x = Math.PI/2;
            hull.add(coreMesh);
            for (const sign of [-1,1]) {
                const shape = new THREE.Shape();
                shape.moveTo(sign*radius*.25,-radius*.9);
                shape.lineTo(sign*radius*1.15,radius*.55);
                shape.lineTo(sign*radius*.75,radius*.95);
                shape.lineTo(sign*radius*.25,radius*.55);
                shape.closePath();
                const wing = new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:radius*.12,bevelEnabled:false}),mat);
                wing.rotation.x=Math.PI/2;
                hull.add(wing);
                const engine = new THREE.Mesh(new THREE.CylinderGeometry(radius*.15,radius*.23,radius*.6,8),glow);
                engine.rotation.x=Math.PI/2;
                engine.position.set(sign*radius*.52,0,radius*.95);
                hull.add(engine);
                if(isBoss){
                    const pod=new THREE.Mesh(new THREE.BoxGeometry(radius*.42,radius*.45,radius*2),mat);
                    pod.position.set(sign*radius*.8,0,radius*.1);hull.add(pod);
                }
            }
            const cockpit=new THREE.Mesh(new THREE.SphereGeometry(radius*.28,12,8),glow);
            cockpit.scale.set(1,.45,1.6);cockpit.position.set(0,radius*.25,-radius*.35);hull.add(cockpit);
            const ring = new THREE.Mesh(new THREE.TorusGeometry(radius*.65,radius*.035,6,24),glow);
            ring.position.z=radius*.9;hull.add(ring);
            // 頭上HPゲージ（背景バー）
            const barWidth = radius * 1.8;
            const bgBarGeo = new THREE.PlaneGeometry(barWidth, 0.28);
            const bgBarMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide });
            const bgBar = new THREE.Mesh(bgBarGeo, bgBarMat);
            bgBar.position.y = radius + 1.1;
            group.add(bgBar);

            // 頭上HPゲージ（前景バー）
            const fgBarGeo = new THREE.PlaneGeometry(barWidth - 0.08, 0.2);
            const fgBarMat = new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide });
            const fgBar = new THREE.Mesh(fgBarGeo, fgBarMat);
            fgBar.position.set(0, radius + 1.1, 0.02);
            group.add(fgBar);

            // ランダム配置（プレイヤーの初期位置周辺を避ける）
            let x, y, z;
            do {
                x = (Math.random() - 0.5) * 85;
                y = 3 + Math.random() * 24;
                z = (Math.random() - 0.5) * 85;
            } while (Math.hypot(x - humanPlayers[0].position.x, z - humanPlayers[0].position.z) < 18);

            group.position.set(x, y, z);
            group.userData = {
                hp: maxHp,
                maxHp: maxHp,
                points: isBoss ? 2500 : isHeavy ? 300 : interceptor?150:100,
                isBoss, hitRadius: radius + 0.5,
                isHeavy: isHeavy, interceptor,
                baseColor: baseColor,
                coreMesh: coreMesh,
                hull, radius,
                ring: ring,
                bgBar: bgBar,
                fgBar: fgBar,
                barWidth: barWidth - 0.08,
                rotSpeed: { x: (Math.random() - 0.5) * 0.04, y: (Math.random() - 0.5) * 0.04 },
                floatOffset: Math.random() * Math.PI * 2,
                hitFlash: 0,
                shootTimer: Math.floor(80 + Math.random() * 140)
            };

            scene.add(group);
            targets.push(group);
        }

        // --- 敵撃破時のドロップアイテム生成 ---
        function spawnDropItem(pos, isHeavy, forcedType = null) {
            // 必ずドロップ（AI戦術モードがEVASIVEの時は回復アイテム優先確率アップ）
            const rand = Math.random();
            let type = 'score'; // 'heal' | 'boost' | 'score'
            if (currentTacticMode === 'EVASIVE' && rand < 0.75) {
                type = 'heal';
            } else if (currentTacticMode === 'FINAL_RUSH' && rand < 0.65) {
                type = 'boost';
            } else if (humanPlayers[0].hp < 70 && rand < 0.45) {
                type = 'heal';
            } else if (rand < 0.35) {
                type = 'heal';
            } else if (rand < 0.70) {
                type = 'boost';
            } else {
                type = 'score';
            }

            if (forcedType) type = forcedType;
            const itemGroup = new THREE.Group();
            let colorHex, emissiveHex, geo;

            if (type === 'heal') {
                // 緑のエネルギーカプセル（シールド+30%回復）
                colorHex = 0x10b981;
                emissiveHex = 0x059669;
                geo = new THREE.OctahedronGeometry(0.75, 0);
            } else if (type === 'boost') {
                // 水色のターボコア（ブースト全快＋5秒間無限ブースト）
                colorHex = 0x06b6d4;
                emissiveHex = 0x0284c7;
                geo = new THREE.ConeGeometry(0.65, 1.3, 6);
            } else {
                // 金色のスコアクリスタル（+500 PTS）
                colorHex = 0xfacc15;
                emissiveHex = 0xca8a04;
                geo = new THREE.DodecahedronGeometry(0.7, 0);
            }

            const mat = new THREE.MeshPhongMaterial({
                color: colorHex,
                emissive: emissiveHex,
                emissiveIntensity: 0.7,
                shininess: 120
            });
            const mesh = new THREE.Mesh(geo, mat);
            itemGroup.add(mesh);

            // 視認しやすい外周リング
            const ringGeo = new THREE.RingGeometry(0.95, 1.15, 24);
            const ringMat = new THREE.MeshBasicMaterial({
                color: colorHex,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.85
            });
            const ring = new THREE.Mesh(ringGeo, ringMat);
            itemGroup.add(ring);

            itemGroup.position.copy(pos);
            itemGroup.userData = {
                type: type,
                mesh: mesh,
                ring: ring,
                life: 600, // 約10秒間フィールドに存在
                bobOffset: Math.random() * Math.PI * 2
            };

            scene.add(itemGroup);
            dropItems.push(itemGroup);
        }

        // --- ブースター発動時の機体軌跡（スピードリング・トレイル） ---
        function spawnBoostTrail() {
            if(boostTrails.length>=20)return;
            const ringGeo = new THREE.RingGeometry(0.55, 0.75, 16);
            const ringMat = new THREE.MeshBasicMaterial({
                color: unlimitedBoostTimer > 0 ? 0xfacc15 : 0x38bdf8,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.65
            });
            const trail = new THREE.Mesh(ringGeo, ringMat);
            trail.position.copy(humanPlayers[0].ship.position);
            trail.rotation.copy(humanPlayers[0].ship.rotation);
            trail.userData = { life: 16 };
            scene.add(trail);
            boostTrails.push(trail);
        }

        // --- 敵からの狙撃エネルギー弾発射 ---
        function fireEnemyBullet(enemyGroup, spread = 0, speedScale=1, damage=20) {
            if(enemyBullets.length>=160)return;
            const isHeavy = enemyGroup.userData.isHeavy;
            const bulletGroup = new THREE.Group();

            // 弾コア
            const coreGeo = new THREE.SphereGeometry(0.45, 12, 12);
            const coreMat = new THREE.MeshBasicMaterial({ color: isHeavy ? 0xfacc15 : 0xf97316 });
            const core = new THREE.Mesh(coreGeo, coreMat);
            bulletGroup.add(core);

            // 視認性を高めるワイヤーフレームオーラ
            const auraGeo = new THREE.OctahedronGeometry(0.72, 0);
            const auraMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, wireframe: true });
            const aura = new THREE.Mesh(auraGeo, auraMat);
            bulletGroup.add(aura);

            bulletGroup.position.copy(enemyGroup.position);

            // 自機の少し先を予測して狙撃ベクトル計算
            const aimAtCoop=humanPlayers[1].ship&&(humanPlayers[0].hp<=0||Math.random()<.33);const aimAtWingman=aiWingman&&isAiEnabled&&Math.random()<.30;
            const predictedTarget = aimAtCoop?humanPlayers[1].ship.position.clone().addScaledVector(humanPlayers[1].velocity,12):aimAtWingman?aiWingman.position.clone().addScaledVector(aiWingmanState.velocity,12):humanPlayers[0].ship.position.clone().addScaledVector(humanPlayers[0].velocity,12);
            const dir = predictedTarget.sub(enemyGroup.position).normalize().applyAxisAngle(new THREE.Vector3(0,1,0),spread);
            const speed = isHeavy ? 0.58 : 0.45;

            bulletGroup.userData = {
                velocity: dir.multiplyScalar(speed*speedScale),
                damage,
                life: 240,
                aura: aura
            };

            scene.add(bulletGroup);
            enemyBullets.push(bulletGroup);
        }

        // --- レーザー発射 ---
        let lockedTarget=null, missileCooldown=0,coopLockedTarget=null,coopMissileCooldown=0;
        const lockForward=new THREE.Vector3(),lockDelta=new THREE.Vector3(),lockProjection=new THREE.Vector3();
        function updateLock(){
            lockedTarget=null;
            
            lockForward.set(0,0,-1).applyAxisAngle(new THREE.Vector3(1,0,0),humanPlayers[0].pitch).applyAxisAngle(new THREE.Vector3(0,1,0),humanPlayers[0].yaw);
            let best=.88;
            for(const t of targets){
                lockDelta.copy(t.position).sub(humanPlayers[0].ship.position);
                if(lockDelta.lengthSq()>10000)continue;
                const alignment=lockDelta.normalize().dot(lockForward);
                if(alignment>best){best=alignment;lockedTarget=t;}
            }
        }
        function fireMissile(){
            if(missileCooldown>0||!lockedTarget||!targets.includes(lockedTarget))return;
            missileCooldown=180;guideMissile=true;
            const m=new THREE.Mesh(new THREE.CylinderGeometry(.14,.24,1.8,8).rotateX(Math.PI/2),new THREE.MeshBasicMaterial({color:0xffd477}));
            m.position.copy(humanPlayers[0].ship.position);m.userData={velocity:lockForward.clone().multiplyScalar(1.3),life:150,target:lockedTarget,damage:4,owner:0};
            scene.add(m);lasers.push(m);playSound('shoot');
        }
        function updateLockHUD(){
            const el=document.getElementById('target-lock'), status=document.getElementById('missile-status');
            el.hidden=true;status.hidden=false;
            status.textContent=missileCooldown>0?'MISSILE '+(missileCooldown/60).toFixed(1)+'s':lockedTarget?'MISSILE READY':'MISSILE — 照準を合わせる';
            if(!lockedTarget)return;
            camera.updateMatrixWorld(true);
            lockProjection.copy(lockedTarget.position).project(camera);
            if(lockProjection.z>1||lockProjection.z< -1||Math.abs(lockProjection.x)>1||Math.abs(lockProjection.y)>1)return;
            el.style.left=((lockProjection.x+1)*50)+'%';el.style.top=((1-lockProjection.y)*50)+'%';el.hidden=false;
        }
        function fireLaser() {
            if (humanPlayers[0].shootCooldown > 0) return;
            humanPlayers[0].shootCooldown = 10; // フレーム間隔

            playSound('shoot');

            const laserGeo = new THREE.CylinderGeometry(0.08, 0.08, 3.2, 8);
            laserGeo.rotateX(Math.PI / 2);

            // 左右の翼端レーザーポッド先端から2発同時発射（Joy-Conカラー対応）
            [
                { x: -1.85, color: 0x38bdf8 },
                { x: 1.85, color: 0xf43f5e }
            ].forEach(wing => {
                const laserMat = new THREE.MeshBasicMaterial({ color: wing.color });
                const laser = new THREE.Mesh(laserGeo, laserMat);
                
                // 自機の向きに合わせて発射位置を計算
                const offset = new THREE.Vector3(wing.x, -0.02, -0.6);
                offset.applyAxisAngle(new THREE.Vector3(1, 0, 0), humanPlayers[0].pitch);
                offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), humanPlayers[0].yaw);
                
                laser.position.copy(humanPlayers[0].ship.position).add(offset);
                laser.rotation.copy(humanPlayers[0].ship.rotation);

                // 進行方向ベクトル
                const velocity = new THREE.Vector3(0, 0, -2.0);
                velocity.applyAxisAngle(new THREE.Vector3(1, 0, 0), humanPlayers[0].pitch);
                velocity.applyAxisAngle(new THREE.Vector3(0, 1, 0), humanPlayers[0].yaw);

                laser.userData = { velocity, life: 80,owner:0 };
                scene.add(laser);
                lasers.push(laser);
            });
        }

        // --- 爆発パーティクル演出 ---
        function createExplosion(pos, color = 0xf43f5e) {
            const count = Math.min(20,240-particles.length);
            if(count<=0)return;
            const geo = new THREE.TetrahedronGeometry(0.23);
            const mat = new THREE.MeshBasicMaterial({ color: color });

            for (let i = 0; i < count; i++) {
                const p = new THREE.Mesh(geo, mat);
                p.position.copy(pos);
                p.userData = {
                    velocity: new THREE.Vector3(
                        (Math.random() - 0.5) * 0.9,
                        (Math.random() - 0.5) * 0.9,
                        (Math.random() - 0.5) * 0.9
                    ),
                    life: 32
                };
                scene.add(p);
                particles.push(p);
            }
        }

        // --- 自機被弾ダメージ処理 ---
        let comboCount=0,comboUntil=0;
        function updateCombo(){const el=document.getElementById('combo-display');el.hidden=comboCount<2;el.textContent=comboCount+' COMBO +' + Math.round(100*(Math.min(3,1+Math.floor(comboCount/2)*.25)-1))+' pt';}
        // Transitional adapters for existing rendering and input state.
        function damagePlayer(amount){damageHuman(0,amount);}
        function damageHuman(id,amount){
            const player=humanPlayers[id],other=humanPlayers[1-id];
            if(!isGameActive||!applyDamage(player,amount))return;
            comboCount=0;updateCombo();updatePlayerHPUI();
            playSound('damage');triggerVibration(320,.8,1,id);
            createExplosion(player.ship.position,id?0x55ddba:0xf97316);
            if(id===0){const flash=document.getElementById('damage-flash');flash.classList.remove('bg-rose-600/0');flash.classList.add('bg-rose-600/40');setTimeout(()=>{flash.classList.remove('bg-rose-600/40');flash.classList.add('bg-rose-600/0');},160);}
            if(player.hp>0)return;
            if(!coop||!other.ship||other.hp<=0){endGame('SHIELD DEPLETED!');return;}
            player.rescuePoint=player.ship.position.clone();player.rescueTicks=0;
            if(id===0){humanPlayers[0].ship.visible=false;humanPlayers[0].velocity.set(0,0,0);}else removeCoop();
            radio((id+1)+'Pが撃墜された。救援地点へ向かおう。',false);
        }
        function updateHumanRescues(){
            for(const player of humanPlayers){
                const other=humanPlayers[1-player.id];
                if(!updateRescue(player,other))continue;
                if(player.id===0)reviveP1(35);else{player.hp=35;spawnCoop();player.invulnerable=120;}
                resetRescue(player);combatStats[other.id].rescues++;
                createExplosion(player.ship.position,player.id?0x55ddba:0x78e9f5);
                playSound('pickup');triggerVibration(180,.5,.7,player.id);
                radio((player.id+1)+'Pが復帰した。',false);
            }
        }

        function updatePlayerHPUI() {
            document.getElementById('hp-bar').style.width = humanPlayers[0].hp+'%';
            const hpDisplay = document.getElementById('player-hp-display');
            hpDisplay.textContent = `${humanPlayers[0].hp}%`;
            if (humanPlayers[0].hp <= 25) {
                hpDisplay.className = 'font-cyber text-2xl sm:text-3xl font-black text-rose-500 animate-pulse';
            } else if (humanPlayers[0].hp <= 50) {
                hpDisplay.className = 'font-cyber text-2xl sm:text-3xl font-black text-amber-400';
            } else {
                hpDisplay.className = 'font-cyber text-2xl sm:text-3xl font-black text-emerald-400';
            }
        }

        function updateBoostUI() {
            const boostBar = document.getElementById('boost-bar');
            const boostText = document.getElementById('boost-text');
            const pct = Math.round(boostEnergy);
            boostBar.style.width = `${pct}%`;

            if (unlimitedBoostTimer > 0) {
                boostText.textContent = 'MAX!!';
                boostText.className = 'font-cyber text-xs font-bold text-amber-300 animate-pulse';
                boostBar.className = 'h-full bg-gradient-to-r from-amber-400 to-yellow-300 transition-all duration-75';
            } else if (boostOverheat) {
                boostText.textContent = 'CHARGE';
                boostText.className = 'font-cyber text-xs font-bold text-rose-400 animate-pulse';
                boostBar.className = 'h-full bg-rose-500 transition-all duration-75';
            } else {
                boostText.textContent = `${pct}%`;
                boostText.className = 'font-cyber text-xs font-bold text-cyan-300';
                boostBar.className = 'h-full bg-gradient-to-r from-cyan-400 to-sky-500 transition-all duration-75';
            }
        }

        // --- ゲーム開始・リセット・終了処理 ---
        let coopGuideStep=0,coopGuideSince=0,coopGuidePicked=false,coopGuideMissile=false;
        let guideEnabled=false,guideStep=-1,guideSince=0,guideDevice='',guidePicked=false,guideMissile=false,guideCombatSeen=false;
        const trainingPanel=document.getElementById('training-hud'),trainingEnabled=document.getElementById('training-enabled');
        trainingEnabled.checked=localStorage.getItem('cyber-extra-guide')==='true';
        trainingEnabled.onchange=()=>localStorage.setItem('cyber-extra-guide',String(trainingEnabled.checked));
        const lessons=[
            ['移動','ゲートへ向かおう','W A S D','左スティック','move'],
            ['照準','機首を目的地に向けよう','矢印キー / マウス','右スティック','aim'],
            ['高度','上下に移動できる','Q / E','L1 / R1','height'],
            ['ブースト','目的地まで加速しよう','Shift','L2','boost'],
            ['射撃','敵機に照準を合わせて撃とう','Space','R2','fire'],
            ['ミサイル','ロックオンして発射しよう','F','右スティック押し込み','missile'],
            ['アイテム','敵が落としたアイテムに近づこう','','','pickup']
        ];
        function finishTraining(){if(!isGameActive)coopGuideStep=7;guideEnabled=false;guideStep=-1;trainingPanel.hidden=true;}
        function showGuide(step,device,now){
            if(step===guideStep&&device===guideDevice)return;
            if(step!==guideStep)guideSince=now;
            guideStep=step;guideDevice=device;
            const lesson=lessons[step];trainingPanel.hidden=!lesson;
            if(!lesson)return;
            document.getElementById('training-progress').textContent='操作ガイド';
            document.getElementById('training-title').textContent=lesson[0];
            const hint=device==='remote'||device==='touch'?['MOVE','AIM','上昇 / 下降','BOOST','FIRE','MISSILE',''][step]:lesson[device==='pad'?3:2];document.getElementById('training-hint').textContent=lesson[1]+(hint?' · '+hint:'');
            const diagram=document.getElementById('guide-diagram');diagram.dataset.device=device;diagram.dataset.action=lesson[4];diagram.hidden=step===6;
        }
        function updateTraining(moveX,moveZ,moveY,lookX,lookY,firing,boosting){
            if(!guideEnabled||!isGameActive)return;
            const now=performance.now(),device=Array.from(navigator.getGamepads?.()||[]).some(Boolean)?'pad':controllerSources().some(s=>s.type==='remote')?'remote':matchMedia('(pointer:coarse)').matches?'touch':'keyboard';
            if(targets.length)guideCombatSeen=true;
            if(guideStep<0){showGuide(guideCombatSeen?4:0,device,now);return;}
            if(guideCombatSeen&&guideStep<4){showGuide(4,device,now);return;}
            showGuide(guideStep,device,now);
            const elapsed=now-guideSince;
            const done=[Math.hypot(moveX,moveZ)>.2,Math.abs(lookX)+Math.abs(lookY)>.2||isMouseDragging,Math.abs(moveY)>.2,boosting,firing,guideMissile,guidePicked][guideStep];
            if(guideStep===3&&!guideCombatSeen){if(elapsed>5000||done&&elapsed>800)trainingPanel.hidden=true;return;}
            if(guideStep===6){if(guidePicked||elapsed>12000)finishTraining();return;}
            if(elapsed>6500||done&&elapsed>800)showGuide(guideStep+1,device,now);
        }
        document.getElementById('skip-training').onclick=finishTraining;
        document.getElementById('open-settings').onclick=()=>{const pin=localStorage.getItem('cyber-admin-pin');if(pin&&prompt('管理者PIN')!==pin)return;document.getElementById('start-overlay').classList.add('hidden');document.getElementById('settings-overlay').classList.remove('hidden');};
        document.getElementById('close-settings').onclick=()=>{document.getElementById('settings-overlay').classList.add('hidden');document.getElementById('start-overlay').classList.remove('hidden');};
        document.getElementById('admin-lock').onclick=()=>{const old=localStorage.getItem('cyber-admin-pin');if(old&&prompt('現在のPIN')!==old)return;const pin=prompt('新しいPIN（空欄で解除）');if(pin===null)return;if(pin&&!/^\d{4,8}$/.test(pin)){alert('4〜8桁の数字を指定');return;}if(pin)localStorage.setItem('cyber-admin-pin',pin);else localStorage.removeItem('cyber-admin-pin');};
        const exhibitionToggle=document.getElementById('exhibition-enabled');
        exhibitionToggle.checked=localStorage.getItem('cyber-exhibition')==='true';
        exhibitionToggle.onchange=()=>localStorage.setItem('cyber-exhibition',String(exhibitionToggle.checked));
        let lastActivity=performance.now(), exhibitionElapsed=0, demoMode=false,demoStarted=0,rankingEntry=null;
        const demoToggle=document.getElementById('demo-enabled');demoToggle.checked=localStorage.getItem('cyber-demo')!=='false';demoToggle.onchange=()=>localStorage.setItem('cyber-demo',String(demoToggle.checked));
        let secondPlayerJoined=false;
        function updatePartyMenu(){const button=document.getElementById('coop-start'),count=controllerSources().length;button.disabled=!secondPlayerJoined&&count<2;button.setAttribute('aria-pressed',String(secondPlayerJoined));const label=secondPlayerJoined?'2P参加中 −':'＋ 2Pを追加';if(button.textContent!==label)button.textContent=label;button.title=count<2?'ゲームパッドまたはスマホを2台接続してください':secondPlayerJoined?'2Pを解除':'2Pを追加';}
        document.getElementById('coop-start').onclick=()=>{if(!secondPlayerJoined&&controllerSources().length<2)return;secondPlayerJoined=!secondPlayerJoined;updatePartyMenu();document.getElementById('title-ranking-mode').value=secondPlayerJoined?'coop-challenge':'challenge';renderTitleRanking();};
        function startDemo(){setCoop(false);demoMode=true;demoStarted=performance.now();gameMode='challenge';startNewGame();document.getElementById('demo-banner').hidden=false;}
        function stopDemo(){if(demoMode)returnToTitle();}
        function noteActivity(){lastActivity=performance.now();}
        for(const event of ['keydown','pointerdown','touchstart'])window.addEventListener(event,e=>{if(demoMode){e.preventDefault();e.stopImmediatePropagation();stopDemo();}},{capture:true,passive:false});
        for(const event of ['keydown','pointerdown','pointermove','touchstart'])window.addEventListener(event,noteActivity,{passive:true});
        function returnToTitle(){
            for(const list of [targets,lasers,enemyBullets,dropItems,particles]){for(const object of list)retireObject(object);list.length=0;}clearRouteWorld();releaseRetired();
            finishTraining();setCoop(false);demoMode=false;document.getElementById('demo-banner').hidden=true;paused=false;isGameActive=false;isGameOver=false;radioSequence++;radioGeneration=null;clearInput();
            document.body.classList.remove('playing');
            for(const id of ['pause-overlay','gameover-overlay','stage-overlay','ranking-overlay'])document.getElementById(id).classList.add('hidden');
            document.getElementById('mission-radio').hidden=true;document.getElementById('hazard-warning').hidden=true;document.getElementById('boss-warning').hidden=true;
            document.getElementById('start-overlay').classList.remove('hidden');renderTitleRanking();noteActivity();
        }
        function rankingKey(){return (coop?'coop-':'')+(gameMode==='stage'?'stage-'+stageIndex:'challenge');}
        function saveRanking(){rankingEntry=addRanking(rankingKey(),score,killsCount);}
        function renderTitleRanking(){const list=document.getElementById('title-ranking-list'),key=document.getElementById('title-ranking-mode').value;list.replaceChildren();const entries=rankings()[key]||[];entries.slice(0,5).forEach((r,i)=>{const li=document.createElement('li');for(const v of [String(i+1).padStart(2,'0'),r.name||'ゲスト',Number(r.score).toLocaleString()+' pt']){const span=document.createElement('span');span.textContent=v;li.append(span);}list.append(li);});if(!entries.length){const li=document.createElement('li');li.textContent='まだ記録がありません';list.append(li);}}
        document.getElementById('title-ranking-mode').onchange=renderTitleRanking;renderTitleRanking();
        function renderRanking(){const key=document.getElementById('ranking-mode').value,list=rankings()[key]||[],el=document.getElementById('ranking-list');el.replaceChildren();list.forEach((r,i)=>{const li=document.createElement('li');li.textContent=(i+1)+'位　'+(r.name||'ゲスト')+'　'+r.score+' pt　撃破 '+r.kills;el.append(li);});if(!list.length){const li=document.createElement('li');li.textContent='記録なし';el.append(li);}}
        document.getElementById('open-ranking').onclick=()=>{renderRanking();document.getElementById('start-overlay').classList.add('hidden');document.getElementById('ranking-overlay').classList.remove('hidden');};
        document.getElementById('ranking-mode').onchange=renderRanking;
        document.getElementById('ranking-back').onclick=returnToTitle;
        document.getElementById('save-name').onclick=()=>{if(!rankingEntry)return;if(!renameRanking(rankingKey(),rankingEntry.id,document.getElementById('ranking-name').value))return;document.getElementById('save-name').textContent='保存済み';};
        document.getElementById('ranking-export').onclick=()=>{const quote=v=>'"'+String(v).replace(/^[=+@\-\t\r]/,m=>"'"+m).replaceAll('"','""')+'"';const rows=[['mode','rank','name','score','kills']];for(const [mode,list] of Object.entries(rankings()))list.forEach((r,i)=>rows.push([mode,i+1,r.name||'ゲスト',r.score,r.kills]));const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='cyber-starfighter-ranking.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
        document.getElementById('ranking-reset').onclick=()=>{if(confirm('全ランキングと最高スコアを初期化する？')){localStorage.removeItem('cyber-rankings');localStorage.removeItem('cyber-best');stages.forEach((_,i)=>localStorage.removeItem('cyber-stage-best-'+i));}};
        function startNewGame() {
            if(!demoMode&&secondPlayerJoined&&controllerSources().length<2){returnToTitle();return;}setCoop(!demoMode&&secondPlayerJoined);
            controllerPause=false;missingControllerSince=0;noteActivity();exhibitionElapsed=0;hazardNext=0;coopHazardNext=0;musicBeat=0;musicNext=0;document.getElementById('hazard-warning').hidden=true;comboCount=0;comboUntil=0;updateCombo();reactionAt=performance.now();reactionHP=100;reactionKills=0;reactionBoost=100;reactionIdle=false;reactionCritical=false;
            if(!demoMode)initAudio();
            clearRouteWorld();routeIndex=0;routeFighting=false;arenaDecor.visible=gameMode==='challenge';
            document.getElementById('mission-radio').hidden=true;
            document.getElementById('mode-label').textContent=gameMode==='stage'?'AREA':'WAVE';
            document.getElementById('time-hud').hidden=gameMode==='stage';
            paused = false; document.body.classList.add('playing');
            document.getElementById('pause-overlay').classList.add('hidden');
            humanPlayers[0].shootCooldown = 0;
            removeCoop();if(coop){humanPlayers[1].yaw=0;humanPlayers[1].pitch=0;humanPlayers[1].shootCooldown=0;coopBoost=100;coopTurbo=0;}if(!isAiEnabled)removeAiWingman();restoreWingman(true);radioSequence++;radioGeneration=null;
            lockedTarget=null;missileCooldown=0;coopLockedTarget=null;coopMissileCooldown=0;
            particles.forEach(p => retireObject(p)); particles = [];
            humanPlayers[0].position.set(0,4,18);humanPlayers[0].velocity.set(0,0,0);humanPlayers[0].yaw=0;humanPlayers[0].pitch=0;humanPlayers[0].ship.position.copy(humanPlayers[0].position);if(humanPlayers[1].ship)humanPlayers[1].ship.position.copy(humanPlayers[0].ship.position).add(new THREE.Vector3(-4,1.5,2));if(aiWingman)aiWingman.position.copy(humanPlayers[0].ship.position).add(new THREE.Vector3(4,1.5,2));clearInput();
            score = 0;
            killsCount = 0;combatStats=Array.from({length:3},()=>({kills:0,damage:0,rescues:0}));
            timeLeft = GAME_DURATION;
            humanPlayers[0].hp = MAX_PLAYER_HP;
            humanPlayers[0].invulnerable = 0;
            boostEnergy = MAX_BOOST;
            boostOverheat = false;
            unlimitedBoostTimer = 0;
            isGameActive = true;
            isGameOver = false;

            document.getElementById('score-display').textContent = '0';
            const timerDisplay = document.getElementById('timer-display');
            timerDisplay.textContent = timeLeft.toFixed(1);
            timerDisplay.classList.remove('text-rose-500', 'animate-pulse');
            timerDisplay.classList.add('text-white');
            updatePlayerHPUI();
            updateBoostUI();

            document.getElementById('start-overlay').classList.add('hidden');
            document.getElementById('gameover-overlay').classList.add('hidden');

            // 既存オブジェクトのクリア
            lasers.forEach(l => retireObject(l));
            lasers = [];
            enemyBullets.forEach(b => retireObject(b));
            enemyBullets = [];
            dropItems.forEach(d => retireObject(d));
            dropItems = [];
            boostTrails.forEach(tr => retireObject(tr));
            boostTrails = [];
            targets.forEach(t => retireObject(t));
            targets = [];
            wave = 1; waveDelay = 0;
            wingmanCommand = 0; currentTacticMode = 'BALANCED'; lastAiEvalTime = 0;
            commandButton.textContent = '僚機の戦術：自動';
            guideEnabled=!demoMode&&((gameMode==='stage'&&stageIndex===0)||trainingEnabled.checked);guideStep=-1;guideSince=0;coopGuideStep=0;coopGuideSince=performance.now();coopGuidePicked=false;coopGuideMissile=false;guidePicked=false;guideMissile=false;guideCombatSeen=false;trainingPanel.hidden=true;
            if(gameMode==='stage'){scene.fog.density=.0018;buildRouteWorld();}else scene.fog.density=.005;
            beginMission();

            // 自機位置リセット
            humanPlayers[0].position.set(0, 4, 18);
            humanPlayers[0].velocity.set(0, 0, 0);
            humanPlayers[0].yaw = 0;
            humanPlayers[0].pitch = 0;
            humanPlayers[0].ship.visible = true;
            lastFrameTime = performance.now();
        }

        function endGame(reasonTitle = 'TIME UP!') {
            if(!isGameActive)return;
            if(demoMode){returnToTitle();return;}
            isGameActive = false;
            isGameOver = true;finishTraining();
            saveRanking();noteActivity();radioSequence++;radioGeneration=null;document.getElementById('ranking-name').value='';document.getElementById('save-name').textContent='名前を保存';
            document.body.classList.remove('playing');
            const bestKey=gameMode==='stage'?'cyber-stage-best-'+stageIndex:'cyber-best';
            document.getElementById('next-stage').hidden=!(gameMode==='stage'&&reasonTitle==='MISSION COMPLETE'&&stageIndex<stages.length-1);
            const best = Math.max(score, Number(localStorage.getItem(bestKey) || 0));
            localStorage.setItem(bestKey, best);
            document.getElementById('best').textContent = best;
            gameOverTimestamp = performance.now();

            document.getElementById('gameover-title').textContent = reasonTitle;
            document.getElementById('gameover-desc').textContent =
                reasonTitle === 'MISSION COMPLETE'
                    ? (gameMode==='stage'?'敵旗艦を撃破した。作戦成功。':'全ウェーブを突破した。作戦成功。')
                    : reasonTitle === 'TIME UP!' ? (gameMode==='stage'?'制限時間終了。次の出撃で敵旗艦の撃破を目指そう。':'制限時間終了。次の出撃で全ウェーブ突破を目指そう。')
                    : 'シールドが破壊されました！回避とブーストを活用して再挑戦しよう。';

            const rank=document.getElementById('mission-rank');const complete=reasonTitle==='MISSION COMPLETE';const remaining=coop?(humanPlayers[0].hp+humanPlayers[1].hp)/2:humanPlayers[0].hp;rank.textContent=complete?(remaining>=75?'S':remaining>=45?'A':'B'):'C';rank.dataset.rank=rank.textContent;
            document.getElementById('final-score').textContent = score;
            document.getElementById('final-kills').textContent = killsCount;const report=document.getElementById('coop-results');report.hidden=!coop;report.replaceChildren();if(coop){for(const [i,label] of ['1P','2P','AI'].entries()){const row=document.createElement('div');row.className='coop-result-row';const stat=combatStats[i];for(const value of [label,stat.kills+' 機',stat.damage+' DMG',i===2?'—':stat.rescues+' 救援']){const cell=document.createElement('span');cell.textContent=value;row.append(cell);}report.append(row);}}
            document.getElementById('final-mode-label').textContent=gameMode==='stage'?'AREA':'WAVE';
            document.getElementById('final-wave').textContent = gameMode==='stage'?(routeIndex+1)+' / '+routePoints.length:wave+' / '+WAVE_COUNT;
            document.getElementById('gameover-overlay').classList.remove('hidden');

            triggerVibration(500, 0.7, 1.0);
        }

        // --- Gamepad API 入力ポーリング & HUD更新 ---
        let menuPadPrevious={},menuPadOverlay=null,menuPadIndex=0,menuPadRepeat=0;
        function updateMenuPad(now){
            const gp=Array.from(navigator.getGamepads?.()||[]).find(Boolean)||controllerSources().map(sourcePad).find(Boolean);
            if(!gp){menuPadPrevious={};menuPadOverlay=null;document.querySelectorAll('.pad-selected').forEach(e=>e.classList.remove('pad-selected'));return;}
            const input={up:!!gp.buttons[12]?.pressed||gp.axes[1]<-.55,down:!!gp.buttons[13]?.pressed||gp.axes[1]>.55,left:!!gp.buttons[14]?.pressed||gp.axes[0]<-.55,right:!!gp.buttons[15]?.pressed||gp.axes[0]>.55,ok:!!gp.buttons[0]?.pressed||!!gp.buttons[1]?.pressed||!!gp.buttons[7]?.pressed||(gp.buttons[7]?.value||0)>.5,back:!!gp.buttons[3]?.pressed};
            const edge=k=>input[k]&&!menuPadPrevious[k];const overlay=Array.from(document.querySelectorAll('.overlay:not(.hidden)')).find(e=>e.id!=='loading-overlay');
            if(overlay&&(!isGameActive||paused)&&!demoMode){
                const buttons=Array.from(overlay.querySelectorAll('button:not(:disabled),input[type=checkbox],select,summary')).filter(e=>e.getClientRects().length&&!e.hidden);
                if(overlay!==menuPadOverlay){menuPadOverlay=overlay;menuPadIndex=0;menuPadRepeat=now+180;}
                if(buttons.length){
                    if(now>=menuPadRepeat){if(edge('up')||edge('left'))menuPadIndex=(menuPadIndex+buttons.length-1)%buttons.length;else if(edge('down')||edge('right'))menuPadIndex=(menuPadIndex+1)%buttons.length;}
                    menuPadIndex=Math.min(menuPadIndex,buttons.length-1);
                    const selected=buttons[menuPadIndex];document.querySelectorAll('.pad-selected').forEach(e=>{if(e!==selected)e.classList.remove('pad-selected');});selected.classList.add('pad-selected');
                    if(edge('up')||edge('down')||edge('left')||edge('right')){selected.scrollIntoView({block:'nearest'});noteActivity();}
                    if(now>=menuPadRepeat&&edge('ok')){if(selected.tagName==='SELECT'){selected.selectedIndex=(selected.selectedIndex+1)%selected.options.length;selected.dispatchEvent(new Event('change'));}else selected.click();noteActivity();}
                    if(now>=menuPadRepeat&&edge('back')){const back={ 'stage-overlay':'stage-back','ranking-overlay':'ranking-back','settings-overlay':'close-settings','pause-overlay':'resume','gameover-overlay':'result-home'}[overlay.id];if(back)document.getElementById(back)?.click();noteActivity();}
                }
            }else{menuPadOverlay=null;document.querySelectorAll('.pad-selected').forEach(e=>e.classList.remove('pad-selected'));}
            menuPadPrevious=input;
        }
        function updateGamepad() {
            const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
            if(coop)activeGamepadIndex=coopPads[0]?.type==='pad'?coopPads[0].index:null;
            let gp = null;

            // アクティブなゲームパッドを探す
            if (activeGamepadIndex !== null && gamepads[activeGamepadIndex]) {
                gp = gamepads[activeGamepadIndex];
            } else if(!coop) {
                for (let i = 0; i < gamepads.length; i++) {
                    if (gamepads[i]) {
                        gp = gamepads[i];
                        activeGamepadIndex = i;
                        break;
                    }
                }
            }

            if(coop)gp=sourcePad(coopPads[0]);else if(!gp){const source=controllerSources().find(s=>s.type==='remote');if(source)gp=sourcePad(source);}
            let moveX = 0, moveZ = 0, moveY = 0;
            let lookX = 0, lookY = 0;
            let isFiring = false;
            let isBoosting = false;

            if (gp) {
                // デッドゾーン処理（ドリフト対策）
                const applyDeadzone = (val, dz = 0.14) => Math.abs(val) < dz ? 0 : val;

                const ax0 = gp.axes[0] !== undefined ? applyDeadzone(gp.axes[0]) : 0;
                const ax1 = gp.axes[1] !== undefined ? applyDeadzone(gp.axes[1]) : 0;
                const ax2 = gp.axes[2] !== undefined ? applyDeadzone(gp.axes[2]) : 0;
                const ax3 = gp.axes[3] !== undefined ? applyDeadzone(gp.axes[3]) : 0;

                const pausePressed=!!gp.buttons[9]?.pressed;if(pausePressed&&!pausePadHeld&&isGameActive&&!demoMode){pausePadHeld=true;togglePause();return;}pausePadHeld=pausePressed;
                const pressed = gp.buttons.some(b => b.pressed);
                if(demoMode&&(pressed||Math.abs(ax0)+Math.abs(ax1)+Math.abs(ax2)+Math.abs(ax3)>.3)){stopDemo();padPressed=pressed;return;}
                padPressed = pressed;
                // 移動・カメラ操作マッピング
                moveX = ax0;
                moveZ = ax1;
                lookX = ax2;
                lookY = ax3;

                // 十字キー（B12:上, B13:下, B14:左, B15:右）も移動補助に対応
                if (gp.buttons[12]?.pressed) moveZ -= 1;
                if (gp.buttons[13]?.pressed) moveZ += 1;
                if (gp.buttons[14]?.pressed) moveX -= 1;
                if (gp.buttons[15]?.pressed) moveX += 1;

                // 上昇・下降 (L1/L: B4, R1/R: B5)
                if (gp.buttons[4]?.pressed) moveY -= 1;
                if (gp.buttons[5]?.pressed) moveY += 1;

                // ブースト (L2/ZL: B6, X/Yボタン: B2/B3)
                if (gp.buttons[6]?.pressed || (gp.buttons[6]?.value > 0.3) || gp.buttons[2]?.pressed || gp.buttons[3]?.pressed) {
                    isBoosting = true;
                }

                // 射撃 (A/B: B0/B1, R2/ZR: B7)
                if (gp.buttons[0]?.pressed || gp.buttons[1]?.pressed || gp.buttons[7]?.pressed || (gp.buttons[7]?.value > 0.3)) {
                    isFiring = true;
                }
            }

            if (!gp) padPressed = false;
            if (!isGameActive) return;
            const remote=null;
            if(remote&&performance.now()-remote.time<300){moveX+=remote.x;moveZ+=remote.z;lookX+=remote.a;lookY+=remote.b;moveY+=Number(remote.up)-Number(remote.down);isFiring||=remote.fire;isBoosting||=remote.boost;}
            moveX += touch.move.x; moveZ += touch.move.y;
            lookX += touch.look.x; lookY += touch.look.y;
            // キーボード入力の合成（コントローラー未接続時や併用テスト用）
            if (keys['KeyW']) moveZ -= 1;
            if (keys['KeyS']) moveZ += 1;
            if (keys['KeyA']) moveX -= 1;
            if (keys['KeyD']) moveX += 1;
            if (keys['KeyE']) moveY += 1;
            if (keys['KeyQ']) moveY -= 1;
            if (keys['ArrowLeft']) lookX -= 0.8;
            if (keys['ArrowRight']) lookX += 0.8;
            if (keys['ArrowUp']) lookY -= 0.8;
            if (keys['ArrowDown']) lookY += 0.8;
            if (keys['ShiftLeft'] || keys['ShiftRight'] || keys['KeyB']) isBoosting = true;
            if (keys['Space']) isFiring = true;

            if(Math.abs(moveX)+Math.abs(moveZ)+Math.abs(moveY)+Math.abs(lookX)+Math.abs(lookY)>.15||isFiring||isBoosting)noteActivity();
            if(demoMode){const r=window.remoteInput;if(r&&performance.now()-r.time<300&&(r.fire||r.boost||r.missile||r.up||r.down||Math.abs(r.x)+Math.abs(r.z)+Math.abs(r.a)+Math.abs(r.b)>.3)){stopDemo();return;}let t=null,d=Infinity;for(const e of targets){const n=e.position.distanceToSquared(humanPlayers[0].position);if(n<d){d=n;t=e;}}if(t){const v=t.position.clone().sub(humanPlayers[0].position);const yaw=Math.atan2(-v.x,-v.z),pitch=Math.atan2(v.y,Math.hypot(v.x,v.z));const error=Math.atan2(Math.sin(yaw-humanPlayers[0].yaw),Math.cos(yaw-humanPlayers[0].yaw));lookX=THREE.MathUtils.clamp(-error/.045,-1,1);lookY=THREE.MathUtils.clamp((humanPlayers[0].pitch-pitch)/.035,-1,1);moveZ=d>400?-0.7:d<100?.6:0;moveX=Math.sin(performance.now()/900)*.5;moveY=THREE.MathUtils.clamp(v.y*.1,-.5,.5);isFiring=Math.abs(error)<.2;isBoosting=false;}}
            updateTraining(moveX,moveZ,moveY,lookX,lookY,isFiring,isBoosting);
            // ブースターエネルギー消費＆自動チャージ計算
            if (unlimitedBoostTimer > 0) {
                unlimitedBoostTimer--;
                boostEnergy = MAX_BOOST;
                boostOverheat = false;
            }

            const hasMoveInput = (Math.abs(moveX) > 0.05 || Math.abs(moveZ) > 0.05 || Math.abs(moveY) > 0.05);
            let activeBoost = false;

            if (isBoosting && !boostOverheat && boostEnergy > 0) {
                activeBoost = true;
                // 入力がない状態でブーストを押した場合は前方へ自動ダッシュ！
                if (!hasMoveInput) {
                    moveZ = -1;
                }
                if (unlimitedBoostTimer <= 0) {
                    boostEnergy = Math.max(0, boostEnergy - 0.85);
                    if (boostEnergy <= 0) {
                        boostOverheat = true;
                        showToast('BOOSTER OVERHEAT! チャージ中...', 'bg-rose-500 text-white');
                    }
                }
            } else {
                // 非ブースト時は急速リチャージ
                boostEnergy = Math.min(MAX_BOOST, boostEnergy + 0.55);
                if (boostOverheat && boostEnergy >= 35) {
                    boostOverheat = false;
                }
            }
            updateBoostUI();

            // 入力値のクランプ
            moveX = Math.max(-1, Math.min(1, moveX));
            moveZ = Math.max(-1, Math.min(1, moveZ));
            moveY = Math.max(-1, Math.min(1, moveY));

            // 姿勢（Yaw / Pitch）の更新
            humanPlayers[0].yaw -= lookX * 0.045;
            humanPlayers[0].pitch -= lookY * 0.035;
            humanPlayers[0].pitch = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, humanPlayers[0].pitch));

            // 移動ベクトルの計算（機体の向き基準）
            const currentSpeed = humanPlayers[0].speed * (activeBoost ? humanPlayers[0].boostMultiplier : 1.0);
            const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), humanPlayers[0].yaw);
            const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), humanPlayers[0].yaw);

            const targetVel = new THREE.Vector3();
            targetVel.addScaledVector(forward, moveZ * currentSpeed);
            targetVel.addScaledVector(right, moveX * currentSpeed);
            targetVel.y = moveY * currentSpeed * 0.85;

            humanPlayers[0].velocity.lerp(targetVel, activeBoost ? 0.24 : 0.16);
            humanPlayers[0].position.add(humanPlayers[0].velocity);

            // フィールド境界制限
            const stageBounds=gameMode==='stage';
            const limit=stageBounds?110:62;
            humanPlayers[0].position.x = Math.max(-limit, Math.min(limit, humanPlayers[0].position.x));
            humanPlayers[0].position.z = Math.max(stageBounds?-610:-62, Math.min(62, humanPlayers[0].position.z));
            humanPlayers[0].position.y = Math.max(1.8, Math.min(36, humanPlayers[0].position.y));

            resolveRouteCollision();
            // 3Dモデルの反映
            humanPlayers[0].ship.position.copy(humanPlayers[0].position);
            humanPlayers[0].ship.rotation.order = 'YXZ';
            humanPlayers[0].ship.rotation.y = humanPlayers[0].yaw;
            humanPlayers[0].ship.rotation.x = humanPlayers[0].pitch;
            // 左右移動・旋回時のバンク角（戦闘機らしいロール傾き）演出
            const targetRoll = (-moveX * 0.48) + (lookX * 0.25);
            humanPlayers[0].ship.rotation.z = THREE.MathUtils.lerp(humanPlayers[0].ship.rotation.z, targetRoll, 0.18);

            // ブースト時のアフターバーナー炎＆スラスターエフェクト
            const flameScaleZ = activeBoost ? (2.1 + Math.random() * 0.7) : (0.8 + Math.random() * 0.25);
            const flameColor = activeBoost ? (unlimitedBoostTimer > 0 ? 0xfacc15 : 0xf43f5e) : 0x38bdf8;
            if (leftFlame && rightFlame) {
                leftFlame.scale.set(activeBoost ? 1.45 : 1.0, activeBoost ? 1.45 : 1.0, flameScaleZ);
                rightFlame.scale.set(activeBoost ? 1.45 : 1.0, activeBoost ? 1.45 : 1.0, flameScaleZ);
                leftFlame.material.color.setHex(flameColor);
                rightFlame.material.color.setHex(flameColor);
            }
            thrusterLight.intensity = activeBoost ? 4.5 : 1.5;
            thrusterLight.color.setHex(flameColor);

            if (activeBoost && Math.random() < 0.5) {
                spawnBoostTrail();
            }

            // 射撃処理（ゲームプレイ中のみ発射可能）
            if (humanPlayers[0].shootCooldown > 0) humanPlayers[0].shootCooldown--;
            if (isFiring && isGameActive) {
                fireLaser();
            }

            // カメラ追従（戦闘機の少し後ろ上から見下ろすTPS視点、ブースト時はFOVも広がってスピード感UP）
            const targetFov = activeBoost ? 78 : 65;
            if (Math.abs(camera.fov - targetFov) > 0.1) {
                camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 0.15);
                camera.updateProjectionMatrix();
            }

            const camDistZ = activeBoost ? 7.8 : 6.4;
            const camOffset = new THREE.Vector3(0, 2.0, camDistZ);
            camOffset.applyAxisAngle(new THREE.Vector3(1, 0, 0), humanPlayers[0].pitch * 0.6);
            camOffset.applyAxisAngle(new THREE.Vector3(0, 1, 0), humanPlayers[0].yaw);
            
            const desiredCamPos = humanPlayers[0].ship.position.clone().add(camOffset);
            camera.position.lerp(desiredCamPos, 0.2);

            const lookTarget = new THREE.Vector3(0, 0, -16);
            lookTarget.applyAxisAngle(new THREE.Vector3(1, 0, 0), humanPlayers[0].pitch);
            lookTarget.applyAxisAngle(new THREE.Vector3(0, 1, 0), humanPlayers[0].yaw);
            lookTarget.add(humanPlayers[0].ship.position);
            camera.lookAt(lookTarget);
        }

        // 機首基準の水平レーダー。円周は探知範囲外の方向を示す。
        const radar = document.getElementById('radar');
        const radarCtx = radar.getContext('2d');
        const radarPoint = new THREE.Vector3();
        const labelPoint = new THREE.Vector3();
        const labelView = new THREE.Vector3();
        const commandButton = document.getElementById('wingman-command');
        let wingmanCommand = 0;
        const commandNames = ['自動','攻撃','護衛'];
        function cycleWingmanCommand() {
            if ((!isGameActive && !paused) || !isAiEnabled) return;
            wingmanCommand = (wingmanCommand + 1) % 3;
            commandButton.textContent = '僚機の戦術：' + commandNames[wingmanCommand];
            if (wingmanCommand) currentTacticMode = wingmanCommand === 1 ? 'AGGRESSIVE' : 'EVASIVE';
            else evaluateTacticsWithAI(true);
        }
        commandButton.addEventListener('click',cycleWingmanCommand);
        function updateUnitLabel(id, unit, height) {
            const el = document.getElementById(id);
            if (!unit) { el.hidden = true; return; }
            labelPoint.copy(unit.position);
            labelPoint.y += height * 0.65;
            labelView.copy(labelPoint).applyMatrix4(camera.matrixWorldInverse);
            labelPoint.project(camera);
            el.hidden = labelView.z >= 0 || Math.abs(labelPoint.x)>1 || Math.abs(labelPoint.y)>1 || labelPoint.z>1;
            if (!el.hidden) {
                el.style.left = ((labelPoint.x+1)*50)+'%';
                el.style.top = ((1-labelPoint.y)*50)+'%';
            }
        }
        function updateUnitLabels() {
            camera.updateMatrixWorld(true);
            updateUnitLabel('player-label',humanPlayers[0].ship,1.5);
            updateUnitLabel('wingman-label',isAiEnabled?aiWingman:null,1.6);
            document.getElementById('wingman-hp').style.width=wingmanHP+'%';document.getElementById('wingman-hp-text').textContent=wingmanHP+'%';
            document.getElementById('wingman-hud').hidden=!isAiEnabled;document.getElementById('wingman-hud-text').textContent=wingmanHP?wingmanHP+'%':'撃墜';
            commandButton.hidden = !isAiEnabled;document.getElementById('coop-hp').textContent=humanPlayers[1].hp?humanPlayers[1].hp+'%':'撃墜・次エリアで復帰';document.getElementById('coop-boost').textContent=Math.round(coopBoost)+'%';document.getElementById('coop-connection').textContent=coop&&!sourceConnected(coopPads[1])?'2P コントローラー未接続':'';
            const arrow = document.getElementById('enemy-direction');
            let nearest=null, distance=Infinity;
            for(const t of targets){const d=t.position.distanceToSquared(humanPlayers[0].ship.position);if(d<distance){nearest=t;distance=d;}}
            if(gameMode==='stage'&&!routeFighting)nearest={position:routePoints[routeIndex]};
            arrow.style.color=gameMode==='stage'&&!routeFighting?'#b5f7ff':'#ff647f';
            if(!nearest){arrow.hidden=true;return;}
            labelView.copy(nearest.position).applyMatrix4(camera.matrixWorldInverse);
            labelPoint.copy(nearest.position).project(camera);
            if(labelView.z<0 && Math.abs(labelPoint.x)<.88 && Math.abs(labelPoint.y)<.78){arrow.hidden=true;return;}
            const angle=Math.atan2(labelView.x,labelView.y);
            const x=Math.sin(angle), y=Math.cos(angle);
            arrow.hidden=false;
            arrow.style.left=(50+x*42)+'%';
            arrow.style.top=(50-y*32)+'%';
            arrow.style.transform='translate(-50%,-50%) rotate('+angle+'rad)';
        }
        function updateCombatHUD() {
            updateUnitLabels();updateRouteHUD();updateLockHUD();
            if(performance.now()>radioUntil)document.getElementById('mission-radio').hidden=true;
            const ctx=radarCtx, center=80, range=65;
            ctx.clearRect(0,0,160,160);
            ctx.strokeStyle='#82d7e64d';ctx.lineWidth=1;
            for(const radius of [25,50,75]){ctx.beginPath();ctx.arc(center,center,radius,0,Math.PI*2);ctx.stroke();}
            ctx.beginPath();ctx.moveTo(5,80);ctx.lineTo(155,80);ctx.moveTo(80,5);ctx.lineTo(80,155);ctx.stroke();
            function dot(object,color,size){
                radarPoint.copy(object.position).sub(humanPlayers[0].ship.position).applyAxisAngle(new THREE.Vector3(0,1,0),-humanPlayers[0].yaw);
                const scale=75/Math.max(range,Math.hypot(radarPoint.x,radarPoint.z));
                ctx.fillStyle=color;ctx.beginPath();ctx.arc(center+radarPoint.x*scale,center+radarPoint.z*scale,size,0,Math.PI*2);ctx.fill();
            }
            if(gameMode==='stage'&&!routeFighting)dot({position:routePoints[routeIndex]},'#ffffff',5);
            targets.forEach(t=>dot(t,t.userData.isBoss?'#ffbd67':t.userData.interceptor?'#60e6bc':'#ff647f',t.userData.isBoss?5:3));
            dropItems.forEach(d=>dot(d,d.userData.type==='heal'?'#60e6bc':d.userData.type==='boost'?'#67c9ff':'#facc15',2.5));
            if(aiWingman&&isAiEnabled)dot(aiWingman,'#b8a2ff',3);if(humanPlayers[1].ship)dot(humanPlayers[1].ship,'#55ddba',3);
            ctx.fillStyle='#b5f7ff';ctx.beginPath();ctx.moveTo(80,74);ctx.lineTo(76,85);ctx.lineTo(84,85);ctx.closePath();ctx.fill();
            const boss=targets.find(t=>t.userData.isBoss);
            document.getElementById('boss-hud').hidden=!boss;
            if(boss)document.getElementById('boss-hp').style.width=(100*boss.userData.hp/boss.userData.maxHp)+'%';
            const warning=document.getElementById('boss-warning');warning.hidden=!isGameActive||!boss||boss.userData.shootTimer>36;warning.textContent='敵旗艦の攻撃接近 — 回避せよ';
        }

        // --- メインアニメーションループ ---
        let lastHudUpdate=0,pausePadHeld=false;
        let menuUpdateAt=0;
        function animate(now) {
            requestAnimationFrame(animate);
            const step=1000/60;
            if(!document.hidden){if(now-menuUpdateAt>=200){menuUpdateAt=now;updatePartyMenu();}updateMenuPad(now);}
            if(!document.hidden&&demoMode&&now-demoStarted>45000){returnToTitle();return;}
            if(!document.hidden&&!demoMode&&demoToggle.checked&&!document.getElementById('start-overlay').classList.contains('hidden')&&now-lastActivity>20000){startDemo();return;}
            if(exhibitionToggle.checked&&!document.hidden&&((isGameActive||paused)&&now-lastActivity>60000||isGameOver&&now-lastActivity>20000))returnToTitle();
            const missing=coop&&coopPads.some(s=>!sourcePad(s));if(!missing)missingControllerSince=0;else if(!missingControllerSince)missingControllerSince=now;if(!document.hidden&&!demoMode&&isGameActive&&missing&&now-missingControllerSince>=1000){togglePause();controllerPause=true;noteActivity();}const resume=document.getElementById('resume');resume.disabled=paused&&controllerPause&&missing;const note=document.getElementById('controller-pause-note');note.hidden=!(paused&&controllerPause);note.textContent=missing?'コントローラーの再接続を待っています':'再接続完了 — 再開できます';
            if(paused&&!document.hidden){const pressed=controllerSources().some(s=>sourcePad(s)?.buttons[9]?.pressed);if(pressed&&!pausePadHeld)togglePause();pausePadHeld=pressed;}
            if(paused||document.hidden){lastFrameTime=now;return;}
            if(now-lastFrameTime<step-.5)return;
            const steps=Math.min(5,Math.max(1,Math.floor((now-lastFrameTime+.5)/step)));
            lastFrameTime=Math.max(lastFrameTime+steps*step,now-step);
            if(isGameActive){for(let i=0;i<steps&&isGameActive&&!paused;i++)simulate(now);}else if(now-menuUpdateAt>50)return;
            releaseRetired();renderViews();
        }
        let reactionAt=0,reactionHP=100,reactionKills=0,reactionBoost=100,reactionIdle=false,reactionCritical=false;
        function observePlayer(now){
            if(!isGameActive||demoMode||!isAiEnabled||!aiWingman||wingmanHP<=0)return;
            if(localStorage.getItem('cyber-dialogue')!=='true'||!window.dialogueAvailable?.()||radioGeneration||now-reactionAt<18000)return;
            let event='';
            if(humanPlayers[0].hp<=30&&!reactionCritical)event='自機のシールドが危険な水準まで低下した。回避を促す。';
            else if(humanPlayers[0].hp-reactionHP>=15)event='自機のシールドが回復した。';
            else if(killsCount-reactionKills>=2)event='プレイヤーが敵機を複数撃破した。健闘を称える。';
            else if(reactionBoost-boostEnergy>=35)event='プレイヤーがブーストを多用している。';
            else if(aiWingman.position.distanceTo(humanPlayers[0].position)>45)event='自機と僚機の距離が開いている。合流を促す。';
            else if(!reactionIdle&&now-lastActivity>15000){event='プレイヤーからしばらく操作入力がない。様子を尋ねる。';reactionIdle=true;}
            if(now-lastActivity<2000)reactionIdle=false;
            if(humanPlayers[0].hp>45)reactionCritical=false;if(humanPlayers[0].hp<=30&&event)reactionCritical=true;
            if(event){reactionAt=now;reactionHP=humanPlayers[0].hp;reactionKills=killsCount;reactionBoost=boostEnergy;radio(event,true,true);}
            else{reactionHP=humanPlayers[0].hp<reactionHP?humanPlayers[0].hp:reactionHP;reactionBoost=Math.max(reactionBoost,boostEnergy);}
        }
        function simulate(now){
            observePlayer(now);updateMusic(now);updateStageHazards(now);
            if(comboCount&&now>comboUntil){comboCount=0;updateCombo();}
            const deltaSec=1/60;
            if(wingmanInvulnerable>0)wingmanInvulnerable--;
            if(exhibitionToggle.checked&&isGameActive&&gameMode==='stage'){exhibitionElapsed+=deltaSec;if(exhibitionElapsed>=300){endGame('TIME UP!');return;}}
            // ウェーブ進行・制限時間
            if(isGameActive&&gameMode==='stage'){updateRoute();if(!isGameActive)return;}
            if (isGameActive  && gameMode==='challenge' && targets.length === 0) {
                if (wave === WAVE_COUNT) {endGame('MISSION COMPLETE');return;}
                else {
                    waveDelay += deltaSec;
                    if (waveDelay >= 2) {
                        wave++; waveDelay = 0;restoreWingman();
                        humanPlayers[0].hp = Math.min(MAX_PLAYER_HP, humanPlayers[0].hp + 15);
                        updatePlayerHPUI();
                        deployWave();
                    }
                }
            }
            if (isGameActive  && gameMode==='challenge') {
                timeLeft -= deltaSec;
                const timerDisplay = document.getElementById('timer-display');
                if (timeLeft <= 0) {
                    timeLeft = 0;
                    timerDisplay.textContent = '0.0';
                    endGame('TIME UP!');
                } else {
                    timerDisplay.textContent = timeLeft.toFixed(1);
                    if (timeLeft <= 10.0) {
                        timerDisplay.classList.remove('text-white');
                        timerDisplay.classList.add('text-rose-500', 'animate-pulse');
                    }
                }
            }

            // 被弾後の無敵時間点滅＆エネルギーシールド展開処理
            if (humanPlayers[0].invulnerable > 0) {
                humanPlayers[0].invulnerable--;
                humanPlayers[0].ship.visible = (Math.floor(humanPlayers[0].invulnerable / 3) % 2 === 0);
                if (shieldAuraMesh) {
                    shieldAuraMesh.material.opacity = 0.28;
                    shieldAuraMesh.rotation.y += 0.1;
                }
            } else {
                humanPlayers[0].ship.visible = true;
                if (shieldAuraMesh) {
                    shieldAuraMesh.material.opacity = 0.0;
                }
            }

            // ゲームパッド＆移動更新
            if(humanPlayers[0].hp>0)updateGamepad();else if(humanPlayers[1].ship){camera.position.copy(humanPlayers[1].ship.position).add(new THREE.Vector3(0,2,9).applyAxisAngle(new THREE.Vector3(0,1,0),humanPlayers[1].yaw));camera.lookAt(humanPlayers[1].ship.position);humanPlayers[0].ship.visible=false;}
            if(isGameActive&&humanPlayers[0].hp>0){updateLock();if(missileCooldown>0)missileCooldown--;const gp=coop?sourcePad(coopPads[0]):navigator.getGamepads?.()[activeGamepadIndex]||sourcePad(controllerSources().find(s=>s.type==='remote'));if(keys['KeyF']||gp?.buttons[10]?.pressed||(window.remoteInput?.missile&&performance.now()-window.remoteInput.time<300))fireMissile();}
            starField.position.copy(camera.position);
            if (isGameActive && now-lastHudUpdate>=50) {lastHudUpdate=now;updateCombatHUD();}
            if (!isGameActive) return;

            // レーザー弾の移動と当たり判定
            for (let i = lasers.length - 1; i >= 0; i--) {
                const l = lasers[i];
                if(l.userData.target&&targets.includes(l.userData.target)){
                    lockDelta.copy(l.userData.target.position).sub(l.position).normalize().multiplyScalar(1.3);
                    l.userData.velocity.lerp(lockDelta,.22).normalize().multiplyScalar(1.3);
                    l.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,-1),l.userData.velocity.clone().normalize());
                }
                l.position.add(l.userData.velocity);
                l.userData.life--;

                let hit = false;
                for (let j = targets.length - 1; j >= 0; j--) {
                    const t = targets[j];
                    const hitRadius = t.userData.hitRadius;
                    if (l.position.distanceTo(t.position) < hitRadius) {
                        hit = true;
                        const owner=l.userData.owner??(l.userData.isAiWingmanShot?2:0);combatStats[owner].damage+=Math.min(t.userData.hp,l.userData.damage||1);t.userData.hp -= l.userData.damage||1;
                        t.userData.hitFlash = 6;

                        // HPバーの更新
                        const hpRatio = Math.max(0, t.userData.hp / t.userData.maxHp);
                        t.userData.fgBar.scale.x = Math.max(0.001, hpRatio);
                        t.userData.fgBar.position.x = -((1 - hpRatio) * t.userData.barWidth) / 2;

                        if (hpRatio <= 0.35) {
                            t.userData.fgBar.material.color.setHex(0xf43f5e);
                        } else if (hpRatio <= 0.65) {
                            t.userData.fgBar.material.color.setHex(0xfacc15);
                        }

                        if (t.userData.hp <= 0) {
                            // ターゲット撃破！
                            createExplosion(t.position, t.userData.baseColor);
                            playSound('explosion');
                            if(owner<2)triggerVibration(220, 0.5, 0.9,owner);

                            if (isGameActive) {
                                score += t.userData.points;
                                killsCount += 1;combatStats[owner].kills++;
                                {comboCount=performance.now()<comboUntil?comboCount+1:1;comboUntil=performance.now()+8000;score+=Math.round(100*(Math.min(3,1+Math.floor(comboCount/2)*.25)-1));updateCombo();}
                                document.getElementById('score-display').textContent = score;
                                // 撃破地点にパワーアップアイテムをドロップ！
                                spawnDropItem(t.position, t.userData.isHeavy);
                            }

                            retireObject(t);
                            targets.splice(j, 1);
                            updateWaveHUD();
                        } else {
                            // ヒットダメージ（未撃破）
                            playSound('hit');
                            if(owner<2)triggerVibration(70, 0.25, 0.4,owner);
                        }
                        break;
                    }
                }

                if (hit || l.userData.life <= 0) {
                    retireObject(l);
                    lasers.splice(i, 1);
                }
            }

            // ターゲットの回転・浮遊・HPビルボード・敵弾発射処理
            const timeSec = now * 0.002;
            targets.forEach(t => {
                const data = t.userData;
                if (isGameActive) {
                    const focus=humanPlayers[1].ship&&(humanPlayers[0].hp<=0||humanPlayers[1].ship.position.distanceTo(t.position)<humanPlayers[0].ship.position.distanceTo(t.position))?humanPlayers[1].ship:humanPlayers[0].ship;const offset = focus.position.clone().sub(t.position);
                    const distance = offset.length();
                    const direction = offset.normalize();
                    const preferred = data.isBoss ? 34 : data.isHeavy ? 24 : data.interceptor?9:15;
                    const speed = data.isBoss ? .10 : data.isHeavy ? .15 : data.interceptor?.38:.23;
                    const tangent = new THREE.Vector3(-direction.z,0,direction.x);
                    t.position.addScaledVector(direction, Math.max(-1,Math.min(1,(distance-preferred)/8))*speed);
                    t.position.addScaledVector(tangent, speed*.65*Math.sin(timeSec*.6+data.floatOffset));
                    t.position.y = Math.max(3,Math.min(35,t.position.y));
                    data.hull.lookAt(focus.position);data.hull.rotateY(Math.PI);
                }
                data.ring.rotation.z -= .03;

                // 被弾時の白フラッシュ演出
                if (t.userData.hitFlash > 0) {
                    t.userData.hitFlash--;
                    t.userData.coreMesh.material.emissive.setHex(0xffffff);
                    t.userData.coreMesh.material.emissiveIntensity = 1.0;
                } else {
                    t.userData.coreMesh.material.emissive.setHex(t.userData.baseColor);
                    t.userData.coreMesh.material.emissiveIntensity = 0.5;
                }

                // 頭上HPゲージを常にカメラ正面に向ける（ビルボード処理）
                t.userData.bgBar.lookAt(camera.position);
                t.userData.fgBar.lookAt(camera.position);

                // 敵からの狙撃弾発射カウント（AI戦術モードがEVASIVE時は敵の連射間隔を少し緩和）
                if (isGameActive) {
                    t.userData.shootTimer--;
                    const data=t.userData;
                    if(data.isBoss&&data.shootTimer<=36&&data.shootTimer>0){
                        data.coreMesh.material.emissiveIntensity=0.65+0.55*Math.sin(now/45)**2;
                    }
                    if (data.shootTimer <= 0) {
                        if(data.isBoss){
                            const pattern=gameMode==='stage'?stageIndex:0, enraged=data.hp<data.maxHp/2;
                            if(pattern===0){for(const angle of (enraged?[-.36,-.18,0,.18,.36]:[-.18,0,.18]))fireEnemyBullet(t,angle,1,15);}
                            else if(pattern===1){for(let i=-3;i<=3;i++)fireEnemyBullet(t,i*.20,.8,15);}
                            else{for(let i=0;i<(enraged?12:8);i++)fireEnemyBullet(t,i*Math.PI*2/(enraged?12:8),.72,12);fireEnemyBullet(t,0,1.4,20);}
                            data.coreMesh.material.emissiveIntensity=.22;
                            data.shootTimer=(pattern===0?100:pattern===1?135:160)-(enraged?20:0);
                        }else{
                            fireEnemyBullet(t,0,data.interceptor?1.15:1,data.interceptor?10:20);
                            const baseInterval=Math.max(65,(data.isHeavy?140:data.interceptor?115:190)-wave*12);
                            data.shootTimer=currentTacticMode==='EVASIVE'?baseInterval+45:baseInterval;
                        }
                    }
                }
            });

            // ローカルAI副官による定期的な戦況推論
            if (isGameActive && isAiEnabled) {
                evaluateTacticsWithAI(false);
            }

            // AI僚機（ウイングマン）の自律飛行＆援護射撃更新
            if(coop){updateCoop();if(isGameActive)updateHumanRescues();}updateAiWingman(timeSec);if(humanPlayers[1].invulnerable>0)humanPlayers[1].invulnerable--;

            // 敵エネルギー弾の移動と自機との当たり判定
            for (let i = enemyBullets.length - 1; i >= 0; i--) {
                const b = enemyBullets[i];
                b.position.add(b.userData.velocity);
                b.userData.aura.rotation.x += 0.08;
                b.userData.aura.rotation.y += 0.08;
                b.userData.life--;

                let removeBullet = false;
                if (isGameActive && humanPlayers[0].hp>0 && b.position.distanceTo(humanPlayers[0].ship.position) < 1.65) {
                    damagePlayer(b.userData.damage||20);
                    removeBullet = true;
                } else if(isGameActive&&humanPlayers[1].ship&&b.position.distanceTo(humanPlayers[1].ship.position)<1.5){damageCoop(b.userData.damage||20);removeBullet=true;} else if (isGameActive&&aiWingman&&b.position.distanceTo(aiWingman.position)<1.5){damageWingman();removeBullet=true;
                } else if (b.position.y <= 0.3 || b.userData.life <= 0) {
                    removeBullet = true;
                }

                if (removeBullet) {
                    retireObject(b);
                    enemyBullets.splice(i, 1);
                }
            }

            // ドロップアイテムの回転・マグネット吸着・取得判定
            for (let i = dropItems.length - 1; i >= 0; i--) {
                const item = dropItems[i];
                item.userData.mesh.rotation.y += 0.05;
                item.userData.mesh.rotation.x += 0.02;
                item.userData.ring.lookAt(camera.position);
                item.position.y += Math.sin(timeSec * 1.5 + item.userData.bobOffset) * 0.02;
                item.userData.life--;

                // 自機が近く（距離12以内）に来るとアイテムが自動で吸い寄せられる
                const p1dist=humanPlayers[0].hp>0?item.position.distanceTo(humanPlayers[0].ship.position):Infinity,p2dist=humanPlayers[1].ship?item.position.distanceTo(humanPlayers[1].ship.position):Infinity;const second=p2dist<p1dist;const collector=second?humanPlayers[1].ship:humanPlayers[0].ship;const dist=Math.min(p1dist,p2dist);
                if (dist < 12.0) {
                    const pullDir = collector.position.clone().sub(item.position).normalize();
                    item.position.addScaledVector(pullDir, 0.42);
                }

                // 取得判定
                if (isGameActive && dist < 2.3) {
                    if(second)coopGuidePicked=true;else guidePicked=true;playSound('pickup');
                    triggerVibration(120, 0.4, 0.6,second?1:0);

                    if (item.userData.type === 'heal') {
                        if(second)humanPlayers[1].hp=Math.min(100,humanPlayers[1].hp+30);else humanPlayers[0].hp = Math.min(MAX_PLAYER_HP, humanPlayers[0].hp + 30);
                        updatePlayerHPUI();
                        createExplosion(item.position, 0x10b981);
                        showToast('SHIELD REPAIRED! (+30%)', 'bg-emerald-400 text-slate-950');
                    } else if (item.userData.type === 'boost') {
                        if(second){coopBoost=100;coopTurbo=300;}else{boostEnergy = MAX_BOOST;
                        boostOverheat = false;
                        unlimitedBoostTimer = 300;} // 約5秒間ブースト無制限
                        updateBoostUI();
                        createExplosion(item.position, 0x06b6d4);
                        showToast('TURBO OVERDRIVE! (5秒間ブースト無制限)', 'bg-cyan-400 text-slate-950');
                    } else {
                        score += 500;
                        document.getElementById('score-display').textContent = score;
                        createExplosion(item.position, 0xfacc15);
                        showToast('BONUS CRYSTAL! (+500 PTS)', 'bg-amber-400 text-slate-950');
                    }

                    retireObject(item);
                    dropItems.splice(i, 1);
                    continue;
                }

                if (item.userData.life <= 0) {
                    retireObject(item);
                    dropItems.splice(i, 1);
                }
            }

            // ブースター軌跡リングの更新
            for (let i = boostTrails.length - 1; i >= 0; i--) {
                const tr = boostTrails[i];
                tr.scale.multiplyScalar(1.06);
                tr.material.opacity *= 0.86;
                tr.userData.life--;
                if (tr.userData.life <= 0) {
                    retireObject(tr);
                    boostTrails.splice(i, 1);
                }
            }

            // 爆発パーティクル更新
            for (let i = particles.length - 1; i >= 0; i--) {
                const p = particles[i];
                p.position.add(p.userData.velocity);
                p.scale.multiplyScalar(0.93);
                p.userData.life--;
                if (p.userData.life <= 0) {
                    retireObject(p);
                    particles.splice(i, 1);
                }
            }

        }

        // --- イベントリスナー設定 ---
        window.addEventListener('gamepadconnected', (e) => {
            activeGamepadIndex = e.gamepad.index;
            document.getElementById('controller-status').textContent=e.gamepad.id;
            showToast(`コントローラー接続: ${e.gamepad.id}`, 'bg-emerald-400 text-slate-950');
        });

        window.addEventListener('gamepaddisconnected', (e) => {
            if (activeGamepadIndex === e.gamepad.index) {
                activeGamepadIndex = null;
                showToast('コントローラーが切断されました', 'bg-rose-500 text-white');
            }
        });

        window.addEventListener('keydown', (e) => {
            if (e.code === 'Escape' && !e.repeat) togglePause();
            if (e.code === 'KeyC' && !e.repeat) cycleWingmanCommand();
            if (isGameActive && ['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
            keys[e.code] = true;
        });

        window.addEventListener('keyup', (e) => {
            keys[e.code] = false;
        });

        // マウスドラッグでのカメラ旋回サポート
        window.addEventListener('mousedown', (e) => {
            if (!isGameActive || e.target.closest('button, .touch')) return;
            isMouseDragging = true;
            prevMouse = { x: e.clientX, y: e.clientY };
        });

        window.addEventListener('mousemove', (e) => {
            if (!isMouseDragging) return;
            const dx = e.clientX - prevMouse.x;
            const dy = e.clientY - prevMouse.y;
            humanPlayers[0].yaw -= dx * 0.005;
            humanPlayers[0].pitch -= dy * 0.005;
            humanPlayers[0].pitch = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, humanPlayers[0].pitch));
            prevMouse = { x: e.clientX, y: e.clientY };
        });

        window.addEventListener('mouseup', () => {
            isMouseDragging = false;
        });

        // 画面リサイズ対応
        window.addEventListener('resize', () => {
            if (!camera || !renderer) return;
            camera.aspect = window.innerWidth / window.innerHeight*(coop?.5:1);
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
        });

        // UIボタンアクション
        document.getElementById('btn-toggle-ai').addEventListener('click', () => {
            isAiEnabled = !isAiEnabled;
            localStorage.setItem('cyber-ai-enabled', String(isAiEnabled));
            updateAiToggleButton();
            if (isAiEnabled && !aiClassifier && !isAiLoading) window.loadAiModel?.();
        });
        document.getElementById('btn-start-game').addEventListener('click',()=>selectStage(0));
        document.getElementById('btn-stage-select').addEventListener('click',openStageSelect);
        document.getElementById('stage-back').onclick=()=>{document.getElementById('stage-overlay').classList.add('hidden');document.getElementById('start-overlay').classList.remove('hidden');};
        document.getElementById('next-stage').onclick=()=>{if(stageIndex<stages.length-1)selectStage(stageIndex+1);};
        document.getElementById('btn-challenge').addEventListener('click',()=>{gameMode='challenge';startNewGame();});
        document.getElementById('btn-play-again').addEventListener('click', startNewGame);
        document.getElementById('btn-reset-pos').addEventListener('click', togglePause);

        // --- 起動 ---
        function boot() {
            initThree();
            humanPlayers[0].ship.position.copy(humanPlayers[0].position);
            updateAiToggleButton();
            camera.position.set(0,6,25); camera.lookAt(0,4,2);
            lastFrameTime = performance.now();
            requestAnimationFrame(animate);
        }
let paused=false, padPressed=false;
const touch={move:{x:0,y:0},look:{x:0,y:0}};
let missingControllerSince=0,controllerPause=false;
function togglePause(){if(!isGameActive&&!paused)return;if(paused&&controllerPause&&coopPads.some(s=>!sourcePad(s)))return;controllerPause=false; paused=!paused;isGameActive=!paused;document.body.classList.toggle('playing',!paused);document.getElementById('pause-overlay').classList.toggle('hidden',!paused);lastFrameTime=performance.now();clearInput();}
function clearInput(){Object.keys(keys).forEach(k=>keys[k]=false); for(const v of Object.values(touch)){v.x=0;v.y=0;} document.querySelectorAll('.stick i').forEach(i=>i.style.transform='');isMouseDragging=false;}
window.addEventListener('blur',()=>{clearInput();if(isGameActive)togglePause();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&isGameActive)togglePause();});
for(const el of document.querySelectorAll('.stick')){let id=null;const v=touch[el.dataset.stick];const update=e=>{const r=el.getBoundingClientRect();let x=(e.clientX-r.left-r.width/2)/(r.width*.35),y=(e.clientY-r.top-r.height/2)/(r.height*.35);const d=Math.max(1,Math.hypot(x,y));v.x=x/d;v.y=y/d;el.firstElementChild.style.transform=`translate(${v.x*30}px,${v.y*30}px)`;};el.onpointerdown=e=>{if(id!==null)return;id=e.pointerId;el.setPointerCapture(id);update(e);};el.onpointermove=e=>{if(e.pointerId===id)update(e);};el.onlostpointercapture=el.onpointerup=el.onpointercancel=e=>{if(e.pointerId!==id)return;id=null;v.x=v.y=0;el.firstElementChild.style.transform='';};}
for(const el of document.querySelectorAll('[data-key]')){el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);keys[el.dataset.key]=true;};el.onpointerup=el.onpointercancel=el.onlostpointercapture=()=>keys[el.dataset.key]=false;}
document.getElementById('resume').onclick=togglePause;
document.getElementById('home').onclick=returnToTitle;
document.getElementById('result-home').onclick=returnToTitle;

boot();
    
window.addEventListener('gamepaddisconnected',()=>{document.getElementById('controller-status').textContent=Array.from(navigator.getGamepads?.()||[]).find(Boolean)?.id||'未接続';});
