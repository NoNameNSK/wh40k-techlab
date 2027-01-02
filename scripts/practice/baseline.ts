import {mkdir,writeFile} from 'node:fs/promises';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {runPracticeGame} from '../../apps/server/practice/runner.ts';
import {replayTape} from '../../apps/server/practice/simulator.ts';
import {Database} from '../../apps/server/database.ts';
import {verifyRoomTape} from './verify-room.ts';

const args=process.argv.slice(2),seedArg=args.indexOf('--seed');
const seed=seedArg>=0?Number(args[seedArg+1]):19;
if(!Number.isSafeInteger(seed))throw Error('Invalid seed');
const swap=args.includes('--swap');
const scenario=await loadPracticeScenario();
const result=await runPracticeGame(scenario,{seed,swap,maxGameMs:300000,maxCommands:1500});
const proof=await replayTape(scenario.config,result.tape);
const report={seed,swap,finished:result.finished,failure:result.failure,illegal:result.illegal,
  scoreboard:result.state.scores,firstPlayer:result.state.firstPlayer,metrics:result.metrics,replay:proof.ok?{ok:true,steps:proof.steps}:proof};
let roomProof:unknown;
if(args.includes('--verify-room')){
 const connectionString=process.env.PRACTICE_TEST_DATABASE;
 if(!connectionString||!/^postgres(?:ql)?:\/\/[^@]+@127\.0\.0\.1:56673\//.test(connectionString))throw Error('Set PRACTICE_TEST_DATABASE to isolated loopback:56673 only');
 const schema='practice_'+randomUUID().replaceAll('-',''),pool=new pg.Pool({connectionString,options:'-c search_path='+schema});
 try{await pool.query('CREATE SCHEMA '+schema);const db=new Database(scenario.config.withMovementTraits,pool);await db.migrate();roomProof=await verifyRoomTape(db,scenario.config,result.tape);}
 finally{await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await pool.end();}
}
await mkdir('.practice-artifacts',{recursive:true});
await writeFile('.practice-artifacts/baseline-'+seed+(swap?'-swap':'')+'.json',JSON.stringify({report,roomProof,tape:result.tape,decisions:result.decisions}));
console.log(JSON.stringify({...report,roomProof},null,2));
if(!result.finished||result.illegal||!proof.ok||(roomProof&&!(roomProof as {ok:boolean}).ok))process.exitCode=1;
