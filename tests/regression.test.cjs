const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
function section(start,end){return html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));}
function context(now='2026-11-11T19:00:00'){
 const nodes={};
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return new Date(now).getTime();}}
 const c=vm.createContext({Date:Clock,document:{getElementById(id){return nodes[id]??={innerHTML:'',style:{},classList:{toggle(){},add(){}},setAttribute(k,v){this[k]=v;}};}},state:{appointments:[],players:[]},getMe:()=> 'Marco',today:()=> '2026-11-11',cashBalances:()=>({}),money:String,appointmentHistoryVisible:true,appointmentCardHtml:a=>`[${a.id}]`,pollList:[],pollHistoryVisible:false,pollCurrent:null,pollExpanded:false,pollHasVoted:false,renderPollApproval:()=>c.approvals++,approvals:0});
 vm.runInContext(html.match(/^function esc\(s\).*$/m)[0],c);
 return {c,nodes};
}
// Extract complete named functions using their following declaration boundary.
function load(c,start,end){vm.runInContext(section(start,end),c);}
test('all inline scripts and service worker parse',()=>{
 for(const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))new vm.Script(m[1]);
 new vm.Script(fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8'));
});
function setup(now){const x=context(now);load(x.c,'function appointmentEndDate(','function shareAllAppointments(');return x;}
test('next card and appointment list agree before, at and after end, including midnight',()=>{
 for(const [now,appt,visible] of [
 ['2026-11-11T19:00:00',{from:'18:30',to:'20:00'},true],
 ['2026-11-11T20:00:00',{from:'18:30',to:'20:00'},false],
 ['2026-11-11T21:00:00',{from:'18:30',to:'20:00'},false],
 ['2026-11-12T00:30:00',{from:'23:00',to:'01:00'},true],
 ['2026-11-12T01:00:00',{from:'23:00',to:'01:00'},false],
 ['2026-11-11T19:00:00',{from:'18:30:00',to:'20:00:00'},true]]){
  const {c,nodes}=setup(now);c.state.appointments=[{id:1,date:'2026-11-11',participants:['Marco'],...appt}];
  load(c,'function renderMyNextAppointment(','function forceStandardHomeOrder(');
  load(c,'function renderAppointments(','function callBadminton(');
  c.renderMyNextAppointment();c.renderAppointments();
  assert.equal(nodes.myNextAppointmentCard.innerHTML.length>0,visible);
  assert.equal(nodes.appointmentList.innerHTML.includes('[1]'),visible);
  assert.equal(nodes.appointmentHistory.innerHTML.includes('[1]'),!visible);
 }
});
test('poll history expands, escapes names, sorts recent first and excludes open polls',()=>{
 const {c,nodes}=setup();
 load(c,'function pollDate(','let pollHistoryVisible=');
 load(c,'function togglePollHistory(','async function loadPolls(');
 load(c,'function pollWeekNumber(','function pollToggle(');
 const poll=(date,status='closed')=>({closes_at:date,status,weeks:[['2026-11-10']],results:[[{date:'2026-11-10',players:['<img>'],count:1}]],approved:{dates:['2026-11-10']},voters:['Marco'],total:1});
 c.pollList=[poll('2026-11-09 18:00:00'),poll('2026-11-10 18:00:00'),poll('2026-11-13 18:00:00','open')];
 c.renderPollHistory();assert.equal(nodes.pollHistoryContent.style.display,'none');
 c.togglePollHistory();assert.equal(nodes.pollHistoryToggle['aria-expanded'],'true');
 const rendered=nodes.pollHistoryContent.innerHTML;
 assert.ok(rendered.includes('&lt;img&gt;'));assert.ok(!rendered.includes('<img>'));
 assert.ok(rendered.indexOf('10.11.2026')<rendered.indexOf('09.11.2026'));
 assert.ok(!rendered.includes('13.11.2026'));assert.ok(!rendered.includes('Termin bearbeiten'));
 c.togglePollHistory();assert.equal(nodes.pollHistoryToggle['aria-expanded'],'false');
});
test('collapsed active poll refreshes approval section',()=>{
 const {c}=setup();c.pollCurrent=1;c.pollList=[{id:1,status:'open',closes_at:'2026-11-13 18:00:00',voters:[],total:1}];
 load(c,'function renderPolls(','function pollWeekNumber(');c.renderPolls();assert.equal(c.approvals,1);
});

