// O site precisa ser estático e funcionar em https://USUARIO.github.io/REPO/.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const C = require('../public/catalogo.js');
const E = require('../public/estado.js');

const PUBLICO = path.join(__dirname, '..', 'public');
const MAPAS = path.join(PUBLICO, 'maps');

function arquivosDe(pasta) {
  return fs.readdirSync(pasta, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? arquivosDe(path.join(pasta, d.name)) : [path.join(pasta, d.name)]);
}

test('mapas.json é válido e todo arquivo listado existe em public/maps', () => {
  const dados = JSON.parse(fs.readFileSync(path.join(MAPAS, 'mapas.json'), 'utf8'));
  assert.ok(Array.isArray(dados.mapas), 'mapas.json precisa ter { "mapas": [...] }');
  const validos = C.lerIndice(dados);
  assert.equal(validos.length, dados.mapas.length, 'há itens inválidos ou com id repetido em mapas.json');
  for (const [i, m] of validos.entries()) {
    assert.equal(m.arquivo, dados.mapas[i].arquivo || '', `arquivo recusado em ${m.id}`);
    if (m.arquivo) assert.ok(fs.existsSync(path.join(MAPAS, m.arquivo)), `falta public/maps/${m.arquivo}`);
  }
});

test('o índice público nunca cita a pasta privado', () => {
  for (const f of ['mapas.json', 'mapas.js']) {
    const texto = fs.readFileSync(path.join(MAPAS, f), 'utf8');
    assert.ok(!/privado/i.test(texto), `public/maps/${f} cita "privado"`);
  }
});

test('mapas.js é a cópia exata de mapas.json (rode "npm run mapas" depois de editar)', () => {
  const dados = JSON.parse(fs.readFileSync(path.join(MAPAS, 'mapas.json'), 'utf8'));
  const contexto = { self: {} };
  vm.runInNewContext(fs.readFileSync(path.join(MAPAS, 'mapas.js'), 'utf8'), contexto);
  assert.deepEqual(C.lerIndice(contexto.self.MAPAS_INDICES.publico), C.lerIndice(dados));
});

test('.gitignore deixa de fora as imagens privadas e node_modules', () => {
  const linhas = fs.readFileSync(path.join(__dirname, '..', '.gitignore'), 'utf8').split(/\r?\n/);
  assert.ok(linhas.includes('public/maps/privado/'));
  assert.ok(linhas.includes('node_modules/'));
});

test('nenhum script de public usa innerHTML ou parecidos', () => {
  for (const f of arquivosDe(PUBLICO).filter((f) => f.endsWith('.js') && !f.includes(path.sep + 'vendor' + path.sep) && !f.includes(path.sep + 'maps' + path.sep))) {
    const texto = fs.readFileSync(f, 'utf8');
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/.test(texto), `${path.relative(PUBLICO, f)} usa HTML cru`);
  }
});

