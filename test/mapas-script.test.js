// Testa "npm run mapas" numa pasta temporária (nunca mexe em public/maps de verdade).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'mapas.js');
const rodar = (pasta) => execFileSync(process.execPath, [SCRIPT, '--pasta', pasta], { encoding: 'utf8' });
const ler = (f) => JSON.parse(fs.readFileSync(f, 'utf8')).mapas;
const Catalogo = require('../public/catalogo.js');
function criar(pasta, rel) {
  fs.mkdirSync(path.dirname(path.join(pasta, rel)), { recursive: true });
  fs.writeFileSync(path.join(pasta, rel), 'img');
}

test('npm run mapas preenche os dois índices sem apagar edições', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'dbdmapas-'));
  try {
    fs.writeFileSync(path.join(pasta, 'mapas.json'), JSON.stringify({ mapas: [
      { id: 'rotten-fields', nome: 'Rotten Fields', reino: 'Coldwind Farm' },
      { id: 'the-thompson-house', nome: 'The Thompson House', reino: 'Coldwind Farm' },
    ] }));
    criar(pasta, 'rotten-fields.png');
    criar(pasta, 'Ciclano/Reino Novo/Mapa Novo.webp');
    criar(pasta, 'privado/Fulano/Coldwind Farm/Thompson House.jpg');
    rodar(pasta);

    let pub = ler(path.join(pasta, 'mapas.json'));
    let priv = ler(path.join(pasta, 'privado', 'mapas.json'));
    assert.equal(pub.find((m) => m.id === 'rotten-fields').arquivo, 'rotten-fields.png');
    const novo = pub.find((m) => m.id === 'mapa-novo');
    assert.deepEqual([novo.reino, novo.autor, novo.arquivo], ['Reino Novo', 'Ciclano', 'Ciclano/Reino Novo/Mapa Novo.webp']);
    assert.deepEqual(priv.map((m) => [m.id, m.autor, m.arquivo]), [['the-thompson-house', 'Fulano', 'privado/Fulano/Coldwind Farm/Thompson House.jpg']]);
    assert.ok(!/privado/i.test(fs.readFileSync(path.join(pasta, 'mapas.json'), 'utf8')));
    assert.ok(fs.existsSync(path.join(pasta, 'mapas.js')) && fs.existsSync(path.join(pasta, 'privado', 'mapas.js')));

    // Rodar de novo não muda nada.
    const antes = [fs.readFileSync(path.join(pasta, 'mapas.json'), 'utf8'), fs.readFileSync(path.join(pasta, 'privado', 'mapas.json'), 'utf8')];
    rodar(pasta);
    assert.deepEqual([fs.readFileSync(path.join(pasta, 'mapas.json'), 'utf8'), fs.readFileSync(path.join(pasta, 'privado', 'mapas.json'), 'utf8')], antes);

    // Edições à mão ficam.
    priv[0].link = 'https://exemplo.com/autor';
    priv[0].shack = { x: .2, y: .3 };
    fs.writeFileSync(path.join(pasta, 'privado', 'mapas.json'), JSON.stringify({ mapas: priv }));
    pub.find((m) => m.id === 'mapa-novo').nome = 'Nome Que Eu Escolhi';
    fs.writeFileSync(path.join(pasta, 'mapas.json'), JSON.stringify({ mapas: pub }));
    rodar(pasta);
    assert.equal(ler(path.join(pasta, 'mapas.json')).find((m) => m.id === 'mapa-novo').nome, 'Nome Que Eu Escolhi');
    assert.equal(ler(path.join(pasta, 'privado', 'mapas.json'))[0].link, 'https://exemplo.com/autor');

    // Autor autorizou: mover a imagem para public/maps basta. Autor, link e posições vão junto.
    fs.renameSync(path.join(pasta, 'privado/Fulano/Coldwind Farm/Thompson House.jpg'), path.join(pasta, 'Thompson House.jpg'));
    rodar(pasta);
    pub = ler(path.join(pasta, 'mapas.json'));
    priv = ler(path.join(pasta, 'privado', 'mapas.json'));
    const casa = pub.find((m) => m.id === 'the-thompson-house');
    assert.deepEqual([casa.arquivo, casa.autor, casa.link, casa.shack], ['Thompson House.jpg', 'Fulano', 'https://exemplo.com/autor', { x: .2, y: .3 }]);
    assert.equal(priv.length, 0);

    // Imagem apagada: o mapa continua no índice, só sem arquivo.
    fs.rmSync(path.join(pasta, 'rotten-fields.png'));
    rodar(pasta);
    assert.equal(ler(path.join(pasta, 'mapas.json')).find((m) => m.id === 'rotten-fields').arquivo, '');
  } finally { fs.rmSync(pasta, { recursive: true, force: true }); }
});