function scheduleContext(day){
 const {c}=context();
 vm.runInContext(html.match(/^function combos\(.*$/m)[0],c);
 load(c,'function roundRoster(','function createDay(');
 load(c,'function getActivePlayers(','function renderLivePlayers(');
 load(c,'function getPauseRequests(','function renderPersonalPause(');
 load(c,'async function togglePersonalPause(','function getParallelGames(');
 c.currentDay=day;
 c.state.days=[day];
 c.pair=(a,b)=>[a,b].sort().join('|');
 c.renderGames=()=>{};
 c.save=async()=>true;
 return c;
}
const names=['Tim','Marco','Karl','Marcel','Martin'];
function savedRound(a,b,c,d,rest,extra={}){
 return {teams:[[a,b],[c,d]],rest,winner:0,skipped:false,...extra};
}
function decemberRounds(){
 return [
  savedRound('Tim','Marcel','Marco','Martin',['Karl']),
  savedRound('Marco','Karl','Marcel','Martin',['Tim']),
  savedRound('Tim','Marco','Karl','Martin',['Marcel'],{winner:1}),
  savedRound('Tim','Martin','Karl','Marcel',['Marco'],{winner:1}),
  savedRound('Tim','Karl','Marco','Marcel',['Martin'],{winner:1}),
  savedRound('Tim','Marcel','Marco','Martin',['Karl']),
  savedRound('Tim','Karl','Marco','Marcel',['Martin']),
  savedRound('Tim','Martin','Marco','Karl',['Marcel'],{winner:1}),
  savedRound('Marco','Martin','Karl','Marcel',['Tim'],{manual:true})
 ];
}
test('December 1 replay rotates the bench and avoids both reported rematches when replanning',()=>{
 const rounds=decemberRounds();
 const day={players:names,rounds:rounds.slice(0,5)};
 const c=scheduleContext(day);
 const oldMatchups=new Set(day.rounds.map(r=>c.matchupKey(r.teams)));
 const rests=[];
 for(let i=0;i<5;i++){
  const r=c.buildNextRoundPreview();
  const key=c.matchupKey(r.teams);
  assert.ok(!oldMatchups.has(key));
  oldMatchups.add(key);
  rests.push(...r.rest);
  day.rounds.push({...r,winner:0});
 }
 assert.deepEqual(rests,['Karl','Tim','Marcel','Marco','Martin']);

 // A running session can keep its existing completed rounds, including manual results.
 day.rounds=rounds;
 const before=JSON.stringify(rounds);
 const next=c.buildNextRoundPreview();
 assert.equal(next.rest[0],'Marco');
 assert.ok(rounds.every(r=>c.matchupKey(r.teams)!==c.matchupKey(next.teams)));
 assert.equal(JSON.stringify(rounds),before);
});
test('five stable players rotate every five rounds and share partners and opponents',()=>{
 const day={players:names,rounds:[]};
 const c=scheduleContext(day);
 const rests=[];
 const keys=new Set();
 for(let i=0;i<15;i++){
  const r=c.buildNextRoundPreview();
  assert.equal(new Set([...r.teams.flat(),...r.rest]).size,5);
  assert.notEqual(r.rest[0],rests.at(-1));
  rests.push(r.rest[0]);
  keys.add(c.matchupKey(r.teams));
  day.rounds.push({...r,winner:0});
  if(i%5===4)assert.equal(new Set(rests.slice(-5)).size,5);
 }
 const history=c.schedulingHistory(day);
 assert.equal(keys.size,15);
 assert.equal(history.partners.size,10);
 assert.ok([...history.partners.values()].every(count=>count===3));
 assert.equal(history.opponents.size,10);
 assert.ok([...history.opponents.values()].every(count=>count===6));
});
test('late arrival and removal update eligibility without changing past rounds',async()=>{
 const starting=names.slice(0,4);
 const day={players:starting,activePlayers:starting,rounds:[]};
 const scheduler=scheduleContext(day);
 load(scheduler,'async function saveLivePlayers(','function getPauseRequests(');
 let selection=names;
 scheduler.document.querySelectorAll=()=>selection.map(name=>({dataset:{name}}));
 for(let i=0;i<6;i++)day.rounds.push({...scheduler.buildNextRoundPreview(),winner:0});
 const firstSix=JSON.stringify(day.rounds);
 await scheduler.saveLivePlayers();
 const firstWithMartin=scheduler.buildNextRoundPreview();
 assert.ok(firstWithMartin.teams.flat().includes('Martin'));
 assert.equal(firstWithMartin.eligiblePlayers.length,5);
 assert.equal(JSON.stringify(day.rounds),firstSix);
 day.rounds.push({...firstWithMartin,winner:0});
 day.pauseRequests=['Karl'];
 selection=names.filter(p=>p!=='Karl');
 await scheduler.saveLivePlayers();
 const next=scheduler.buildNextRoundPreview();
 assert.ok(!next.eligiblePlayers.includes('Karl'));
 assert.equal(day.pauseRequests.length,0);
 assert.equal(day.rounds[6].eligiblePlayers.length,5);
});
test('a late pause request overrides old previews and stays separate from bench rotation',async()=>{
 const day={id:1,players:names,rounds:decemberRounds().slice(0,5),pauseRequests:[]};
 const c=scheduleContext(day);
 const before=c.buildNextRoundPreview();
 assert.equal(before.rest[0],'Karl');
 day._nextRoundPreview=before;
 c.getMe=()=> 'Martin';
 await c.togglePersonalPause();
 await c.addAnotherGame(false);
 const made=day.rounds.at(-1);
 assert.equal(made.rest.join(','),'Martin');
 assert.equal(made.voluntaryRest.join(','),'Martin');
 assert.equal(day.pauseRequests.length,0);
 made.winner=0;
 const history=c.schedulingHistory(day);
 assert.ok(Math.abs(history.restDue.get('Martin'))<1e-9);
 assert.equal(history.streaks.get('Martin'),undefined);
 assert.ok(!history.lastRest.has('Martin'));
 assert.equal(c.buildNextRoundPreview().rest[0],'Karl');
});
test('skipped and open games are excluded at commit, and played pause games contribute matchups',()=>{
 const round=savedRound('Tim','Marco','Karl','Marcel',['Martin','Nina']);
 const parallel={teams:[['Martin'],['Nina']],winner:1,roundIndex:0};
 const day={players:[...names,'Nina'],rounds:[round,{...round,skipped:true},{...round,winner:null}],parallelGames:[
  parallel,{teams:[['Martin'],['Tim']],winner:null,roundIndex:2}
 ]};
 const c=scheduleContext(day);
 const history=c.schedulingHistory(day);
 assert.equal(history.matchups.get(c.matchupKey(round.teams)),1);
 assert.equal(history.matchups.get(c.matchupKey(parallel.teams)),1);
 assert.equal(history.opponents.get(c.pair('Martin','Nina')),1);
 assert.equal(history.opponents.get(c.pair('Martin','Tim')),undefined);
 assert.equal(c.schedulingHistory(day,true).matchups.get(c.matchupKey(round.teams)),2);
});

test('four players retain their three-layout cycle after a manual first round',()=>{
 const day={players:names.slice(0,4),rounds:[
  savedRound('Tim','Karl','Marco','Marcel',[],{manual:true})
 ]};
 const c=scheduleContext(day);
 const keys=[c.matchupKey(day.rounds[0].teams)];
 for(let i=0;i<5;i++){
  const r=c.buildNextRoundPreview();
  assert.equal(r.rest.length,0);
  keys.push(c.matchupKey(r.teams));
  day.rounds.push({...r,winner:0});
 }
 assert.equal(new Set(keys.slice(0,3)).size,3);
 assert.deepEqual(keys.slice(3),keys.slice(0,3));
});

test('editing an open manual lineup preserves its roster and honored pause',async()=>{
 const completed=decemberRounds()[0];
 const open={...decemberRounds()[1],winner:null,eligiblePlayers:[...names],voluntaryRest:['Tim']};
 const day={id:1,players:[...names,'Nina'],activePlayers:['Marco','Karl','Nina'],rounds:[completed,open]};
 const c=scheduleContext(day);
 load(c,'let manualEditingRound=','async function movePendingRound(');
 const selected={manualBlue1:'Marco',manualBlue2:'Marcel',manualRed1:'Martin',manualRed2:'Karl',manualRoundWinner:''};
 c.document.getElementById=id=>({value:selected[id]||'',open:false});
 c.cloneState=structuredClone;
 vm.runInContext('manualEditingRound=1',c);
 await c.saveManualRound();
 assert.equal(day.rounds[0],completed);
 assert.equal(day.rounds[1].rest.join(','),'Tim');
 assert.equal(day.rounds[1].voluntaryRest.join(','),'Tim');
 assert.equal(day.rounds[1].eligiblePlayers.join(','),names.join(','));
 vm.runInContext('manualEditingRound=null',c);
 selected.manualBlue2='';
 selected.manualRed1='Nina';
 selected.manualRed2='Karl';
 await c.saveManualRound();
 assert.equal(day.rounds[2].eligiblePlayers.join(','),'Marco,Karl,Nina');
 assert.equal(day.rounds[2].rest.length,0);
});
