// Anexos dos animais (boletos, contratos, GTA, exames...).
// Os dados de cada anexo (nome, tipo, animal, negócio, parcela) ficam em DB.data.anexos, junto com o resto do sistema.
// O ARQUIVO em si fica:
//  - com servidor (server/crina_server.py): no servidor, em /api/arquivo/<id>;
//  - sem servidor: no IndexedDB deste navegador (aguenta PDFs e fotos, ao contrário do localStorage).
const ANEXO_TIPOS = ['Boleto', 'Comprovante de pagamento', 'Contrato', 'Nota / recibo', 'GTA', 'Registro / documento', 'Exame', 'Foto', 'Outro'];
const ANEXO_MAX = 20 * 1024 * 1024;

const ArqLocal = {
  _db: null,
  abrir() {
    if (this._db) return this._db;
    this._db = new Promise((ok, err) => {
      let r; try { r = indexedDB.open('cn_anexos', 1); } catch (e) { return err(e); }
      r.onupgradeneeded = () => r.result.createObjectStore('arquivos');
      r.onsuccess = () => ok(r.result); r.onerror = () => err(r.error);
    });
    return this._db;
  },
  async op(modo, fn) { const db = await this.abrir(); return new Promise((ok, err) => { const tx = db.transaction('arquivos', modo); const req = fn(tx.objectStore('arquivos')); tx.oncomplete = () => ok(req && req.result); tx.onerror = () => err(tx.error); }); },
  salvar(id, blob) { return this.op('readwrite', s => s.put(blob, id)); },
  ler(id) { return this.op('readonly', s => s.get(id)); },
  apagar(id) { return this.op('readwrite', s => s.delete(id)); },
};
const noServidor = () => typeof SYNC !== 'undefined' && SYNC.modo === 'servidor';
const naNuvem = () => typeof NUVEM !== 'undefined' && NUVEM.ativo && NUVEM.assets;
async function salvarArquivo(id, blob) {
  if (naNuvem()) {
    const tipo = blob.type || (/\.pdf$/i.test(blob.name || '') ? 'application/pdf' : '');
    try { const r = await comRetentativa(() => NUVEM.assets.upload(blob, tipo && tipo !== blob.type ? { type: tipo } : undefined)); return { assetId: r.id }; }
    catch (e) { throw new Error(e?.code === 'unsupported_type' ? 'na nuvem só dá para anexar PDF ou foto (JPG, PNG)' : e?.code === 'too_large' ? 'arquivo maior que 20 MB' : (e?.message || e?.code || 'erro')); }
  }
  if (!noServidor()) return ArqLocal.salvar(id, blob);
  const r = await fetch('api/arquivo/' + id, { method: 'PUT', headers: { Authorization: 'Bearer ' + token(), 'Content-Type': blob.type || 'application/octet-stream' }, body: blob });
  if (!r.ok) throw new Error('o servidor recusou o arquivo (' + r.status + ')');
}
async function lerArquivo(id) {
  const x = DB.get('anexos', id);
  if (x && x.assetId && window.SUPA) return (await window.claude.use('assets')).baixar(x.assetId);
  if (x && x.assetId) { const r = await fetch('/_blob/' + x.assetId); if (!r.ok) throw new Error('arquivo não encontrado na nuvem'); return r.blob(); }
  if (!noServidor()) return ArqLocal.ler(id);
  const r = await fetch('api/arquivo/' + id, { headers: { Authorization: 'Bearer ' + token() } });
  if (!r.ok) throw new Error('arquivo não encontrado no servidor');
  return r.blob();
}
async function apagarArquivo(id) {
  const x = DB.get('anexos', id);
  if (x && x.assetId) { if (typeof NUVEM !== 'undefined' && NUVEM.assets) await NUVEM.assets.delete(x.assetId); return; }
  if (!noServidor()) return ArqLocal.apagar(id);
  await fetch('api/arquivo/' + id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token() } });
}
const tamanho = (b) => b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const anexosDe = (filtro) => DB.list('anexos').filter(filtro).sort((a, b) => (b.data || '').localeCompare(a.data || ''));

