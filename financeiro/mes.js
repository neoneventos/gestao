function listaMes(base, mes, ev) {
    if (!mes) return [];
    const nomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const alvo = nomes.indexOf(mes) + 1;
    const m = new Map();
    for (const r of base) {
      if (ev && r.evento !== ev) continue;
      if (Number(String(r.data).slice(5, 7)) !== alvo) continue;
      const o = m.get(r.evento) || {evento: r.evento, receita: 0, despesa: 0, eds: new Set()};
      o.eds.add(r.edicao);
      if (r.tipo === 'Receita') o.receita += Number(r.valor_liquido) || 0;
      if (r.tipo === 'Despesa') o.despesa += Number(r.valor_liquido) || 0;
      m.set(r.evento, o);
    }
    const r2 = (x) => Math.round(x * 100) / 100;
    return [...m.values()].map((o) => ({evento: o.evento, edicoes: o.eds.size, receita: r2(o.receita), despesa: r2(o.despesa), resultado: r2(o.receita - o.despesa)}))
      .sort((a, b) => b.resultado - a.resultado);
}

dash.draw('mes_lista', (el) => {
  const {brl0} = window.NX;
  const mes = dash.params().mes || '';
  const b0 = dash.data('base');
  if (!mes || b0.status !== 'ok') { el.replaceChildren(); return; }
  const d = {data: listaMes(b0.data, mes, dash.params().evento || '')};
  const EXT = {Jan: 'Janeiro', Fev: 'Fevereiro', Mar: 'Março', Abr: 'Abril', Mai: 'Maio', Jun: 'Junho', Jul: 'Julho', Ago: 'Agosto', Set: 'Setembro', Out: 'Outubro', Nov: 'Novembro', Dez: 'Dezembro'};
  const sinal = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + brl0(Math.abs(v));
  const tot = d.data.reduce((a, r) => a + r.resultado, 0);
  const h = document.createElement('div'); h.className = 'nx-ml-h';
  const t = document.createElement('b'); t.textContent = EXT[mes] || mes;
  const tv = document.createElement('span'); tv.className = tot < 0 ? 'neg' : 'pos'; tv.textContent = d.data.length ? sinal(tot) : '';
  const x = document.createElement('button'); x.type = 'button'; x.className = 'nx-x'; x.setAttribute('aria-label', 'Fechar'); x.textContent = '×';
  x.addEventListener('click', () => dash.setParams({mes: null}));
  h.append(t, tv, x);
  if (!d.data.length) {
    const p = document.createElement('p'); p.className = 'nx-vazio'; p.textContent = 'Nenhum evento neste mês.';
    el.replaceChildren(h, p); return;
  }
  const ul = document.createElement('ul');
  ul.append(...d.data.map((r) => {
    const li = document.createElement('li');
    const b = document.createElement('button'); b.type = 'button'; b.title = 'Filtrar a tela por ' + r.evento;
    const n = document.createElement('span'); n.textContent = r.evento + (r.edicoes > 1 ? ' (' + r.edicoes + ' edições)' : '');
    const v = document.createElement('em'); v.className = r.resultado < 0 ? 'neg' : 'pos'; v.textContent = sinal(r.resultado);
    b.append(n, v);
    b.addEventListener('click', () => dash.setParams({evento: dash.params().evento === r.evento ? null : r.evento}));
    li.appendChild(b); return li;
  }));
  el.replaceChildren(h, ul);
});
