export function createPlayerState(id, hp = 100, Vector3) {
    return {
        id, hp, invulnerable:0, rescuePoint:null, rescueTicks:0,
        ship:null,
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
