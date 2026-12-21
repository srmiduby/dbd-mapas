// Preenche os índices de mapas a partir das pastas, sem apagar o que você editou:
//   public/maps/mapas.json          imagens em public/maps (fora de "privado")
//   public/maps/privado/mapas.json  imagens em public/maps/privado/<Autor>/<Reino>/<Mapa>.png
// Nos dois índices, "arquivo" é relativo a public/maps (no privado começa com "privado/").
// Também gera mapas.js ao lado de cada um, para o app funcionar aberto direto do disco.
// Mede a proporção (largura/altura) de cada imagem e leva "area" e "proporcao" do privado para o
// público (sem a imagem), para todos verem a grade com o mesmo formato. Se o público já tem imagem
// própria (os desenhos), a área do privado vai para "outrasAreas": quem importar aquela imagem
// recebe a área certa. marcos, numeros, centros, emRevisao e campos desconhecidos ficam como estão.
// giroBase segue a regra do grupo (a shack na linha de cima, calculada pelos marcos): se a regra mudar
// o giro, os pontos de "numeros" e "centros" passam para os novos números. O privado recebe o mesmo giroBase.
// Antes de mudar um mapas.json, guarda o anterior em mapas.json.bak (fora do git).
// Uso: npm run mapas   (ou: node scripts/mapas.js --pasta <outra pasta maps>, usado nos testes)
const fs = require('node:fs');
const path = require('node:path');
const Catalogo = require('../public/catalogo.js');

const i = process.argv.indexOf('--pasta');
const PASTA = path.resolve(i > 0 ? process.argv[i + 1] : path.join(__dirname, '..', 'public', 'maps'));
const PRIVADO = path.join(PASTA, 'privado');
const EH_IMAGEM = /\.(png|jpe?g|webp)$/i;

function lerJson(arquivo) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return null;
    console.error(`Não consegui ler ${arquivo}: ${e.message}\nCorrija o arquivo e rode de novo. Nada foi alterado.`);
    process.exit(1);
  }
}
// Caminhos relativos com "/", em ordem. Pula a pasta "privado" quando lê o índice público.
function imagensEm(pasta, pularPrivado, prefixo = '') {
  if (!fs.existsSync(pasta)) return [];
  const r = [];
  for (const d of fs.readdirSync(pasta, { withFileTypes: true })) {
    const rel = prefixo + d.name;
    if (d.isDirectory()) { if (!(pularPrivado && !prefixo && d.name === 'privado')) r.push(...imagensEm(path.join(pasta, d.name), false, rel + '/')); }
    else if (EH_IMAGEM.test(d.name)) r.push(rel);
  }
  return r.sort();
}
function idUnico(base, usados) {
  const b = Catalogo.slug(base) || 'mapa';
  let id = b;
  for (let n = 2; usados.has(id); n++) id = `${b}-${n}`;
  usados.add(id);
  return id;
}
// [privado/]<Autor>/<Reino>/<Mapa>.png -> autor e reino pelas pastas.
function pelasPastas(img) {
  const p = img.replace(/^privado\//, '').split('/');
  return { nome: p[p.length - 1].replace(/\.[^.]+$/, ''), autor: p.length >= 3 ? p[0] : '', reino: p.length >= 2 ? p[p.length - 2] : '' };
}
// Largura e altura lidas do cabeçalho do arquivo (PNG, JPEG ou WebP), sem dependências.
function tamanhoImagem(arquivo) {
  let b;
  try { b = fs.readFileSync(arquivo); } catch { return null; }
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      i += 2 + b.readUInt16BE(i + 2);
    }
    return null;
  }
  if (b.length >= 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const t = b.toString('latin1', 12, 16);
    if (t === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (t === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1 }; }
    if (t === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  }
  return null;
}
const vazio = (v) => v === null || v === undefined || v === '' || v === false;
const novoMapa = (o) => ({ versao: '', autor: '', link: '', arquivo: '', area: null, proporcao: null, numerosNaImagem: false,
  marcos: null, numeros: null, centros: null, giroBase: 0, emRevisao: false, outrasAreas: null, shack: null, main: null, semGrade: false, ...o });
