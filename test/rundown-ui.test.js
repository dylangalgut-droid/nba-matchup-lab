'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('Rundown date and game controls handle available, historical-unavailable and empty dates',async()=>{
 const elements=new Map();const el=id=>{if(!elements.has(id)){let html='';const e={value:'',textContent:'',disabled:false,classList:{contains:()=>false}};Object.defineProperty(e,'innerHTML',{get:()=>html,set:v=>{html=v;if(id==='rundown-game')e.value=/value="([^"]+)"/.exec(v)?.[1]||'';}});elements.set(id,e);}return elements.get(id);};
 const data={updatedAt:'2026-11-07',fixtures:[{id:'a',date:'2026-11-08T01:00Z',home:'BOS',away:'NYK'},{id:'b',date:'2026-11-08T02:00Z',home:'ATL',away:'CHI'}],previews:{a:{date:'2026-11-08T01:00Z',generatedAt:'2026-11-07',dataAsOf:'2026-11-07',home:'BOS',away:'NYK',freshInjuries:true,sides:[],forecast:null}}};
 const ctx={document:{getElementById:el},fetch:async()=>({ok:true,json:async()=>data}),location:{href:'https://example.com/?page=rundown&date=2026-11-08'},history:{replaceState(){}},URL,Date,Intl,console};vm.runInNewContext(fs.readFileSync('public/rundown.js','utf8'),ctx);await new Promise(r=>setImmediate(r));
 assert.match(el('rundown-body').innerHTML,/NYK at BOS/);el('rundown-game').value='b';el('rundown-game').onchange();assert.match(el('rundown-body').innerHTML,/No saved pre-tip/);
 el('rundown-date').value='2026-11-10';el('rundown-date').onchange();assert.equal(el('rundown-game').disabled,true);assert.match(el('rundown-body').innerHTML,/No fixtures/);
 el('rundown-date').value='2026-11-08';el('rundown-date').onchange();assert.equal(el('rundown-game').disabled,false);assert.match(el('rundown-body').innerHTML,/NYK at BOS/);
});
