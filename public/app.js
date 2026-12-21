'use strict';
const $ = (id) => document.getElementById(id);
const INFO = {
  gen: { nome: 'Gen', letra: 'G', tecla: 'g' },
  totem: { nome: 'Totem', letra: 'T', tecla: 't' },
  gancho: { nome: 'Gancho', letra: 'H', tecla: 'h' },
  portao: { nome: 'Portão', letra: 'P', tecla: 'p' },
  killer: { nome: 'Killer', letra: 'K', tecla: 'k' },
};
const ORDEM = [7, 8, 9, 4, 5, 6, 1, 2, 3];
// Onde pôr a 2ª, 3ª... marca do mesmo número: em volta do centro, sem sair do número nem da parte jogável.
// Anéis cada vez maiores; em cada um, 8 direções (giradas meio passo de um anel para o outro).
const ESPALHAR = [[0, 0]];
[.06, .1, .14, .18, .22].forEach((r, i) => {
  for (let k = 0; k < 8; k++) {
    const ang = (k + (i % 2) / 2) * Math.PI / 4;
    ESPALHAR.push([+(r * Math.cos(ang)).toFixed(4), +(r * Math.sin(ang)).toFixed(4)]);
  }
});
const ESCURO = 24;           // nos desenhos, o fundo fora do mapa tem todas as cores abaixo disso
const NAO_EXISTE = 'Esse número não existe neste mapa';
const TIPOS_IMAGEM = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_IMAGEM = 40 * 1024 * 1024;
const ACERTO_TOQUE = 0.15;   // no treino, tocar a até essa distância (em alturas da área) conta como certo
const noDisco = location.protocol === 'file:';

let estado = Estado.novo();  // compartilhado com a sala: mapa, marcas e posições
let giro = 0;                // só nesta tela, por cima do giroBase do mapa
let tipo = 'gen';
let modo = 'partida';
let tela = 'escolher';
let catalogo = { mapas: [], publico: [], privado: [] };
let porId = new Map();
let importadas = new Map();  // id do mapa -> { url, nome, area }
let pendentes = [];
let sala = null;
let propFoto = 0;            // largura / altura da imagem mostrada (0 = ainda não carregou)
let ajuste = null;           // { id, p1 } enquanto a pessoa marca a área de uma imagem importada
let aqui = false;            // "Estou aqui" esperando o toque no mapa
let favoritos = new Set();

const treino = { nivel: 1, mapa: '', alvo: 5, alvos: [], ponto: null, predio: '', toque: null, ultimo: '',
  revelado: false, inicio: 0, certos: 0, total: 0, seq: 0, soma: 0, travado: false };

