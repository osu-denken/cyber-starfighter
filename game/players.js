export function createPlayerState(id, hp = 100, Vector3) {
    return {
        id, guide:createGuideState(false,0), hp, invulnerable:0, rescuePoint:null, rescueTicks:0,
        ship:null, lockedTarget:null, missileCooldown:0, boost:100, overheat:false, turbo:0,
        position:new Vector3(0,4,18),
        velocity:new Vector3(0,0,0),
        yaw:0, pitch:0, speed:0.35, boostMultiplier:2.35, shootCooldown:0
    };
}
export function applyDamage(player, amount) {
    if (!player.ship || player.hp <= 0 || player.invulnerable > 0) return false;
    player.hp = Math.max(0, player.hp - amount);
    player.invulnerable = 45;
    return true;
}
export function updateRescue(player, rescuer) {
    if (!player.rescuePoint || player.hp > 0 || !rescuer.ship || rescuer.hp <= 0) return false;
    player.rescueTicks = rescuer.ship.position.distanceTo(player.rescuePoint) < 10 ? player.rescueTicks + 1 : 0;
    return player.rescueTicks >= 180;
}
export function resetRescue(player) {
    player.rescuePoint = null;
    player.rescueTicks = 0;
}

const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
export function advanceFlight(player,input,stage,Vector3) {
    const x=clamp(input.x,-1,1), y=clamp(input.y,-1,1), z=clamp(input.z,-1,1);
    player.yaw -= input.lookX * .045;
    player.pitch = clamp(player.pitch-input.lookY*.035,-Math.PI/3,Math.PI/3);
    const speed=player.speed*(input.boost?player.boostMultiplier:1);
    const target=new Vector3(x*speed,y*speed*.85,z*speed);
    target.applyAxisAngle(new Vector3(0,1,0),player.yaw);
    player.velocity.lerp(target,input.boost?.24:.16);
    player.position.add(player.velocity);
    const limit=stage?110:62;
    player.position.x=clamp(player.position.x,-limit,limit);
    player.position.y=clamp(player.position.y,1.8,36);
    player.position.z=clamp(player.position.z,stage?-610:-62,62);
    if(player.ship){
        const rotation=player.ship.rotation;
        rotation.order='YXZ';rotation.y=player.yaw;rotation.x=player.pitch;
        rotation.z+=((-x*.48+input.lookX*.25)-rotation.z)*.18;
    }
}

export function updatePlayerBoost(player, requested, max=100) {
    if(player.turbo>0){
        player.turbo--;
        player.boost=max;
        player.overheat=false;
    }
    const active=!!requested&&!player.overheat&&player.boost>0;
    let overheated=false;
    if(active){
        if(player.turbo<=0){
            player.boost=Math.max(0,player.boost-.85);
            if(player.boost===0){player.overheat=true;overheated=true;}
        }
    }else{
        player.boost=Math.min(max,player.boost+.55);
        if(player.overheat&&player.boost>=35)player.overheat=false;
    }
    return {active,overheated};
}

export function createPlayerLasers(player, THREE) {
    if(!player.ship||player.hp<=0||player.shootCooldown>0)return [];
    player.shootCooldown=10;
    const geometry=new THREE.CylinderGeometry(.08,.08,3.2,8);
    geometry.rotateX(Math.PI/2);
    const orient=v=>v.applyAxisAngle(new THREE.Vector3(1,0,0),player.pitch).applyAxisAngle(new THREE.Vector3(0,1,0),player.yaw);
    return [-1.85,1.85].map((x,i)=>{
        const color=player.id===0?[0x38bdf8,0xf43f5e][i]:0x55ddba;
        const laser=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color}));
        laser.position.copy(player.ship.position).add(orient(new THREE.Vector3(x,-.02,-.6)));
        laser.rotation.copy(player.ship.rotation);
        laser.userData={velocity:orient(new THREE.Vector3(0,0,-2)),life:80,owner:player.id};
        return laser;
    });
}

