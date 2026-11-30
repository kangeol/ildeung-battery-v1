import assert from 'node:assert/strict';
// Independent owner acceptance fixture, never imported by production runtime.
export const approvedNonAgmPrices={DF40AL:80000,DF60L:105000,DF60R:110000,DF80L:110000,DF80R:115000,DF90L:120000,DF90R:120000,DF100L:130000,DF100R:135000,DIN50L:95000,DIN60L:110000,DIN60HL:110000,DIN74:125000,DIN74L:125000,DIN74R:140000,DIN90:145000,DIN90L:145000,DIN100L:155000,'65-900':170000};
const previousNonAgmPrices={DF40AL:75000,DF60L:95000,DF60R:100000,DF80L:100000,DF80R:110000,DF90L:110000,DF90R:110000,DF100L:120000,DF100R:125000,DIN50L:90000,DIN60L:105000,DIN60HL:105000,DIN74:125000,DIN74L:125000,DIN74R:140000,DIN90:140000,DIN90L:140000,DIN100L:150000,'65-900':155000};
export function approvedNovemberPrices(before){
 for(const [code,value]of Object.entries(previousNonAgmPrices))assert.equal(before[code],value,`historical price ${code}`);
 return {...before,...approvedNonAgmPrices};
}
export function approvedNovemberCatalog(before){
 assert.equal(before.version,'owner-2026-09-22-product-v1');
 assert.equal(before.effectiveAt,'2026-09-22');
 return {...before,prices:approvedNovemberPrices(before.prices),version:'owner-2026-11-30-non-agm-v1',effectiveAt:'2026-11-30'};
}