// ---------- Utilidades ----------
function avisar(t) { $('aviso').textContent = t; }
function falar(t) { $('call').textContent = t; }
// Cria elementos pelo DOM: todo texto entra como texto, nunca como HTML.
function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('aria-') || k.startsWith('data-')) e.setAttribute(k, v);
    else e[k] = v;
  }
  e.append(...filhos);
  return e;
}
// Ícone do sprite em index.html (desenhos próprios, não são do jogo).
function icone(nome) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('class', 'icone');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  const u = document.createElementNS(ns, 'use');
  u.setAttribute('href', '#i-' + nome);
  s.append(u);
  return s;
}
function lerLocal(chave, padrao) {
  try { const v = JSON.parse(localStorage.getItem('dbdmapas:' + chave)); return v ?? padrao; } catch { return padrao; }
}
function gravarLocal(chave, v) { try { localStorage.setItem('dbdmapas:' + chave, JSON.stringify(v)); } catch {} }
function objetoLocal(chave) { const v = lerLocal(chave, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
function novoId() {
  return [...crypto.getRandomValues(new Uint8Array(10))].map((v) => 'abcdefghijklmnopqrstuvwxyz0123456789'[v % 36]).join('');
}
const sortear = (lista) => lista[Math.floor(Math.random() * lista.length)];
const nomeCompleto = (m) => (m.versao ? `${m.nome} ${m.versao}` : m.nome);
// Mapa pelo id. Um id que não está no catálogo (veio da sala) aparece pelo próprio id, sem imagem.
function mapaPorId(id) {
  if (!id) return null;
  return porId.get(id) || { id, nome: id, reino: '', versao: '', autor: '', link: '', url: '', outras: [], shack: null, main: null, semGrade: false };
}
const mapaAtual = () => mapaPorId(modo === 'treino' ? treino.mapa : estado.mapa);

// ---------- Imagens de um mapa ----------
// Ordem: o desenho público é o padrão; depois a importada e a privada. Sem desenho, a importada vem primeiro.
function opcoesImagem(m) {
  if (!m) return [];
  const daIndice = (o, chave) => ({ chave, url: o.url, importada: false, area: Catalogo.areaDe(o), proporcao: o.proporcao,
    autor: o.autor, link: o.link, numerosNaImagem: o.numerosNaImagem, semGrade: o.semGrade });
  const principal = m.url ? daIndice(m, m.origem || 'publico') : null;
  const outras = (m.outras || []).map((o) => daIndice(o, o.origem));
  const imp = importadas.get(m.id);
  const importada = imp ? { chave: 'importada', url: imp.url, importada: true, areaGuardada: imp.area } : null;
  const lista = principal && principal.chave === 'publico' ? [principal, importada, ...outras] : [importada, principal, ...outras];
  return lista.filter(Boolean);
}
// A imagem que a pessoa escolheu em "Ver outra imagem". O treino usa sempre a padrão.
function imagemDe(m, padrao = false) {
  const ops = opcoesImagem(m);
  if (!ops.length) return null;
  const escolha = padrao ? '' : objetoLocal('imagem')[m.id];
  return ops.find((o) => o.chave === escolha) || ops[0];
}
// Área jogável da imagem mostrada. Grade, cliques, numpad, marcas, nomes e treino valem só dentro dela,
// e as posições são relativas a ela: assim a sala funciona com qualquer imagem do mesmo mapa.
// Numa imagem importada, uma área conhecida só vale se a proporção bater; senão a pessoa ajusta.
function areaAtual(m, img) {
  if (!m) return { area: Catalogo.AREA_TODA, ajustar: false };
  if (!img) return { area: Catalogo.areaDe(m), ajustar: false };
  if (!img.importada) return { area: img.area, ajustar: false };
  if (img.areaGuardada) return { area: img.areaGuardada, ajustar: false };
  const conhecidas = [m, ...(m.outras || []), ...(m.outrasAreas || [])].filter((c) => c.area && c.proporcao);
  if (!conhecidas.length || !propFoto) return { area: Catalogo.AREA_TODA, ajustar: false };
  const c = conhecidas.find((x) => Catalogo.mesmaProporcao(propFoto, x.proporcao));
  return c ? { area: c.area, ajustar: false } : { area: Catalogo.AREA_TODA, ajustar: true };
}
// Largura / altura da área jogável do mapa (para medir distâncias do jeito que se vê).
function formato(m) {
  const a = Catalogo.areaDe(m);
  return ((m && m.proporcao) || 1) * a.largura / a.altura;
}
// ", perto da MAIN" (só marcos certos e não muito longe).
function perto(m, p) {
  const k = Catalogo.maisPerto(Catalogo.marcosDe(m), p, formato(m));
  return k ? `, perto ${Catalogo.artigo(k)} ${k.nome}` : '';
}

// ---------- Parte jogável ----------
// Só nos desenhos: o fundo escuro ligado à borda da imagem é "fora do mapa". Fica numa grade pequena,
// já na área jogável, e vale para qualquer imagem do mesmo mapa. Aberto do disco o navegador não deixa
// ler os pixels: aí não há máscara e tudo conta como jogável.
const mascaras = new Map(); // id -> { w, h, fora } | 'sem' | Promise
function carregarMascara(m) {
  if (!m || m.origem !== 'publico' || !m.url) return Promise.resolve(null);
  const v = mascaras.get(m.id);
  if (v) return v instanceof Promise ? v : Promise.resolve(v === 'sem' ? null : v);
  const pr = (async () => {
    try {
      const img = new Image();
      img.src = m.url;
      await img.decode();
      const a = Catalogo.areaDe(m), W = img.naturalWidth, H = img.naturalHeight;
      const ar = (W * a.largura) / (H * a.altura);
      const w = Math.max(24, Math.min(240, Math.round(120 * Math.sqrt(ar))));
      const h = Math.max(24, Math.min(240, Math.round(120 / Math.sqrt(ar))));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, a.x * W, a.y * H, a.largura * W, a.altura * H, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h).data;
      const fora = new Uint8Array(w * h);
      const fila = [];
      const entrar = (i) => {
        if (fora[i] || Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) >= ESCURO) return;
        fora[i] = 1;
        fila.push(i);
      };
      for (let x = 0; x < w; x++) { entrar(x); entrar((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { entrar(y * w); entrar(y * w + w - 1); }
      while (fila.length) {
        const i = fila.pop(), x = i % w;
        if (x > 0) entrar(i - 1);
        if (x < w - 1) entrar(i + 1);
        if (i >= w) entrar(i - w);
        if (i < (h - 1) * w) entrar(i + w);
      }
      const r = { w, h, fora };
      mascaras.set(m.id, r);
      return r;
    } catch { mascaras.set(m.id, 'sem'); return null; }
  })();
  mascaras.set(m.id, pr);
  return pr;
}
function mascaraPronta(m) {
  const v = m && mascaras.get(m.id);
  return v && v !== 'sem' && !(v instanceof Promise) ? v : null;
}
function jogavel(m, p) {
  const k = mascaraPronta(m);
  if (!k) return true;
  const x = Math.min(k.w - 1, Math.max(0, Math.floor(p.x * k.w)));
  const y = Math.min(k.h - 1, Math.max(0, Math.floor(p.y * k.h)));
  return !k.fora[y * k.w + x];
}
// giroBase do mapa, em quartos de volta: o mapa já abre girado assim, para todos da sala, e o numpad
// (grade, números, calls, treino) vale nessa orientação. As posições continuam guardadas na imagem.
const base = (m) => Catalogo.giroBase(m && m.giroBase) / 90;
const numeroDe = (m, p) => Estado.numeroEm(p.x, p.y, base(m));
// Giro na tela desta pessoa: o giroBase mais o "Girar 90°" dela.
const giroNaTela = (m) => (base(m) + giro) % 4;
// Quadrado da grade (na ordem de ORDEM, que é a da imagem) que tem o número n.
const casaDe = (m, n) => ORDEM.findIndex((k) => numeroDe(m, Estado.centroDe(k)) === n);
// Onde o numpad marca: "centros" do índice, ou o meio do quadrado. null = o número não existe no mapa.
function centroDoNumero(m, n) {
  if (m && m.centros && m.centros[n] !== undefined) return m.centros[n];
  return Estado.centroDe(n, base(m));
}
function lugaresNoNumero(m, n, c) {
  const r = [];
  for (const [dx, dy] of ESPALHAR) {
    const p = { x: c.x + dx, y: c.y + dy };
    if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 || numeroDe(m, p) !== n) continue;
    if ((dx || dy) && !jogavel(m, p)) continue;
    r.push(p);
  }
  return r.length ? r : [c];
}

// ---------- Estado ----------
async function enviar(op) {
  if (!sala) {
    const prox = Estado.aplicar(estado, op);
    if (!prox) return false;
    mudarEstado(prox);
    return true;
  }
  if (sala.enviar(op)) return true;
  avisar('Sem conexão com a sala agora. Nada foi enviado.');
  return false;
}
function mudarEstado(novo) {
  const trocouMapa = novo.mapa !== estado.mapa;
  estado = novo;
  if (trocouMapa && estado.mapa && tela === 'escolher' && modo === 'partida') mostrarTela('mapa');
  else if (tela === 'escolher') montarEscolha();
  desenhar();
}

async function marcar(x, y) { // posição na área, sem giro
  const t = tipo;
  const p = { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
  const m = mapaPorId(estado.mapa);
  if (await enviar({ op: 'marcar', id: novoId(), tipo: t, x: p.x, y: p.y })) falar(`${INFO[t].nome} ${numeroDe(m, p)}${perto(m, p)}`);
}
// O numpad marca pelo número do mapa (com o giroBase), não da tela: com a tela girada, 7 continua sendo o 7.
// Marca no centro do número (índice) e espalha as seguintes em volta, dentro da parte jogável.
function marcarNumero(n) {
  const m = mapaPorId(estado.mapa);
  const c = centroDoNumero(m, n);
  if (!c) { avisar(NAO_EXISTE); falar(NAO_EXISTE); return; }
  const usados = estado.marcas.filter((x) => numeroDe(m, x) === n && !(tipo === 'killer' && x.tipo === 'killer')).length;
  const lugares = lugaresNoNumero(m, n, c);
  const p = lugares[usados % lugares.length];
  marcar(p.x, p.y);
}

// ---------- Estou aqui ----------
function lerApelido() {
  const a = Estado.apelido($('apelido').value);
  $('apelido').value = a;
  if (a) gravarLocal('apelido', a);
  return a;
}
function armarAqui(ligar) {
  if (ligar && !lerApelido()) {
    avisar('Escreva seu apelido (até 12 letras) e toque em "Estou aqui".');
    $('apelido').focus();
    ligar = false;
  }
  aqui = ligar;
  $('estou-aqui').setAttribute('aria-pressed', String(aqui));
  $('quadro').classList.toggle('aqui', aqui);
  if (aqui) falar('Toque onde você está');
}
async function estouAqui(p) {
  armarAqui(false);
  const apelido = lerApelido();
  if (!apelido) return;
  const m = mapaPorId(estado.mapa);
  if (await enviar({ op: 'estou', quem: 'eu', apelido, x: p.x, y: p.y })) falar(`${numeroDe(m, p)}${perto(m, p)}`);
}

// ---------- Escolher o mapa ----------
function mostrarTela(t) {
  // Quem escolheu um mapa no fim da lista não pode abrir o mapa já rolado para baixo.
  if (t !== tela) scrollTo(0, 0);
  tela = t;
  $('escolher').hidden = t !== 'escolher';
  $('tela-mapa').hidden = t !== 'mapa';
  if (t === 'escolher') montarEscolha();
  else desenhar();
}
function visiveis() { return catalogo.mapas.filter((m) => !m.oculto || importadas.has(m.id)); }
function montarEscolha() {
  const q = Catalogo.normalizar($('busca').value);
  const casa = (m) => !q || [m.nome + m.versao, m.reino, m.nome].some((t) => Catalogo.normalizar(t).includes(q));
  const recentes = q ? [] : lerLocal('recentes', []).map((id) => porId.get(id)).filter(Boolean);
  $('recentes-bloco').hidden = !recentes.length;
  $('recentes').replaceChildren(...recentes.map(cartao));
  const grupos = new Map();
  for (const m of visiveis().filter(casa)) {
    if (!grupos.has(m.reino)) grupos.set(m.reino, []);
    grupos.get(m.reino).push(m);
  }
  $('reinos').replaceChildren(...[...grupos].map(([reino, ms]) =>
    el('section', { class: 'reino' }, el('h3', { textContent: reino }), el('div', { class: 'cartoes' }, ...ms.map(cartao)))));
  $('sem-resultado').hidden = grupos.size > 0;
  $('apagar-importadas').hidden = !importadas.size;
  $('voltar').hidden = !estado.mapa;
}
function cartao(m) {
  const img = imagemDe(m);
  const mini = img
    ? el('img', { src: img.url, alt: '', loading: 'lazy', decoding: 'async' })
    : el('span', { class: 'sem-foto' }, icone('grade'), 'Sem imagem');
  const b = el('button', { class: 'cartao' + (m.id === estado.mapa ? ' atual' : ''), type: 'button' },
    el('span', { class: 'miniatura' }, mini),
    el('span', { class: 'nome', textContent: nomeCompleto(m) }));
  if (importadas.has(m.id)) b.append(el('span', { class: 'etiqueta', textContent: 'importada' }));
  if (favoritos.has(m.id)) b.append(el('span', { class: 'estrela', textContent: '★', title: 'Favorito' }));
  b.onclick = () => escolherMapa(m.id);
  return b;
}
async function escolherMapa(id) {
  if (!(await enviar({ op: 'mapa', mapa: id }))) return;
  gravarLocal('recentes', [id, ...lerLocal('recentes', []).filter((x) => x !== id && Estado.idMapaOk(x))].slice(0, 6));
  $('busca').value = '';
  mostrarTela('mapa');
}
function trocarFavorito() {
  const m = mapaAtual();
  if (!m) return;
  if (favoritos.has(m.id)) favoritos.delete(m.id); else favoritos.add(m.id);
  gravarLocal('favoritos', [...favoritos]);
  montarFiltro();
  desenhar();
}

// ---------- Desenho ----------
function gradeEscondida(m, img) {
  const pref = objetoLocal('grade');
  return typeof pref[m.id] === 'boolean' ? pref[m.id] : !!(img && img.semGrade);
}
// Os números ficam onde o índice diz ("numeros"), ou no canto do quadrado. Se "numeros" é null
// (o rótulo não coube no desenho) mas o número existe em "centros", o rótulo vai para o centro.
// Sem os dois, o número não aparece. Cada quadrado (na imagem) mostra o número dele com o giroBase.
function posicionarNumeros(m) {
  const nums = m && m.numeros;
  ORDEM.forEach((k, i) => {
    const n = numeroDe(m, Estado.centroDe(k));
    const b = $('grade').children[i].firstChild;
    b.textContent = n;
    let p = nums ? nums[n] : undefined;
    if (p === null && m.centros && m.centros[n]) p = m.centros[n];
    b.classList.toggle('vazio', p === null);
    b.classList.toggle('no-ponto', !!p);
    const col = (k - 1) % 3, lin = 2 - Math.floor((k - 1) / 3);
    b.style.left = p ? (p.x * 3 - col) * 100 + '%' : '';
    b.style.top = p ? (p.y * 3 - lin) * 100 + '%' : '';
  });
}
function desenhar() {
  if (tela !== 'mapa') return;
  const emTreino = modo === 'treino';
  const m = mapaAtual();
  const img = emTreino ? imagemDe(m, true) : imagemDe(m);
  const foto = $('foto');
  if (img) {
    if (foto.getAttribute('src') !== img.url) { propFoto = 0; foto.src = img.url; }
  } else if (foto.hasAttribute('src')) { foto.removeAttribute('src'); propFoto = 0; }
  foto.hidden = !img;
  if (ajuste && (!m || ajuste.id !== m.id || !img || !img.importada)) ajuste = null;

  const titulo = $('nome-mapa');
  titulo.replaceChildren(m ? nomeCompleto(m) : 'Sem mapa');
  if (m && m.reino) titulo.append(el('small', { textContent: m.reino }));
  // A regra do grupo: a shack na linha de cima (7, 8 ou 9). No treino de main e shack, não: seria a resposta.
  const regra = Catalogo.ondeShack(m);
  if (regra && !(emTreino && treino.nivel !== 3)) {
    titulo.append(el('span', { class: 'regra-shack ' + regra, textContent: regra === 'cima' ? 'Shack em cima' : 'Shack no meio' }));
  }
  $('sem-imagem').hidden = !m || !!img || emTreino;
  $('trocar').hidden = emTreino;
  $('favorito').hidden = !m || !porId.has(m.id);
  const fav = !!m && favoritos.has(m.id);
  $('favorito').setAttribute('aria-pressed', String(fav));
  $('favorito').textContent = fav ? '★' : '☆';
  $('outra-imagem').hidden = emTreino || opcoesImagem(m).length < 2;
  credito(m, img);

  // Durante o ajuste a imagem aparece inteira, para a pessoa marcar os cantos da área.
  const calc = areaAtual(m, img);
  const a = ajuste ? Catalogo.AREA_TODA : calc.area;
  const propImagem = propFoto || (img && !img.importada && img.proporcao) || (!img && m && m.proporcao) || 1;
  const ar = propImagem * a.largura / a.altura;
  foto.style.width = 100 / a.largura + '%';
  foto.style.height = 100 / a.altura + '%';
  foto.style.left = -a.x / a.largura * 100 + '%';
  foto.style.top = -a.y / a.altura * 100 + '%';
  const q = $('quadro');
  const g = giroNaTela(m);
  q.style.setProperty('--giro', g);
  q.style.setProperty('--ar', g % 2 ? 1 / ar : ar);
  q.classList.toggle('deitado', g % 2 === 1);
  q.classList.toggle('sem-foto', !img);
  q.classList.toggle('ajustando', !!ajuste);

  // Imagem importada: avisa se a área não bate e deixa ajustar.
  $('area-importada').hidden = !img || !img.importada || emTreino;
  $('area-aviso').textContent = ajuste
    ? (ajuste.p1 ? 'Agora toque no canto de baixo à direita da área jogável.' : 'Toque no canto de cima à esquerda da área jogável (onde o mapa começa).')
    : calc.ajustar ? 'A proporção desta imagem não bate com a do mapa. Ajuste a área jogável para os números ficarem nos mesmos lugares que para os outros.' : '';
  $('ajustar-area').hidden = !!ajuste;
  $('area-inteira').hidden = !ajuste;
  $('area-cancelar').hidden = !ajuste;

  // Imagem que já traz números desenhados: a nossa grade fica mais forte.
  const numerosDesenho = !!img && !img.importada && img.numerosNaImagem;
  $('aviso-numeros').hidden = !numerosDesenho || emTreino;
  $('aviso-revisao').hidden = !m || !m.emRevisao || emTreino;
  carregarMascara(m);
  // A legenda M/S é das imagens que têm essas letras desenhadas; os nossos desenhos não têm.
  $('legenda').hidden = !img || img.chave !== 'privado';
  const esconder = !!m && gradeEscondida(m, img);
  posicionarNumeros(m);
  $('grade').classList.toggle('escondida', esconder || !!ajuste);
  $('grade').classList.toggle('forte', numerosDesenho);
  $('grade').classList.toggle('sem-numero', emTreino);
  $('esconder-grade').checked = esconder;
  $('esconder-grade').disabled = !m;
  const semNomes = lerLocal('semNomes', false) === true;
  $('esconder-nomes').checked = semNomes;

  // Nomes por cima da imagem (sempre na horizontal). No treino de main e shack, não: seria a resposta.
  const nomes = $('nomes');
  nomes.replaceChildren();
  if (m && !semNomes && !ajuste && !(emTreino && treino.nivel !== 3)) {
    for (const k of Catalogo.marcosDe(m)) {
      const s = el('span', { class: 'nome-marco k-' + k.tipo + (k.incerto ? ' incerto' : ''), textContent: k.nome + (k.incerto ? '?' : '') });
      posicionar(s, k);
      nomes.append(s);
    }
  }

  const caixa = $('marcas');
  caixa.replaceChildren();
  if (ajuste) {
    if (ajuste.p1) { const p = el('span', { class: 'canto' }); posicionar(p, ajuste.p1); caixa.append(p); }
    return;
  }
  if (emTreino) {
    if (treino.ponto && treino.nivel === 3) {
      const p = el('span', { class: 'ponto' });
      posicionar(p, treino.ponto);
      caixa.append(p);
    }
    if (treino.revelado && treino.nivel !== 3) {
      for (const k of treino.alvos) {
        const p = el('span', { class: 'ponto predio', textContent: k.tipo === 'main' ? 'M' : 'S' });
        posicionar(p, k);
        caixa.append(p);
      }
    }
    if (treino.toque) { const t = el('span', { class: 'toque' }); posicionar(t, treino.toque); caixa.append(t); }
    return;
  }
  for (const marca of estado.marcas) {
    const nome = `${INFO[marca.tipo].nome} ${numeroDe(m, marca)}`;
    const b = el('button', { class: 'marca ' + marca.tipo, type: 'button', title: 'Apagar ' + nome, 'aria-label': 'Apagar ' + nome },
      icone(marca.tipo));
    b.onclick = (e) => { e.stopPropagation(); enviar({ op: 'apagar', id: marca.id }); };
    posicionar(b, marca);
    caixa.append(b);
  }
  // Onde cada pessoa da sala está. O apelido é texto de outra pessoa: entra só como texto.
  for (const p of estado.posicoes || []) {
    const s = el('span', { class: 'pessoa', title: p.apelido }, el('i'), el('b', { textContent: p.apelido }));
    posicionar(s, p);
    caixa.append(s);
  }
}
function posicionar(e, p) { e.style.left = p.x * 100 + '%'; e.style.top = p.y * 100 + '%'; }
function credito(m, img) {
  const c = $('credito');
  c.replaceChildren();
  if (!m || !img) return;
  if (img.importada) { c.textContent = 'Imagem importada neste aparelho.'; return; }
  if (!img.autor && !img.link) { c.textContent = 'Imagem sem crédito no índice.'; return; }
  if (img.autor) c.append(img.autor);
  if (img.link) {
    if (img.autor) c.append(' · ');
    let texto = 'fonte';
    try { const u = new URL(img.link); texto = (u.host + u.pathname).replace(/\/$/, ''); } catch {}
    c.append(el('a', { href: img.link, target: '_blank', rel: 'noopener noreferrer', textContent: texto }));
  }
}
function outraImagem() {
  const m = mapaAtual();
  const ops = opcoesImagem(m);
  if (ops.length < 2) return;
  const atual = imagemDe(m).chave;
  const prox = ops[(ops.findIndex((o) => o.chave === atual) + 1) % ops.length];
  const pref = objetoLocal('imagem');
  pref[m.id] = prox.chave;
  gravarLocal('imagem', pref);
  desenhar();
}
$('foto').onload = () => {
  propFoto = $('foto').naturalWidth / $('foto').naturalHeight || 1;
  desenhar();
};
$('foto').onerror = () => { if ($('foto').hasAttribute('src')) avisar('Não consegui abrir a imagem deste mapa.'); };

// ---------- Treino ----------
// Nível 1: tocar onde fica a main ou a shack. Nível 2: dizer o número dela. Nível 3: dizer o número de um ponto.
// Marcos incertos ficam de fora. O filtro deixa treinar só um reino ou só os favoritos.
function filtroTreino() { const f = lerLocal('treinoFiltro', 'todos'); return typeof f === 'string' ? f : 'todos'; }
function mapasDoTreino() {
  const f = filtroTreino();
  // Mapas em revisão ficam fora do treino.
  return visiveis().filter((m) => !m.emRevisao && (f === 'todos' || (f === 'favoritos' ? favoritos.has(m.id) : f === 'reino:' + m.reino)));
}
function perguntasPredio() {
  const r = [];
  for (const m of mapasDoTreino()) {
    for (const t of ['main', 'shack']) {
      const ks = Catalogo.marcosDe(m).filter((k) => k.tipo === t && !k.incerto);
      if (ks.length) r.push({ m, t, ks });
    }
  }
  return r;
}
function montarFiltro() {
  const sel = $('treino-filtro');
  const reinos = [...new Set(visiveis().map((m) => m.reino))];
  const atual = filtroTreino();
  const fav = new Option(`Favoritos (${favoritos.size})`, 'favoritos');
  fav.disabled = !favoritos.size;
  sel.replaceChildren(new Option('Todos os mapas', 'todos'), fav,
    el('optgroup', { label: 'Só um reino' }, ...reinos.map((r) => new Option(r, 'reino:' + r))));
  const valido = [...sel.options].some((o) => o.value === atual && !o.disabled);
  sel.value = valido ? atual : 'todos';
}
function semPergunta(texto) {
  Object.assign(treino, { mapa: '', ponto: null, alvos: [], predio: '', travado: true });
  falar(texto);
  montarNumeros();
  desenhar();
}
function novaPergunta() {
  Object.assign(treino, { travado: false, revelado: false, toque: null, inicio: performance.now() });
  if (treino.nivel === 3) {
    const lista = mapasDoTreino();
    if (!lista.length) { semPergunta('Nenhum mapa neste filtro'); return; }
    const m = sortear(lista);
    // Não sorteia número que não existe (centro null) nem sem área jogável.
    // Sem "centros", um número com "numeros" null também fica de fora.
    const casas = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => centroDoNumero(m, n) && !(!m.centros && m.numeros && m.numeros[n] === null));
    if (!casas.length) { semPergunta('Nenhum número neste mapa'); return; }
    let n, tentativas = 0;
    do n = sortear(casas); while (casas.length > 1 && m.id === treino.mapa && n === treino.alvo && ++tentativas < 20);
    // O ponto fica perto do centro do número e dentro da parte jogável. Sem a máscara pronta, fica no centro.
    const c = centroDoNumero(m, n);
    let ponto = c;
    if (mascaraPronta(m) || !m.url || m.origem !== 'publico') {
      for (let i = 0; i < 40; i++) {
        const p = { x: c.x + (Math.random() - .5) * .18, y: c.y + (Math.random() - .5) * .18 };
        if (numeroDe(m, p) === n && jogavel(m, p)) { ponto = p; break; }
      }
    }
    Object.assign(treino, { mapa: m.id, alvo: n, alvos: [], predio: '', ponto });
    falar('Qual é o número?');
  } else {
    const opcoes = perguntasPredio();
    if (!opcoes.length) { semPergunta('Nenhum mapa com main ou shack neste filtro'); return; }
    let o, tentativas = 0;
    do o = sortear(opcoes);
    while (opcoes.length > 1 && o.m.id + o.t === treino.ultimo && ++tentativas < 20);
    const k = o.ks[0];
    Object.assign(treino, { ultimo: o.m.id + o.t, mapa: o.m.id, predio: o.t, alvos: o.ks, ponto: k, alvo: numeroDe(o.m, k) });
    falar(treino.nivel === 1 ? `Toque onde fica a ${o.t}` : `Em que número fica a ${o.t}?`);
  }
  montarNumeros();
  desenhar();
}
function revelar(acertou, n, texto) {
  treino.travado = true;
  treino.revelado = true;
  treino.total++;
  if (acertou) { treino.certos++; treino.seq++; treino.soma += performance.now() - treino.inicio; } else treino.seq = 0;
  desenhar();
  $('grade').children[casaDe(mapaPorId(treino.mapa), n)].className = 'certo';
  falar(texto);
  placar();
  const rodada = treino.total;
  setTimeout(() => {
    if (modo === 'treino' && treino.total === rodada && treino.travado) novaPergunta();
  }, acertou ? 900 : 2200);
}
// Níveis 2 e 3: a pessoa diz o número.
function responder(n) {
  if (treino.travado || treino.nivel === 1 || !treino.mapa) return;
  if (treino.nivel === 2) {
    const certo = treino.alvos.find((k) => numeroDe(mapaPorId(treino.mapa), k) === n);
    const alvo = certo ? n : treino.alvo;
    revelar(!!certo, alvo, certo ? `Isso, ${alvo}` : `A ${treino.predio} fica no ${alvo}, não ${n}`);
  } else {
    const acertou = n === treino.alvo;
    revelar(acertou, treino.alvo, acertou ? `Isso, ${treino.alvo}` : `Era ${treino.alvo}, não ${n}`);
  }
}
// Nível 1: a pessoa toca no mapa.
function responderToque(p) {
  if (treino.travado || treino.nivel !== 1 || !treino.mapa) return;
  const m = mapaPorId(treino.mapa);
  const ar = formato(m);
  let melhor = treino.alvos[0];
  for (const k of treino.alvos) if (Catalogo.distancia(k, p, ar) < Catalogo.distancia(melhor, p, ar)) melhor = k;
  treino.toque = p;
  const acertou = Catalogo.distancia(melhor, p, ar) <= ACERTO_TOQUE;
  const n = numeroDe(m, melhor);
  revelar(acertou, n, acertou ? `Isso, a ${treino.predio} fica no ${n}` : `A ${treino.predio} fica aqui, no ${n}`);
}
function placar() {
  $('acertos').textContent = `${treino.certos}/${treino.total}`;
  $('sequencia').textContent = treino.seq;
  $('tempo').textContent = treino.certos ? (treino.soma / treino.certos / 1000).toFixed(1).replace('.', ',') + ' s' : '–';
}
function dicaTreino() {
  $('treino-dica').textContent = [
    'Toque no mapa onde fica a main ou a shack. Vale chegar perto.',
    'Diga em que número fica a main ou a shack.',
    'Diga em que número está o ponto vermelho.',
  ][treino.nivel - 1];
  $('teclado').hidden = treino.nivel === 1;
}
function trocarNivel(n) {
  Object.assign(treino, { nivel: n, certos: 0, total: 0, seq: 0, soma: 0, ultimo: '' });
  for (const b of $('niveis').children) b.setAttribute('aria-pressed', String(Number(b.dataset.nivel) === n));
  dicaTreino();
  placar();
  novaPergunta();
}
function trocarModo(m) {
  modo = m;
  armarAqui(false);
  $('aba-partida').setAttribute('aria-pressed', String(m === 'partida'));
  $('aba-treino').setAttribute('aria-pressed', String(m === 'treino'));
  $('painel-partida').hidden = m !== 'partida';
  $('painel-treino').hidden = m !== 'treino';
  montarNumeros();
  if (m === 'treino') {
    for (const x of mapasDoTreino()) carregarMascara(x);
    mostrarTela('mapa');
    trocarNivel(treino.nivel);
    return;
  }
  falar('Escolha o tipo e aperte um número');
  mostrarTela(estado.mapa ? 'mapa' : 'escolher');
}

// ---------- Importar imagens ----------
async function carregarImportadas() {
  for (const v of importadas.values()) URL.revokeObjectURL(v.url);
  importadas = new Map();
  try {
    for (const r of await Imagens.todas()) importadas.set(r.id, { url: URL.createObjectURL(r.blob), nome: r.nome, area: Catalogo.area(r.area) });
  } catch { avisar('Não consegui ler as imagens importadas.'); }
}
// Quem acabou de importar quer ver a imagem: ela passa a ser a escolhida naquele mapa.
function preferirImportada(ids) {
  const pref = objetoLocal('imagem');
  for (const id of ids) pref[id] = 'importada';
  gravarLocal('imagem', pref);
}
const ehImagem = (f) => f.size <= MAX_IMAGEM && (TIPOS_IMAGEM.includes(f.type) || (!f.type && /\.(png|jpe?g|webp)$/i.test(f.name)));
async function importar(arquivos) {
  const lista = [...arquivos].filter(ehImagem);
  if (!lista.length) { avisar('Nenhuma imagem PNG, JPG ou WEBP nesses arquivos.'); return; }
  const candidatos = visiveis();
  const naoReconhecidos = [];
  const salvas = [];
  try {
    for (const f of lista) {
      const id = Catalogo.reconhecer(f.webkitRelativePath || f.name, candidatos);
      if (id) { await Imagens.salvar(id, f, f.name); salvas.push(id); } else naoReconhecidos.push(f);
    }
  } catch { avisar('Não consegui guardar as imagens neste aparelho.'); }
  preferirImportada(salvas);
  await carregarImportadas();
  $('importar-opcoes').hidden = true;
  $('importar').setAttribute('aria-expanded', 'false');
  avisar(`${salvas.length} imagem(ns) importada(s).` + (naoReconhecidos.length ? ` ${naoReconhecidos.length} sem mapa reconhecido.` : ''));
  mostrarPendentes(naoReconhecidos);
  montarEscolha();
  desenhar();
}
function mostrarPendentes(arquivos) {
  pendentes = arquivos;
  $('pendentes').hidden = !arquivos.length;
  $('pendentes-lista').replaceChildren(...arquivos.map((f) => {
    const sel = el('select', { 'aria-label': 'Mapa para ' + f.name });
    sel.add(new Option('Ignorar este arquivo', ''));
    const grupos = new Map();
    for (const m of visiveis()) {
      if (!grupos.has(m.reino)) { grupos.set(m.reino, el('optgroup', { label: m.reino })); sel.append(grupos.get(m.reino)); }
      grupos.get(m.reino).append(new Option(nomeCompleto(m), m.id));
    }
    return el('li', {}, el('span', { class: 'arquivo', textContent: f.name }), sel);
  }));
}
$('pendentes-salvar').onclick = async () => {
  const selects = [...$('pendentes-lista').querySelectorAll('select')];
  const salvas = [];
  try {
    for (const [i, s] of selects.entries()) {
      if (s.value && porId.has(s.value)) { await Imagens.salvar(s.value, pendentes[i], pendentes[i].name); salvas.push(s.value); }
    }
  } catch { avisar('Não consegui guardar as imagens neste aparelho.'); }
  preferirImportada(salvas);
  mostrarPendentes([]);
  await carregarImportadas();
  montarEscolha();
  desenhar();
};
$('pendentes-cancelar').onclick = () => mostrarPendentes([]);
$('importar').onclick = () => {
  const abrir = $('importar-opcoes').hidden;
  $('importar-opcoes').hidden = !abrir;
  $('importar').setAttribute('aria-expanded', String(abrir));
};
$('escolher-imagens').onclick = () => $('arquivos').click();
$('escolher-pasta').onclick = () => $('pasta').click();
for (const id of ['arquivos', 'pasta']) {
  $(id).onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) importar(fs); };
}
$('importar-este').onclick = () => $('arquivo-este').click();
$('arquivo-este').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  const id = estado.mapa;
  if (!f || !id) return;
  if (!ehImagem(f)) { avisar('Escolha uma imagem PNG, JPG ou WEBP.'); return; }
  try { await Imagens.salvar(id, f, f.name); } catch { avisar('Não consegui guardar a imagem neste aparelho.'); return; }
  preferirImportada([id]);
  await carregarImportadas();
  desenhar();
};
$('apagar-importadas').onclick = async () => {
  if (!confirm('Apagar todas as imagens importadas deste aparelho?')) return;
  try { await Imagens.apagarTodas(); } catch {}
  await carregarImportadas();
  avisar('Imagens importadas apagadas.');
  montarEscolha();
  desenhar();
};