// negócios do animal (compra/venda) para ligar o anexo a uma parcela
function negociosDoAnimal(id) { return DB.list('negocios').filter(n => n.animalId === id || n.doadoraId === id).sort((a, b) => b.data.localeCompare(a.data)); }

window.abaAnexos = (a) => {
  const L = anexosDe(x => x.animalId === a.id), ft = state.anxTipo || '';
  const vis = L.filter(x => !ft || x.tipo === ft);
  const negs = negociosDoAnimal(a.id);
  const parcelaTxt = (x) => { const n = x.negocioId && DB.get('negocios', x.negocioId); if (!n) return ''; return `${n.tipo} ${fdate(n.data)}` + (x.parcela ? (x.parcelaAte && Number(x.parcelaAte) > Number(x.parcela) ? ` · parcelas ${x.parcela} a ${x.parcelaAte}` : ` · parcela ${x.parcela}`) + (n.parcelasLista ? ' de ' + n.parcelasLista.length : '') : ' · todas as parcelas'); };
  return `<div class="row" style="margin-bottom:12px"><button onclick="novoAnexo('${a.id}')">📎 Anexar arquivos</button>
      <select onchange="state.anxTipo=this.value;render()" style="max-width:240px"><option value="">Todos os tipos (${L.length})</option>${ANEXO_TIPOS.map(t => { const c = L.filter(x => x.tipo === t).length; return c ? `<option ${t === ft ? 'selected' : ''} value="${t}">${t} (${c})</option>` : ''; }).join('')}</select></div>
    ${table([
      ['Arquivo', x => `<a href="#" onclick="verAnexo('${x.id}');return false"><b>${/pdf/.test(x.mime) ? '📄' : /image/.test(x.mime) ? '🖼️' : '📎'} ${esc(x.nome)}</b></a><br><small class="muted">${tamanho(x.tamanho || 0)} · enviado em ${fdate(x.data)}</small>`],
      ['Tipo', x => `<span class="tag">${esc(x.tipo)}</span>`],
      ['Negócio / parcela', x => esc(parcelaTxt(x)) || '—'],
      ['Vencimento', x => x.vencimento ? fdate(x.vencimento) : '—'],
      ['Obs.', x => esc(x.obs || '')],
    ], vis, x => `<button class="lnk" onclick="verAnexo('${x.id}')">Ver</button><button class="lnk" onclick="baixarAnexo('${x.id}')">Baixar</button><button class="lnk" onclick="editarAnexo('${x.id}')">Editar</button><button class="del" onclick="excluirAnexo('${x.id}')">Excluir</button>`)}
    ${negs.length ? '' : '<p class="muted">Dica: com uma compra ou venda registrada para este animal, dá para ligar cada boleto à parcela certa.</p>'}
    <p class="muted">${naNuvem() ? 'Os arquivos ficam guardados na nuvem e abrem em qualquer aparelho.' : noServidor() ? 'Os arquivos ficam guardados no servidor.' : 'Os arquivos ficam guardados neste navegador. Use “Exportar backup” em Configurações para levar junto com os dados.'}</p>`;
};

