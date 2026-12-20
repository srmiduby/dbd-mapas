// Núcleo da sala, sem rede: conexões falsas que só guardam o que receberam.
const test = require('node:test');
const assert = require('node:assert');
const Sala = require('../public/sala.js');

function montar() {
  const recebido = new Map();
  const mudancas = [];
  const dono = Sala.criarDono({ mapa: '', marcas: [] }, (c, m) => recebido.get(c).push(m), (e, n) => mudancas.push([e, n]));
  const nova = () => { const c = {}; recebido.set(c, []); return c; };
  return { dono, recebido, mudancas, nova };
}
const op = (o) => ({ tipo: 'op', op: o });

test('o dono valida cada operação e manda o estado para todos', () => {
  const { dono, recebido, nova } = montar();
  const a = nova(), b = nova();
  dono.entrar(a);
  dono.entrar(b);
  assert.equal(dono.pessoas, 3);
  assert.ok(dono.receber(a, op({ op: 'mapa', mapa: 'coal-tower' })));
  assert.ok(dono.receber(b, op({ op: 'marcar', id: 'x1', tipo: 'gen', x: .5, y: .5 })));
  const ultimo = recebido.get(a).at(-1);
  assert.deepEqual(ultimo, { tipo: 'estado', estado: { mapa: 'coal-tower', marcas: [{ id: 'x1', tipo: 'gen', x: .5, y: .5 }], posicoes: [] }, pessoas: 3 });
  assert.deepEqual(recebido.get(b).at(-1), ultimo);
  // Operações ruins não mudam nada nem são repassadas.
  const antes = recebido.get(a).length;
  for (const ruim of [null, 'texto', [], { tipo: 'op' }, { tipo: 'outro', op: { op: 'limpar' } },
    op({ op: 'marcar', id: 'y', tipo: 'gen', x: 5, y: 0 }), op({ op: 'mapa', mapa: '<b>x</b>' }), op({ op: 'girar', giro: 1 }),
    op({ op: 'marcar', id: 'z', tipo: 'gen', x: 0, y: 0, nome: 'x'.repeat(2000) })]) {
    assert.equal(dono.receber(a, ruim), false, JSON.stringify(ruim));
  }
  assert.equal(recebido.get(a).length, antes);
  assert.equal(dono.estado.marcas.length, 1);
});

test('quem não entrou na sala não consegue mandar operação', () => {
  const { dono } = montar();
  assert.equal(dono.receber({}, op({ op: 'limpar' })), false);
});

test('limite de operações por pessoa', () => {
  const { dono, nova } = montar();
  const a = nova();
  dono.entrar(a);
  for (let i = 0; i < Sala.MAX_OPS; i++) assert.ok(dono.receber(a, op({ op: 'marcar', id: 'm' + (i % 30), tipo: 'gen', x: 0, y: 0 }), 1000));
  assert.equal(dono.receber(a, op({ op: 'limpar' }), 1000), false);
  assert.ok(dono.receber(a, op({ op: 'limpar' }), 1000 + 10001), 'depois da janela volta a aceitar');
});

test('sala cheia e saída atualizam o número de pessoas', () => {
  const { dono, recebido, nova } = montar();
  const cs = Array.from({ length: Sala.MAX_PESSOAS - 1 }, nova);
  for (const c of cs) assert.ok(dono.entrar(c));
  assert.equal(dono.entrar(nova()), false);
  dono.sair(cs[0]);
  assert.equal(recebido.get(cs[1]).at(-1).pessoas, Sala.MAX_PESSOAS - 1);
  dono.ping();
  assert.deepEqual(recebido.get(cs[1]).at(-1), { tipo: 'ping', pessoas: Sala.MAX_PESSOAS - 1 });
  dono.fim();
  assert.deepEqual(recebido.get(cs[1]).at(-1), { tipo: 'fim' });
});

