dash.loader('lancamentos', {
  description: 'Lê o arquivo gerado pelo GitHub a partir da aba "Base Lançamentos" da planilha (só leitura).',
  fn: ({answer}) => {
    const d = typeof answer === 'string' ? JSON.parse(answer) : answer;
    return {columns: ['linha', 'evento', 'edicao', 'data', 'tipo', 'categoria', 'descricao', 'quantidade', 'valor_unitario', 'valor_bruto', 'forma_pagamento', 'status', 'taxa', 'valor_taxa', 'valor_liquido', 'receita_concedida', 'observacoes'],
      rows: d.rows || [], meta: {gerado_em: d.gerado_em}};
  },
});

dash.calc('base', {
  title: 'Lançamentos padronizados',
  description: 'Os lançamentos da planilha com nomes unificados só para a leitura do painel: grafias do mesmo evento, categorias de foto/vídeo, Status (Pago/Pendente) separado da forma de pagamento. Os valores são os da planilha.',
  inputs: ['lancamentos'],
  fn: (lancamentos) => {
    const cont = new Map();
    for (const r of lancamentos) {
      const k = String(r.evento || '').trim().toLowerCase();
      if (!cont.has(k)) cont.set(k, new Map());
      const m = cont.get(k); m.set(r.evento, (m.get(r.evento) || 0) + 1);
    }
    const nomeEvento = new Map();
    for (const [k, m] of cont) nomeEvento.set(k, [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]);
    const CAT = {'foto/ vídeo': 'Foto e Vídeo', 'foto/vídeo': 'Foto e Vídeo', 'foto': 'Foto e Vídeo', 'video': 'Foto e Vídeo', 'vídeo': 'Foto e Vídeo',
      'filmagem': 'Foto e Vídeo', 'foto/entrevista': 'Foto e Vídeo', 'cenográfia': 'Cenografia'};
    return lancamentos.map((r) => {
      const fp = String(r.forma_pagamento || '').trim();
      const up = fp.toUpperCase();
      const ob = String(r.observacoes || '').trim().toUpperCase();
      const sc = String(r.status || '').trim().toUpperCase();
      const status = sc === 'PENDENTE' ? 'Pendente' : (sc === 'PAGO' ? 'Pago'
        : ((up === 'PENDENTE' || ob === 'PENDENTE') ? 'Pendente' : ((up === 'PAGO' || ob === 'PAGO') ? 'Pago' : '')));
      const cat = String(r.categoria || '').trim();
      return {
        linha: r.linha,
        evento: nomeEvento.get(String(r.evento || '').trim().toLowerCase()) || r.evento,
        edicao: String(r.edicao || '').trim() || 'Edição Única',
        data: r.data, tipo: String(r.tipo || '').trim(),
        categoria: CAT[cat.toLowerCase()] || cat,
        descricao: r.descricao,
        quantidade: Number(r.quantidade) || 0, valor_unitario: Number(r.valor_unitario) || 0, valor_bruto: Number(r.valor_bruto) || 0,
        forma_pagamento: (up === 'PAGO' || up === 'PENDENTE') ? '' : (up === 'MÁQUININHA' ? 'Maquininha' : fp),
        status,
        taxa: Number(r.taxa) || 0, valor_taxa: Number(r.valor_taxa) || 0,
        valor_liquido: Number(r.valor_liquido) || 0, receita_concedida: Number(r.receita_concedida) || 0,
        evento_original: r.evento, categoria_original: cat, forma_original: fp,
        observacoes: String(r.observacoes || ''),
      };
    });
  },
});

