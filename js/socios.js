// Sócios dos animais de criação + acerto mensal de custos por sócio.
// A sociedade de um animal pode ser definida direto na ficha (a.sociedade + a.sociedadeDesde).
// A partir dessa data, compras e vendas lançadas depois continuam alterando a divisão.

// ---------- composição: base manual (se houver) + negócios posteriores ----------
(function () {
  const calcNegocios = composicao; // versão original (só pelos negócios)
  composicao = function (animalId, ate = '9999-12-31') {
    const an = animal(animalId);
    if (!an || !Array.isArray(an.sociedade) || !an.sociedade.length) return calcNegocios(animalId, ate);
    const desde = an.sociedadeDesde || '0000-00-00', c = {};
    an.sociedade.forEach(p => { c[p.socioId] = (c[p.socioId] || 0) + Number(p.pct || 0); });
    DB.list('negocios').filter(n => n.animalId === animalId && (!n.produto || n.produto === 'Animal') && n.data > desde && n.data <= ate).sort((a, b) => a.data.localeCompare(b.data)).forEach(n => {
      (n.participacoes || []).forEach(p => { const fr = Number(n.pctAnimal || 100) * Number(p.pct) / 100; c[p.socioId] = (c[p.socioId] || 0) + (n.tipo === 'Compra' ? fr : -fr); });
      if (n.contraparteSocioId) c[n.contraparteSocioId] = (c[n.contraparteSocioId] || 0) + (n.tipo === 'Venda' ? 1 : -1) * Number(n.pctAnimal || 100);
    });
    Object.keys(c).forEach(k => { if (Math.abs(c[k]) < 0.001) delete c[k]; });
    return c;
  };
})();
const textoSociedade = (id) => { const c = composicao(id); return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${sname(k)} ${pct(v)}`).join(' · ') || 'sem sociedade registrada'; };

// ---------- definir sócios na ficha do animal ----------
window.definirSociedade = (id) => {
  const a = animal(id), atual = composicao(id), m = document.createElement('div'); m.className = 'modal';
  const linhas = Object.keys(atual).length ? Object.entries(atual).map(([socioId, p]) => ({ socioId, pct: Math.round(p * 100) / 100 })) : [{ socioId: socioProprio()?.id || '', pct: 100 }];
  const opts = (sel) => DB.list('socios').map(s => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.nome)}${s.proprio === 'Sim' ? ' (nós)' : ''}</option>`).join('');
  const linha = (p = {}) => `<div class="row soc2" style="margin-bottom:6px"><select style="flex:2">${opts(p.socioId)}</select><input type="number" step="any" min="0" max="100" placeholder="%" value="${p.pct ?? ''}" style="max-width:110px"><button type="button" class="del" onclick="this.parentNode.remove();window._socSoma()">✕</button></div>`;
  m.innerHTML = `<form class="box" style="max-width:560px"><div class="top"><h3 style="margin:0">🤝 Sócios de ${esc(a.nome)}</h3><button type="button" class="sec" data-x>Fechar</button></div>
    <p class="muted" style="margin-top:0">Quem é dono de quanto deste animal hoje. Os custos do animal são divididos por essas porcentagens no acerto mensal.</p>
    <div id="socLinhas">${linhas.map(linha).join('')}</div>
    <div class="row"><button type="button" class="sec" id="socMais">+ Sócio</button><button type="button" class="lnk" onclick="novoSocio(()=>{})">Cadastrar novo sócio</button><b id="socSoma"></b></div>
    ${a.sociedade?.length ? `<p class="muted">Definido manualmente em ${fdate(a.sociedadeDesde)}. <button type="button" class="lnk" id="socLimpar">voltar a calcular só pelas compras e vendas</button></p>` : '<p class="muted">Hoje a divisão vem das compras e vendas registradas.</p>'}
    <div class="row" style="justify-content:flex-end;margin-top:10px"><button type="button" class="sec" data-x>Cancelar</button><button type="submit">Salvar</button></div></form>`;
  document.body.appendChild(m);
  const $m = (q) => m.querySelector(q), ler = () => [...m.querySelectorAll('.soc2')].map(r => ({ socioId: r.querySelector('select').value, pct: Number(r.querySelector('input').value) || 0 })).filter(p => p.socioId && p.pct > 0);
  window._socSoma = () => { const s = ler().reduce((t, p) => t + p.pct, 0); $m('#socSoma').innerHTML = ` Soma: <span style="color:${Math.abs(s - 100) < 0.01 ? 'var(--ok)' : 'var(--bad)'}">${pct(s)}</span>`; };
  $m('#socMais').onclick = () => { $m('#socLinhas').insertAdjacentHTML('beforeend', linha()); window._socSoma(); };
  m.addEventListener('input', window._socSoma); m.addEventListener('change', window._socSoma); window._socSoma();
  m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => m.remove());
  const limpar = $m('#socLimpar'); if (limpar) limpar.onclick = () => { DB.upsert('animais', { ...animal(id), sociedade: [], sociedadeDesde: '' }); m.remove(); render(); };
  m.querySelector('form').onsubmit = (e) => {
    e.preventDefault(); const L = ler(), soma = L.reduce((t, p) => t + p.pct, 0);
    if (Math.abs(soma - 100) > 0.01) return avisar(`A soma precisa dar 100% (está em ${pct(soma)}).`);
    const uni = {}; L.forEach(p => uni[p.socioId] = (uni[p.socioId] || 0) + p.pct);
    DB.upsert('animais', { ...animal(id), sociedade: Object.entries(uni).map(([socioId, p]) => ({ socioId, pct: p })), sociedadeDesde: today() });
    m.remove(); render();
  };
};

