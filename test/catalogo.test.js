const test = require('node:test');
const assert = require('node:assert');
const C = require('../public/catalogo.js');

const mapa = (o) => ({ nome: 'X', reino: 'R', ...o });

test('lerIndice completa campos, gera id e descarta itens ruins', () => {
  const l = C.lerIndice({ mapas: [
    { nome: '  Coal   Tower ', reino: 'The MacMillan Estate' },
    { nome: 'Badham Preschool', versao: 'II', reino: 'Springwood', autor: 'Fulano', link: 'https://exemplo.com/a', semGrade: true, shack: { x: .1, y: .2 } },
    { nome: '' }, null, 'texto', [], { reino: 'sem nome' },
    { nome: 'Coal Tower' }, // id repetido
  ] });
  assert.equal(l.length, 2);
  assert.deepEqual(l[0], { id: 'coal-tower', nome: 'Coal Tower', reino: 'The MacMillan Estate', versao: '', autor: '', link: '',
    arquivo: '', area: null, proporcao: null, numerosNaImagem: false, marcos: null, numeros: null, centros: null, emRevisao: false, outrasAreas: null,
    shack: null, main: null, semGrade: false });
  assert.equal(l[1].id, 'badham-preschool-ii');
  assert.deepEqual(l[1].shack, { x: .1, y: .2 });
  assert.equal(l[1].semGrade, true);
  assert.equal(C.lerIndice({ mapas: [{ nome: 'Y' }] })[0].reino, C.SEM_REINO);
});

test('lerIndice recusa links e caminhos perigosos', () => {
  const l = C.lerIndice({ mapas: [
    mapa({ id: 'a', link: 'javascript:alert(1)', arquivo: '../fora.png' }),
    mapa({ id: 'b', link: 'data:text/html,x', arquivo: 'pasta\\a.png' }),
    mapa({ id: 'c', arquivo: 'a.svg', shack: { x: 2, y: 0 }, main: { x: '0.5', y: .5 } }),
    mapa({ id: 'd', arquivo: '/abs.png' }),
    mapa({ id: 'e', arquivo: 'Autor/Reino/Mapa (1).webp', link: 'http://exemplo.com' }),
  ] });
  assert.deepEqual(l.map((m) => [m.link, m.arquivo, m.shack, m.main]), [
    ['', '', null, null], ['', '', null, null], ['', '', null, null], ['', '', null, null],
    ['http://exemplo.com/', 'Autor/Reino/Mapa (1).webp', null, null],
  ]);
});

test('o índice público nunca aceita arquivo em privado/, e o privado só aceita lá', () => {
  const d = { mapas: [mapa({ id: 'a', arquivo: 'privado/Autor/R/X.png' }), mapa({ id: 'b', arquivo: 'X.png' })] };
  assert.deepEqual(C.lerIndice(d).map((m) => m.arquivo), ['', 'X.png']);
  assert.deepEqual(C.lerIndice(d, { privado: true }).map((m) => m.arquivo), ['privado/Autor/R/X.png', '']);
});

test('juntar: o privado completa o público e mapas sem imagem com versão irmã somem da escolha', () => {
  const pub = C.lerIndice({ mapas: [
    { nome: 'Coal Tower', reino: 'The MacMillan Estate' },
    { nome: 'Blood Lodge', reino: 'Autohaven Wreckers', arquivo: 'Blood Lodge.png', autor: 'Público' },
  ] });
  const priv = C.lerIndice({ mapas: [
    { nome: 'Coal Tower', versao: 'A', reino: 'The MacMillan Estate', autor: 'Fulano', arquivo: 'privado/Fulano/MacMillan/Coal Tower.jpg' },
    { id: 'blood-lodge', nome: 'Blood Lodge', reino: 'Autohaven Wreckers', main: { x: .5, y: .5 } },
  ] }, { privado: true });
  const j = C.juntar(pub, priv);
  const porId = Object.fromEntries(j.map((m) => [m.id, m]));
  assert.equal(porId['coal-tower'].oculto, true);
  assert.equal(porId['coal-tower-a'].url, 'maps/privado/Fulano/MacMillan/Coal%20Tower.jpg');
  assert.equal(porId['coal-tower-a'].oculto, false);
  assert.equal(porId['blood-lodge'].url, 'maps/Blood%20Lodge.png');
  assert.equal(porId['blood-lodge'].autor, 'Público');
  assert.deepEqual(porId['blood-lodge'].main, { x: .5, y: .5 });
  assert.deepEqual(j.map((m) => m.reino), ['Autohaven Wreckers', 'The MacMillan Estate', 'The MacMillan Estate']);
});

