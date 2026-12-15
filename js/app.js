// Crina – Gestão de Haras. SPA em JavaScript puro.
DB.load();
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fdate = (d) => d ? d.split('-').reverse().join('/') : '';
const daysUntil = (d) => Math.round((new Date(d + 'T00:00') - new Date(today() + 'T00:00')) / 864e5);
const addDays = (d, n) => { const x = new Date(d + 'T00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const animal = (id) => DB.get('animais', id);
const aname = (id) => animal(id)?.nome || '';
const idade = (n) => { if (!n) return ''; const m = Math.floor((new Date() - new Date(n)) / (30.44 * 864e5)); return m < 24 ? m + ' meses' : Math.floor(m / 12) + ' anos'; };
const GESTACAO = 340;
// Previsão de parto: pela cobertura; na TE sem data de cobertura, pela inovulação (embrião ~8 dias)
const previsaoParto = (r) => r.status !== 'Gestante' || r.dataParto ? null : r.dataCobertura ? addDays(r.dataCobertura, GESTACAO) : r.dataInovulacao ? addDays(r.dataInovulacao, GESTACAO - 8) : null;
// Só o último registro de cada (animal, tipo, produto) define a próxima dose
function pendenciasSanitarias() {
  const ult = {};
  DB.list('sanidade').forEach(x => { const k = [x.animalId, x.tipo, (x.produto || '').toLowerCase()].join('|'); if (!ult[k] || (x.data || '') > (ult[k].data || '')) ult[k] = x; });
  return Object.values(ult).filter(x => x.proxima && animal(x.animalId)?.status === 'Ativo').sort((a, b) => a.proxima.localeCompare(b.proxima));
}
const ABCCMM_URL = 'https://www.abccmm.org.br/animais';
// Consulta na ABCCMM. Dentro do link do Claude, abrir outra aba e copiar texto podem ser bloqueados,
// por isso a janela mostra o nome para copiar, o link e o endereço por escrito.
async function copiarTexto(t, campo) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* bloqueado: tenta pelo campo */ }
  try { if (campo) { campo.focus(); campo.select(); campo.setSelectionRange(0, 9999); return document.execCommand('copy'); } } catch (e) { /* sem cópia automática */ }
  return false;
}
window.verABCCMM = (id) => {
  const a = animal(id) || {}, m = document.createElement('div'); m.className = 'modal'; m.style.alignItems = 'center';
  m.innerHTML = `<div class="box" style="max-width:520px"><div class="top"><h3 style="margin:0">🔎 Consultar na ABCCMM</h3><button type="button" class="sec" data-x>Fechar</button></div>
    <p style="margin-top:0"><b>1.</b> Copie o nome do animal:</p>
    <div class="row"><input id="ab_nome" readonly value="${esc(a.nome || '')}" style="flex:1"><button id="ab_copiar">Copiar nome</button></div>
    ${a.registro ? `<p class="muted" style="margin:6px 0 0">Registro: <b>${esc(a.registro)}</b></p>` : ''}
    <p><b>2.</b> Abra a consulta e cole o nome na busca:</p>
    <a class="btn" href="${ABCCMM_URL}" target="_blank" rel="noopener" style="color:#fff">Abrir site da ABCCMM ↗</a>
    <p class="muted" style="margin-top:12px">Se o site não abrir, copie este endereço e cole no navegador:</p>
    <div class="row"><input id="ab_url" readonly value="${ABCCMM_URL}" style="flex:1"><button class="sec" id="ab_cpurl">Copiar endereço</button></div>
    <p class="muted" style="margin-bottom:0"><b>3.</b> Depois, salve a página da genealogia (print ou PDF) e use <b>Importar da ABCCMM</b> na aba Genealogia.</p></div>`;
  document.body.appendChild(m);
  const ok = (b, txt) => { b.textContent = txt; setTimeout(() => { b.textContent = b.id === 'ab_copiar' ? 'Copiar nome' : 'Copiar endereço'; }, 2000); };
  m.querySelector('#ab_copiar').onclick = async (e) => ok(e.target, (await copiarTexto(a.nome || '', m.querySelector('#ab_nome'))) ? '✓ Copiado' : 'Selecione e copie');
  m.querySelector('#ab_cpurl').onclick = async (e) => ok(e.target, (await copiarTexto(ABCCMM_URL, m.querySelector('#ab_url'))) ? '✓ Copiado' : 'Selecione e copie');
  m.querySelectorAll('input[readonly]').forEach(i => i.onfocus = () => i.select());
  m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => m.remove());
  m.onclick = (e) => { if (e.target === m) m.remove(); };
};

// ---------- Perfis e permissões ----------
const MODULOS = [
  ['dashboard', 'Painel'], ['animais', 'Animais'], ['reproducao', 'Reprodução'], ['criacao', 'Criação'], ['pensao', 'Pensão'], ['sanidade', 'Sanidade'],
  ['financeiro', 'Financeiro (manejo)'], ['estoque', 'Estoque'], ['relatorios', 'Relatórios'], ['site', 'Site do Haras'],
  ['usuarios', 'Usuários'], ['config', 'Configurações'],
];
const PERFIS = {
  'Administrador': MODULOS.map(m => m[0]),
  'Veterinário': ['dashboard', 'animais', 'reproducao', 'sanidade', 'relatorios'],
  'Funcionário': ['dashboard', 'animais', 'sanidade', 'estoque'],
  'Financeiro': ['dashboard', 'criacao', 'pensao', 'financeiro', 'estoque', 'relatorios'],
};
function usuarioAtual() {
  const u = DB.get('usuarios', DB.data.config.usuarioAtual) || DB.list('usuarios')[0];
  return u || { nome: 'Admin', perfil: 'Administrador' };
}
const pode = (mod) => (PERFIS[usuarioAtual().perfil] || []).includes(mod);

// ---------- Formulários genéricos ----------
const animalOpts = (filtro) => DB.list('animais').filter(filtro || (() => true)).sort((a, b) => a.nome.localeCompare(b.nome)).map(a => [a.id, a.nome]);

function field(f, v) {
  const id = 'f_' + f.k, req = f.req ? 'required' : '';
  let input;
  if (f.t === 'select' || f.t === 'animal') {
    const opts = typeof f.opts === 'function' ? f.opts() : f.opts;
    input = `<select id="${id}" ${req}><option value="">—</option>${opts.map(o => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${val == v ? 'selected' : ''}>${esc(lab)}</option>`; }).join('')}</select>`;
  } else if (f.t === 'textarea') input = `<textarea id="${id}" rows="3">${esc(v)}</textarea>`;
  else if (f.t === 'file') input = `<input id="${id}" type="file" accept="image/*">${v ? `<img src="${v}" class="thumb" style="margin-top:6px">` : ''}`;
  else input = `<input id="${id}" type="${f.t || 'text'}" ${f.t === 'number' ? 'step="any"' : ''} value="${esc(v)}" ${req}>`;
  return `<div class="${f.full ? 'full' : ''}"><label for="${id}">${esc(f.l)}${f.req ? ' *' : ''}</label>${input}</div>`;
}

function openForm(title, fields, obj, onSave) {
  obj = obj || {};
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<form class="box"><div class="top"><h3 style="margin:0">${esc(title)}</h3><button type="button" class="sec" data-x>Fechar</button></div>
    <div class="grid">${fields.map(f => field(f, obj[f.k])).join('')}</div>
    <div class="row" style="margin-top:16px;justify-content:flex-end"><button type="button" class="sec" data-x>Cancelar</button><button type="submit">Salvar</button></div></form>`;
  document.body.appendChild(m);
  m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => m.remove());
  m.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const out = { ...obj };
    for (const f of fields) {
      const el = $('#f_' + f.k, m);
      if (f.t === 'file') { if (el.files[0]) out[f.k] = await resizeImage(el.files[0]); }
      else out[f.k] = f.t === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value;
    }
    if ((await onSave(out)) === false) return;
    m.remove(); render();
  };
}

function resizeImage(file, max = 600) {
  return new Promise(res => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = img.width * s; c.height = img.height * s;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.8));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}

function table(cols, rows, actions) {
  if (!rows.length) return '<p class="muted">Nenhum registro encontrado.</p>';
  return `<div class="tw"><table><thead><tr>${cols.map(c => `<th>${c[0]}</th>`).join('')}${actions ? '<th></th>' : ''}</tr></thead><tbody>
    ${rows.map(r => `<tr>${cols.map(c => `<td>${c[1](r)}</td>`).join('')}${actions ? `<td class="right" style="white-space:nowrap">${actions(r)}</td>` : ''}</tr>`).join('')}
  </tbody></table></div>`;
}
const del = async (col, id) => { if (await confirmar('Excluir este registro?', 'Excluir', true)) { DB.remove(col, id); render(); } };
const statusTag = (dias) => dias < 0 ? `<span class="tag bad">Vencido há ${-dias}d</span>` : dias <= 15 ? `<span class="tag warn">Em ${dias}d</span>` : `<span class="tag ok">Em ${dias}d</span>`;

// ---------- Definições dos cadastros ----------
const F_ANIMAL = [
  { k: 'nome', l: 'Nome', req: true }, { k: 'registro', l: 'Nº de registro' }, { k: 'chip', l: 'Microchip' },
  { k: 'sexo', l: 'Sexo', t: 'select', opts: ['Macho', 'Fêmea', 'Macho castrado'], req: true },
  { k: 'raca', l: 'Raça' }, { k: 'pelagem', l: 'Pelagem' }, { k: 'nascimento', l: 'Nascimento', t: 'date' },
  { k: 'categoria', l: 'Categoria', t: 'select', opts: ['Garanhão', 'Matriz', 'Doadora', 'Receptora', 'Potro', 'Potra', 'Recria', 'Serviço', 'Esporte', 'Outro'] },
  { k: 'status', l: 'Situação', t: 'select', opts: ['Ativo', 'Vendido', 'Morto', 'Emprestado', 'Externo'], req: true },
  { k: 'local', l: 'Local (baia/piquete)' },
  { k: 'posse', l: 'Posse', t: 'select', opts: ['Próprio', 'Pensão'], req: true },
  { k: 'dataEntrada', l: 'Entrada no haras', t: 'date' }, { k: 'dataSaida', l: 'Saída do haras', t: 'date' },
  { k: 'pesoRateio', l: 'Peso no rateio de custos (1 = adulto)', t: 'number' },
  { k: 'valorPensao', l: 'Pensão: valor mensal cobrado (R$)', t: 'number' }, { k: 'telefoneProp', l: 'Pensão: telefone do proprietário' },
  { k: 'paiId', l: 'Pai', t: 'animal', opts: () => animalOpts(a => a.sexo !== 'Fêmea') },
  { k: 'maeId', l: 'Mãe', t: 'animal', opts: () => animalOpts(a => a.sexo === 'Fêmea') },
  { k: 'proprietario', l: 'Proprietário' }, { k: 'criador', l: 'Criador' },
  { k: 'origem', l: 'Origem', t: 'select', opts: ['Nascido no haras', 'Comprado', 'Recebido em troca', 'Outro'] }, { k: 'valorEstimado', l: 'Valor estimado (R$)', t: 'number' },
  { k: 'foto', l: 'Foto', t: 'file' },
  { k: 'aVenda', l: 'Exibir à venda no site?', t: 'select', opts: ['Não', 'Sim'] }, { k: 'preco', l: 'Preço de venda (R$)', t: 'number' },
  { k: 'descricaoVenda', l: 'Descrição para o site', t: 'textarea', full: true },
  { k: 'obs', l: 'Observações', t: 'textarea', full: true },
];
const F_BIO = [{ k: 'data', l: 'Data', t: 'date', req: true }, { k: 'peso', l: 'Peso (kg)', t: 'number' }, { k: 'altura', l: 'Altura cernelha (m)', t: 'number' }, { k: 'toracico', l: 'Perímetro torácico (m)', t: 'number' }, { k: 'canela', l: 'Perímetro de canela (m)', t: 'number' }, { k: 'escore', l: 'Escore corporal (1-9)', t: 'number' }];
const F_MOV = [{ k: 'tipo', l: 'Tipo', t: 'select', opts: ['Entrada', 'Saída'], req: true }, { k: 'data', l: 'Data', t: 'date', req: true }, { k: 'motivo', l: 'Motivo', t: 'select', opts: ['Nascimento', 'Compra', 'Venda', 'Empréstimo', 'Devolução', 'Exposição/Prova', 'Óbito', 'Transferência'] }, { k: 'origemDestino', l: 'Origem / destino' }, { k: 'gta', l: 'Nº GTA' }, { k: 'obs', l: 'Observações', t: 'textarea', full: true }];
const F_REPRO = [
  { k: 'eguaId', l: 'Égua', t: 'animal', opts: () => animalOpts(a => a.sexo === 'Fêmea'), req: true },
  { k: 'garanhaoId', l: 'Garanhão', t: 'animal', opts: () => animalOpts(a => a.sexo === 'Macho') },
  { k: 'metodo', l: 'Método', t: 'select', opts: ['Monta natural', 'Monta controlada', 'Inseminação (sêmen fresco)', 'Inseminação (sêmen resfriado)', 'Inseminação (sêmen congelado)', 'Inseminação artificial', 'Transferência de embrião'] },
  { k: 'dataInovulacao', l: 'Data da inovulação (TE)', t: 'date' },
  { k: 'receptoraId', l: 'Receptora (TE)', t: 'animal', opts: () => animalOpts(a => a.sexo === 'Fêmea') },
  { k: 'dataCobertura', l: 'Data da cobertura/IA', t: 'date', req: true },
  { k: 'dataDG', l: 'Data do diagnóstico', t: 'date' },
  { k: 'resultadoDG', l: 'Resultado do diagnóstico', t: 'select', opts: ['Aguardando', 'Prenhe', 'Vazia', 'Gemelar', 'Reabsorção/Aborto'] },
  { k: 'status', l: 'Situação', t: 'select', opts: ['Coberta', 'Gestante', 'Vazia', 'Parida', 'Aborto'] },
  { k: 'dataParto', l: 'Data do parto', t: 'date' },
  { k: 'potroId', l: 'Produto (potro)', t: 'animal', opts: () => animalOpts() },
  { k: 'veterinario', l: 'Veterinário' }, { k: 'obs', l: 'Observações', t: 'textarea', full: true },
];
const F_SAN = [
  { k: 'animalId', l: 'Animal', t: 'animal', opts: () => animalOpts(a => a.status === 'Ativo'), req: true },
  { k: 'tipo', l: 'Tipo', t: 'select', opts: ['Vacina', 'Vermifugação', 'Exame', 'Tratamento', 'Consulta', 'Cirurgia', 'Casqueamento', 'Ferrageamento', 'Casqueamento/Ferrageamento', 'Odontologia', 'Outro'], req: true },
  { k: 'produto', l: 'Produto / procedimento', req: true }, { k: 'data', l: 'Data de aplicação', t: 'date', req: true },
  { k: 'proxima', l: 'Próxima aplicação / retorno', t: 'date' }, { k: 'dose', l: 'Dose / lote' },
  { k: 'responsavel', l: 'Responsável / veterinário' }, { k: 'custo', l: 'Custo (R$)', t: 'number' },
  { k: 'obs', l: 'Observações / diagnóstico', t: 'textarea', full: true },
];
const RATEIOS = ['Todos os animais', 'Somente criação', 'Somente pensão', 'Não ratear'];
const F_FIN = () => [
  { k: 'tipo', l: 'Tipo', t: 'select', opts: ['Receita', 'Despesa'], req: true }, { k: 'data', l: 'Data / vencimento', t: 'date', req: true },
  { k: 'descricao', l: 'Descrição', req: true }, { k: 'valor', l: 'Valor (R$)', t: 'number', req: true },
  { k: 'centro', l: 'Centro de custo', t: 'select', opts: DB.data.centrosCusto },
  { k: 'animalId', l: 'Animal relacionado (custo/receita direto)', t: 'animal', opts: () => animalOpts() },
  { k: 'rateio', l: 'Sem animal: ratear despesa entre', t: 'select', opts: RATEIOS },
  { k: 'status', l: 'Situação', t: 'select', opts: ['Pago', 'Pendente'], req: true },
  { k: 'forma', l: 'Forma de pagamento', t: 'select', opts: ['Pix', 'Dinheiro', 'Boleto', 'Cartão', 'Transferência', 'Cheque'] },
  { k: 'contraparte', l: 'Cliente / fornecedor' }, { k: 'obs', l: 'Observações', t: 'textarea', full: true },
];
const F_EST = [{ k: 'item', l: 'Item', req: true }, { k: 'categoria', l: 'Categoria', t: 'select', opts: ['Alimentação', 'Medicamento', 'Suplemento', 'Material', 'Sêmen', 'Outros'] }, { k: 'quantidade', l: 'Quantidade', t: 'number', req: true }, { k: 'unidade', l: 'Unidade' }, { k: 'minimo', l: 'Estoque mínimo', t: 'number' }, { k: 'custoUnit', l: 'Custo unitário (R$)', t: 'number' }, { k: 'validade', l: 'Validade', t: 'date' }];
const F_USU = [{ k: 'nome', l: 'Nome', req: true }, { k: 'email', l: 'E-mail', t: 'email' }, { k: 'perfil', l: 'Perfil de acesso', t: 'select', opts: Object.keys(PERFIS), req: true }, { k: 'ativo', l: 'Ativo', t: 'select', opts: ['Sim', 'Não'] }];

// ---------- Views ----------
let state = { view: 'dashboard', animalId: null, tab: 'dados', filtro: '', finMes: today().slice(0, 7) };
const V = {};

