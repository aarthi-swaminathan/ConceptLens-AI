const C=require('../compare.js'),http=require('http'),assert=require('assert');
const blocks=[
 {id:'cl-0',text:'Photosynthesis is the process by which plants convert light energy into chemical energy stored in glucose.'},
 {id:'cl-1',text:'Chlorophyll absorbs mostly blue and red light, which is why leaves look green to the human eye.'},
 {id:'cl-2',text:'The light reactions occur in the thylakoid membranes and produce ATP and NADPH for the Calvin cycle.'},
 {id:'cl-3',text:'The Calvin cycle uses carbon dioxide from the air to build sugar molecules in the stroma of the chloroplast.'},
 {id:'cl-4',text:'Oxygen is released as a by-product of the light reactions and enters the atmosphere through the leaves.'}];
const page={title:'Photosynthesis',url:'http://x/',blocks};
const L=['Photosynthesis','Chlorophyll','Light reactions','Calvin cycle','Oxygen'];
const good={concepts:blocks.map((b,i)=>({label:L[i],quote:b.text,related:[L[(i+1)%5]]}))};
const sloppy={concepts:[{label:'Photosynthesis',quote:'Plants make food from sun and air.',related:[]},{label:'Quantum tunnelling',quote:'Not here at all in the article.',related:[]},...[1,2,3].map(i=>({label:'Made up '+i,quote:'Invented sentence number '+i+' here.',related:[]}))]};
const bad1='Sure! Here are the concepts: photosynthesis, chlorophyll';
let ollamaMode='good',geminiMode='good',seen=[];
const srv=http.createServer((q,r)=>{let b='';q.on('data',d=>b+=d);q.on('end',()=>{
 const send=(c,o)=>{r.writeHead(c,{'content-type':'application/json'});r.end(typeof o==='string'?o:JSON.stringify(o));};
 const body=b?JSON.parse(b):{};
 if(q.url==='/api/tags')return send(200,{models:[{name:'llama3.2:latest'},{name:'qwen2.5:3b'}]});
 if(q.url==='/api/chat'){ seen.push({k:'o',body});
   if(ollamaMode==='404')return send(404,{error:'model not found'}); if(ollamaMode==='403')return send(403,'');
   if(ollamaMode==='noschema'&&typeof body.format==='object')return send(400,{error:'bad format'});
   const turn=body.messages.length>1?2:1;
   let c=JSON.stringify(good);
   if(ollamaMode==='fenced')c='```json\n'+JSON.stringify(good)+'\n```';
   if(ollamaMode==='garbage')c=bad1;
   if(ollamaMode==='retryfix'&&turn===1)c=bad1;
   if(ollamaMode==='sloppy')c=JSON.stringify(sloppy);
   const h=Math.floor(c.length/2);r.writeHead(200,{'content-type':'application/x-ndjson'});r.write(JSON.stringify({message:{content:c.slice(0,h)}})+'\n');
   return setTimeout(()=>r.end(JSON.stringify({message:{content:c.slice(h)},done:true,prompt_eval_count:400,eval_count:120})+'\n'),20);}
 if(/streamGenerateContent/.test(q.url)){ seen.push({k:'g',body,url:q.url});
   if(geminiMode==='429')return send(429,{error:{message:'quota'}});
   if(geminiMode==='block')return send(200,'data: '+JSON.stringify({promptFeedback:{blockReason:'SAFETY'}})+'\n\n');
   if(q.headers['x-goog-api-key']!=='KEY')return send(400,{error:{message:'API key not valid'}});
   if(geminiMode==='gone'&&/gemini-old/.test(q.url))return send(404,{error:{message:'gone'}});
   if(geminiMode==='busy2'&&(global.busyN=(global.busyN||0)+1)<=2)return send(503,{error:{message:'high demand'}});
   if(geminiMode==='busyA'&&/gemini-2.5-flash:/.test(q.url))return send(503,{error:{message:'high demand'}});
   if(geminiMode==='busyAll')return send(503,{error:{message:'high demand'}});
   const turn=body.contents.length>1?2:1;
   let c=JSON.stringify(geminiMode==='sloppy'?sloppy:good); if(geminiMode==='retryfix'&&turn===1)c='{"concepts":[]}';
   const h=Math.floor(c.length/2);
   r.writeHead(200,{'content-type':'text/event-stream'});
   r.write('data: '+JSON.stringify({candidates:[{content:{parts:[{text:c.slice(0,h)}]}}]})+'\r\n\r\n');
   return setTimeout(()=>r.end('data: '+JSON.stringify({candidates:[{content:{parts:[{text:c.slice(h)}]}}],usageMetadata:{promptTokenCount:500,candidatesTokenCount:100,thoughtsTokenCount:20}})+'\r\n\r\n'),20);}
 if(/\/models/.test(q.url))return send(200,{models:[{name:'models/gemini-2.5-flash',supportedGenerationMethods:['generateContent']},{name:'models/text-embedding-004',supportedGenerationMethods:['embedContent']},{name:'models/gemini-2.5-pro',supportedGenerationMethods:['generateContent']},{name:'models/gemini-3-flash',supportedGenerationMethods:['generateContent']}]});
 send(404,{});});});
