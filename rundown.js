'use strict';
const {localDate,normalizeInjuries}=require('./analysis');
const factors=require('./game-factors');
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),avg=(xs,k)=>xs.length?xs.reduce((s,x)=>s+x[k],0)/xs.length:null;
const round=n=>Math.round(n*100)/100;
const nameKey=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
function teamRows(games){
 const rows=[];
 for(const g of games){
  const sides=[g.home,g.away].map(t=>{const ps=g.players.filter(p=>p.team===t&&p.min>0),sum=k=>ps.reduce((a,p)=>a+(p[k]||0),0),mins=sum('min');
   const official=t===g.home?g.homeScore:g.awayScore;
   const score=Number.isFinite(official)?official:sum('pts');
   const poss=ps.length>=5&&ps.every(p=>p.hasPossessions&&['fga','fta','orb','tov'].every(k=>Number.isFinite(p[k])))?sum('fga')+.44*sum('fta')-sum('orb')+sum('tov'):null;
   return {t,score,mins,poss};});
  if(sides.some(s=>s.mins<230||s.mins>330||s.score<50))continue;
  const duration=Math.round(((sides[0].mins+sides[1].mins)/10-48)/5)*5+48;
  const poss=sides.every(s=>s.poss>=65&&s.poss<=170)?(sides[0].poss+sides[1].poss)/2:null;
  for(let i=0;i<2;i++){const a=sides[i],b=sides[1-i];rows.push({id:g.id,date:g.date,team:a.t,home:i===0,points:a.score,allowed:b.score,pace:poss?poss*48/duration:null,ortg:poss?a.score/poss*100:null,drtg:poss?b.score/poss*100:null});}
 }
 return rows;
}
function profile(rows,team){
 const all=rows.filter(r=>r.team===team),valid=all.filter(r=>r.pace!==null),recent=valid.slice(-5);
 if(all.length<5)return null;
 const result={n:all.length,possN:valid.length,points:avg(all,'points'),allowed:avg(all,'allowed'),recentPoints:avg(all.slice(-5),'points')};
 for(const k of ['pace','ortg','drtg']){const base=avg(valid,k),rec=avg(recent,k);result[k]=base;result['recent'+k]=rec;result['blend'+k]=base===null?null:base+.25*clamp(rec-base,-8,8);}
 return result;
}
function injuryScore(team,outs,games,rows){
 const candidates=[];
 for(const out of outs.filter(i=>i.team===team&&i.status==='out')){
  const present=g=>g.players.some(p=>p.team===team&&(out.id?String(p.id)===out.id:nameKey(p.name)===nameKey(out.name))&&p.min>0);
  const first=games.find(present)?.date;if(!first)continue;
  const eligible=rows.filter(r=>r.team===team&&r.ortg!==null&&r.date>=first),withRows=[],withoutRows=[];
  for(const r of eligible)(present(games.find(g=>g.id===r.id))?withRows:withoutRows).push(r);
  if(withRows.length<3||withoutRows.length<3)continue;
  const recentShare=eligible.slice(-5).filter(r=>present(games.find(g=>g.id===r.id))).length/Math.max(1,eligible.slice(-5).length);
  const delta=clamp((avg(withoutRows,'ortg')-avg(withRows,'ortg'))*Math.min(withRows.length,withoutRows.length)/(Math.min(withRows.length,withoutRows.length)+10)*recentShare,-3,3);
  candidates.push({name:out.name,delta,withN:withRows.length,withoutN:withoutRows.length});
 }
 // Multiple overlapping absences are not additive.
 return candidates.filter(x=>Math.abs(x.delta)>=.01).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta))[0]||null;
}
function forecast(g,rows,games,injuries){
 const h=profile(rows,g.home),a=profile(rows,g.away);if(!h||!a)return null;
 const valid=rows.filter(r=>r.ortg!==null),league=avg(valid,'ortg');
 const hi=injuryScore(g.home,injuries,games,rows),ai=injuryScore(g.away,injuries,games,rows);
 const homeRows=rows.filter(r=>r.home),homeEdge=homeRows.length>=50?clamp(avg(homeRows,'points')-avg(homeRows,'allowed'),-3,3)*homeRows.length/(homeRows.length+100):0;
 let hp,ap,poss=null;
 if(h.possN>=5&&a.possN>=5&&league){
  poss=(h.blendpace+a.blendpace)/2;
  const rate=(x,y,inj)=>league+((x.blendortg-league)*x.possN/(x.possN+8)+(y.blenddrtg-league)*y.possN/(y.possN+8))/2+(inj?.delta||0);
  hp=poss*rate(h,a,hi)/100+homeEdge/2;ap=poss*rate(a,h,ai)/100-homeEdge/2;
 }else{hp=(h.points+a.allowed)/2+homeEdge/2;ap=(a.points+h.allowed)/2-homeEdge/2;}
 return {home:Math.round(hp),away:Math.round(ap),total:Math.round(hp)+Math.round(ap),possessions:poss===null?null:round(poss),homeProfile:h,awayProfile:a,leaguePace:avg(valid,'pace'),leagueEfficiency:league,homeInjury:poss?hi:null,awayInjury:poss?ai:null,homeEdge:round(homeEdge),margin:round(hp-ap),method:poss?'Season baseline with 25% of the last-five deviation (capped at 8 per metric), sample shrinkage, matched offensive/defensive efficiency and observed home advantage. Possessions estimated from FGA + 0.44×FTA − offensive rebounds + turnovers, averaged across teams and adjusted to 48 minutes. Injury efficiency splits are shrunk, capped at 3 points per 100 possessions and reduced when the absence is already in recent games; only the strongest overlapping absence is used.':'Possession inputs insufficient: score uses team scoring and opponent points allowed; no possession or efficiency estimate shown.'};
}
function zoneEvidence(team,opp,scoring,projections){
 const off=scoring.teams[team],def=scoring.teams[opp],lg=scoring.league;if(!off||!def||!lg.games)return [];
 const total=z=>Object.values(z).reduce((s,v)=>s+v.a,0),offTotal=total(off.off),leagueTotal=total(lg.z);
 return scoring.zones.map(([zone,label])=>{const o=off.off[zone],d=def.def[zone],l=lg.z[zone];
  const shooters=Object.values(scoring.players).filter(p=>p.team===team&&p.currentTeam===team&&p.z[zone].a>0&&projections.some(x=>x.id===p.id&&x.team===team)).sort((a,b)=>b.z[zone].a/b.games-a.z[zone].a/a.games).slice(0,3).map(p=>({id:p.id,name:p.name,attempts:p.z[zone].a/p.games,games:p.games}));
  const attempts=d.a/def.games,leagueAttempts=l.a/lg.games,ppa=d.a?d.p/d.a:null,leaguePpa=l.a?l.p/l.a:null;
  return {zone,label,share:offTotal?100*o.a/offTotal:null,leagueShare:leagueTotal?100*l.a/leagueTotal:null,attempts,leagueAttempts,ppa,leaguePpa,points:d.p/def.games,leaguePoints:l.p/lg.games,shooters,offGames:off.games,defGames:def.games,importance:offTotal&&ppa!==null&&leaguePpa!==null?(o.a/offTotal)*(Math.abs(attempts-leagueAttempts)+10*Math.abs(ppa-leaguePpa)):0};
 });
}
function playerPicks(players,team){
 const choices=[];
 for(const stat of ['pts','reb','ast','tpm']){
  const ps=players.filter(p=>p.team===team).map(p=>{
   const x=stat==='tpm'?(p.shotCandidate?.threesBaseline===null||!p.shotCandidate?null:{base:p.shotCandidate.threesBaseline,projection:p.shotCandidate.threes,delta:p.shotCandidate.threes-p.shotCandidate.threesBaseline,level:'neutral'}):p.stats[stat];
   if(!x||!Number.isFinite(x.projection)||x.base<=0)return null;
   const score=(x.projection-x.base)/Math.max(stat==='pts'?5:1,x.base);
   return {id:p.id,name:p.name,stat,base:x.base,projection:x.projection,delta:x.projection-x.base,score,role:p.role,position:p.position,roleAllowed:x.roleAllowed??null,leagueRole:x.leagueRole??null,roleN:x.roleN||0,components:x.components||null,context:p.context,shot:p.shotCandidate,injury:p.injury,sample:p.played};
  }).filter(Boolean).sort((a,b)=>b.score-a.score);
  if(ps.length){const p=ps.find(x=>x.delta>0.04);if(p)choices.push(p);}
 }
 const negative=players.filter(p=>p.team===team).flatMap(p=>['pts','reb','ast'].map(stat=>({p,stat,x:p.stats[stat]}))).filter(v=>v.x.delta<-.15&&!v.x.limited).sort((a,b)=>a.x.delta/Math.max(1,a.x.base)-b.x.delta/Math.max(1,b.x.base))[0];
 return {benefits:choices,downside:negative?{name:negative.p.name,stat:negative.stat,...negative.x,role:negative.p.role}:null};
}
function makePreview(g,cache,dashboard,scoring,impact,now,shotGames){
 const cutoff=new Date(now).toISOString();
 const games=Object.values(cache.games).filter(x=>x.completed&&x.seasonType===2&&x.date<cutoff&&x.date>=dashboard.sample.first).sort((a,b)=>a.date.localeCompare(b.date));
 const players=g.allProjections||g.players;
 const fresh=cache.injuries?.available&&Date.parse(cutoff)-Date.parse(cache.injuries.fetchedAt)<86400000&&Date.parse(cutoff)>=Date.parse(cache.injuries.fetchedAt);
 const injuries=normalizeInjuries(cache.injuries?.records||[]).filter(i=>[g.home,g.away].includes(i.team));
 for(const i of injuries){
  const own=games.flatMap(g=>g.players.filter(p=>p.team===i.team&&(i.id?String(p.id)===i.id:nameKey(p.name)===nameKey(i.name))&&p.min>0));
  i.baseline=own.length?{pts:avg(own,'pts'),ast:avg(own,'ast'),min:avg(own,'min'),games:own.length}:null;
  const position=own.at(-1)?.position;
  i.replacements=players.filter(p=>p.team===i.team&&nameKey(p.name)!==nameKey(i.name)&&p.position===position).sort((a,b)=>(i.baseline?.ast>=4?b.avg.ast-a.avg.ast:b.avg.pts-a.avg.pts)).slice(0,2).map(p=>({name:p.name,role:p.role,pts:p.avg.pts,ast:p.avg.ast}));
 }
 const factorRows=factors.rows(games,shotGames);
 const f=factors.enrich(forecast(g,teamRows(games),games,fresh?injuries:[]),g,factorRows);
 const sides=[g.away,g.home].map(team=>{
  const opp=team===g.home?g.away:g.home,zones=zoneEvidence(team,opp,scoring,players),keyZone=[...zones].sort((a,b)=>b.importance-a.importance)[0]||null;
  const injurySplits=(impact.teams.find(t=>t.abbr===team)?.outs||[]).map(o=>({name:o.name,mpg:o.mpg,players:o.players.filter(p=>p.withN>=3&&p.withoutN>=3&&players.some(x=>x.id===p.id&&x.team===team)).sort((a,b)=>b.stats.pts.delta-a.stats.pts.delta).slice(0,2)}));
  const oppShots=scoring.teams[opp]?.off,lg=scoring.league;const misses=z=>Object.values(z).reduce((n,x)=>n+x.a-x.m,0);
  const missedShots=oppShots?{team:misses(oppShots)/scoring.teams[opp].games,league:misses(lg.z)/lg.games}:null;
  const scheduled=Object.values(cache.scores||{}).flatMap(x=>x.events||[]);
  const lastGame=[...games,...scheduled].filter(x=>[x.home,x.away].includes(team)&&x.date<g.date).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
  const restDays=lastGame?Math.max(0,Math.round((Date.parse(localDate(new Date(g.date)))-Date.parse(localDate(new Date(lastGame.date))))/86400000)-1):null;
  const leaders=[...players.filter(p=>p.team===team)].sort((a,b)=>b.avg.pts-a.avg.pts).slice(0,3).map(p=>({name:p.name,role:p.role,pts:p.avg.pts,ast:p.avg.ast}));
  return {team,opponent:opp,restDays,leaders,zones,keyZone,missedShots,...playerPicks(players,team),injurySplits,injuries:injuries.filter(i=>i.team===team)};
 });
 return {id:g.id,date:g.date,home:g.home,away:g.away,generatedAt:cutoff,dataAsOf:cache.lastUpdated,injuryAsOf:cache.injuries?.fetchedAt||null,freshInjuries:fresh,forecast:f,sides,notes:'Team scores are a separate estimate, not a sum of player projections. All displayed player figures are copied from the shared matchup projection pipeline. No confirmed starting-lineup or play-type feed is available. Shot zones are location-derived; pick-and-roll, coverage and assist pairings are not directly tracked.'};
}
function build(cache,dashboard,scoring,impact,archive={games:{}},{now=Date.now(),shotGames={}}={}){
 archive.games||={};const nowMs=Number(now);
 for(const g of dashboard.matches){
  // Never reconstruct a started game from today's injuries, classifications or tuned weights.
  if(g.completed||Date.parse(g.date)<=nowMs||Date.parse(cache.lastUpdated)>nowMs)continue;
  archive.games[g.id]=makePreview(g,cache,dashboard,scoring,impact,nowMs,shotGames);
 }
 const fixtures=new Map();
 for(const e of Object.values(cache.scores||{}))for(const g of e.events||[])if(g.date)fixtures.set(g.id,{id:g.id,date:g.date,home:g.home,away:g.away,completed:!!g.completed});
 for(const p of Object.values(archive.games))if(!fixtures.has(p.id))fixtures.set(p.id,{id:p.id,date:p.date,home:p.home,away:p.away,completed:Date.parse(p.date)<nowMs});
 const list=[...fixtures.values()].sort((a,b)=>a.date.localeCompare(b.date));const today=localDate(new Date(nowMs));
 const defaultDate=list.some(g=>localDate(new Date(g.date))===today)?today:list.find(g=>Date.parse(g.date)>nowMs)?localDate(new Date(list.find(g=>Date.parse(g.date)>nowMs).date)):today;
 return {updatedAt:cache.lastUpdated,generatedAt:new Date(nowMs).toISOString(),defaultDate,fixtures:list,previews:archive.games};
}
module.exports={build,teamRows,profile,forecast,zoneEvidence,playerPicks};