function avisoNome(img) {
  console.log(`Ignorado (renomeie usando só letras, números, espaço e . _ - ( ) ' & ,): ${img}`);
}

const publico = Catalogo.lerIndice(lerJson(path.join(PASTA, 'mapas.json')), { privado: false });
const temPrivado = fs.existsSync(PRIVADO);
const privado = temPrivado ? Catalogo.lerIndice(lerJson(path.join(PRIVADO, 'mapas.json')), { privado: true }) : [];
const usados = new Set([...publico, ...privado].map((m) => m.id));

// ---- Índice público ----
const imgsPub = imagensEm(PASTA, true);
for (const m of publico) {
  if (m.arquivo && !imgsPub.includes(m.arquivo)) { console.log(`Sem imagem agora (arquivo não existe): ${m.arquivo}`); m.arquivo = ''; }
}
for (const img of imgsPub) {
  if (publico.some((m) => m.arquivo === img)) continue;
  if (!Catalogo.caminhoValido(img)) { avisoNome(img); continue; }
  const d = pelasPastas(img);
  const id = Catalogo.reconhecer(img, publico.filter((m) => !m.arquivo));
  let m = publico.find((x) => x.id === id);
  if (m) {
    m.arquivo = img;
    if (!m.autor && d.autor) m.autor = d.autor;
    // Imagem que saiu de "privado" com autorização: leva autor, link, área, posições e o resto junto.
    const antes = privado.find((p) => p.id === m.id);
    if (antes) {
      for (const [k, v] of Object.entries(antes)) {
        if (!['id', 'nome', 'reino', 'versao', 'arquivo'].includes(k) && vazio(m[k]) && !vazio(v)) m[k] = v;
      }
    }
    console.log(`Imagem ligada a "${m.nome}": ${img}`);
  } else {
    m = novoMapa({ id: idUnico(d.nome, usados), nome: d.nome, reino: d.reino || Catalogo.SEM_REINO, autor: d.autor, arquivo: img });
    publico.push(m);
    console.log(`Mapa novo no índice público: ${img} (confira nome e reino no mapas.json)`);
  }
}

// ---- Índice privado ----
let listaPrivada = privado;
if (temPrivado) {
  const imgsPriv = imagensEm(PRIVADO, false, 'privado/');
  listaPrivada = privado.filter((p) => {
    if (!p.arquivo || imgsPriv.includes(p.arquivo)) return true;
    if (publico.some((m) => m.id === p.id && m.arquivo)) { console.log(`Saiu do privado (agora está no público): ${p.nome}`); return false; }
    console.log(`Sem imagem agora (arquivo não existe): ${p.arquivo}`);
    p.arquivo = '';
    return true;
  });
  for (const img of imgsPriv) {
    if (listaPrivada.some((p) => p.arquivo === img)) continue;
    if (!Catalogo.caminhoValido(img)) { avisoNome(img); continue; }
    const d = pelasPastas(img);
    const semImagem = listaPrivada.filter((p) => !p.arquivo);
    const idPriv = Catalogo.reconhecer(img, semImagem);
    const idPub = idPriv ? '' : Catalogo.reconhecer(img, publico.filter((m) => !listaPrivada.some((p) => p.id === m.id && p.arquivo)));
    let p = listaPrivada.find((x) => x.id === idPriv);
    if (p) {
      p.arquivo = img;
      if (!p.autor) p.autor = d.autor;
    } else if (idPub) {
      const m = publico.find((x) => x.id === idPub);
      p = novoMapa({ id: m.id, nome: m.nome, reino: m.reino, versao: m.versao, autor: d.autor, arquivo: img });
      listaPrivada.push(p);
    } else {
      p = novoMapa({ id: idUnico(d.nome, usados), nome: d.nome, reino: d.reino || Catalogo.SEM_REINO, autor: d.autor, arquivo: img });
      listaPrivada.push(p);
      console.log(`Mapa que não está no catálogo (confira nome e reino): ${img}`);
    }
    console.log(`Imagem privada ligada a "${p.nome}": ${img}`);
  }
}