dash.calc('pontos', {
  title: 'Pontos de atenção na planilha',
  description: 'Lançamentos que parecem ter erro ou precisam de padronização, com a linha da aba Base Lançamentos e o ajuste sugerido. Nada é alterado no arquivo.',
  inputs: ['base'],
  fn: (base) => {
    const ev = (dash.params().evento || '');
    const brl = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',');
    const out = [];
    const add = (o) => out.push(Object.assign({id: 'p' + (out.length + 1)}, o));
    for (const r of base) {
      const esperado = Math.round(r.quantidade * r.valor_unitario * 100) / 100;
      if (Math.abs(esperado - r.valor_bruto) > 0.01) {
        add({linha: String(r.linha), evento: r.evento, descricao: r.descricao, nivel: 'Erro',
          problema: 'Valor Bruto ' + brl(r.valor_bruto) + ' não bate com Quantidade × Valor Unitário (' + brl(esperado) + ').',
          sugestao: 'Se o valor foi pago, deixar a fórmula calcular ' + brl(esperado) + '. Se não foi, zerar o Valor Unitário e anotar em Observações.'});
      }
      if (r.tipo === 'Receita' && r.forma_original === 'Isento' && r.taxa > 0) {
        add({linha: String(r.linha), evento: r.evento, descricao: r.descricao, nivel: 'Erro',
          problema: 'Lançamento Isento com taxa de ' + (r.taxa * 100).toFixed(1).replace('.', ',') + '%.',
          sugestao: 'Isento não tem taxa: apagar a Taxa %. Se ainda vai receber esse valor, trocar a forma para Pendente.'});
      }
      if (r.tipo === 'Receita' && r.forma_original === 'Isento' && /pendente/i.test(r.descricao)) {
        add({linha: String(r.linha), evento: r.evento, descricao: r.descricao, nivel: 'Atenção',
          problema: 'A descrição diz pendente, mas a forma está Isento, então o valor (' + brl(r.valor_bruto) + ') sai da receita e vai para Receita Concedida.',
          sugestao: 'Se é um valor a receber, usar Pendente na Forma de Pagamento.'});
      }
      if (r.tipo === 'Receita' && r.forma_original === 'Isento' && Math.abs((r.receita_concedida || 0) - r.valor_bruto) > 0.01) {
        add({linha: String(r.linha), evento: r.evento, descricao: r.descricao, nivel: 'Erro',
          problema: 'Receita Concedida (' + brl(r.receita_concedida) + ') diferente do Valor Bruto (' + brl(r.valor_bruto) + ') num lançamento Isento: a fórmula da célula parece ter sido substituída por um valor digitado.',
          sugestao: 'Copiar a fórmula da coluna Receita Concedida de uma linha vizinha para esta.'});
      }
      if (r.tipo === 'Receita' && /isent/i.test(r.descricao) && r.forma_original !== 'Isento' && r.valor_liquido > 0) {
        add({linha: String(r.linha), evento: r.evento, descricao: r.descricao, nivel: 'Erro',
          problema: 'A descrição diz isento, mas a Forma de Pagamento não está como Isento, então ' + brl(r.valor_liquido) + ' estão contando como receita.',
          sugestao: 'Colocar "Isento" na Forma de Pagamento (o valor vai para Receita Concedida).'});
      }
      if (/^ingresso/i.test(r.descricao) && r.categoria === 'Inscrição') {
        add({linha: String(r.linha), evento: r.evento, descricao: r.descricao, nivel: 'Atenção',
          problema: 'Descrição de ingresso lançada na categoria Inscrição.',
          sugestao: 'Trocar a Categoria para Ingresso.'});
      }
      if (!r.tipo || !['Receita', 'Despesa', 'Lead'].includes(r.tipo)) {
        add({linha: String(r.linha), evento: r.evento, descricao: r.descricao, nivel: 'Erro',
          problema: 'Tipo vazio ou fora da lista (' + (r.tipo || 'vazio') + '), então o valor não entra em nenhum total.',
          sugestao: 'Escolher Receita, Despesa ou Lead.'});
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.data || ''))) {
        add({linha: String(r.linha), evento: r.evento, descricao: r.descricao, nivel: 'Erro',
          problema: 'Data vazia ou em formato não reconhecido.', sugestao: 'Preencher a data do evento.'});
      }
    }
    const grupo = (chave, filtro) => {
      const m = new Map();
      for (const r of base) { if (!filtro(r)) continue; const k = chave(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
      return m;
    };
    const linhasTxt = (rs) => rs.length <= 4 ? rs.map((r) => r.linha).join(', ') : rs.length + ' linhas (' + rs[0].linha + ' a ' + rs[rs.length - 1].linha + ')';
    for (const [k, rs] of grupo((r) => r.evento_original + '→' + r.evento, (r) => r.evento_original !== r.evento)) {
      add({linha: linhasTxt(rs), evento: rs[0].evento, descricao: '—', nivel: 'Padronização',
        problema: 'Evento escrito "' + rs[0].evento_original + '" em vez de "' + rs[0].evento + '".',
        sugestao: 'Usar sempre "' + rs[0].evento + '" (o painel já soma os dois juntos).'});
    }
    for (const [k, rs] of grupo((r) => r.categoria_original, (r) => r.categoria_original !== r.categoria)) {
      const evs = [...new Set(rs.map((r) => r.evento))];
      add({linha: linhasTxt(rs), evento: evs.length === 1 ? evs[0] : 'Vários', descricao: '—', nivel: 'Padronização',
        problema: 'Categoria "' + k + '" (o painel agrupa como "' + rs[0].categoria + '").',
        sugestao: 'Padronizar a categoria para "' + rs[0].categoria + '" na planilha.'});
    }
    const chave = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/s$/, '');
    const porChave = new Map();
    for (const r of base) {
      if (!r.categoria) continue;
      const k = chave(r.categoria);
      if (!porChave.has(k)) porChave.set(k, new Map());
      const m = porChave.get(k); if (!m.has(r.categoria)) m.set(r.categoria, []); m.get(r.categoria).push(r);
    }
    for (const [k, m] of porChave) {
      if (m.size < 2) continue;
      const nomes = [...m.entries()].sort((a, b) => b[1].length - a[1].length);
      for (const [nome, rs] of nomes.slice(1)) {
        const evs = [...new Set(rs.map((r) => r.evento))];
        add({linha: linhasTxt(rs), evento: evs.length === 1 ? evs[0] : 'Vários', descricao: rs.length === 1 ? rs[0].descricao : '—', nivel: 'Padronização',
          problema: 'Categoria "' + nome + '" escrita diferente de "' + nomes[0][0] + '", então aparece separada nos gráficos.',
          sugestao: 'Trocar para "' + nomes[0][0] + '".'});
      }
    }
    const st = base.filter((r) => ['PAGO', 'PENDENTE'].includes(String(r.forma_original || '').toUpperCase()));
    if (st.length) {
      const evs = [...new Set(st.map((r) => r.evento))];
      add({linha: linhasTxt(st), evento: evs.length === 1 ? evs[0] : 'Vários', descricao: '—', nivel: 'Padronização',
        problema: 'Forma de Pagamento usada para marcar PAGO ou Pendente em ' + st.length + ' linhas, então não dá para saber como foi pago.',
        sugestao: 'Passar o PAGO / Pendente para a coluna Status e deixar a Forma só para Pix, Débito, Cartão etc.'});
    }
    for (const [k, rs] of grupo((r) => r.evento, () => true)) {
      const rec = rs.filter((r) => r.tipo === 'Receita').reduce((a, r) => a + r.valor_liquido + r.receita_concedida, 0);
      const des = rs.filter((r) => r.tipo === 'Despesa').reduce((a, r) => a + r.valor_liquido, 0);
      const semCobranca = rs.some((r) => /sem cobran|sem receita|gratuit/i.test(r.observacoes || ''));
      if (rec === 0 && des > 0 && !semCobranca) {
        add({linha: '—', evento: k, descricao: '—', nivel: 'Atenção',
          problema: 'Evento com ' + brl(des) + ' de despesas e nenhuma receita lançada.',
          sugestao: 'Confirmar se houve receita (inscrições, contrato, ingressos) e lançar; se o evento foi uma ação sem cobrança, anotar em Observações.'});
      }
    }
    for (const [k, rs] of grupo((r) => r.evento + ' · ' + r.edicao, () => true)) {
      const ms = [...new Set(rs.map((r) => String(r.data).slice(0, 7)))];
      if (ms.length > 1) {
        add({linha: linhasTxt(rs), evento: rs[0].evento, descricao: rs[0].edicao, nivel: 'Atenção',
          problema: 'A mesma edição tem datas em ' + ms.length + ' meses diferentes, então ela aparece dividida no gráfico mensal.',
          sugestao: 'Usar a data do evento em todas as linhas da edição (a data do gasto pode ir em Observações).'});
      }
    }
    const ordem = {'Erro': 0, 'Atenção': 1, 'Padronização': 2};
    return out.filter((o) => !ev || o.evento === ev || o.evento === 'Vários')
      .sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
  },
});

