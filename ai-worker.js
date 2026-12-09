import {pipeline,env} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0';
env.allowLocalModels=false;env.useBrowserCache=true;
env.backends.onnx.wasm.numThreads=1;
let classifier;
self.onmessage=async({data:m})=>{try{
if(m.type==='init'){classifier=await pipeline('zero-shot-classification','Xenova/mobilebert-uncased-mnli',{device:'wasm',dtype:'q8',progress_callback:p=>self.postMessage({type:'progress',progress:p})});self.postMessage({id:m.id,ok:true});}
else if(m.type==='infer'){const result=await classifier(m.input,m.labels);self.postMessage({id:m.id,ok:true,result});}
}catch(e){self.postMessage({id:m.id,ok:false,error:String(e)});}};
