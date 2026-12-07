'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),R=require('../rundown');
const player=(team,id)=>({id,team,name:id,min:48,pts:20,reb:5,ast:4,fga:18,fta:2,orb:2,tov:2,hasPossessions:true});
const game=(n)=>({id:String(n),date:`2026-11-0${n}T00:00:00Z`,home:'BOS',away:'NYK',completed:true,seasonType:2,homeScore:100,awayScore:100,players:[...Array.from({length:5},(_,i)=>player('BOS','b'+i)),...Array.from({length:5},(_,i)=>player('NYK','n'+i))]});
test('Team pace is estimated from complete box inputs; missing inputs do not invent possessions',()=>{
 const gs=[game(1),game(2),game(3),game(4),game(5),game(6)],rows=R.teamRows(gs);assert.equal(rows.length,12);assert.ok(Math.abs(rows[0].pace-94.4)<1e-9);
 const f=R.forecast({home:'BOS',away:'NYK'},rows,gs,[]);assert.equal(f.total,f.home+f.away);assert.ok(Math.abs(f.possessions-94.4)<1e-9);
 gs.forEach(g=>g.players[0].hasPossessions=false);assert.equal(R.forecast({home:'BOS',away:'NYK'},R.teamRows(gs),gs,[]).possessions,null);
 const varied=rows.filter(r=>r.team==='BOS').map((r,i)=>({...r,pace:i===5?200:100}));const p=R.profile(varied,'BOS');assert.ok(Math.abs(p.blendpace-p.pace)<=2);
});
test('Preview snapshots share exact player figures and are never recreated after tipoff',()=>{
 const now=Date.parse('2026-11-07T00:00Z'),g={id:'upcoming',date:'2026-11-08T01:00Z',home:'BOS',away:'NYK',completed:false,players:[]};
 const p={id:'b1',name:'Shared Player',team:'BOS',role:'Scoring guard',position:'G',played:6,avg:{pts:10,reb:5,ast:4},stats:{pts:{base:10,projection:12.34,delta:2.34},reb:{base:5,projection:5,delta:0},ast:{base:4,projection:4,delta:0}}};g.allProjections=[p];
 const cache={lastUpdated:'2026-11-06T23:00Z',games:Object.fromEntries([1,2,3,4,5,6].map(n=>[n,game(n)])),injuries:{available:true,fetchedAt:'2026-11-06T23:00Z',records:[]},scores:{d:{events:[g]}}};const d={sample:{first:'2026-11-01'},matches:[g]},scoring={teams:{},league:{games:0},zones:[],players:{}},impact={teams:[]},archive={games:{}};
 const first=R.build(cache,d,scoring,impact,archive,{now});assert.equal(first.previews.upcoming.sides[0].team,'NYK');assert.equal(first.previews.upcoming.sides[1].benefits[0].projection,p.stats.pts.projection);
 const frozen=JSON.stringify(archive.games.upcoming);p.stats.pts.projection=999;g.completed=true;
 R.build(cache,d,scoring,impact,archive,{now:Date.parse('2026-11-09')});assert.equal(JSON.stringify(archive.games.upcoming),frozen);
 const noArchive=R.build(cache,d,scoring,impact,{games:{}},{now:Date.parse('2026-11-09')});assert.equal(noArchive.previews.upcoming,undefined);
 assert.equal(first.defaultDate,'2026-11-08');
});