function camposAnexo(animalId, x = {}) {
  const negs = negociosDoAnimal(animalId);
  return `<div class="grid">
    <div><label>Tipo</label><select id="ax_tipo">${ANEXO_TIPOS.map(t => `<option ${t === (x.tipo || 'Boleto') ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div><label>Negócio (compra/venda)</label><select id="ax_neg"><option value="">—</option>${negs.map(n => `<option value="${n.id}" ${n.id === x.negocioId ? 'selected' : ''}>${esc(n.tipo)} · ${fdate(n.data)} · ${brl(n.valor)}${n.contraparte ? ' · ' + esc(n.contraparte) : ''}</option>`).join('')}</select></div>
    <div><label>Parcela (nº)</label><input id="ax_parc" type="number" min="1" step="1" value="${esc(x.parcela || '')}" placeholder="ex.: 5"></div>
    <div><label>até a parcela (carnê com várias)</label><input id="ax_parcAte" type="number" min="1" step="1" value="${esc(x.parcelaAte || '')}" placeholder="ex.: 16"></div>
    <div class="full" id="ax_anos"></div>
    <div><label>Vencimento</label><input id="ax_venc" type="date" value="${esc(x.vencimento || '')}"></div>
    <div class="full"><label>Observação</label><input id="ax_obs" value="${esc(x.obs || '')}"></div></div>`;
}
function lerCamposAnexo(m) {
  const g = id => m.querySelector('#' + id).value;
  const negocioId = g('ax_neg'), parcela = Number(g('ax_parc')) || '', ate = Number(g('ax_parcAte')) || '';
  const parcelaAte = parcela && ate > parcela ? ate : '';
  let vencimento = g('ax_venc');
  if (!vencimento && negocioId && parcela) vencimento = DB.get('negocios', negocioId)?.parcelasLista?.[parcela - 1]?.vencimento || '';
  return { tipo: g('ax_tipo'), negocioId, parcela, parcelaAte, vencimento, obs: g('ax_obs') };
}

window.novoAnexo = (animalId, pre = {}) => {
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<form class="box"><div class="top"><h3 style="margin:0">📎 Anexar em ${esc(aname(animalId))}</h3><button type="button" class="sec" data-x>Fechar</button></div>
    <label>Arquivos (PDF ou foto — pode escolher vários de uma vez)</label><input id="ax_arq" type="file" multiple accept="${naNuvem() ? 'application/pdf,image/png,image/jpeg,image/webp' : 'application/pdf,image/*,.doc,.docx,.xls,.xlsx'}" required style="margin-bottom:12px">
    ${camposAnexo(animalId, pre)}
    <p class="muted" style="margin-top:8px">Se escolher vários boletos de uma vez com o nº da parcela preenchido, eles são numerados em sequência (5, 6, 7...).</p>
    <p id="ax_msg" class="muted"></p>
    <div class="row" style="margin-top:12px;justify-content:flex-end"><button type="button" class="sec" data-x>Cancelar</button><button type="submit">Salvar anexos</button></div></form>`;
  document.body.appendChild(m);
  m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => m.remove());
  ligarAtalhoAnos(m);
  m.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const arqs = [...m.querySelector('#ax_arq').files]; if (!arqs.length) return;
    const grandes = arqs.filter(f => f.size > ANEXO_MAX); if (grandes.length) return alert(`Arquivo grande demais (máx. 20 MB): ${grandes.map(f => f.name).join(', ')}`);
    const base = lerCamposAnexo(m), msg = m.querySelector('#ax_msg'), btn = m.querySelector('[type=submit]'); btn.disabled = true;
    try {
      for (let i = 0; i < arqs.length; i++) {
        const f = arqs[i]; msg.textContent = `Salvando ${i + 1} de ${arqs.length}: ${f.name}...`;
        const parcela = base.parcela ? (base.parcelaAte ? base.parcela : base.parcela + i) : '';
        const venc = base.parcela && base.negocioId ? (DB.get('negocios', base.negocioId)?.parcelasLista?.[parcela - 1]?.vencimento || (i ? '' : base.vencimento)) : base.vencimento;
        const id = 'anx-' + uid();
        const extra = (await salvarArquivo(id, f)) || {};
        DB.upsert('anexos', { id, animalId, nome: f.name, mime: f.type || '', tamanho: f.size, data: today(), ...base, parcela, vencimento: venc, ...extra });
      }
      m.remove(); render();
    } catch (err) { btn.disabled = false; msg.textContent = ''; alert('Não consegui salvar o arquivo: ' + err.message); }
  };
};
window.editarAnexo = (id) => {
  const x = DB.get('anexos', id); const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<form class="box"><div class="top"><h3 style="margin:0">Editar: ${esc(x.nome)}</h3><button type="button" class="sec" data-x>Fechar</button></div>${camposAnexo(x.animalId, x)}
    <div class="row" style="margin-top:12px;justify-content:flex-end"><button type="button" class="sec" data-x>Cancelar</button><button type="submit">Salvar</button></div></form>`;
  document.body.appendChild(m); m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => m.remove()); ligarAtalhoAnos(m);
  m.querySelector('form').onsubmit = (e) => { e.preventDefault(); DB.upsert('anexos', { ...x, ...lerCamposAnexo(m) }); m.remove(); render(); };
};
window.excluirAnexo = async (id) => {
  const x = DB.get('anexos', id); if (!(await confirmar(`Excluir o anexo "${x.nome}"? Isso não pode ser desfeito.`, 'Excluir', true))) return;
  try { await apagarArquivo(id); } catch (e) { /* arquivo já não existia */ }
  DB.remove('anexos', id); render();
};
async function blobDoAnexo(id) {
  const x = DB.get('anexos', id), b = await lerArquivo(id);
  if (!b) throw new Error('o arquivo não está neste aparelho. Ele foi anexado em outro navegador ou aparelho.');
  return { x, b: b.type ? b : new Blob([b], { type: x.mime || 'application/octet-stream' }) };
}
window.baixarAnexo = async (id) => {
  try { const { x, b } = await blobDoAnexo(id); await download(x.nome, b, b.type); }
  catch (e) { alert('Não foi possível baixar: ' + e.message); }
};
// Leitor de PDF próprio (pdf.js): dentro do link o leitor do navegador é bloqueado no computador
function carregarPdfJs() {
  if (window._pdfjs) return window._pdfjs;
  window._pdfjs = new Promise((ok, err) => {
    const sc = document.createElement('script'); sc.src = 'vendor/pdfjs/pdf.min.js';
    sc.onload = () => { const lib = window.pdfjsLib; if (!lib) return err(new Error('leitor de PDF indisponível')); lib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js'; ok(lib); };
    sc.onerror = () => { window._pdfjs = null; err(new Error('não consegui carregar o leitor de PDF')); };
    document.head.appendChild(sc);
  });
  return window._pdfjs;
}
async function desenharPdf(blob, alvo, aviso) {
  const lib = await carregarPdfJs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
  const largura = Math.min(alvo.clientWidth || 900, 1200), max = Math.min(pdf.numPages, 30);
  for (let n = 1; n <= max; n++) {
    const pg = await pdf.getPage(n), v0 = pg.getViewport({ scale: 1 }), escala = largura / v0.width, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vp = pg.getViewport({ scale: escala * dpr }), c = document.createElement('canvas');
    c.width = vp.width; c.height = vp.height; c.style.width = '100%'; c.style.display = 'block'; c.style.margin = '0 auto 10px'; c.style.boxShadow = '0 1px 4px rgba(0,0,0,.2)'; c.style.background = '#fff';
    alvo.appendChild(c); await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  }
  if (pdf.numPages > max) aviso.textContent = `Mostrando ${max} de ${pdf.numPages} páginas. Use “Baixar” para ver o arquivo completo.`;
}
window.verAnexo = async (id) => {
  let url;
  try {
    const { x, b } = await blobDoAnexo(id); url = URL.createObjectURL(b);
    const ePdf = /pdf/.test(b.type) || /\.pdf$/i.test(x.nome), eImg = /image/.test(b.type);
    const link = x.assetId && !window.SUPA ? '/_blob/' + x.assetId : url;
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div class="box" style="max-width:960px"><div class="top"><h3 style="margin:0;word-break:break-all">${esc(x.nome)}</h3><div class="row"><a class="btn sec" style="color:var(--ink)" href="${link}" target="_blank" rel="noopener">Abrir em nova aba</a><button class="sec" id="ax_baixar">Baixar</button><button class="sec" data-x>Fechar</button></div></div>
      ${eImg ? `<img src="${url}" style="max-width:100%;border-radius:8px">` : ePdf ? '<p class="muted" id="ax_aviso">Abrindo o PDF...</p><div id="ax_pdf" style="max-height:72vh;overflow:auto;background:#e9e3da;padding:10px;border-radius:8px"></div>' : '<p class="muted">Pré-visualização indisponível para este tipo de arquivo. Use “Baixar”.</p>'}</div>`;
    document.body.appendChild(m);
    m.querySelector('#ax_baixar').onclick = () => baixarAnexo(id);
    m.querySelectorAll('[data-x]').forEach(bt => bt.onclick = () => { m.remove(); URL.revokeObjectURL(url); });
    if (ePdf) {
      const aviso = m.querySelector('#ax_aviso');
      try { await desenharPdf(b, m.querySelector('#ax_pdf'), aviso); if (aviso.textContent === 'Abrindo o PDF...') aviso.textContent = ''; }
      catch (e) { aviso.textContent = 'Não consegui mostrar o PDF aqui (' + e.message + '). Use “Abrir em nova aba” ou “Baixar”.'; }
    }
  } catch (e) { if (url) URL.revokeObjectURL(url); alert('Não foi possível abrir: ' + e.message); }
};
// Na agenda de parcelas: anexos ligados a uma parcela
window.anexosDaParcela = (negocioId, parcela) => anexosDe(x => { if (x.negocioId !== negocioId) return false; if (!x.parcela) return true; const de = Number(x.parcela), ate = Number(x.parcelaAte) || de; return Number(parcela) >= de && Number(parcela) <= ate; });
// atalho no formulário: escolher as parcelas de um ano (carnê anual)
function ligarAtalhoAnos(m) {
  const box = m.querySelector('#ax_anos'), sel = m.querySelector('#ax_neg'); if (!box || !sel) return;
  const montar = () => {
    const n = DB.get('negocios', sel.value), L = n?.parcelasLista || [];
    if (L.length < 2) { box.innerHTML = ''; return; }
    const anos = {}; L.forEach((q, i) => { const a = (q.vencimento || '').slice(0, 4); if (!a) return; anos[a] = anos[a] || [i + 1, i + 1]; anos[a][1] = i + 1; });
    box.innerHTML = `<small class="muted">Carnê de um ano? Escolha o ano para preencher as parcelas: </small>${Object.entries(anos).map(([a, [de, ate]]) => `<button type="button" class="sec" data-ano="${de}-${ate}" style="padding:4px 10px;font-size:13px;margin:2px">${a} (${de} a ${ate})</button>`).join('')}`;
    box.querySelectorAll('[data-ano]').forEach(b => b.onclick = () => { const [de, ate] = b.dataset.ano.split('-'); m.querySelector('#ax_parc').value = de; m.querySelector('#ax_parcAte').value = Number(ate) > Number(de) ? ate : ''; });
  };
  sel.addEventListener('change', montar); montar();
}