(async()=>{await new Promise(r=>srv.listen(0,r));const base='http://127.0.0.1:'+srv.address().port;
 const cfg={ollamaBase:base,ollamaModel:'llama3.2:latest',geminiKey:'KEY',geminiModel:'gemini-2.5-flash',geminiBase:base+'/v1beta',priceIn:0.3,priceOut:2.5};
 const local={nodes:[{id:'root'},{label:'photosynthesis'},{label:'light'},{label:'zebra'}]};
 const prompt=C.buildPrompt(C.pageText(blocks));
 const run=async(om,gm,c=cfg,hooks)=>{ollamaMode=om;geminiMode=gm;seen=[];const [o,g]=await Promise.all([C.runModel('ollama',c,prompt,hooks),C.runModel('gemini',c,prompt,hooks)]);return C.evaluateAll(page,local,o,g);};
 const T=(n,f)=>{console.log('ok',n);return f;};
 // 1 schema validator
 assert(C.validateReply(JSON.stringify(good)).ok);
 assert(!C.validateReply('```json\n'+JSON.stringify(good)+'\n```').ok);
 assert(!C.validateReply('{"concepts":[]}').ok);
 assert(!C.validateReply(JSON.stringify({concepts:good.concepts.map(c=>({...c,extra:1}))})).ok);
 assert(!C.validateReply(JSON.stringify({concepts:good.concepts.map(c=>({...c,quote:'short'}))})).ok);
 assert(!C.validateReply(JSON.stringify({concepts:[...good.concepts,good.concepts[0]]})).ok);
 T('1 strict schema validator');
 // 2 streaming + good
 let live={o:[],g:[]};
 let r=await run('good','good',cfg,{onText:(k,t)=>live[k[0]].push(t)});
 assert(r.results.ollama.ok&&r.results.gemini.ok);assert(r.results.ollama.firstValid&&!r.results.ollama.retried);
 assert(live.o.length>=2&&live.g.length>=2,'text arrives in several pieces');assert(live.o[0].length<live.o[live.o.length-1].length);
 assert.equal(r.results.ollama.metrics.reliability,100);assert.equal(r.agreement.jaccard,1);
 assert.equal(r.results.gemini.inTok,500);assert.equal(r.results.gemini.outTok,120);assert(Math.abs(r.results.gemini.cost-(500*0.3+120*2.5)/1e6)<1e-12);assert.equal(r.results.ollama.cost,0);
 assert(r.results.ollama.ttft!==null&&r.results.gemini.ttft!==null);
 assert(/streamGenerateContent\?alt=sse/.test(seen.find(s=>s.k==='g').url));assert.equal(seen.find(s=>s.k==='o').body.stream,true);
 T('2 both models stream, tokens and cost counted');
 // 3 retry with error message
 r=await run('retryfix','retryfix');
 assert(r.results.ollama.ok&&r.results.ollama.retried&&!r.results.ollama.firstValid&&r.results.ollama.attempts===2);
 assert(r.results.gemini.ok&&r.results.gemini.retried);
 const second=seen.filter(s=>s.k==='o')[1].body.messages;assert.equal(second.length,3);assert(/not valid JSON/.test(second[2].content),'error text sent back');assert.equal(second[1].role,'assistant');
 const g2=seen.filter(s=>s.k==='g')[1].body.contents;assert.equal(g2.length,3);assert.equal(g2[1].role,'model');assert(/5 to 10/.test(g2[2].parts[0].text));
 T('3 invalid reply -> one retry that includes the error message');
 // 4 still invalid after retry -> fail, exactly 2 attempts
 r=await run('garbage','good');assert(!r.results.ollama.ok&&r.results.ollama.attempts===2&&/Still invalid after one retry/.test(r.results.ollama.error));assert(r.results.gemini.ok&&!r.maps.ollama&&r.maps.gemini);
 T('4 retries only once, then reports failure');
 // 5 code fence counts as invalid first try (strict) then recovers
 r=await run('fenced','good');assert(r.results.ollama.attempts===2&&!r.results.ollama.ok);
 T('5 code fences are not valid JSON');
 // 6 fabricated content is caught by grounding
 r=await run('sloppy','sloppy');assert(r.results.ollama.ok);assert(r.results.ollama.metrics.reliability<50);assert(r.maps.gemini.nodes.some(n=>n.verified===false));
 T('6 invented quotes caught');
 // 7 errors
 r=await run('404','429');assert(/ollama pull/.test(r.results.ollama.error));assert(/429/.test(r.results.gemini.error));assert(/Neither/.test(r.verdict));
 r=await run('403','block');assert(/403/.test(r.results.ollama.error));assert(/blocked/.test(r.results.gemini.error));
 r=await run('noschema','good');assert(r.results.ollama.ok);
 r=await run('good','good',{...cfg,geminiKey:'',ollamaModel:''});assert(/model first/.test(r.results.ollama.error));assert(/API key/.test(r.results.gemini.error));
 r=await run('good','good',{...cfg,ollamaBase:'http://127.0.0.1:1'});assert(/Cannot reach Ollama/.test(r.results.ollama.error));
 r=await run('good','gone',{...cfg,geminiModel:'gemini-old'});assert(r.results.gemini.ok&&/gemini-(2.5|3)-flash/.test(r.results.gemini.model));
 T('7 error handling and Gemini model fallback');
 assert.deepEqual(await C.listModels('ollama',cfg),['llama3.2:latest','qwen2.5:3b']);
 assert.deepEqual(await C.listModels('gemini',cfg),['gemini-2.5-flash','gemini-2.5-pro','gemini-3-flash']);
 T('8 detect models');
 const fast={...cfg,transientWaits:[10,10]};
 global.busyN=0;r=await run('good','busy2',fast);assert(r.results.gemini.ok,'recovers after two 503');T('8b 503 twice then success');
 r=await run('good','busyA',fast);assert(r.results.gemini.ok&&r.results.gemini.model==='gemini-3-flash','falls back to another model');console.log('  fallback model:',r.results.gemini.model);T('8c busy model -> other model');
 r=await run('good','busyAll',fast);assert(!r.results.gemini.ok&&/busy, not a bug|servers being busy/.test(r.results.gemini.error));T('8d everything busy -> clear message');
 r=await run('good','good',{...fast,geminiBase:'http://127.0.0.1:1/v1beta'});assert(!r.results.gemini.ok&&/Cannot reach the Gemini API/.test(r.results.gemini.error));assert(r.results.ollama.ok);T('8e dropped Gemini connection is retried, then reported clearly');
 const md0=C.benchmarkMarkdown({when:'x',tasks:1,rows:[{task:'t',result:r.results.gemini}],summary:C.summarize([{task:'t',result:r.results.gemini},{task:'t',result:r.results.ollama}],fast)},fast);assert(!/\| Gemini \|[^\n]*\$0 \(local\)/.test(md0));T('8f Gemini cost is never labelled local');
 // 9 benchmark
 ollamaMode='good';geminiMode='good';seen=[];
 const rows=[];const b=await C.runBenchmark(cfg,C.SAMPLE_TASKS.slice(0,3),{onRow:(i)=>rows.push(i)});
 assert.equal(b.rows.length,6);assert.equal(rows.length,3);
 assert.equal(b.summary.gemini.runs,3);
 const md=C.benchmarkMarkdown(b,cfg);assert(/Success rate/.test(md)&&/Valid JSON on first try/.test(md)&&/Average latency/.test(md)&&/Cost/.test(md));
 T('9 benchmark runs and builds the results table');
 // 10 benchmark with mixed outcomes
 ollamaMode='retryfix';geminiMode='sloppy';
 const b2=await C.runBenchmark(cfg,C.SAMPLE_TASKS.slice(0,2),{});
 assert.equal(b2.summary.ollama.validFirst,0);assert.equal(b2.summary.ollama.validFinal,100);assert.equal(b2.summary.ollama.retried,2);
 assert(b2.summary.gemini.success<100);
 let stopped=0;const b3=await C.runBenchmark(cfg,C.SAMPLE_TASKS,{cancelled:()=>stopped++>=1});assert(b3.rows.length<10);
 T('10 retry stats, mixed success, stop button');
 console.log(md);
 console.log('ALL UNIT TESTS PASSED');srv.close();})().catch(e=>{console.error('FAIL',e);process.exit(1)});