test('o convidado valida o que vem do dono', () => {
  const bom = { tipo: 'estado', estado: { mapa: 'x', marcas: [{ id: 'a', tipo: 'totem', x: 0, y: 1, html: '<img onerror=1>' }] }, pessoas: 2 };
  assert.deepEqual(Sala.lerDoDono(bom), { tipo: 'estado', estado: { mapa: 'x', marcas: [{ id: 'a', tipo: 'totem', x: 0, y: 1 }], posicoes: [] }, pessoas: 2 });
  for (const ruim of [null, [], 'x', { tipo: 'estado', estado: { mapa: 'x', marcas: [] }, pessoas: 0 },
    { tipo: 'estado', estado: { mapa: 'x', marcas: [] }, pessoas: 99 }, { tipo: 'estado', estado: { mapa: '../a', marcas: [] }, pessoas: 1 },
    { tipo: 'ping', pessoas: '3' }, { tipo: 'outra' }]) {
    assert.equal(Sala.lerDoDono(ruim), null, JSON.stringify(ruim));
  }
  assert.deepEqual(Sala.lerDoDono({ tipo: 'fim', lixo: 1 }), { tipo: 'fim' });
});

test('códigos de sala', () => {
  globalThis.crypto ??= require('node:crypto').webcrypto;
  const a = Sala.novoCodigo(), b = Sala.novoCodigo();
  assert.ok(Sala.codigoValido(a) && a !== b);
  for (const c of ['', 'abc', 'ABCDEFGH', 'abc-defg', 'a'.repeat(17), null, '../x']) assert.equal(Sala.codigoValido(c), false, c);
});

test('estou aqui na sala: o dono decide quem é quem, e quem sai some do mapa', () => {
  const { dono, recebido, nova } = montar();
  const a = nova(), b = nova();
  dono.entrar(a);
  dono.entrar(b);
  // O convidado tenta se passar pelo dono ou por outro: o "quem" que ele manda é ignorado.
  assert.ok(dono.receber(a, op({ op: 'estou', quem: 'dono', apelido: 'Ana', x: .1, y: .1 })));
  assert.ok(dono.receber(b, op({ op: 'estou', quem: 'p1', apelido: 'Bia', x: .2, y: .2 })));
  assert.ok(dono.aplicarLocal({ op: 'estou', quem: 'p2', apelido: 'Dono', x: .3, y: .3 }));
  assert.ok(dono.receber(a, op({ op: 'estou', apelido: 'Ana', x: .9, y: .9 })), 'tocar de novo move');
  const pos = () => Object.fromEntries(dono.estado.posicoes.map((p) => [p.apelido, [p.quem, p.x]]));
  assert.deepEqual(pos(), { Ana: ['p1', .9], Bia: ['p2', .2], Dono: ['dono', .3] });
  // "sumir" de um convidado só tira ele mesmo.
  assert.ok(dono.receber(b, op({ op: 'sumir', quem: 'p1' })));
  assert.deepEqual(Object.keys(pos()).sort(), ['Ana', 'Dono']);
  assert.ok(dono.receber(b, op({ op: 'estou', apelido: 'Bia', x: .2, y: .2 })));
  dono.sair(a);
  assert.deepEqual(Object.keys(pos()).sort(), ['Bia', 'Dono']);
  assert.deepEqual(recebido.get(b).at(-1).estado.posicoes.map((p) => p.apelido).sort(), ['Bia', 'Dono']);
  // Apelido sujo chega limpo para todos.
  assert.ok(dono.receber(b, op({ op: 'estou', apelido: '<script>alert(1)</script>', x: .2, y: .2 })));
  assert.equal(recebido.get(b).at(-1).estado.posicoes.find((p) => p.quem === 'p2').apelido, 'scriptalert1');
});

test('quem assume a sala começa sem as posições antigas', () => {
  const d = Sala.criarDono({ mapa: 'x', marcas: [], posicoes: [{ quem: 'p1', apelido: 'Velho', x: 0, y: 0 }] }, () => {}, () => {});
  assert.deepEqual(d.estado.posicoes, []);
});
