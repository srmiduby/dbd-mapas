const test = require('node:test');
const assert = require('node:assert');
const E = require('../public/estado.js');

test('numpad: 7 em cima à esquerda, 3 embaixo à direita', () => {
  assert.equal(E.numeroEm(0, 0), 7);
  assert.equal(E.numeroEm(1, 1), 3);
  for (let n = 1; n <= 9; n++) { const c = E.centroDe(n); assert.equal(E.numeroEm(c.x, c.y), n); }
});

test('girar 90° leva o 7 da imagem para o canto de cima à direita da tela, e desgirar desfaz', () => {
  const c = E.centroDe(7), g = E.girar(c.x, c.y, 1);
  assert.ok(g.x > 2 / 3 && g.y < 1 / 3);
  for (let r = 0; r < 4; r++) {
    const a = E.girar(.2, .7, r), b = E.desgirar(a.x, a.y, r);
    assert.ok(Math.abs(b.x - .2) < 1e-9 && Math.abs(b.y - .7) < 1e-9);
  }
});

test('o número de um lugar não depende do giro da tela', () => {
  // Um clique na tela girada vira posição na imagem; o número sai da imagem.
  for (let giro = 0; giro < 4; giro++) {
    for (let n = 1; n <= 9; n++) {
      const naImagem = E.centroDe(n);
      const naTela = E.girar(naImagem.x, naImagem.y, giro);
      const volta = E.desgirar(naTela.x, naTela.y, giro);
      assert.equal(E.numeroEm(volta.x, volta.y), n);
    }
  }
});

test('o estado compartilhado não tem giro', () => {
  assert.deepEqual(Object.keys(E.novo()).sort(), ['mapa', 'marcas', 'posicoes']);
  assert.equal(E.aplicar(E.novo(), { op: 'girar', giro: 1 }), null);
});

test('só existe um killer e operação inválida é recusada', () => {
  let s = E.novo();
  s = E.aplicar(s, { op: 'marcar', id: 'a', tipo: 'killer', x: .1, y: .1 });
  s = E.aplicar(s, { op: 'marcar', id: 'b', tipo: 'killer', x: .9, y: .9 });
  assert.deepEqual(s.marcas.map((m) => m.id), ['b']);
  assert.equal(E.aplicar(s, { op: 'marcar', id: 'c', tipo: 'x', x: 0, y: 0 }), null);
  assert.equal(E.aplicar(s, { op: 'marcar', id: 'c', tipo: 'gen', x: NaN, y: 0 }), null);
  assert.equal(E.aplicar(s, { op: 'marcar', id: 'C!', tipo: 'gen', x: 0, y: 0 }), null);
  assert.equal(E.aplicar(s, { op: 'apagar', id: { $ne: 1 } }), null);
  assert.equal(E.aplicar(s, { op: 'mapa', mapa: '../x' }), null);
  assert.equal(E.aplicar(s, { op: 'mapa', mapa: '<img>' }), null);
  assert.equal(E.aplicar(s, null), null);
});

test('trocar de mapa limpa as marcas; escolher o mesmo mapa mantém', () => {
  let s = E.aplicar(E.novo(), { op: 'mapa', mapa: 'coal-tower' });
  s = E.aplicar(s, { op: 'marcar', id: 'a', tipo: 'gen', x: .5, y: .5 });
  assert.equal(E.aplicar(s, { op: 'mapa', mapa: 'coal-tower' }).marcas.length, 1);
  assert.deepEqual(E.aplicar(s, { op: 'mapa', mapa: 'blood-lodge' }), { mapa: 'blood-lodge', marcas: [], posicoes: [] });
});

test('validar aceita estado bom e recusa estado estranho', () => {
  const bom = { mapa: 'coal-tower', marcas: [{ id: 'a', tipo: 'gen', x: .1, y: .2, extra: '<script>' }] };
  assert.deepEqual(E.validar(bom), { mapa: 'coal-tower', marcas: [{ id: 'a', tipo: 'gen', x: .1, y: .2 }], posicoes: [] });
  assert.equal(E.validar({ mapa: 'x', marcas: 'a' }), null);
  assert.equal(E.validar({ mapa: 'X Y', marcas: [] }), null);
  assert.equal(E.validar({ mapa: 'x', marcas: [{ id: 'a', tipo: 'gen', x: 2, y: 0 }] }), null);
  assert.equal(E.validar({ mapa: 'x', marcas: [bom.marcas[0], bom.marcas[0]] }), null);
  const k = (id) => ({ id, tipo: 'killer', x: 0, y: 0 });
  assert.equal(E.validar({ mapa: 'x', marcas: [k('a'), k('b')] }), null);
  assert.equal(E.validar({ mapa: 'x', marcas: Array.from({ length: E.MAX_MARCAS + 1 }, (_, i) => ({ id: 'm' + i, tipo: 'gen', x: 0, y: 0 })) }), null);
  assert.equal(E.validar(null), null);
});

