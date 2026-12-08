'use strict';
// Reconciled shot locations and the same complete player boxes as the shared model.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const ZONES=['rim','paint','mid','corner','arc'];
function rows(games,archive){
 const out=[];
 for(const g of games){
  const shot=archive[g.id];if(!shot)continue;
  const sides=[g.home,g.away].map(team=>{
   const ps=g.players.filter(p=>p.team===team&&p.min>0),ss=shot.shots.filter(s=>s.team===team),sum=k=>ps.reduce((n,p)=>n+p[k],0);
   if(!ps.length||!ps.every(p=>p.hasPossessions&&['fga','fta','orb','tov','reb','pts','min'].every(k=>Number.isFinite(p[k]))))return null;
   const fga=sum('fga'),fta=sum('fta'),fgm=ss.reduce((n,s)=>n+s.m,0),fgpts=ss.reduce((n,s)=>n+s.p,0),pts=sum('pts'),ftm=pts-fgpts,mins=sum('min');
   if(ss.filter(s=>!s.heave).length!==fga||fga<40||ftm<0||ftm>fta||mins<230||mins>330)return null;
   const z=Object.fromEntries(ZONES.map(k=>{const zs=ss.filter(s=>s.z===k&&!s.heave);return[k,{a:zs.length,p:zs.reduce((n,s)=>n+s.p,0),m:zs.reduce((n,s)=>n+s.m,0)}];}));
   return {team,fga,fta,fgm,fgpts,ftm,pts,orb:sum('orb'),drb:sum('reb')-sum('orb'),tov:sum('tov'),mins,z};
  });
  if(sides.some(s=>!s))continue;
  const poss=mean(sides.map(s=>s.fga+.44*s.fta-s.orb+s.tov));if(poss<65||poss>170)continue;
  for(let i=0;i<2;i++){
   const a=sides[i],b=sides[1-i];
   const metrics=s=>({efg:s.fgpts/(2*s.fga),tov:s.tov/poss,orb:s.orb/Math.max(1,s.orb+(s===a?b:a).drb),ftr:s.fta/s.fga,ftp:s.fta?s.ftm/s.fta:null,fgm:s.fgm/s.fga,three:(s.z.corner.a+s.z.arc.a)/s.fga});
   out.push({id:g.id,date:g.date,team:a.team,opponent:b.team,poss,off:metrics(a),def:metrics(b),z:a.z,dz:b.z,fta:a.fta,ftm:a.ftm});
  }
 }
 return out.sort((a,b)=>a.date.localeCompare(b.date));
}
const limits={efg:.06,tov:.04,orb:.08,ftr:.12,ftp:.08,fgm:.06,three:.1};
function profile(rs){
 if(!rs.length)return null;
 const result={n:rs.length,off:{},def:{},recent:{off:{},def:{}},blended:{off:{},def:{}},z:{},dz:{}};
 for(const side of ['off','def'])for(const k of Object.keys(limits)){
  const valid=rs.filter(r=>Number.isFinite(r[side][k])),recent=valid.slice(-5),v=valid.length?mean(valid.map(r=>r[side][k])):null,w=recent.length?mean(recent.map(r=>r[side][k])):null;
  result[side][k]=v;result.recent[side][k]=w;result.blended[side][k]=v===null?null:v+.25*clamp(w-v,-limits[k],limits[k]);
 }
 for(const field of ['z','dz'])for(const zone of ZONES)result[field][zone]=rs.reduce((n,r)=>({a:n.a+r[field][zone].a,p:n.p+r[field][zone].p,m:n.m+r[field][zone].m}),{a:0,p:0,m:0});
 // Free throw conversion is attempt-weighted, with small samples shrunk later.
 result.fta=rs.reduce((n,r)=>n+r.fta,0);result.ftm=rs.reduce((n,r)=>n+r.ftm,0);
 return result;
}
function efficiency(x){const misses=clamp(1-x.fgm,.2,.8),orbPerFga=x.orb*misses;const fgaPerPoss=(1-x.tov)/(1+.44*x.ftr-orbPerFga);return 100*fgaPerPoss*(2*x.efg+x.ftr*x.ftp);}
function matchup(team,opponent,rs){
 const a=profile(rs.filter(r=>r.team===team)),b=profile(rs.filter(r=>r.team===opponent)),l=profile(rs);
 if(!a||!b||a.n<5||b.n<5||!l)return null;
 const wa=a.n/(a.n+10),wb=b.n/(b.n+10),expected={};
 for(const k of ['efg','tov','orb','ftr','fgm'])expected[k]=l.off[k]+.5*((a.blended.off[k]-l.off[k])*wa+(b.blended.def[k]-l.off[k])*wb);
 expected.ftp=(a.ftm+100*l.off.ftp)/(a.fta+100);
 const sum=z=>Object.values(z).reduce((n,x)=>n+x.a,0),at=sum(a.z),bt=sum(b.dz),lt=sum(l.z);
 const broad=Object.values(b.dz).reduce((n,x)=>n+x.p,0)/bt-Object.values(l.z).reduce((n,x)=>n+x.p,0)/lt;
 const zones=ZONES.map(zone=>{const o=a.z[zone],d=b.dz[zone],lg=l.z[zone],share=o.a/at,ls=lg.a/lt;
  const matchedShare=share*(1+.25*clamp((d.a/bt-ls)/Math.max(.02,ls),-.5,.5)*wb);
  const offPpa=(o.p+80*lg.p/Math.max(1,lg.a))/(o.a+80),residual=(d.a?d.p/d.a-lg.p/Math.max(1,lg.a)-broad:0)*d.a/(d.a+150);
  return {zone,share,matchedShare,offPpa,residual,weightedResidual:share*residual};});
 const totalShare=zones.reduce((n,z)=>n+z.matchedShare,0);
 // Only zone-specific residuals and modest shot-mix shifts are added to eFG;
 // overall defensive efficiency was already matched above.
 const zonePpa=zones.reduce((n,z)=>n+.35*z.share*z.residual+(z.matchedShare/totalShare-z.share)*z.offPpa,0);
 const zoneEfg=clamp(zonePpa/2,-.015,.015);expected.efg=clamp(expected.efg+zoneEfg,.35,.7);
 expected.tov=clamp(expected.tov,.07,.23);expected.orb=clamp(expected.orb,.1,.4);expected.ftr=clamp(expected.ftr,.1,.5);
 const neutral={efg:l.off.efg,tov:l.off.tov,orb:l.off.orb,ftr:l.off.ftr,ftp:l.off.ftp,fgm:l.off.fgm},parts=[];let running={...neutral},last=efficiency(running);
 for(const [key,keys] of [['shooting',['efg','fgm']],['turnovers',['tov']],['offensiveRebounds',['orb']],['freeThrows',['ftr','ftp']]]){for(const k of keys)running[k]=expected[k];const next=efficiency(running);parts.push({key,per100:next-last});last=next;}
 return {team,opponent,own:a,opponentProfile:b,league:l,expected,zoneEfg,zones,parts,rating:efficiency(expected),neutralRating:efficiency(neutral)};
}
function enrich(f,g,rs){
 if(!f||!f.possessions)return f;
 const h=matchup(g.home,g.away,rs),a=matchup(g.away,g.home,rs);if(!h||!a)return f;
 // Blend instead of stacking the same four factors on top of an ORtg forecast.
 const weight=.35;
 const change=(m,score,inj,homeSign)=>{const incumbent=(score-homeSign*f.homeEdge/2)/f.possessions*100-(inj?.delta||0);const anchored=f.leagueEfficiency+(m.rating-m.neutralRating);return clamp((anchored-incumbent)*weight,-5,5)*f.possessions/100;};
 const hd=change(h,f.home,f.homeInjury,1),ad=change(a,f.away,f.awayInjury,-1);
 return {...f,factorScore:{home:Math.round(f.home+hd),away:Math.round(f.away+ad),total:Math.round(f.home+hd)+Math.round(f.away+ad)},factors:{home:h,away:a,weight,homeChange:hd,awayChange:ad},method:f.method+' Experimental comparison (not the main score): 65% efficiency forecast and 35% possession-accounting forecast using matched shooting, turnover rate, offensive rebound rate and free-throw rate/conversion. Zone efficiency residuals and modest shot-share shifts influence shooting. This replaces part of the existing rating; it is not an extra stack of the same advantages. Factor-based changes are capped at five points per 100 possessions. This is an explanatory model, not a calibrated win probability.'};
}
function audit(games,archive,forecast,teamRows){
 const observed=rows(games,archive),results=[];
 for(const g of games){
  const before=g.date.slice(0,10),past=games.filter(x=>x.date.slice(0,10)<before),pr=observed.filter(x=>x.date.slice(0,10)<before),base=forecast(g,teamRows(past),past,[]);if(!base)continue;
  const next=enrich(base,g,pr);if(!next.factorScore)continue;
  const actual=[g.home,g.away].map(t=>g.players.filter(p=>p.team===t).reduce((n,p)=>n+p.pts,0));if(actual.some(x=>x<50))continue;
  results.push({date:g.date,base:Math.abs(base.home-actual[0])+Math.abs(base.away-actual[1]),next:Math.abs(next.factorScore.home-actual[0])+Math.abs(next.factorScore.away-actual[1])});
 }
 const mae=k=>results.length?results.reduce((n,r)=>n+r[k],0)/(2*results.length):null;
 return {games:results.length,teamScores:results.length*2,baselineMAE:mae('base'),factorMAE:mae('next'),first:results[0]?.date,last:results.at(-1)?.date,method:'Reconstructed walk-forward comparison on the same games, using earlier calendar dates only. No historical injury reports; not a replay of deployed forecasts. Fixed 35% factor blend; not tuned to these results. Main forecast is retained pending evidence of improvement.'};
}
module.exports={rows,profile,matchup,efficiency,enrich,audit};
