import { createServer } from 'node:http';

const model = (name) => ({
  edition: '11e',
  order: ['unit'],
  armyData: {
    unit: {
      name: 'Патруль', keywords: ['INFANTRY'],
      models: { models: { member: { name, number: 1, profileID: 'Patrol profile',
        base: { shape: 'round', w: 32, h: 32 } } }, totalNumberOfModels: 1 },
      modelProfiles: { 'Patrol profile': { m: '6"', w: '2', oc: '1' } },
    },
  },
});

createServer((request, reply) => {
  const url = new URL(request.url, 'http://localhost');
  const name = { '11aa0001': 'Разведчик', '11aa0002': 'Страж' }[url.searchParams.get('id')];
  if (url.pathname !== '/get_army_by_id' || typeof name !== 'string') {
    reply.writeHead(404).end();
    return;
  }
  reply.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(model(name)));
}).listen(4189, '127.0.0.1');
