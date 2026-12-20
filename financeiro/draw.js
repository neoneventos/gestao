const {brl, brl0, num, pct1, short, fmtDate, tip, status} = window.NX;
const SEL = () => dash.params().evento || '';
const setEv = (e) => dash.setParams({evento: e || null});

dash.onData(() => {
  document.querySelectorAll('#nx-clear').forEach((b) => { b.hidden = !SEL(); });
});
document.querySelectorAll('#nx-clear').forEach((b) => b.addEventListener('click', () => setEv(null)));
(() => {
  const abrir = (id) => {
    document.querySelectorAll('.nx-pend').forEach((p) => { p.hidden = !(id && p.id === id); });
    document.querySelectorAll('.nx-drill').forEach((b) => b.setAttribute('aria-expanded', b.dataset.alvo === id ? 'true' : 'false'));
  };
  document.querySelectorAll('.nx-drill').forEach((b) => b.addEventListener('click', () => {
    abrir(b.getAttribute('aria-expanded') === 'true' ? null : b.dataset.alvo);
  }));
  document.querySelectorAll('.nx-x').forEach((b) => b.addEventListener('click', () => abrir(null)));
})();

function desenhaPend(tb, tipo, vazio) {
  const d = dash.data('pendencias');
  if (d.status !== 'ok') { tb.replaceChildren(); return; }
  const rows = d.data.filter((r) => r.tipo === tipo);
  if (!rows.length) {
    const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 4; td.className = 'nx-vazio';
    td.textContent = vazio; tr.appendChild(td); tb.replaceChildren(tr); return;
  }
  tb.replaceChildren(...rows.map((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = r.id;
    const ev = document.createElement('td'); ev.textContent = r.evento;
    if (r.edicao && r.edicao !== 'Edição Única') { const s = document.createElement('span'); s.className = 'nx-ed'; s.textContent = ' · ' + r.edicao; ev.appendChild(s); }
    const de = document.createElement('td'); de.textContent = r.descricao;
    const li = document.createElement('td'); li.textContent = String(r.linha);
    const va = document.createElement('td'); va.textContent = brl(r.valor);
    tr.append(ev, de, li, va); return tr;
  }));
}
dash.draw('pend_receber', (tb) => desenhaPend(tb, 'receber', 'Nada pendente de receber.'));
dash.draw('pend_pagar', (tb) => desenhaPend(tb, 'pagar', 'Nada pendente de pagar.'));
dash.draw('leads_tab', (tb) => {
  const d = dash.data('leads_lista');
  if (d.status !== 'ok') { tb.replaceChildren(); return; }
  if (!d.data.length) {
    const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 4; td.className = 'nx-vazio';
    td.textContent = 'Nenhum lead lançado.'; tr.appendChild(td); tb.replaceChildren(tr); return;
  }
  tb.replaceChildren(...d.data.map((r) => {
    const tr = document.createElement('tr'); tr.dataset.key = r.id;
    const no = document.createElement('td'); no.textContent = r.nome;
    const ev = document.createElement('td'); ev.textContent = r.evento;
    if (r.edicao && r.edicao !== 'Edição Única') { const s = document.createElement('span'); s.className = 'nx-ed'; s.textContent = ' · ' + r.edicao; ev.appendChild(s); }
    const da = document.createElement('td'); da.textContent = fmtDate(r.data);
    const li = document.createElement('td'); li.textContent = String(r.linha);
    tr.append(no, ev, da, li); return tr;
  }));
});

document.querySelectorAll('.nx-ptlink').forEach((a) => a.addEventListener('click', () => document.querySelectorAll('#todos-pontos').forEach((x) => { x.open = true; })));

dash.draw('sel', (sel) => {
  const d = dash.data('por_evento');
  const evs = d.status === 'ok' ? d.data.map((r) => r.evento).sort((a, b) => a.localeCompare(b, 'pt-BR')) : [];
  sel.replaceChildren(new Option('Todos os eventos', ''), ...evs.map((e) => new Option(e, e)));
  sel.value = SEL();
  sel.onchange = () => setEv(sel.value);
});

dash.draw('escopo', (el) => { el.textContent = SEL() || 'Todos os eventos de 2026'; });

