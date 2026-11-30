import {approvedNovemberCatalog,approvedNovemberPrices} from './lib/owner-non-agm-20261130.js';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';
import {conversationTurn,createConversationState} from '../js/smart-consult-conversation.js';
import {authoritativeBrands} from '../js/smart-consult-brand-query.js';
import {batteryAliasLedger,batteryPrice,priceDescription} from '../js/smart-consult-prices.js';
import {encodeSession,decodeSession} from '../js/smart-consult-session.js';
import {approvedDin74rPrices} from './lib/din74r-approved-price-delta.js';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),catalog=read('data/battery-prices.json'),policy=read('data/consult-service-policy.json'),rows=read('data/manufacturers.json').flatMap(m=>read('data/'+m.file).map(r=>({...r,manufacturerId:m.id,manufacturerName:m.name}))),areas=read('seo-data/smart-consult-location-index.json').localities;
const before=JSON.parse(execFileSync('git',['show','14deabe851b137eb2682a77512f98aa8b2805168:data/battery-prices.json'],{encoding:'utf8'}));
const expectedPrices=approvedNovemberPrices(approvedDin74rPrices(before.prices));
assert.deepEqual(catalog,approvedNovemberCatalog({...before,prices:approvedDin74rPrices(before.prices),nonAgmBrandPolicy:{brand:'DELKOR',scope:'canonical_non_agm',authority:'Owner: ILDEUNG_AI_CONSULT_OWNER_NON_AGM_DELKOR_BRAND_POLICY_V1'}}));
const names=['NON_AGM_BRAND_CONFIRMATION_FALLBACK_REMAINING','NON_AGM_BRAND_WRONG','AGM_BRAND_SUPPORT_CHANGED','VARTA_UNSUPPORTED_BRAND_FALSE_SUPPORTED','VARTA_UNSUPPORTED_PRICE_FABRICATED','UNSUPPORTED_BRAND_FABRICATED','BRAND_QUERY_SPEC_LOST','BRAND_QUERY_ALIAS_LOST','BRAND_PRICE_MULTI_INTENT_LOST','BRAND_SESSION_CONTEXT_LOST','AMBIGUOUS_ALIAS_BRAND_AUTOCONFIRM','CANONICAL_PRICE_WRONG'];
const gates=Object.fromEntries(names.map(n=>[n,0])),checks=Object.fromEntries(names.map(n=>[n,0])),evidence=[];
const check=(n,ok)=>{checks[n]++;if(!ok)gates[n]++;};
const turn=(q,state=createConversationState())=>{const o=conversationTurn(state,q,rows,areas,catalog,policy);evidence.push({q,messages:o.messages,state:o.state,chips:o.chips});return o;};
for(const code of Object.keys(catalog.prices)){
 const agm=code.startsWith('AGM'),brands=agm?['DELKOR',...(Object.hasOwn(before.brands.VARTA.prices,code)?['VARTA']:[])]:['DELKOR'];
 check(agm?'AGM_BRAND_SUPPORT_CHANGED':'NON_AGM_BRAND_WRONG',JSON.stringify(authoritativeBrands(code,catalog))===JSON.stringify(brands));
 for(const q of [code+' 어디 브랜드예요?',code+'은 어디꺼예요?',code+' 브랜드랑 가격 알려줘']){const o=turn(q),s=o.messages.join(' ');check('BRAND_QUERY_SPEC_LOST',o.state.quotedSpec===code);if(!agm){check('NON_AGM_BRAND_WRONG',s.includes(code+' 규격은 델코 제품'));check('NON_AGM_BRAND_CONFIRMATION_FALLBACK_REMAINING',!/브랜드.*확인/.test(s));}if(q.includes('가격'))for(const brand of brands){check('BRAND_PRICE_MULTI_INTENT_LOST',o.messages.includes(priceDescription(code,catalog,brand)));check('CANONICAL_PRICE_WRONG',batteryPrice(code,catalog,brand).amount===(brand==='VARTA'?before.brands.VARTA.prices[code]:expectedPrices[code]));}}
 const quoted=turn(code+' 가격은?').state,follow=turn('브랜드는?',quoted);check('BRAND_SESSION_CONTEXT_LOST',follow.state.quotedSpec===code&&JSON.stringify(decodeSession(encodeSession(follow.state,[])).state)===JSON.stringify(follow.state));
 if(!brands.includes('VARTA')){const o=turn(code+' 바르타 브랜드랑 가격 알려줘'),s=o.messages.join(' ');check('VARTA_UNSUPPORTED_BRAND_FALSE_SUPPORTED',/판매 지원 규격이 아닙니다/.test(s));check('VARTA_UNSUPPORTED_PRICE_FABRICATED',!/바르타 기준 교체 가격/.test(s)&&!/[0-9]+(?:만|천)원/.test(s));}
}
for(const [alias,codes]of batteryAliasLedger(catalog))for(const suffix of [' 브랜드는?','은 브랜드랑 가격 알려줘']){const o=turn(alias+suffix);if(codes.length===1)check('BRAND_QUERY_ALIAS_LOST',o.state.quotedSpec===codes[0]);else check('AMBIGUOUS_ALIAS_BRAND_AUTOCONFIRM',!o.state.quotedSpec&&!o.state.confirmedBattery&&o.chips.length===codes.length);}
for(const code of ['DF999L','DIN999L','AGM999','BOGUS123','CUSTOMER_UNKNOWN']){check('UNSUPPORTED_BRAND_FABRICATED',authoritativeBrands(code,catalog).length===0);if(/^(DF|DIN|AGM)/.test(code)){const o=turn(code+' 브랜드랑 가격 알려줘');check('UNSUPPORTED_BRAND_FABRICATED',!o.state.quotedSpec&&!/규격은 델코 제품|만원/.test(o.messages.join(' ')));}}
for(const state of [createConversationState(),turn('AGM70').state]){const o=turn('일반 배터리 브랜드 뭐 써요?',state);check('NON_AGM_BRAND_WRONG',o.messages.join(' ').includes('모두 델코 제품입니다.'));}
for(const [q,code]of [['40AL은 어디 브랜드예요?','DF40AL'],['80L은 무슨 브랜드예요?','DF80L'],['DIN74L은 어디꺼예요?','DIN74L'],['65-900은 어느 브랜드예요?','65-900']]){const o=turn(q);check('BRAND_QUERY_ALIAS_LOST',o.state.quotedSpec===code);check('NON_AGM_BRAND_WRONG',o.messages.join(' ').includes(code+' 규격은 델코 제품'));}
{const o=turn('60');check('AMBIGUOUS_ALIAS_BRAND_AUTOCONFIRM',!o.state.quotedSpec&&!o.state.confirmedBattery&&o.chips.length>1);}
const aliases=batteryAliasLedger(catalog),ledger=Object.keys(catalog.prices).map(code=>({canonicalSpec:code,type:code.startsWith('AGM')?'AGM':'NON_AGM',authorizedBrands:authoritativeBrands(code,catalog),ownerPolicySource:code.startsWith('AGM')?'data/battery-prices.json brands':'data/battery-prices.json nonAgmBrandPolicy',canonicalPrice:catalog.prices[code],safeAliases:[...aliases].filter(([a,cs])=>cs.length===1&&cs[0]===code).map(([a])=>a),vartaSupported:Object.hasOwn(catalog.brands.VARTA.prices,code)}));
const result={count:evidence.length,canonicalCount:ledger.length,agmCount:ledger.filter(r=>r.type==='AGM').length,nonAgmCount:ledger.filter(r=>r.type==='NON_AGM').length,gates,checks,ledger,evidence};
const dir=path.join(os.tmpdir(),'non-agm-owner-policy');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'focused.json'),JSON.stringify(result,null,2));
for(const n of names){assert.ok(checks[n]>0,n);assert.equal(gates[n],0,n);}console.log({...result,ledger:undefined,evidence:undefined});
