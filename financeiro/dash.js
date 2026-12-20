// Motor mínimo do painel: carrega os dados gerados pelo GitHub, roda os cálculos
// (calc.js) e redesenha a tela (draw.js, mes.js) sempre que um filtro muda.
(() => {
  const loaders = new Map(), calcs = [], draws = new Map(), ouvintes = [];
  const fontes = new Map(); // id -> {status, data, message, meta}
  let cache = new Map();
  let params = {};

  try {
    const q = new URLSearchParams(location.search);
    for (const k of ['evento', 'mes']) if (q.get(k)) params[k] = q.get(k);
  } catch (e) { /* sem filtros na URL */ }

  function salvaURL() {
    try {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
      const s = q.toString();
      history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
    } catch (e) { /* ignora */ }
  }

  function calcula(id) {
    if (cache.has(id)) return cache.get(id);
    if (fontes.has(id)) return fontes.get(id);
    const c = calcs.find((x) => x.id === id);
    if (!c) return {status: 'missing', data: [], message: 'Fonte desconhecida: ' + id};
    const ins = c.inputs.map(calcula);
    const ruim = ins.find((d) => d.status !== 'ok');
    let res;
    if (ruim) res = {status: ruim.status, data: null, message: ruim.message};
    else {
      try { res = {status: 'ok', data: c.fn(...ins.map((d) => d.data))}; }
      catch (e) { console.error(e); res = {status: 'error', data: null, message: String(e && e.message || e)}; }
    }
    cache.set(id, res);
    return res;
  }

  let agendado = false;
  function redesenha() {
    if (agendado) return;
    agendado = true;
    requestAnimationFrame(() => {
      agendado = false;
      cache = new Map();
      for (const [nome, fn] of draws) {
        document.querySelectorAll('[data-draw="' + nome + '"]').forEach((el) => {
          try { fn(el); } catch (e) { console.error('Desenho ' + nome, e); }
        });
      }
      for (const fn of ouvintes) { try { fn(); } catch (e) { console.error(e); } }
    });
  }

  window.dash = {
    loader(id, o) { loaders.set(id, o); },
    calc(id, o) { calcs.push({id, inputs: o.inputs || [], fn: o.fn}); },
    draw(nome, fn) { draws.set(nome, fn); redesenha(); },
    data(id) { return calcula(id); },
    onData(fn) { ouvintes.push(fn); try { fn(); } catch (e) { console.error(e); } },
    params() { return Object.assign({}, params); },
    setParams(o) {
      for (const [k, v] of Object.entries(o)) { if (v == null || v === '') delete params[k]; else params[k] = v; }
      salvaURL(); redesenha();
    },
    resetParams() { params = {}; salvaURL(); redesenha(); },
    refresh() { carrega(false); },
    colors: ['#12936F', '#D7385E', '#3B4170', '#E4007C', '#00A6C0', '#E39B17'],
  };

  let ultimoISO = null, carregando = false;

  // primeira = true só na abertura (mostra o carregamento); depois troca os dados sem piscar a tela
  async function carrega(primeira) {
    if (carregando) return null;
    carregando = true;
    if (primeira) { fontes.set('lancamentos', {status: 'loading', data: []}); redesenha(); }
    let mudou = null;
    try {
      // ?t= evita receber do cache uma cópia antiga do arquivo
      // Dados lidos do Firebase com o login do Gestão Neon (só quem tem Financeiro consegue ler)
      const answer = await window.lerFinanceiroNeon();
      const out = loaders.get('lancamentos').fn({answer, items: []});
      const iso = out.meta && out.meta.gerado_em;
      mudou = iso !== ultimoISO;
      ultimoISO = iso;
      fontes.set('lancamentos', {status: 'ok', data: out.rows, meta: out.meta});
      mostraAtualizacao();
    } catch (e) {
      console.error(e);
      if (primeira || !fontes.get('lancamentos') || fontes.get('lancamentos').status !== 'ok') {
        fontes.set('lancamentos', {status: 'error', data: [], message: String(e.message || e)});
        ultimoISO = null; mostraAtualizacao();
      }
    }
    carregando = false;
    redesenha();
    return mudou;
  }

  function mostraAtualizacao() {
    document.querySelectorAll('[data-atualizado]').forEach((el) => {
      if (!ultimoISO) { el.textContent = 'Não foi possível carregar os dados da planilha.'; el.classList.add('erro'); return; }
      const d = new Date(ultimoISO);
      const f = (o) => d.toLocaleString('pt-BR', Object.assign({timeZone: 'America/Sao_Paulo'}, o));
      const min = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
      const ha = min < 1 ? 'agora há pouco' : (min < 60 ? 'há ' + min + ' min' : (min < 120 ? 'há 1 h' : 'há ' + Math.floor(min / 60) + ' h'));
      el.textContent = 'Dados atualizados em ' + f({day: '2-digit', month: '2-digit', year: 'numeric'}) + ' às ' + f({hour: '2-digit', minute: '2-digit'}) + ' (' + ha + ')';
      el.classList.remove('erro');
    });
  }

  // com a página aberta: busca a versão nova a cada 5 min e atualiza o "há X min" a cada minuto
  setInterval(() => { if (!document.hidden) carrega(false); }, 5 * 60 * 1000);
  setInterval(mostraAtualizacao, 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) carrega(false); });

  let larg = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth !== larg) { larg = window.innerWidth; redesenha(); } });
  document.addEventListener('DOMContentLoaded', () => carrega(true));
})();
