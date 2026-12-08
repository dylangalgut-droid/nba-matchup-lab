'use strict';
const fs = require('node:fs');
const path = require('node:path');
process.env.DATA_DIR = path.resolve(__dirname, '../data');
delete process.env.DATABASE_URL;
process.env.SHOT_TENDENCIES_ENABLED='1';
const app = require('../server');
(async () => {
  await app.initialize();
  if (!process.argv.includes('--cached')) await app.refresh();
  const {dashboard, audit, status} = app.snapshot();
  if (status.error) throw Error(status.error);
  if (!dashboard.lastUpdated || !status.cacheGames) throw Error('No verified NBA box scores available; preserving previous deployment.');
  const out = path.resolve(__dirname, '../dist');
  fs.rmSync(out, {recursive:true, force:true});
  fs.cpSync(path.resolve(__dirname, '../public'), out, {recursive:true});
  fs.mkdirSync(path.join(out, 'data'), {recursive:true});
  for (const [name, value] of Object.entries({dashboard, backtest:audit, status})) {
    fs.writeFileSync(path.join(out, 'data', name+'.json'), JSON.stringify(value));
  }
  const shotCache=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../data/cache.json'),'utf8'));
  const impact=require('../injury-impact').build(shotCache);
  fs.writeFileSync(path.join(out,'data/injury-impact.json'),JSON.stringify(impact));
  const scoring=await require('../scoring').build(shotCache,dashboard,{cached:process.argv.includes('--cached')});
  fs.writeFileSync(path.join(out,'data/scoring.json'),JSON.stringify(scoring));
  const rundownPath=path.resolve(__dirname,'../data/rundown-archive.json');
  const rundownArchive=fs.existsSync(rundownPath)?JSON.parse(fs.readFileSync(rundownPath,'utf8')):{games:{}};
  const rundowns=require('../rundown').build(shotCache,dashboard,scoring,impact,rundownArchive,{shotGames:JSON.parse(fs.readFileSync(path.resolve(__dirname,'../data/shots.json'),'utf8')).games});
  rundowns.factorAudit=require('../game-factors').audit(Object.values(shotCache.games).filter(g=>g.completed&&g.seasonType===2).sort((a,b)=>a.date.localeCompare(b.date)),JSON.parse(fs.readFileSync(path.resolve(__dirname,'../data/shots.json'),'utf8')).games,require('../rundown').forecast,require('../rundown').teamRows);
  fs.writeFileSync(rundownPath,JSON.stringify(rundownArchive));
  fs.writeFileSync(path.join(out,'data/rundowns.json'),JSON.stringify(rundowns));
  // Keep the existing matchup page on its today/tomorrow slate; rundowns retain the extended schedule.
  const melbourneDay=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Melbourne',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(d));
  dashboard.matches=dashboard.matches.filter(g=>dashboard.slateDates.includes(melbourneDay(g.date)));
  const visibleIds=new Set(dashboard.matches.map(g=>g.id));
  dashboard.highlights=dashboard.highlights.filter(p=>visibleIds.has(p.eventId));
  fs.writeFileSync(path.join(out,'data/dashboard.json'),JSON.stringify(dashboard));
  // Public final box scores only. Private bets never leave the visitor's browser.
  const resultPath=path.resolve(__dirname,'../data/settlements.json');
  const cache=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../data/cache.json'),'utf8'));
  const archive=fs.existsSync(resultPath)?JSON.parse(fs.readFileSync(resultPath,'utf8')):{games:{}};
  const shotArchive=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../data/shots.json'),'utf8'));
  const playerMap=new Map();
  for(const g of Object.values(cache.games||{}).sort((a,b)=>a.date.localeCompare(b.date))){
    if(!g.completed)continue;
    archive.games[g.id]={id:g.id,date:g.date,home:g.home,away:g.away,completed:true,homeScore:g.homeScore??null,awayScore:g.awayScore??null,players:g.players.map(p=>({id:String(p.id),name:p.name,team:p.team,min:p.min,pts:p.pts,reb:p.reb,ast:p.ast,tpm:Number.isFinite(p.tpm)?p.tpm:(shotArchive.games[g.id]?.boxes.find(b=>b.id===String(p.id)&&b.team===p.team)?.tpm??null)}))};
    for(const p of g.players)playerMap.set(String(p.id),{id:String(p.id),name:p.name,team:p.team});
  }
  // Final scoreboard results settle H2H independently of player-box availability.
  for(const entry of Object.values(cache.scores||{}))for(const g of entry.events||[]){
    if(!g.completed||!Number.isFinite(g.homeScore)||!Number.isFinite(g.awayScore))continue;
    archive.games[g.id]={...archive.games[g.id],id:g.id,date:g.date,home:g.home,away:g.away,completed:true,homeScore:g.homeScore,awayScore:g.awayScore,players:archive.games[g.id]?.players||[]};
  }
  archive.fixtures=dashboard.matches.map(g=>({id:g.id,date:g.date,home:g.home,away:g.away,completed:!!g.completed}));
  archive.players=[...playerMap.values()];archive.updatedAt=dashboard.lastUpdated;
  fs.writeFileSync(resultPath,JSON.stringify(archive));
  fs.writeFileSync(path.join(out,'data/settlements.json'),JSON.stringify(archive));
  let html=fs.readFileSync(path.join(out,'index.html'),'utf8');
  html=html.replace('href="/style.css"','href="./style.css"').replace('src="/app.js"','src="./app.js"').replace('href="/"','href="./"');
  html=html.replace('Recalculate backtest','Reload backtest').replace('Refresh data</span>','Reload latest data</span>');
  html=html.replace('</main>', '<p style="padding:16px 28px;color:#94a3b8;font-size:12px">Free edition · NBA data updates twice daily. Reload displays the latest published data. Data source: ESPN; availability is not guaranteed.</p></main>');
  fs.writeFileSync(path.join(out,'index.html'),html);
  let js=fs.readFileSync(path.join(out,'app.js'),'utf8');
  js=js.replaceAll("'/api/backtest'", "'./data/backtest.json'").replaceAll("'/api/dashboard'", "'./data/dashboard.json'").replaceAll("'/api/status'", "'./data/status.json'");
  js=js.replace(/async function recalculateAudit\(\)\{[\s\S]*?\n\}/, 'async function recalculateAudit(){ hideError(); await loadAudit(); }');
  js=js.replace(/async function securedPost\(endpoint\)\{[\s\S]*?\n\}/, '');
  js=js.replace(/async function startRefresh\(\)\{[\s\S]*?\n\}/, 'async function startRefresh(){ hideError(); await fetchData(); await loadAudit(); await pollStatus(); }');
  js=js.replace("'Refresh data';", "'Reload latest data';");
  js=js.replace('Click Refresh data to download completed NBA box scores, tomorrow’s fixtures, and current injuries.', 'The first scheduled NBA import has not been published yet.');
  js=js.replace('More details appear in the server terminal.', 'Details are recorded in the GitHub update run.');
  // Avoid presenting yesterday’s schedule as tomorrow’s when an update is overdue.
  js=js.replace('state.data=await r.json();renderMeta();render();', `state.data=await r.json();renderMeta();render();if(Date.now()-Date.parse(state.data.lastUpdated)>18*3600000)showError('The latest NBA update is more than 18 hours old. Check the displayed matchup date before using these ratings.');`);
  fs.writeFileSync(path.join(out,'app.js'),js);
  const version=require('node:crypto').createHash('sha256').update(js).update(fs.readFileSync(path.join(out,'bets.js'))).update(fs.readFileSync(path.join(out,'bet-engine.js'))).update(fs.readFileSync(path.join(out,'rundown.js'))).digest('hex').slice(0,12);
  fs.writeFileSync(path.join(out,'index.html'),html.replace('./app.js', './app.js?v='+version).replace('./style.css','./style.css?v='+version).replace('./bets.js','./bets.js?v='+version).replace('./bet-engine.js','./bet-engine.js?v='+version).replace('./rundown.js','./rundown.js?v='+version));
  fs.writeFileSync(path.join(out,'.nojekyll'),'');
  console.log(JSON.stringify({lastUpdated:dashboard.lastUpdated, games:status.cacheGames, coverage:dashboard.coverage, targetDate:dashboard.targetDate}));
})().catch(e=>{console.error(e);process.exitCode=1;});