dash.draw('kpi', (el) => {
  const d = dash.data('kpis');
  if (d.status !== 'ok' || !d.data || !d.data[0]) {
    el.textContent = '—';
    el.classList.toggle('dash-skeleton', d.status === 'loading');
    return;
  }
  el.classList.remove('dash-skeleton');
  const f = el.dataset.field, v = d.data[0][f];
  if (f === 'margem_pct' || f === 'roi_pct') el.textContent = pct1(v) + '%';
  else if (f === 'leads') el.textContent = num(v);
  else el.textContent = brl(v);
  el.classList.toggle('neg', (f === 'resultado' || f === 'margem_pct' || f === 'roi_pct') && v < 0);
});

dash.draw('pill', (el) => {
  const d = dash.data('kpis');
  if (d.status !== 'ok' || !d.data || !d.data[0]) { el.replaceChildren(); return; }
  const v = d.data[0].resultado;
  const s = document.createElement('span');
  s.className = 'nx-pill ' + (v >= 0 ? 'pos' : 'neg');
  s.textContent = v >= 0 ? 'Lucro' : 'Prejuízo';
  el.replaceChildren(s);
});

dash.draw('npontos', (el) => {
  const d = dash.data('pontos');
  if (d.status !== 'ok') { el.textContent = '—'; return; }
  const n = d.data.length;
  el.textContent = n === 0 ? '✓ Planilha sem pontos de atenção' : '⚠ ' + n + (n === 1 ? ' ponto de atenção' : ' pontos de atenção') + ' na planilha';
});

dash.draw('evtable', (tb) => {
  const d = dash.data('por_evento');
  if (d.status !== 'ok') { tb.replaceChildren(); return; }
  const sel = SEL();
  const max = d3.max(d.data, (r) => Math.abs(r.resultado)) || 1;
  const trs = d.data.map((r) => {
    const tr = document.createElement('tr');
    tr.dataset.key = r.evento;
    if (sel) tr.className = r.evento === sel ? 'sel' : 'dim';
    const td = (t, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; if (t != null) c.textContent = t; tr.appendChild(c); return c; };
    td(r.evento).title = r.evento;
    td(brl0(r.receita), 'c-rd');
    td(brl0(r.despesa), 'c-rd');
    const cell = td(null);
    const wrap = document.createElement('div'); wrap.className = 'nx-res';
    const bar = document.createElement('i');
    bar.style.width = Math.max(2, Math.round(Math.abs(r.resultado) / max * 56)) + 'px';
    bar.style.background = r.resultado >= 0 ? 'var(--rec)' : 'var(--des)';
    const val = document.createElement('span'); val.textContent = brl0(r.resultado); val.className = r.resultado < 0 ? 'neg' : '';
    wrap.append(bar, val); cell.appendChild(wrap);
    td(r.margem_pct == null ? '—' : pct1(r.margem_pct) + '%', r.margem_pct == null ? '' : (r.margem_pct < 0 ? 'neg' : ''));
    tr.addEventListener('click', () => setEv(sel === r.evento ? null : r.evento));
    return tr;
  });
  tb.replaceChildren(...trs);
});

