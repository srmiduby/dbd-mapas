// Sala sem servidor próprio, com PeerJS (WebRTC).
// Quem cria a sala é o dono: guarda o estado oficial, valida cada operação com Estado.aplicar
// e manda o estado para todos. O servidor público do PeerJS só apresenta as pessoas; os dados
// vão direto entre os navegadores. Tudo o que chega dos outros é tratado como não confiável.
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./estado.js'));
  else raiz.Sala = fabrica(raiz.Estado);
})(typeof self !== 'undefined' ? self : this, function (Estado) {
  const VERSAO_PEERJS = '1.5.5';
  const SCRIPT_PEERJS = `vendor/peerjs-${VERSAO_PEERJS}.min.js`;
  const PREFIXO = 'dbdmapas-sala-';
  const LETRAS = 'abcdefghjkmnpqrstuvwxyz23456789';
  const CODIGO = /^[a-z0-9]{6,16}$/;
  const MAX_PESSOAS = 12;
  const MAX_OPS = 40;            // por pessoa a cada JANELA_OPS
  const JANELA_OPS = 10000;
  const MAX_OP = 1000;           // tamanho máximo de uma mensagem com operação (JSON)
  const MAX_DO_DONO = 20000;     // tamanho máximo de uma mensagem do dono (JSON)
  const PING = 4000;             // o dono avisa que está vivo
  const SILENCIO = 13000;        // sem notícias do dono por esse tempo = dono sumiu
  const ESPERA_ABRIR = 15000;    // conexão que não abre nesse tempo é tentada de novo

  const codigoValido = (c) => typeof c === 'string' && CODIGO.test(c);
  function novoCodigo() {
    return [...crypto.getRandomValues(new Uint8Array(8))].map((v) => LETRAS[v % LETRAS.length]).join('');
  }
  const objeto = (d) => !!d && typeof d === 'object' && !Array.isArray(d);
  function tamanho(d) { try { return JSON.stringify(d).length; } catch { return Infinity; } }
  const pessoasOk = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_PESSOAS;

  // Mensagem de um convidado: { tipo: 'op', op }. Devolve só os campos conhecidos da operação.
  // "quem" nunca vem do convidado: o dono põe o da conexão.
  function lerOp(d) {
    if (!objeto(d) || d.tipo !== 'op' || !objeto(d.op) || tamanho(d) > MAX_OP) return null;
    const { op, id, tipo, x, y, mapa, apelido } = d.op;
    return { op, id, tipo, x, y, mapa, apelido };
  }
  const comQuem = (op, quem) => (op && (op.op === 'estou' || op.op === 'sumir') ? { ...op, quem } : op);
  // Mensagem do dono para um convidado.
  function lerDoDono(d) {
    if (!objeto(d) || tamanho(d) > MAX_DO_DONO) return null;
    if (d.tipo === 'estado') {
      const estado = Estado.validar(d.estado);
      return estado && pessoasOk(d.pessoas) ? { tipo: 'estado', estado, pessoas: d.pessoas } : null;
    }
    if (d.tipo === 'ping') return pessoasOk(d.pessoas) ? { tipo: 'ping', pessoas: d.pessoas } : null;
    if (d.tipo === 'fim' || d.tipo === 'cheia') return { tipo: d.tipo };
    return null;
  }

  // Núcleo do dono, sem rede: recebe "conexões" quaisquer e uma função para mandar mensagens.
  function criarDono(estadoInicial, enviar, aoMudar) {
    // As posições começam vazias: quem estava na sala antes tinha outra conexão.
    let estado = { ...(Estado.validar(estadoInicial) || Estado.novo()), posicoes: [] };
    const pessoas = new Map(); // conexão -> { quem, horas: horários das últimas operações }
    let contador = 0;
    const total = () => pessoas.size + 1;
    function difundir() {
      const msg = { tipo: 'estado', estado, pessoas: total() };
      for (const c of pessoas.keys()) enviar(c, msg);
      aoMudar(estado, total());
    }
    function aplicar(op) {
      const prox = Estado.aplicar(estado, op);
      if (!prox) return false;
      estado = prox;
      difundir();
      return true;
    }
    return {
      get estado() { return estado; },
      get pessoas() { return total(); },
      entrar(c) {
        if (pessoas.has(c)) return true;
        if (total() >= MAX_PESSOAS) return false;
        pessoas.set(c, { quem: 'p' + (++contador % 1e6), horas: [] });
        difundir();
        return true;
      },
      // Quem sai da sala deixa de aparecer no mapa.
      sair(c) {
        const p = pessoas.get(c);
        if (!p) return;
        pessoas.delete(c);
        estado = Estado.aplicar(estado, { op: 'sumir', quem: p.quem }) || estado;
        difundir();
      },
      aplicarLocal: (op) => aplicar(comQuem(op, 'dono')),
      receber(c, dados, agora = Date.now()) {
        const p = pessoas.get(c);
        if (!p) return false;
        const op = lerOp(dados);
        if (!op) return false;
        const horas = p.horas;
        while (horas.length && agora - horas[0] > JANELA_OPS) horas.shift();
        if (horas.length >= MAX_OPS) return false;
        horas.push(agora);
        return aplicar(comQuem(op, p.quem));
      },
      ping() { for (const c of pessoas.keys()) enviar(c, { tipo: 'ping', pessoas: total() }); },
      fim() { for (const c of pessoas.keys()) enviar(c, { tipo: 'fim' }); },
    };
  }

  // ---------- Só no navegador ----------
  let carregando = null;
  function carregarPeerJS() {
    if (self.Peer) return Promise.resolve(self.Peer);
    if (!carregando) {
      carregando = new Promise((ok, erro) => {
        const s = document.createElement('script');
        s.src = SCRIPT_PEERJS;
        s.onload = () => (self.Peer ? ok(self.Peer) : erro(new Error('PeerJS não carregou')));
        s.onerror = () => { carregando = null; s.remove(); erro(new Error('PeerJS não carregou')); };
        document.head.append(s);
      });
    }
    return carregando;
  }

  // aoMudar(estado, pessoas, souDono); aoPessoas(pessoas); aoStatus(status)
  // status: conectando, aberta, conectado, reconectando, sem-dono, dono-saiu, ja-tem-dono, cheia, erro
  function abrir({ codigo, dono, estado, aoMudar, aoPessoas, aoStatus }) {
    const idDono = PREFIXO + codigo;
    let peer = null, conexao = null, nucleo = null, souDono = false;
    let ultimo = Estado.validar(estado) || Estado.novo();
    let encerrada = false, tentativas = 0, tentativasId = 0, contato = 0, timer = null, relogio = null;

    const status = (s) => { if (!encerrada) aoStatus(s); };
    function agendar(fn, ms) { clearTimeout(timer); timer = setTimeout(() => { if (!encerrada) fn(); }, ms); }
    const espera = () => Math.min(15000, 1500 * 2 ** Math.min(tentativas++, 4));
    function limparPeer() {
      clearInterval(relogio);
      relogio = null;
      const p = peer;
      peer = null;
      conexao = null;
      if (p) { p.removeAllListeners(); try { p.destroy(); } catch {} }
    }
    function reconectarSinal(p) {
      status('reconectando');
      agendar(() => {
        if (peer !== p) return;
        if (p.destroyed) (souDono ? virarDono : virarConvidado)();
        else if (p.disconnected) p.reconnect();
      }, espera());
    }

    async function virarDono() {
      limparPeer();
      souDono = true;
      let Peer;
      try { Peer = await carregarPeerJS(); } catch { status('erro'); return; }
      if (encerrada) return;
      nucleo = criarDono(ultimo, (c, m) => { try { if (c.open) c.send(m); } catch {} },
        (e, n) => { ultimo = e; aoMudar(e, n, true); });
      status('conectando');
      const p = peer = new Peer(idDono, { debug: 0 });
      p.on('open', () => { tentativas = 0; tentativasId = 0; status('aberta'); aoMudar(nucleo.estado, nucleo.pessoas, true); });
      p.on('connection', (c) => {
        c.on('open', () => {
          if (nucleo.entrar(c)) return;
          try { c.send({ tipo: 'cheia' }); } catch {}
          setTimeout(() => c.close(), 500);
        });
        c.on('data', (d) => nucleo.receber(c, d));
        c.on('close', () => nucleo.sair(c));
        c.on('error', () => nucleo.sair(c));
      });
      p.on('disconnected', () => { if (peer === p) reconectarSinal(p); });
      p.on('error', (err) => {
        if (peer !== p) return;
        if (err.type === 'unavailable-id') {
          // O código ainda está preso (a página recarregou) ou outra pessoa já é a dona.
          limparPeer();
          if (++tentativasId <= 6) { status('conectando'); agendar(virarDono, 2500); }
          else { tentativasId = 0; status('ja-tem-dono'); virarConvidado(); }
        } else if (err.type === 'browser-incompatible') status('erro');
        else reconectarSinal(p);
      });
      relogio = setInterval(() => nucleo.ping(), PING);
    }

    async function virarConvidado() {
      limparPeer();
      souDono = false;
      nucleo = null;
      let Peer;
      try { Peer = await carregarPeerJS(); } catch { status('erro'); return; }
      if (encerrada) return;
      status('conectando');
      const p = peer = new Peer({ debug: 0 });
      p.on('open', () => conectar(p));
      p.on('disconnected', () => { if (peer === p) reconectarSinal(p); });
      p.on('error', (err) => {
        if (peer !== p) return;
        if (err.type === 'peer-unavailable') {
          conexao = null;
          status('sem-dono');
          agendar(() => conectar(p), espera());
        } else if (err.type === 'browser-incompatible') status('erro');
        else reconectarSinal(p);
      });
      relogio = setInterval(() => {
        // O dono sumiu sem avisar (fechou o navegador, caiu a internet).
        if (conexao && conexao.open && Date.now() - contato > SILENCIO) {
          const c = conexao;
          conexao = null;
          try { c.close(); } catch {}
          status('dono-saiu');
          agendar(() => conectar(p), 2000);
        }
      }, 2000);
    }

    function conectar(p) {
      if (encerrada || peer !== p || p.destroyed) return;
      if (p.disconnected) { p.reconnect(); return; } // ao reconectar, 'open' chama conectar de novo
      if (conexao) return;
      const c = conexao = p.connect(idDono, { reliable: true, serialization: 'json' });
      const desistir = setTimeout(() => {
        if (conexao !== c || c.open) return;
        conexao = null;
        try { c.close(); } catch {}
        status('reconectando');
        agendar(() => conectar(p), espera());
      }, ESPERA_ABRIR);
      c.on('open', () => {
        clearTimeout(desistir);
        if (conexao !== c) return;
        tentativas = 0;
        contato = Date.now();
        status('conectado');
      });
      c.on('data', (d) => {
        if (conexao !== c) return;
        const m = lerDoDono(d);
        if (!m) return;
        contato = Date.now();
        if (m.tipo === 'estado') { ultimo = m.estado; aoMudar(m.estado, m.pessoas, false); }
        else if (m.tipo === 'ping') aoPessoas(m.pessoas);
        else {
          conexao = null;
          try { c.close(); } catch {}
          if (m.tipo === 'cheia') status('cheia');
          else { status('dono-saiu'); agendar(() => conectar(p), 3000); }
        }
      });
      const caiu = () => {
        clearTimeout(desistir);
        if (conexao !== c) return;
        conexao = null;
        status('dono-saiu');
        agendar(() => conectar(p), espera());
      };
      c.on('close', caiu);
      c.on('error', caiu);
    }

    if (dono) virarDono(); else virarConvidado();

    return {
      codigo,
      get souDono() { return souDono; },
      enviar(op) {
        if (souDono) return !!nucleo && nucleo.aplicarLocal(op);
        if (!conexao || !conexao.open) return false;
        try { conexao.send({ tipo: 'op', op }); return true; } catch { return false; }
      },
      // Um convidado vira dono com o último estado que recebeu (quando o dono saiu).
      assumir() { if (!souDono && !encerrada) { tentativasId = 0; virarDono(); } },
      sair() {
        if (encerrada) return;
        if (souDono && nucleo) nucleo.fim();
        encerrada = true;
        clearTimeout(timer);
        clearInterval(relogio);
        const p = peer;
        // Um instante para a mensagem de "fim" sair antes de fechar tudo.
        setTimeout(() => { try { if (p) p.destroy(); } catch {} }, 300);
      },
    };
  }

  return {
    VERSAO_PEERJS, SCRIPT_PEERJS, PREFIXO, MAX_PESSOAS, MAX_OPS,
    codigoValido, novoCodigo, lerOp, lerDoDono, criarDono, abrir,
  };
});
