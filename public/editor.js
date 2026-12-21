'use strict';
// Editor de shack e main: clique na imagem, depois exporte o índice (público ou privado) em JSON.
// As alterações ficam guardadas neste navegador até você exportar ou descartar.
const $ = (id) => document.getElementById(id);
const ORDEM = [7, 8, 9, 4, 5, 6, 1, 2, 3];
const CHAVE = 'dbdmapas:editor';

let catalogo = { publico: [], privado: [], mapas: [] };
let importadas = new Map();
let edicoes = {};           // id -> { shack, main, semGrade }
let predio = 'shack';
let propFoto = 0;

function avisar(t) { $('aviso').textContent = t; }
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
function lerEdicoes() {
  try {
    const d = JSON.parse(localStorage.getItem(CHAVE)) || {};
    const r = {};
    for (const [id, v] of Object.entries(d)) {
      if (!Catalogo.idValido(id) || !v || typeof v !== 'object') continue;
      r[id] = { shack: Catalogo.ponto(v.shack), main: Catalogo.ponto(v.main), semGrade: v.semGrade === true };
    }
    return r;
  } catch { return {}; }
}
function gravarEdicoes() {
  try { localStorage.setItem(CHAVE, JSON.stringify(edicoes)); } catch {}
  const n = Object.keys(edicoes).length;
  $('alteracoes').textContent = n ? `${n} mapa(s) com alterações ainda não exportadas.` : 'Nenhuma alteração.';
}

const atual = () => catalogo.mapas.find((m) => m.id === $('mapa').value);
const base = (m) => Catalogo.giroBase(m && m.giroBase) / 90;
const xy = (p) => [p.x, p.y];
const temMarcos = (m) => !!m && Array.isArray(m.marcos) && m.marcos.length > 0;
// Em qual índice o mapa mora: o público, se tem desenho ou marcos; senão o privado, quando tem o mesmo id.
function indiceDe(id) {
  const pub = catalogo.publico.find((m) => m.id === id);
  if (pub && (pub.arquivo || temMarcos(pub))) return 'publico';
  return catalogo.privado.some((m) => m.id === id) ? 'privado' : 'publico';
}
function primeiro(m, tipo) {
  const k = Catalogo.marcosDe(m).find((x) => x.tipo === tipo);
  return k ? { x: k.x, y: k.y } : null;
}
function valores(m) {
  const e = edicoes[m.id];
  return e || { shack: primeiro(m, 'shack'), main: primeiro(m, 'main'), semGrade: m.semGrade };
}
// Aplica uma edição a um mapa do índice. Com marcos, muda só o primeiro marco daquele tipo, e só se a posição mudou.
function comEdicao(m, e) {
  if (!temMarcos(m)) return { ...m, ...e };
  let marcos = [...m.marcos];
  for (const t of ['main', 'shack']) {
    const i = marcos.findIndex((k) => k.tipo === t);
    const antes = i >= 0 ? marcos[i] : null;
    if (!e[t]) { if (antes) marcos = marcos.filter((_, j) => j !== i); continue; }
    if (antes && antes.x === e[t].x && antes.y === e[t].y) continue;
    const novo = { tipo: t, nome: antes ? antes.nome : t.toUpperCase(), x: e[t].x, y: e[t].y, incerto: false };
    if (antes) marcos[i] = novo; else marcos.push(novo);
  }
  return { ...m, marcos, semGrade: e.semGrade };
}
function editar(mudanca) {
  const m = atual();
  if (!m) return;
  edicoes[m.id] = { ...valores(m), ...mudanca };
  gravarEdicoes();
  desenhar();
}

function desenhar() {
  const m = atual();
  const imp = m && importadas.get(m.id);
  const url = imp ? imp.url : m && m.url;
  const foto = $('foto');
  if (url) { if (foto.getAttribute('src') !== url) { propFoto = 0; foto.src = url; } }
  else if (foto.hasAttribute('src')) { foto.removeAttribute('src'); propFoto = 0; }
  foto.hidden = !url;
  $('sem-imagem').hidden = !!url || !m;
  // Shack e main ficam relativos à área jogável, como as marcas da sala.
  let a = Catalogo.areaDe(m);
  if (imp) a = imp.area || (Catalogo.mesmaProporcao(propFoto, m && m.proporcao) ? a : Catalogo.AREA_TODA);
  foto.style.width = 100 / a.largura + '%';
  foto.style.height = 100 / a.altura + '%';
  foto.style.left = -a.x / a.largura * 100 + '%';
  foto.style.top = -a.y / a.altura * 100 + '%';
  const prop = propFoto || (m && m.proporcao) || 1;
  // O mapa aparece no giroBase, como no app; os números da grade também.
  const g = base(m);
  $('quadro').style.setProperty('--ar', g % 2 ? a.altura / (prop * a.largura) : prop * a.largura / a.altura);
  $('quadro').style.setProperty('--giro', g);
  $('quadro').classList.toggle('deitado', g % 2 === 1);
  ORDEM.forEach((k, i) => { $('grade').children[i].firstChild.textContent = Estado.numeroEm(...xy(Estado.centroDe(k)), g); });
  if (!m) return;
  const v = valores(m);
  $('grade').classList.toggle('escondida', v.semGrade);
  $('sem-grade').checked = v.semGrade;
  const caixa = $('marcas');
  caixa.replaceChildren();
  for (const p of ['shack', 'main']) {
    if (!v[p]) continue;
    const s = el('span', { class: 'predio-marca ' + p, textContent: p === 'shack' ? 'S' : 'M', title: p });
    s.style.left = v[p].x * 100 + '%';
    s.style.top = v[p].y * 100 + '%';
    caixa.append(s);
  }
  const onde = (p) => (v[p] ? `${p} no ${Estado.numeroEm(v[p].x, v[p].y, g)}` : `${p} sem posição`);
  // Se a shack mudar de lugar, "npm run mapas" recalcula o giroBase pela regra.
  const regra = Catalogo.regraGiroBase(comEdicao(m, v));
  $('onde').textContent = `${onde('shack')} · ${onde('main')} · vai para o índice ${indiceDe(m.id)}` +
    (regra !== Catalogo.giroBase(m.giroBase) ? ` · o giroBase vai de ${Catalogo.giroBase(m.giroBase)} para ${regra} ao rodar npm run mapas` : '') +
    (imp && !m.url ? ' (medido numa imagem importada)' : '');
  $('call').textContent = `Clique onde fica a ${predio}`;
}

