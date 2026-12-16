import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [home,role]=process.argv.slice(2);
if(!home||!['trainer','server'].includes(role)) throw Error('Expected home and role');
const keys=generateKeyPairSync('ed25519');
writeFileSync(join(home,role+'.key'),keys.privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600,flag:'wx'});
writeFileSync(join(home,role+'.pub'),keys.publicKey.export({format:'pem',type:'spki'}),{flag:'wx'});
