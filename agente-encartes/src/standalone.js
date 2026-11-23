'use strict';
// Modo servidor (sem janela): `npm run server`. Útil para testes ou para rodar
// num computador sempre ligado. A captura usa leitura estática do HTML.
const path = require('path');
const { createServer } = require('./server');

const dataDir = process.env.AGENTE_DATA || path.join(__dirname, '..', 'data');
const port = Number(process.env.PORT) || 3210;
createServer({ dataDir, port }).then(({ port: p, store }) => {
  console.log(`Agente de Encartes em http://127.0.0.1:${p}  (dados: ${dataDir})`);
  const stop = () => {
    store.saveNow();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
});
