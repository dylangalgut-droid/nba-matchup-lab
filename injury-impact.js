'use strict';
const {TEAMS,normTeam}=require('./analysis');
const key=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const isOut=i=>['out','ofs','out for season','out for the season','injured reserve'].includes(String(i.status).trim().toLowerCase());
function build(cache){
 const games=Object.values(cache.games||{}).filter(g=>g.completed&&g.seasonType===2).sort((a,b)=>a.date.localeCompare(b.date));
 const latest=new Map(),byTeam={};
 for(const g of games)for(const p of g.players||[]){if(!(p.min>0))continue;latest.set(String(p.id),p.team);const t=byTeam[p.team]||=(new Map());const id=String(p.id);if(!t.has(id))t.set(id,{id,name:p.name,team:p.team,first:g.date,minutes:0,n:0});const x=t.get(id);x.minutes+=p.min;x.n++;}
 const teams=TEAMS.map(t=>({...t,outs:[],unmatched:0}));
 for(const team of teams){
  const roster=[...(byTeam[team.abbr]?.values()||[])].filter(p=>latest.get(p.id)===team.abbr);
  const records=(cache.injuries?.records||[]).filter(i=>normTeam(i.team)===team.abbr);
  const seen=new Set();
  for(const injury of records.filter(isOut)){
   const matches=roster.filter(p=>injury.id?String(injury.id)===p.id:key(injury.name)===key(p.name));
   if(matches.length!==1){team.unmatched++;continue;}
   const out=matches[0];if(out.minutes/out.n<=20||seen.has(out.id))continue;seen.add(out.id);
   const teamGames=games.filter(g=>g.date>=out.first&&[g.home,g.away].includes(team.abbr));
   const players=roster.filter(p=>p.id!==out.id).map(p=>{
    const withRows=[],withoutRows=[];
    for(const g of teamGames){const row=g.players.find(x=>String(x.id)===p.id&&x.team===team.abbr&&x.min>0);if(!row)continue;const played=g.players.some(x=>String(x.id)===out.id&&x.team===team.abbr&&x.min>0);(played?withRows:withoutRows).push(row);}
    const stats=Object.fromEntries(['pts','reb','ast'].map(k=>{const a=withRows.filter(x=>Number.isFinite(x[k])),b=withoutRows.filter(x=>Number.isFinite(x[k]));const avg=rows=>rows.length?rows.reduce((s,x)=>s+x[k],0)/rows.length:null;const w=avg(a),wo=avg(b);return [k,{with:w,without:wo,delta:w===null||wo===null?null:wo-w,withN:a.length,withoutN:b.length}];}));
    return {id:p.id,name:p.name,status:records.find(i=>i.id?String(i.id)===p.id:key(i.name)===key(p.name))?.status||'Not listed',withN:withRows.length,withoutN:withoutRows.length,stats};
   }).sort((a,b)=>a.name.localeCompare(b.name));
   team.outs.push({id:out.id,name:out.name,mpg:out.minutes/out.n,games:out.n,status:injury.status,detail:injury.detail,players});
  }
  team.outs.sort((a,b)=>b.mpg-a.mpg);
 }
 return {teams,updatedAt:cache.lastUpdated,injuryFetchedAt:cache.injuries?.fetchedAt||null,available:!!cache.injuries?.available,first:games[0]?.date,last:games.at(-1)?.date,games:games.length};
}
module.exports={build};
