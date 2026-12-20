// Abre o site localmente, só com arquivos estáticos (igual ao GitHub Pages). Sem dependências.
// Uso: npm start            -> só neste PC
//      npm run rede         -> também para celulares na mesma rede (Wi-Fi)
// A sala não precisa deste servidor: ela usa PeerJS direto entre os navegadores.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const PUBLICO = path.join(__dirname, '..', 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
};

const servidor = http.createServer((req, res) => {
  const nao = (s, t) => { res.writeHead(s, { 'Content-Type': MIME['.txt'] }); res.end(t); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return nao(405, 'método inválido');
  let rota;
  try { rota = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return nao(400, 'endereço inválido'); }
  const alvo = path.resolve(PUBLICO, '.' + (rota.endsWith('/') ? rota + 'index.html' : rota));
  const tipo = MIME[path.extname(alvo).toLowerCase()];
  if (!alvo.startsWith(PUBLICO + path.sep) || !tipo) return nao(404, 'não encontrado');
  fs.readFile(alvo, (e, dados) => {
    if (e) return nao(404, 'não encontrado');
    res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : dados);
  });
});

if (require.main === module) {
  const porta = Number(process.env.PORT) || 3000;
  const rede = process.argv.includes('--rede');
  servidor.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `A porta ${porta} já está em uso.` : e.message);
    process.exit(1);
  });
  servidor.listen(porta, rede ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`Neste PC:  http://localhost:${porta}`);
    if (rede) {
      for (const i of Object.values(os.networkInterfaces()).flat()) {
        if (i.family === 'IPv4' && !i.internal) console.log(`Na rede:   http://${i.address}:${porta}`);
      }
    }
  });
}
module.exports = servidor;
