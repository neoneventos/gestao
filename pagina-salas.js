// Página "Ocupação das salas": horários livres da sede, por semana normal e por data. Só Administrador.
const P = { aba: 'normal', sala: -1, modo: 'semana', ref: '', base: null, meses: {} };
const DS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'], DSL = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const PADRAO = { dias: { 1: [9, 22], 2: [9, 22], 3: [9, 22], 4: [9, 22], 5: [9, 22], 6: [9, 16] }, valor: null, meta: 20 };
const SEM_MES = 52 / 12; // semanas por mês
let X;
const D = d => new Date(d + 'T12:00:00Z'), iso = d => d.toISOString().slice(0, 10), mais = (d, n) => iso(new Date(+D(d) + n * 864e5)), dow = d => D(d).getUTCDay();
const segunda = d => mais(d, -((dow(d) + 6) % 7)), dm = d => d.slice(8) + '/' + d.slice(5, 7), hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const min = h => { const p = /^(\d{1,2}):(\d{2})$/.exec(h || ''); return p ? +p[1] * 60 + +p[2] : null; }, hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const rs = v => 'R$ ' + Math.round(v).toLocaleString('pt-BR'), pc = (a, b) => b ? Math.round(100 * a / b) : 0, curta = s => s.replace(/^Neon\s+/i, '');
const doMes = m => { const l = []; for (let d = m + '-01'; d.slice(0, 7) === m; d = mais(d, 1)) l.push(d); return l; };

/* ---------- contas ---------- */
// Um horário de 1 hora está livre se ainda cabe nele uma aula de 50 minutos seguidos.
function estado(itens, h) {
  const a = h * 60, b = a + 60, tocam = itens.filter(x => x.ini < b && x.ini + x.dur > a), cabe = l => { let p = a, maior = 0; [...l].sort((x, y) => x.ini - y.ini).forEach(x => { maior = Math.max(maior, x.ini - p); p = Math.max(p, x.ini + x.dur); }); return Math.max(maior, b - p) >= 50; };
  const vale = tocam.filter(x => !x.canc);
  if (!cabe(vale)) return { t: vale.some(x => x.reserva) ? 'reserva' : 'ocupado', itens: vale };
  if (!cabe(tocam)) return { t: 'cancelada', itens: tocam.filter(x => x.canc) };
  return { t: 'livre', itens: [] };
}
const horas = d => { const r = P.base.cfg.dias[d]; return r ? Array.from({ length: Math.max(0, r[1] - r[0]) }, (_, i) => r[0] + i) : []; };
const salas = () => P.base.salas, valor = () => P.base.cfg.valor || P.base.ticket || 0;
const itensGrade = (s, d) => P.base.grade.filter(x => x[0] === s && x[1] === d).map(x => ({ ini: x[2], dur: x[3], curso: x[4], n: x[5] }));
function itensData(s, dia) {
  const M = P.meses[dia.slice(0, 7)], nome = salas()[s], l = [];
  if (M) { const k = M.salas.indexOf(nome); M.aulas.forEach(x => { if (x[0] === k && x[1] === +dia.slice(8)) l.push({ ini: x[2], dur: x[3], cat: x[4], canc: !!x[5], curso: x[6] }); }); }
  P.base.reservas.forEach(r => { if (r.sala === nome && dia >= r.dia && dia <= (r.ate || r.dia) && dow(dia) === dow(r.dia)) l.push({ ini: min(r.ini), dur: min(r.fim) - min(r.ini), curso: r.motivo || 'Reserva', reserva: true }); });
  return l;
}
// Soma os horários de uma lista de dias. fonte(s, dia) devolve os itens; dn(dia) o dia da semana.
function soma(dias, fonte, dn, quais) {
  const t = { total: 0, livre: 0, ocupado: 0, reserva: 0, cancelada: 0 };
  dias.forEach(d => quais.forEach(s => { const it = fonte(s, d); horas(dn(d)).forEach(h => { t.total++; t[estado(it, h).t]++; }); })); return t;
}
const TODAS = () => salas().map((_, i) => i), usados = t => t.total - t.livre;
// Cursos que já acontecem na sala, do mais para o menos frequente: servem de sugestão do que cabe nela.
function cursosDa(s, n) { const c = {}; P.base.grade.forEach(x => { if (x[0] === s && !/^instrumentos$/i.test(x[4])) c[x[4]] = (c[x[4]] || 0) + x[5]; }); return Object.keys(c).sort((a, b) => c[b] - c[a]).slice(0, n || 4); }
function blocos() {
  const l = [];
  TODAS().forEach(s => [1, 2, 3, 4, 5, 6, 0].forEach(d => { const it = itensGrade(s, d); let b = null; [...horas(d), null].forEach(h => { const livre = h !== null && estado(it, h).t === 'livre'; if (livre) { if (!b) b = { s, d, a: h, n: 0 }; b.n++; } else if (b) { l.push(b); b = null; } }); }));
  return l.sort((x, y) => y.n - x.n || x.s - y.s || x.d - y.d);
}