V.dashboard = () => {
  const ativos = DB.list('animais').filter(a => a.status === 'Ativo');
  if (typeof migrarRepro === 'function') migrarRepro();
  const sitE = typeof situacaoEgua === 'function' ? eguasRepro().map(a => ({ a, st: situacaoEgua(a.id) })) : [];
  const gest = sitE.filter(x => x.st.status === 'Prenhe');
  const alertas = pendenciasSanitarias().filter(s => daysUntil(s.proxima) <= 30);
  const mes = today().slice(0, 7), fin = DB.list('financeiro').filter(f => f.data.startsWith(mes));
  const rec = fin.filter(f => f.tipo === 'Receita').reduce((s, f) => s + f.valor, 0), desp = fin.filter(f => f.tipo === 'Despesa').reduce((s, f) => s + f.valor, 0);
  const partos = gest.filter(x => x.st.prevParto).sort((x, y) => x.st.prevParto.localeCompare(y.st.prevParto));
  const pend = DB.list('financeiro').filter(f => f.status === 'Pendente'), somaF = (arr, t) => arr.filter(f => f.tipo === t).reduce((s, f) => s + Number(f.valor), 0);
  const pendMes = pend.filter(f => f.data.startsWith(mes)), atrasadas = pend.filter(f => f.data < today());
  const nAte2 = ativos.filter(a => a.nascimento && daysUntil(a.nascimento) > -730).length;
  const baixo = DB.list('estoque').filter(e => Number(e.quantidade) <= Number(e.minimo));
  const dgPend = sitE.filter(x => x.st.status === 'Aguardando DG' && x.st.dias >= 14);
  const porCat = {}; ativos.forEach(a => porCat[a.categoria || 'Sem categoria'] = (porCat[a.categoria || 'Sem categoria'] || 0) + 1);
  const proprios = ativos.filter(a => a.posse !== 'Pensão');
  return `<div class="kpis">
    <div class="kpi"><small>Animais ativos</small><b>${ativos.length}</b><small>${proprios.filter(a => a.sexo === 'Fêmea').length} éguas · ${proprios.filter(a => a.sexo !== 'Fêmea').length} machos · ${nAte2} até 2 anos</small></div>
    ${pode('criacao') ? `<div class="kpi" style="cursor:pointer" onclick="state.crTab='patrimonio';location.hash='criacao'"><small>Patrimônio em animais (estimado)</small><b style="color:var(--ok)">${brl(patrimonio().total)}</b><small>nossa parte · ver detalhes</small></div>` : ''}
    <div class="kpi"><small>À venda · receptoras</small><b>${ativos.filter(a => a.aVenda === 'Sim').length} · ${ativos.filter(a => a.categoria === 'Receptora').length}</b></div>
    <div class="kpi"><small>Éguas gestantes</small><b>${gest.length}</b></div>
    <div class="kpi"><small>Alertas sanitários (30d)</small><b>${alertas.length}</b></div>
    ${pode('financeiro') ? `<div class="kpi"><small>Resultado do mês (tudo)</small><b style="color:${rec - desp >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(rec - desp)}</b></div>` : ''}
    ${pode('pensao') ? (() => { const C = calcCustos(mes + '-01', today()); const P = Object.entries(C).filter(([id]) => animal(id)?.posse === 'Pensão'); const r = P.reduce((s, [, c]) => s + c.receitas - c.diretos - c.rateio, 0); return `<div class="kpi"><small>Pensão: lucro/prejuízo no mês</small><b style="color:${r >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(r)}</b><small>${P.length} cavalo(s) de pensão</small></div>`; })() : ''}
  </div>
  ${pode('financeiro') ? `<div class="kpis"><div class="kpi"><small>A receber em ${mes.slice(5)}/${mes.slice(0, 4)}</small><b style="color:var(--ok)">${brl(somaF(pendMes, 'Receita'))}</b></div><div class="kpi"><small>A pagar em ${mes.slice(5)}/${mes.slice(0, 4)}</small><b style="color:var(--bad)">${brl(somaF(pendMes, 'Despesa'))}</b></div><div class="kpi" style="cursor:pointer" onclick="state.crTab='agenda';state.agSit='atrasadas';location.hash='criacao'"><small>Parcelas atrasadas</small><b style="color:${atrasadas.length ? 'var(--bad)' : 'inherit'}">${atrasadas.length}</b><small>${brl(somaF(atrasadas, 'Receita'))} a receber · ${brl(somaF(atrasadas, 'Despesa'))} a pagar</small></div></div>` : ''}
  ${pode('criacao') && typeof painelAlertas === 'function' ? `<div class="card"><div class="row" style="justify-content:space-between"><h3 style="margin:0">🔔 Pagamentos de animais</h3><button class="sec" onclick="state.crTab='agenda';location.hash='criacao'">Abrir agenda</button></div>${painelAlertas()}</div>` : ''}
  <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
    <div class="card"><h3>Agenda sanitária</h3>${table([['Animal', s => esc(aname(s.animalId))], ['Tipo', s => esc(s.tipo)], ['Produto', s => esc(s.produto)], ['Quando', s => fdate(s.proxima) + ' ' + statusTag(daysUntil(s.proxima))]], alertas.slice(0, 8))}</div>
    <div class="card"><h3>Previsão de partos</h3>${table([['Égua', x => `<a href="#reproducao" onclick="state.reproEgua='${x.a.id}'">${esc(x.a.nome)}</a>` + (x.st.ciclo?.te ? `<br><small class="muted">embrião de ${esc(aname(x.st.doadoraId))}</small>` : '')], ['Garanhão', x => esc(x.st.garanhao || '')], ['Previsão', x => fdate(x.st.prevParto) + ` <span class="muted">(${daysUntil(x.st.prevParto)}d)</span>`]], partos)}
      ${dgPend.length ? `<p><a href="#reproducao" onclick="state.rFiltro='dg';state.reproEgua=null"><span class="tag warn">${dgPend.length} égua(s) já podem fazer o diagnóstico de gestação</span></a></p>` : ''}</div>
    <div class="card"><h3>Plantel por categoria</h3>${Object.entries(porCat).map(([k, v]) => `<div style="margin:8px 0"><div class="row" style="justify-content:space-between"><span>${esc(k)}</span><b>${v}</b></div><div class="bar"><i style="width:${v / ativos.length * 100}%"></i></div></div>`).join('') || '<p class="muted">Sem animais.</p>'}</div>
    <div class="card"><h3>Estoque abaixo do mínimo</h3>${table([['Item', e => esc(e.item)], ['Qtd.', e => `${e.quantidade} ${esc(e.unidade || '')}`], ['Mínimo', e => e.minimo]], baixo)}</div>
  </div>`;
};

function vendaParcial(a) {
  if (!a || a.status === 'Vendido' || a.status === 'Externo') return null;
  const vs = DB.list('negocios').filter(n => n.animalId === a.id && n.tipo === 'Venda' && (!n.produto || n.produto === 'Animal'));
  if (!vs.length) return null;
  const eu = socioProprio(), nossa = eu ? (composicao(a.id)[eu.id] || 0) : 100;
  if (nossa <= 0.01 || nossa >= 99.99) return null;
  return { vendido: 100 - nossa, nossa, para: [...new Set(vs.map(n => (n.contraparteSocioId && sname(n.contraparteSocioId)) || n.contraparte).filter(Boolean))] };
}
const tagVendaParcial = (a) => { const v = vendaParcial(a); return v ? ` <span class="tag warn" title="O haras continua com ${pct(v.nossa)}">Vendida ${pct(v.vendido)}${v.para.length ? ' · ' + esc(v.para.join(', ')) : ''}</span>` : ''; };
const FILTROS_ANIMAIS = { ativos: ['Ativos (plantel)', a => a.status !== 'Externo' && !['Vendido', 'Morto'].includes(a.status)], haras: ['Todos do haras (inclui vendidos)', a => a.status !== 'Externo'], proprios: ['Só meus (sem pensão)', a => a.status === 'Ativo' && a.posse !== 'Pensão'], pensao: ['Só pensão', a => a.status === 'Ativo' && a.posse === 'Pensão'], vendidos: ['Vendidos (inclui venda parcial)', a => a.status === 'Vendido' || !!vendaParcial(a)], mortos: ['Mortos', a => a.status === 'Morto'], externos: ['Pais e garanhões de fora (só genealogia)', a => a.status === 'Externo'] };
const semAcento = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function listaAnimais() {
  const q = semAcento(state.filtro), fs = state.fAnimais || 'ativos';
  const rows = DB.list('animais').filter(FILTROS_ANIMAIS[fs][1]).filter(a => !q || semAcento([a.nome, a.registro, a.raca, a.categoria, a.status, a.local, a.pelagem].join(' ')).includes(q)).sort((a, b) => a.nome.localeCompare(b.nome));
  return `<p class="muted" style="margin:0 0 8px">${rows.length} animal(is)</p>` + table([
    ['', a => a.foto ? `<img src="${a.foto}" class="thumb">` : '<span class="thumb"></span>'],
    ['Nome', a => `<a href="#" onclick="state.animalId='${a.id}';state.tab='dados';render();return false"><b>${esc(a.nome)}</b></a><br><small class="muted">${esc(a.registro || '')}</small>`],
    ['Sexo', a => esc(a.sexo)], ['Idade', a => idade(a.nascimento)], ['Posse', a => a.posse === 'Pensão' ? `<span class="tag warn">Pensão</span><br><small class="muted">${esc(a.proprietario || '')}</small>` : '<span class="tag">Próprio</span>'], ['Raça', a => esc(a.raca)], ['Categoria', a => esc(a.categoria)], ['Local', a => esc(a.local)],
    ['Situação', a => `<span class="tag ${a.status === 'Ativo' ? 'ok' : a.status === 'Morto' ? 'bad' : ''}">${esc(a.status)}</span>` + tagVendaParcial(a)],
  ], rows, a => `<button class="lnk" onclick="editAnimal('${a.id}')">Editar</button><button class="del" onclick="del('animais','${a.id}')">Excluir</button>`);
}
// a busca atualiza só a lista: o campo continua com o cursor enquanto você digita
window.buscarAnimais = (v) => { state.filtro = v; const el = document.getElementById('listaAnimais'); if (el) el.innerHTML = listaAnimais(); };
V.animais = () => {
  if (state.animalId) return V.animal();
  const fs = state.fAnimais || 'ativos';
  return `<div class="card"><div class="row" style="margin-bottom:12px"><input id="buscaAnimais" type="search" placeholder="Buscar por nome, registro, raça, pelagem..." value="${esc(state.filtro)}" oninput="buscarAnimais(this.value)" autocomplete="off" style="max-width:380px">
    <select onchange="state.fAnimais=this.value;render()" style="max-width:280px">${Object.entries(FILTROS_ANIMAIS).map(([k, [l, f]]) => `<option value="${k}" ${k === fs ? 'selected' : ''}>${l} (${DB.list('animais').filter(f).length})</option>`).join('')}</select></div>
  <div id="listaAnimais">${listaAnimais()}</div></div>`;
};
// nome repetido: ignora acentos, maiúsculas e espaços extras
const chaveNome = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
window.nomeRepetido = (nome, ignorarId) => { const k = chaveNome(nome); return k ? DB.list('animais').find(a => a.id !== ignorarId && chaveNome(a.nome) === k) : null; };
window.avisoNomeRepetido = (x) => avisar(`Já existe um animal chamado "${x.nome}"${x.status === 'Externo' ? ' (cadastrado como pai/garanhão de fora, para a genealogia). Para trazê-lo para o plantel, edite esse cadastro em Animais → filtro "Pais e garanhões de fora" e mude a situação para Ativo.' : ` (${x.status || 'sem situação'}${x.registro ? ', registro ' + x.registro : ''}).`}\n\nUse outro nome ou edite o cadastro que já existe.`);
window.editAnimal = (id) => openForm(id ? 'Editar animal' : 'Novo animal', F_ANIMAL, id ? animal(id) : { status: 'Ativo', aVenda: 'Não', posse: 'Próprio', pesoRateio: 1, dataEntrada: today() }, o => { const r = nomeRepetido(o.nome, o.id); if (r) { avisoNomeRepetido(r); return false; } DB.upsert('animais', o); });

function node(id, cls, depth) {
  const a = animal(id);
  return `<div class="n ${cls}">${a ? `<a href="#" onclick="state.animalId='${a.id}';render();return false">${esc(a.nome)}</a><br><small class="muted">${esc(a.registro || a.pelagem || '')}</small>` : '<span class="muted">Desconhecido</span>'}</div>`;
}
function genealogia(a) {
  const p = animal(a.paiId), m = animal(a.maeId);
  return `<div class="tree">
    <div class="col">${node(a.paiId, 'm')}${node(a.maeId, 'f')}</div>
    <div class="col">${node(p?.paiId, 'm')}${node(p?.maeId, 'f')}${node(m?.paiId, 'm')}${node(m?.maeId, 'f')}</div>
    <div class="col">${[p?.paiId, p?.maeId, m?.paiId, m?.maeId].map(x => { const y = animal(x); return node(y?.paiId, 'm') + node(y?.maeId, 'f'); }).join('')}</div></div>`;
}

V.animal = () => {
  const a = animal(state.animalId); if (!a) { state.animalId = null; return V.animais(); }
  const filhos = DB.list('animais').filter(x => x.paiId === a.id || x.maeId === a.id);
  const bio = DB.list('biometria').filter(b => b.animalId === a.id).sort((x, y) => y.data.localeCompare(x.data));
  const mov = DB.list('movimentacoes').filter(b => b.animalId === a.id).sort((x, y) => y.data.localeCompare(x.data));
  const san = DB.list('sanidade').filter(b => b.animalId === a.id).sort((x, y) => y.data.localeCompare(x.data));
  const rep = DB.list('reproducao').filter(r => r.eguaId === a.id || r.garanhaoId === a.id || r.receptoraId === a.id);
  const fin = DB.list('financeiro').filter(f => f.animalId === a.id);
  const tabs = [['dados', 'Dados'], ['genealogia', 'Genealogia'], ['biometria', 'Biometria'], ['movimentacoes', 'Entradas e saídas'], ['sanidade', 'Prontuário'], ['reproducao', 'Reprodução'], ['financeiro', 'Custos e resultado'], ['anexos', `📎 Anexos (${DB.list('anexos').filter(x => x.animalId === a.id).length})`]];
  let body = '';
  if (state.tab === 'dados') body = `<div class="row" style="align-items:flex-start;gap:20px">${a.foto ? `<img src="${a.foto}" class="photo">` : '<div class="photo"></div>'}
    <div class="grid" style="flex:1">${[['Registro', a.registro], ['Microchip', a.chip], ['Sexo', a.sexo], ['Raça', a.raca], ['Pelagem', a.pelagem], ['Nascimento', fdate(a.nascimento) + (a.nascimento ? ` (${idade(a.nascimento)})` : '')], ['Categoria', a.categoria], ['Situação', a.status], ['Local', a.local], ['Pai', aname(a.paiId)], ['Mãe', aname(a.maeId)], ['Proprietário', a.proprietario], ['Criador', a.criador], ['Origem', a.origem], ['Valor estimado', a.valorEstimado ? brl(a.valorEstimado) : ''], ['À venda', a.aVenda === 'Sim' ? 'Sim – ' + brl(a.preco) : 'Não']].map(([k, v]) => `<div><label>${k}</label>${esc(v) || '—'}</div>`).join('')}
    ${(() => { const eu = socioProprio(), comp = composicao(a.id), nossa = eu ? (comp[eu.id] || 0) : 100; const compra = DB.list('negocios').filter(n => n.animalId === a.id && n.tipo === 'Compra' && (!n.produto || n.produto === 'Animal')).reduce((t, n) => t + Number(n.valor), 0); const dif = a.valorEstimado && compra ? a.valorEstimado - compra : null;
      return (a.posse !== 'Pensão' && a.status !== 'Externo' && typeof textoSociedade === 'function' ? `<div class="full"><label>Sócios do animal</label>${esc(textoSociedade(a.id))} <button class="lnk" onclick="definirSociedade('${a.id}')">🤝 Definir sócios</button></div>` : '') + (nossa < 99.99 && a.posse !== 'Pensão' ? `<div><label>Participação do haras</label><b>${pct(Math.max(nossa, 0))}</b>${a.valorEstimado && nossa > 0 ? ` · nossa parte ${brl(a.valorEstimado * nossa / 100)}` : ''}</div>` : '') +
        (compra ? `<div><label>Valor de compra</label>${brl(compra)}</div>` : '') +
        (dif !== null ? `<div><label>Valorização</label><b style="color:${dif >= 0 ? 'var(--ok)' : 'var(--bad)'}">${dif >= 0 ? '+' : ''}${brl(dif)} (${dif >= 0 ? '+' : ''}${Math.round(dif / compra * 100)}%)</b></div>` : ''); })()}
    ${a.obs ? `<div class="full"><label>Observações</label>${esc(a.obs)}</div>` : ''}</div></div>
    <h4>Filhos (${filhos.length})</h4>${filhos.map(f => `<a href="#" onclick="state.animalId='${f.id}';render();return false">${esc(f.nome)}</a>`).join(' · ') || '<span class="muted">Nenhum</span>'}`;
  if (state.tab === 'genealogia') body = (typeof editarArvore === 'function' && a.status !== 'Externo' ? `<div class="row" style="margin-bottom:12px"><button onclick="editarArvore('${a.id}',true)">📄 Importar da ABCCMM (print ou PDF)</button><button class="sec" onclick="editarArvore('${a.id}')">✏️ Preencher / corrigir manualmente</button><button class="sec" onclick="verABCCMM('${a.id}')">🔎 Abrir consulta na ABCCMM</button><span class="muted">${Object.keys(arvoreAtual(a.id)).length} de 14 ancestrais preenchidos</span></div>` : '') + genealogia(a);
  if (state.tab === 'anexos') body = typeof abaAnexos === 'function' ? abaAnexos(a) : '';
  if (state.tab === 'biometria') body = `<button onclick="openForm('Nova medição',F_BIO,{animalId:'${a.id}',data:today()},o=>DB.upsert('biometria',o))">+ Medição</button><br><br>` +
    table([['Data', b => fdate(b.data)], ['Peso (kg)', b => b.peso], ['Altura (m)', b => b.altura], ['Torácico (m)', b => b.toracico], ['Canela (m)', b => b.canela], ['Escore', b => b.escore ?? '']], bio, b => `<button class="del" onclick="del('biometria','${b.id}')">Excluir</button>`);
  if (state.tab === 'movimentacoes') body = `<button onclick="openForm('Nova movimentação',F_MOV,{animalId:'${a.id}',data:today()},o=>DB.upsert('movimentacoes',o))">+ Movimentação</button><br><br>` +
    table([['Data', b => fdate(b.data)], ['Tipo', b => `<span class="tag ${b.tipo === 'Entrada' ? 'ok' : 'warn'}">${b.tipo}</span>`], ['Motivo', b => esc(b.motivo)], ['Origem/destino', b => esc(b.origemDestino)], ['GTA', b => esc(b.gta)]], mov, b => `<button class="del" onclick="del('movimentacoes','${b.id}')">Excluir</button>`);
  if (state.tab === 'sanidade' && typeof prontuarioAnimal === 'function') body = prontuarioAnimal(a.id);
  else if (state.tab === 'sanidade') body = `<button onclick="openForm('Novo registro sanitário',F_SAN,{animalId:'${a.id}',data:today()},o=>DB.upsert('sanidade',o))">+ Registro</button><br><br>` +
    table([['Data', s => fdate(s.data)], ['Tipo', s => esc(s.tipo)], ['Produto', s => esc(s.produto)], ['Próxima', s => s.proxima ? fdate(s.proxima) : ''], ['Responsável', s => esc(s.responsavel)], ['Obs.', s => esc(s.obs)]], san, s => `<button class="del" onclick="del('sanidade','${s.id}')">Excluir</button>`);
  if (state.tab === 'reproducao') body = a.sexo === 'Fêmea' && typeof timelineEgua === 'function' ? timelineEgua(a.id) : typeof EV !== 'undefined' ? table([['Data', e => fdate(e.data)], ['Égua', e => `<a href="#reproducao" onclick="state.reproEgua='${e.eguaId}'">${esc(aname(e.eguaId))}</a>`], ['Registro', e => (EV[e.tipo]?.ic || '') + ' ' + (EV[e.tipo]?.nome || e.tipo)], ['Detalhe', e => esc(e.metodo || e.resultado || '')]], DB.list('eventos').filter(e => e.garanhaoId === a.id).sort((x, y) => y.data.localeCompare(x.data))) : table([['Cobertura', r => fdate(r.dataCobertura)], ['Égua', r => esc(aname(r.eguaId))], ['Garanhão', r => esc(aname(r.garanhaoId))], ['Método', r => esc(r.metodo)], ['DG', r => esc(r.resultadoDG)], ['Situação', r => esc(r.status)]], rep);
  if (state.tab === 'financeiro') {
    const ini = a.dataEntrada || a.nascimento || '2000-01-01', c = calcCustos(ini, today())[a.id] || { dias: 0, diretos: 0, rateio: 0, receitas: 0, itens: [] };
    const cm = calcCustos(today().slice(0, 7) + '-01', today())[a.id] || { diretos: 0, rateio: 0, receitas: 0 };
    body = `<div class="kpis"><div class="kpi"><small>Custo total desde ${fdate(ini)}</small><b>${brl(c.diretos + c.rateio)}</b><small>${c.dias} dias · ${brl((c.diretos + c.rateio) / Math.max(c.dias, 1))}/dia</small></div>
      <div class="kpi"><small>Custo no mês atual</small><b>${brl(cm.diretos + cm.rateio)}</b></div>
      <div class="kpi"><small>Receitas ligadas ao animal</small><b>${brl(c.receitas)}</b></div>
      <div class="kpi"><small>Resultado acumulado</small><b style="color:${c.receitas - c.diretos - c.rateio >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(c.receitas - c.diretos - c.rateio)}</b></div></div>
      <p class="muted">Custos diretos: ${brl(c.diretos)} · Rateio de custos gerais: ${brl(c.rateio)}</p>` +
      table([['Data', i => fdate(i.data)], ['Origem', i => esc(i.origem)], ['Descrição', i => esc(i.desc)], ['Valor', i => `<span style="color:${i.v >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(i.v)}</span>`]], c.itens.slice().sort((x, y) => y.data.localeCompare(x.data)).slice(0, 200));
  }
  return `<div class="card"><div class="row" style="justify-content:space-between"><div><button class="sec" onclick="state.animalId=null;render()">← Voltar</button> <b style="font-size:20px;margin-left:8px">${esc(a.nome)}</b>${tagVendaParcial(a)}</div>
    <div class="row"><button class="sec" onclick="verABCCMM('${a.id}')" title="Copia o nome e abre a busca da ABCCMM">🔎 ABCCMM</button>${a.sexo === 'Fêmea' && a.status === 'Ativo' ? `<button class="sec" onclick="novoEvento('${a.id}')">+ Reprodução</button><button class="sec" onclick="editNegocio(null,'Venda',{produto:'Embrião',doadoraId:'${a.id}'})">Vender embrião</button>` : ''}${a.status === 'Ativo' && a.posse !== 'Pensão' ? `<button class="sec" onclick="editNegocio(null,'Venda',{animalId:'${a.id}'})">Registrar venda</button>` : ''}<button class="sec" onclick="exportarFicha('${a.id}')">📄 Exportar PDF</button><button onclick="editAnimal('${a.id}')">Editar</button></div></div><br>
    <div class="tabs">${tabs.map(([k, l]) => `<button class="${state.tab === k ? 'on' : ''}" onclick="state.tab='${k}';render()">${l}</button>`).join('')}</div>${body}</div>`;
};

