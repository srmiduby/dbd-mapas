// Regras da partida: o que a sala compartilha (mapa escolhido, marcas e onde cada pessoa está)
// e as operações sobre isso. O giro NÃO faz parte do estado: cada pessoa gira só a própria tela.
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Estado = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  const TIPOS = ['gen', 'totem', 'gancho', 'portao', 'killer'];
  const MAX_MARCAS = 60;
  const ID_MAPA = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const ID_MARCA = /^[a-z0-9]{1,20}$/;
  // Quem está em cada posição: "eu" (sem sala), "dono" ou "p<n>" (convidados). Quem define é o dono
  // da sala, pela conexão: um convidado não escolhe o próprio "quem".
  const QUEM = /^(?:eu|dono|p[0-9]{1,6})$/;
  const MAX_POSICOES = 16;
  const MAX_APELIDO = 12;

  const novo = () => ({ mapa: '', marcas: [], posicoes: [] });

  // Apelido é texto de outra pessoa: só letras, números, espaço, ponto, _ e -, até 12 letras.
  function apelido(v) {
    if (typeof v !== 'string') return '';
    const t = v.slice(0, 200).normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim();
    return Array.from(t).slice(0, MAX_APELIDO).join('').trim();
  }

  // x e y vão de 0 a 1, com a origem em cima à esquerda DA IMAGEM (da área jogável). Marcas, posições,
  // marcos, numeros e centros ficam sempre assim, sem giro. girar/desgirar convertem entre a imagem e a
  // imagem girada (giro em quartos de volta, no sentido do relógio).
  function girar(x, y, giro) {
    for (let i = 0; i < giro; i++) [x, y] = [1 - y, x];
    return { x, y };
  }
  const desgirar = (x, y, giro) => girar(x, y, (4 - giro) % 4);

  // Numpad: 7 8 9 em cima, 1 2 3 embaixo. "base" é o giroBase do mapa em quartos de volta: o numpad vale
  // na orientação do mapa (a imagem girada pelo giroBase). Girar a tela não muda o número de um lugar.
  function numeroEm(x, y, base = 0) {
    if (base) ({ x, y } = girar(x, y, base));
    const col = Math.min(2, Math.max(0, Math.floor(x * 3)));
    const lin = Math.min(2, Math.max(0, Math.floor(y * 3)));
    return (2 - lin) * 3 + col + 1;
  }
  // Meio do quadrado do número n, na imagem.
  function centroDe(n, base = 0) {
    const c = { x: (((n - 1) % 3) + 0.5) / 3, y: (2 - Math.floor((n - 1) / 3) + 0.5) / 3 };
    return base ? desgirar(c.x, c.y, base) : c;
  }

  const ok01 = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
  const idMapaOk = (v) => typeof v === 'string' && (v === '' || (v.length <= 60 && ID_MAPA.test(v)));
  const idMarcaOk = (v) => typeof v === 'string' && ID_MARCA.test(v);
  const marcaOk = (m) => !!m && typeof m === 'object' && idMarcaOk(m.id) && TIPOS.includes(m.tipo) && ok01(m.x) && ok01(m.y);
  const quemOk = (v) => typeof v === 'string' && QUEM.test(v);
  const posicaoOk = (p) => !!p && typeof p === 'object' && quemOk(p.quem) && typeof p.apelido === 'string' &&
    p.apelido !== '' && apelido(p.apelido) === p.apelido && ok01(p.x) && ok01(p.y);
  const posicoesDe = (e) => (Array.isArray(e.posicoes) ? e.posicoes : []);

  // Devolve o novo estado, ou null se a operação for inválida.
  function aplicar(e, op) {
    if (!op || typeof op !== 'object') return null;
    switch (op.op) {
      case 'marcar': {
        if (!marcaOk(op)) return null;
        // Só existe um killer: marcar de novo move ele.
        const resto = e.marcas.filter((m) => m.id !== op.id && !(op.tipo === 'killer' && m.tipo === 'killer'));
        if (resto.length >= MAX_MARCAS) return null;
        return { ...e, marcas: [...resto, { id: op.id, tipo: op.tipo, x: op.x, y: op.y }] };
      }
      case 'apagar':
        return idMarcaOk(op.id) ? { ...e, marcas: e.marcas.filter((m) => m.id !== op.id) } : null;
      case 'limpar':
        return { ...e, marcas: [] };
      case 'estou': {
        // Cada pessoa tem uma posição só: tocar de novo move.
        const p = { quem: op.quem, apelido: apelido(op.apelido), x: op.x, y: op.y };
        if (!posicaoOk(p)) return null;
        const resto = posicoesDe(e).filter((x) => x.quem !== p.quem);
        if (resto.length >= MAX_POSICOES) return null;
        return { ...e, posicoes: [...resto, p] };
      }
      case 'sumir':
        return quemOk(op.quem) ? { ...e, posicoes: posicoesDe(e).filter((x) => x.quem !== op.quem) } : null;
      case 'mapa':
        if (!idMapaOk(op.mapa)) return null;
        // Escolher o mesmo mapa de novo não apaga nada. Outro mapa começa limpo.
        return op.mapa === e.mapa ? e : { mapa: op.mapa, marcas: [], posicoes: [] };
      default:
        return null;
    }
  }

  // Confere um estado inteiro vindo de fora (de outra pessoa da sala). Devolve uma cópia limpa ou null.
  function validar(e) {
    if (!e || typeof e !== 'object' || !idMapaOk(e.mapa) || !Array.isArray(e.marcas) || e.marcas.length > MAX_MARCAS) return null;
    const ids = new Set();
    let killers = 0;
    const marcas = [];
    for (const m of e.marcas) {
      if (!marcaOk(m) || ids.has(m.id)) return null;
      if (m.tipo === 'killer' && ++killers > 1) return null;
      ids.add(m.id);
      marcas.push({ id: m.id, tipo: m.tipo, x: m.x, y: m.y });
    }
    // Estados antigos não têm "posicoes".
    if (e.posicoes !== undefined && (!Array.isArray(e.posicoes) || e.posicoes.length > MAX_POSICOES)) return null;
    const quem = new Set();
    const posicoes = [];
    for (const p of e.posicoes || []) {
      if (!posicaoOk(p) || quem.has(p.quem)) return null;
      quem.add(p.quem);
      posicoes.push({ quem: p.quem, apelido: p.apelido, x: p.x, y: p.y });
    }
    return { mapa: e.mapa, marcas, posicoes };
  }

  return { TIPOS, MAX_MARCAS, MAX_POSICOES, MAX_APELIDO, novo, girar, desgirar, numeroEm, centroDe, aplicar, validar,
    idMapaOk, apelido, quemOk };
});