test('estou aqui: uma posição por pessoa, tocar de novo move, trocar de mapa limpa', () => {
  let s = E.aplicar(E.novo(), { op: 'mapa', mapa: 'coal-tower' });
  s = E.aplicar(s, { op: 'estou', quem: 'p1', apelido: 'Gui', x: .2, y: .3 });
  s = E.aplicar(s, { op: 'estou', quem: 'dono', apelido: 'Ana', x: .5, y: .5 });
  s = E.aplicar(s, { op: 'estou', quem: 'p1', apelido: 'Gui', x: .8, y: .9 });
  assert.deepEqual(s.posicoes, [{ quem: 'dono', apelido: 'Ana', x: .5, y: .5 }, { quem: 'p1', apelido: 'Gui', x: .8, y: .9 }]);
  assert.equal(E.aplicar(s, { op: 'limpar' }).posicoes.length, 2, 'limpar tira as marcas, não as pessoas');
  assert.deepEqual(E.aplicar(s, { op: 'sumir', quem: 'p1' }).posicoes.map((p) => p.quem), ['dono']);
  assert.deepEqual(E.aplicar(s, { op: 'mapa', mapa: 'blood-lodge' }).posicoes, []);
  for (const ruim of [{ quem: 'p1', apelido: '', x: 0, y: 0 }, { quem: 'p1', apelido: '<>', x: 0, y: 0 }, { quem: 'outro', apelido: 'a', x: 0, y: 0 },
    { quem: 'p1', apelido: 'a', x: 2, y: 0 }, { quem: { a: 1 }, apelido: 'a', x: 0, y: 0 }, { quem: 'p1', apelido: 42, x: 0, y: 0 }]) {
    assert.equal(E.aplicar(s, { op: 'estou', ...ruim }), null, JSON.stringify(ruim));
  }
  let cheio = E.novo();
  for (let i = 0; i < E.MAX_POSICOES; i++) cheio = E.aplicar(cheio, { op: 'estou', quem: 'p' + i, apelido: 'a', x: 0, y: 0 });
  assert.equal(E.aplicar(cheio, { op: 'estou', quem: 'p999', apelido: 'a', x: 0, y: 0 }), null);
});

test('apelido é texto não confiável: só letras, números e pouca pontuação, até 12 letras', () => {
  assert.equal(E.apelido('  Guilherme   Silva  '), 'Guilherme Si');
  assert.equal(E.apelido('<img src=x onerror=alert(1)>'), 'img srcx one');
  assert.equal(E.apelido('Zé\u202e\u200b\u0000Ana'), 'ZéAna');
  assert.equal(E.apelido('ação😀çãoéééé'), 'açãoçãoéééé');
  assert.equal(Array.from(E.apelido('ééééééééééééééé')).length, 12);
  assert.equal(E.apelido('e\u0301'), 'é', 'acento combinado vira uma letra');
  for (const v of [null, 5, {}, ['a']]) assert.equal(E.apelido(v), '');
  // validar recusa apelido que não está limpo (veio de alguém mexendo no código).
  const pos = (apelido) => ({ mapa: 'x', marcas: [], posicoes: [{ quem: 'p1', apelido, x: 0, y: 0 }] });
  assert.ok(E.validar(pos('Gui')));
  for (const ruim of ['', '<b>', 'a'.repeat(13), ' Gui']) assert.equal(E.validar(pos(ruim)), null, ruim);
  assert.equal(E.validar({ mapa: 'x', marcas: [], posicoes: [{ quem: 'p1', apelido: 'a', x: 0, y: 0 }, { quem: 'p1', apelido: 'b', x: 0, y: 0 }] }), null);
  assert.equal(E.validar({ mapa: 'x', marcas: [], posicoes: 'x' }), null);
});

test('com giroBase, o numpad vale no mapa girado e centroDe volta para a imagem', () => {
  // giroBase 180: o canto de baixo à esquerda da imagem é o 9.
  assert.equal(E.numeroEm(.1, .9, 2), 9);
  assert.equal(E.numeroEm(.1, .9, 1), 7);
  assert.equal(E.numeroEm(.5, .5, 3), 5);
  for (let b = 0; b < 4; b++) for (let n = 1; n <= 9; n++) {
    const c = E.centroDe(n, b);
    assert.equal(E.numeroEm(c.x, c.y, b), n);
  }
  assert.deepEqual(E.centroDe(7, 0), E.centroDe(7));
});