/* ---------- leitura ---------- */
async function carrega(forcar) {
  if (P.base && !forcar) return; const { F, db } = X, um = (c, id) => F.getDoc(F.doc(db, c, id));
  const [g, st, cf, rv, sec] = await Promise.all([um('salas', 'grade'), um('salas', 'status'), um('salas_config', 'geral'), F.getDocs(F.collection(db, 'salas_reservas')), um('secretaria', 'resumo').catch(() => null)]);
  if (!g.exists()) { P.base = null; return; }
  const G = JSON.parse(g.data().json), c = cf.exists() ? JSON.parse(cf.data().json) : {}; let tk = 0; try { tk = Math.round((JSON.parse(sec.data().json).ltvAuto || {}).ticket || 0); } catch (e) { }
  P.meses = {}; P.base = { salas: G.salas, grade: G.grade, status: st.exists() ? st.data() : {}, em: g.data().em, cfg: { ...PADRAO, ...c }, ticket: tk, reservas: rv.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => !r.excluido).sort((a, b) => a.dia < b.dia ? 1 : -1) };
}
async function mesDe(m) { if (P.meses[m] !== undefined) return; const d = await X.F.getDoc(X.F.doc(X.db, 'salas', 'm-' + m)); P.meses[m] = d.exists() ? JSON.parse(d.data().json) : null; }

export async function pagina(ctx) {
  X = ctx; const { M, header } = X; if (!P.ref) P.ref = hoje();
  if (!P.base) M().innerHTML = '<div class="empty" style="padding:60px">Carregando…</div>';
  try { await carrega(); if (P.base && P.aba === 'data') { const a = segunda(P.ref); await Promise.all([...new Set(P.modo === 'semana' ? [a.slice(0, 7), mais(a, 6).slice(0, 7)] : [P.ref.slice(0, 7)])].map(mesDe)); } } catch (e) { return X.erro(e); }
  if (X.S.page !== 'salas') return;
  if (!P.base) { M().innerHTML = header('Ocupação das salas', 'Horários livres da sede · só para Administrador') + '<div class="pn"><div class="empty">A leitura das salas ainda não rodou. Execute <b>lerSalas</b> no Apps Script "Teste Emusys".</div></div>'; return; }
  M().innerHTML = header('Ocupação das salas', `Sede: ${salas().map(curta).map(X.esc).join(', ')} · aulas do Emusys, lidas em ${X.dataHora(P.base.em)} · só para Administrador`) +
    `<div class="tabs">${[['normal', 'Semana normal'], ['data', 'Por data'], ['ajustes', 'Ajustes e reservas']].map(([k, l]) => `<button data-aba="${k}" class="${P.aba === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="slC" style="padding-bottom:80px"></div>`;
  M().querySelectorAll('[data-aba]').forEach(b => b.onclick = () => { P.aba = b.dataset.aba; pagina(X); });
  ({ normal, data, ajustes })[P.aba]();
}