test('reconhecer ignora maiúsculas, acentos, espaços, hífens e pastas', () => {
  const ms = C.lerIndice({ mapas: [
    { nome: 'Rotten Fields', reino: 'Coldwind Farm' },
    { nome: 'The Thompson House', reino: 'Coldwind Farm' },
    { nome: "Léry's Memorial", reino: 'Teste' },
    { nome: 'Badham Preschool', versao: 'I', reino: 'Springwood' },
    { nome: 'Badham Preschool', versao: 'II', reino: 'Springwood' },
    { nome: 'Coal Tower', versao: 'A', reino: 'The MacMillan Estate' },
    { id: 'gemeo-norte', nome: 'Gêmeo', reino: 'Norte' }, { id: 'gemeo-sul', nome: 'Gemeo', reino: 'Sul' },
  ] });
  const r = (n) => C.reconhecer(n, ms);
  assert.equal(r('ROTTEN-fields.PNG'), 'rotten-fields');
  assert.equal(r('rotten_fields.jpg'), 'rotten-fields');
  assert.equal(r('thompson-house.webp'), 'the-thompson-house');
  assert.equal(r('lerys memorial.png'), 'lery-s-memorial');
  assert.equal(r('Badham Preschool II.png'), 'badham-preschool-ii');
  assert.equal(r('badham-preschool-2.png'), 'badham-preschool-ii');
  assert.equal(r('Badham Preschool.png'), '');           // duas versões: não adivinha
  assert.equal(r('Coal Tower.jpg'), 'coal-tower-a');     // uma versão só: pode
  assert.equal(r('Gemeo.png'), '');                      // dois reinos: não adivinha
  assert.equal(r('Fulano/Sul/Gemeo.png'), 'gemeo-sul');      // a pasta diz o reino
  assert.equal(r('mapa-desconhecido.png'), '');
});

test('reconhecer leva arquivos de versões antigas ao mapa único, sem adivinhar', () => {
  const um = C.lerIndice({ mapas: [{ id: 'badham-preschool', nome: 'Badham Preschool', reino: 'Springwood' }, { nome: 'Rotten Fields', reino: 'Coldwind Farm' }] });
  for (const n of ['Badham_Preschool_III.png', 'badham-preschool-5.jpg', 'Springwood/Badham Preschool IV.webp', 'Badham Preschool.png']) {
    assert.equal(C.reconhecer(n, um), 'badham-preschool', n);
  }
  assert.equal(C.reconhecer('Rotten Fields 7.png', um), '');     // só I–V e 1–5
  assert.equal(C.reconhecer('Badham PreschoolIII.png', um), ''); // sem separador, não corta
  const dois = C.lerIndice({ mapas: [{ nome: 'Badham Preschool', versao: 'I', reino: 'Springwood' }, { nome: 'Badham Preschool', versao: 'II', reino: 'Springwood' }] });
  assert.equal(C.reconhecer('Badham Preschool III.png', dois), ''); // duas versões: não adivinha
});