// ---- Proporção de cada imagem ----
for (const m of [...publico, ...listaPrivada]) {
  if (!m.arquivo) continue;
  const t = tamanhoImagem(path.join(PASTA, m.arquivo));
  const prop = t && t.w && t.h ? Catalogo.proporcao(t.w / t.h) : null;
  if (prop) m.proporcao = prop;
  else console.log(`Não consegui ler o tamanho da imagem: ${m.arquivo}`);
}

// ---- O mesmo id nos dois índices; área e proporção vão para o público, sem a imagem ----
for (const p of listaPrivada) {
  let m = publico.find((x) => x.id === p.id);
  if (!m) {
    m = novoMapa({ id: p.id, nome: p.nome, reino: p.reino, versao: p.versao });
    publico.push(m);
    console.log(`Mapa entrou no catálogo público (sem imagem), para a sala achar o mesmo id: ${p.nome}`);
  } else if (Catalogo.normalizar(m.nome + m.reino + m.versao) !== Catalogo.normalizar(p.nome + p.reino + p.versao)) {
    console.log(`Atenção: o id "${p.id}" tem nome ou reino diferente nos dois índices. Deixe iguais.`);
  }
  if (m.arquivo) {
    // O público tem a própria imagem: valem a área e a proporção dele. A do privado fica guardada.
    if (!p.arquivo || !p.area || !p.proporcao) continue;
    const outras = m.outrasAreas ? [...m.outrasAreas] : [];
    const i = outras.findIndex((o) => Catalogo.mesmaProporcao(o.proporcao, p.proporcao));
    const nova = { proporcao: p.proporcao, area: p.area };
    if (i >= 0 && JSON.stringify(outras[i]) === JSON.stringify(nova)) continue;
    if (i >= 0) outras[i] = nova; else outras.push(nova);
    m.outrasAreas = outras;
    console.log(`Área da imagem privada de "${m.nome}" guardada em outrasAreas do índice público.`);
    continue;
  }
  for (const k of ['area', 'proporcao']) {
    if (p[k] && JSON.stringify(p[k]) !== JSON.stringify(m[k])) { m[k] = p[k]; console.log(`${k} de "${m.nome}" copiada para o índice público.`); }
  }
}

// ---- giroBase pela regra; o privado fica com o mesmo do público ----
for (const [i, m] of publico.entries()) {
  const p = listaPrivada.find((x) => x.id === m.id);
  // Os marcos que o app mostra: os do privado, se ele tiver, senão os do público (como em juntar).
  const regra = Catalogo.regraGiroBase(p && p.marcos && p.marcos.length ? p : m);
  if (m.giroBase !== regra) {
    publico[i] = Catalogo.mudarGiroBase(m, regra);
    console.log(`giroBase de "${m.nome}": ${m.giroBase} -> ${regra} (numeros e centros acompanham).`);
  }
  if (p && p.giroBase !== regra) {
    listaPrivada[listaPrivada.indexOf(p)] = Catalogo.mudarGiroBase(p, regra);
  }
}

// Só grava o que mudou. O mapas.json anterior fica em mapas.json.bak.
function gravar(pasta, nome, lista) {
  const json = path.join(pasta, 'mapas.json');
  const espelho = path.join(pasta, 'mapas.js');
  const texto = Catalogo.formatarIndice(lista);
  let antes = null;
  try { antes = fs.readFileSync(json, 'utf8'); } catch {}
  if (antes !== texto) {
    if (antes !== null) fs.writeFileSync(json + '.bak', antes);
    fs.writeFileSync(json, texto);
    console.log(`Gravado ${path.relative(path.dirname(PASTA), json)}` + (antes !== null ? ' (o anterior ficou em mapas.json.bak)' : ''));
  }
  const js = Catalogo.formatarEspelho(nome, lista);
  let jsAntes = null;
  try { jsAntes = fs.readFileSync(espelho, 'utf8'); } catch {}
  if (jsAntes !== js) fs.writeFileSync(espelho, js);
}
gravar(PASTA, 'publico', publico);
console.log(`Índice público: ${publico.length} mapa(s), ${publico.filter((m) => m.arquivo).length} com imagem.`);
if (temPrivado) {
  gravar(PRIVADO, 'privado', listaPrivada);
  console.log(`Índice privado: ${listaPrivada.length} mapa(s), ${listaPrivada.filter((m) => m.arquivo).length} com imagem.`);
}