/* ---------- pedaços de tela ---------- */
const kpi = (r, v, s, c) => `<div class="pn kpi" style="--c:${c}"><div style="font-size:12px;color:var(--mute);font-weight:600">${r}</div><div style="font-size:26px;font-weight:700;margin:4px 0 2px;font-variant-numeric:tabular-nums">${v}</div><div style="font-size:12px;color:var(--mute)">${s}</div></div>`;
const kpis = l => `<div class="g kp" style="margin-bottom:16px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr))">${l.join('')}</div>`;
const filtro = () => `<div class="seg" style="flex-wrap:wrap">${[-1, ...TODAS()].map(i => `<button data-sala="${i}" class="${P.sala === i ? 'on' : ''}">${i < 0 ? 'Todas' : X.esc(curta(salas()[i]))}</button>`).join('')}</div>`;
const COR = { livre: ['var(--okbg)', 'var(--ok)'], ocupado: ['var(--chip)', 'var(--soft)'], reserva: ['rgba(139,92,246,.18)', 'var(--ink)'], cancelada: ['var(--warnbg)', 'var(--warn)'] };
// Mapa hora × dia. Com "Todas", mostra quantas salas estão livres; com uma sala, o que acontece nela.
function mapa(dias, fonte, dn, rot) {
  const hs = [...new Set(dias.flatMap(d => horas(dn(d))))].sort((a, b) => a - b), nS = salas().length, cel = (bg, cor, tx, at, tt) => `<button ${at} title="${X.esc(tt)}" style="border:0;border-radius:6px;min-height:34px;padding:3px 5px;background:${bg};color:${cor};font:inherit;font-size:12px;font-weight:600;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${tx}</button>`;
  return `<div class="scroll"><div style="display:grid;gap:3px;min-width:640px;grid-template-columns:52px repeat(${dias.length},minmax(0,1fr))"><div></div>${dias.map(d => `<div style="text-align:center;font-size:12px;font-weight:600;color:var(--mute);padding-bottom:3px">${rot(d)}</div>`).join('')}${hs.map(h => `<div style="font-size:12px;color:var(--mute);align-self:center">${h}h</div>` + dias.map(d => {
    if (!horas(dn(d)).includes(h)) return '<div></div>'; const at = `data-cel="${d}|${h}"`;
    if (P.sala < 0) { const n = TODAS().filter(s => estado(fonte(s, d), h).t === 'livre').length; return cel(n ? `color-mix(in srgb,var(--ok) ${8 + 34 * n / nS}%,var(--panel))` : 'var(--chip)', n ? 'var(--ink)' : 'var(--mute)', n ? n + (n > 1 ? ' livres' : ' livre') : 'cheio', at, `${n} de ${nS} salas livres`); }
    const e = estado(fonte(P.sala, d), h), t = e.t === 'livre' ? 'Livre' : [...new Set(e.itens.map(x => x.curso))].join(' + '); return cel(COR[e.t][0], COR[e.t][1], X.esc(e.t === 'cancelada' ? 'Cancelada' : t), at, t);
  }).join('')).join('')}</div></div>`;
}
function ligaMapa(fonte, dn, titulo) {
  X.M().querySelectorAll('[data-sala]').forEach(b => b.onclick = () => { P.sala = +b.dataset.sala; pagina(X); });
  X.M().querySelectorAll('[data-cel]').forEach(b => b.onclick = () => {
    const [k, hh] = b.dataset.cel.split('|'), h = +hh, d = /-/.test(k) ? k : +k, { $, esc } = X;
    $('#drawer').innerHTML = `<div class="dh"><div style="flex:1"><h2>${titulo(d)}, ${h}h às ${h + 1}h</h2></div><button class="ibtn" id="dx" aria-label="Fechar">✕</button></div><div class="db">${TODAS().map(s => { const e = estado(fonte(s, d), h), nm = { livre: 'Livre', ocupado: 'Ocupada', reserva: 'Reservada', cancelada: 'Aula cancelada' }[e.t];
      return `<div style="padding:12px 0;border-bottom:1px solid var(--line2)"><div style="display:flex;justify-content:space-between;gap:10px"><b>${esc(curta(salas()[s]))}</b><span class="pill" style="background:${COR[e.t][0]};color:${COR[e.t][1]}">${nm}</span></div><div style="font-size:12.5px;color:var(--mute);margin-top:5px">${e.t === 'livre' ? 'Já recebe: ' + (cursosDa(s).map(esc).join(', ') || 'sem histórico') : e.itens.map(x => `${hm(x.ini)}–${hm(x.ini + x.dur)} ${esc(x.curso)}${x.cat && x.cat !== 'normal' ? ' (' + esc(x.cat === 'reposicao' ? 'reposição' : x.cat) + ')' : ''}`).join('<br>')}</div></div>`; }).join('')}</div>`;
    $('#drawer').classList.add('open'); $('#scrim').classList.add('open'); $('#dx').onclick = X.fecharGaveta;
  });
}
const barra = (p, c) => `<div style="display:flex;align-items:center;gap:9px"><div style="flex:1;height:8px;border-radius:5px;background:var(--chip);min-width:70px"><div style="height:8px;border-radius:5px;width:${p}%;background:${c || 'var(--brand)'}"></div></div><b style="width:38px;text-align:right">${p}%</b></div>`;
const semValor = '<a href="#" data-aj>Defina o valor</a>';