function escolherPredio(p) {
  predio = p;
  for (const b of $('modos').children) b.setAttribute('aria-pressed', String(b.dataset.predio === p));
  desenhar();
}

// Índice com as alterações aplicadas, no formato de mapas.json.
function exportar(qual) {
  const lista = catalogo[qual].map((m) => (edicoes[m.id] && indiceDe(m.id) === qual ? comEdicao(m, edicoes[m.id]) : m));
  return Catalogo.formatarIndice(Catalogo.lerIndice({ mapas: lista }, { privado: qual === 'privado' }));
}
function baixar(qual) {
  const url = URL.createObjectURL(new Blob([exportar(qual)], { type: 'application/json' }));
  const a = el('a', { href: url, download: 'mapas.json' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  avisar(`Baixado. Substitua public/maps/${qual === 'privado' ? 'privado/' : ''}mapas.json e rode npm run mapas.`);
}
async function copiar(qual) {
  try { await navigator.clipboard.writeText(exportar(qual)); avisar('JSON copiado.'); }
  catch { avisar('Não consegui copiar. Use o botão de baixar.'); }
}

$('quadro').onclick = (e) => {
  if (!atual() || $('foto').hidden) return;
  const r = $('quadro').getBoundingClientRect();
  const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  editar({ [predio]: Catalogo.ponto(Estado.desgirar(x, y, base(atual()))) }); // da tela para a imagem
};
$('foto').onload = () => { propFoto = $('foto').naturalWidth / $('foto').naturalHeight || 1; desenhar(); };
$('mapa').onchange = desenhar;
for (const b of $('modos').children) b.onclick = () => escolherPredio(b.dataset.predio);
$('apagar-shack').onclick = () => editar({ shack: null });
$('apagar-main').onclick = () => editar({ main: null });
$('sem-grade').onchange = (e) => editar({ semGrade: e.target.checked });
$('baixar-publico').onclick = () => baixar('publico');
$('baixar-privado').onclick = () => baixar('privado');
$('copiar-publico').onclick = () => copiar('publico');
$('copiar-privado').onclick = () => copiar('privado');
$('descartar').onclick = () => {
  if (!confirm('Descartar todas as alterações não exportadas?')) return;
  edicoes = {};
  gravarEdicoes();
  desenhar();
};
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.target.matches('input, select, textarea')) return;
  if (e.key.toLowerCase() === 's') escolherPredio('shack');
  else if (e.key.toLowerCase() === 'm') escolherPredio('main');
});

(async () => {
  $('grade').replaceChildren(...ORDEM.map((n) => el('span', {}, el('b', { textContent: n }))));
  edicoes = lerEdicoes();
  catalogo = await Catalogo.carregarTudo();
  if (!catalogo.ok) avisar('Não consegui carregar public/maps/mapas.json.');
  try { for (const r of await Imagens.todas()) importadas.set(r.id, { url: URL.createObjectURL(r.blob), area: Catalogo.area(r.area) }); } catch {}
  const grupos = new Map();
  for (const m of catalogo.mapas) {
    if (!grupos.has(m.reino)) { grupos.set(m.reino, el('optgroup', { label: m.reino })); $('mapa').append(grupos.get(m.reino)); }
    const tem = m.url || importadas.has(m.id);
    grupos.get(m.reino).append(new Option((m.versao ? `${m.nome} ${m.versao}` : m.nome) + (tem ? '' : ' (sem imagem)'), m.id));
  }
  const primeiro = catalogo.mapas.find((m) => m.url || importadas.has(m.id));
  if (primeiro) $('mapa').value = primeiro.id;
  const temPrivado = catalogo.privado.length > 0;
  $('baixar-privado').hidden = !temPrivado;
  $('copiar-privado').hidden = !temPrivado;
  gravarEdicoes();
  escolherPredio('shack');
})();
