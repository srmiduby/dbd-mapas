// Imagens importadas pela pessoa: ficam só neste aparelho, no IndexedDB do navegador.
// Nada é enviado para servidor nem para a sala. Sem IndexedDB, ficam só até fechar a página.
const Imagens = (() => {
  const LOJA = 'imagens';
  const memoria = new Map();
  let banco = null;

  function abrir() {
    if (!banco) {
      banco = new Promise((ok) => {
        try {
          const r = indexedDB.open('dbdmapas', 1);
          r.onupgradeneeded = () => r.result.createObjectStore(LOJA, { keyPath: 'id' });
          r.onsuccess = () => ok(r.result);
          r.onerror = () => ok(null);
          r.onblocked = () => ok(null);
        } catch { ok(null); }
      });
    }
    return banco;
  }
  function pedido(db, modo, fazer) {
    return new Promise((ok, erro) => {
      const tx = db.transaction(LOJA, modo);
      const r = fazer(tx.objectStore(LOJA));
      tx.oncomplete = () => ok(r && r.result);
      tx.onerror = () => erro(tx.error);
      tx.onabort = () => erro(tx.error);
    });
  }
  const valido = (r) => r && typeof r.id === 'string' && Estado.idMapaOk(r.id) && r.id && r.blob instanceof Blob;

  async function todas() {
    const db = await abrir();
    const lista = db ? (await pedido(db, 'readonly', (l) => l.getAll())) || [] : [...memoria.values()];
    return lista.filter(valido);
  }
  async function salvar(id, blob, nome) {
    const reg = { id, blob, nome: String(nome).slice(0, 200), quando: Date.now() };
    const db = await abrir();
    if (db) await pedido(db, 'readwrite', (l) => l.put(reg));
    else memoria.set(id, reg);
  }
  // Área jogável escolhida pela pessoa para a imagem importada de um mapa.
  async function salvarArea(id, area) {
    const db = await abrir();
    if (!db) { const r = memoria.get(id); if (r) r.area = area; return; }
    const reg = await pedido(db, 'readonly', (l) => l.get(id));
    if (!reg) return;
    await pedido(db, 'readwrite', (l) => l.put({ ...reg, area }));
  }
  async function apagarTodas() {
    memoria.clear();
    const db = await abrir();
    if (db) await pedido(db, 'readwrite', (l) => l.clear());
  }
  return { todas, salvar, salvarArea, apagarTodas };
})();
