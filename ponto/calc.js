// Contas do ponto: puras, sem tela e sem banco. Usadas pela página do sistema (e testadas à parte).
export const FUSO = 'America/Sao_Paulo';
const p2 = n => String(n).padStart(2, '0');
export const min = hm => { const m = /^(\d{1,2}):(\d{2})$/.exec(hm || ''); return m ? +m[1] * 60 + +m[2] : null; };
export const hhmm = m => { const s = m < 0 ? '-' : ''; m = Math.abs(Math.round(m)); return s + p2(Math.floor(m / 60)) + ':' + p2(m % 60); };
const utc = d => { const [a, m, x] = d.split('-').map(Number); return Date.UTC(a, m - 1, x); };
export const semanaDia = d => new Date(utc(d)).getUTCDay();
export const mais = (d, n) => new Date(utc(d) + n * 864e5).toISOString().slice(0, 10);
export const segunda = d => mais(d, -((semanaDia(d) + 6) % 7));
export const diasDoMes = mes => { const [a, m] = mes.split('-').map(Number), n = new Date(Date.UTC(a, m, 0)).getUTCDate(); return Array.from({ length: n }, (_, i) => mes + '-' + p2(i + 1)); };
// Dia e hora no fuso de São Paulo, seja qual for o fuso do aparelho
export function local(data) {
  const p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(data).forEach(x => p[x.type] = x.value);
  return { dia: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}`, seg: p.second };
}

// escala = { vigencias: [{ desde: 'AAAA-MM-DD', semanas: [ { idPessoa: { '1': {e,s,ii,fi}, ... } }, ... ] }] }
// As semanas se repetem em rodízio a partir da segunda-feira de "desde".
export function vigente(escala, dia) { return ((escala && escala.vigencias) || []).filter(v => v.desde <= dia).sort((a, b) => a.desde < b.desde ? 1 : -1)[0] || null; }
export function qualSemana(escala, dia) { const v = vigente(escala, dia); if (!v || !v.semanas.length) return null; return Math.floor((utc(segunda(dia)) - utc(segunda(v.desde))) / (7 * 864e5)) % v.semanas.length; }
export function previsto(escala, pid, dia) {
  const v = vigente(escala, dia); if (!v) return { tem: false, min: 0 };
  const h = ((v.semanas[qualSemana(escala, dia)] || {})[pid] || {})[semanaDia(dia)];
  if (!h || !h.e || !h.s) return { tem: true, folga: true, min: 0 };
  const inter = h.ii && h.fi ? min(h.fi) - min(h.ii) : 0;
  return { tem: true, folga: false, e: h.e, s: h.s, ii: h.ii || '', fi: h.fi || '', inter, min: min(h.s) - min(h.e) - inter };
}

// O registro do celular nunca muda. Ajustes são linhas à parte: incluir, ignorar, ocorrencia, desfazer.
export function efetivas(marcas, ajustes) {
  const aj = [...ajustes].sort((a, b) => (a.ordem || 0) - (b.ordem || 0)), fora = new Set(aj.filter(a => a.acao === 'ignorar' || a.acao === 'desfazer').map(a => a.alvo));
  const l = marcas.filter(m => !fora.has(m.id)).map(m => ({ id: m.id, tipo: m.tipo, hm: m.hm, origem: 'app', atraso: m.atraso, desvio: m.desvio }));
  aj.filter(a => a.acao === 'incluir' && !fora.has(a.id)).forEach(a => l.push({ id: a.id, tipo: a.tipo, hm: a.hm, origem: 'ajuste', motivo: a.motivo }));
  const oc = aj.filter(a => a.acao === 'ocorrencia' && !fora.has(a.id)).pop();
  return { marcas: l.sort((a, b) => min(a.hm) - min(b.hm) || (a.tipo === 'entrada' ? -1 : 1)), ocorrencia: oc ? oc.ocorrencia : '' };
}

export const TOL_MARCA = 5, TOL_DIA = 10; // CLT art. 58 §1º
export const ABONA = ['Feriado', 'Férias', 'Atestado', 'Recesso', 'Folga combinada', 'Outro (abonado)'];
export const OCORRENCIAS = [...ABONA, 'Falta'];

export function calcDia(escala, pid, dia, marcas, ajustes, agora) {
  const prev = previsto(escala, pid, dia), ef = efetivas(marcas, ajustes), l = ef.marcas, hoje = agora.dia, r = { dia, prev, marcas: l, ocorrencia: ef.ocorrencia, ajustado: ajustes.length > 0, trab: 0, dif: 0, inter: '', interPre: false, noturno: 0 };
  // pares entrada → saída
  const pares = []; let ab = null, impar = false;
  l.forEach(m => { if (m.tipo === 'entrada') { if (ab) impar = true; ab = m; } else if (ab) { pares.push([min(ab.hm), min(m.hm)]); ab = null; } else impar = true; });
  r.aberta = !!ab; pares.forEach(([a, b]) => { r.trab += b - a; r.noturno += Math.max(0, b - Math.max(a, 1320)); });
  // intervalo: com 4 marcações é o real; com 2, desconta o combinado (pré-assinalado) quando cabe dentro do período
  if (pares.length > 1) r.inter = hhmm(pares[0][1]) + '–' + hhmm(pares[1][0]);
  else if (pares.length === 1 && prev.inter && pares[0][0] <= min(prev.ii) && pares[0][1] >= min(prev.fi)) { r.trab -= prev.inter; r.inter = prev.ii + '–' + prev.fi; r.interPre = true; }
  const fim = pares.length ? pares[pares.length - 1][1] : null, passou = dia < hoje, ehHoje = dia === hoje;
  if (ef.ocorrencia) {
    r.status = ef.ocorrencia; const ab2 = ABONA.includes(ef.ocorrencia);
    r.dif = ab2 ? (l.length ? r.trab : 0) : r.trab - prev.min; r.ok = !impar && !(r.aberta && passou);
    if (r.aberta && passou) r.status = 'Falta a saída';
    return r;
  }
  if (!l.length) {
    if (prev.folga) r.status = 'Folga'; else if (!prev.tem) r.status = '';
    else if (passou) { r.status = 'Sem registro'; r.pend = true; } else if (ehHoje) r.status = min(agora.hm) > min(prev.e) + TOL_MARCA ? 'Ainda não chegou' : 'Entra às ' + prev.e; else r.status = '';
    r.ok = !r.pend; return r;
  }
  if (impar) { r.status = 'Conferir registros'; r.pend = true; }
  else if (r.aberta) { if (ehHoje) r.status = 'Trabalhando'; else { r.status = 'Falta a saída'; r.pend = true; } }
  else r.status = prev.folga ? 'Trabalhou na folga' : 'Completo';
  if (!impar && !r.aberta && prev.tem) {
    r.dif = r.trab - prev.min;
    if (!prev.folga && pares.length) { const de = Math.abs(pares[0][0] - min(prev.e)), ds = Math.abs(fim - min(prev.s)); if (de <= TOL_MARCA && ds <= TOL_MARCA && de + ds <= TOL_DIA && Math.abs(r.dif) <= TOL_DIA) r.dif = 0; }
  }
  r.ok = !r.pend; return r;
}
export function totais(dias) {
  const t = { prev: 0, trab: 0, extra: 0, falta: 0, noturno: 0, abono: 0, pend: 0, dias: 0, oc: {} };
  dias.forEach(d => { t.prev += d.prev.min; t.trab += d.trab; if (d.dif > 0) t.extra += d.dif; if (d.dif < 0) t.falta -= d.dif; t.noturno += d.noturno; if (ABONA.includes(d.ocorrencia)) t.abono += Math.max(0, d.prev.min - d.trab); if (d.pend) t.pend++; if (d.marcas.length) t.dias++; if (d.ocorrencia) t.oc[d.ocorrencia] = (t.oc[d.ocorrencia] || 0) + 1; });
  return t;
}