test('formatarIndice grava um mapa por linha e relê igual', () => {
  const l = C.lerIndice({ mapas: [{ nome: 'A', reino: 'R' }, { nome: 'B', reino: 'R', shack: { x: .5, y: .25 } }] });
  const t = C.formatarIndice(l);
  assert.equal(t.split('\n').filter((x) => x.includes('"id"')).length, 2);
  assert.deepEqual(C.lerIndice(JSON.parse(t)), l);
  assert.equal(C.formatarIndice([]), '{\n  "mapas": [\n  ]\n}\n');
});

test('lerIndice e formatarIndice mantêm area, numerosNaImagem e campos desconhecidos', () => {
  const original = { mapas: [{
    id: 'lampkin-lane', nome: 'Lampkin Lane', reino: 'Haddonfield', versao: '', arquivo: 'privado/A/H/Lampkin Lane.webp',
    area: { x: 0.109, y: 0.1341, largura: 0.7885, altura: 0.8368 }, numerosNaImagem: true,
    corDoTema: '#123', notas: { lado: 'norte', lista: [1, 2] }, __proto__x: 1,
  }] };
  const l = C.lerIndice(original, { privado: true });
  const relido = C.lerIndice(JSON.parse(C.formatarIndice(l)), { privado: true });
  for (const [k, v] of Object.entries(original.mapas[0])) assert.deepStrictEqual(relido[0][k], v, k);
  const espelho = C.formatarEspelho('privado', l);
  assert.match(espelho, /"corDoTema":"#123"/);
  // Nomes perigosos ou reservados não entram.
  const ruim = JSON.parse('{"mapas":[{"nome":"X","__proto__":{"a":1},"url":"javascript:x","origem":"y","com espaço":1}]}');
  const r = C.lerIndice(ruim)[0];
  assert.deepEqual(Object.keys(r).filter((k) => !C.CAMPOS.includes(k)), []);
  assert.equal(({}).a, undefined);
});

test('area e proporcao são validadas', () => {
  assert.deepEqual(C.area({ x: .1, y: .2, largura: .5, altura: .5 }), { x: .1, y: .2, largura: .5, altura: .5 });
  for (const ruim of [null, {}, { x: .6, y: 0, largura: .5, altura: .5 }, { x: 0, y: 0, largura: .01, altura: 1 }, { x: '0', y: 0, largura: 1, altura: 1 }]) {
    assert.equal(C.area(ruim), null, JSON.stringify(ruim));
  }
  assert.deepEqual(C.areaDe({ area: null }), C.AREA_TODA);
  assert.equal(C.proporcao(1.77777), 1.7778);
  assert.equal(C.proporcao(0), null);
  assert.ok(C.mesmaProporcao(1.5, 1.51) && !C.mesmaProporcao(1.5, 1.6) && !C.mesmaProporcao(1.5, null));
});

test('juntar leva area, proporcao, numerosNaImagem e campos extras do privado', () => {
  const pub = C.lerIndice({ mapas: [{ id: 'lampkin-lane', nome: 'Lampkin Lane', reino: 'Haddonfield', area: { x: 0, y: 0, largura: .5, altura: .5 }, proporcao: 2 }] });
  const priv = C.lerIndice({ mapas: [{ id: 'lampkin-lane', nome: 'Lampkin Lane', reino: 'Haddonfield', arquivo: 'privado/A/H/L.webp',
    area: { x: .1, y: .1, largura: .8, altura: .8 }, proporcao: 1.3, numerosNaImagem: true, extra: 'x' }] }, { privado: true });
  const [m] = C.juntar(pub, priv);
  assert.deepEqual([m.area, m.proporcao, m.numerosNaImagem, m.extra, m.origem], [{ x: .1, y: .1, largura: .8, altura: .8 }, 1.3, true, 'x', 'privado']);
  assert.equal(C.juntar(pub, [])[0].numerosNaImagem, false);
});

