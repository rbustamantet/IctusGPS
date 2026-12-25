import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPageNavigation} from '../src/navigation.js';
function surface(){
 const events=new EventTarget(),entries=[null],renders=[];let index=0,allowed=true;
 const history={get state(){return entries[index]},replaceState(s){entries[index]=structuredClone(s)},pushState(s){entries.splice(index+1);entries.push(structuredClone(s));index++},
 back(){if(index){index--;events.dispatchEvent(new Event('popstate'))}},forward(){if(index+1<entries.length){index++;events.dispatchEvent(new Event('popstate'))}}};
 let nav;nav=createPageNavigation({history,events,url:()=> 'https://www.ictusgps.com/www/pase-de-planta/',canNavigate:()=>allowed,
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