function playerForward(player, THREE) {
    return new THREE.Vector3(0,0,-1).applyAxisAngle(new THREE.Vector3(1,0,0),player.pitch).applyAxisAngle(new THREE.Vector3(0,1,0),player.yaw);
}
export function updatePlayerLock(player, targets, THREE) {
    player.lockedTarget=null;
    if(!player.ship||player.hp<=0)return;
    const forward=playerForward(player,THREE),delta=new THREE.Vector3();
    let best=.88;
    for(const target of targets){
        delta.copy(target.position).sub(player.ship.position);
        const distance=delta.lengthSq();
        if(distance>10000||distance<.001)continue;
        const alignment=delta.normalize().dot(forward);
        if(alignment>best){best=alignment;player.lockedTarget=target;}
    }
}
export function createPlayerMissile(player, targets, THREE) {
    if(!player.ship||player.hp<=0||player.missileCooldown>0||!player.lockedTarget||!targets.includes(player.lockedTarget))return null;
    player.missileCooldown=180;
    const m=new THREE.Mesh(new THREE.CylinderGeometry(.14,.24,1.8,8).rotateX(Math.PI/2),new THREE.MeshBasicMaterial({color:0xffd477}));
    m.position.copy(player.ship.position);
    m.userData={velocity:playerForward(player,THREE).multiplyScalar(1.3),life:150,target:player.lockedTarget,damage:4,owner:player.id};
    return m;
}

export function updatePlayerCamera(camera, player, THREE) {
    if(!camera||!player.ship)return;
    const boost=!!player.boosting, targetFov=boost?78:65;
    if(Math.abs(camera.fov-targetFov)>.1){
        camera.fov+=(targetFov-camera.fov)*.15;
        camera.updateProjectionMatrix();
    }
    const offset=new THREE.Vector3(0,2,boost?7.8:6.4)
        .applyAxisAngle(new THREE.Vector3(1,0,0),player.pitch*.6)
        .applyAxisAngle(new THREE.Vector3(0,1,0),player.yaw);
    camera.position.lerp(player.ship.position.clone().add(offset),.2);
    camera.lookAt(player.ship.position.clone().add(playerForward(player,THREE).multiplyScalar(16)));
}

export function clonePlayerShip(template, accent) {
    const ship=template.clone(true),materials=new Map();
    const cloneMaterial=old=>{
        if(!materials.has(old)){
            const m=old.clone();
            if(m.color&&[0x38bdf8,0x62f5ff,0x0284c7].includes(m.color.getHex()))m.color.setHex(accent);
            if(m.emissive&&m.emissive.getHex()!==0)m.emissive.setHex(0x087e68);
            if(m.specular&&m.specular.getHex()===0x38bdf8)m.specular.setHex(accent);
            materials.set(old,m);
        }
        return materials.get(old);
    };
    ship.traverse(o=>{
        if(o.isLight){o.color.setHex(accent);o.intensity=1.8;}
        if(!o.isMesh)return;
        o.geometry=o.geometry.clone();
        o.material=Array.isArray(o.material)?o.material.map(cloneMaterial):cloneMaterial(o.material);
        if(o.geometry.type==='SphereGeometry'&&o.material.wireframe){o.material.opacity=0;o.name='player-shield';}
        if(o.geometry.type==='ConeGeometry'&&o.material.transparent&&o.material.type==='MeshBasicMaterial'){o.name='player-flame';o.scale.set(1,1,1);o.material.opacity=.85;}
    });
    return ship;
}
export function attachPlayerShip(player, ship, position) {
    player.ship=ship;
    player.position.copy(position);
    player.velocity.set(0,0,0);
    player.yaw=0;player.pitch=0;player.boosting=false;
    ship.visible=true;
    ship.position.copy(position);
    ship.rotation.set(0,0,0);
    ship.scale.set(1,1,1);
}
export function detachPlayerShip(player, retire) {
    if(!player.ship)return;
    retire(player.ship);
    player.ship=null;
    player.lockedTarget=null;
    player.boosting=false;
}