test('marcos, numeros e outrasAreas são validados e mantidos ao regravar', () => {
  const original = { mapas: [{
    id: 'lampkin-lane', nome: 'Lampkin Lane', reino: 'Haddonfield', arquivo: 'desenhos/lampkin-lane.webp', proporcao: .8696,
    area: { x: .04, y: .04, largura: .92, altura: .92 }, numerosNaImagem: false,
    marcos: [{ tipo: 'main', nome: 'MAIN', x: .4, y: .2, incerto: false }, { tipo: 'ponto', nome: "TORRE D'ÁGUA", x: .7, y: .5, incerto: true }],
    numeros: { 1: { x: .1, y: .7 }, 2: null, 3: { x: .9, y: .9 }, 4: { x: .1, y: .4 }, 5: { x: .4, y: .4 }, 6: { x: .7, y: .4 }, 7: { x: .1, y: .1 }, 8: { x: .4, y: .1 }, 9: { x: .7, y: .1 } },
    outrasAreas: [{ proporcao: 1, area: { x: .1, y: .13, largura: .79, altura: .84 } }],
    meuCampo: [1, 2],
  }] };
  const l = C.lerIndice(original);
  const relido = C.lerIndice(JSON.parse(C.formatarIndice(l)));
  for (const [k, v] of Object.entries(original.mapas[0])) assert.deepStrictEqual(JSON.parse(JSON.stringify(relido[0][k])), JSON.parse(JSON.stringify(v)), k);
  // Itens ruins saem; o resto fica.
  assert.deepEqual(C.marcos([{ tipo: 'main', x: .1, y: .1 }, { tipo: 'x', nome: 'a', x: 0, y: 0 }, { tipo: 'ponto', nome: '', x: 0, y: 0 },
    { tipo: 'ponto', nome: 'A', x: 2, y: 0 }, null, { tipo: 'ponto', nome: '  muito   longo '.repeat(5), x: 0, y: 0, incerto: 'sim' }]),
    [{ tipo: 'main', nome: 'MAIN', x: .1, y: .1, incerto: false }, { tipo: 'ponto', nome: 'muito longo muito longo', x: 0, y: 0, incerto: false }]);
  assert.equal(C.marcos('x'), null);
  assert.deepEqual(C.numeros({ 1: null, 2: { x: 5, y: 0 }, 10: { x: 0, y: 0 }, 3: { x: .5, y: .5 } }), { 1: null, 3: { x: .5, y: .5 } });
  assert.equal(C.numeros([]), null);
  assert.deepEqual(C.outrasAreas([{ proporcao: 1 }, { proporcao: 1, area: { x: 0, y: 0, largura: 1, altura: 1 } }]), [{ proporcao: 1, area: { x: 0, y: 0, largura: 1, altura: 1 } }]);
});

test('marcosDe usa os marcos, ou shack e main de um índice antigo', () => {
  assert.deepEqual(C.marcosDe({ shack: { x: .1, y: .2 }, main: null }), [{ tipo: 'shack', nome: 'SHACK', x: .1, y: .2, incerto: false }]);
  const ks = [{ tipo: 'ponto', nome: 'RUA', x: .5, y: .5, incerto: false }];
  assert.equal(C.marcosDe({ marcos: ks, shack: { x: 0, y: 0 } }), ks);
  assert.deepEqual(C.marcosDe(null), []);
});

test('call: marco certo mais perto, contando o formato da área, e o artigo certo', () => {
  const ks = [
    { tipo: 'main', nome: 'MAIN', x: .5, y: .2, incerto: false },
    { tipo: 'shack', nome: 'SHACK', x: .3, y: .8, incerto: false },
    { tipo: 'ponto', nome: "TORRE D'ÁGUA", x: .52, y: .5, incerto: true },
    { tipo: 'ponto', nome: 'JARDIM', x: .9, y: .9, incerto: false },
  ];
  assert.equal(C.maisPerto(ks, { x: .5, y: .3 }).nome, 'MAIN');
  assert.equal(C.maisPerto(ks, { x: .52, y: .5 }).nome, 'MAIN', 'marco incerto não entra');
  assert.equal(C.maisPerto(ks, { x: .0, y: .5 }, 1), null, 'longe de tudo: sem "perto"');
  // Num mapa estreito (largura / altura = 0,4), a mesma diferença em x vale menos.
  assert.equal(C.maisPerto(ks, { x: .7, y: .62 }, 1).nome, 'JARDIM');
  assert.equal(C.maisPerto(ks, { x: .7, y: .62 }, .4).nome, 'SHACK');
  assert.deepEqual(ks.map(C.artigo), ['da', 'da', 'da', 'do']);
  assert.equal(C.artigo({ tipo: 'ponto', nome: 'RUA' }), 'da');
  assert.equal(C.artigo({ tipo: 'ponto', nome: 'UFO' }), 'do');
});

