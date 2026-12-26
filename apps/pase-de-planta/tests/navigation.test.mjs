import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPageNavigation} from '../src/navigation.js';
function surface(beforeTraverse){
 const events=new EventTarget(),entries=[null],renders=[];let index=0,allowed=true;
 const history={get state(){return entries[index]},replaceState(s){entries[index]=structuredClone(s)},pushState(s){entries.splice(index+1);entries.push(structuredClone(s));index++},
 back(){if(index){index--;events.dispatchEvent(new Event('popstate'))}},forward(){if(index+1<entries.length){index++;events.dispatchEvent(new Event('popstate'))}}};
 let nav;nav=createPageNavigation({history,events,beforeTraverse,url:()=> 'https://www.ictusgps.com/www/pase-de-planta/',canNavigate:()=>allowed,
 renderMap:()=>{renders.push('map');nav.rendered('map')},renderStatistics:()=>{renders.push('statistics');nav.rendered('statistics')}});
 return{history,entries,renders,nav,revoke:()=>{allowed=false}};
}
test('native Back returns to map; Forward restores statistics without duplicate refresh entries',()=>{
 const s=surface();s.nav.rendered('map');s.nav.rendered('statistics');s.nav.rendered('statistics');
 assert.equal(s.entries.length,2);s.history.back();assert.equal(s.renders.at(-1),'map');
 assert.equal(s.entries.length,2);s.history.forward();assert.equal(s.renders.at(-1),'statistics');assert.equal(s.entries.length,2);
 s.nav.backToMap();assert.equal(s.renders.at(-1),'map');s.nav.rendered('statistics');assert.equal(s.entries.length,2);
});
test('reloading an existing statistics history entry restores it without pushing another entry',()=>{
 const s=surface();s.nav.rendered('statistics');s.nav.restore();assert.equal(s.renders.at(-1),'statistics');assert.equal(s.entries.length,2);
});
test('history cannot restore protected views after logout or loss of privacy acceptance',()=>{
 const s=surface();s.nav.rendered('statistics');s.revoke();s.history.back();s.history.forward();s.nav.restore();s.nav.backToMap();assert.deepEqual(s.renders,[]);
});
test('a statistics case consumes one Back or Close without rerendering the list',()=>{
 const s=surface();s.nav.rendered('statistics');
 let visits=0;
 for (const action of ['back','close','back']) {
   assert.equal(s.nav.openStatisticsCase(()=>visits++),true);
   assert.equal(s.nav.openStatisticsCase(()=>assert.fail()),false);
   assert.equal(s.entries.length,3);
   assert.deepEqual(s.history.state.paseDePlanta,{view:'statistics',caseOpen:true});
   if(action==='back') s.history.back(); else s.nav.closeStatisticsCase();
   assert.deepEqual(s.history.state.paseDePlanta,{view:'statistics'});
   assert.deepEqual(s.renders,[]);
 }
 assert.equal(visits,3);
 s.history.back();assert.deepEqual(s.renders,['map']);
});
test('a stale history marker never opens a patient, including after logout',()=>{
 const s=surface();s.nav.rendered('statistics');
 s.nav.openStatisticsCase(()=>{});s.history.back();s.history.forward();
 assert.deepEqual(s.history.state.paseDePlanta,{view:'statistics'});
 s.nav.openStatisticsCase(()=>assert.fail());s.nav.rendered('map');s.revoke();
 s.history.back();assert.equal(s.nav.openStatisticsCase(()=>{}),false);
});
test('indicator, case and browser Back use distinct anonymous entries',()=>{
 const s=surface(),returned=[];
 s.nav.rendered('statistics');
 assert.ok(s.nav.openStatisticsList(()=>returned.push('indicator')));
 assert.ok(s.nav.openStatisticsCase(()=>returned.push('list')));
 assert.deepEqual(s.entries.slice(2).map(e=>e.paseDePlanta),[
  {view:'statistics',listOpen:true},{view:'statistics',caseOpen:true}
 ]);
 s.history.back();assert.deepEqual(returned,['list']);
 s.nav.closeStatisticsCase();assert.deepEqual(returned,['list','indicator']);
 assert.deepEqual(s.renders,[]);
 s.history.forward();assert.deepEqual(s.history.state.paseDePlanta,{view:'statistics'});
 assert.deepEqual(returned,['list','indicator']);
});

test('cancelled Back and Forward keep the editor and navigation history intact',()=>{
 let proceed=false,returned=0;
 const s=surface((go,undo)=>proceed ? go() : undo());
 s.nav.rendered('statistics');
 s.nav.openStatisticsList(()=>returned++);
 s.nav.openStatisticsCase(()=>returned++);
 s.history.back();
 assert.ok(s.history.state.paseDePlanta.caseOpen);
 assert.equal(returned,0);
 proceed=true;s.history.back();
 assert.equal(returned,1);
 assert.ok(s.history.state.paseDePlanta.listOpen);
 s.history.back();s.history.back();
 assert.equal(returned,2);
 assert.deepEqual(s.renders,['map']);
 proceed=false;s.history.forward();
 assert.equal(s.history.state.paseDePlanta.view,'map');
 assert.deepEqual(s.renders,['map']);
 assert.equal(s.entries.length,4);
});