/* ---------- semana normal ---------- */
function normal() {
  const { $, esc } = X, dias = [1, 2, 3, 4, 5, 6, 0].filter(d => horas(d).length), id = d => d, quais = P.sala < 0 ? TODAS() : [P.sala], t = soma(dias, itensGrade, id, quais), v = valor(), cfg = P.base.cfg, meta = Math.round(t.livre * cfg.meta / 100);
  const porDia = dias.map(d => ({ d, ...soma([d], itensGrade, id, quais) })).sort((a, b) => usados(a) / a.total - usados(b) / b.total)[0], bl = blocos().filter(b => P.sala < 0 || b.s === P.sala);
  $('#slC').innerHTML = kpis([
    kpi('Ocupação', pc(usados(t), t.total) + '%', `${usados(t)} de ${t.total} horários por semana`, '#4F46E5'),
    kpi('Horários livres', t.livre, 'de 1 hora, por semana', '#0E8A5F'),
    kpi('Dia mais vazio', porDia ? DSL[porDia.d] : '—', porDia ? pc(usados(porDia), porDia.total) + '% ocupado' : '', '#D97706'),
    kpi(`Se encher ${cfg.meta}% dos livres`, v ? '+ ' + rs(meta * v) : '—', v ? `por mês · ${meta} alunos novos a ${rs(v)}` : semValor, '#0891B2')]) +
    `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>${P.sala < 0 ? 'Quantas salas estão livres' : esc(curta(salas()[P.sala]))}</h2><div class="r">${filtro()}</div></div><div class="pn-b">${mapa(dias, itensGrade, id, d => DS[d])}<div style="font-size:12px;color:var(--mute);margin-top:10px">Clique num horário para ver sala por sala. É a grade fixa das matrículas ativas: reservas, reposições e aulas experimentais aparecem em Por data. "Livre" quer dizer que ainda cabe uma aula de 50 minutos.</div></div></div>
    <div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Sala por sala</h2><div class="r"><span class="src">por semana</span></div></div><div class="scroll"><table class="tb"><tr><th>Sala</th><th>Ocupados</th><th>Livres</th><th style="min-width:160px">Ocupação</th><th>Cursos que já recebe</th><th>Potencial dos livres, por mês</th></tr>${TODAS().map(s => { const x = soma(dias, itensGrade, id, [s]); return `<tr><td><b>${esc(curta(salas()[s]))}</b></td><td>${usados(x)}</td><td>${x.livre}</td><td>${barra(pc(usados(x), x.total))}</td><td>${cursosDa(s).map(c => `<span class="pill">${esc(c)}</span>`).join(' ')}</td><td>${v ? rs(x.livre * v) : semValor}</td></tr>`; }).join('')}</table></div><div class="pn-b" style="font-size:12px;color:var(--mute)">${v ? `Potencial = horários livres × ${rs(v)} por mês (${cfg.valor ? 'valor definido em Ajustes' : 'média paga por matrícula nos últimos 12 meses'}). É o teto, com um aluno por horário e tudo cheio, antes de pagar professor e custos. ` : ''}A sugestão de curso vem do que a sala já recebe, não de uma vistoria dela.</div></div>
    <div class="pn"><div class="pn-h"><h2>Maiores espaços vazios</h2><div class="r"><span class="src">horários seguidos na mesma sala</span></div></div><div class="scroll"><table class="tb"><tr><th>Quando</th><th>Sala</th><th>Horas seguidas</th><th>Sugestão</th></tr>${bl.slice(0, 12).map(b => `<tr><td><b>${DSL[b.d]}</b>, ${b.a}h às ${b.a + b.n}h</td><td>${esc(curta(salas()[b.s]))}</td><td>${b.n}h</td><td>${b.n >= 3 ? 'Turma, curso promocional ou locação' : 'Aula individual'}${cursosDa(b.s, 2).length ? ' · ' + cursosDa(b.s, 2).map(esc).join(' ou ') : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Nenhum horário livre.</td></tr>'}</table></div></div>`;
  ligaMapa(itensGrade, id, d => DSL[d]); ligaAj();
}
function ligaAj() { X.M().querySelectorAll('[data-aj]').forEach(a => a.onclick = e => { e.preventDefault(); P.aba = 'ajustes'; pagina(X); }); }

/* ---------- por data ---------- */
function data() {
  const { $, esc } = X, sem = P.modo === 'semana', st = P.base.status, dentro = d => (!st.de || d >= st.de || P.meses[d.slice(0, 7)]) && (!st.ate || d <= st.ate), quais = P.sala < 0 ? TODAS() : [P.sala], v = valor() / SEM_MES;
  const ini = sem ? segunda(P.ref) : P.ref.slice(0, 7) + '-01', todos = (sem ? Array.from({ length: 7 }, (_, i) => mais(ini, i)) : doMes(ini.slice(0, 7))).filter(d => horas(dow(d)).length), dias = todos.filter(d => dentro(d) && P.meses[d.slice(0, 7)]), t = soma(dias, itensData, dow, quais);
  const tit = sem ? `${dm(ini)} a ${dm(mais(ini, 6))}/${mais(ini, 6).slice(0, 4)}` : MES[+ini.slice(5, 7) - 1] + ' de ' + ini.slice(0, 4), normalT = dias.length ? soma(dias.map(dow), itensGrade, d => d, quais) : null, fraco = normalT && usados(t) < usados(normalT) * .5;
  const nav = `<button class="btn sm" data-ir="-1" aria-label="Anterior">‹</button><b style="min-width:170px;text-align:center">${tit}</b><button class="btn sm" data-ir="1" aria-label="Próximo">›</button><button class="btn sm" data-ir="0">Hoje</button>`;
  let corpo = '<div class="empty">Sem dados neste período. A leitura guarda do mês passado até dois meses à frente.</div>';
  if (dias.length && sem) corpo = mapa(dias, itensData, dow, d => `${DS[dow(d)]} ${dm(d)}`);
  if (dias.length && !sem) corpo = `<div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px">${[1, 2, 3, 4, 5, 6, 0].map(d => `<div style="text-align:center;font-size:12px;font-weight:600;color:var(--mute)">${DS[d]}</div>`).join('')}${'<div></div>'.repeat((dow(ini) + 6) % 7)}${doMes(ini.slice(0, 7)).map(d => { const x = dias.includes(d) ? soma([d], itensData, dow, quais) : null; return x ? `<button data-dia="${d}" style="border:1px solid var(--line);border-radius:8px;padding:8px 4px;font:inherit;color:inherit;cursor:pointer;background:color-mix(in srgb,var(--ok) ${Math.round(36 * x.livre / x.total)}%,var(--panel))"><div style="font-size:12px;color:var(--mute)">${+d.slice(8)}</div><b>${x.livre}</b><div style="font-size:11px;color:var(--mute)">livres</div></button>` : `<div style="border:1px dashed var(--line);border-radius:8px;padding:8px 4px;text-align:center;font-size:12px;color:var(--mute)">${+d.slice(8)}</div>`; }).join('')}</div>`;
  $('#slC').innerHTML = `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px"><div class="seg">${[['semana', 'Semana'], ['mes', 'Mês']].map(([k, l]) => `<button data-modo="${k}" class="${P.modo === k ? 'on' : ''}">${l}</button>`).join('')}</div>${nav}<div style="margin-left:auto">${filtro()}</div></div>` +
    (dias.length ? kpis([kpi('Ocupação', pc(t.ocupado + t.reserva, t.total) + '%', `${t.ocupado + t.reserva} de ${t.total} horários`, '#4F46E5'), kpi('Horários livres', t.livre, 'de 1 hora', '#0E8A5F'), kpi('Aulas canceladas', t.cancelada, 'sala vazia, mas horário já vendido', '#D97706'), kpi('Potencial dos livres', v ? rs(t.livre * v) : '—', v ? `a ${rs(v)} por aula` : semValor, '#0891B2')]) : '') +
    (fraco ? '<div class="pn" style="margin-bottom:16px"><div class="pn-b" style="font-size:13px"><b>Menos da metade do movimento normal.</b> Pode ser recesso, feriado ou aulas ainda não lançadas no Emusys. Não conte tudo como horário para vender.</div></div>' : '') +
    `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>${P.sala < 0 ? 'Salas livres' : esc(curta(salas()[P.sala]))}</h2><div class="r"><span class="src">${sem ? 'clique num horário para ver sala por sala' : 'clique num dia para abrir a semana'}</span></div></div><div class="pn-b">${corpo}</div></div>` +
    (dias.length ? `<div class="pn"><div class="pn-h"><h2>Sala por sala</h2></div><div class="scroll"><table class="tb"><tr><th>Sala</th><th>Aulas</th><th>Reservas</th><th>Canceladas</th><th>Livres</th><th style="min-width:160px">Ocupação</th></tr>${TODAS().map(s => { const x = soma(dias, itensData, dow, [s]); return `<tr><td><b>${esc(curta(salas()[s]))}</b></td><td>${x.ocupado}</td><td>${x.reserva}</td><td>${x.cancelada}</td><td>${x.livre}</td><td>${barra(pc(x.ocupado + x.reserva, x.total))}</td></tr>`; }).join('')}</table></div><div class="pn-b" style="font-size:12px;color:var(--mute)">Em horários de 1 hora. As reservas de horário do Emusys não vêm na leitura automática: lance em Ajustes e reservas, ou o horário aparece como livre.</div></div>` : '');
  ligaMapa(itensData, dow, d => `${DSL[dow(d)]}, ${dm(d)}`); ligaAj();
  X.M().querySelectorAll('[data-modo]').forEach(b => b.onclick = () => { P.modo = b.dataset.modo; pagina(X); });
  X.M().querySelectorAll('[data-dia]').forEach(b => b.onclick = () => { P.ref = b.dataset.dia; P.modo = 'semana'; pagina(X); });
  X.M().querySelectorAll('[data-ir]').forEach(b => b.onclick = () => { const n = +b.dataset.ir; if (!n) P.ref = hoje(); else if (sem) P.ref = mais(P.ref, 7 * n); else { const a = new Date(Date.UTC(+ini.slice(0, 4), +ini.slice(5, 7) - 1 + n, 1)); P.ref = iso(a); } pagina(X); });
}

/* ---------- ajustes e reservas ---------- */
async function gravar(f, ok) { const b = X.F.writeBatch(X.db); f(b); try { await b.commit(); X.toast(ok || 'Salvo'); await carrega(true); await pagina(X); } catch (e) { X.toast('Não foi possível salvar: ' + (e.code === 'permission-denied' ? 'publique as regras novas no Firebase' : e.code || e.message)); } }
function ajustes() {
  const { $, esc, F, db } = X, c = P.base.cfg, op = (a, b, v) => Array.from({ length: b - a + 1 }, (_, i) => `<option value="${a + i}" ${a + i === v ? 'selected' : ''}>${a + i}h</option>`).join('');
  $('#slC').innerHTML = `<div class="g" style="grid-template-columns:repeat(auto-fit,minmax(340px,1fr));align-items:start"><div class="pn"><div class="pn-h"><h2>Como a conta é feita</h2></div><div class="pn-b"><label class="fl" style="margin-top:0">Horário de funcionamento</label>${[1, 2, 3, 4, 5, 6, 0].map(d => { const r = c.dias[d]; return `<div style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><label style="width:110px;display:flex;gap:7px;align-items:center"><input type="checkbox" data-ab="${d}" ${r ? 'checked' : ''}> ${DSL[d]}</label><select class="fin" style="width:90px" data-de="${d}" aria-label="Abre">${op(6, 22, r ? r[0] : 9)}</select> às <select class="fin" style="width:90px" data-ate="${d}" aria-label="Fecha">${op(7, 23, r ? r[1] : 16)}</select></div>`; }).join('')}
    <label class="fl" for="av">Quanto vale um horário por semana, em R$ por mês</label><input class="fin" id="av" type="number" min="0" step="1" value="${c.valor || ''}" placeholder="${P.base.ticket ? 'Vazio usa a média paga: ' + P.base.ticket : 'Ex.: 300'}"><label class="fl" for="am">Meta: encher quantos % dos horários livres</label><input class="fin" id="am" type="number" min="1" max="100" value="${c.meta}"><div style="margin-top:14px"><button class="btn pri" id="as">Salvar</button></div></div></div>
  <div class="pn"><div class="pn-h"><h2>Reservas de horário</h2></div><div class="pn-b"><div style="font-size:12.5px;color:var(--mute);margin-bottom:6px">Ensaios, locações e reuniões. Não vêm sozinhas do Emusys.</div><label class="fl">Sala</label><select class="fin" id="rs">${salas().map(s => `<option value="${esc(s)}">${esc(curta(s))}</option>`).join('')}</select><div style="display:flex;gap:10px"><div style="flex:1.4"><label class="fl" for="rd">Dia</label><input class="fin" id="rd" type="date"></div><div style="flex:1"><label class="fl" for="ri">Das</label><input class="fin" id="ri" type="time"></div><div style="flex:1"><label class="fl" for="rf">Às</label><input class="fin" id="rf" type="time"></div></div><label class="fl" for="ra">Repetir toda semana até (opcional)</label><input class="fin" id="ra" type="date"><label class="fl" for="rm">Motivo</label><input class="fin" id="rm" maxlength="60" placeholder="Ex.: ensaio SuperStars (sem nome de aluno)"><div style="margin-top:14px"><button class="btn pri" id="rg">Adicionar reserva</button></div>
    <div style="margin-top:16px">${P.base.reservas.map(r => `<div style="display:flex;gap:10px;align-items:center;padding:9px 0;border-top:1px solid var(--line2);font-size:13px"><div style="flex:1"><b>${esc(r.motivo)}</b><div style="color:var(--mute)">${esc(curta(r.sala))} · ${DS[dow(r.dia)]} ${dm(r.dia)}, ${esc(r.ini)} às ${esc(r.fim)}${r.ate ? ' · toda semana até ' + dm(r.ate) : ''}</div></div><button class="btn sm" data-rx="${esc(r.id)}">Tirar</button></div>`).join('') || '<div style="font-size:13px;color:var(--mute)">Nenhuma reserva lançada.</div>'}</div></div></div></div>`;
  $('#as').onclick = () => {
    const dias = {}; for (const d of [1, 2, 3, 4, 5, 6, 0]) if ($(`[data-ab="${d}"]`).checked) { const a = +$(`[data-de="${d}"]`).value, b = +$(`[data-ate="${d}"]`).value; if (b <= a) return X.toast(DSL[d] + ': o fim precisa ser depois do início'); dias[d] = [a, b]; }
    if (!Object.keys(dias).length) return X.toast('Marque pelo menos um dia'); const v = +$('#av').value || null, meta = +$('#am').value; if (v < 0 || !(meta >= 1 && meta <= 100)) return X.toast('Confira o valor e a meta');
    gravar(b => { b.set(F.doc(db, 'salas_config', 'geral'), X.assina({ json: JSON.stringify({ dias, valor: v, meta }) })); X.auditDoc(b, 'salas', 'Alterou os ajustes das salas', 'Ocupação das salas', `valor ${c.valor || 'média'} · meta ${c.meta}%`, `valor ${v || 'média'} · meta ${meta}%`); });
  };
  $('#rg').onclick = () => {
    const r = { sala: $('#rs').value, dia: $('#rd').value, ini: $('#ri').value, fim: $('#rf').value, ate: $('#ra').value, motivo: $('#rm').value.trim(), excluido: false };
    if (!r.dia || !r.ini || !r.fim || !r.motivo) return X.toast('Preencha dia, horários e motivo'); if (min(r.fim) <= min(r.ini)) return X.toast('O fim precisa ser depois do início'); if (r.ate && r.ate < r.dia) return X.toast('A repetição precisa terminar depois do dia');
    gravar(b => { b.set(F.doc(F.collection(db, 'salas_reservas')), X.assina(r)); X.auditDoc(b, 'salas', 'Reservou horário de sala', `${curta(r.sala)} · ${dm(r.dia)} ${r.ini}–${r.fim} · ${r.motivo}`, '', ''); }, 'Reserva adicionada');
  };
  X.M().querySelectorAll('[data-rx]').forEach(b => b.onclick = () => { const r = P.base.reservas.find(x => x.id === b.dataset.rx), { id, ...o } = r; gravar(w => { w.set(F.doc(db, 'salas_reservas', id), X.assina({ ...o, excluido: true })); X.auditDoc(w, 'salas', 'Tirou reserva de sala', `${curta(r.sala)} · ${dm(r.dia)} ${r.ini}–${r.fim} · ${r.motivo}`, '', ''); }, 'Reserva retirada'); });
}