test('juntar: o desenho público é a imagem padrão e a privada vira "outra imagem"', () => {
  const credito = 'Desenho próprio. Posições baseadas nos mapas de Hens333, Lethia e diesermerlin';
  const pub = C.lerIndice({ mapas: [{ id: 'lampkin-lane', nome: 'Lampkin Lane', reino: 'Haddonfield', arquivo: 'desenhos/lampkin-lane.webp',
    area: { x: .04, y: .04, largura: .92, altura: .92 }, proporcao: .87, autor: credito, link: 'https://hens333.com/callouts/',
    marcos: [{ tipo: 'main', nome: 'MAIN', x: .4, y: .2 }], numeros: { 2: null } }] });
  const priv = C.lerIndice({ mapas: [{ id: 'lampkin-lane', nome: 'Lampkin Lane', reino: 'Haddonfield', arquivo: 'privado/Hens333/Haddonfield/Lampkin Lane.webp',
    area: { x: .1, y: .13, largura: .79, altura: .84 }, proporcao: 1, numerosNaImagem: true, semGrade: true, autor: 'Hens333', link: 'https://hens333.com/' }] }, { privado: true });
  const [m] = C.juntar(pub, priv);
  assert.equal(m.url, 'maps/desenhos/lampkin-lane.webp');
  assert.deepEqual([m.origem, m.autor, m.numerosNaImagem, m.semGrade, m.proporcao], ['publico', credito, false, false, .87]);
  assert.equal(m.marcos.length, 1);
  assert.equal(m.outras.length, 1);
  assert.deepEqual([m.outras[0].origem, m.outras[0].url, m.outras[0].numerosNaImagem, m.outras[0].autor, m.outras[0].proporcao],
    ['privado', 'maps/privado/Hens333/Haddonfield/Lampkin%20Lane.webp', true, 'Hens333', 1]);
  // Sem desenho, a privada continua sendo a imagem do mapa.
  const [s] = C.juntar([{ ...pub[0], arquivo: '' }], priv);
  assert.deepEqual([s.origem, s.outras.length, s.numerosNaImagem, s.proporcao], ['privado', 0, true, 1]);
});

test('centros e emRevisao são validados e mantidos ao regravar', () => {
  const centros = { 1: { x: .1667, y: .8333 }, 2: null, 3: { x: .8333, y: .8083 }, 4: { x: .1667, y: .5 }, 5: { x: .5, y: .5583 },
    6: { x: .8333, y: .5 }, 7: { x: .1667, y: .1917 }, 8: { x: .5, y: .16 }, 9: { x: .8333, y: .1667 } };
  const l = C.lerIndice({ mapas: [{ id: 'blood-lodge', nome: 'Blood Lodge', reino: 'Autohaven Wreckers', centros, emRevisao: true },
    { id: 'outro', nome: 'Outro', reino: 'R', centros: { 1: { x: 3, y: 0 } }, emRevisao: 'sim' }] });
  const relido = C.lerIndice(JSON.parse(C.formatarIndice(l)));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(relido[0].centros)), centros);
  assert.equal(relido[0].emRevisao, true);
  assert.deepEqual([relido[1].centros, relido[1].emRevisao], [null, false]);
});
