// Catálogo de mapas: lê e valida os índices (public/maps/mapas.json e o privado), junta os dois
// e reconhece um mapa pelo nome do arquivo. As funções puras rodam no navegador e no Node.
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Catalogo = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const SEGMENTO = /^[\p{L}\p{N}_][\p{L}\p{N}_ .()'&,-]{0,100}$/u;
  const IMAGEM = /\.(png|jpe?g|webp)$/i;
  const SEM_REINO = 'Sem reino';
  const CAMPOS = ['id', 'nome', 'reino', 'versao', 'autor', 'link', 'arquivo', 'area', 'proporcao', 'numerosNaImagem',
    'marcos', 'numeros', 'centros', 'giroBase', 'emRevisao', 'outrasAreas', 'shack', 'main', 'semGrade'];
  // Campos que só existem em memória (juntar) e nunca vêm de um índice.
  const RESERVADOS = new Set(['url', 'origem', 'oculto', 'outras', '__proto__', 'constructor', 'prototype']);
  // Campos que dependem da imagem: quando o público tem imagem própria, o privado não muda estes.
  // giroBase também: os números de "numeros" e "centros" do público dependem dele.
  const DA_IMAGEM = ['arquivo', 'area', 'proporcao', 'autor', 'link', 'numerosNaImagem', 'semGrade', 'giroBase'];
  const GIROS = [0, 90, 180, 270];
  const TIPOS_MARCO = ['main', 'shack', 'ponto'];
  const MAX_MARCOS = 40;
  // Um marco a mais que isso do ponto (em alturas da área) não entra na call.
  const PERTO = 0.35;
  const CAMPO_EXTRA = /^[A-Za-z_][A-Za-z0-9_]{0,40}$/;
  // Área jogável inteira: a imagem toda.
  const AREA_TODA = Object.freeze({ x: 0, y: 0, largura: 1, altura: 1 });
  const ROMANOS = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6' };

  // Ignora maiúsculas, acentos, espaços, hífens e pontuação.
  function normalizar(t) {
    return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }
  function slug(t) {
    return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  }
  function texto(v, max) {
    return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim() : '';
  }
  function link(v) {
    if (typeof v !== 'string' || v.length > 500) return '';
    try {
      const u = new URL(v.trim());
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
    } catch { return ''; }
  }
  const ok01 = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
  function ponto(p) {
    return p && typeof p === 'object' && ok01(p.x) && ok01(p.y)
      ? { x: Math.round(p.x * 1e4) / 1e4, y: Math.round(p.y * 1e4) / 1e4 } : null;
  }
  // Parte jogável da imagem, de 0 a 1: { x, y, largura, altura }.
  function area(a) {
    if (!a || typeof a !== 'object') return null;
    const { x, y, largura, altura } = a;
    if (![x, y, largura, altura].every(ok01) || largura < .05 || altura < .05 || x + largura > 1.0001 || y + altura > 1.0001) return null;
    const r = (v) => Math.round(v * 1e4) / 1e4;
    return { x: r(x), y: r(y), largura: r(largura), altura: r(altura) };
  }
  const areaDe = (m) => (m && m.area) || AREA_TODA;
  // Nomes escritos sobre o mapa: { tipo: main|shack|ponto, nome, x, y, incerto }, com x e y na área.
  function marcos(v) {
    if (!Array.isArray(v)) return null;
    const r = [];
    for (const k of v.slice(0, MAX_MARCOS)) {
      if (!k || typeof k !== 'object' || !TIPOS_MARCO.includes(k.tipo)) continue;
      const p = ponto(k);
      const nome = texto(k.nome, 24) || (k.tipo === 'ponto' ? '' : k.tipo.toUpperCase());
      if (p && nome) r.push({ tipo: k.tipo, nome, x: p.x, y: p.y, incerto: k.incerto === true });
    }
    return r;
  }
  // Um ponto por número (1 a 9), na área, ou null. Serve para "numeros" (centro do rótulo; null = não
  // mostra o número) e "centros" (onde o numpad marca; null = o número não existe no mapa).
  function numeros(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const r = {};
    for (let n = 1; n <= 9; n++) {
      const x = v[n];
      if (x === null) r[n] = null;
      else if (ponto(x)) r[n] = ponto(x);
    }
    return Object.keys(r).length ? r : null;
  }
  // Área jogável de outras imagens do mesmo mapa (sem a imagem): uma imagem importada com a
  // mesma proporção usa essa área.
  function outrasAreas(v) {
    if (!Array.isArray(v)) return null;
    const r = [];
    for (const o of v.slice(0, 8)) {
      const a = o && area(o.area), p = o && proporcao(o.proporcao);
      if (a && p) r.push({ proporcao: p, area: a });
    }
    return r.length ? r : null;
  }
  // Marcos do mapa; um índice antigo, só com "shack" e "main", vira marcos também.
  function marcosDe(m) {
    if (!m) return [];
    if (Array.isArray(m.marcos) && m.marcos.length) return m.marcos;
    const r = [];
    for (const t of ['main', 'shack']) if (m[t]) r.push({ tipo: t, nome: t.toUpperCase(), x: m[t].x, y: m[t].y, incerto: false });
    return r;
  }
  // Marco certo mais perto de p, contando o formato da área (ar = largura / altura). null se longe.
  function maisPerto(lista, p, ar = 1, limite = PERTO) {
    let melhor = null, dist = Infinity;
    for (const k of lista) {
      if (k.incerto) continue;
      const d = Math.hypot((k.x - p.x) * ar, k.y - p.y);
      if (d < dist) { melhor = k; dist = d; }
    }
    return dist <= limite ? melhor : null;
  }
  const distancia = (a, b, ar = 1) => Math.hypot((a.x - b.x) * ar, a.y - b.y);
  // "perto da MAIN", "perto do JARDIM": main e shack são "da"; nos outros, termina em A = "da".
  function artigo(k) {
    if (k.tipo === 'main' || k.tipo === 'shack') return 'da';
    return /a$/.test(normalizar(k.nome)) ? 'da' : 'do';
  }
  // ---------- giroBase: a shack sempre na linha de cima ----------
  // O mapa aparece girado pelo giroBase (0, 90, 180 ou 270 graus, no sentido do relógio), para todos.
  // O numpad vale nessa orientação. As posições continuam na imagem, sem giro.
  const giroBase = (v) => (GIROS.includes(v) ? v : 0);
  const quartos = (m) => giroBase(m && m.giroBase) / 90;
  function girarPonto(x, y, q) {
    for (let i = 0; i < q; i++) [x, y] = [1 - y, x];
    return { x, y };
  }
  // Número do lugar p (na imagem) com o mapa girado q quartos de volta. Igual a Estado.numeroEm.
  function numeroGirado(p, q) {
    const g = girarPonto(p.x, p.y, q);
    const col = Math.min(2, Math.max(0, Math.floor(g.x * 3)));
    const lin = Math.min(2, Math.max(0, Math.floor(g.y * 3)));
    return (2 - lin) * 3 + col + 1;
  }
  const naLinhaDeCima = (n) => n >= 7;
  // A regra do grupo: o giro que põe todas as shacks em 7, 8 ou 9; havendo mais de um, o que deixa a
  // shack mais perto do topo (a mais baixa delas, quando há várias). Shack no 5 (o 5 não muda com o
  // giro): 0. Sem shack, o mesmo com a main. Sem os dois: 0.
  function regraGiroBase(m) {
    const ks = marcosDe(m);
    let alvo = ks.filter((k) => k.tipo === 'shack');
    if (!alvo.length) alvo = ks.filter((k) => k.tipo === 'main');
    if (!alvo.length || alvo.some((k) => numeroGirado(k, 0) === 5)) return 0;
    let melhor = 0, altura = Infinity;
    for (let q = 0; q < 4; q++) {
      if (!alvo.every((k) => naLinhaDeCima(numeroGirado(k, q)))) continue;
      const h = Math.max(...alvo.map((k) => girarPonto(k.x, k.y, q).y));
      if (h < altura - 1e-9) { melhor = q; altura = h; }
    }
    return melhor * 90;
  }
  // "cima": todas as shacks em 7, 8 ou 9 com o giroBase do mapa. "meio": a shack está no 5. '' nos outros.
  function ondeShack(m) {
    const ss = marcosDe(m).filter((k) => k.tipo === 'shack');
    if (!ss.length) return '';
    if (ss.some((k) => numeroGirado(k, 0) === 5)) return 'meio';
    return ss.every((k) => naLinhaDeCima(numeroGirado(k, quartos(m)))) ? 'cima' : '';
  }
  // Troca o giroBase de um mapa: os pontos de "numeros" e "centros" são os mesmos, só passam para o
  // número que o quadrado deles tem no novo giro (null continua null). Nenhuma posição nova.
  function mudarGiroBase(m, novo) {
    const de = quartos(m), para = giroBase(novo) / 90;
    const trocar = (v) => {
      if (!v) return v;
      const r = {};
      for (const [n, p] of Object.entries(v)) {
        const c = { x: (((n - 1) % 3) + 0.5) / 3, y: (2 - Math.floor((n - 1) / 3) + 0.5) / 3 };
        const naImagem = girarPonto(c.x, c.y, (4 - de) % 4); // meio do quadrado n, na imagem
        r[numeroGirado(naImagem, para)] = p;
      }
      return Object.fromEntries(Object.keys(r).sort().map((k) => [k, r[k]]));
    };
    return { ...m, giroBase: giroBase(novo), numeros: trocar(m.numeros), centros: trocar(m.centros) };
  }

  // Largura / altura da imagem original.
  const proporcao = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= .1 && v <= 10 ? Math.round(v * 1e4) / 1e4 : null);
  // Mesma proporção, com folga de 2% (imagens reexportadas mudam um pixel ou outro).
  const mesmaProporcao = (a, b) => !!a && !!b && Math.abs(a / b - 1) <= .02;

  // Caminho de imagem relativo a public/maps: "Mapa.png", "Autor/Reino/Mapa.png" ou
  // "privado/Autor/Reino/Mapa.png". Nunca sobe de pasta.
  function caminhoValido(c) {
    if (typeof c !== 'string' || c.length > 300 || !IMAGEM.test(c)) return false;
    const partes = c.split('/');
    return partes.length <= 5 && partes.every((p) => SEGMENTO.test(p));
  }
  const ehPrivado = (c) => /^privado\//i.test(c);
  const idValido = (v) => typeof v === 'string' && v.length <= 60 && ID.test(v);

  // Devolve só os mapas válidos, com todos os campos conhecidos validados. Campos desconhecidos
  // são mantidos como estão, para nunca se perderem ao regravar o índice.
  // O índice público recusa arquivos em "privado/"; o privado só aceita arquivos em "privado/".
  function lerIndice(dados, opcoes = {}) {
    const itens = dados && Array.isArray(dados.mapas) ? dados.mapas.slice(0, 1000) : [];
    const ids = new Set();
    const lista = [];
    for (const m of itens) {
      if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
      const nome = texto(m.nome, 80);
      if (!nome) continue;
      const versao = texto(m.versao, 8);
      const id = idValido(m.id) ? m.id : slug(nome + ' ' + versao);
      if (!id || ids.has(id)) continue;
      let arquivo = caminhoValido(m.arquivo) ? m.arquivo : '';
      if (ehPrivado(arquivo) !== !!opcoes.privado) arquivo = '';
      ids.add(id);
      const item = {
        id, nome, reino: texto(m.reino, 60) || SEM_REINO, versao,
        autor: texto(m.autor, 200), link: link(m.link), arquivo,
        area: area(m.area), proporcao: proporcao(m.proporcao), numerosNaImagem: m.numerosNaImagem === true,
        marcos: marcos(m.marcos), numeros: numeros(m.numeros), centros: numeros(m.centros), giroBase: giroBase(m.giroBase),
        emRevisao: m.emRevisao === true,
        outrasAreas: outrasAreas(m.outrasAreas),
        shack: ponto(m.shack), main: ponto(m.main), semGrade: m.semGrade === true,
      };
      for (const k of Object.keys(m)) {
        if (!CAMPOS.includes(k) && !RESERVADOS.has(k) && CAMPO_EXTRA.test(k)) item[k] = m[k];
      }
      lista.push(item);
    }
    return lista;
  }

  const urlDe = (arquivo) => (arquivo ? 'maps/' + arquivo.split('/').map(encodeURIComponent).join('/') : '');

  // Uma imagem do mapa, com o que depende dela.
  function imagem(m, origem) {
    return { origem, arquivo: m.arquivo, url: urlDe(m.arquivo), area: m.area, proporcao: m.proporcao, autor: m.autor,
      link: m.link, numerosNaImagem: m.numerosNaImagem, semGrade: m.semGrade };
  }
  // Junta os dois índices. O privado completa ou substitui o público quando o id é o mesmo.
  // Se o público tem imagem própria (os desenhos), ela continua sendo a padrão: a do privado vai
  // para "outras" (opção "Ver outra imagem") e não muda área, proporção, crédito nem grade.
  // Um mapa sem imagem fica "oculto" (não aparece na escolha) se outro mapa com o mesmo nome e reino tem imagem.
  function juntar(publico, privado = []) {
    const porId = new Map();
    for (const m of publico) porId.set(m.id, { ...m, origem: m.arquivo ? 'publico' : '', outras: [] });
    for (const p of privado) {
      const base = porId.get(p.id);
      if (!base) { porId.set(p.id, { ...p, origem: p.arquivo ? 'privado' : '', outras: [] }); continue; }
      const junto = { ...base, outras: [...base.outras] };
      const publicaManda = !!base.arquivo;
      // Tudo o que o privado preenche vale; o que ele deixa vazio fica como no público.
      for (const [k, v] of Object.entries(p)) {
        if (k === 'id' || (publicaManda && DA_IMAGEM.includes(k))) continue;
        if (v !== null && v !== '' && v !== false && !(Array.isArray(v) && !v.length)) junto[k] = v;
      }
      if (p.arquivo && publicaManda) junto.outras.push(imagem(p, 'privado'));
      // Estes dependem da imagem: se a imagem é a do privado, valem os dele, mesmo "false".
      else if (p.arquivo) Object.assign(junto, { origem: 'privado', semGrade: p.semGrade, numerosNaImagem: p.numerosNaImagem });
      porId.set(p.id, junto);
    }
    const lista = [...porId.values()];
    const comImagem = new Set(lista.filter((m) => m.arquivo).map((m) => normalizar(m.reino + '|' + m.nome)));
    return ordenar(lista.map((m) => ({
      ...m, url: urlDe(m.arquivo), oculto: !m.arquivo && comImagem.has(normalizar(m.reino + '|' + m.nome)),
    })));
  }

  const comparar = (a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true });
  function ordenar(lista) {
    return lista.sort((a, b) => comparar(a.reino, b.reino) || comparar(a.nome, b.nome) || comparar(a.versao, b.versao));
  }

  // Nomes pelos quais um mapa pode aparecer num arquivo. "exatas" incluem a versão;
  // "soltas" são só o nome, para quando existe uma única versão daquele mapa.
  function chaves(m) {
    const nomes = [m.nome, m.nome.replace(/^the\s+/i, '')];
    const v = m.versao.toLowerCase();
    const exatas = new Set([normalizar(m.id)]);
    const soltas = new Set();
    for (const n of nomes) {
      for (const s of m.versao ? [m.versao, ROMANOS[v] || v] : ['']) {
        exatas.add(normalizar(n + s));
        exatas.add(normalizar(m.reino + n + s));
      }
      soltas.add(normalizar(n));
      soltas.add(normalizar(m.reino + n));
    }
    return { exatas, soltas };
  }

  // Acha o id do mapa pelo nome do arquivo (pode vir com pastas). Devolve '' se não tiver certeza.
  function reconhecer(caminho, mapas) {
    const partes = String(caminho).split(/[\\/]/).filter(Boolean);
    const bruto = (partes.pop() || '').replace(/\.[^.]+$/, '');
    const base = normalizar(bruto);
    if (!base) return '';
    // Arquivos de versões antigas ("Badham_Preschool_III") caem no mapa sem a versão.
    const semNumero = normalizar(bruto.replace(/[\s_.-]+(?:i{1,3}|iv|v|[1-5])$/i, ''));
    const pastas = new Set(partes.map(normalizar));
    const ks = mapas.map((m) => [m, chaves(m)]);
    for (const tipo of ['exatas', 'soltas']) {
      const achados = ks.filter(([, k]) => k[tipo].has(base)).map(([m]) => m);
      if (achados.length === 1) return achados[0].id;
      // Mesmo nome em reinos diferentes: usa as pastas como dica do reino.
      const noReino = achados.filter((m) => pastas.has(normalizar(m.reino)));
      if (noReino.length === 1) return noReino[0].id;
      if (achados.length) return '';
    }
    if (semNumero && semNumero !== base) {
      const achados = ks.filter(([, k]) => k.soltas.has(semNumero)).map(([m]) => m);
      const noReino = achados.filter((m) => pastas.has(normalizar(m.reino)));
      if (achados.length === 1) return achados[0].id;
      if (noReino.length === 1) return noReino[0].id;
    }
    return '';
  }

  // Campos conhecidos na ordem de CAMPOS e depois os desconhecidos, na ordem em que vieram.
  function paraGravar(m) {
    const r = Object.fromEntries(CAMPOS.map((k) => [k, m[k] === undefined ? null : m[k]]));
    for (const k of Object.keys(m)) if (!CAMPOS.includes(k) && !RESERVADOS.has(k) && CAMPO_EXTRA.test(k)) r[k] = m[k];
    return r;
  }
  // Formato gravado em disco: um mapa por linha, para ficar fácil de editar à mão.
  function formatarIndice(lista) {
    const linhas = lista.map((m) => '    ' + JSON.stringify(paraGravar(m)));
    return '{\n  "mapas": [\n' + linhas.join(',\n') + (linhas.length ? '\n' : '') + '  ]\n}\n';
  }
  // Cópia em .js para o app funcionar aberto do disco (file://), onde fetch não lê arquivos.
  function formatarEspelho(nome, lista) {
    return '// Gerado por "npm run mapas" a partir do mapas.json ao lado. Não edite.\n' +
      `(self.MAPAS_INDICES = self.MAPAS_INDICES || {})[${JSON.stringify(nome)}] = ` +
      JSON.stringify({ mapas: lista.map(paraGravar) }) + ';\n';
  }

  // Só no navegador: lê um índice por fetch, ou pelo espelho .js quando aberto do disco.
  function carregar(nome) {
    const caminho = nome === 'privado' ? 'maps/privado/mapas' : 'maps/mapas';
    if (location.protocol !== 'file:') {
      return fetch(caminho + '.json', { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    }
    return new Promise((ok) => {
      const s = document.createElement('script');
      s.src = caminho + '.js';
      s.onload = () => ok((self.MAPAS_INDICES || {})[nome] || null);
      s.onerror = () => ok(null);
      document.head.append(s);
    });
  }
  async function carregarTudo() {
    const [pub, priv] = await Promise.all([carregar('publico'), carregar('privado')]);
    const publico = lerIndice(pub, { privado: false });
    const privado = lerIndice(priv, { privado: true });
    return { ok: !!pub, publico, privado, mapas: juntar(publico, privado) };
  }

  return {
    SEM_REINO, CAMPOS, AREA_TODA, PERTO, normalizar, slug, texto, link, ponto, area, areaDe, proporcao, mesmaProporcao,
    marcos, numeros, outrasAreas, marcosDe, maisPerto, distancia, artigo, imagem,
    giroBase, regraGiroBase, ondeShack, mudarGiroBase, numeroGirado,
    caminhoValido, ehPrivado, idValido,
    lerIndice, juntar, ordenar, urlDe, reconhecer, formatarIndice, formatarEspelho, carregarTudo,
  };
});
