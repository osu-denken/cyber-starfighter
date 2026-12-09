// Physical and remote controller adapters.
function connectedPads(){return Array.from(navigator.getGamepads?.()||[]).filter(Boolean);}
        function controllerSources(){return [...connectedPads().map(p=>({type:'pad',index:p.index})),...(window.remoteSlots||[]).flatMap((s,i)=>s.channel?.readyState==='open'?[{type:'remote',index:i}]:[])];}
        function remotePad(index){const s=window.remoteSlots?.[index],r=s?.input;if(s?.channel?.readyState!=='open'||!r||performance.now()-r.time>=300)return null;const buttons=Array.from({length:17},()=>({pressed:false,value:0}));for(const [i,k] of [[4,'down'],[5,'up'],[6,'boost'],[7,'fire'],[10,'missile'],[3,'back'],[9,'pause']])buttons[i]={pressed:!!r[k],value:Number(!!r[k])};return {axes:[r.x,r.z,r.a,r.b],buttons};}
        function sourcePad(source){return source?.type==='remote'?remotePad(source.index):source?.type==='pad'?navigator.getGamepads?.()[source.index]:null;}
        function sourceConnected(source){return source?.type==='remote'?window.remoteSlots?.[source.index]?.channel?.readyState==='open':!!sourcePad(source);}

export { connectedPads, controllerSources, remotePad, sourcePad, sourceConnected };

export function readFlightInput(pad) {
    const axis=i=>{const v=pad?.axes?.[i];return Number.isFinite(v)&&Math.abs(v)>=.14?Math.max(-1,Math.min(1,v)):0;};
    const pressed=i=>!!pad?.buttons?.[i]?.pressed;
    const trigger=i=>pressed(i)||(pad?.buttons?.[i]?.value||0)>.3;
    const [a,b,c,d]=[0,1,2,3].map(axis);
    return {x:a+Number(pressed(15))-Number(pressed(14)),z:b+Number(pressed(13))-Number(pressed(12)),y:Number(pressed(5))-Number(pressed(4)),lookX:c,lookY:d,boost:trigger(6)||pressed(2)||pressed(3),fire:pressed(0)||pressed(1)||trigger(7),pause:pressed(9),missile:pressed(10),anyButton:!!pad?.buttons?.some(b=>b?.pressed),axisActivity:Math.abs(a)+Math.abs(b)+Math.abs(c)+Math.abs(d)};
}
export function mergeLocalInput(input,keys,touch) {
    const k=name=>Number(!!keys[name]);
    return {...input,x:input.x+touch.move.x+k('KeyD')-k('KeyA'),z:input.z+touch.move.y+k('KeyS')-k('KeyW'),y:input.y+k('KeyE')-k('KeyQ'),lookX:input.lookX+touch.look.x+.8*(k('ArrowRight')-k('ArrowLeft')),lookY:input.lookY+touch.look.y+.8*(k('ArrowDown')-k('ArrowUp')),boost:input.boost||!!(keys.ShiftLeft||keys.ShiftRight||keys.KeyB),fire:input.fire||!!keys.Space};
}