dash.calc('kpis', {
  title: 'Indicadores do evento selecionado',
  description: 'Somas dos lançamentos do evento escolhido (ou de todos).',
  inputs: ['base'],
  fn: (base) => {
    const ev = (dash.params().evento || '');
    const rows = base.filter((r) => !ev || r.evento === ev);
    const sum = (f, k) => rows.filter(f).reduce((a, r) => a + (Number(r[k]) || 0), 0);
    const r2 = (x) => Math.round(x * 100) / 100;
    const receita = sum((r) => r.tipo === 'Receita', 'valor_liquido');
    const despesa = sum((r) => r.tipo === 'Despesa', 'valor_liquido');
    const resultado = receita - despesa;
    return [{
      receita: r2(receita), despesa: r2(despesa), resultado: r2(resultado),
      margem_pct: receita > 0 ? Math.round(resultado / receita * 1000) / 10 : 0,
      roi_pct: despesa > 0 ? Math.round(resultado / despesa * 1000) / 10 : 0,
      concedida: r2(sum((r) => r.tipo === 'Receita', 'receita_concedida')),
      a_receber: r2(sum((r) => r.tipo === 'Receita' && r.status === 'Pendente', 'valor_liquido')),
      a_pagar: r2(sum((r) => r.tipo === 'Despesa' && r.status === 'Pendente', 'valor_liquido')),
      taxas: r2(sum((r) => r.tipo === 'Receita' && r.forma_original !== 'Isento', 'valor_taxa')),
      leads: rows.filter((r) => r.tipo === 'Lead').length,
    }];
  },
});