// ---------- Sala ----------
const AVISOS_SALA = {
  conectando: ['espera', 'Conectando à sala…'],
  aberta: ['ok', ''],
  conectado: ['ok', ''],
  reconectando: ['espera', 'A conexão caiu. Reconectando…'],
  'sem-dono': ['erro', 'O dono da sala não está conectado. Tentando de novo…'],
  'dono-saiu': ['erro', 'O dono saiu da sala. Tentando reconectar…'],
  'ja-tem-dono': ['espera', 'Este código já tem outro dono. Entrando como convidado…'],
  cheia: ['erro', `A sala está cheia (máximo de ${Sala.MAX_PESSOAS} pessoas).`],
  erro: ['erro', 'Não consegui abrir a sala neste navegador.'],
};
const chaveDono = (codigo) => 'dbdmapas:dono:' + codigo;
function mostrarPessoas(n) { $('sala-pessoas').textContent = n === 1 ? '1 pessoa' : `${n} pessoas`; }
function entrar(codigo, dono) {
  if (sala) sala.sair();
  let guardado = null;
  try { guardado = Estado.validar(JSON.parse(sessionStorage.getItem(chaveDono(codigo)))); } catch {}
  // Quem criou a sala e recarregou a página volta como dono, com o estado que tinha.
  const souDono = dono || !!guardado;
  $('sala-codigo').textContent = 'Sala ' + codigo;
  $('sala-pessoas').textContent = '';
  telaSala(true);
  history.replaceState(null, '', '?sala=' + codigo);
  sala = Sala.abrir({
    codigo,
    dono: souDono,
    estado: guardado || estado,
    aoMudar(e, pessoas, eDono) {
      if (eDono) { try { sessionStorage.setItem(chaveDono(codigo), JSON.stringify(e)); } catch {} }
      mostrarPessoas(pessoas);
      mudarEstado(e);
    },
    aoPessoas: mostrarPessoas,
    aoStatus(s) {
      const [cor, texto] = AVISOS_SALA[s] || AVISOS_SALA.erro;
      $('sala-estado').className = 'ponto-estado ' + cor;
      $('sala-estado').title = texto || 'Conectado';
      $('assumir').hidden = !(s === 'sem-dono' || s === 'dono-saiu');
      if (cor !== 'ok') $('sala-pessoas').textContent = '';
      avisar(texto);
    },
  });
}
function telaSala(dentro) {
  $('criar-sala').hidden = dentro;
  $('sala-info').hidden = !dentro;
}
function sairDaSala() {
  if (!sala) return;
  try { sessionStorage.removeItem(chaveDono(sala.codigo)); } catch {}
  sala.sair();
  sala = null;
  telaSala(false);
  avisar('');
  history.replaceState(null, '', location.pathname);
  // Fora da sala, as posições dos outros não valem mais.
  mudarEstado({ ...estado, posicoes: [] });
}
$('criar-sala').onclick = () => entrar(Sala.novoCodigo(), true);
$('sair').onclick = sairDaSala;
$('assumir').onclick = () => { if (sala) sala.assumir(); };
$('copiar').onclick = async () => {
  const link = location.origin + location.pathname + '?sala=' + sala.codigo;
  try {
    await navigator.clipboard.writeText(link);
    avisar('Link copiado. Quem abrir entra na sala.');
  } catch { avisar('Copie o link pela barra de endereço.'); }
};
// O dono avisa que está saindo (fechar a aba ou recarregar).
addEventListener('pagehide', () => { if (sala) sala.sair(); });
// Página restaurada do cache do navegador: a sala já foi encerrada, então recarrega.
addEventListener('pageshow', (e) => { if (e.persisted && sala) location.reload(); });