dash.draw('catbars', (el) => {
  const d = status(el, 'categorias'); if (!d) return;
  const rows = d.data, rowH = 22, W = Math.max(240, el.clientWidth);
  el.querySelectorAll('svg, p').forEach((s) => s.remove());
  if (!rows.length) { const p = document.createElement('p'); p.className = 'nx-empty'; p.textContent = 'Nenhuma despesa lançada para este evento.'; el.prepend(p); return; }
  const H = rows.length * rowH + 4;
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img')
    .attr('aria-label', 'Barras de despesa por categoria, da maior para a menor');
  el.prepend(svg.node());
  const lab = (r) => brl0(r.valor) + ' · ' + pct1(r.pct) + '%';
  const probe = svg.append('text');
  const nameW = Math.min(W * 0.38, d3.max(rows, (r) => { probe.text(r.categoria); return probe.node().getComputedTextLength(); }) + 8);
  const valW = d3.max(rows, (r) => { probe.text(lab(r)); return probe.node().getComputedTextLength(); }) + 6;
  probe.remove();
  const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.valor)]).range([nameW, Math.max(nameW + 20, W - valW)]);
  const t = tip(el);
  const g = svg.selectAll('g').data(rows).join('g').attr('transform', (r, i) => `translate(0,${i * rowH + 2})`);
  g.append('text').attr('y', rowH / 2 - 1).attr('dy', '0.32em').text((r) => r.categoria).style('fill', 'var(--color-fg)');
  g.append('rect').attr('x', nameW).attr('width', (r) => Math.max(1, x(r.valor) - nameW)).attr('y', 4).attr('height', rowH - 10).attr('rx', 2).style('fill', 'var(--mag)');
  g.append('text').attr('class', 'lbl').attr('x', (r) => x(r.valor) + 4).attr('y', rowH / 2 - 1).attr('dy', '0.32em').text(lab);
  g.append('rect').attr('width', W).attr('height', rowH).style('fill', 'transparent')
    .on('pointermove', (e, r) => t.show(e, [['', r.categoria], ['Total', brl(r.valor)], ['Fatia', pct1(r.pct) + '%'], ['Lançamentos', String(r.lancamentos)]]))
    .on('pointerleave', () => t.hide());
});

const RCOL = (r, i) => r.tipo === 'concedida' ? 'var(--gry)' : ['var(--cya)', 'var(--rec)', 'var(--nav)', 'var(--mag)'][i % 4];

dash.draw('recbar', (el) => {
  const d = dash.data('receita_cat');
  if (d.status !== 'ok') { el.replaceChildren(); return; }
  const tot = d3.sum(d.data, (r) => r.valor) || 1;
  el.replaceChildren(...d.data.map((r, i) => {
    const s = document.createElement('span');
    s.style.width = (r.valor / tot * 100) + '%'; s.style.background = RCOL(r, i);
    return s;
  }));
});

dash.draw('recleg', (el) => {
  const d = dash.data('receita_cat');
  if (d.status !== 'ok') { el.replaceChildren(); return; }
  if (!d.data.length) { const p = document.createElement('p'); p.className = 'nx-empty'; p.textContent = 'Sem receitas lançadas para este evento.'; el.replaceChildren(p); return; }
  const tot = d3.sum(d.data, (r) => r.valor) || 1;
  el.replaceChildren(...d.data.map((r, i) => {
    const row = document.createElement('div');
    const a = document.createElement('span'); const sw = document.createElement('i'); sw.style.background = RCOL(r, i);
    a.append(sw, document.createTextNode(r.categoria));
    const right = document.createElement('span');
    const b = document.createElement('b'); b.textContent = brl(r.valor);
    const em = document.createElement('em'); em.textContent = pct1(r.valor / tot * 100) + '%';
    right.append(b, em); row.append(a, right); return row;
  }));
});

