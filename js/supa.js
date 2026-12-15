// Modo "endereço próprio": quando o sistema NÃO está aberto pelo link do Claude e há um banco Supabase
// configurado (js/config-nuvem.js), este arquivo oferece a mesma interface de nuvem que o Claude oferece
// (window.claude.use('db' | 'assets')). Assim o resto do sistema (nuvem.js, anexos.js) funciona igual:
// cópia local no aparelho + banco na nuvem como fonte da verdade + mudanças ao vivo entre aparelhos.
(function () {
  const cfg = window.SUPABASE_CFG || {};
  if (!window.claude && (!cfg.url || !cfg.chave) && /github\.io$/.test(location.hostname)) { // publicado, mas o banco ainda não foi ligado
    document.addEventListener('DOMContentLoaded', () => { document.body.innerHTML = '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#120c0a;color:#eee;text-align:center;padding:16px;font-family:sans-serif"><div><img src="assets/logo.jpg" style="width:140px;border-radius:10px"><h2>Sistema em configuração</h2><p>Falta ligar o banco de dados. Volte em breve.</p></div></div>'; });
    window.claude = { externo: true, use: async () => null }; return;
  }
  if (window.claude || !cfg.url || !cfg.chave || !window.supabase) return;
  const sb = window.supabase.createClient(cfg.url, cfg.chave, { auth: { persistSession: true, autoRefreshToken: true } });
  const BUCKET = 'anexos';
  window.SUPA = { sb };

  const erro = (e) => { const x = new Error(e?.message || 'erro'); const m = String(e?.message || ''); x.code = /fetch|network|Failed|timeout/i.test(m) || !e?.code ? 'unavailable' : (e.code === '42501' || e.status === 401 || e.status === 403 ? 'permission_denied' : e.code); return x; };
  const docObj = (id, data) => ({ id, exists: data !== undefined, data: () => data, metadata: { hasPendingWrites: false } });

  // ---------- login ----------
  function telaLogin() {
    return new Promise((pronto) => {
      const m = document.createElement('div');
      m.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#120c0a;display:flex;align-items:center;justify-content:center;padding:16px';
      m.innerHTML = `<form style="background:#fff;border-radius:14px;padding:26px;width:100%;max-width:360px;text-align:center;font-family:inherit">
        <img src="assets/logo.jpg" alt="" style="width:120px;border-radius:10px;margin-bottom:10px">
        <h2 style="margin:0 0 16px">Entrar</h2>
        <input name="email" type="text" placeholder="Usuário (ex.: admin)" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required style="width:100%;margin-bottom:10px">
        <input name="senha" type="password" placeholder="Senha" autocomplete="current-password" required style="width:100%;margin-bottom:14px">
        <button style="width:100%">Entrar</button><p id="lg_msg" style="color:#b3261e;min-height:1.2em;margin:10px 0 0"></p></form>`;
      document.body.appendChild(m);
      const f = m.querySelector('form'), msg = m.querySelector('#lg_msg');
      f.onsubmit = async (ev) => {
        ev.preventDefault(); msg.textContent = 'Entrando...';
        const u = f.email.value.trim().toLowerCase(), email = u.includes('@') ? u : u.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '') + '@haras.invalid';
        const { error } = await sb.auth.signInWithPassword({ email, password: f.senha.value });
        if (error) { msg.textContent = /Invalid login/i.test(error.message) ? 'Usuário ou senha incorretos.' : 'Não consegui entrar: ' + error.message; return; }
        m.remove(); pronto();
      };
      setTimeout(() => f.email.focus(), 50);
    });
  }
  let _logado = null;
  const logado = () => _logado || (_logado = (async () => { const { data } = await sb.auth.getSession(); if (!data.session) await telaLogin(); })());
  window.trocarSenha = async () => {
    const s1 = await perguntar('Nova senha (mínimo 8 caracteres):', ''); if (!s1) return;
    if (s1.length < 8) return avisar('A senha precisa ter pelo menos 8 caracteres.');
    const s2 = await perguntar('Repita a nova senha:', ''); if (s1 !== s2) return avisar('As senhas não conferem.');
    const { error } = await sb.auth.updateUser({ password: s1 });
    avisar(error ? 'Não consegui trocar a senha: ' + error.message : 'Senha trocada! Use a nova senha da próxima vez que entrar.');
  };
  window.sairSupabase = async () => { await sb.auth.signOut(); try { localStorage.removeItem(DB_KEY); } catch (e) { /* */ } location.reload(); };

  // ---------- leitura de uma coleção inteira ----------
  async function lerColecao(col) {
    const out = new Map();
    for (let i = 0; ; i += 1000) {
      const { data, error } = await sb.from('docs').select('id,data').eq('col', col).order('id').range(i, i + 999);
      if (error) throw erro(error);
      data.forEach(r => out.set(r.id, r.data));
      if (data.length < 1000) return out;
    }
  }

  // ---------- ao vivo: um canal só, repassado para quem escuta cada coleção ----------
  const ouvintes = new Set(); // { col, id?, aoMudar(evento), ressinc() }
  let canal = null, saiuEm = 0;
  function abrirCanal() {
    if (canal) return;
    canal = sb.channel('docs-ao-vivo').on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, (p) => {
      const linha = p.eventType === 'DELETE' ? p.old : p.new; if (!linha) return;
      ouvintes.forEach(o => { if (o.col === linha.col && (!o.id || o.id === linha.id)) o.aoMudar(p.eventType, linha); });
    }).subscribe((st) => { if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') { const c = canal; canal = null; sb.removeChannel(c); setTimeout(() => { abrirCanal(); ouvintes.forEach(o => o.ressinc()); }, 3000); } });
  }
  // celular volta do bloqueio: confere tudo de novo (o canal pode ter perdido mensagens)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { saiuEm = Date.now(); return; }
    if (saiuEm && Date.now() - saiuEm > 30000) ouvintes.forEach(o => o.ressinc());
  });

  function escutarColecao(col, cb, aoErro) {
    const conhecidos = new Map(); let pronto = false, fila = [], ativo = true;
    const entregar = (mud) => { if (ativo && mud.length) cb({ metadata: { fromCache: false }, docs: [...conhecidos].map(([id, d]) => docObj(id, d)), docChanges: () => mud }); };
    const aoMudar = (tipo, linha) => {
      if (!pronto) { fila.push([tipo, linha]); return; }
      if (tipo === 'DELETE') { if (!conhecidos.has(linha.id)) return; conhecidos.delete(linha.id); entregar([{ type: 'removed', doc: docObj(linha.id, undefined) }]); }
      else { const t = conhecidos.has(linha.id) ? 'modified' : 'added'; conhecidos.set(linha.id, linha.data); entregar([{ type: t, doc: docObj(linha.id, linha.data) }]); }
    };
    const ressinc = async () => {
      try {
        const agora = await lerColecao(col), mud = [];
        for (const [id, d] of agora) if (JSON.stringify(conhecidos.get(id)) !== JSON.stringify(d)) { mud.push({ type: conhecidos.has(id) ? 'modified' : 'added', doc: docObj(id, d) }); conhecidos.set(id, d); }
        for (const id of [...conhecidos.keys()]) if (!agora.has(id)) { conhecidos.delete(id); mud.push({ type: 'removed', doc: docObj(id, undefined) }); }
        entregar(mud);
      } catch (e) { /* tenta na próxima */ }
    };
    const o = { col, aoMudar, ressinc }; ouvintes.add(o); abrirCanal();
    (async () => {
      for (let t = 0; ; t++) {
        try { const tudo = await lerColecao(col); tudo.forEach((d, id) => conhecidos.set(id, d)); break; }
        catch (e) { if (t > 5) { aoErro && aoErro(e); return; } await new Promise(r => setTimeout(r, 1000 * 2 ** t)); }
      }
      pronto = true;
      if (ativo) cb({ metadata: { fromCache: false }, docs: [...conhecidos].map(([id, d]) => docObj(id, d)), docChanges: () => [...conhecidos].map(([id, d]) => ({ type: 'added', doc: docObj(id, d) })) });
      fila.forEach(([t, l]) => aoMudar(t, l)); fila = [];
    })();
    return () => { ativo = false; ouvintes.delete(o); };
  }

  const ref = (caminho) => { const [col, ...r] = caminho.split('/'); return { col, id: r.join('/') }; };
  const db = {
    collection: (col) => ({ onSnapshot: (cb, aoErro) => escutarColecao(col, cb, aoErro) }),
    doc: (caminho) => {
      const { col, id } = ref(caminho);
      return {
        async get() { const { data, error } = await sb.from('docs').select('data').eq('col', col).eq('id', id).maybeSingle(); if (error) throw erro(error); return docObj(id, data ? data.data : undefined); },
        async set(corpo) { const { error } = await sb.from('docs').upsert({ col, id, data: corpo, atualizado_em: new Date().toISOString() }); if (error) throw erro(error); },
        async delete() { const { error } = await sb.from('docs').delete().eq('col', col).eq('id', id); if (error) throw erro(error); },
        onSnapshot(cb) {
          let ativo = true;
          const o = { col, id, aoMudar: (t, l) => ativo && cb(docObj(id, t === 'DELETE' ? undefined : l.data)), ressinc: async () => { try { ativo && cb(await this.get()); } catch (e) { /* */ } } };
          ouvintes.add(o); abrirCanal(); this.get().then(d => ativo && cb(d)).catch(() => {});
          return () => { ativo = false; ouvintes.delete(o); };
        },
      };
    },
  };

  const assets = {
    async upload(blob, opts) {
      const tipo = opts?.type || blob.type || 'application/octet-stream';
      const ext = /pdf/.test(tipo) ? '.pdf' : /png/.test(tipo) ? '.png' : /jpe?g/.test(tipo) ? '.jpg' : /webp/.test(tipo) ? '.webp' : '';
      const id = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)) + ext;
      const { error } = await sb.storage.from(BUCKET).upload(id, blob, { contentType: tipo, upsert: false });
      if (error) { const e = erro(error); if (/size|large/i.test(error.message)) e.code = 'too_large'; throw e; }
      return { id };
    },
    async delete(id) { const { error } = await sb.storage.from(BUCKET).remove([id]); if (error) throw erro(error); },
    async baixar(id) { const { data, error } = await sb.storage.from(BUCKET).download(id); if (error) throw new Error('arquivo não encontrado na nuvem'); return data; },
  };

  window.claude = {
    externo: true, // não é o Claude de verdade: só a interface de nuvem
    async use(nome) {
      if (nome === 'db') { await logado(); return db; }
      if (nome === 'assets') { await logado(); return assets; }
      return null; // downloads, leitura automática (IA) etc. não existem fora do Claude
    },
  };
})();

// No link antigo do Claude: avisa que o sistema mudou de endereço (para ninguém lançar dados no lugar errado)
if (window.claude && !window.claude.externo) document.addEventListener('DOMContentLoaded', () => {
  const d = document.createElement('div');
  d.style.cssText = 'position:sticky;top:0;z-index:999;background:#b3261e;color:#fff;padding:10px 14px;text-align:center;font-weight:600';
  d.innerHTML = '⚠ Este link não é mais usado. Os dados agora ficam no endereço novo: <a href="https://premierdespad.github.io/Gest-o-/" target="_blank" rel="noopener" style="color:#fff;text-decoration:underline">premierdespad.github.io/Gest-o-</a> — não lance nada aqui.';
  document.body.prepend(d);
});