// ---------- Controles ----------
function montarNumeros() {
  $('grade').replaceChildren(...ORDEM.map((n) => el('span', {}, el('b', { textContent: n }))));
}
function escolherTipo(t) {
  tipo = t;
  for (const b of $('tipos').children) b.setAttribute('aria-pressed', String(b.dataset.tipo === t));
}
function girarTela() { giro = (giro + 1) % 4; desenhar(); }
function desfazer() { const u = estado.marcas.at(-1); if (u) enviar({ op: 'apagar', id: u.id }); }

for (const [t, i] of Object.entries(INFO)) {
  const b = el('button', { type: 'button', 'data-tipo': t, class: 'tipo ' + t },
    el('span', { class: 'selo' }, icone(t)), el('span', { textContent: i.nome }), el('kbd', { textContent: i.letra }));
  b.onclick = () => escolherTipo(t);
  $('tipos').append(b);
}
for (const n of ORDEM) {
  const b = el('button', { type: 'button', textContent: n });
  b.onclick = () => responder(n);
  $('teclado').append(b);
}
// O quadro mostra só a área jogável, então o clique já cai dentro dela.
$('quadro').onclick = (e) => {
  if (e.target.closest('button')) return;
  const r = $('quadro').getBoundingClientRect();
  const sx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const sy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  const p = Estado.desgirar(sx, sy, giroNaTela(mapaAtual())); // da tela para a área (sem giro)
  if (ajuste) { marcarCanto(p); return; }
  // Toque no fundo escuro, fora do mapa: não marca nada.
  if (!jogavel(mapaAtual(), p)) { avisar('Fora do mapa: toque na parte jogável.'); return; }
  if (modo === 'treino') { responderToque(p); return; }
  if (aqui) { estouAqui(p); return; }
  marcar(p.x, p.y);
};
// ---------- Ajustar a área de uma imagem importada ----------
async function marcarCanto(p) {
  if (!ajuste.p1) { ajuste.p1 = p; desenhar(); return; }
  const area = Catalogo.area({ x: Math.min(ajuste.p1.x, p.x), y: Math.min(ajuste.p1.y, p.y),
    largura: Math.abs(p.x - ajuste.p1.x), altura: Math.abs(p.y - ajuste.p1.y) });
  if (!area) { avisar('Área pequena demais. Toque de novo nos dois cantos.'); ajuste.p1 = null; desenhar(); return; }
  await guardarArea(ajuste.id, area);
}
async function guardarArea(id, area) {
  ajuste = null;
  try { await Imagens.salvarArea(id, area); } catch { avisar('Não consegui guardar a área neste aparelho.'); }
  await carregarImportadas();
  avisar('Área jogável guardada para esta imagem.');
  desenhar();
}
$('ajustar-area').onclick = () => {
  const id = estado.mapa;
  if (id && modo === 'partida') { ajuste = { id, p1: null }; desenhar(); }
};
$('area-inteira').onclick = () => { if (ajuste) guardarArea(ajuste.id, Catalogo.AREA_TODA); };
$('area-cancelar').onclick = () => { ajuste = null; desenhar(); };
$('girar').onclick = girarTela;
$('desfazer').onclick = desfazer;
$('limpar').onclick = () => enviar({ op: 'limpar' });
$('trocar').onclick = () => mostrarTela('escolher');
$('voltar').onclick = () => mostrarTela('mapa');
$('favorito').onclick = trocarFavorito;
$('outra-imagem').onclick = outraImagem;
$('estou-aqui').onclick = () => armarAqui(!aqui);
$('apelido').onchange = lerApelido;
$('busca').oninput = montarEscolha;
$('esconder-grade').onchange = (e) => {
  const m = mapaAtual();
  if (!m) return;
  const pref = objetoLocal('grade');
  pref[m.id] = e.target.checked;
  gravarLocal('grade', pref);
  desenhar();
};
$('esconder-nomes').onchange = (e) => { gravarLocal('semNomes', e.target.checked); desenhar(); };
$('treino-filtro').onchange = (e) => { gravarLocal('treinoFiltro', e.target.value); trocarNivel(treino.nivel); };
$('aba-partida').onclick = () => trocarModo('partida');
$('aba-treino').onclick = () => trocarModo('treino');
for (const b of $('niveis').children) b.onclick = () => trocarNivel(Number(b.dataset.nivel));

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.target.matches('input, select, textarea')) return;
  if (tela !== 'mapa') return;
  // "code" funciona com o NumLock ligado ou desligado.
  const num = e.code.match(/^(?:Numpad|Digit)([1-9])$/);
  if (num) {
    e.preventDefault();
    if (modo === 'treino') responder(Number(num[1])); else marcarNumero(Number(num[1]));
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 'r') { girarTela(); return; }
  if (modo !== 'partida') return;
  const t = Object.keys(INFO).find((x) => INFO[x].tecla === k);
  if (t) escolherTipo(t);
  else if (k === 'z') desfazer();
  else if (k === 'e') armarAqui(!aqui);
});

// ---------- Início ----------
montarNumeros();
escolherTipo('gen');
$('apelido').value = Estado.apelido(lerLocal('apelido', ''));
favoritos = new Set((Array.isArray(lerLocal('favoritos', [])) ? lerLocal('favoritos', []) : []).filter((id) => Estado.idMapaOk(id) && id));
$('escolher-pasta').hidden = !('webkitdirectory' in $('pasta')) || matchMedia('(pointer: coarse)').matches;
dicaTreino();
mostrarTela('escolher');
(async () => {
  const [cat] = await Promise.all([Catalogo.carregarTudo(), carregarImportadas()]);
  catalogo = cat;
  porId = new Map(cat.mapas.map((m) => [m.id, m]));
  if (!cat.ok) avisar('Não consegui carregar a lista de mapas.');
  montarFiltro();
  if (modo === 'treino') novaPergunta();
  else if (tela === 'escolher') montarEscolha(); else desenhar();
})();
if (noDisco) $('sala').hidden = true;
else {
  const c = new URLSearchParams(location.search).get('sala');
  if (Sala.codigoValido(c)) entrar(c, false);
  else if (c) avisar('Link de sala inválido.');
}