dash.calc('por_evento', {
  title: 'Resultado por evento',
  description: 'Receita líquida, despesas e resultado de cada evento no ano, do maior resultado ao menor.',
  inputs: ['base'],
  fn: (base) => {
    const m = new Map();
    for (const r of base) {
      const o = m.get(r.evento) || {evento: r.evento, receita: 0, despesa: 0};
      if (r.tipo === 'Receita') o.receita += Number(r.valor_liquido) || 0;
      if (r.tipo === 'Despesa') o.despesa += Number(r.valor_liquido) || 0;
      m.set(r.evento, o);
    }
    const r2 = (x) => Math.round(x * 100) / 100;
    return [...m.values()].map((o) => ({evento: o.evento, receita: r2(o.receita), despesa: r2(o.despesa), resultado: r2(o.receita - o.despesa),
      margem_pct: o.receita > 0 ? Math.round((o.receita - o.despesa) / o.receita * 1000) / 10 : null}))
      .sort((a, b) => b.resultado - a.resultado);
  },
});

dash.calc('por_edicao', {
  title: 'Resultado por edição',
  description: 'Cada edição (evento + edição) com receita, despesa, resultado e margem, em ordem de data.',
  inputs: ['base'],
  fn: (base) => {
    const ev = (dash.params().evento || '');
    const m = new Map();
    for (const r of base) {
      if (ev && r.evento !== ev) continue;
      const k = r.evento + ' · ' + r.edicao;
      const o = m.get(k) || {chave: k, evento: r.evento, edicao: r.edicao, data: r.data, receita: 0, despesa: 0, concedida: 0};
      if (r.data < o.data) o.data = r.data;
      if (r.tipo === 'Receita') { o.receita += Number(r.valor_liquido) || 0; o.concedida += Number(r.receita_concedida) || 0; }
      if (r.tipo === 'Despesa') o.despesa += Number(r.valor_liquido) || 0;
      m.set(k, o);
    }
    const r2 = (x) => Math.round(x * 100) / 100;
    return [...m.values()].sort((a, b) => String(a.data).localeCompare(String(b.data)) || a.chave.localeCompare(b.chave)).map((o) => ({
      chave: o.chave, evento: o.evento, edicao: o.edicao, data: o.data,
      receita: r2(o.receita), despesa: r2(o.despesa), resultado: r2(o.receita - o.despesa),
      margem_pct: o.receita > 0 ? Math.round((o.receita - o.despesa) / o.receita * 1000) / 10 : null,
      concedida: r2(o.concedida),
    }));
  },
});

