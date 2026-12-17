import { audit } from './archive.ts';
const [home,file]=process.argv.slice(2);
if(!home||!file) throw Error('Укажите каталог обучения и файл отчёта');
await audit(home,file);
