'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{build}=require('../injury-impact');
const p=(id,min,pts=10,reb=4,ast=2,team='BOS')=>({id,name:id,team,min,pts,reb,ast});
const game=(id,players)=>({id,date:`2026-11-0${id}T00:00:00Z`,completed:true,seasonType:2,home:'BOS',away:'NYK',players});
test('Injury splits enforce strict minutes threshold, actual appearances, status and signed differences',()=>{
 const c={games:{a:game(1,[p('Out',30),p('Other',25,10,8,2),p('Exactly20',20)]),b:game(2,[p('Other',25,16,4,5),p('Exactly20',20)]),c:game(3,[p('Out',0),p('Other',0,0,0,0)])},injuries:{available:true,records:[{team:'BOS',name:'Out',status:'OUT'},{team:'BOS',name:'Exactly20',status:'OUT'},{team:'BOS',name:'Other',status:'GTD'}]}};
 const d=build(c),t=d.teams.find(t=>t.abbr==='BOS');assert.equal(d.teams.length,30);assert.equal(t.outs.length,1);assert.equal(t.outs[0].mpg,30);
 const x=t.outs[0].players.find(p=>p.name==='Other');assert.equal(x.withN,1);assert.equal(x.withoutN,1);assert.equal(x.stats.pts.delta,6);assert.equal(x.stats.reb.delta,-4);assert.equal(x.stats.ast.delta,3);
});
test('Missing with/without groups stay unknown and old teams do not count as absences',()=>{
 const c={games:{a:game(1,[p('Other',25,100)]),b:game(2,[p('Out',30),p('Other',25,10)]),c:game(3,[p('Other',25,14),p('Bench',5)])},injuries:{available:true,records:[{team:'BOS',name:'Out',status:'OFS'}]}};
 const o=build(c).teams.find(t=>t.abbr==='BOS').outs[0];assert.equal(o.players.find(p=>p.name==='Other').stats.pts.delta,4);assert.equal(o.players.find(p=>p.name==='Bench').stats.pts.delta,null);
 c.games.d=game(4,[p('Out',30,10,4,2,'NYK')]);assert.equal(build(c).teams.find(t=>t.abbr==='BOS').outs.length,0);
});
