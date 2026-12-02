// Alertas de vencimento das parcelas de compra de animais (e, se quiser, dos recebimentos de vendas).
// Sino no topo com a contagem, janela ao abrir o sistema (1x por dia) e quadro no Painel.
const alertaCfg = () => ({ dias: Number(DB.data.config?.alertaDias ?? 3), receber: !!DB.data.config?.alertaReceber, abrir: DB.data.config?.alertaAbrir !== false });
function parcelasAlerta() {
  const c = alertaCfg(), hoje = today(), limite = addDays(hoje, c.dias);
  return DB.list('financeiro').filter(f => f.negocioId && f.status !== 'Pago' && (f.tipo === 'Despesa' || (c.receber && f.tipo === 'Receita')) && f.data <= limite)
    .sort((a, b) => a.data.localeCompare(b.data))
    .map(f => { const n = DB.get('negocios', f.negocioId) || {}, d = daysUntil(f.data); return { f, n, d, grupo: d < 0 ? 'atrasadas' : d === 0 ? 'hoje' : 'proximas' }; });
}
function linhaAlerta(x) {
  const n = x.n, tot = (n.parcelasLista || []).length, parc = tot > 1 ? `parcela ${(x.f.parcelaIdx ?? 0) + 1}/${tot}` : 'pagamento único';
  const ax = typeof anexosDaParcela === 'function' ? anexosDaParcela(x.f.negocioId, (x.f.parcelaIdx ?? 0) + 1) : [];
  const quando = x.d < 0 ? `<span class="tag bad">${-x.d} dia(s) de atraso</span>` : x.d === 0 ? '<span class="tag warn">vence HOJE</span>' : `<span class="tag">em ${x.d} dia(s)</span>`;
  return `<div class="row" style="justify-content:space-between;border-bottom:1px solid var(--line);padding:8px 0;gap:8px">
    <div style="min-width:0"><b>${fdate(x.f.data)}</b> ${quando}<br><span>${x.f.tipo === 'Receita' ? '🟢 Receber: ' : '🔴 Pagar: '}<b>${esc(negLabel(n))}</b> · ${parc}${n.contraparte ? ' · ' + esc(n.contraparte) : ''}</span>${x.f.forma ? ` <small class="muted">(${esc(x.f.forma)})</small>` : ''}</div>
    <div class="row" style="gap:4px"><b style="color:${x.f.tipo === 'Receita' ? 'var(--ok)' : 'var(--bad)'};margin-right:6px">${brl(x.f.valor)}</b>${ax.slice(0, 1).map(a => `<button class="sec" style="padding:5px 9px;font-size:13px" onclick="verAnexo('${a.id}')">Ver boleto</button>`).join('')}<button style="padding:5px 9px;font-size:13px" onclick="baixarDoAlerta('${x.f.id}')">✓ ${x.f.tipo === 'Receita' ? 'Recebida' : 'Paga'}</button></div></div>`;
}
function painelAlertas() {
  const L = parcelasAlerta(), c = alertaCfg();
  if (!L.length) return `<p class="muted">Nenhuma parcela atrasada ou vencendo nos próximos ${c.dias} dias. 👍</p>`;
  const bloco = (g, t) => { const xs = L.filter(x => x.grupo === g); return xs.length ? `<h4 style="margin:12px 0 2px">${t} (${xs.length}) · ${brl(xs.reduce((s, x) => s + Number(x.f.valor), 0))}</h4>${xs.map(linhaAlerta).join('')}` : ''; };
  return bloco('atrasadas', '⚠️ Atrasadas') + bloco('hoje', '📌 Vencem hoje') + bloco('proximas', `🗓️ Próximos ${c.dias} dias`);
}
window.abrirAlertas = () => {
  document.querySelectorAll('.modal.alertas').forEach(x => x.remove());
  const m = document.createElement('div'); m.className = 'modal alertas';
  m.innerHTML = `<div class="box" style="max-width:720px"><div class="top"><h3 style="margin:0">🔔 Pagamentos de animais</h3><div class="row"><button class="sec" onclick="state.crTab='agenda';location.hash='criacao';this.closest('.modal').remove()">Abrir agenda</button><button class="sec" data-x>Fechar</button></div></div>
    <div id="alertasCorpo">${painelAlertas()}</div><p class="muted" style="margin-bottom:0">Avisos de ${alertaCfg().dias} dias de antecedência${alertaCfg().receber ? ', incluindo recebimentos de vendas' : ''}. Ajuste em Configurações.</p></div>`;
  document.body.appendChild(m);
  m.querySelector('[data-x]').onclick = () => m.remove(); m.onclick = (e) => { if (e.target === m) m.remove(); };
};
window.baixarDoAlerta = (id) => { baixar(id); const c = document.getElementById('alertasCorpo'); if (c) c.innerHTML = painelAlertas(); };

// sino no topo + janela ao abrir (uma vez por dia, por aparelho)
let _alertaMostrado = false;
window.atualizarSino = () => {
  const top = document.querySelector('.main .top'); if (!top) return;
  let s = document.getElementById('sino');
  if (!s) { s = document.createElement('button'); s.id = 'sino'; s.className = 'sec'; s.title = 'Pagamentos de animais'; s.onclick = abrirAlertas; s.style.position = 'relative'; top.querySelector('.row').appendChild(s); }
  const L = parcelasAlerta(), urg = L.filter(x => x.d <= 0).length;
  s.innerHTML = `🔔${L.length ? `<span style="position:absolute;top:-6px;right:-6px;background:${urg ? 'var(--bad)' : 'var(--warn)'};color:#fff;border-radius:99px;font-size:11px;min-width:18px;height:18px;line-height:18px;padding:0 5px;font-weight:700">${L.length}</span>` : ''}`;
  // janela automática: só depois que os dados carregaram (na nuvem, quando ela responder)
  const carregado = typeof NUVEM === 'undefined' || !NUVEM.db || NUVEM.ativo;
  if (!_alertaMostrado && carregado && alertaCfg().abrir && L.some(x => x.d <= Math.min(1, alertaCfg().dias))) {
    _alertaMostrado = true;
    let ja = ''; try { ja = localStorage.getItem('cn_alerta_dia') || ''; } catch (e) { /* sem cache */ }
    if (ja !== today()) { try { localStorage.setItem('cn_alerta_dia', today()); } catch (e) { /* sem cache */ } setTimeout(abrirAlertas, 300); }
  }
};
window.cartaoAlertasConfig = () => { const c = alertaCfg(); return `<div class="card"><h3>🔔 Alertas de pagamento</h3>
  <div class="row"><label style="margin:0">Avisar com</label><select style="max-width:120px" onchange="DB.data.config.alertaDias=Number(this.value);DB.save();render()">${[1, 2, 3, 5, 7, 10, 15].map(d => `<option value="${d}" ${d === c.dias ? 'selected' : ''}>${d} dia(s)</option>`).join('')}</select><label style="margin:0">de antecedência</label></div>
  <label style="display:flex;gap:6px;align-items:center;margin:8px 0 0;color:var(--ink);font-size:14px"><input type="checkbox" style="width:auto" ${c.abrir ? 'checked' : ''} onchange="DB.data.config.alertaAbrir=this.checked;DB.save()"> Mostrar a janela de aviso ao abrir o sistema (uma vez por dia)</label>
  <label style="display:flex;gap:6px;align-items:center;margin:6px 0 0;color:var(--ink);font-size:14px"><input type="checkbox" style="width:auto" ${c.receber ? 'checked' : ''} onchange="DB.data.config.alertaReceber=this.checked;DB.save();render()"> Avisar também os recebimentos de vendas</label></div>`; };