test('public usa só caminhos relativos', () => {
  const absolutos = [
    /\b(?:src|href|action)\s*=\s*["']\/(?!\/)/i, // src="/x"
    /url\(\s*["']?\/(?!\/)/i,                    // url(/x)
    /(?:fetch|EventSource|open)\(\s*["'`]\//,    // fetch('/x')
    /["'`]\/api\//,                              // '/api/...'
  ];
  for (const f of arquivosDe(PUBLICO).filter((f) => /\.(html|css|js)$/.test(f))) {
    const texto = fs.readFileSync(f, 'utf8');
    for (const r of absolutos) assert.ok(!r.test(texto), `${path.relative(PUBLICO, f)} tem caminho absoluto: ${r}`);
  }
});

test('o workflow testa antes de publicar a pasta public', () => {
  const wf = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'pages.yml'), 'utf8');
  assert.match(wf, /npm test/);
  assert.match(wf, /needs:\s*testar/);
  assert.match(wf, /path:\s*public\b/);
});

test('PeerJS fica dentro do projeto, numa versão fixa e sem alterações', () => {
  const Sala = require('../public/sala.js');
  const arquivo = path.join(PUBLICO, Sala.SCRIPT_PEERJS);
  assert.ok(fs.existsSync(arquivo), `falta ${Sala.SCRIPT_PEERJS}`);
  const hash = require('node:crypto').createHash('sha256').update(fs.readFileSync(arquivo)).digest('hex');
  assert.equal(hash, '7604d8c31bec4f134b0d15c2d80b1d095ea18af005354f439f14291fcd7b4168');
  assert.ok(fs.readFileSync(path.join(PUBLICO, 'vendor', 'peerjs-LICENSE.txt'), 'utf8').includes('MIT'));
  assert.ok(!/unpkg|jsdelivr|cdnjs|<script[^>]+https?:/i.test(fs.readFileSync(path.join(PUBLICO, 'index.html'), 'utf8')), 'nada de script de CDN');
});

test('npm start serve o site estático e não deixa sair da pasta public', async () => {
  const servidor = require('../scripts/servir.js');
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  try {
    const pagina = await fetch(base + '/');
    assert.equal(pagina.status, 200);
    assert.match(await pagina.text(), /Projeto de fã, sem vínculo com a Behaviour Interactive/);
    assert.equal((await fetch(base + '/maps/mapas.json')).headers.get('content-type'), 'application/json; charset=utf-8');
    for (const ruim of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/api/sala/abc']) {
      assert.equal((await fetch(base + ruim)).status, 404, ruim);
    }
    assert.equal((await fetch(base + '/', { method: 'POST' })).status, 405);
  } finally { await new Promise((ok) => servidor.close(ok)); }
});

test('rodapé de fã no app e no editor', () => {
  for (const f of ['index.html', 'editor.html']) {
    assert.match(fs.readFileSync(path.join(PUBLICO, f), 'utf8'), /<footer>[\s\S]*Projeto de fã, sem vínculo com a Behaviour Interactive[\s\S]*<\/footer>/, f);
  }
});

test('visual: névoa atrás do conteúdo, parada com movimento reduzido, sem fontes baixadas', () => {
  const css = fs.readFileSync(path.join(PUBLICO, 'estilo.css'), 'utf8');
  assert.match(css, /\.nevoa \{[^}]*z-index: 0[^}]*pointer-events: none/);
  assert.match(css, /header, #aviso, main, footer \{ position: relative; z-index: 1; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.nevoa i[^}]*animation: none/);
  assert.ok(!/@font-face|@import|url\(\s*["']?https?:/i.test(css), 'nada de fonte ou arquivo de fora');
  const html = fs.readFileSync(path.join(PUBLICO, 'index.html'), 'utf8');
  for (const t of ['gen', 'totem', 'gancho', 'portao', 'killer']) assert.match(html, new RegExp(`<symbol id="i-${t}"`), `ícone ${t}`);
});

test('o que vai ser publicado não tem imagem fora do índice público', () => {
  const listadas = new Set(C.lerIndice(JSON.parse(fs.readFileSync(path.join(MAPAS, 'mapas.json'), 'utf8'))).map((m) => 'maps/' + m.arquivo));
  const privado = path.join(MAPAS, 'privado') + path.sep;
  for (const f of arquivosDe(PUBLICO).filter((f) => !f.startsWith(privado))) {
    const rel = path.relative(PUBLICO, f).split(path.sep).join('/');
    assert.ok(!/\.(woff2?|ttf|otf|eot)$/i.test(rel), `fonte em public: ${rel}`);
    if (/\.(png|jpe?g|webp|gif|avif|bmp|ico)$/i.test(rel)) assert.ok(listadas.has(rel), `imagem fora do índice público: ${rel}`);
  }
});

test('catálogo público: 46 mapas, Badham único e os mapas pedidos', () => {
  const l = C.lerIndice(JSON.parse(fs.readFileSync(path.join(MAPAS, 'mapas.json'), 'utf8')));
  assert.equal(l.length, 46);
  const porId = Object.fromEntries(l.map((m) => [m.id, m]));
  assert.deepEqual(l.filter((m) => /badham/i.test(m.nome)).map((m) => m.id), ['badham-preschool']);
  for (const [id, nome, reino] of [['trickster-s-delusion', "Trickster's Delusion", 'Sleepless District'], ['fallen-refuge', 'Fallen Refuge', 'Withered Isle'],
    ['freddy-fazbear-s-pizza', "Freddy Fazbear's Pizza", 'Withered Isle'], ['hartshorne-mall', 'Hartshorne Mall', 'The Subdivisions'],
    ['the-temple-of-purgation', 'The Temple of Purgation', 'Red Forest'], ['the-underground-complex', 'The Underground Complex', 'Hawkins National Laboratory']]) {
    assert.deepEqual(porId[id] && [porId[id].nome, porId[id].reino], [nome, reino], id);
  }
  assert.ok(!l.some((m) => m.nome === 'Temple of Purgation'));
  assert.equal(new Set(l.map((m) => C.normalizar(m.reino + m.nome + m.versao))).size, 46, 'cartão repetido');
});

// Só roda onde a pasta privado existe (no seu PC). No GitHub ela não existe.
const PRIVADO = path.join(MAPAS, 'privado', 'mapas.json');
test('o id de cada mapa é igual nos dois índices (a sala usa o id)', { skip: !fs.existsSync(PRIVADO) && 'sem índice privado aqui' }, () => {
  const pub = Object.fromEntries(C.lerIndice(JSON.parse(fs.readFileSync(path.join(MAPAS, 'mapas.json'), 'utf8'))).map((m) => [m.id, m]));
  for (const p of C.lerIndice(JSON.parse(fs.readFileSync(PRIVADO, 'utf8')), { privado: true })) {
    const m = pub[p.id];
    assert.ok(m, `"${p.id}" está no índice privado mas não no público`);
    assert.deepEqual([m.nome, m.reino, m.versao], [p.nome, p.reino, p.versao], `nome/reino/versão de ${p.id}`);
    if (!p.area) continue;
    // Com desenho próprio, a área da imagem privada fica em outrasAreas; sem desenho, vai para a área do público.
    if (m.arquivo) assert.ok((m.outrasAreas || []).some((o) => JSON.stringify(o) === JSON.stringify({ proporcao: p.proporcao, area: p.area })), `outrasAreas de ${p.id}`);
    else assert.deepEqual([m.area, m.proporcao], [p.area, p.proporcao], `área e proporção de ${p.id} no público`);
  }
});

test('cópias .bak ficam fora do git e do site publicado', () => {
  const linhas = fs.readFileSync(path.join(__dirname, '..', '.gitignore'), 'utf8').split(/\r?\n/);
  assert.ok(linhas.includes('*.bak'));
  const wf = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'pages.yml'), 'utf8');
  assert.match(wf, /find public -name '\*\.bak' -delete && rm -rf public\/maps\/privado/);
  assert.ok(wf.indexOf("-name '*.bak'") < wf.indexOf('upload-pages-artifact'));
});

const DESENHOS = path.join(MAPAS, 'desenhos');
test('desenhos: cada .webp está ligado ao seu mapa, com área, marcos, números e crédito', () => {
  const l = C.lerIndice(JSON.parse(fs.readFileSync(path.join(MAPAS, 'mapas.json'), 'utf8')));
  const webps = fs.readdirSync(DESENHOS).filter((f) => f.endsWith('.webp'));
  assert.equal(webps.length, 39);
  for (const f of fs.readdirSync(DESENHOS)) assert.ok(/\.webp$/.test(f) || f === 'dados.json' || f === 'centros.json', `arquivo inesperado em desenhos: ${f}`);
  for (const f of webps) {
    const m = l.find((x) => x.arquivo === 'desenhos/' + f);
    assert.ok(m, `desenho sem mapa: ${f}`);
    assert.equal(m.id + '.webp', f, 'mesmo id do nome do arquivo');
    assert.ok(m.area && m.proporcao && m.numeros && m.marcos && m.marcos.length, `dados do desenho ${m.id}`);
    assert.equal(Object.keys(m.centros || {}).length, 9, `centros de ${m.id}`);
    for (const [n, c] of Object.entries(m.centros)) if (c) assert.equal(E.numeroEm(c.x, c.y, m.giroBase / 90), Number(n), `centro ${n} de ${m.id} fica no próprio número (com o giroBase)`);
    assert.equal(typeof m.emRevisao, 'boolean');
    assert.equal(m.numerosNaImagem, false);
    assert.equal(m.autor, 'Desenho próprio. Posições baseadas nos mapas de Hens333, Lethia e diesermerlin');
    assert.equal(m.link, 'https://hens333.com/callouts/');
  }
  assert.equal(l.filter((m) => m.arquivo).length, 39, 'só os desenhos têm imagem no índice público');
});

test('dados.json e centros.json dos desenhos ficam fora do git e do site; só os .webp e o índice vão', () => {
  const linhas = fs.readFileSync(path.join(__dirname, '..', '.gitignore'), 'utf8').split(/\r?\n/);
  assert.ok(linhas.includes('public/maps/desenhos/dados.json') && linhas.includes('public/maps/desenhos/centros.json'));
  const wf = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'pages.yml'), 'utf8');
  assert.match(wf, /rm -rf public\/maps\/privado public\/maps\/desenhos\/dados\.json public\/maps\/desenhos\/centros\.json/);
  assert.ok(wf.indexOf('centros.json') < wf.indexOf('upload-pages-artifact'));
});

test('regra do grupo: o giroBase de cada mapa põe a shack em 7, 8 ou 9', () => {
  const l = C.lerIndice(JSON.parse(fs.readFileSync(path.join(MAPAS, 'mapas.json'), 'utf8')));
  const cima = [], meio = [], semShack = [];
  for (const m of l) {
    assert.equal(m.giroBase, C.regraGiroBase(m), `giroBase de ${m.id} segue a regra (rode npm run mapas)`);
    const ks = C.marcosDe(m);
    if (!ks.length) { assert.equal(m.giroBase, 0, `${m.id} sem marcos`); continue; }
    const shacks = ks.filter((k) => k.tipo === 'shack');
    if (!shacks.length) {
      semShack.push(m.id);
      for (const k of ks.filter((x) => x.tipo === 'main')) assert.ok(E.numeroEm(k.x, k.y, m.giroBase / 90) >= 7, `main de ${m.id} em cima`);
    } else if (C.ondeShack(m) === 'meio') {
      meio.push(m.id);
      assert.equal(m.giroBase, 0);
    } else {
      cima.push(m.id);
      for (const k of shacks) assert.ok(E.numeroEm(k.x, k.y, m.giroBase / 90) >= 7, `shack de ${m.id} em 7, 8 ou 9`);
    }
  }
  assert.equal(cima.length, 32);
  assert.deepEqual(meio.sort(), ['dead-dawg-saloon', 'dead-sands', 'groaning-storehouse', 'rotten-fields', 'wreckers-yard']);
  assert.deepEqual(semShack.sort(), ['lampkin-lane', 'nostromo-wreckage']);
});

test('o índice privado tem o mesmo giroBase do público', { skip: !fs.existsSync(PRIVADO) && 'sem índice privado aqui' }, () => {
  const pub = Object.fromEntries(C.lerIndice(JSON.parse(fs.readFileSync(path.join(MAPAS, 'mapas.json'), 'utf8'))).map((m) => [m.id, m]));
  const bruto = JSON.parse(fs.readFileSync(PRIVADO, 'utf8')).mapas;
  for (const p of bruto) {
    assert.ok('giroBase' in p, `giroBase gravado em ${p.id}`);
    assert.equal(p.giroBase, pub[p.id].giroBase, `giroBase de ${p.id}`);
  }
});