dash.draw('mensal', (el) => {
  const d = status(el, 'mensal'); if (!d) return;
  const rows = d.data, W = Math.max(240, el.clientWidth), H = 95, m = {t: 4, r: 4, b: 16, l: 8};
  el.querySelectorAll('svg, p').forEach((s) => s.remove());
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img')
    .attr('aria-label', 'Colunas de receita líquida e despesas por mês');
  el.prepend(svg.node());
  const max = d3.max(rows, (r) => Math.max(r.receita, r.despesa)) || 1;
  const y = d3.scaleLinear().domain([0, max]).nice(3).range([H - m.b, m.t]);
  const ticks = y.ticks(3);
  const probe = svg.append('text');
  m.l = d3.max(ticks, (t) => { probe.text(short(t)); return probe.node().getComputedTextLength(); }) + 8;
  probe.remove();
  const x = d3.scaleBand().domain(rows.map((r) => r.mes)).range([m.l, W - m.r]).padding(0.2);
  const x2 = d3.scaleBand().domain(['receita', 'despesa']).range([0, x.bandwidth()]).padding(0.06);
  svg.append('g').attr('class', 'grid').selectAll('line').data(ticks).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', (t) => y(t)).attr('y2', (t) => y(t));
  svg.append('g').selectAll('text').data(ticks).join('text').attr('x', m.l - 5).attr('y', (t) => y(t)).attr('dy', '0.32em').attr('text-anchor', 'end').text((t) => short(t));
  svg.append('g').selectAll('text').data(rows).join('text').attr('x', (r) => x(r.mes) + x.bandwidth() / 2).attr('y', H - 5).attr('text-anchor', 'middle').text((r) => W < 380 ? r.mes.slice(0, 1) : r.mes);
  const t = tip(el);
  const g = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (r) => `translate(${x(r.mes)},0)`);
  g.selectAll('rect.b').data((r) => [{k: 'receita', v: r.receita}, {k: 'despesa', v: r.despesa}]).join('rect').attr('class', 'b')
    .attr('x', (o) => x2(o.k)).attr('width', x2.bandwidth()).attr('y', (o) => y(o.v)).attr('height', (o) => Math.max(0, y(0) - y(o.v)))
    .attr('rx', 1.5).style('fill', (o) => o.k === 'receita' ? 'var(--rec)' : 'var(--des)');
  const mSel = dash.params().mes || '';
  if (mSel) g.style('opacity', (r) => r.mes === mSel ? 1 : 0.35);
  g.append('rect').attr('class', 'hit').attr('width', x.bandwidth()).attr('y', m.t).attr('height', H - m.b - m.t).style('fill', 'transparent')
    .on('click', (e, r) => { t.hide(); dash.setParams({mes: (dash.params().mes || '') === r.mes ? null : r.mes}); })
    .on('pointermove', (e, r) => t.show(e, [['', r.mes], ['Receita', brl(r.receita)], ['Despesas', brl(r.despesa)], ['Resultado', brl(r.receita - r.despesa)], ['', 'Clique para ver os eventos']]))
    .on('pointerleave', () => t.hide());
});

const NIVEL = {'Erro': 'neg', 'Atenção': 'warn', 'Padronização': 'info'};

dash.draw('ptsum', (el) => {
  const d = dash.data('pontos');
  if (d.status !== 'ok') { el.replaceChildren(); return; }
  if (!d.data.length) { const s = document.createElement('span'); s.className = 'nx-pill pos'; s.textContent = 'Nada fora do padrão'; el.replaceChildren(s); return; }
  const cont = d3.rollup(d.data, (v) => v.length, (r) => r.nivel);
  el.replaceChildren(...['Erro', 'Atenção', 'Padronização'].filter((k) => cont.get(k)).map((k) => {
    const s = document.createElement('span'); s.className = 'nx-pill ' + NIVEL[k];
    const n = cont.get(k);
    s.textContent = n + ' ' + (k === 'Erro' ? (n === 1 ? 'erro' : 'erros') : (k === 'Atenção' ? 'de atenção' : 'de padronização'));
    return s;
  }));
});

dash.draw('ptstable', (tb) => {
  const d = dash.data('pontos');
  if (d.status !== 'ok') { tb.replaceChildren(); return; }
  tb.replaceChildren(...d.data.map((r) => {
    const tr = document.createElement('tr');
    const t0 = document.createElement('td'); const pill = document.createElement('span');
    pill.className = 'nx-pill ' + (NIVEL[r.nivel] || 'info'); pill.textContent = r.nivel; t0.appendChild(pill); tr.appendChild(t0);
    [r.linha, r.evento, r.descricao, r.problema, r.sugestao].forEach((v) => { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); });
    return tr;
  }));
});

dash.draw('edtable', (tb) => {
  const d = dash.data('por_edicao');
  if (d.status !== 'ok') { tb.replaceChildren(); return; }
  tb.replaceChildren(...d.data.map((r) => {
    const tr = document.createElement('tr');
    const vals = [r.evento, r.edicao, fmtDate(r.data), brl(r.receita), brl(r.despesa), brl(r.resultado), r.margem_pct == null ? '—' : pct1(r.margem_pct) + '%', brl(r.concedida)];
    vals.forEach((v, i) => { const td = document.createElement('td'); td.textContent = v; if ((i === 5 || i === 6) && r.resultado < 0) td.className = 'neg'; tr.appendChild(td); });
    return tr;
  }));
});
