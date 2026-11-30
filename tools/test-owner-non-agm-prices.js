import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {approvedNovemberCatalog,approvedNonAgmPrices} from './lib/owner-non-agm-20261130.js';
import {batteryPrice,formatWon} from '../js/smart-consult-prices.js';
import {conversationTurn,createConversationState} from '../js/smart-consult-conversation.js';
const baseline='b30b9ce64fa3ee650f2c2bd991cc9d5c3e14d8f1';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const old=p=>execFileSync('git',['show',`${baseline}:${p}`],{maxBuffer:20e6});
const before=JSON.parse(old('data/battery-prices.json')),catalog=read('data/battery-prices.json');
const expected=approvedNovemberCatalog(before);
assert.deepEqual(catalog,expected);
assert.equal(Object.keys(catalog.prices).length,26);
assert.equal(Object.keys(approvedNonAgmPrices).length,19);
assert.equal(Object.keys(catalog.prices).filter(k=>catalog.prices[k]!==before.prices[k]).length,16);
assert.deepEqual(catalog.brands,before.brands);
for(const [code,price]of Object.entries(before.prices))if(code.startsWith('AGM'))assert.equal(catalog.prices[code],price);
const makers=read('data/manufacturers.json');
for(const m of makers)for(const p of [`data/${m.file}`,`master-db/${m.id}.xlsx`]){
 if(fs.existsSync(p)){
  const current=fs.readFileSync(p),previous=old(p);
  assert.deepEqual(p.endsWith('.json')?current.toString().replace(/\r\n/g,'\n'):current,p.endsWith('.json')?previous.toString().replace(/\r\n/g,'\n'):previous,`${p} unchanged (Git EOL normalization only)`);
 }
}
const rows=makers.flatMap(m=>read('data/'+m.file).map(r=>({...r,manufacturerId:m.id,manufacturerName:m.name})));
const areas=read('seo-data/smart-consult-location-index.json').localities,policy=read('data/consult-service-policy.json');
const turn=(q,state=createConversationState())=>conversationTurn(state,q,rows,areas,catalog,policy);
const vehicle=turn('BMW 5시리즈 2014년식').state;
let queries=0;
for(const [code,amount]of Object.entries(catalog.prices))for(const state of [createConversationState(),vehicle])for(const suffix of [' 얼마예요?',' 교체가격',' 가격',' 갸격']){
 const out=turn(code+suffix,state);
 assert.equal(out.state.quotedSpec,code);
 assert.ok(out.messages.join(' ').includes(formatWon(amount)),code+suffix);
 assert.equal(out.state.selectedVehicleKey,state.selectedVehicleKey);
 assert.equal(batteryPrice(code,catalog).amount,amount);queries++;
}
for(const [code,amount]of Object.entries(catalog.brands.VARTA.prices)){
 const out=turn('바르타 '+code+' 가격');assert.ok(out.messages.join(' ').includes(formatWon(amount)));queries++;
}
let rejected=0;
for(const code of Object.keys(catalog.prices)){const bad=structuredClone(catalog);bad.prices[code]++;assert.throws(()=>assert.deepEqual(bad,expected));rejected++;}
for(const code of Object.keys(catalog.brands.VARTA.prices)){const bad=structuredClone(catalog);bad.brands.VARTA.prices[code]++;assert.throws(()=>assert.deepEqual(bad,expected));rejected++;}
for(const key of ['aliases','brands','currency','nonAgmBrandPolicy','version','effectiveAt']){const bad=structuredClone(catalog);bad[key]=null;assert.throws(()=>assert.deepEqual(bad,expected));rejected++;}
assert.doesNotMatch(turn('AGM999 가격').messages.join(' '),/\d+(?:만|천)?원/);
console.log({status:'PASS',nonAgm:19,changed:16,unchanged:3,agm:7,varta:4,queries,rejected,fitment:'Git-content-identical'});
