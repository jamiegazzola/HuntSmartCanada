const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const rows=JSON.parse(fs.readFileSync('draws.json','utf8'));
assert(rows.length&&rows.some(r=>r.prior_changed_class_result));
for(const name of ['bc-draws.js','site/bc-draws.js'].filter(n=>fs.existsSync(n))){
 const src=fs.readFileSync(name,'utf8');
 const api=vm.runInNewContext(src.slice(src.indexOf('const BC_ACTUAL_ODDS_YEAR'),src.indexOf('function bcActualResultFields'))+'\n;({bcHuntPresentation,getBCDrawOdds,bcMatchesMinOdds,bcBestObservedOdds,bcFormatDrawOdds})');
 const totals={};
 for(const r of rows){
   const p=api.bcHuntPresentation(r),o=api.getBCDrawOdds(r),prior=r.prior_changed_class_result;
   assert(!/NaN|undefined|Not reported/.test(p.title+p.sub+p.note+p.missingHarvest));
   if(prior){
    assert.equal(o.pct,null);assert(!api.bcMatchesMinOdds(r,1));assert.equal(api.bcBestObservedOdds([r]),null);
    assert.equal(p.title,prior.first_choice_applicants?api.bcFormatDrawOdds(prior.first_choice_winners*100/prior.first_choice_applicants)+'*':'—');
    assert(p.note.includes(prior.licence_description));assert(p.sub.includes(prior.first_choice_applicants?'prior class':'No first-choice'));
   }else if(r.is_new)assert.equal(p.title,'NEW HUNT');
   else assert.equal(p.title,api.bcFormatDrawOdds(o.pct));
   const group=prior?(p.priorClass?'prior rate':'no applicants'):p.state;totals[group]=(totals[group]||0)+1;
 }
 console.log(name,rows.length,totals)
}
