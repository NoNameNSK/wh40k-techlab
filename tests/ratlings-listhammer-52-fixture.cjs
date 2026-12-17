const fixture = (mode = 'mixed') => {
  const unit = (name, points, gear) => name+' ('+points+' Points)\n'+gear.map(x=>'• '+x).join('\n')+'\n\n';
  const baneblade = unit('Baneblade',415,['1x Baneblade cannon','1x Coaxial autocannon','1x Demolisher cannon',
    '1x Twin heavy bolter','1x Armoured tracks','1x Heavy stubber']);
  const listText='Astra Militarum\n\nCHARACTERS\n\n'+
    unit('Lord Solar Leontus',120,['Warlord','1x Sol’s Righteous Gaze','1x Konstantin’s hooves','1x Conquest'])+
    unit('Cadian Castellan',55,['1x Laspistol','1x Chainsword'])+'OTHER DATASHEETS\n\n'+baneblade.repeat(3)+
    unit('Stormsword',430,['1x Stormsword siege cannon','1x Twin heavy bolter','1x Armoured tracks'])+
    'Ratlings (100 Points)\n• 10x Ratling Sniper\n◦ 10x Close combat weapon\n◦ 1x Ratling Battlemutt\n'+
    (mode==='ambiguous'?'◦ 1x Demolition Gear\n':'')+'◦ 9x Sniper rifle\n◦ 1x Tankstopper rifle\n';
  return {listUid:'ratlings-frozen-browser-52',eventUid:'frozen-test-only',faction:'Astra Militarum',
    detachment:'Abhuman Auxiliaries',disposition:'Take and Hold',startDate:new Date().toISOString().slice(0,10),listText};
};
module.exports = fixture;
if(process.env.QA_RATLINGS_INPUT){
  const fetchActual=globalThis.fetch;
  globalThis.fetch=(input, options)=>{
    const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
    if(url.origin==='https://listhammer.info'&&url.pathname==='/api/recentLists'){
      return Promise.resolve(Response.json({result:url.searchParams.get('faction')==='Astra Militarum'?
        [fixture(process.env.QA_RATLINGS_INPUT)]:[]}));
    }
    return fetchActual(input,options);
  };
}
