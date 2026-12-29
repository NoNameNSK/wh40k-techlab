/** Plan-only additional prospective parents. No simulation, no game
 * outcomes read, no independent evaluation input. A separate corrected
 * runtime preflight and explicit authorization are required before games. */
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {canonicalJson,contentHash} from '../../apps/server/practice/simulator.ts';
import {createPracticeSplitManifest,writePracticeSplitManifest,type PracticeParentAssignment} from '../../apps/server/practice/learning.ts';
const src='.practice-artifacts/movement-confirmation-v1-run',out='.practice-artifacts/movement-confirmation-extra-v1-plan';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const source=await read(join(src,'plan.json'));
if(contentHash(source)!=='5f4eacd1016c2f09722e7fe30c5fe8baf455e2bf386f94aa3cd43818222e6ba0')throw Error('unexpected prospective plan source');
const ids=['movement-confirmation-v1-tyr-necron-destroyers','movement-confirmation-v1-ec-sm-armour-variant'];
const scenarios=ids.map(id=>{
 const found=source.scenarioRows.find((s:any)=>s.id===id);
 if(!found?.coverage?.supported)throw Error('source roster preflight missing '+id);return found;
});
const used=new Set([...source.assignments.map((a:any)=>a.seed),...source.comparison.seeds]);
const seeds=[1473017,1473041,1473067,1473091];
const branchSeeds=[1474003,1474033];
if([...seeds,...branchSeeds].some(s=>used.has(s))||new Set([...seeds,...branchSeeds]).size!==6)throw Error('seed overlap');
const specs=[
 {scenario:0,swap:false,actor:1,style1:'balanced',style2:'aggressive',seed:seeds[0],split:'train'},
 {scenario:1,swap:false,actor:2,style1:'shooting',style2:'assault',seed:seeds[1],split:'train'},
 {scenario:0,swap:true,actor:2,style1:'aggressive',style2:'balanced',seed:seeds[2],split:'validation'},
 {scenario:1,swap:true,actor:1,style1:'assault',style2:'shooting',seed:seeds[3],split:'validation'},
] as const;
const assignments=specs.map((s,i)=>({...s,style:'legacy',parentGameId:'movement-confirmation-extra-v1-parent-'+i,scenarioId:scenarios[s.scenario].id}));
const manifest=createPracticeSplitManifest(assignments.map(a=>({parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split} satisfies PracticeParentAssignment)));
const plan={version:'movement-confirmation-extra-v1',purpose:'additional four disclosed training-side parents; not replacements, no fitting/admission',status:'predeclared-not-preflighted-not-executed',
 originalPlanSha:contentHash(source),sourcePlanFileSha:await sha(join(src,'plan.json')),reservedMetadataSha:source.reservedMetadataSha,
 scenarios,assignments,splitSha:manifest.sha256,budgetMs:600,maxCommands:700,maxGameMs:180000,plannerSeed:source.plannerSeed,preflightSeed:1473001,
 preflightRequired:'Re-import exact roster kits/current GDC, verify detachment, coverage, same scenario key against current reserved metadata hashes, authority chooseDisposition/chooseLayout/rolloff/placement both swaps exact replay under corrected runtime. Any failure excludes, no replacement. Never adopt repaired incomplete previous parents as training labels.',
 comparison:{...source.comparison,seeds:branchSeeds,maxBranches:16},
 rule:'Fixed 2 train/2 validation new parent IDs, mirrored styles and seats. One fixed movement-vs-request opportunity per parent selected by same visible prospective selector, no outcomes or previous failures influence assignment. Two common fresh seeds, exact two-opponent turn end or actual terminal, no incomplete groups. Do not run until authorized after independent gate.'};
await mkdir(out,{recursive:true});
await writeFile(join(out,'declaration.json'),canonicalJson(plan)+'\n',{flag:'wx'});
writePracticeSplitManifest(join(out,'split.json'),manifest);
console.log(JSON.stringify({declarationSha:contentHash(plan),splitSha:manifest.sha256,assignments,scenarioKeys:scenarios.map(s=>s.scenarioKey),executedGames:0,preflighted:0}));