// ---------- backup com arquivos (modo local) ----------
const indicadorBackup = (t) => { const el = document.getElementById('syncStatus'); if (el && t) el.textContent = t; else if (typeof indicadorNuvem === 'function') indicadorNuvem(); };
const blobParaDataURL = (b) => new Promise((ok, err) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = err; r.readAsDataURL(b); });
window.exportarBackup = async () => {
  const dados = JSON.parse(JSON.stringify(DB.data));
  if (DB.list('anexos').length) {
    dados._arquivos = {}; const lista = DB.list('anexos'); let k = 0;
    for (const x of lista) { indicadorBackup(`Juntando anexos ${++k} de ${lista.length}...`); try { const b = await lerArquivo(x.id); if (b) dados._arquivos[x.id] = await blobParaDataURL(b); } catch (e) { /* ignora */ } }
    indicadorBackup('');
  }
  download(`backup-haras-${today()}.json`, JSON.stringify(dados), 'application/json');
};
window.restaurarArquivos = async (dados) => {
  const arqs = dados._arquivos; delete dados._arquivos; if (!arqs) return 0;
  let n = 0;
  for (const x of dados.anexos || []) {
    const url = arqs[x.id]; if (!url) continue;
    try { const r = await salvarArquivo(x.id, await (await fetch(url)).blob()); if (r && r.assetId) x.assetId = r.assetId; else delete x.assetId; n++; } catch (e) { /* ignora */ }
  }
  return n;
};