dash.calc('mensal', {
  title: 'Receita e despesa por mês',
  description: 'Somas por mês da data do evento, do evento escolhido (ou de todos).',
  inputs: ['base'],
  fn: (base) => {
    const ev = (dash.params().evento || '');
    const nomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const out = nomes.map((mes) => ({mes, receita: 0, despesa: 0}));
    for (const r of base) {
      if (ev && r.evento !== ev) continue;
      const i = Number(String(r.data).slice(5, 7)) - 1;
      if (!(i >= 0 && i < 12)) continue;
      if (r.tipo === 'Receita') out[i].receita += Number(r.valor_liquido) || 0;
      if (r.tipo === 'Despesa') out[i].despesa += Number(r.valor_liquido) || 0;
    }
    const r2 = (x) => Math.round(x * 100) / 100;
    return out.map((o) => ({mes: o.mes, receita: r2(o.receita), despesa: r2(o.despesa)}));
  },
});

dash.calc('categorias', {
  title: 'Despesas por categoria',
  description: 'Total, número de lançamentos e fatia de cada categoria de despesa do evento escolhido.',
  inputs: ['base'],
  fn: (base) => {
    const ev = (dash.params().evento || '');
    const m = new Map(); let tot = 0;
    for (const r of base) {
      if (r.tipo !== 'Despesa' || (ev && r.evento !== ev)) continue;
      const o = m.get(r.categoria) || {categoria: r.categoria, valor: 0, lancamentos: 0};
      o.valor += Number(r.valor_liquido) || 0; o.lancamentos += 1; tot += Number(r.valor_liquido) || 0;
      m.set(r.categoria, o);
    }
    return [...m.values()].filter((o) => o.valor > 0).sort((a, b) => b.valor - a.valor).map((o) => ({
      categoria: o.categoria, valor: Math.round(o.valor * 100) / 100, lancamentos: o.lancamentos,
      pct: tot > 0 ? Math.round(o.valor / tot * 1000) / 10 : 0,
    }));
  },
});

dash.calc('receita_cat', {
  title: 'Composição da receita',
  description: 'Receita líquida por categoria e receita concedida (isenções/cortesias) do evento escolhido.',
  inputs: ['base'],
  fn: (base) => {
    const ev = (dash.params().evento || '');
    const m = new Map(); let conc = 0;
    for (const r of base) {
      if (r.tipo !== 'Receita' || (ev && r.evento !== ev)) continue;
      m.set(r.categoria, (m.get(r.categoria) || 0) + (Number(r.valor_liquido) || 0));
      conc += Number(r.receita_concedida) || 0;
    }
    const rows = [...m.entries()].map(([categoria, v]) => ({categoria, valor: Math.round(v * 100) / 100, tipo: 'receita'}))
      .filter((o) => o.valor > 0).sort((a, b) => b.valor - a.valor);
    if (conc > 0) rows.push({categoria: 'Concedida (VIP/isenção)', valor: Math.round(conc * 100) / 100, tipo: 'concedida'});
    return rows;
  },
});

