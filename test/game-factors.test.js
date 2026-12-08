'use strict';
const test=require('node:test'),assert=require('node:assert/strict');const F=require('../game-factors'),R=require('../rundown');
test('Possession accounting responds to shooting, turnovers, offensive rebounds and free throws',()=>{
 const x={efg:.54,fgm:.47,tov:.13,orb:.25,ftr:.25,ftp:.8},base=F.efficiency(x);
 assert.ok(F.efficiency({...x,efg:.57})>base);assert.ok(F.efficiency({...x,tov:.17})<base);assert.ok(F.efficiency({...x,orb:.32})>base);assert.ok(F.efficiency({...x,ftr:.35})>base);
});
test('Unreconciled and incomplete boxes do not produce factor observations',()=>{
 const ps=Array.from({length:5},(_,i)=>({id:String(i),team:'BOS',min:48,pts:20,fga:15,fta:4,orb:1,reb:5,tov:2,hasPossessions:true}));
 const g={id:'1',home:'BOS',away:'NYK',date:'2026-11-01',players:[...ps,...ps.map(p=>({...p,team:'NYK'}))]};
 assert.deepEqual(F.rows([g],{}),[]);assert.deepEqual(F.rows([g],{'1':{shots:[]}}),[]);
});
test('Factor replacement keeps missing-data forecast unchanged and caps scoring impact',()=>{
 const base={home:100,away:100,total:200,margin:0,possessions:100,homeEdge:0,leagueEfficiency:110,method:'Test'};assert.equal(F.enrich(base,{home:'BOS',away:'NYK'},[]),base);
 const zs=Object.fromEntries(['rim','paint','mid','corner','arc'].map(z=>[z,{a:20,p:22,m:9}])),metrics={efg:.55,tov:.13,orb:.27,ftr:.25,ftp:.8,fgm:.45,three:.4};
 const rows=Array.from({length:12},(_,i)=>({date:'2026-11-'+String(i+1).padStart(2,'0'),team:i%2?'BOS':'NYK',off:metrics,def:metrics,z:zs,dz:zs,fta:25,ftm:20}));
 const f=F.enrich(base,{home:'BOS',away:'NYK'},rows);assert.ok(f.factors);assert.equal(f.total,f.home+f.away);assert.ok(Math.abs(f.factors.homeChange)<=5);assert.ok(Number.isFinite(f.factors.home.expected.efg));
 const m=f.factors.home;assert.ok(Math.abs(m.parts.reduce((n,p)=>n+p.per100,0)-(m.rating-m.neutralRating))<1e-9);
});