// Telas de reprodução: ver js/reproducao.js (histórico por égua)

V.sanidade = () => {
  const rows = DB.list('sanidade').slice().sort((a, b) => b.data.localeCompare(a.data));
  const pend = pendenciasSanitarias();
  return `<div class="card"><h3>Próximas doses e retornos</h3>${table([['Animal', s => esc(aname(s.animalId))], ['Tipo', s => esc(s.tipo)], ['Produto', s => esc(s.produto)], ['Quando', s => fdate(s.proxima) + ' ' + statusTag(daysUntil(s.proxima))]], pend,
    s => `<button class="lnk" onclick="openForm('Registrar aplicação',F_SAN,{animalId:'${s.animalId}',tipo:${esc(JSON.stringify(s.tipo))},produto:${esc(JSON.stringify(s.produto || ''))},data:today()},o=>DB.upsert('sanidade',o))">Registrar aplicação</button>`)}</div>
  <div class="card"><h3>Histórico</h3>${table([
    ['Data', s => fdate(s.data)], ['Animal', s => esc(aname(s.animalId))], ['Tipo', s => esc(s.tipo)], ['Produto / procedimento', s => esc(s.produto)],
    ['Próxima', s => s.proxima ? fdate(s.proxima) + ' ' + statusTag(daysUntil(s.proxima)) : '—'], ['Responsável', s => esc(s.responsavel)], ['Custo', s => s.custo ? brl(s.custo) : ''],
  ], rows, s => `<button class="lnk" onclick="openForm('Editar registro',F_SAN,DB.get('sanidade','${s.id}'),o=>DB.upsert('sanidade',o))">Editar</button><button class="del" onclick="del('sanidade','${s.id}')">Excluir</button>`)}</div>`;
};
window.aplicacaoLote = () => {
  const ativos = DB.list('animais').filter(a => a.status === 'Ativo');
  const flds = F_SAN.filter(f => f.k !== 'animalId').concat([{ k: 'alvo', l: 'Aplicar em', t: 'select', opts: ['Todos os ativos', 'Somente éguas', 'Somente machos', 'Somente potros'], req: true }]);
  openForm('Aplicação em lote (todo o plantel)', flds, { data: today(), alvo: 'Todos os ativos' }, o => {
    const alvo = ativos.filter(a => o.alvo === 'Somente éguas' ? a.sexo === 'Fêmea' : o.alvo === 'Somente machos' ? a.sexo !== 'Fêmea' : o.alvo === 'Somente potros' ? /Potr/.test(a.categoria || '') : true);
    const { alvo: _, ...base } = o; alvo.forEach(a => DB.upsert('sanidade', { ...base, id: undefined, animalId: a.id }));
    alert(`${alvo.length} registros criados.`);
  });
};