dash.calc('pendencias', {
  title: 'Pendências (a receber e a pagar)',
  description: 'Lançamentos com Status Pendente, do evento escolhido (ou de todos): receitas a receber e despesas a pagar, com a linha da planilha.',
  inputs: ['base'],
  fn: (base) => {
    const ev = (dash.params().evento || '');
    return base
      .filter((r) => r.status === 'Pendente' && (r.tipo === 'Receita' || r.tipo === 'Despesa') && (!ev || r.evento === ev))
      .map((r) => ({
        id: 'l' + r.linha,
        tipo: r.tipo === 'Receita' ? 'receber' : 'pagar',
        linha: r.linha, evento: r.evento, edicao: r.edicao, data: r.data, descricao: r.descricao,
        valor: Math.round((Number(r.valor_liquido) || 0) * 100) / 100,
      }))
      .sort((a, b) => b.valor - a.valor);
  },
});

dash.calc('leads_lista', {
  title: 'Leads',
  description: 'Contatos lançados como Lead na planilha, do evento escolhido (ou de todos), com a linha da planilha.',
  inputs: ['base'],
  fn: (base) => {
    const ev = (dash.params().evento || '');
    return base
      .filter((r) => r.tipo === 'Lead' && (!ev || r.evento === ev))
      .map((r) => ({id: 'l' + r.linha, linha: r.linha, nome: r.descricao, evento: r.evento, edicao: r.edicao, data: r.data}))
      .sort((a, b) => String(b.data).localeCompare(String(a.data)) || a.linha - b.linha);
  },
});

window.NX = (() => {
  const loc = d3.formatLocale({decimal: ',', thousands: '.', grouping: [3], currency: ['R$ ', '']});
  const brl = loc.format('$,.2f'), brl0 = loc.format('$,.0f'), num = loc.format(',.0f'), pct1 = loc.format(',.1f');
  const short = (v) => { const a = Math.abs(v); return a >= 1000 ? (v < 0 ? '-' : '') + 'R$ ' + loc.format(',.0f')(a / 1000) + ' mil' : brl0(v); };
  const C = {rec: '#12936F', des: '#D7385E', navy: '#3B4170', mag: '#E4007C', cya: '#00A6C0', gry: '#9AA0B4'};
  const fmtDate = (s) => { const [y, m, d] = String(s).split('-'); return d ? d + '/' + m + '/' + y : String(s); };
  function tip(el) {
    let t = el.querySelector(':scope > .nx-tip');
    if (!t) { t = document.createElement('div'); t.className = 'nx-tip'; t.hidden = true; el.appendChild(t); }
    return {
      show(ev, lines) {
        t.replaceChildren(...lines.map(([k, v]) => { const d = document.createElement('div'); if (k) { const s = document.createElement('span'); s.textContent = k + ' '; d.appendChild(s); } else d.style.fontWeight = '600'; d.appendChild(document.createTextNode(v)); return d; }));
        t.hidden = false;
        const b = el.getBoundingClientRect();
        let x = ev.clientX - b.left + 12; const y = ev.clientY - b.top - 10;
        x = Math.max(0, Math.min(x, el.clientWidth - t.offsetWidth - 4));
        t.style.left = x + 'px'; t.style.top = Math.max(0, y) + 'px';
      },
      hide() { t.hidden = true; },
    };
  }
  function status(el, id) {
    const d = dash.data(id);
    if (d.status === 'ok') { el.classList.remove('dash-skeleton'); return d; }
    if (d.status === 'loading') { el.classList.add('dash-skeleton'); return null; }
    el.classList.remove('dash-skeleton');
    el.querySelectorAll('svg, p').forEach((s) => s.remove());
    if (d.status === 'error' || d.status === 'missing') { const p = document.createElement('p'); p.className = 'nx-err'; p.textContent = 'Não foi possível carregar os dados da planilha.'; el.prepend(p); }
    return null;
  }
  return {brl, brl0, num, pct1, short, C, fmtDate, tip, status};
})();