test('sem a pasta privado, o script não cria índice privado', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'dbdmapas-'));
  try {
    rodar(pasta);
    assert.deepEqual(ler(path.join(pasta, 'mapas.json')), []);
    assert.ok(!fs.existsSync(path.join(pasta, 'privado')));
  } finally { fs.rmSync(pasta, { recursive: true, force: true }); }
});

// Cabeçalhos mínimos de imagem: o script só lê largura e altura.
function png(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]).copy(b);
  b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
}
function jpeg(w, h) {
  return Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...Buffer.alloc(14), 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, ...Buffer.alloc(9)]);
}
function webp(w, h) {
  const b = Buffer.alloc(30);
  b.write('RIFF', 0, 'latin1'); b.write('WEBPVP8X', 8, 'latin1');
  b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3);
  return b;
}
function gravarImg(pasta, rel, dados) {
  fs.mkdirSync(path.dirname(path.join(pasta, rel)), { recursive: true });
  fs.writeFileSync(path.join(pasta, rel), dados);
}

test('npm run mapas mantém campos, mede a proporção, leva área ao público e guarda .bak', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'dbdmapas-'));
  try {
    fs.writeFileSync(path.join(pasta, 'mapas.json'), JSON.stringify({ mapas: [{ id: 'blood-lodge', nome: 'Blood Lodge', reino: 'Autohaven Wreckers' }] }));
    gravarImg(pasta, 'privado/Fulano/Autohaven Wreckers/Blood Lodge.jpg', jpeg(1600, 900));
    gravarImg(pasta, 'privado/Fulano/Haddonfield/Lampkin Lane.webp', webp(1000, 800));
    gravarImg(pasta, 'privado/Fulano/Sem/Outro.png', png(300, 200));
    const area = { x: 0.109, y: 0.1341, largura: 0.7885, altura: 0.8368 };
    fs.writeFileSync(path.join(pasta, 'privado', 'mapas.json'), JSON.stringify({ mapas: [
      { id: 'blood-lodge', nome: 'Blood Lodge', reino: 'Autohaven Wreckers', arquivo: 'privado/Fulano/Autohaven Wreckers/Blood Lodge.jpg', area, numerosNaImagem: false, campoNovo: { a: [1] } },
      { id: 'lampkin-lane', nome: 'Lampkin Lane', reino: 'Haddonfield', arquivo: 'privado/Fulano/Haddonfield/Lampkin Lane.webp', area, numerosNaImagem: true },
    ] }));
    const privAntes = fs.readFileSync(path.join(pasta, 'privado', 'mapas.json'), 'utf8');
    rodar(pasta);

    const priv = ler(path.join(pasta, 'privado', 'mapas.json'));
    const bl = priv.find((m) => m.id === 'blood-lodge');
    assert.deepEqual([bl.proporcao, bl.area, bl.campoNovo, bl.numerosNaImagem], [1.7778, area, { a: [1] }, false]);
    assert.equal(priv.find((m) => m.id === 'lampkin-lane').proporcao, 1.25);
    assert.equal(priv.find((m) => m.id === 'outro').proporcao, 1.5);
    assert.equal(priv.find((m) => m.id === 'lampkin-lane').numerosNaImagem, true);
    // O .bak é o índice como estava antes.
    assert.equal(fs.readFileSync(path.join(pasta, 'privado', 'mapas.json.bak'), 'utf8'), privAntes);

    // O mesmo id nos dois índices, com área e proporção no público e sem imagem.
    const pub = ler(path.join(pasta, 'mapas.json'));
    const ids = (l) => l.map((m) => m.id).sort();
    assert.deepEqual(ids(pub), ids(priv));
    for (const p of priv) {
      const m = pub.find((x) => x.id === p.id);
      assert.deepEqual([m.nome, m.reino, m.area, m.proporcao, m.arquivo], [p.nome, p.reino, p.area, p.proporcao, ''], p.id);
    }
    assert.ok(!/privado|Fulano/.test(fs.readFileSync(path.join(pasta, 'mapas.json'), 'utf8')));

    // Rodar de novo sem mudança: não regrava e não mexe no .bak.
    const bak = fs.statSync(path.join(pasta, 'privado', 'mapas.json.bak')).mtimeMs;
    const json = fs.statSync(path.join(pasta, 'privado', 'mapas.json')).mtimeMs;
    rodar(pasta);
    assert.equal(fs.statSync(path.join(pasta, 'privado', 'mapas.json.bak')).mtimeMs, bak);
    assert.equal(fs.statSync(path.join(pasta, 'privado', 'mapas.json')).mtimeMs, json);
  } finally { fs.rmSync(pasta, { recursive: true, force: true }); }
});