// receitas da PENSÃO ficam no Financeiro; as demais receitas (coberturas, sêmen, prêmios...) ficam em Criação
const ehReceitaPensao = (f) => f.tipo === 'Receita' && !f.negocioId && (f.centro === 'Pensão' || animal(f.animalId)?.posse === 'Pensão' || (f.animaisIds || []).some(i => animal(i)?.posse === 'Pensão'));
const ehReceitaCriacao = (f) => f.tipo === 'Receita' && !f.negocioId && !ehReceitaPensao(f);
V.financeiro = () => {
  const mes = state.finMes; const tudo = DB.list('financeiro'), all = tudo.filter(f => !f.negocioId && !ehReceitaCriacao(f)); // compra/venda e receitas da criação ficam na aba Criação
  const rows = all.filter(f => !mes || f.data.startsWith(mes)).sort((a, b) => b.data.localeCompare(a.data));
  const negs = tudo.filter(f => (f.negocioId || ehReceitaCriacao(f)) && (!mes || f.data.startsWith(mes)));
  const sum = (arr, t) => arr.filter(f => f.tipo === t).reduce((s, f) => s + Number(f.valor), 0);
  // custos do prontuário sanitário também são gasto do manejo (como no app antigo)
  const sanCusto = DB.list('sanidade').filter(x => Number(x.custo) && (!mes || (x.data || '').startsWith(mes))).reduce((t, x) => t + Number(x.custo), 0);
  const rec = sum(rows, 'Receita'), desp = sum(rows, 'Despesa') + sanCusto;
  const pend = all.filter(f => f.status === 'Pendente');
  const porCentro = {}; rows.forEach(f => { const c = f.centro || 'Sem centro'; porCentro[c] = porCentro[c] || { r: 0, d: 0 }; porCentro[c][f.tipo === 'Receita' ? 'r' : 'd'] += Number(f.valor); });
  if (sanCusto) porCentro['Sanidade (lançada no prontuário)'] = { r: 0, d: sanCusto };
  const atras = all.filter(f => f.status === 'Pendente' && f.data < today()).sort((a, b) => a.data.localeCompare(b.data));
  return `${atras.length ? `<div class="card" style="border-color:var(--bad)"><h3>⚠️ Parcelas atrasadas (${atras.length})</h3>${table([['Vencimento', f => fdate(f.data) + ` <span class="tag bad">${-daysUntil(f.data)}d</span>`], ['Descrição', f => esc(f.descricao) + (f.contraparte ? `<br><small class="muted">${esc(f.contraparte)}</small>` : '')], ['Valor', f => `<b style="color:${f.tipo === 'Receita' ? 'var(--ok)' : 'var(--bad)'}">${f.tipo === 'Despesa' ? '-' : ''}${brl(f.valor)}</b>`]], atras.slice(0, 50), f => `<button class="lnk" onclick="baixar('${f.id}')">Baixar</button>`)}</div>` : ''}
  <div class="card row"><label style="margin:0">Período:</label><input type="month" value="${mes}" onchange="state.finMes=this.value;render()" style="max-width:180px"><button class="sec" onclick="state.finMes='';render()">Todo o período</button>
    <span class="muted">Centros de custo:</span> ${DB.data.centrosCusto.map(c => `<span class="tag">${esc(c)}</span>`).join(' ')} <button class="lnk" onclick="novoCentro()">+ centro</button></div>
  <div class="kpis"><div class="kpi"><small>Receitas da pensão</small><b style="color:var(--ok)">${brl(rec)}</b><small>mensalidades e serviços cobrados</small></div><div class="kpi"><small>Gastos do manejo</small><b style="color:var(--bad)">${brl(desp)}</b><small>alimentação, pessoal, sanidade...</small></div><div class="kpi"><small>Resultado do manejo</small><b>${brl(rec - desp)}</b></div><div class="kpi"><small>Contas pendentes</small><b>${pend.length}</b><small>${brl(pend.reduce((s, f) => s + (f.tipo === 'Despesa' ? -1 : 1) * f.valor, 0))}</small></div></div>
  ${(() => { const nr = sum(negs, 'Receita'), nd = sum(negs, 'Despesa'), tot = rec - desp + nr - nd, cor = v => v >= 0 ? 'var(--ok)' : 'var(--bad)';
    return `<div class="card"><h3>Resultado geral do haras ${mes ? 'em ' + mes.slice(5) + '/' + mes.slice(0, 4) : '(todo o período)'}</h3>${table([['', r => `<b>${r[0]}</b>`], ['Entradas', r => brl(r[1])], ['Saídas', r => brl(r[2])], ['Resultado', r => `<b style="color:${cor(r[1] - r[2])}">${brl(r[1] - r[2])}</b>`]],
      [['Manejo e pensão (esta aba)', rec, desp], ['Criação: vendas, compras e outras receitas (aba Criação)', nr, nd], ['TOTAL', rec + nr, desp + nd]])}<p class="muted">Compra e venda de animais é lançada e acompanhada na aba <a href="#criacao" onclick="state.crTab='agenda'">Criação</a>; aqui aparece só no total, pela data de cada parcela.</p></div>`; })()}
  <div class="card"><h3>Demonstrativo por centro de custo</h3>${table([['Centro', ([c]) => esc(c)], ['Receitas', ([, v]) => brl(v.r)], ['Despesas', ([, v]) => brl(v.d)], ['Resultado', ([, v]) => `<b style="color:${v.r - v.d >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(v.r - v.d)}</b>`]], Object.entries(porCentro))}</div>
  <div class="card"><h3>Lançamentos</h3>${table([
    ['Data', f => fdate(f.data)], ['Descrição', f => esc(f.descricao) + (f.contraparte ? `<br><small class="muted">${esc(f.contraparte)}</small>` : '')], ['Centro', f => esc(f.centro)], ['Animal / rateio', f => f.animaisIds?.length ? `<span title="${esc(f.animaisIds.map(aname).join(', '))}">Grupo: ${f.animaisIds.length} animais</span>` : f.animalId ? esc(aname(f.animalId)) : f.tipo === 'Despesa' ? `<small class="muted">${esc(f.rateio || 'Todos os animais')}</small>` : ''],
    ['Valor', f => `<b style="color:${f.tipo === 'Receita' ? 'var(--ok)' : 'var(--bad)'}">${f.tipo === 'Despesa' ? '-' : ''}${brl(f.valor)}</b>`],
    ['Situação', f => `<span class="tag ${f.status === 'Pago' ? 'ok' : 'warn'}">${f.status}</span>`],
  ], rows, f => `${f.status === 'Pendente' ? `<button class="lnk" onclick="baixar('${f.id}')">Baixar</button>` : ''}<button class="lnk" onclick="editarLancamento('${f.id}')">Editar</button><button class="del" onclick="del('financeiro','${f.id}')">Excluir</button>`)}</div>`;
};
window.baixar = (id) => {
  const f = DB.get('financeiro', id); DB.upsert('financeiro', { ...f, status: 'Pago', pagoEm: today() });
  const n = f.negocioId && DB.get('negocios', f.negocioId);
  if (n && n.parcelasLista && n.parcelasLista[f.parcelaIdx]) { n.parcelasLista[f.parcelaIdx].pagoEm = today(); DB.upsert('negocios', n); }
  render();
};
window.novoCentro = async () => { const n = await perguntar('Nome do novo centro de custo:'); if (n && !DB.data.centrosCusto.includes(n)) { DB.data.centrosCusto.push(n); DB.save(); render(); } };


// ---------- Motor de custos: diretos + rateio de custos gerais ----------
function saidaDe(a) {
  if (a.dataSaida) return a.dataSaida;
  if (['Vendido', 'Morto'].includes(a.status)) { const m = DB.list('movimentacoes').filter(x => x.animalId === a.id && x.tipo === 'Saída').sort((x, y) => y.data.localeCompare(x.data))[0]; return m ? m.data : null; }
  return null;
}
function presente(a, d) {
  if (a.status === 'Externo') return false;
  const ent = a.dataEntrada || a.nascimento || '1900-01-01', sai = saidaDe(a);
  return d >= ent && (!sai || d <= sai);
}
function diasPresente(a, ini, fim) {
  const ent = a.dataEntrada || a.nascimento || '1900-01-01', sai = saidaDe(a) || '9999-12-31';
  const i = ent > ini ? ent : ini, f = sai < fim ? sai : fim;
  return a.status === 'Externo' || f < i ? 0 : Math.round((new Date(f) - new Date(i)) / 864e5) + 1;
}
// Retorna { [animalId]: { dias, diretos, rateio, receitas, itens[] } } para o período [ini, fim]
function calcCustos(ini, fim) {
  const out = {}, an = DB.list('animais');
  const R = (id) => out[id] || (out[id] = { dias: diasPresente(animal(id) || {}, ini, fim), diretos: 0, rateio: 0, receitas: 0, itens: [] });
  an.forEach(a => { if (diasPresente(a, ini, fim) > 0) R(a.id); });
  const noPer = (d) => d && d >= ini && d <= fim;
  DB.list('financeiro').filter(f => noPer(f.data) && !f.negocioId).forEach(f => { // compra/venda = investimento, fica no módulo Compra e Venda
    const v = Number(f.valor) || 0;
    if (Array.isArray(f.animaisIds) && f.animaisIds.length) {
      const el = f.animaisIds.map(animal).filter(Boolean), pesoDe = (a) => f.divisao === 'peso' ? (Number(a.pesoRateio) || 1) : 1;
      const W = el.reduce((t, a) => t + pesoDe(a), 0); if (!W) return;
      el.forEach(a => { const parte = v * pesoDe(a) / W, r = R(a.id);
        if (f.tipo === 'Receita') { r.receitas += parte; r.itens.push({ data: f.data, origem: `Receita do grupo (${el.length})`, desc: f.descricao, v: parte }); }
        else { r.diretos += parte; r.itens.push({ data: f.data, origem: `Grupo de ${el.length} animais`, desc: f.descricao, v: -parte }); } });
    } else if (f.animalId) {
      const r = R(f.animalId);
      if (f.tipo === 'Receita') { r.receitas += v; r.itens.push({ data: f.data, origem: 'Receita', desc: f.descricao, v }); }
      else { r.diretos += v; r.itens.push({ data: f.data, origem: 'Despesa direta', desc: f.descricao, v: -v }); }
    } else if (f.tipo === 'Despesa' && f.rateio !== 'Não ratear') {
      const esc_ = f.rateio || 'Todos os animais';
      // despesa geral = custo do MÊS: divide entre todos que passaram pelo haras naquele mês, proporcional aos dias (chegou dia 21 → paga 10/30)
      const mi = f.data.slice(0, 8) + '01', mf = addDays(addMonths(mi, 1), -1), dm = diasPresente({}, mi, mf) || 30;
      const el = an.filter(a => (esc_ === 'Todos os animais' || (esc_ === 'Somente pensão') === (a.posse === 'Pensão'))).map(a => ({ a, p: (Number(a.pesoRateio) || 1) * diasPresente(a, mi, mf) / dm })).filter(x => x.p > 0);
      const W = el.reduce((s, x) => s + x.p, 0); if (!W) return;
      el.forEach(({ a, p }) => { const parte = v * p / W; const r = R(a.id); r.rateio += parte; const d = diasPresente(a, mi, mf); r.itens.push({ data: f.data, origem: 'Rateio (' + esc_ + ')' + (d < dm ? ` – ${d} de ${dm} dias` : ''), desc: f.descricao, v: -parte }); });
    }
  });
  DB.list('sanidade').filter(x => noPer(x.data) && Number(x.custo)).forEach(x => { const r = R(x.animalId); r.diretos += Number(x.custo); r.itens.push({ data: x.data, origem: 'Sanidade', desc: x.tipo + ' – ' + x.produto, v: -Number(x.custo) }); });
  return out;
}
const PERIODOS = { 'Mês atual': () => [today().slice(0, 7) + '-01', today()], 'Mês anterior': () => { const d = new Date(); d.setDate(0); const f = d.toISOString().slice(0, 10); return [f.slice(0, 8) + '01', f]; }, 'Últimos 3 meses': () => [today(-90), today()], 'Ano atual': () => [today().slice(0, 4) + '-01-01', today()], 'Últimos 12 meses': () => [today(-365), today()] };

V.custos = (abas) => {
  if (!state.cIni) [state.cIni, state.cFim] = PERIODOS[typeof mesPadraoAcerto === 'function' && mesPadraoAcerto() !== today().slice(0, 7) ? 'Mês anterior' : 'Mês atual']();
  const ini = state.cIni, fim = state.cFim, C = calcCustos(ini, fim), tab = state.ctab || 'criacao';
  const meses = Math.max(diasPresente({ dataEntrada: ini }, ini, fim) / 30.44, 0.0001);
  const linhas = (filtro) => Object.entries(C).map(([id, c]) => ({ a: animal(id), ...c, custo: c.diretos + c.rateio })).filter(x => x.a && filtro(x.a));
  const res = (v) => `<b style="color:${v >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(v)}</b>`;
  const head = `<div class="card row noprint"><label style="margin:0">Período</label><input type="date" value="${ini}" onchange="state.cIni=this.value;render()" style="max-width:160px"> até <input type="date" value="${fim}" onchange="state.cFim=this.value;render()" style="max-width:160px">
    ${Object.keys(PERIODOS).map(k => `<button class="sec" onclick="[state.cIni,state.cFim]=PERIODOS['${k}']();render()">${k}</button>`).join('')}</div>
    ${abas && abas.length > 1 ? `<div class="tabs">${abas.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" onclick="state.ctab='${k}';render()">${l}</button>`).join('')}</div>` : ''}`;
  let body = '';
  if (tab === 'pensao') {
    const L = linhas(a => a.posse === 'Pensão');
    const cob = L.reduce((s, x) => s + x.receitas, 0), cus = L.reduce((s, x) => s + x.custo, 0);
    const pend = DB.list('financeiro').filter(f => f.status === 'Pendente' && f.tipo === 'Receita' && animal(f.animalId)?.posse === 'Pensão');
    body = `<div class="kpis"><div class="kpi"><small>Cavalos de pensão</small><b>${L.length}</b></div><div class="kpi"><small>Valor cobrado no período</small><b style="color:var(--ok)">${brl(cob)}</b></div><div class="kpi"><small>Custo no período</small><b style="color:var(--bad)">${brl(cus)}</b></div><div class="kpi"><small>Lucro / prejuízo da pensão</small><b style="color:${cob - cus >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(cob - cus)}</b><small>Margem: ${cob ? Math.round((cob - cus) / cob * 100) : 0}%</small></div></div>
    ${pend.length ? `<div class="card"><span class="tag bad">${pend.length} cobrança(s) em aberto: ${brl(pend.reduce((s, f) => s + Number(f.valor), 0))}</span> <a href="#financeiro">ver no financeiro</a></div>` : ''}
    <div class="card"><h3>Resultado por cavalo de pensão</h3>${table([
      ['Cavalo', x => `<a href="#" onclick="location.hash='animais';setTimeout(()=>{state.animalId='${x.a.id}';state.tab='financeiro';render()});return false"><b>${esc(x.a.nome)}</b></a>`], ['Proprietário', x => esc(x.a.proprietario)],
      ['Dias', x => x.dias], ['Pensão mensal', x => brl(x.a.valorPensao)], ['Cobrado (pensão + extras)', x => brl(x.receitas)],
      ['Custo direto', x => brl(x.diretos)], ['Rateio', x => brl(x.rateio)], ['Custo total', x => brl(x.custo)], ['Custo/mês', x => brl(x.custo / Math.max(x.dias / 30.44, 0.0001))],
      ['Resultado', x => res(x.receitas - x.custo)],
    ], L)}<p class="muted"><b>Custo/mês</b> mostra quanto cada cavalo custa por mês: compare com a pensão cobrada para saber se o preço cobre o custo.</p></div>`;
  }
  if (tab === 'clientes') {
    const by = {}; linhas(a => a.posse === 'Pensão').forEach(x => { const k = x.a.proprietario || 'Sem proprietário'; by[k] = by[k] || { n: 0, r: 0, c: 0, p: 0 }; by[k].n++; by[k].r += x.receitas; by[k].c += x.custo; });
    DB.list('financeiro').filter(f => f.status === 'Pendente' && f.tipo === 'Receita' && animal(f.animalId)?.posse === 'Pensão').forEach(f => { const k = animal(f.animalId).proprietario || 'Sem proprietário'; by[k] = by[k] || { n: 0, r: 0, c: 0, p: 0 }; by[k].p += Number(f.valor); });
    body = `<div class="card">${table([['Cliente', ([k]) => `<b>${esc(k)}</b>`], ['Cavalos', ([, v]) => v.n], ['Cobrado', ([, v]) => brl(v.r)], ['Custo', ([, v]) => brl(v.c)], ['Resultado', ([, v]) => res(v.r - v.c)], ['Em aberto', ([, v]) => v.p ? `<span class="tag bad">${brl(v.p)}</span>` : '<span class="tag ok">Em dia</span>']], Object.entries(by))}</div>`;
  }
  if (tab === 'criacao') {
    const L = linhas(a => a.posse !== 'Pensão');
    const tot = L.reduce((s, x) => s + x.custo, 0), rec = L.reduce((s, x) => s + x.receitas, 0);
    const porCat = {}; L.forEach(x => { const k = x.a.categoria || 'Sem categoria'; porCat[k] = porCat[k] || { n: 0, c: 0 }; porCat[k].n++; porCat[k].c += x.custo; });
    body = `<div class="kpis"><div class="kpi"><small>Animais de criação</small><b>${L.length}</b></div><div class="kpi"><small>Custo total no período</small><b style="color:var(--bad)">${brl(tot)}</b></div><div class="kpi"><small>Custo médio por animal/mês</small><b>${brl(tot / Math.max(L.length, 1) / meses)}</b></div><div class="kpi"><small>Receitas ligadas aos animais (coberturas etc.)</small><b style="color:var(--ok)">${brl(rec)}</b></div></div>
    <div class="card"><h3>Custo por categoria</h3>${table([['Categoria', ([k]) => esc(k)], ['Animais', ([, v]) => v.n], ['Custo no período', ([, v]) => brl(v.c)], ['Custo médio/animal/mês', ([, v]) => brl(v.c / v.n / meses)]], Object.entries(porCat))}</div>
    <div class="card"><h3>Custo por animal</h3>${table([
      ['Animal', x => `<a href="#" onclick="location.hash='animais';setTimeout(()=>{state.animalId='${x.a.id}';state.tab='financeiro';render()});return false"><b>${esc(x.a.nome)}</b></a>`], ['Categoria', x => esc(x.a.categoria)],
      ['Custo direto', x => brl(x.diretos)], ['Rateio', x => brl(x.rateio)], ['Custo total', x => brl(x.custo)], ['Custo/mês', x => brl(x.custo / Math.max(x.dias / 30.44, 0.0001))],
      ['Custo acumulado (desde a entrada)', x => { const t = calcCustos(x.a.dataEntrada || x.a.nascimento || '2000-01-01', today())[x.a.id]; return t ? brl(t.diretos + t.rateio) : '—'; }],
      ['Receitas', x => brl(x.receitas)], ['Resultado', x => res(x.receitas - x.custo)],
    ], L.sort((p, q) => q.custo - p.custo))}<p class="muted">O <b>custo acumulado</b> ajuda a definir o preço mínimo de venda de cada potro.</p></div>`;
  }
  if (tab === 'geral') {
    const fin = DB.list('financeiro').filter(f => f.data >= ini && f.data <= fim);
    const s = (fn) => fin.filter(fn).reduce((t, f) => t + Number(f.valor), 0);
    const P = linhas(a => a.posse === 'Pensão'), Cr = linhas(a => a.posse !== 'Pensão');
    const naoRat = s(f => f.tipo === 'Despesa' && !f.animalId && f.rateio === 'Não ratear');
    const neg = (t) => fin.filter(f => f.negocioId && f.tipo === t).reduce((a, f) => a + Number(f.valor), 0);
    const rows = [['Pensão', P.reduce((t, x) => t + x.receitas, 0), P.reduce((t, x) => t + x.custo, 0)], ['Criação', Cr.reduce((t, x) => t + x.receitas, 0), Cr.reduce((t, x) => t + x.custo, 0)], ['Receitas sem animal / despesas não rateadas', s(f => f.tipo === 'Receita' && !f.animalId), naoRat], ['Compra e venda de animais (nossa parte)', neg('Receita'), neg('Despesa')]];
    const R_ = rows.reduce((t, r) => t + r[1], 0), D_ = rows.reduce((t, r) => t + r[2], 0);
    body = `<div class="card"><h3>Resultado do haras no período</h3>${table([['Atividade', r => `<b>${r[0]}</b>`], ['Receitas', r => brl(r[1])], ['Custos', r => brl(r[2])], ['Resultado', r => res(r[1] - r[2])]], rows.concat([['TOTAL', R_, D_]]))}
    <p class="muted">Como os custos são calculados: despesas lançadas <b>com animal</b> e custos do prontuário sanitário são <b>custos diretos</b>. Despesas <b>sem animal</b> (ração, salários, energia, instalações...) são <b>rateadas</b> entre os animais presentes na data, conforme a opção escolhida no lançamento e o <b>peso no rateio</b> de cada animal (ex.: potro = 0,5). Atenção: se o custo de uma vacina já está no prontuário sanitário, não lance de novo no financeiro com o mesmo animal, para não contar em dobro.</p></div>`;
  }
  return head + body;
};
window.gerarCobrancas = async () => {
  const mes = today().slice(0, 7); const P = DB.list('animais').filter(a => a.posse === 'Pensão' && presente(a, today()) && Number(a.valorPensao));
  const ja = new Set(DB.list('financeiro').filter(f => f.centro === 'Pensão' && f.tipo === 'Receita' && f.data.startsWith(mes) && /^Pensão/.test(f.descricao)).map(f => f.animalId));
  const novos = P.filter(a => !ja.has(a.id));
  if (!novos.length) return alert('Todas as pensões deste mês já foram lançadas.');
  if (!(await confirmar(`Gerar ${novos.length} cobrança(s) de pensão de ${mes.slice(5)}/${mes.slice(0, 4)}?`, 'Gerar'))) return;
  novos.forEach(a => DB.upsert('financeiro', { tipo: 'Receita', data: today(), descricao: 'Pensão - ' + a.nome, valor: Number(a.valorPensao), centro: 'Pensão', animalId: a.id, contraparte: a.proprietario, status: 'Pendente' }));
  render();
};
window.cobrarExtra = () => openForm('Cobrar serviço extra do proprietário', [
  { k: 'animalId', l: 'Cavalo de pensão', t: 'animal', opts: () => animalOpts(a => a.posse === 'Pensão'), req: true }, { k: 'descricao', l: 'Serviço (ferrageamento, veterinário, medicamento...)', req: true },
  { k: 'custo', l: 'Quanto custou para você (R$)', t: 'number' }, { k: 'valor', l: 'Quanto vai cobrar do proprietário (R$)', t: 'number', req: true }, { k: 'data', l: 'Data', t: 'date', req: true }],
  { data: today() }, o => {
    const a = animal(o.animalId);
    if (o.custo) DB.upsert('financeiro', { tipo: 'Despesa', data: o.data, descricao: o.descricao + ' - ' + a.nome, valor: o.custo, centro: 'Pensão', animalId: a.id, status: 'Pago' });
    DB.upsert('financeiro', { tipo: 'Receita', data: o.data, descricao: 'Extra: ' + o.descricao + ' - ' + a.nome, valor: o.valor, centro: 'Pensão', animalId: a.id, contraparte: a.proprietario, status: 'Pendente' });
  });

// ---------- Patrimônio: valor estimado dos animais de criação (só a nossa parte) ----------
function patrimonio() {
  const eu = socioProprio();
  const L = DB.list('animais').filter(a => !['Morto', 'Externo'].includes(a.status) && a.posse !== 'Pensão').map(a => {
    const nossa = eu ? (composicao(a.id)[eu.id] ?? 0) : 100;
    const compra = DB.list('negocios').filter(n => n.animalId === a.id && n.tipo === 'Compra' && (!n.produto || n.produto === 'Animal')).reduce((t, n) => t + Number(n.valor) * ((n.participacoes || []).find(p => p.socioId === eu?.id)?.pct ?? 100) / 100, 0);
    const v = Number(a.valorEstimado) || 0;
    return { a, nossa: Math.max(nossa, 0), valor: v, parte: v * Math.max(nossa, 0) / 100, compra };
  }).filter(x => x.nossa > 0.001);
  const total = L.reduce((t, x) => t + x.parte, 0), invest = L.reduce((t, x) => t + x.compra, 0);
  return { L, total, invest, semValor: L.filter(x => !x.valor) };
}
window.editarValor = async (id) => {
  const a = animal(id), v = await perguntar(`Valor estimado de ${a.nome} (animal inteiro, em R$):`, a.valorEstimado || '');
  if (v === null) return; const n = Number(String(v).replace(/\./g, '').replace(',', '.'));
  if (isNaN(n)) return alert('Valor inválido.'); DB.upsert('animais', { ...a, valorEstimado: n || '' }); render();
};
function blocoPatrimonio() {
  const P = patrimonio(), porCat = {};
  P.L.forEach(x => { const k = x.a.categoria || 'Sem categoria'; porCat[k] = porCat[k] || { n: 0, v: 0 }; porCat[k].n++; porCat[k].v += x.parte; });
  return `<div class="card" style="border-color:var(--brand2)"><h3>💎 Patrimônio em animais de criação (estimativa)</h3>
    <div class="kpis"><div class="kpi"><small>Valor estimado total (nossa parte)</small><b style="color:var(--ok)">${brl(P.total)}</b><small>${P.L.length} animais</small></div>
      <div class="kpi"><small>Investido na compra (nossa parte)</small><b>${brl(P.invest)}</b></div>
      <div class="kpi"><small>Animais sem valor estimado</small><b style="color:${P.semValor.length ? 'var(--warn)' : 'inherit'}">${P.semValor.length}</b><small>${P.semValor.length ? 'preencha para a estimativa ficar completa' : 'todos avaliados'}</small></div></div>
    ${table([['Categoria', ([k]) => esc(k)], ['Animais', ([, v]) => v.n], ['Valor (nossa parte)', ([, v]) => brl(v.v)], ['% do total', ([, v]) => P.total ? Math.round(v.v / P.total * 100) + '%' : '—']], Object.entries(porCat).sort((a, b) => b[1].v - a[1].v))}
    <details style="margin-top:10px"><summary style="cursor:pointer"><b>Ver animal por animal</b></summary>${table([
      ['Animal', x => `<b>${esc(x.a.nome)}</b><br><small class="muted">${esc(x.a.categoria || '')}${x.a.nascimento ? ' · ' + idade(x.a.nascimento) : ''}</small>`],
      ['Valor estimado', x => x.valor ? brl(x.valor) : '<span class="tag warn">sem valor</span>'], ['Nossa %', x => pct(x.nossa)], ['Nossa parte', x => `<b>${brl(x.parte)}</b>`],
      ['Compra', x => x.compra ? brl(x.compra) : '—'], ['Valorização', x => x.compra && x.valor ? (() => { const d = x.parte - x.compra; return `<span style="color:${d >= 0 ? 'var(--ok)' : 'var(--bad)'}">${d >= 0 ? '+' : ''}${brl(d)}</span>`; })() : '—'],
    ], P.L.sort((a, b) => b.parte - a.parte), x => `<button class="lnk" onclick="editarValor('${x.a.id}')">Alterar valor</button>`)}</details>
    <p class="muted">Soma do <b>valor atual estimado</b> de cada animal ativo de criação (cadastro do animal), multiplicado pela participação do haras. Animais de pensão não entram.</p></div>`;
}

V.estoque = () => `<div class="card">${table([
  ['Item', e => esc(e.item)], ['Categoria', e => esc(e.categoria)], ['Quantidade', e => `${e.quantidade} ${esc(e.unidade || '')}` + (Number(e.quantidade) <= Number(e.minimo) ? ' <span class="tag bad">Baixo</span>' : '')],
  ['Mínimo', e => e.minimo ?? ''], ['Custo unit.', e => e.custoUnit ? brl(e.custoUnit) : ''], ['Valor em estoque', e => brl(e.quantidade * (e.custoUnit || 0))], ['Validade', e => e.validade ? fdate(e.validade) : ''],
], DB.list('estoque'), e => `<button class="lnk" onclick="movEstoque('${e.id}',1)">+ Entrada</button><button class="lnk" onclick="movEstoque('${e.id}',-1)">− Saída</button><button class="lnk" onclick="openForm('Editar item',F_EST,DB.get('estoque','${e.id}'),o=>DB.upsert('estoque',o))">Editar</button><button class="del" onclick="del('estoque','${e.id}')">Excluir</button>`)}</div>`;
window.movEstoque = async (id, sinal) => {
  const e = DB.get('estoque', id); const q = Number(String(await perguntar(`${sinal > 0 ? 'Entrada' : 'Saída'} de ${e.item} — quantidade:`) || '').replace(',', '.')); if (!q) return;
  DB.upsert('estoque', { ...e, quantidade: Number(e.quantidade) + sinal * q });
  if (sinal > 0 && e.custoUnit && await confirmar('Lançar a compra como despesa no financeiro?', 'Lançar')) DB.upsert('financeiro', { tipo: 'Despesa', data: today(), descricao: `Compra: ${q} ${e.unidade || ''} ${e.item}`, valor: q * e.custoUnit, centro: e.categoria === 'Medicamento' ? 'Sanidade' : 'Alimentação', status: 'Pago' });
  render();
};

V.relatorios = () => {
  const r = state.rel || 'plantel'; let out = '';
  const rels = [['genealogia', 'Genealogia (árvores)'], ['plantel', 'Plantel'], ['vacinal', 'Calendário sanitário'], ['reprodutivo', 'Reprodutivo'], ['financeiro', 'Financeiro anual'], ['vendas', 'Animais à venda']];
  if (r === 'genealogia') { const L = DB.list('animais').filter(x => x.status === 'Ativo' && x.posse !== 'Pensão').map(x => ({ x, n: typeof arvoreAtual === 'function' ? Object.keys(arvoreAtual(x.id)).length : 0 })).sort((p, q) => p.n - q.n || p.x.nome.localeCompare(q.x.nome));
    out = `<p class="muted">Quantos dos 14 ancestrais (pai, mãe, 4 avós e 8 bisavós) já estão na árvore de cada animal. Completos: <b>${L.filter(y => y.n === 14).length} de ${L.length}</b>.</p>` + table([['Animal', y => `<b>${esc(y.x.nome)}</b><br><small class="muted">${esc(y.x.registro || 'sem registro')}</small>`], ['Árvore', y => `<span class="tag ${y.n === 14 ? 'ok' : y.n >= 6 ? 'warn' : 'bad'}">${y.n}/14</span>`], ['Pai × Mãe', y => esc((aname(y.x.paiId) || '?') + ' × ' + (aname(y.x.maeId) || '?'))]], L, y => `<button class="lnk" onclick="editarArvore('${y.x.id}',true)">Importar ABCCMM</button><button class="lnk" onclick="editarArvore('${y.x.id}')">Preencher</button>`); }
  if (r === 'plantel') out = table([['Nome', a => esc(a.nome)], ['Registro', a => esc(a.registro)], ['Sexo', a => esc(a.sexo)], ['Nascimento', a => fdate(a.nascimento)], ['Raça', a => esc(a.raca)], ['Pelagem', a => esc(a.pelagem)], ['Pai', a => esc(aname(a.paiId))], ['Mãe', a => esc(aname(a.maeId))], ['Situação', a => esc(a.status)]], DB.list('animais').filter(a => a.status !== 'Externo'));
  if (r === 'vacinal') out = table([['Animal', s => esc(aname(s.animalId))], ['Tipo', s => esc(s.tipo)], ['Produto', s => esc(s.produto)], ['Última', s => fdate(s.data)], ['Próxima', s => fdate(s.proxima)], ['Status', s => statusTag(daysUntil(s.proxima))]], DB.list('sanidade').filter(s => s.proxima).sort((a, b) => a.proxima.localeCompare(b.proxima)));
  if (r === 'reprodutivo') { const by = {}; DB.list('animais').filter(a => a.sexo === 'Fêmea').flatMap(a => ciclosDe(a.id)).forEach(x => { const g = x.garanhao || '—'; by[g] = by[g] || { c: 0, p: 0, n: 0 }; by[g].c++; if (x.dgPos) by[g].p++; if (x.parto) by[g].n++; });
    out = table([['Garanhão', ([g]) => esc(g)], ['Coberturas', ([, v]) => v.c], ['Prenhezes', ([, v]) => v.p], ['Nascimentos', ([, v]) => v.n], ['Taxa de prenhez', ([, v]) => Math.round(v.p / v.c * 100) + '%']], Object.entries(by)); }
  if (r === 'financeiro') { const ano = today().slice(0, 4); const ms = [...Array(12)].map((_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`);
    const v = (m, t) => DB.list('financeiro').filter(f => f.data.startsWith(m) && f.tipo === t).reduce((s, f) => s + Number(f.valor), 0);
    out = `<h4>Exercício ${ano}</h4>` + table([['Mês', m => m.slice(5) + '/' + ano], ['Receitas', m => brl(v(m, 'Receita'))], ['Despesas', m => brl(v(m, 'Despesa'))], ['Resultado', m => brl(v(m, 'Receita') - v(m, 'Despesa'))]], ms); }
  if (r === 'vendas') out = table([['Nome', a => esc(a.nome)], ['Sexo', a => esc(a.sexo)], ['Idade', a => idade(a.nascimento)], ['Pai × Mãe', a => esc(aname(a.paiId) + ' × ' + aname(a.maeId))], ['Preço', a => brl(a.preco)]], DB.list('animais').filter(a => a.aVenda === 'Sim'));
  return `<div class="card noprint row">${rels.map(([k, l]) => `<button class="${r === k ? '' : 'sec'}" onclick="state.rel='${k}';render()">${l}</button>`).join('')}<button class="sec" onclick="exportCSV()">Exportar CSV</button></div>
    <div class="card"><h3>${esc(DB.data.config.haras)} — ${rels.find(x => x[0] === r)[1]}</h3><small class="muted">Emitido em ${fdate(today())}</small>${out}</div>`;
};
window.exportCSV = () => {
  const t = document.querySelector('.main table'); if (!t) return;
  const csv = [...t.rows].map(r => [...r.cells].map(c => '"' + c.innerText.replace(/"/g, '""') + '"').join(';')).join('\n');
  download('relatorio.csv', '﻿' + csv, 'text/csv');
};
async function download(name, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  let dl = null; try { dl = window.claude && typeof window.claude.use === 'function' ? await window.claude.use('downloads') : null; } catch (e) { dl = null; }
  if (dl) { try { await dl.save({ filename: name, data: blob }); return; } catch (e) { if (e?.code === 'declined') return; if (e?.code === 'rejected_extension') return alert('Este tipo de arquivo não pode ser baixado aqui. Use “Abrir em nova aba”.'); } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

V.site = () => {
  const s = DB.data.site; const venda = DB.list('animais').filter(a => a.aVenda === 'Sim');
  const F = [{ k: 'titulo', l: 'Nome do haras', req: true }, { k: 'slogan', l: 'Slogan' }, { k: 'telefone', l: 'Telefone / WhatsApp' }, { k: 'email', l: 'E-mail' }, { k: 'endereco', l: 'Localização' }, { k: 'instagram', l: 'Instagram' }, { k: 'cor', l: 'Cor principal', t: 'color' }, { k: 'banner', l: 'Imagem de capa', t: 'file' }, { k: 'sobre', l: 'Sobre o haras', t: 'textarea', full: true }];
  return `<div class="card"><p>Monte a vitrine pública do seu haras. Os dados abaixo e os animais marcados como <b>“à venda”</b> aparecem automaticamente no site.</p>
    <div class="row"><button onclick="editarSite()">Editar conteúdo do site</button><a class="btn sec" href="vitrine.html" target="_blank">Abrir site público ↗</a></div></div>
    <div class="card"><div class="grid">${F.filter(f => f.t !== 'file').map(f => `<div class="${f.full ? 'full' : ''}"><label>${f.l}</label>${f.t === 'color' ? `<span class="tag" style="background:${esc(s[f.k])};color:#fff">${esc(s[f.k])}</span>` : esc(s[f.k]) || '—'}</div>`).join('')}</div></div>
    <div class="card"><h3>Animais publicados (${venda.length})</h3>${table([['', a => a.foto ? `<img src="${a.foto}" class="thumb">` : '<span class="thumb"></span>'], ['Nome', a => esc(a.nome)], ['Preço', a => brl(a.preco)]], venda, a => `<button class="lnk" onclick="DB.upsert('animais',{...animal('${a.id}'),aVenda:'Não'});render()">Despublicar</button>`)}</div>`;
};
window.editarSite = () => openForm('Conteúdo do site', [{ k: 'titulo', l: 'Nome do haras', req: true }, { k: 'slogan', l: 'Slogan' }, { k: 'telefone', l: 'Telefone / WhatsApp' }, { k: 'email', l: 'E-mail' }, { k: 'endereco', l: 'Localização' }, { k: 'instagram', l: 'Instagram' }, { k: 'cor', l: 'Cor principal', t: 'color' }, { k: 'banner', l: 'Imagem de capa', t: 'file' }, { k: 'sobre', l: 'Sobre o haras', t: 'textarea', full: true }], DB.data.site, o => { DB.data.site = o; DB.save(); });

V.usuarios = () => `<div class="card"><p class="muted">Cada perfil tem acesso a módulos específicos:</p>${table([['Perfil', ([p]) => `<b>${p}</b>`], ['Módulos permitidos', ([, m]) => m.map(x => MODULOS.find(y => y[0] === x)[1]).join(', ')]], Object.entries(PERFIS))}</div>
  <div class="card">${table([['Nome', u => esc(u.nome)], ['E-mail', u => esc(u.email)], ['Perfil', u => `<span class="tag">${esc(u.perfil)}</span>`], ['Ativo', u => esc(u.ativo)]], DB.list('usuarios'), u => `<button class="lnk" onclick="openForm('Editar usuário',F_USU,DB.get('usuarios','${u.id}'),o=>DB.upsert('usuarios',o))">Editar</button><button class="del" onclick="del('usuarios','${u.id}')">Excluir</button>`)}</div>`;

V.config = () => `${typeof cartaoNuvem === 'function' ? cartaoNuvem() : ''}${typeof cartaoAlertasConfig === 'function' ? cartaoAlertasConfig() : ''}<div class="card"><h3>Dados do haras</h3><div class="row"><input id="cfgHaras" value="${esc(DB.data.config.haras)}" style="max-width:320px"><button onclick="DB.data.config.haras=$('#cfgHaras').value;DB.save();render()">Salvar</button></div></div>
  <div class="card"><h3>Backup e sincronização</h3><p class="muted">Os dados ficam salvos neste navegador. Exporte um backup para guardar ou levar para outro dispositivo.</p>
  <div class="row"><button onclick="exportarBackup()">Exportar backup (com anexos)</button>
  <label class="btn sec" style="margin:0;color:var(--ink);font-size:14px">Importar backup<input type="file" accept=".json" hidden onchange="importar(this.files[0])"></label></div></div>
  <div class="card"><h3>Importar do sistema anterior (arquivo .db)</h3><p class="muted">Envie o backup do app de controle de criação (arquivo <b>.db</b>). Animais, coberturas, sanidade, compras/vendas e parcelas são trazidos. Pode importar de novo sempre que quiser: os registros já importados são <b>atualizados</b>, sem duplicar.</p>
  <label class="btn" style="margin:0;color:#fff;font-size:14px">Escolher arquivo .db<input type="file" accept=".db,.sqlite,.sqlite3" hidden onchange="importarDb(this.files[0])"></label> <span id="impStatus" class="muted"></span></div>
  ${typeof NUVEM !== 'undefined' && NUVEM.ativo ? '' : `<div class="card"><h3>Zona de risco</h3><div class="row"><button class="sec" onclick="zonaRisco('demo')">Restaurar dados de demonstração</button><button class="sec" style="color:var(--bad)" onclick="zonaRisco('zero')">Começar do zero</button></div></div>`}`;
window.zonaRisco = async (q) => {
  if (q === 'demo' && await confirmar('Recarregar dados de demonstração? Os dados atuais serão perdidos.', 'Recarregar', true)) { DB.reset(); render(); }
  if (q === 'zero' && await confirmar('Apagar TODOS os dados deste navegador?', 'Apagar tudo', true)) { DB.clear(); render(); }
};
window.importar = (f) => { const r = new FileReader(); r.onload = async () => { let d; try { d = JSON.parse(r.result); } catch (e) { return alert('Arquivo inválido.'); } const n = await restaurarArquivos(d); DB.data = d; DB.data.anexos = DB.data.anexos || []; DB.save(); await avisar('Backup importado!' + (n ? ` ${n} anexo(s) restaurado(s).` : '')); render(); if (typeof NUVEM !== 'undefined' && NUVEM.db && NUVEM.iniciado === false && typeof enviarParaNuvem === 'function') enviarParaNuvem(); }; r.readAsText(f); };

// ---------- Compra e Venda com sociedade ----------
// negocios: { tipo:'Compra'|'Venda', animalId, data, contraparte, valor (valor total da fração negociada), pctAnimal (% do animal negociado),
//             participacoes:[{socioId,pct}] (somam 100% do negócio), parcelas, primeiroVenc, comissaoPct, intermediario, obs }
const socio = (id) => DB.get('socios', id);
const sname = (id) => socio(id)?.nome || '?';
const socioProprio = () => DB.list('socios').find(s => s.proprio === 'Sim');
const pct = (v) => (Math.round(Number(v) * 100) / 100).toLocaleString('pt-BR') + '%';

// Composição societária atual de um animal (em % do animal), a partir do histórico de negócios
const negLabel = (n) => (n.produto && n.produto !== 'Animal') ? `${n.produto}${n.quantidade > 1 ? ' ×' + n.quantidade : ''}: ${aname(n.doadoraId) || '?'}${n.garanhaoId || n.garanhaoExterno ? ' × ' + (aname(n.garanhaoId) || n.garanhaoExterno) : ''}` : aname(n.animalId);
function composicao(animalId, ate = '9999-12-31') {
  const c = {}, ns = DB.list('negocios').filter(n => n.animalId === animalId && (!n.produto || n.produto === 'Animal'));
  // animal sem compra registrada (nascido no haras, por exemplo) começa 100% nosso
  const eu = socioProprio(), an = animal(animalId);
  if (eu && an && an.status !== 'Externo' && an.posse !== 'Pensão' && !ns.some(n => n.tipo === 'Compra')) c[eu.id] = 100;
  DB.list('negocios').filter(n => n.animalId === animalId && (!n.produto || n.produto === 'Animal') && n.data <= ate).sort((a, b) => a.data.localeCompare(b.data)).forEach(n => {
    (n.participacoes || []).forEach(p => { const fr = Number(n.pctAnimal || 100) * Number(p.pct) / 100; c[p.socioId] = (c[p.socioId] || 0) + (n.tipo === 'Compra' ? fr : -fr); });
    // venda para um sócio: ele passa a ter a parte comprada · compra de um sócio: ele deixa de ter a parte vendida
    if (n.contraparteSocioId) c[n.contraparteSocioId] = (c[n.contraparteSocioId] || 0) + (n.tipo === 'Venda' ? 1 : -1) * Number(n.pctAnimal || 100);
  });
  Object.keys(c).forEach(k => { if (Math.abs(c[k]) < 0.001) delete c[k]; });
  return c;
}
const valorLiquido = (n) => Number(n.valor) * (1 - (Number(n.comissaoPct) || 0) / 100);

// proteção: negócio da sua parte sem nenhuma parcela no financeiro → refaz a partir da lista guardada no próprio negócio
function garantirParcelas() {
  if (typeof NUVEM !== 'undefined' && NUVEM.db && !NUVEM.ativo) return; // espera a nuvem carregar
  const eu = socioProprio(); if (!eu) return;
  const tem = new Set(DB.list('financeiro').filter(f => f.negocioId).map(f => f.negocioId));
  const faltando = DB.list('negocios').filter(n => !tem.has(n.id) && (n.participacoes || []).some(p => p.socioId === eu.id && Number(p.pct) > 0));
  if (faltando.length) faltando.forEach(lancarFinanceiro);
}
function lancarFinanceiro(n) {
  // remove lançamentos anteriores deste negócio e recria só a parte do haras (sócio "proprio")
  const eu = socioProprio();
  if (!eu) return; // sem o sócio "é a sua parte" marcado não há o que lançar: não apaga nada
  DB.data.financeiro = DB.list('financeiro').filter(f => f.negocioId !== n.id);
  const p = (n.participacoes || []).find(x => x.socioId === eu?.id);
  if (p && Number(p.pct)) {
    const total = (n.tipo === 'Venda' ? valorLiquido(n) : Number(n.valor)) * Number(p.pct) / 100;
    const fator = Number(p.pct) / 100 * (n.tipo === 'Venda' ? 1 - (Number(n.comissaoPct) || 0) / 100 : 1);
    if (n.parcelasLista && n.parcelasLista.length) {
      const np = n.parcelasLista.length;
      n.parcelasLista.forEach((q, i) => DB.data.financeiro.push({ id: n.id + '-p' + i, negocioId: n.id, parcelaIdx: i, tipo: n.tipo === 'Venda' ? 'Receita' : 'Despesa', data: q.vencimento, descricao: `${n.tipo} ${negLabel(n)}` + (Number(p.pct) !== 100 ? ` (${pct(p.pct)} do negócio)` : '') + (np > 1 ? ` – parcela ${q.numero || i + 1}/${np}` : ''), valor: Math.round(Number(q.valor) * fator * 100) / 100, centro: n.tipo === 'Venda' ? 'Vendas' : 'Compra de animais', animalId: n.animalId || n.doadoraId, contraparte: n.contraparte, forma: q.forma, status: q.pagoEm ? 'Pago' : 'Pendente', pagoEm: q.pagoEm || '' }));
    } else {
    const np = Math.max(1, Number(n.parcelas) || 1);
    for (let i = 0; i < np; i++) {
      const venc = addMonths(n.primeiroVenc || n.data, i);
      DB.data.financeiro.push({ id: n.id + '-p' + i, negocioId: n.id, tipo: n.tipo === 'Venda' ? 'Receita' : 'Despesa', data: venc, descricao: `${n.tipo} ${negLabel(n)} (${pct(p.pct)} do negócio)` + (np > 1 ? ` – parcela ${i + 1}/${np}` : ''), valor: Math.round(total / np * 100) / 100, centro: n.tipo === 'Venda' ? 'Vendas' : 'Compra de animais', animalId: n.animalId, contraparte: n.contraparte, status: venc <= today() && n.quitado !== 'Não' ? 'Pago' : 'Pendente' });
    }
    }
  }
  if (!DB.data.centrosCusto.includes('Compra de animais')) DB.data.centrosCusto.push('Compra de animais');
  DB.save();
}
function addMonths(d, m) { const x = new Date(d + 'T00:00'); x.setMonth(x.getMonth() + m); return x.toISOString().slice(0, 10); }

function gerarParcelas(plano) { const out = []; plano.forEach(g => { for (let k = 0; k < g.qtd; k++) out.push({ numero: out.length + 1, vencimento: addMonths(g.inicio, k), valor: g.valor, forma: g.forma, pagoEm: '' }); }); return out; }
const FORMAS = ['PIX', 'Boleto', 'Transferência', 'Cheque', 'Promissória', 'Cartão', 'Dinheiro', 'Permuta'];
window.editNegocio = (id, tipoPadrao, extra) => {
  const n = id ? JSON.parse(JSON.stringify(DB.get('negocios', id))) : { tipo: tipoPadrao || 'Compra', produto: 'Animal', data: today(), pctAnimal: 100, comissaoPct: 0, participacoes: socioProprio() ? [{ socioId: socioProprio().id, pct: 100 }] : [], ...(extra || {}) };
  const planoIni = n.plano && n.plano.length ? n.plano : [{ qtd: Number(n.parcelas) || 1, valor: n.valor ? Math.round(n.valor / (Number(n.parcelas) || 1) * 100) / 100 : '', forma: 'PIX', inicio: n.primeiroVenc || n.data }];
  const linhaGrupo = (g, i) => `<div class="row grp" style="margin-bottom:6px;flex-wrap:wrap"><input type="number" min="1" step="1" data-k="qtd" value="${g.qtd || 1}" style="max-width:80px" title="Nº de parcelas"> × <input type="number" step="any" data-k="valor" value="${g.valor ?? ''}" placeholder="valor de cada" style="max-width:150px"> <select data-k="forma" style="max-width:150px">${FORMAS.map(f => `<option ${f === g.forma ? 'selected' : ''}>${f}</option>`).join('')}</select> 1º venc. <input type="date" data-k="inicio" value="${g.inicio || today()}" style="max-width:170px">${i > 0 ? '<button type="button" class="del" onclick="this.parentNode.remove();window._negCalc()">✕</button>' : ''}</div>`;
  const m = document.createElement('div'); m.className = 'modal';
  const socOpts = (sel) => DB.list('socios').map(s => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.nome)}</option>`).join('');
  const linhaSoc = (p = {}) => `<div class="row soc" style="margin-bottom:6px"><select style="flex:2">${socOpts(p.socioId)}</select><input type="number" step="any" placeholder="%" value="${p.pct ?? ''}" style="flex:1;max-width:110px"><span class="muted vl" style="min-width:230px;font-size:13px"></span><button type="button" class="del" onclick="this.parentNode.remove();window._negCalc()">✕</button></div>`;
  m.innerHTML = `<form class="box"><div class="top"><h3 style="margin:0">${id ? 'Editar' : 'Nova'} ${n.tipo === 'Venda' ? 'venda' : 'compra'}</h3><button type="button" class="sec" data-x>Fechar</button></div>
    <div class="grid">
      ${field({ k: 'tipo', l: 'Tipo', t: 'select', opts: ['Compra', 'Venda'], req: true }, n.tipo)}
      ${field({ k: 'produto', l: 'O que foi negociado', t: 'select', opts: ['Animal', 'Embrião', 'Sêmen', 'Outro'] }, n.produto || 'Animal')}
      ${field({ k: 'doadoraId', l: 'Embrião: doadora', t: 'animal', opts: () => animalOpts(a => a.sexo === 'Fêmea') }, n.doadoraId)}
      ${field({ k: 'garanhaoId', l: 'Embrião/sêmen: garanhão', t: 'animal', opts: () => animalOpts(a => a.sexo !== 'Fêmea') }, n.garanhaoId)}
      ${field({ k: 'quantidade', l: 'Quantidade', t: 'number' }, n.quantidade || 1)}
      <div><label>Animal *</label><select id="f_animalId"><option value="">— ${n.tipo === 'Compra' ? 'novo animal (preencha o nome ao lado)' : 'selecione'} —</option>${animalOpts().map(([v, l]) => `<option value="${v}" ${v === n.animalId ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      ${id ? '' : field({ k: 'novoNome', l: 'Nome do animal novo (se não cadastrado)' }, '')}
      ${field({ k: 'data', l: 'Data do negócio', t: 'date', req: true }, n.data)}
      ${field({ k: 'contraparte', l: n.tipo === 'Venda' ? 'Comprador' : 'Vendedor' }, n.contraparte)}
      <div><label id="lb_cps">${n.tipo === 'Venda' ? 'O comprador é sócio cadastrado?' : 'O vendedor é sócio cadastrado?'}</label><select id="f_contraparteSocioId"><option value="">Não (pessoa de fora)</option>${DB.list('socios').filter(x => x.proprio !== 'Sim').map(x => `<option value="${x.id}" ${x.id === n.contraparteSocioId ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select><small class="muted" id="ax_cps"></small></div>
      ${field({ k: 'pctAnimal', l: '% do animal negociado (100 = animal inteiro)', t: 'number', req: true }, n.pctAnimal)}
      ${field({ k: 'comissaoPct', l: 'Comissão / corretagem (%)', t: 'number' }, n.comissaoPct)}
      ${field({ k: 'intermediario', l: 'Corretor / leilão' }, n.intermediario)}
      <div class="full"><label>Condições de pagamento (ex.: 1 × 15.000 PIX de entrada + 40 × 1.100 boleto)</label><div id="grupos">${planoIni.map(linhaGrupo).join('')}</div>
        <div class="row"><button type="button" class="sec" id="addGrupo">+ Condição</button><b id="totalPlano"></b></div>
        <div class="card" id="resumoValor" style="margin:10px 0 0;padding:10px 12px;background:var(--bg)"></div><div class="row" style="display:none"></div>
        ${id ? (n.parcelasLista || []).some(q => q.pagoEm) ? '<p class="muted">Se mudar as condições, as parcelas são refeitas; as que já estão pagas continuam pagas.</p>' : '' : `<label style="margin-top:8px"><input type="checkbox" id="f_quitarVencidas" style="width:auto"> Marcar como pagas as parcelas já vencidas (para lançar negócios antigos)</label>`}</div>
      <div class="full"><label id="lb_soc">Sociedade (deve somar 100%)</label><p class="muted" id="ex_soc" style="margin:0 0 6px;font-size:13px"></p><div id="socs">${(n.participacoes.length ? n.participacoes : [{}]).map(linhaSoc).join('')}</div>
        <div class="row"><button type="button" class="sec" id="addSoc">+ Sócio</button><button type="button" class="lnk" onclick="novoSocio(()=>{})">Cadastrar novo sócio</button><b id="somaPct"></b></div>
        <p class="muted" id="sugestao"></p></div>
      ${field({ k: 'obs', l: 'Observações', t: 'textarea', full: true }, n.obs)}
    </div><div class="row" style="margin-top:16px;justify-content:flex-end"><button type="button" class="sec" data-x>Cancelar</button><button type="submit">Salvar</button></div></form>`;
  document.body.appendChild(m);
  m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => m.remove());
  $('#addSoc', m).onclick = () => { $('#socs', m).insertAdjacentHTML('beforeend', linhaSoc()); window._negCalc(); };
  const lerPlano = () => [...m.querySelectorAll('.grp')].map(r => { const v = k => r.querySelector(`[data-k="${k}"]`).value; return { qtd: parseInt(v('qtd')) || 0, valor: Number(v('valor')) || 0, forma: v('forma'), inicio: v('inicio') }; });
  $('#addGrupo', m).onclick = () => { const p = lerPlano(), u = p[p.length - 1]; $('#grupos', m).insertAdjacentHTML('beforeend', linhaGrupo({ qtd: 1, valor: '', forma: u?.forma || 'PIX', inicio: u?.inicio ? addMonths(u.inicio, u.qtd || 1) : today() }, 1)); window._negCalc(); };
  window._negCalc = () => {
    const plano = lerPlano(), v = plano.reduce((t, g) => t + g.qtd * g.valor, 0), nq = plano.reduce((t, g) => t + g.qtd, 0);
    $('#totalPlano', m).textContent = ` Total: ${brl(v)} em ${nq} parcela(s)`;
    const liq = v * (1 - (Number($('#f_comissaoPct', m).value) || 0) / 100); let s = 0;
    const pa = Number($('#f_pctAnimal', m).value) || 100, venda = $('#f_tipo', m).value === 'Venda';
    m.querySelectorAll('.soc').forEach(r => { const p = Number(r.querySelector('input').value) || 0; s += p; r.querySelector('.vl').textContent = `${venda ? 'recebe' : 'paga'} ${brl(liq * p / 100)} · ${venda ? 'vende' : 'fica com'} ${pct(pa * p / 100)} do animal`; });
    // resumo: valor do negócio x valor do animal inteiro
    const inteiro = pa > 0 ? v / pa * 100 : 0, aSel = animal($('#f_animalId', m).value), prodA = $('#f_produto', m).value === 'Animal';
    $('#resumoValor', m).style.display = prodA && v ? '' : 'none';
    $('#resumoValor', m).innerHTML = prodA && v ? `<b>${brl(v)}</b> por <b>${pct(pa)} do animal</b>${pa < 100 ? ` → o animal inteiro vale <b style="color:var(--ok)">${brl(inteiro)}</b>` : ''}${Number($('#f_comissaoPct', m).value) ? ` · líquido após comissão: ${brl(liq)}` : ''}
      ${aSel && Math.round(inteiro) !== Math.round(Number(aSel.valorEstimado) || 0) ? `<br><small class="muted">Valor estimado no cadastro de ${esc(aSel.nome)}: ${aSel.valorEstimado ? brl(aSel.valorEstimado) : 'não informado'}.</small> <button type="button" class="lnk" id="usarValor" data-v="${Math.round(inteiro)}">usar ${brl(Math.round(inteiro))} como valor estimado</button>` : ''}` : '';
    $('#somaPct', m).innerHTML = ` Soma: <span style="color:${Math.abs(s - 100) < 0.01 ? 'var(--ok)' : 'var(--bad)'}">${pct(s)}</span>`;
    const aid = $('#f_animalId', m).value, isVenda = $('#f_tipo', m).value === 'Venda';
    $('#lb_soc', m).textContent = isVenda ? 'Quem está VENDENDO — de quem sai a parte e quem recebe o dinheiro (deve somar 100%)' : 'Quem está COMPRANDO — quem paga e fica com a parte comprada (deve somar 100%)';
    $('#ex_soc', m).textContent = isVenda ? 'Ex.: o haras vende 50% da potra para o RZZ → aqui: Haras 100% · % do animal: 50 · comprador: RZZ (e, se ele for sócio, escolha-o ao lado para ele virar dono dos 50%).' : 'Ex.: o haras e o Roberto compram juntos, meio a meio → aqui: Haras 50% + Roberto 50%.';
    $('#lb_cps', m).textContent = isVenda ? 'O comprador é sócio cadastrado?' : 'O vendedor é sócio cadastrado?';
    $('#ax_cps', m).textContent = $('#f_contraparteSocioId', m).value ? (isVenda ? 'Ele passa a ser dono da parte comprada.' : 'Ele deixa de ser dono da parte vendida.') : '';
    const prodAnimal = $('#f_produto', m).value === 'Animal';
    const nn = $('#f_novoNome', m); if (nn) nn.parentNode.style.display = isVenda || !prodAnimal ? 'none' : '';
    ['doadoraId', 'garanhaoId', 'quantidade'].forEach(k => $('#f_' + k, m).parentNode.style.display = prodAnimal ? 'none' : '');
    $('#f_animalId', m).parentNode.style.display = prodAnimal ? '' : 'none';
    let html = '';
    if (isVenda && aid) { const c = composicao(aid), txt = Object.entries(c).map(([k, v]) => `${esc(sname(k))} ${pct(v)}`).join(' · ') || 'sem sociedade registrada';
      html = id ? `Donos do animal hoje (já contando esta venda): ${txt}` : 'Donos do animal hoje: ' + txt + (Object.keys(c).length ? ` <button type="button" class="lnk" id="usarComp">preencher vendedores com estes donos</button>` : ''); }
    if ($('#sugestao', m).innerHTML !== html) $('#sugestao', m).innerHTML = html;
  };
  const usarComp = () => {
    const c = composicao($('#f_animalId', m).value), tot = Object.values(c).reduce((a, b) => a + b, 0); if (!tot) return;
    $('#socs', m).innerHTML = Object.entries(c).map(([k, v]) => linhaSoc({ socioId: k, pct: Math.round(v / tot * 10000) / 100 })).join('');
    $('#f_pctAnimal', m).value = Math.round(tot * 100) / 100; window._negCalc();
  };
  m.addEventListener('click', e => {
    if (e.target.id === 'usarComp') usarComp();
    if (e.target.id === 'usarValor') { const a = animal($('#f_animalId', m).value); if (a) { DB.upsert('animais', { ...a, valorEstimado: Number(e.target.dataset.v) }); e.target.outerHTML = '<small style="color:var(--ok)">✓ valor estimado atualizado</small>'; } }
  });
  $('#f_contraparteSocioId', m).addEventListener('change', (ev) => { const sc = socio(ev.target.value); if (sc && !$('#f_contraparte', m).value) $('#f_contraparte', m).value = sc.nome; });
  // numa venda nova, ao escolher o animal já preenche a divisão pela composição atual
  $('#f_animalId', m).addEventListener('change', () => { if (!id && $('#f_tipo', m).value === 'Venda') usarComp(); });
  m.addEventListener('input', window._negCalc); m.addEventListener('change', window._negCalc); window._negCalc();
  if (!id && n.tipo === 'Venda' && n.animalId) usarComp();
  m.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const g = (k) => $('#f_' + k, m)?.value ?? '';
    const parts = [...m.querySelectorAll('.soc')].map(r => ({ socioId: r.querySelector('select').value, pct: Number(r.querySelector('input').value) || 0 })).filter(p => p.socioId && p.pct);
    const soma = parts.reduce((a, p) => a + p.pct, 0);
    if (Math.abs(soma - 100) > 0.01) return alert(`A participação dos sócios precisa somar 100% (está em ${pct(soma)}).`);
    if (g('tipo') === 'Venda' && g('produto') === 'Animal' && g('animalId')) {
      const comp = composicao(g('animalId')), semParte = parts.filter(p => !(comp[p.socioId] > 0.001) && !(n.participacoes || []).some(q => q.socioId === p.socioId && n.id));
      if (semParte.length && !(await confirmar(`${semParte.map(p => sname(p.socioId)).join(', ')} não tem parte deste animal hoje, mas está como VENDEDOR.\n\nSe ${semParte.length > 1 ? 'eles estão' : 'ele está'} comprando, deixe o haras (ou quem vende) na Sociedade e escolha o comprador em "O comprador é sócio cadastrado?".\n\nSalvar mesmo assim?`, 'Salvar assim'))) return;
      if (parts.some(p => p.socioId === g('contraparteSocioId'))) return alert('O comprador não pode estar também entre os vendedores.');
    }
    let animalId = g('animalId');
    if (!animalId && g('novoNome') && g('tipo') === 'Compra' && nomeRepetido(g('novoNome'))) return avisoNomeRepetido(nomeRepetido(g('novoNome')));
    if (!animalId && g('novoNome') && g('tipo') === 'Compra') animalId = DB.upsert('animais', { nome: g('novoNome'), sexo: 'Macho', status: 'Ativo', posse: 'Próprio', pesoRateio: 1, dataEntrada: g('data'), aVenda: 'Não' }).id;
    const produto = g('produto');
    if (produto !== 'Animal') animalId = '';
    else if (!animalId) return alert('Selecione o animal (ou informe o nome do animal novo, na compra).');
    const plano = lerPlano();
    if (plano.some(gr => gr.qtd < 1 || !gr.inicio || !gr.valor)) return alert('Confira as condições de pagamento (quantidade, valor e 1º vencimento).');
    const valorTotal = Math.round(plano.reduce((t, gr) => t + gr.qtd * gr.valor, 0) * 100) / 100;
    let parcelasLista = n.parcelasLista;
    if (!parcelasLista || JSON.stringify(plano) !== JSON.stringify(n.plano || null)) {
      const antigas = n.parcelasLista || [];
      parcelasLista = gerarParcelas(plano).map((q, i) => ({ ...q, pagoEm: antigas[i]?.pagoEm || ($('#f_quitarVencidas', m)?.checked && q.vencimento <= today() ? q.vencimento : '') }));
    }
    const o = { ...n, contraparteSocioId: produto === 'Animal' ? g('contraparteSocioId') : '', tipo: g('tipo'), produto, doadoraId: g('doadoraId'), garanhaoId: g('garanhaoId'), quantidade: Number(g('quantidade')) || 1, animalId, data: g('data'), contraparte: g('contraparte'), pctAnimal: Number(g('pctAnimal')) || 100, valor: valorTotal, comissaoPct: Number(g('comissaoPct')) || 0, intermediario: g('intermediario'), plano, parcelasLista, parcelas: parcelasLista.length, primeiroVenc: parcelasLista[0]?.vencimento || g('data'), participacoes: parts, obs: g('obs') };
    DB.upsert('negocios', o); lancarFinanceiro(o);
    // movimentação e situação do animal
    if (!animalId) { m.remove(); render(); return; }
    const a = animal(animalId), restante = Object.values(composicao(animalId)).reduce((x, y) => x + y, 0);
    if (o.tipo === 'Compra' && !DB.list('movimentacoes').some(x => x.negocioId === o.id)) DB.upsert('movimentacoes', { animalId, tipo: 'Entrada', data: o.data, motivo: 'Compra', origemDestino: o.contraparte, negocioId: o.id });
    if (o.tipo === 'Venda' && restante <= 0.01) { DB.upsert('animais', { ...a, status: 'Vendido', aVenda: 'Não', dataSaida: o.data }); if (!DB.list('movimentacoes').some(x => x.negocioId === o.id)) DB.upsert('movimentacoes', { animalId, tipo: 'Saída', data: o.data, motivo: 'Venda', origemDestino: o.contraparte, negocioId: o.id }); }
    // venda parcial: o haras continua dono de uma parte → o animal segue no plantel
    if (o.tipo === 'Venda' && restante > 0.01) {
      if (a.status === 'Vendido') DB.upsert('animais', { ...animal(animalId), status: 'Ativo', dataSaida: '' });
      DB.list('movimentacoes').filter(x => x.negocioId === o.id && x.tipo === 'Saída').forEach(x => DB.remove('movimentacoes', x.id));
    }
    m.remove(); render();
  };
};
window.novoSocio = (cb, id) => openForm(id ? 'Editar sócio' : 'Novo sócio', [{ k: 'nome', l: 'Nome', req: true }, { k: 'telefone', l: 'Telefone' }, { k: 'documento', l: 'CPF / CNPJ' }, { k: 'proprio', l: 'É a SUA parte (você / o haras)? Investidores e outros sócios: Não', t: 'select', opts: ['Não', 'Sim'] }, { k: 'obs', l: 'Observações', t: 'textarea', full: true }],
  id ? socio(id) : { proprio: 'Não' }, async o => {
    const eraEu = socioProprio()?.id === o.id;
    if (eraEu && o.proprio !== 'Sim') { await avisar(`"${o.nome}" é quem representa a SUA parte (você / o haras) nas compras, vendas, parcelas e patrimônio. Para trocar, marque "Sim" em outro sócio — este será desmarcado sozinho.`); o.proprio = 'Sim'; }
    const mudouEu = o.proprio === 'Sim' && !eraEu;
    if (o.proprio === 'Sim') DB.list('socios').forEach(s => { if (s.id !== o.id) s.proprio = 'Não'; });
    DB.upsert('socios', o); if (mudouEu) DB.list('negocios').forEach(lancarFinanceiro); cb && cb(); });
window.delNegocio = async (id) => { if (!(await confirmar('Excluir este negócio e seus lançamentos financeiros?', 'Excluir', true))) return; DB.data.financeiro = DB.list('financeiro').filter(f => f.negocioId !== id); DB.data.movimentacoes = DB.list('movimentacoes').filter(f => f.negocioId !== id); DB.remove('negocios', id); render(); };

// ---------- Agenda de parcelas (fluxo de caixa de compra e venda, pela nossa parte) ----------
function agendaParcelas() {
  const tipo = state.agTipo || 'todos', sit = state.agSit || 'aberto', per = state.agPer || '6';
  const hoje = today(), negSel = state.agNeg && DB.get('negocios', state.agNeg);
  const fimPer = per === 'tudo' ? '9999-12-31' : addMonths(hoje.slice(0, 7) + '-01', Number(per)).slice(0, 10);
  let base = DB.list('financeiro').filter(f => f.negocioId && DB.get('negocios', f.negocioId));
  if (negSel) base = base.filter(f => f.negocioId === negSel.id);
  const okTipo = (t) => f => t === 'todos' || (t === 'pagar' ? f.tipo === 'Despesa' : f.tipo === 'Receita');
  const okSit = (st) => f => st === 'todas' || (st === 'aberto' ? f.status !== 'Pago' : st === 'atrasadas' ? f.status !== 'Pago' && f.data < hoje : f.status === 'Pago');
  const okPer = (pe, st) => { const fim = pe === 'tudo' ? '9999-12-31' : addMonths(hoje.slice(0, 7) + '-01', Number(pe)).slice(0, 10); return f => negSel || st === 'pagas' || st === 'atrasadas' || f.data < fim; };
  const conta = (t, st, pe) => base.filter(okTipo(t)).filter(okSit(st)).filter(okPer(pe, st)).length;
  const L = base.filter(okTipo(tipo)).filter(okSit(sit)).filter(okPer(per, sit)).sort((a, b) => a.data.localeCompare(b.data));
  const neg = f => DB.get('negocios', f.negocioId) || {};
  const parc = f => { const n = neg(f), tot = (n.parcelasLista || []).length; return tot > 1 ? `${(f.parcelaIdx ?? 0) + 1}/${tot}` : 'única'; };
  const meses = {}; L.forEach(f => { const m = f.data.slice(0, 7); meses[m] = meses[m] || { r: 0, p: 0, n: 0 }; meses[m][f.tipo === 'Receita' ? 'r' : 'p'] += Number(f.valor); meses[m].n++; });
  let acum = 0; const resumo = Object.entries(meses).sort().map(([m, v]) => { acum += v.r - v.p; return { m, ...v, acum }; });
  const nomeMes = m => new Date(m + '-15T12:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase());
  const soma = t => L.filter(f => f.tipo === t).reduce((a, f) => a + Number(f.valor), 0);
  const atrasadas = DB.list('financeiro').filter(f => f.negocioId && f.status !== 'Pago' && f.data < hoje);
  const btn = (estado, k, l) => { const c = estado === 'agTipo' ? conta(k, sit, per) : estado === 'agSit' ? conta(tipo, k, per) : conta(tipo, sit, k);
    return `<button class="${(state[estado] || ({ agTipo: 'todos', agSit: 'aberto', agPer: '6' })[estado]) === k ? '' : 'sec'}" onclick="state.${estado}='${k}';render()">${l} (${c})</button>`; };
  return `${negSel ? `<div class="card row"><b>Parcelas de: ${esc(negSel.tipo)} ${esc(negLabel(negSel))}</b>${negSel.contraparte ? ` · ${esc(negSel.contraparte)}` : ''}<button class="sec" onclick="state.agNeg=null;render()">Ver todos os negócios</button></div>` : ''}
  <div class="card"><div class="row" style="margin-bottom:8px"><b style="min-width:70px">Mostrar:</b>${btn('agTipo', 'todos', 'Tudo')}${btn('agTipo', 'pagar', '🔴 A pagar (compras)')}${btn('agTipo', 'receber', '🟢 A receber (vendas)')}</div>
    <div class="row" style="margin-bottom:8px"><b style="min-width:70px">Situação:</b>${btn('agSit', 'aberto', 'Em aberto')}${btn('agSit', 'atrasadas', 'Atrasadas')}${btn('agSit', 'pagas', 'Já pagas')}${btn('agSit', 'todas', 'Todas')}</div>
    ${negSel || ['pagas', 'atrasadas'].includes(sit) ? '' : `<div class="row"><b style="min-width:70px">Período:</b>${btn('agPer', '1', 'Este mês')}${btn('agPer', '3', '3 meses')}${btn('agPer', '6', '6 meses')}${btn('agPer', '12', '12 meses')}${btn('agPer', 'tudo', 'Tudo')}</div>`}</div>
  <div class="kpis"><div class="kpi"><small>A receber (vendas)</small><b style="color:var(--ok)">${brl(soma('Receita'))}</b></div><div class="kpi"><small>A pagar (compras)</small><b style="color:var(--bad)">${brl(soma('Despesa'))}</b></div><div class="kpi"><small>Saldo</small><b style="color:${soma('Receita') - soma('Despesa') >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(soma('Receita') - soma('Despesa'))}</b></div><div class="kpi"><small>Parcelas</small><b>${L.length}</b></div></div>
  <div class="card"><h3>Fluxo por mês</h3>${table([['Mês', x => `<b>${nomeMes(x.m)}</b>`], ['Entra (vendas)', x => `<span style="color:var(--ok)">${brl(x.r)}</span>`], ['Sai (compras)', x => `<span style="color:var(--bad)">${brl(x.p)}</span>`], ['Saldo do mês', x => `<b style="color:${x.r - x.p >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(x.r - x.p)}</b>`], ['Saldo acumulado', x => `<span style="color:${x.acum >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(x.acum)}</span>`]], resumo)}</div>
  ${resumo.map(x => `<div class="card"><h3>${nomeMes(x.m)} <small class="muted" style="font-weight:normal">· entra ${brl(x.r)} · sai ${brl(x.p)}</small></h3>${table([
    ['Dia', f => `<b>${fdate(f.data).slice(0, 5)}</b>` + (f.status !== 'Pago' && f.data < hoje ? ` <span class="tag bad">${-daysUntil(f.data)}d atraso</span>` : f.status !== 'Pago' && daysUntil(f.data) <= 7 ? ` <span class="tag warn">em ${daysUntil(f.data)}d</span>` : '')],
    ['', f => f.tipo === 'Receita' ? '<span class="tag ok">Receber</span>' : '<span class="tag bad">Pagar</span>'],
    ['Animal / negócio', f => `<b>${esc(negLabel(neg(f)))}</b><br><small class="muted">${esc(neg(f).tipo || '')}${neg(f).contraparte ? ' · ' + esc(neg(f).contraparte) : ''}</small>`],
    ['Parcela', f => parc(f)], ['Forma', f => esc(f.forma || '')],
    ['📎', f => { const n = neg(f), ax = window.anexosDaParcela ? anexosDaParcela(f.negocioId, (f.parcelaIdx ?? 0) + 1) : []; const aid = n.animalId || n.doadoraId;
      return ax.length ? ax.map(x => `<a href="#" title="${esc(x.tipo + ': ' + x.nome)}${x.parcela ? '' : ' (vale para o negócio todo)'}" onclick="verAnexo('${x.id}');return false">${x.parcelaAte || !x.parcela ? '🗂️' : '📄'}</a>`).join(' ') : aid ? `<a href="#" class="muted" title="Anexar boleto desta parcela" onclick="novoAnexo('${aid}',{negocioId:'${f.negocioId}',parcela:${(f.parcelaIdx ?? 0) + 1}});return false">+</a>` : ''; }],
    ['Valor', f => `<b style="color:${f.tipo === 'Receita' ? 'var(--ok)' : 'var(--bad)'}">${brl(f.valor)}</b>`],
    ['Situação', f => f.status === 'Pago' ? `<span class="tag ok">Paga${f.pagoEm ? ' em ' + fdate(f.pagoEm) : ''}</span>` : '<span class="tag warn">Em aberto</span>'],
  ], L.filter(f => f.data.startsWith(x.m)), f => f.status === 'Pago' ? `<button class="lnk" onclick="reabrirParcela('${f.id}')">Desfazer</button>` : `<button class="lnk" onclick="baixar('${f.id}')">✓ Marcar paga</button>`)}</div>`).join('') || '<div class="card"><p class="muted">Nenhuma parcela com esses filtros.</p></div>'}
  <p class="muted">Valores pela <b>nossa parte</b> em cada negócio (descontada a parte dos sócios e a comissão nas vendas).</p>`;
}
window.reabrirParcela = (id) => {
  const f = DB.get('financeiro', id); DB.upsert('financeiro', { ...f, status: 'Pendente', pagoEm: '' });
  const n = f.negocioId && DB.get('negocios', f.negocioId);
  if (n && n.parcelasLista && n.parcelasLista[f.parcelaIdx]) { n.parcelasLista[f.parcelaIdx].pagoEm = ''; DB.upsert('negocios', n); }
  render();
};

V.negocios = (semAbas) => {
  const tab = state.ntab || 'negocios', eu = socioProprio();
  const ns = DB.list('negocios').slice().sort((a, b) => b.data.localeCompare(a.data));
  const minha = (n) => (n.participacoes || []).find(p => p.socioId === eu?.id)?.pct || 0;
  const tabs = `<div class="tabs">${[['negocios', 'Compras e vendas'], ['agenda', '📅 Agenda de parcelas'], ['animais', 'Resultado por animal'], ['socios', 'Sócios']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" onclick="state.ntab='${k}';render()">${l}</button>`).join('')}</div>`;
  const aviso = eu ? '' : `<div class="card"><span class="tag warn">Nenhum sócio está marcado como a SUA parte (você / o haras). Sem isso o sistema não sabe quais parcelas são suas.</span> Edite o seu cadastro em Sócios e marque "É a SUA parte" = Sim.</div>`;
  const ano = today().slice(0, 4), doAno = ns.filter(n => n.data.startsWith(ano));
  const tot = (t) => doAno.filter(n => n.tipo === t).reduce((s, n) => s + (t === 'Venda' ? valorLiquido(n) : Number(n.valor)) * minha(n) / 100, 0);
  let body = '';
  const ft = state.nFiltro || 'todos';
  const nsF = ns.filter(n => ft === 'todos' || (ft === 'compras' ? n.tipo === 'Compra' : n.tipo === 'Venda'));
  const statusPg = (n) => { const ps = n.parcelasLista || []; if (!ps.length) return ''; const pg = ps.filter(q => q.pagoEm).length, atr = ps.some(q => !q.pagoEm && q.vencimento < today());
    return pg === ps.length ? '<span class="tag ok">Quitado</span>' : `<span class="tag ${atr ? 'bad' : 'warn'}">${pg}/${ps.length} pagas${atr ? ' · atraso' : ''}</span>`; };
  const botoesFiltro = `<div class="row" style="margin-bottom:12px">${[['todos', 'Todos', ns.length], ['compras', 'Só compras', ns.filter(n => n.tipo === 'Compra').length], ['vendas', 'Só vendas', ns.filter(n => n.tipo === 'Venda').length]].map(([k, l, c]) => `<button class="${ft === k ? '' : 'sec'}" onclick="state.nFiltro='${k}';render()">${l} (${c})</button>`).join('')}</div>`;
  if (tab === 'negocios') body = `<div class="kpis"><div class="kpi"><small>Compras em ${ano} (nossa parte)</small><b style="color:var(--bad)">${brl(tot('Compra'))}</b></div><div class="kpi"><small>Vendas em ${ano} (nossa parte, líquido)</small><b style="color:var(--ok)">${brl(tot('Venda'))}</b></div><div class="kpi"><small>Negócios em ${ano}</small><b>${doAno.length}</b></div></div>
    <div class="card">${botoesFiltro}${table([
      ['Data', n => fdate(n.data)], ['Tipo', n => `<span class="tag ${n.tipo === 'Venda' ? 'ok' : 'warn'}">${n.tipo}</span>`], ['Pagamento', statusPg], ['Animal / produto', n => `<b>${esc(negLabel(n))}</b>` + (Number(n.pctAnimal) !== 100 ? `<br><small class="muted">${pct(n.pctAnimal)} do animal</small>` : '')],
      ['Comprador / vendedor', n => esc(n.contraparte)], ['Valor total', n => brl(n.valor) + (n.parcelasLista ? `<br><small class="muted">${n.parcelasLista.length} parcela(s), ${n.parcelasLista.filter(q => q.pagoEm).length} paga(s)</small>` : n.parcelas > 1 ? `<br><small class="muted">${n.parcelas}x de ${brl(n.valor / n.parcelas)}</small>` : '') + (n.comissaoPct ? `<br><small class="muted">comissão ${pct(n.comissaoPct)}</small>` : '')],
      ['Sociedade', n => (n.participacoes || []).map(p => `<span class="tag" title="${brl((n.tipo === 'Venda' ? valorLiquido(n) : n.valor) * p.pct / 100)}">${esc(sname(p.socioId))} ${pct(p.pct)}</span>`).join(' ')],
      ['Nossa parte', n => `<b>${brl((n.tipo === 'Venda' ? valorLiquido(n) : Number(n.valor)) * minha(n) / 100)}</b>`],
    ], nsF, n => `<button class="lnk" onclick="state.crTab='agenda';state.agNeg='${n.id}';render()">Parcelas</button><button class="lnk" onclick="editNegocio('${n.id}')">Editar</button><button class="del" onclick="delNegocio('${n.id}')">Excluir</button>`)}</div>`;
  if (tab === 'agenda') body = agendaParcelas();
  if (tab === 'animais') {
    const ids = [...new Set(ns.filter(n => n.animalId && (!n.produto || n.produto === 'Animal')).map(n => n.animalId))];
    const L = ids.map(id => { const a = animal(id) || { nome: '?' }; const N = ns.filter(n => n.animalId === id);
      const inv = N.filter(n => n.tipo === 'Compra').reduce((s, n) => s + Number(n.valor) * minha(n) / 100, 0), ven = N.filter(n => n.tipo === 'Venda').reduce((s, n) => s + valorLiquido(n) * minha(n) / 100, 0);
      const comp = composicao(id), nossa = eu ? (comp[eu.id] || 0) : 0;
      const c = calcCustos(a.dataEntrada || a.nascimento || '2000-01-01', today())[id]; const manut = c ? c.diretos + c.rateio : 0;
      return { a, id, inv, ven, comp, nossa, manut }; });
    body = `<div class="card">${table([
      ['Animal', x => `<b>${esc(x.a.nome)}</b><br><small class="muted">${esc(x.a.status || '')}</small>`],
      ['Composição atual', x => Object.entries(x.comp).map(([k, v]) => `<span class="tag">${esc(sname(k))} ${pct(v)}</span>`).join(' ') || '<span class="muted">vendido</span>'],
      ['Nossa % hoje', x => pct(x.nossa)], ['Investido (nossa parte)', x => brl(x.inv)], ['Recebido em vendas (nossa parte)', x => brl(x.ven)],
      ['Custo de manutenção', x => brl(x.manut)], ['Resultado', x => { const r = x.ven - x.inv - x.manut; return `<b style="color:${r >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(r)}</b>`; }],
    ], L)}<p class="muted"><b>Resultado</b> = vendas − compras − custo de manutenção (custos diretos + rateio do módulo Custos), tudo pela nossa parte nos negócios. Enquanto o animal não for vendido, o resultado mostra quanto já foi investido nele.</p></div>`;
  }
  if (tab === 'socios') {
    const S = DB.list('socios').map(s => { let inv = 0, rec = 0; ns.forEach(n => { const p = (n.participacoes || []).find(x => x.socioId === s.id); if (!p) return; if (n.tipo === 'Compra') inv += Number(n.valor) * p.pct / 100; else rec += valorLiquido(n) * p.pct / 100; });
      const animais = DB.list('animais').map(a => [a, composicao(a.id)[s.id]]).filter(([, v]) => v > 0.001); return { s, inv, rec, animais }; });
    body = `<div class="card">${table([
      ['Sócio', x => `<b>${esc(x.s.nome)}</b>${x.s.proprio === 'Sim' ? ' <span class="tag ok">nós</span>' : ''}<br><small class="muted">${esc(x.s.telefone || '')}</small>`],
      ['Animais em sociedade hoje', x => x.animais.map(([a, v]) => `<span class="tag">${esc(a.nome)} ${pct(v)}</span>`).join(' ') || '—'],
      ['Total investido', x => brl(x.inv)], ['Total recebido', x => brl(x.rec)], ['Saldo', x => `<b style="color:${x.rec - x.inv >= 0 ? 'var(--ok)' : 'var(--bad)'}">${brl(x.rec - x.inv)}</b>`],
    ], S, x => `<button class="lnk" onclick="novoSocio(null,'${x.s.id}')">Editar</button><button class="del" onclick="del('socios','${x.s.id}')">Excluir</button>`)}</div>`;
  }
  return aviso + (semAbas ? '' : tabs) + body;
};

// ---------- Aba Criação: tudo dos animais de criação (patrimônio, compra e venda, parcelas, custos, sócios) ----------
const ABAS_CRIACAO = [['patrimonio', '💎 Patrimônio'], ['receitas', '💰 Receitas da criação'], ['negocios', 'Compras e vendas'], ['agenda', '📅 Agenda de parcelas'], ['custos', 'Custo por animal'], ['resultado', 'Resultado por animal'], ['acerto', '🤝 Acerto dos sócios'], ['socios', 'Sócios']];
V.criacao = () => {
  const t = state.crTab || 'patrimonio';
  const abas = `<div class="tabs">${ABAS_CRIACAO.map(([k, l]) => `<button class="${t === k ? 'on' : ''}" onclick="state.crTab='${k}';state.agNeg=null;render()">${l}</button>`).join('')}</div>`;
  let corpo;
  if (t === 'patrimonio') corpo = blocoPatrimonio();
  else if (t === 'receitas') corpo = receitasCriacao();
  else if (t === 'acerto') corpo = typeof telaAcerto === 'function' ? telaAcerto() : '';
  else if (t === 'custos') { state.ctab = 'criacao'; corpo = V.custos(); }
  else { state.ntab = { negocios: 'negocios', agenda: 'agenda', resultado: 'animais', socios: 'socios' }[t]; corpo = V.negocios(true); }
  return abas + corpo;
};
V.pensao = () => {
  if (!['pensao', 'clientes'].includes(state.ctab)) state.ctab = 'pensao';
  return V.custos([['pensao', 'Custo × valor cobrado'], ['clientes', 'Por cliente']]);
};

// ---------- Criação → Receitas: vendas (negócios) + receitas avulsas (cobertura, sêmen, prêmios...) ----------
function receitasCriacao() {
  const ano = state.rcAno || today().slice(0, 4), noAno = (d) => ano === 'todos' || (d || '').startsWith(ano);
  const eu = socioProprio(), minha = (n) => (n.participacoes || []).find(p => p.socioId === eu?.id)?.pct || 0;
  const vendas = DB.list('negocios').filter(n => n.tipo === 'Venda' && noAno(n.data));
  const vAnimais = vendas.filter(n => !n.produto || n.produto === 'Animal'), vEmb = vendas.filter(n => n.produto === 'Embrião'), vOutros = vendas.filter(n => n.produto && !['Animal', 'Embrião'].includes(n.produto));
  const parte = (arr) => arr.reduce((t, n) => t + valorLiquido(n) * minha(n) / 100, 0);
  const avulsas = DB.list('financeiro').filter(f => ehReceitaCriacao(f) && noAno(f.data)).sort((a, b) => b.data.localeCompare(a.data));
  const porCentro = {}; avulsas.forEach(f => { const c = f.centro || 'Outras'; porCentro[c] = (porCentro[c] || 0) + Number(f.valor); });
  const recebido = DB.list('financeiro').filter(f => f.tipo === 'Receita' && (f.negocioId || ehReceitaCriacao(f)) && f.status === 'Pago' && noAno(f.data)).reduce((t, f) => t + Number(f.valor), 0);
  const aReceber = DB.list('financeiro').filter(f => f.tipo === 'Receita' && (f.negocioId || ehReceitaCriacao(f)) && f.status !== 'Pago' && noAno(f.data)).reduce((t, f) => t + Number(f.valor), 0);
  const total = parte(vAnimais) + parte(vEmb) + parte(vOutros) + avulsas.reduce((t, f) => t + Number(f.valor), 0);
  const anos = [...new Set([today().slice(0, 4), ...DB.list('negocios').map(n => (n.data || '').slice(0, 4)), ...DB.list('financeiro').filter(ehReceitaCriacao).map(f => (f.data || '').slice(0, 4))])].filter(Boolean).sort().reverse();
  return `<div class="card row"><b>Ano:</b>${anos.map(a => `<button class="${ano === a ? '' : 'sec'}" onclick="state.rcAno='${a}';render()">${a}</button>`).join('')}<button class="${ano === 'todos' ? '' : 'sec'}" onclick="state.rcAno='todos';render()">Todos</button></div>
  <div class="kpis"><div class="kpi"><small>Total de receitas da criação</small><b style="color:var(--ok)">${brl(total)}</b><small>nossa parte, líquido de comissão</small></div>
    <div class="kpi"><small>Venda de animais (${vAnimais.length})</small><b>${brl(parte(vAnimais))}</b></div><div class="kpi"><small>Venda de embriões (${vEmb.length})</small><b>${brl(parte(vEmb))}</b></div>
    <div class="kpi"><small>Coberturas, sêmen e outras (${avulsas.length + vOutros.length})</small><b>${brl(avulsas.reduce((t, f) => t + Number(f.valor), 0) + parte(vOutros))}</b></div></div>
  <div class="kpis"><div class="kpi"><small>Já recebido no período</small><b style="color:var(--ok)">${brl(recebido)}</b></div><div class="kpi"><small>A receber (parcelas e lançamentos em aberto)</small><b style="color:var(--warn)">${brl(aReceber)}</b></div></div>
  <div class="card"><h3>Coberturas, sêmen, prêmios e outras receitas</h3>
    ${Object.keys(porCentro).length ? `<p class="muted">${Object.entries(porCentro).map(([c, v]) => `${esc(c)}: <b>${brl(v)}</b>`).join(' · ')}</p>` : ''}
    ${table([['Data', f => fdate(f.data)], ['Descrição', f => esc(f.descricao) + (f.contraparte ? `<br><small class="muted">${esc(f.contraparte)}</small>` : '')], ['Tipo', f => esc(f.centro || '')], ['Animal', f => f.animaisIds?.length ? `Grupo: ${f.animaisIds.length}` : esc(aname(f.animalId))], ['Valor', f => `<b style="color:var(--ok)">${brl(f.valor)}</b>`], ['Situação', f => `<span class="tag ${f.status === 'Pago' ? 'ok' : 'warn'}">${f.status === 'Pago' ? 'Recebido' : 'A receber'}</span>`]], avulsas,
      f => `${f.status !== 'Pago' ? `<button class="lnk" onclick="baixar('${f.id}')">✓ Recebido</button>` : ''}<button class="lnk" onclick="editarLancamento('${f.id}')">Editar</button><button class="del" onclick="del('financeiro','${f.id}')">Excluir</button>`)}
    <p class="muted">Ex.: cobertura vendida do Istambul, venda de sêmen, prêmio de exposição. Vendas de animais e de embriões são lançadas em <b>Compras e vendas</b> (com parcelas e sócios) e entram nos totais acima.</p></div>`;
}

// ---------- seletor de animais (caixinhas + atalhos), usado no financeiro ----------
const GRUPOS_ANIMAIS = {
  todos: ['Todos', () => true], criacao: ['Só criação', a => a.posse !== 'Pensão'], pensao: ['Só pensão', a => a.posse === 'Pensão'],
  eguas: ['Éguas', a => a.sexo === 'Fêmea'], machos: ['Machos', a => a.sexo !== 'Fêmea'], potros: ['Potros', a => a.nascimento && -daysUntil(a.nascimento) < 730],
  prenhes: ['Éguas prenhes', a => typeof situacaoEgua === 'function' && a.sexo === 'Fêmea' && situacaoEgua(a.id).status === 'Prenhe'],
  receptoras: ['Receptoras', a => a.categoria === 'Receptora'],
};
function htmlSeletorAnimais(marcados) {
  const L = DB.list('animais').filter(a => a.status === 'Ativo' || marcados.has(a.id)).sort((a, b) => a.nome.localeCompare(b.nome));
  return `<div class="row" style="margin:4px 0 8px">${Object.entries(GRUPOS_ANIMAIS).map(([k, [l, f]]) => `<button type="button" class="sec" data-g="${k}" style="padding:5px 10px;font-size:13px">${l} (${L.filter(f).length})</button>`).join('')}<button type="button" class="sec" data-g="nenhum" style="padding:5px 10px;font-size:13px">Limpar</button></div>
    <div class="sel-lista" style="max-height:230px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:6px 10px;columns:2 220px">${L.map(a => `<label style="display:flex;gap:6px;align-items:center;margin:3px 0;color:var(--ink);font-size:14px;break-inside:avoid"><input type="checkbox" value="${a.id}" style="width:auto" ${marcados.has(a.id) ? 'checked' : ''}> ${esc(a.nome)}${a.posse === 'Pensão' ? ' <small class="muted">(pensão)</small>' : ''}</label>`).join('')}</div>`;
}
function ligarSeletorAnimais(raiz, aoMudar) {
  raiz.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const g = GRUPOS_ANIMAIS[b.dataset.g]; raiz.querySelectorAll('.sel-lista input').forEach(i => { i.checked = g ? (i.checked || g[1](animal(i.value))) : false; }); aoMudar && aoMudar(); });
  raiz.querySelector('.sel-lista').onchange = () => aoMudar && aoMudar();
}
const lerSeletorAnimais = (raiz) => [...raiz.querySelectorAll('.sel-lista input:checked')].map(i => i.value);

// ---------- lançamento do financeiro: um animal, um grupo de animais ou rateio geral ----------
window.editarLancamento = (id, pre) => {
  const f = id ? JSON.parse(JSON.stringify(DB.get('financeiro', id))) : { data: today(), tipo: 'Despesa', status: 'Pago', ...(pre || {}) };
  const destino0 = f.animaisIds?.length ? 'grupo' : f.animalId ? 'animal' : 'geral';
  const m = document.createElement('div'); m.className = 'modal';
  const camposBase = F_FIN().filter(c => !['animalId', 'rateio'].includes(c.k));
  m.innerHTML = `<form class="box" style="max-width:860px"><div class="top"><h3 style="margin:0">${id ? 'Editar' : 'Novo'} lançamento</h3><button type="button" class="sec" data-x>Fechar</button></div>
    <div class="grid">${camposBase.map(c => field(c, f[c.k])).join('')}</div>
    <div class="card" style="margin:14px 0 0;background:var(--bg)"><b>Este valor é de quem?</b>
      <div class="row" style="margin:8px 0">${[['animal', 'Um animal'], ['grupo', 'Um grupo de animais'], ['geral', 'Custo geral (ratear)']].map(([k, l]) => `<label style="display:flex;gap:6px;align-items:center;margin:0;color:var(--ink);font-size:14px"><input type="radio" name="lc_dest" value="${k}" style="width:auto" ${k === destino0 ? 'checked' : ''}> ${l}</label>`).join('')}</div>
      <div data-d="animal">${field({ k: 'animalId', l: 'Animal', t: 'animal', opts: () => animalOpts(a => a.status !== 'Externo') }, f.animalId)}</div>
      <div data-d="grupo"><label>Animais (<span id="lc_n">0</span> marcados) · <span id="lc_parte" class="muted"></span></label>${htmlSeletorAnimais(new Set(f.animaisIds || []))}
        <div class="row" style="margin-top:8px"><label style="margin:0">Dividir o valor:</label><select id="lc_div" style="max-width:320px"><option value="igual" ${f.divisao !== 'peso' ? 'selected' : ''}>em partes iguais</option><option value="peso" ${f.divisao === 'peso' ? 'selected' : ''}>pelo peso no rateio (potro = 0,5)</option></select></div></div>
      <div data-d="geral">${field({ k: 'rateio', l: 'Ratear entre os animais presentes na data', t: 'select', opts: RATEIOS }, f.rateio || 'Todos os animais')}</div>
    </div>
    <div class="row" style="margin-top:16px;justify-content:flex-end"><button type="button" class="sec" data-x>Cancelar</button><button type="submit">Salvar</button></div></form>`;
  document.body.appendChild(m);
  const $m = (q) => m.querySelector(q), destino = () => m.querySelector('input[name=lc_dest]:checked').value;
  const atualizar = () => {
    m.querySelectorAll('[data-d]').forEach(d => d.style.display = d.dataset.d === destino() ? '' : 'none');
    const ids = lerSeletorAnimais(m), v = Number($m('#f_valor').value) || 0, peso = $m('#lc_div').value === 'peso';
    $m('#lc_n').textContent = ids.length;
    const W = ids.reduce((t, i) => t + (peso ? (Number(animal(i)?.pesoRateio) || 1) : 1), 0);
    $m('#lc_parte').textContent = ids.length && v ? (peso ? `adulto: ${brl(v / W)} · potro: ${brl(v * 0.5 / W)}` : `${brl(v / ids.length)} para cada animal`) : '';
  };
  ligarSeletorAnimais(m, atualizar);
  m.querySelectorAll('input[name=lc_dest]').forEach(r => r.onchange = atualizar);
  $m('#f_valor').addEventListener('input', atualizar); $m('#lc_div').onchange = atualizar; atualizar();
  m.querySelectorAll('[data-x]').forEach(b => b.onclick = () => m.remove());
  m.querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    const o = { ...f };
    camposBase.forEach(c => { const el = $m('#f_' + c.k); o[c.k] = c.t === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value; });
    const d = destino();
    o.animalId = d === 'animal' ? $m('#f_animalId').value : '';
    o.animaisIds = d === 'grupo' ? lerSeletorAnimais(m) : [];
    o.divisao = d === 'grupo' ? $m('#lc_div').value : '';
    o.rateio = d === 'geral' ? $m('#f_rateio').value : '';
    if (d === 'animal' && !o.animalId) return avisar('Escolha o animal.');
    if (d === 'grupo' && !o.animaisIds.length) return avisar('Marque pelo menos um animal do grupo.');
    DB.upsert('financeiro', o); m.remove();
    if (state.view === 'financeiro' && ehReceitaCriacao(o)) { state.crTab = 'receitas'; avisar('Receita salva. Receitas que não são de pensão (cobertura, sêmen, prêmios...) ficam em Criação → Receitas da criação. Para aparecer aqui no Financeiro, use o centro de custo "Pensão".'); }
    if (state.view === 'criacao' && ehReceitaPensao(o)) avisar('Receita salva como receita de PENSÃO: ela aparece no Financeiro (manejo), não aqui.');
    render();
  };
};

// ---------- Ações do topo por módulo ----------
const ACOES = {
  animais: () => state.animalId ? '' : `<button onclick="editAnimal()">+ Novo animal</button>`,
  reproducao: () => `<button onclick="novoEvento(state.reproEgua || '')">+ Novo registro</button>`,
  sanidade: () => `<button class="sec" onclick="aplicacaoLote()">Aplicação em lote</button><button onclick="openForm('Novo registro sanitário',F_SAN,{data:today()},o=>DB.upsert('sanidade',o))">+ Novo registro</button>`,
  financeiro: () => `<button onclick="editarLancamento()">+ Novo lançamento</button>`,
  pensao: () => `<button class="sec" onclick="cobrarExtra()">Cobrar serviço extra</button><button onclick="gerarCobrancas()">Gerar cobranças de pensão do mês</button>`,
  criacao: () => state.crTab === 'acerto' ? '' : state.crTab === 'receitas' ? `<button onclick="editarLancamento(null,{tipo:'Receita',centro:'Reprodução'})">+ Nova receita da criação</button>` : (state.crTab || 'patrimonio') === 'patrimonio' || state.crTab === 'custos' ? '' : state.crTab === 'socios' ? `<button onclick="novoSocio(()=>{})">+ Novo sócio</button>` : `<button class="sec" onclick="editNegocio(null,'Venda')">+ Venda</button><button onclick="editNegocio(null,'Compra')">+ Compra</button>`,
  estoque: () => `<button onclick="openForm('Novo item',F_EST,{},o=>DB.upsert('estoque',o))">+ Novo item</button>`,
  relatorios: () => `<button onclick="exportarRelatorioPDF()">📄 Exportar PDF</button>`,
  usuarios: () => `<button onclick="openForm('Novo usuário',F_USU,{perfil:'Funcionário',ativo:'Sim'},o=>DB.upsert('usuarios',o))">+ Novo usuário</button>`,
};

function render() {
  if (state.view === 'negocios' || state.view === 'custos') state.view = 'criacao';
  // preparações únicas: histórico reprodutivo e protocolos de sanidade
  if (typeof migrarRepro === 'function') migrarRepro();
  if (typeof garantirProtocolos === 'function') garantirProtocolos();
  garantirParcelas();
  if (!pode(state.view)) state.view = 'dashboard';
  const u = usuarioAtual();
  $('#nav').innerHTML = MODULOS.filter(([k]) => pode(k)).map(([k, l]) => `<a href="#${k}" class="${state.view === k ? 'on' : ''}" onclick="state.reproEgua=null;if(location.hash==='#${k}'){state.animalId=null;render()}">${l}</a>`).join('');
  $('#user').innerHTML = `<label style="color:#bfae9c">Usuário conectado</label><select onchange="DB.data.config.usuarioAtual=this.value;DB.save();render()">${DB.list('usuarios').filter(x => x.ativo !== 'Não').map(x => `<option value="${x.id}" ${x.id === u.id ? 'selected' : ''}>${esc(x.nome)} (${esc(x.perfil)})</option>`).join('')}</select>`;
  $('#harasNome').textContent = DB.data.config.haras;
  $('#title').textContent = MODULOS.find(m => m[0] === state.view)[1];
  $('#actions').innerHTML = (ACOES[state.view] || (() => ''))();
  const foco = document.activeElement && document.activeElement.id && $('#content').contains(document.activeElement) ? { id: document.activeElement.id, ini: document.activeElement.selectionStart, fim: document.activeElement.selectionEnd } : null;
  $('#content').innerHTML = V[state.view]();
  if (foco) { const el = document.getElementById(foco.id); if (el) { el.focus(); try { el.setSelectionRange(foco.ini, foco.fim); } catch (e) { /* campo sem cursor */ } } }
  if (typeof atualizarSino === 'function') atualizarSino();
  $('.side').classList.remove('open');
}
window.addEventListener('hashchange', () => { state.view = location.hash.slice(1) || 'dashboard'; state.animalId = null; state.filtro = ''; render(); });
state.view = location.hash.slice(1) || 'dashboard';
// primeira tela só depois de carregar todos os módulos (reprodução, anexos, nuvem...)
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render); else render();
