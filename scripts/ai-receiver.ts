import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { receiver } from '../apps/server/ai-channel.ts';
import { Database } from '../apps/server/database.ts';
import { aiEvaluationVersion } from '../apps/server/ai-evaluation-version.ts';
const home=process.argv[2];
const db=new Database();
if(!home||!process.env.DATABASE_URL) throw Error('Missing receiver configuration');
if((await db.registry.status()).rules!==(await aiEvaluationVersion()).rulesFingerprint) throw Error('Incompatible game server');
receiver(db.registry,{privateKey:join(home,'server.key'),peerKey:join(home,'trainer.pub')},
  {key:readFileSync(join(home,'tls.key')),cert:readFileSync(join(home,'tls.crt'))})
  .listen(Number(process.env.TRAINING_PORT??8443),process.env.TRAINING_HOST??'127.0.0.1');
