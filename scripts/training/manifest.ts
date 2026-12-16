import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validTrainingPoints } from '../../apps/server/listhammer.ts';
import { eligiblePairs, parseArmy, splitCorpus, trainingPack, type Example, type Pair, type Scenario } from './corpus.ts';
import { digest } from './journal.ts';

export async function writeManifest(folder:string, data:Example[], pairs:Pair[], used:Scenario[],
    baseline:string, candidate:string) {
  const dir=resolve(folder);
  await mkdir(dir,{recursive:true});
  const byId=new Map(data.map(x=>[x.source.id,x.roster]));
  const write=async (name:string,value:unknown) => {
    const path=resolve(dir,name+'.json');
    await writeFile(path,JSON.stringify(value),{flag:'wx'});
    return path;
  };
  const training=[await write('development',used.map(scenario=>({scenario})))];
  const scenarios=[];
  for(const [index,p] of pairs.entries()) {
    if(p.ids.some(id=>!byId.has(id))) throw Error('Нет ростера для назначения');
    const roster=await write('pair-'+index,p.ids.map(id=>({roster:byId.get(id)})));
    scenarios.push({roster,layout:p.scenario.layout});
  }
  return write('manifest',{baseline:resolve(baseline),candidate:resolve(candidate),training,scenarios});
}

// Explicitly diagnostic. Historical archives have no reliable tournament dates.
export async function archivedExamples(folder:string) {
  const data=new Map<string,Example>();
  for(const name of (await readdir(folder)).sort()) {
    if(!/^listhammer-[a-f0-9]{18}$/.test(name)) continue;
    const path=resolve(folder,name,'rosters.json');
    try {
      const [{roster:raw}]=JSON.parse(await readFile(path,'utf8'));
      const roster=parseArmy(raw);
      const points=roster.roster.reduce((sum,u)=>sum+(u.points??0),0);
      if(!validTrainingPoints(points)||!roster.armyFaction||!roster.detachments?.length||roster.dispositions?.length!==1) continue;
      const id=digest(name);
      data.set(id,{roster,source:{id,points,date:'archive',faction:roster.armyFaction}});
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error;
    }
  }
  return Array.from(data.values());
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const {layouts,missions}=await trainingPack();
  const data=await archivedExamples('test-results-ai-opponent');
  const pairs=eligiblePairs(data,layouts,missions);
  const split=splitCorpus(pairs,[]);
  console.log({armies:data.length,pairs:pairs.length,missing:split.missing});
  if(!split.ready) throw Error('Архивных сценариев для контрольного примера недостаточно');
  console.log(await writeManifest(process.argv[2],data,split.final,split.train.concat(split.validation).map(p=>p.scenario),
    'data/ai-policy.json','data/ai-policy.json'));
}