export function updateShipEffects(player, random=Math.random) {
    if(!player.ship)return;
    const boost=!!player.boosting,accent=player.id===0?0x38bdf8:0x55ddba;
    const color=boost?(player.turbo>0?0xfacc15:0xf43f5e):accent;
    const length=boost?2.1+random()*.7:.8+random()*.25;
    player.ship.traverse(o=>{
        if(o.name==='player-flame'){
            o.scale.set(boost?1.45:1,boost?1.45:1,length);
            o.material.color.setHex(color);
        }else if(o.name==='player-thruster'){
            o.intensity=boost?4.5:1.5;o.color.setHex(color);
        }else if(o.name==='player-shield'){
            o.material.opacity=player.invulnerable>0?.28:0;
        }
    });
}

export function playerStatusText(player,other,routeInstruction) {
    if(!player.ship||player.hp<=0)return '撃墜 — '+(other.id+1)+'Pを観戦中';
    if(other.rescuePoint)return (other.id+1)+'P救援地点 '+Math.round(player.ship.position.distanceTo(other.rescuePoint))+' m / 救援 '+Math.floor(other.rescueTicks/180*100)+'%';
    return routeInstruction(player.ship.position);
}
export function drawPlayerRadar(ctx,player,world,THREE) {
    ctx.clearRect(0,0,160,160);
    const position=player.hp>0?player.ship?.position:null;
    if(!position)return;
    const accent=id=>id===0?'#78e9f5':'#55ddba';
    ctx.strokeStyle='#82d7e64d';ctx.lineWidth=1;
    for(const r of [25,50,75]){ctx.beginPath();ctx.arc(80,80,r,0,Math.PI*2);ctx.stroke();}
    ctx.beginPath();ctx.moveTo(5,80);ctx.lineTo(155,80);ctx.moveTo(80,5);ctx.lineTo(80,155);ctx.stroke();
    const p=new THREE.Vector3(),axis=new THREE.Vector3(0,1,0);
    const dot=(pos,color,r)=>{
        if(!pos)return;
        p.copy(pos).sub(position).applyAxisAngle(axis,-player.yaw);
        const scale=75/Math.max(65,Math.hypot(p.x,p.z));
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(80+p.x*scale,80+p.z*scale,r,0,Math.PI*2);ctx.fill();
    };
    for(const t of world.targets)dot(t.position,t.userData.isBoss?'#ffbd67':t.userData.interceptor?'#60e6bc':'#ff647f',t.userData.isBoss?5:3);
    for(const other of world.players)if(other!==player){if(other.hp>0)dot(other.ship?.position,accent(other.id),3);dot(other.rescuePoint,accent(other.id),5);}
    dot(world.wingman?.position,'#b8a2ff',3);
    for(const d of world.items)dot(d.position,d.userData.type==='heal'?'#60e6bc':d.userData.type==='boost'?'#67c9ff':'#facc15',2.5);
    dot(world.goal,'#fff',4);
    ctx.fillStyle=accent(player.id);ctx.beginPath();ctx.moveTo(80,74);ctx.lineTo(76,85);ctx.lineTo(84,85);ctx.closePath();ctx.fill();
}

export function createGuideState(enabled=false,now=0){return {enabled,step:-1,since:now,picked:false,missile:false,combatSeen:false,hidden:false};}
export function advanceGuide(g,input,combat,now){
    if(!g.enabled)return;
    g.combatSeen ||= combat;
    const go=step=>{g.step=step;g.since=now;g.hidden=false;};
    if(g.step<0){go(g.combatSeen?4:0);return;}
    if(g.combatSeen&&g.step<4){go(4);return;}
    const elapsed=now-g.since;
    const done=[Math.hypot(input.x,input.z)>.2,Math.abs(input.lookX)+Math.abs(input.lookY)>.2||input.mouse,Math.abs(input.y)>.2,input.boost,input.fire,g.missile,g.picked][g.step];
    if(g.step===3&&!g.combatSeen){if(elapsed>5000||done&&elapsed>800)g.hidden=true;return;}
    if(g.step===6){if(g.picked||elapsed>12000){g.enabled=false;g.step=7;}return;}
    if(elapsed>6500||done&&elapsed>800)go(g.step+1);
}
