// Physical and remote controller adapters.
function connectedPads(){return Array.from(navigator.getGamepads?.()||[]).filter(Boolean);}
        function controllerSources(){return [...connectedPads().map(p=>({type:'pad',index:p.index})),...(window.remoteSlots||[]).flatMap((s,i)=>s.channel?.readyState==='open'?[{type:'remote',index:i}]:[])];}
        function remotePad(index){const s=window.remoteSlots?.[index],r=s?.input;if(s?.channel?.readyState!=='open'||!r||performance.now()-r.time>=300)return null;const buttons=Array.from({length:17},()=>({pressed:false,value:0}));for(const [i,k] of [[4,'down'],[5,'up'],[6,'boost'],[7,'fire'],[10,'missile'],[3,'back'],[9,'pause']])buttons[i]={pressed:!!r[k],value:Number(!!r[k])};return {axes:[r.x,r.z,r.a,r.b],buttons};}
        function sourcePad(source){return source?.type==='remote'?remotePad(source.index):source?.type==='pad'?navigator.getGamepads?.()[source.index]:null;}
        function sourceConnected(source){return source?.type==='remote'?window.remoteSlots?.[source.index]?.channel?.readyState==='open':!!sourcePad(source);}

export { connectedPads, controllerSources, remotePad, sourcePad, sourceConnected };