test('npm run mapas mantém os dados do desenho e guarda a área da imagem privada em outrasAreas', () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'dbdmapas-'));
  try {
    gravarImg(pasta, 'desenhos/blood-lodge.webp', webp(868, 1000));
    gravarImg(pasta, 'privado/Fulano/Autohaven Wreckers/Blood Lodge.jpg', jpeg(1000, 1000));
    const desenho = {
      id: 'blood-lodge', nome: 'Blood Lodge', reino: 'Autohaven Wreckers', arquivo: 'desenhos/blood-lodge.webp',
      autor: 'Desenho próprio. Posições baseadas nos mapas de Hens333, Lethia e diesermerlin', link: 'https://hens333.com/callouts/',
      area: { x: .0466, y: .0404, largura: .907, altura: .9191 }, proporcao: .868, numerosNaImagem: false,
      marcos: [{ tipo: 'shack', nome: 'SHACK', x: .278, y: .8563, incerto: false }, { tipo: 'ponto', nome: 'RUA', x: .5, y: .5, incerto: true }],
      numeros: { 1: { x: .05, y: .7 }, 2: null, 3: { x: .7, y: .7 }, 4: { x: .05, y: .4 }, 5: { x: .4, y: .4 }, 6: { x: .7, y: .4 }, 7: { x: .05, y: .04 }, 8: { x: .4, y: .04 }, 9: { x: .7, y: .04 } },
    };
    fs.writeFileSync(path.join(pasta, 'mapas.json'), JSON.stringify({ mapas: [desenho] }));
    const areaPriv = { x: .127, y: .1045, largura: .7412, altura: .873 };
    fs.mkdirSync(path.join(pasta, 'privado'), { recursive: true });
    fs.writeFileSync(path.join(pasta, 'privado', 'mapas.json'), JSON.stringify({ mapas: [
      { id: 'blood-lodge', nome: 'Blood Lodge', reino: 'Autohaven Wreckers', arquivo: 'privado/Fulano/Autohaven Wreckers/Blood Lodge.jpg', area: areaPriv, numerosNaImagem: true },
    ] }));
    rodar(pasta);
    const [m] = ler(path.join(pasta, 'mapas.json'));
    for (const k of ['arquivo', 'autor', 'link', 'area', 'proporcao', 'numerosNaImagem', 'marcos']) assert.deepStrictEqual(m[k], desenho[k], k);
    assert.deepEqual(m.outrasAreas, [{ proporcao: 1, area: areaPriv }]);
    // A shack está no 1: a regra gira 180 para ela ir ao 9. Os rótulos acompanham (o 2, null, vira 8).
    assert.equal(m.giroBase, 180);
    assert.deepStrictEqual(m.numeros, Catalogo.mudarGiroBase({ ...desenho, giroBase: 0 }, 180).numeros);
    assert.deepStrictEqual([m.numeros[9], m.numeros[8], m.numeros[3]], [desenho.numeros[1], null, desenho.numeros[7]]);
    // O privado recebe o mesmo giroBase.
    assert.equal(ler(path.join(pasta, 'privado', 'mapas.json'))[0].giroBase, 180);
    assert.ok(!JSON.stringify(m).includes('privado'));
    // Segunda vez: nada muda.
    const antes = fs.readFileSync(path.join(pasta, 'mapas.json'), 'utf8');
    rodar(pasta);
    assert.equal(fs.readFileSync(path.join(pasta, 'mapas.json'), 'utf8'), antes);
  } finally { fs.rmSync(pasta, { recursive: true, force: true }); }
});