// ---------- acerto mensal ----------
function acertoDoMes(mes) {
  const ini = mes + '-01', fim = addDays(addMonths(ini, 1), -1), C = calcCustos(ini, fim > today() ? today() : fim);
  const por = {}; // socioId -> { total, animais: [{a, pct, custo, parte, itens}] }
  DB.list('animais').filter(a => a.posse !== 'Pensão' && a.status !== 'Externo').forEach(a => {
    const c = C[a.id]; if (!c) return; const custo = c.diretos + c.rateio; if (custo <= 0.004) return;
    const comp = composicao(a.id, fim);
    Object.entries(comp).forEach(([sid, p]) => { if (p <= 0) return; const x = por[sid] || (por[sid] = { total: 0, animais: [] }); const parte = custo * p / 100; x.total += parte; x.animais.push({ a, pct: p, custo, parte, itens: c.itens.filter(i => i.v < 0) }); });
  });
  return { ini, fim, por };
}
const acertoId = (mes, sid) => `acerto-${mes}-${sid}`;
window.marcarAcerto = (mes, sid, valor) => { const id = acertoId(mes, sid), x = DB.get('acertos', id); DB.upsert('acertos', x?.pagoEm ? { ...x, pagoEm: '' } : { id, mes, socioId: sid, valor: Math.round(valor * 100) / 100, pagoEm: today() }); render(); };
function nomeMesAno(mes) { return new Date(mes + '-15T12:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase()); }
window.telaAcerto = () => {
  const mes = state.acMes || (state.acMes = mesPadraoAcerto()), { por } = acertoDoMes(mes), eu = socioProprio();
  const socios = Object.entries(por).sort((x, y) => (x[0] === eu?.id) - (y[0] === eu?.id) || y[1].total - x[1].total);
  const aberto = state.acAberto;
  return `<div class="card row"><b>Mês:</b><input type="month" value="${mes}" onchange="state.acMes=this.value;render()" style="max-width:180px">
      <button class="sec" onclick="state.acMes=addMonths(('${mes}')+'-01',-1).slice(0,7);render()">‹ anterior</button><button class="sec" onclick="state.acMes=addMonths(('${mes}')+'-01',1).slice(0,7);render()">próximo ›</button></div>
    <div class="card"><h3>🤝 Acerto dos sócios · ${nomeMesAno(mes)}</h3>
    ${socios.length ? table([
      ['Sócio', ([sid]) => `<b>${esc(sname(sid))}</b>${sid === eu?.id ? ' <span class="tag">parte do haras</span>' : ''}`],
      ['Animais', ([, x]) => x.animais.length],
      ['Custo do mês (parte dele)', ([, x]) => `<b style="color:var(--bad)">${brl(x.total)}</b>`],
      ['Situação', ([sid, x]) => { if (sid === eu?.id) return '—'; const r = DB.get('acertos', acertoId(mes, sid)); return r?.pagoEm ? `<span class="tag ok">Recebido em ${fdate(r.pagoEm)}</span>` : '<span class="tag warn">Em aberto</span>'; }],
    ], socios, ([sid, x]) => `<button class="lnk" onclick="state.acAberto=state.acAberto==='${sid}'?null:'${sid}';render()">${aberto === sid ? 'Fechar' : 'Detalhes'}</button><button class="lnk" onclick="pdfAcerto('${mes}','${sid}')">PDF</button>${sid === eu?.id ? '' : `<button class="lnk" onclick="marcarAcerto('${mes}','${sid}',${x.total})">${DB.get('acertos', acertoId(mes, sid))?.pagoEm ? 'Desfazer' : '✓ Recebido'}</button>`}`) : '<p class="muted">Nenhum custo de animal de criação neste mês.</p>'}
    ${aberto && por[aberto] ? `<h4 style="margin-top:16px">Detalhe · ${esc(sname(aberto))}</h4>${table([['Animal', y => `<b>${esc(y.a.nome)}</b>`], ['% do sócio', y => pct(y.pct)], ['Custo total do animal no mês', y => brl(y.custo)], ['Parte do sócio', y => `<b>${brl(y.parte)}</b>`]], por[aberto].animais.sort((p, q) => q.parte - p.parte))}` : ''}
    <p class="muted">Custo do mês de cada animal de criação (ração, veterinário, vacinas, ferrageamento, reprodução e a parte dele nos gastos gerais), dividido pela % de cada sócio. A sociedade de cada animal se define na ficha dele (botão <b>🤝 Sócios</b>) ou pelas compras e vendas.</p></div>
    <div class="card"><h3>Sociedade dos animais de criação</h3>${table([['Animal', a => `<b>${esc(a.nome)}</b>`], ['Sócios', a => esc(textoSociedade(a.id))]], DB.list('animais').filter(a => a.status === 'Ativo' && a.posse !== 'Pensão').sort((p, q) => p.nome.localeCompare(q.nome)), a => `<button class="lnk" onclick="definirSociedade('${a.id}')">Definir sócios</button>`)}</div>`;
};

// ---------- PDF do acerto para mandar ao sócio ----------
window.pdfAcerto = async (mes, sid) => {
  try {
    const JsPDF = await carregarJsPDF(), logo = await logoDataURL(), { por } = acertoDoMes(mes), x = por[sid]; if (!x) return avisar('Sem custos para este sócio no mês.');
    const doc = new JsPDF({ unit: 'mm', format: 'a4' });
    cabecalhoPDF(doc, `Acerto de custos · ${nomeMesAno(mes)}`, logo);
    let y = 36; doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(sname(sid), 12, y);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.text(`Total do mês: ${brl(x.total)}`, 12, y + 7); y += 14;
    y = tituloSecao(doc, y, 'Resumo por animal');
    y = tabelaPDF(doc, y, ['Animal', '% do sócio', 'Custo do animal', 'Parte do sócio'], x.animais.sort((p, q) => q.parte - p.parte).map(z => [z.a.nome, pct(z.pct), brl(z.custo), brl(z.parte)]).concat([['TOTAL', '', '', brl(x.total)]]), { didParseCell: (d) => { if (d.row.index === x.animais.length) d.cell.styles.fontStyle = 'bold'; } });
    y = garantirEspaco(doc, y, 30); y = tituloSecao(doc, y, 'Detalhe dos custos');
    const linhas = []; x.animais.forEach(z => z.itens.sort((p, q) => p.data.localeCompare(q.data)).forEach(i => linhas.push([z.a.nome, fdate(i.data), (i.desc || '') + (i.origem && !/^Despesa direta$/.test(i.origem) ? ` (${i.origem})` : ''), brl(-i.v), brl(-i.v * z.pct / 100)])));
    tabelaPDF(doc, y, ['Animal', 'Data', 'Descrição', 'Valor', 'Parte do sócio'], linhas, { styles: { fontSize: 7.8, cellPadding: 1.4 } });
    rodapesPDF(doc);
    await download(`Acerto ${sname(sid)} ${mes}.pdf`.replace(/[\\/:*?"<>|]/g, ''), doc.output('blob'), 'application/pdf');
  } catch (e) { avisar('Não consegui gerar o PDF: ' + (e?.message || e)); }
};

// abre no mês atual se já tiver custo lançado nele; senão no mês anterior (o mês que está fechando)
function mesPadraoAcerto() {
  const m = today().slice(0, 7);
  const tem = DB.list('financeiro').some(f => !f.negocioId && f.tipo === 'Despesa' && (f.data || '').startsWith(m));
  return tem ? m : addMonths(m + '-01', -1).slice(0, 7);
}
