export function createPlayerState(id, hp = 100, Vector3) {
    return {
        id, hp, invulnerable:0, rescuePoint:null, rescueTicks:0,
        ship:null, boost:100, overheat:false, turbo:0,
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
