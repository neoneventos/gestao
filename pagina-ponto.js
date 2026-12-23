// Página "Ponto" do sistema: hoje, mês, folha para assinar, equipe e escala. Só Administrador.
import * as C from './ponto/calc.js';
import { novaSenha } from './ponto/pin.js';
const P = { aba: 'hoje', mes: '', pessoa: '', pessoas: null, escala: { vigencias: [] }, empresa: {}, aparelhos: [], dados: {}, sem: 0 };
const DS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'], DSL = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const CORES = ['#0EA5B7', '#8B5CF6', '#E0559A', '#D97706', '#16A34A', '#3B82F6'];
const dm = d => d.slice(8) + '/' + d.slice(5, 7), dma = d => dm(d) + '/' + d.slice(0, 4), h1 = m => (m < 0 ? '−' : '') + Math.floor(Math.abs(m) / 60) + 'h' + (Math.abs(m) % 60 ? String(Math.abs(m) % 60).padStart(2, '0') : '');
let X, timer; // X = ferramentas do sistema (F, db, S, M, $, esc, header, toast, assina, auditDoc, fecharGaveta, erro)
const agora = () => C.local(new Date()), ms = t => t && t.toMillis ? t.toMillis() : t ? +new Date(t) : 0;
const pes = id => P.pessoas.find(p => p.id === id), curto = p => p.nome.split(' ')[0], ativos = () => P.pessoas.filter(p => p.ativo);
const bola = p => `<i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${/^#[0-9a-f]{6}$/i.test(p.cor) ? p.cor : '#7C6CFF'};margin-right:7px"></i>`;

async function base(forcar) {
  if (P.pessoas && !forcar) return; const { F, db } = X;
  const [a, e, m, ap] = await Promise.all([F.getDocs(F.collection(db, 'ponto_pessoas')), F.getDoc(F.doc(db, 'ponto_config', 'escala')), F.getDoc(F.doc(db, 'ponto_config', 'empresa')), F.getDocs(F.collection(db, 'ponto_aparelhos'))]);
  P.pessoas = a.docs.map(d => ({ id: d.id, ...d.data() })).sort((x, y) => (x.ordem || 0) - (y.ordem || 0) || x.nome.localeCompare(y.nome));
  P.escala = e.exists() ? JSON.parse(e.data().json) : { vigencias: [] }; P.empresa = m.exists() ? m.data() : {}; P.aparelhos = ap.docs.map(d => ({ id: d.id, ...d.data() }));
}
async function mes(m, forcar) {
  if (P.dados[m] && !forcar) return P.dados[m]; const { F, db } = X;
  const faixa = c => F.getDocs(F.query(F.collection(db, c), F.where('dia', '>=', m + '-01'), F.where('dia', '<=', m + '-31')));
  const [a, b] = await Promise.all([faixa('ponto_marcacoes'), faixa('ponto_ajustes')]);
  return P.dados[m] = {
    marcas: a.docs.map(d => { const x = d.data(); return { id: d.id, ...x, atraso: Math.round((ms(x.atualizadoEm) - ms(x.hora)) / 60000), desvio: Math.round((ms(x.enviadoEm) - ms(x.atualizadoEm)) / 60000) }; }),
    ajustes: b.docs.map(d => { const x = d.data(); return { id: d.id, ...x, ordem: ms(x.atualizadoEm) + (x.passo || 0) / 100 }; })
  };
}
const calc = (d, pid, dia) => C.calcDia(P.escala, pid, dia, d.marcas.filter(x => x.pessoa === pid && x.dia === dia), d.ajustes.filter(x => x.pessoa === pid && x.dia === dia), agora());
const doMes = (d, pid, m) => C.diasDoMes(m).map(x => calc(d, pid, x));
// Hoje só entra na soma depois que a pessoa saiu (ou se não havia expediente)
const fechou = r => r.dia < agora().dia || (r.dia === agora().dia && (r.marcas.length ? !r.aberta : !r.prev.min || !!r.ocorrencia));
// Antes do primeiro registro da pessoa (ou da escala) não há o que cobrar
const inicioDe = (d, pid) => { const p = pes(pid); return p.inicio || ''; };
const cobra = (r, pid, d) => r.pend && (!inicioDe(d, pid) || r.dia >= inicioDe(d, pid));

export async function pagina(ctx) {
  X = ctx; const { M, header } = X; clearInterval(timer); if (!P.mes) P.mes = agora().dia.slice(0, 7);
  if (!P.pessoas) M().innerHTML = '<div class="empty" style="padding:60px">Carregando…</div>';
  try { await base(); await mes(P.mes); if (P.mes !== agora().dia.slice(0, 7)) await mes(agora().dia.slice(0, 7)); } catch (e) { return X.erro(e); }
  if (X.S.page !== 'ponto') return; if (!P.pessoas.length) P.aba = 'equipe'; if (!P.pessoa || !pes(P.pessoa)) P.pessoa = (ativos()[0] || {}).id || '';
  const abas = [['hoje', 'Hoje'], ['mes', 'Mês'], ['folha', 'Folha para assinar'], ['equipe', 'Equipe e escala']];
  M().innerHTML = header('Ponto', 'Entrada e saída da recepção · controle interno em teste · só para Administrador', '<a class="btn" style="text-decoration:none;color:inherit" href="ponto/" target="_blank" rel="noopener">Ver o app ↗</a><button class="btn" id="ptAt">↻ Atualizar</button>') +
    `<div class="tabs">${abas.map(([k, l]) => `<button data-aba="${k}" class="${P.aba === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="ptC" style="padding-bottom:80px"></div>`;
  M().querySelectorAll('[data-aba]').forEach(b => b.onclick = () => { P.aba = b.dataset.aba; pagina(X); });
  X.$('#ptAt').onclick = () => recarrega().then(() => X.toast('Atualizado'));
  ({ hoje, mes: telaMes, folha, equipe })[P.aba]();
  timer = setInterval(async () => { if (X.S.page !== 'ponto') return clearInterval(timer); if (P.aba !== 'hoje' || document.hidden) return; try { P.dados = {}; await base(true); await mes(P.mes); await mes(agora().dia.slice(0, 7)); if (X.S.page === 'ponto' && P.aba === 'hoje' && X.$('#ptC')) hoje(); } catch (e) { console.warn('ponto', e); } }, 120000);
}
async function recarrega() { P.dados = {}; P.pessoas = null; await pagina(X); }
const COR = s => /^(Completo|Trabalhando)$/.test(s) ? 'p-ok' : /^(Sem registro|Falta a saída|Conferir registros|Falta)$/.test(s) ? 'p-bad' : /^(Ainda não chegou|Trabalhou na folga)$/.test(s) ? 'p-warn' : 'np';
const selo = s => s ? `<span class="pill ${COR(s)}">${X.esc(s)}</span>` : '';
const horas = (r, t) => r.marcas.filter(m => m.tipo === t).map(m => `${m.hm}${m.origem === 'ajuste' ? '<sup title="Ajustado">*</sup>' : ''}`).join(' · ');

function hoje() {
  const { esc, $ } = X, a = agora(), m0 = a.dia.slice(0, 7), d = P.dados[m0], ap = [...P.aparelhos].sort((x, y) => ms(y.atualizadoEm) - ms(x.atualizadoEm))[0];
  const cel = !ap ? ['p-warn', 'Nenhum celular conectado ainda', 'Veja o passo a passo em Equipe e escala.'] : (() => { const min = Math.round((Date.now() - ms(ap.atualizadoEm)) / 60000), des = Math.round((ms(ap.horaAparelho) - ms(ap.atualizadoEm)) / 60000), q = min < 60 ? `há ${Math.max(0, min)} min` : min < 2880 ? `há ${Math.round(min / 60)} h` : `há ${Math.round(min / 1440)} dias`; return [min > 12 || Math.abs(des) > 2 ? 'p-warn' : 'p-ok', Math.abs(des) > 2 ? `Relógio do celular com ${Math.abs(des)} min de diferença` : min > 12 ? 'Sem contato agora' : 'Celular conectado', `Último contato ${q}${min > 12 ? '. Sem internet ou app fechado; os registros ficam salvos no celular' : ''}${ap.pendentes ? ` · ${ap.pendentes} registros por enviar` : ''}`]; })();
  const pend = []; ativos().forEach(p => C.diasDoMes(m0).filter(x => x < a.dia).forEach(x => { const r = calc(d, p.id, x); if (cobra(r, p.id, d)) pend.push([p, r]); }));
  const lentos = d.marcas.filter(x => Math.abs(x.desvio) > 2);
  $('#ptC').innerHTML = `<div class="g kp kp3" style="margin-bottom:16px">${ativos().map(p => { const r = calc(d, p.id, a.dia), u = r.marcas[r.marcas.length - 1]; return `<div class="pn kpi" style="--c:${esc(p.cor)}"><div class="l">${esc(curto(p))} · hoje</div><div class="n" style="font-size:22px">${esc(r.status || 'Sem escala')}</div><div class="d">${u ? (u.tipo === 'entrada' ? 'Entrou às ' : 'Saiu às ') + u.hm : 'Nenhum registro hoje'}${r.prev.e ? ` · combinado ${r.prev.e} às ${r.prev.s}` : ''}</div></div>`; }).join('')}
    <div class="pn kpi" style="--c:${cel[0] === 'p-ok' ? '#0E8A5F' : '#D97706'}"><div class="l">Celular da escola</div><div class="n" style="font-size:22px">${cel[1]}</div><div class="d">${cel[2]}</div></div></div>
    <div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Para corrigir em ${MES[+m0.slice(5) - 1]}</h2></div>${pend.length ? `<div class="scroll"><table class="tb"><tr><th>Dia</th><th>Pessoa</th><th>Situação</th><th>Registrado</th><th></th></tr>${pend.map(([p, r]) => `<tr><td style="white-space:nowrap">${DS[C.semanaDia(r.dia)]} ${dm(r.dia)}</td><td>${bola(p)}${esc(curto(p))}</td><td>${selo(r.status)}</td><td>${r.marcas.map(m => (m.tipo === 'entrada' ? 'entrou ' : 'saiu ') + m.hm).join(', ') || '—'}</td><td style="text-align:right"><button class="btn sm" data-cor="${p.id}|${r.dia}">Corrigir</button></td></tr>`).join('')}</table></div>` : `<div class="pn-b"><span class="pill p-ok">Nada pendente</span></div>`}</div>
    ${lentos.length ? `<div class="pn"><div class="pn-h"><h2>Registros com relógio suspeito</h2></div><div class="pn-b" style="font-size:13px;color:var(--soft)">O relógio do celular estava diferente do servidor na hora do envio. Confira estes horários.</div><table class="tb"><tr><th>Dia</th><th>Pessoa</th><th>Hora no celular</th><th>Diferença</th></tr>${lentos.map(x => `<tr><td>${dm(x.dia)}</td><td>${esc((pes(x.pessoa) || { nome: '?' }).nome)}</td><td>${x.hm}</td><td>${Math.abs(x.desvio)} min</td></tr>`).join('')}</table></div>` : ''}`;
  ligaCorrigir();
}
const ligaCorrigir = () => X.M().querySelectorAll('[data-cor]').forEach(b => b.onclick = () => { const [p, d] = b.dataset.cor.split('|'); corrigir(p, d); });
const seletor = todas => `<div class="filters" style="border:0;padding:0 0 14px"><input class="fi" type="month" id="ptM" value="${P.mes}" aria-label="Mês"><select class="fi" id="ptP" aria-label="Pessoa">${todas ? '<option value="*">As duas folhas</option>'.replace('As duas folhas', 'Todas as pessoas') : ''}${P.pessoas.map(p => `<option value="${p.id}" ${P.pessoa === p.id ? 'selected' : ''}>${X.esc(p.nome)}${p.ativo ? '' : ' (inativa)'}</option>`).join('')}</select>${todas ? '<button class="btn pri" id="ptPr">Imprimir</button>' : ''}</div>`;
function ligaSeletor(f) { X.$('#ptM').onchange = async e => { if (!/^\d{4}-\d{2}$/.test(e.target.value)) return; P.mes = e.target.value; try { await mes(P.mes); f(); } catch (x) { X.erro(x); } }; X.$('#ptP').onchange = e => { P.pessoa = e.target.value; f(); }; }

function telaMes() {
  const { esc, $ } = X; if (P.pessoa === '*') P.pessoa = (ativos()[0] || {}).id; const d = P.dados[P.mes], l = doMes(d, P.pessoa, P.mes), t = C.totais(l.filter(fechou)), hj = agora().dia;
  const kpi = (n, v, s, c) => `<div class="pn kpi" style="--c:${c}"><div class="l">${n}</div><div class="n">${v}</div><div class="d">${s}</div></div>`;
  $('#ptC').innerHTML = seletor() + `<div class="g kp kp4" style="margin-bottom:16px">${kpi('Trabalhadas', h1(t.trab), `de ${h1(t.prev)} combinadas até agora`, '#4F46E5')}${kpi('A mais', h1(t.extra), 'além da tolerância', '#0E8A5F')}${kpi('A menos', h1(t.falta), 'atrasos, saídas antes e faltas', '#D97706')}${kpi('Para corrigir', l.filter(r => cobra(r, P.pessoa, d)).length, 'dias incompletos', '#C0262D')}</div>
   ${l.some(r => r.prev.tem) ? '' : `<div class="pn" style="margin-bottom:16px"><div class="pn-b" style="font-size:13px"><b>Este mês não tem escala.</b> ${(() => { const f = P.escala.vigencias.map(v => v.desde).sort()[0]; return f ? `A escala começa em ${dma(f)}. Troque o mês acima para ver os horários combinados.` : 'Cadastre a escala em Equipe e escala.'; })()}</div></div>`}
   <div class="pn"><div class="scroll"><table class="tb"><tr><th>Dia</th><th>Combinado</th><th>Entrada</th><th>Intervalo</th><th>Saída</th><th>Trabalhadas</th><th>Diferença</th><th>Situação</th><th></th></tr>${l.map(r => `<tr${r.dia === hj ? ' style="outline:2px solid var(--brand);outline-offset:-2px"' : ''}><td style="white-space:nowrap"><b>${r.dia.slice(8)}</b> ${DS[C.semanaDia(r.dia)]}</td><td style="white-space:nowrap;color:var(--soft)">${r.prev.e ? r.prev.e + '–' + r.prev.s : r.prev.folga ? 'folga' : '—'}</td><td>${horas(r, 'entrada') || '—'}</td><td style="color:var(--soft)">${r.inter || '—'}</td><td>${horas(r, 'saida') || '—'}</td><td>${r.trab ? C.hhmm(r.trab) : '—'}</td><td style="color:var(--${r.dif < 0 ? 'bad' : r.dif > 0 ? 'ok' : 'mute'})">${r.dia <= hj && r.dif ? (r.dif > 0 ? '+' : '') + C.hhmm(r.dif) : '—'}</td><td>${cobra(r, P.pessoa, d) || !r.pend ? selo(r.status) : ''}</td><td style="text-align:right"><button class="btn sm" data-cor="${P.pessoa}|${r.dia}">Corrigir</button></td></tr>`).join('')}</table></div>
   <div class="pn-b" style="font-size:12.5px;color:var(--mute);line-height:1.55">* horário ajustado pela direção; o registro original do celular continua guardado. O intervalo não é registrado: a conta desconta o combinado na escala. Diferenças de até ${C.TOL_MARCA} minutos por registro e ${C.TOL_DIA} no dia não contam.</div></div>`;
  ligaSeletor(telaMes); ligaCorrigir();
}

/* ---------- correção: o original nunca é alterado ---------- */
function corrigir(pid, dia) {
  const { $, esc } = X, d = P.dados[dia.slice(0, 7)], p = pes(pid), r = calc(d, pid, dia), hist = d.ajustes.filter(a => a.pessoa === pid && a.dia === dia).sort((a, b) => a.ordem - b.ordem), orig = d.marcas.filter(m => m.pessoa === pid && m.dia === dia).sort((a, b) => a.hm < b.hm ? -1 : 1);
  const linhas = r.marcas.map(m => ({ ...m, novo: m.hm, tNovo: m.tipo })); const DR = $('#drawer');
  const quem = a => esc(a.porNome || a.atualizadoPor), desc = a => a.acao === 'incluir' ? `incluiu ${a.tipo === 'entrada' ? 'entrada' : 'saída'} ${a.hm}` : a.acao === 'ocorrencia' ? (a.ocorrencia ? 'marcou ' + esc(a.ocorrencia) : 'tirou a ocorrência') : a.acao === 'ignorar' ? `desconsiderou o registro ${(orig.find(o => o.id === a.alvo) || {}).hm || ''}` : 'desfez um ajuste';
  const des = () => {
    DR.innerHTML = `<div class="dh"><div style="flex:1"><h2>Corrigir ${DS[C.semanaDia(dia)]} ${dma(dia)}</h2><div style="font-size:13px;color:var(--soft)">${esc(p.nome)}${r.prev.e ? ` · combinado ${r.prev.e} às ${r.prev.s}` : r.prev.folga ? ' · folga' : ''}</div></div><button class="ibtn" id="dx" aria-label="Fechar">✕</button></div><div class="db">
    <label class="fl">Horários do dia</label>${linhas.map((m, i) => m.fora ? '' : `<div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;margin-bottom:8px"><select class="fin" data-t="${i}" aria-label="Tipo"><option value="entrada" ${m.tNovo === 'entrada' ? 'selected' : ''}>Entrada</option><option value="saida" ${m.tNovo === 'saida' ? 'selected' : ''}>Saída</option></select><input class="fin" type="time" data-h="${i}" value="${m.novo}" aria-label="Horário"><button class="ibtn" data-r="${i}" aria-label="Tirar">✕</button></div>`).join('') || '<div style="font-size:13px;color:var(--mute);margin-bottom:8px">Nenhum horário.</div>'}
    <div style="display:flex;gap:8px"><button class="btn sm" data-ad="entrada">+ Entrada</button><button class="btn sm" data-ad="saida">+ Saída</button></div>
    <label class="fl">Ocorrência</label><select class="fin" id="co"><option value="">Nenhuma</option>${C.OCORRENCIAS.map(o => `<option ${des.oc === o ? 'selected' : ''}>${o}</option>`).join('')}</select><div style="font-size:12px;color:var(--mute);margin-top:4px">Não escreva o motivo médico de um atestado.</div>
    <label class="fl">Motivo da correção</label><input class="fin" id="cm" maxlength="160" placeholder="Ex.: esqueceu de registrar a saída" value="${esc(des.mot || '')}">
    <label class="fl">Registro original do celular</label><div style="font-size:13px">${orig.map(o => `${o.tipo === 'entrada' ? 'Entrada' : 'Saída'} ${o.hm}${o.atraso > 10 ? ` <span style="color:var(--mute)">(enviado depois, sem internet)</span>` : ''}`).join('<br>') || '<span style="color:var(--mute)">Nenhum</span>'}</div>
    ${hist.length ? `<label class="fl">Histórico</label><div style="font-size:12.5px;color:var(--soft);line-height:1.6">${hist.map(a => `${quem(a)} ${desc(a)}. ${esc(a.motivo)}`).join('<br>')}</div>` : ''}</div>
    <div class="df"><button class="btn" id="dc">Cancelar</button><button class="btn pri" id="ds">Salvar correção</button></div>`;
    DR.classList.add('open'); $('#scrim').classList.add('open'); $('#dx').onclick = $('#dc').onclick = X.fecharGaveta;
    const g = () => { des.mot = $('#cm').value; des.oc = $('#co').value; };
    DR.querySelectorAll('[data-h]').forEach(i => i.onchange = () => linhas[i.dataset.h].novo = i.value); DR.querySelectorAll('[data-t]').forEach(i => i.onchange = () => linhas[i.dataset.t].tNovo = i.value);
    DR.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { g(); linhas[b.dataset.r].fora = true; des(); });
    DR.querySelectorAll('[data-ad]').forEach(b => b.onclick = () => { g(); linhas.push({ id: '', tNovo: b.dataset.ad, novo: b.dataset.ad === 'entrada' ? r.prev.e || '' : r.prev.s || '' }); des(); });
    $('#ds').onclick = salvar;
  };
  des.oc = r.ocorrencia;
  async function salvar() {
    const motivo = $('#cm').value.trim(), oc = $('#co').value, ops = [], tira = m => ops.push({ acao: m.origem === 'app' ? 'ignorar' : 'desfazer', alvo: m.id, tipo: '', hm: '', ocorrencia: '' }), poe = m => ops.push({ acao: 'incluir', alvo: '', tipo: m.tNovo, hm: m.novo, ocorrencia: '' });
    for (const m of linhas) { if (!m.id) { if (!m.fora) { if (!m.novo) return X.toast('Preencha todos os horários'); poe(m); } } else if (m.fora) tira(m); else if (m.novo !== m.hm || m.tNovo !== m.tipo) { if (!m.novo) return X.toast('Preencha todos os horários'); tira(m); poe(m); } }
    if (oc !== r.ocorrencia) ops.push({ acao: 'ocorrencia', alvo: '', tipo: '', hm: '', ocorrencia: oc });
    if (!ops.length) return X.toast('Nada mudou'); if (motivo.length < 4) { X.toast('Escreva o motivo da correção'); return $('#cm').focus(); }
    const { F, db } = X, b = F.writeBatch(db), txt = l => l.map(m => (m.tipo || m.tNovo) === 'entrada' ? 'E ' + (m.novo || m.hm) : 'S ' + (m.novo || m.hm)).join(' · ');
    ops.forEach((o, i) => b.set(F.doc(F.collection(db, 'ponto_ajustes')), X.assina({ pessoa: pid, dia, ...o, motivo, passo: i, porNome: X.S.me.nome })));
    X.auditDoc(b, 'ponto', 'Corrigiu o ponto', `${curto(p)} · ${dma(dia)} · ${motivo}`, [r.marcas.map(m => (m.tipo === 'entrada' ? 'E ' : 'S ') + m.hm).join(' · '), r.ocorrencia].filter(Boolean).join(' · ') || 'vazio', [linhas.filter(m => !m.fora).map(m => (m.tNovo === 'entrada' ? 'E ' : 'S ') + m.novo).join(' · '), oc].filter(Boolean).join(' · ') || 'vazio');
    $('#ds').disabled = true; try { await b.commit(); X.fecharGaveta(); X.toast('Correção salva'); await mes(dia.slice(0, 7), true); ({ hoje, mes: telaMes, folha })[P.aba](); } catch (e) { $('#ds').disabled = false; X.toast('Não foi possível salvar: ' + (e.code || e.message)); }
  }
  des();
}

/* ---------- folha para assinar ---------- */
const FOLHA_CSS = `.fp{background:#fff;color:#111;width:210mm;min-height:296mm;padding:11mm 12mm;font:10px/1.3 Arial,Helvetica,sans-serif;box-sizing:border-box;display:flex;flex-direction:column}
.fp h1{font-size:16px;margin:0}.fp .cab{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111;padding-bottom:5px}.fp .inf{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:3px 14px;margin:7px 0 8px;font-size:10.5px}
.fp table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}.fp th{background:#ECEDF3;font-size:9px;text-align:center;padding:4px 3px;border:1px solid #999}.fp td{border:1px solid #BBB;text-align:center;padding:0 3px;height:5.35mm}.fp td.e{text-align:left}.fp tr.fol td{background:#F5F5F8;color:#555}
.fp .tot{display:grid;grid-template-columns:repeat(6,1fr);border:1px solid #999;margin-top:7px}.fp .tot div{padding:4px 7px;border-right:1px solid #BBB}.fp .tot div:last-child{border:0}.fp .tot b{display:block;font-size:13px}
.fp .aj{margin-top:7px;font-size:9px;line-height:1.4}.fp .dec{margin-top:8px;font-size:10px}.fp .ass{display:grid;grid-template-columns:1fr 1fr;gap:26px;margin-top:auto;padding-top:15mm}.fp .ass div{border-top:1px solid #111;text-align:center;padding-top:4px}.fp .rod{margin-top:6px;font-size:8.5px;color:#555;display:flex;justify-content:space-between}`;
function folhaDe(pid) {
  const { esc } = X, p = pes(pid), d = P.dados[P.mes], hj = agora().dia, l = doMes(d, pid, P.mes), t = C.totais(l.filter(fechou)), aberto = P.mes >= hj.slice(0, 7), e = P.empresa;
  const aj = d.ajustes.filter(a => a.pessoa === pid).sort((a, b) => a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : a.ordem - b.ordem), orig = d.marcas, porDia = {};
  aj.forEach(a => { const k = a.dia + '|' + a.motivo + '|' + a.atualizadoPor; (porDia[k] = porDia[k] || { a, l: [] }).l.push(a.acao === 'ignorar' ? 'original ' + ((orig.find(o => o.id === a.alvo) || {}).hm || '') : a.acao === 'incluir' ? (a.tipo === 'entrada' ? 'entrada ' : 'saída ') + a.hm : a.acao === 'ocorrencia' ? (a.ocorrencia || 'sem ocorrência') : 'desfez ajuste'); });
  return `<section class="fp"><div class="cab"><div><h1>Folha de ponto · ${MES[+P.mes.slice(5) - 1]} de ${P.mes.slice(0, 4)}</h1><div>${esc(e.razao || 'Neon Escola de Música')}${e.cnpj ? ' · CNPJ ' + esc(e.cnpj) : ''}${e.endereco ? ' · ' + esc(e.endereco) : ''}</div></div>${aberto ? '<b>PARCIAL: mês em andamento</b>' : ''}</div>
  <div class="inf"><div>Funcionária: <b>${esc(p.nome)}</b></div><div>Cargo: ${esc(p.cargo || '____________________')}</div><div>CPF: ______________________</div></div>
  <table><tr><th style="width:15mm">Dia</th><th>Combinado</th><th>Entrada</th><th>Intervalo</th><th>Saída</th><th>Trabalhadas</th><th>A mais</th><th>A menos</th><th style="width:38mm">Observação</th></tr>
  ${l.map(r => { const v = r.dia <= hj, sem = v && r.pend && !cobra(r, pid, d); return `<tr class="${r.prev.folga && !r.marcas.length ? 'fol' : ''}"><td>${r.dia.slice(8)} ${DS[C.semanaDia(r.dia)]}</td><td>${r.prev.e ? r.prev.e + '–' + r.prev.s : r.prev.folga ? 'folga' : ''}</td><td>${horas(r, 'entrada')}</td><td>${r.inter ? r.inter + (r.interPre ? '†' : '') : ''}</td><td>${horas(r, 'saida')}</td><td>${r.trab ? C.hhmm(r.trab) : ''}</td><td>${v && r.dif > 0 ? C.hhmm(r.dif) : ''}</td><td>${v && r.dif < 0 ? C.hhmm(-r.dif) : ''}</td><td class="e">${r.ocorrencia ? esc(r.ocorrencia) : r.pend && !sem ? esc(r.status) : r.status === 'Trabalhou na folga' ? 'Trabalhou na folga' : ''}</td></tr>`; }).join('')}</table>
  <div class="tot"><div>Combinadas<b>${C.hhmm(t.prev)}</b></div><div>Trabalhadas<b>${C.hhmm(t.trab)}</b></div><div>Abonadas<b>${C.hhmm(t.abono)}</b></div><div>A mais<b>${C.hhmm(t.extra)}</b></div><div>A menos<b>${C.hhmm(t.falta)}</b></div><div>Depois das 22h<b>${C.hhmm(t.noturno)}</b></div></div>
  <div class="aj">† intervalo combinado na escala, não registrado. * horário ajustado.${Object.keys(porDia).length ? '<br><b>Ajustes:</b> ' + Object.values(porDia).map(({ a, l }) => `${dm(a.dia)}: ${l.join(', ')} (${esc(a.motivo)}; por ${esc((a.porNome || a.atualizadoPor).split(' ')[0])})`).join(' · ') : ''}</div>
  <div class="dec">Conferi os horários desta folha. Observações: ____________________________________________________________________________</div>
  <div class="ass"><div>${esc(p.nome)}<br>Data: ____/____/________</div><div>Pela escola<br>Data: ____/____/________</div></div>
  <div class="rod"><span>Controle interno de jornada · versão de teste</span><span>Emitida em ${dma(hj)} às ${agora().hm}</span></div></section>`;
}
function folha() {
  const { $ } = X, ids = P.pessoa === '*' ? ativos().map(p => p.id) : [P.pessoa]; if (!ids[0]) return $('#ptC').innerHTML = '<div class="pn empty">Cadastre a equipe primeiro.</div>';
  const pend = ids.reduce((n, id) => n + doMes(P.dados[P.mes], id, P.mes).filter(r => cobra(r, id, P.dados[P.mes])).length, 0), html = ids.map(folhaDe).join('');
  $('#ptC').innerHTML = `<style>${FOLHA_CSS}#ptF{display:grid;gap:18px;justify-items:center;overflow:auto;padding-bottom:10px}#ptF .fp{box-shadow:0 4px 24px rgba(16,20,40,.18)}</style>` + seletor(true) + (pend ? `<div class="pn" style="margin-bottom:14px"><div class="pn-b" style="font-size:13px"><b style="color:var(--bad)">${pend === 1 ? '1 dia incompleto' : pend + ' dias incompletos'}.</b> Corrija na aba Mês antes de imprimir para assinar.</div></div>` : '') + `<div id="ptF">${html}</div>`;
  $('#ptP').value = P.pessoa; ligaSeletor(folha);
  $('#ptPr').onclick = () => {
    document.querySelectorAll('.ptprint').forEach(x => x.remove()); const s = document.createElement('style'), v = document.createElement('div'); s.className = v.className = 'ptprint'; v.id = 'ptprint';
    s.textContent = FOLHA_CSS + '#ptprint{display:none}@media print{@page{size:A4 portrait;margin:0}html,body{background:#fff!important}body>*:not(#ptprint){display:none!important}#ptprint{display:block}.fp{break-after:page;-webkit-print-color-adjust:exact;print-color-adjust:exact}.fp:last-child{break-after:auto}}';
    v.innerHTML = html; document.head.append(s); document.body.append(v); const fim = () => { s.remove(); v.remove(); removeEventListener('afterprint', fim); }; addEventListener('afterprint', fim); setTimeout(() => print(), 60);
  };
}

/* ---------- equipe e escala ---------- */
function equipe() {
  const { $, esc } = X, vs = [...P.escala.vigencias].sort((a, b) => a.desde < b.desde ? 1 : -1);
  const semana = (s, p) => { let t = 0; const c = [1, 2, 3, 4, 5, 6, 0].map(d => { const h = (s[p.id] || {})[d]; if (!h || !h.e) return '<td style="color:var(--mute)">folga</td>'; t += C.min(h.s) - C.min(h.e) - (h.ii && h.fi ? C.min(h.fi) - C.min(h.ii) : 0); return `<td style="white-space:nowrap">${h.e}–${h.s}${h.ii ? `<div style="font-size:11px;color:var(--mute)">int. ${h.ii}–${h.fi}</div>` : ''}</td>`; }).join(''); return `<tr><td style="white-space:nowrap">${bola(p)}<b>${esc(curto(p))}</b></td>${c}<td><b>${h1(t)}</b></td></tr>`; };
  $('#ptC').innerHTML = `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Equipe</h2><div class="r"><button class="btn sm" id="pn">+ Adicionar pessoa</button></div></div>${P.pessoas.length ? `<div class="scroll"><table class="tb"><tr><th>Nome</th><th>Cargo</th><th>Começa a contar em</th><th>Senha</th><th>Situação</th><th></th></tr>${P.pessoas.map(p => `<tr><td>${bola(p)}<b>${esc(p.nome)}</b></td><td>${esc(p.cargo || '—')}</td><td>${p.inicio ? dma(p.inicio) : '—'}</td><td>${p.tam || 4} números</td><td>${p.ativo ? '<span class="pill p-ok">Ativa</span>' : '<span class="pill np">Inativa</span>'}</td><td style="text-align:right"><button class="btn sm" data-ed="${p.id}">Editar</button></td></tr>`).join('')}</table></div>` : '<div class="pn-b" style="font-size:13px;color:var(--soft)">Adicione quem vai registrar o ponto. Depois cadastre a escala.</div>'}</div>
  <div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Escala</h2><div class="r"><button class="btn sm" id="en" ${P.pessoas.length ? '' : 'disabled'}>+ Nova escala</button></div></div>${vs.length ? vs.map((v, i) => `<div class="pn-b" style="padding-bottom:4px;display:flex;gap:10px;align-items:center"><b>A partir de ${dma(v.desde)}</b>${C.vigente(P.escala, agora().dia) === v ? '<span class="pill p-ok">valendo</span>' : ''}<button class="btn sm" data-ev="${v.desde}" style="margin-left:auto">Editar</button></div>${v.semanas.map((s, k) => `<div class="scroll"><table class="tb"><tr><th>Semana ${k + 1}</th>${[1, 2, 3, 4, 5, 6, 0].map(d => `<th>${DSL[d]}</th>`).join('')}<th>Total</th></tr>${P.pessoas.filter(p => p.ativo || s[p.id]).map(p => semana(s, p)).join('')}</table></div>`).join('')}`).join('') + '<div class="pn-b" style="font-size:12.5px;color:var(--mute)">As semanas se revezam a partir da segunda-feira indicada. Para mudar a escala no futuro, crie uma nova: a antiga continua valendo para os meses passados.</div>' : '<div class="pn-b" style="font-size:13px;color:var(--soft)">Nenhuma escala ainda.</div>'}</div>
  <div class="g c11"><div class="pn"><div class="pn-h"><h2>Dados da escola na folha</h2></div><div class="pn-b"><label class="fl">Razão social</label><input class="fin" id="er" value="${esc(P.empresa.razao || '')}"><label class="fl">CNPJ</label><input class="fin" id="ec" value="${esc(P.empresa.cnpj || '')}"><label class="fl">Endereço</label><input class="fin" id="ee" value="${esc(P.empresa.endereco || '')}"><div style="text-align:right;margin-top:12px"><button class="btn pri" id="es">Salvar</button></div></div></div>
  <div class="pn"><div class="pn-h"><h2>Instalar no iPhone da escola</h2></div><div class="pn-b" style="font-size:13px;line-height:1.7;color:var(--soft)">1. Em Configurações, adicione um usuário com o perfil <b>Aparelho de ponto</b>.<br>2. No Safari do iPhone, abra <b>neoneventos.github.io/gestao/ponto/</b>.<br>3. Toque em Compartilhar › Adicionar à Tela de Início.<br>4. Abra pelo ícone e conecte com o e-mail do aparelho.<br>5. Deixe a hora do iPhone em automático.</div></div></div>`;
  $('#pn').onclick = () => gavPessoa(); X.M().querySelectorAll('[data-ed]').forEach(b => b.onclick = () => gavPessoa(pes(b.dataset.ed))); $('#en').onclick = () => editaEscala(); X.M().querySelectorAll('[data-ev]').forEach(b => b.onclick = () => editaEscala(P.escala.vigencias.find(v => v.desde === b.dataset.ev)));
  $('#es').onclick = () => gravar(b => { const n = { razao: $('#er').value.trim(), cnpj: $('#ec').value.trim(), endereco: $('#ee').value.trim() }; b.set(X.F.doc(X.db, 'ponto_config', 'empresa'), X.assina({ ...n })); X.auditDoc(b, 'ponto', 'Alterou os dados da folha', 'Dados da escola', '', ''); });
}
async function gravar(f) { const b = X.F.writeBatch(X.db); f(b); try { await b.commit(); X.fecharGaveta(); X.toast('Salvo'); await recarrega(); return true; } catch (e) { X.toast('Não foi possível salvar: ' + (e.code === 'permission-denied' ? 'publique as regras novas no Firebase' : e.code || e.message)); return false; } }
function gavPessoa(p) {
  const { $, esc } = X, DR = $('#drawer'), cor = p ? p.cor : CORES[P.pessoas.length % CORES.length];
  DR.innerHTML = `<div class="dh"><div style="flex:1"><h2>${p ? 'Editar pessoa' : 'Adicionar pessoa'}</h2></div><button class="ibtn" id="dx" aria-label="Fechar">✕</button></div><div class="db"><label class="fl">Nome completo</label><input class="fin" id="gn" value="${esc(p ? p.nome : '')}"><label class="fl">Cargo</label><input class="fin" id="gc" value="${esc(p ? p.cargo || '' : '')}"><label class="fl">Começa a contar em</label><input class="fin" id="gi" type="date" value="${p ? p.inicio || '' : agora().dia}"><div style="font-size:12px;color:var(--mute);margin-top:4px">Dias antes desta data não aparecem como falta de registro.</div>
  <label class="fl">Cor no app</label><input type="color" id="gk" value="${esc(cor)}" style="width:60px;height:36px;border:1px solid var(--line);border-radius:8px;background:none"><label class="fl">${p ? 'Trocar a senha do ponto' : 'Senha do ponto'}</label><input class="fin" id="gs" type="password" inputmode="numeric" autocomplete="new-password" maxlength="6" placeholder="${p ? 'Deixe vazio para manter' : '4 a 6 números'}"><div style="font-size:12px;color:var(--mute);margin-top:4px">O melhor é a própria pessoa digitar. O sistema não guarda a senha, então, se ela esquecer, crie outra.</div>
  ${p ? `<label style="display:flex;gap:8px;align-items:center;margin-top:16px"><input type="checkbox" id="ga" ${p.ativo ? 'checked' : ''}> Aparece no app</label>` : ''}</div><div class="df"><button class="btn" id="dc">Cancelar</button><button class="btn pri" id="ds">Salvar</button></div>`;
  DR.classList.add('open'); $('#scrim').classList.add('open'); $('#dx').onclick = $('#dc').onclick = X.fecharGaveta;
  $('#ds').onclick = async () => {
    const nome = $('#gn').value.trim(), s = $('#gs').value; if (nome.length < 2) return X.toast('Preencha o nome'); if ((s || !p) && !/^\d{4,6}$/.test(s)) return X.toast('A senha precisa ter de 4 a 6 números');
    const n = { nome, cargo: $('#gc').value.trim(), inicio: $('#gi').value, cor: $('#gk').value, ativo: p ? $('#ga').checked : true, ordem: p ? p.ordem || 0 : P.pessoas.length + 1, ...(s ? await novaSenha(s) : { sal: p.sal, codigo: p.codigo, tam: p.tam }) };
    $('#ds').disabled = true; const ok = await gravar(b => { const r = p ? X.F.doc(X.db, 'ponto_pessoas', p.id) : X.F.doc(X.F.collection(X.db, 'ponto_pessoas')); b.set(r, X.assina(n)); X.auditDoc(b, 'ponto', p ? 'Editou pessoa do ponto' : 'Adicionou pessoa ao ponto', nome, '', s && p ? 'senha trocada' : ''); }); if (!ok && $('#ds')) $('#ds').disabled = false;
  };
}
function editaEscala(v) {
  const { $, esc } = X, l = ativos(), E = v ? JSON.parse(JSON.stringify(v)) : { desde: C.segunda(C.mais(agora().dia, 7)), semanas: [{}] };
  const des = () => {
    $('#ptC').innerHTML = `<div class="pn"><div class="pn-h"><h2>${v ? 'Editar escala' : 'Nova escala'}</h2><div class="r"><button class="btn sm" id="xc">Cancelar</button><button class="btn sm pri" id="xs">Salvar escala</button></div></div><div class="pn-b" style="display:flex;flex-wrap:wrap;gap:10px 18px;align-items:end"><div><label class="fl">Semana 1 começa na segunda-feira</label><input class="fin" type="date" id="xd" value="${E.desde}" style="width:170px"></div><button class="btn sm" id="xm">+ Semana no rodízio</button>${E.semanas.length > 1 ? '<button class="btn sm" id="xr">Tirar a última semana</button>' : ''}<button class="btn sm" id="xi">Colar escala pronta</button></div>
    ${E.semanas.map((s, k) => l.map(p => { let t = 0; const ln = [1, 2, 3, 4, 5, 6, 0].map(d => { const h = (s[p.id] || {})[d] || {}; if (h.e && h.s) t += C.min(h.s) - C.min(h.e) - (h.ii && h.fi ? C.min(h.fi) - C.min(h.ii) : 0); const c = (q, n) => `<td><input class="fin" type="time" aria-label="${n}, ${DSL[d]}" data-c="${k}|${p.id}|${d}|${q}" value="${h[q] || ''}" style="min-width:96px"></td>`; return `<tr><td>${DSL[d]}</td>${c('e', 'Entrada')}${c('ii', 'Início do intervalo')}${c('fi', 'Fim do intervalo')}${c('s', 'Saída')}</tr>`; }).join(''); return `<div class="pn-b" style="padding-bottom:4px"><b>Semana ${k + 1} · ${bola(p)}${esc(p.nome)}</b> <span style="color:var(--${t > 2520 ? 'bad' : 'mute'})">${h1(t)} na semana${t > 2520 ? ', acima das 42h' : ''}</span></div><div class="scroll"><table class="tb"><tr><th>Dia</th><th>Entrada</th><th>Início do intervalo</th><th>Fim do intervalo</th><th>Saída</th></tr>${ln}</table></div>`; }).join('')).join('')}<div class="pn-b" style="font-size:12.5px;color:var(--mute)">Deixe o dia vazio para folga.</div></div>`;
    $('#xc').onclick = () => equipe(); $('#xd').onchange = e => { if (e.target.value) { E.desde = C.segunda(e.target.value); e.target.value = E.desde; } }; $('#xm').onclick = () => { E.semanas.push({}); des(); }; if ($('#xr')) $('#xr').onclick = () => { E.semanas.pop(); des(); };
    X.M().querySelectorAll('[data-c]').forEach(i => i.onchange = () => { const [k, p, d, q] = i.dataset.c.split('|'), s = E.semanas[k]; s[p] = s[p] || {}; s[p][d] = s[p][d] || {}; s[p][d][q] = i.value; }); $('#xi').onclick = colar; $('#xs').onclick = salvar;
  };
  function colar() {
    const DR = $('#drawer'); DR.innerHTML = `<div class="dh"><div style="flex:1"><h2>Colar escala pronta</h2></div><button class="ibtn" id="dx" aria-label="Fechar">✕</button></div><div class="db"><label class="fl">Texto da escala</label><textarea class="fin" id="xt" rows="14" style="font-family:ui-monospace,monospace;font-size:12px"></textarea></div><div class="df"><button class="btn pri" id="ds">Preencher</button></div>`; DR.classList.add('open'); $('#scrim').classList.add('open'); $('#dx').onclick = X.fecharGaveta;
    $('#ds').onclick = () => { try { const j = JSON.parse($('#xt').value), nm = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(' ')[0]; const sem = j.semanas.map(s => { const o = {}; Object.entries(s).forEach(([n, dias]) => { const p = l.find(q => nm(q.nome) === nm(n)); if (!p) throw new Error('Não achei "' + n + '" na equipe'); o[p.id] = {}; Object.entries(dias).forEach(([ds, h]) => ds.split(',').forEach(d => { if (!/^[0-6]$/.test(d) || h.some(x => x && C.min(x) == null)) throw new Error('Há um horário inválido'); o[p.id][d] = { e: h[0], ii: h[1] || '', fi: h[2] || '', s: h[3] }; })); }); return o; }); if (!/^\d{4}-\d{2}-\d{2}$/.test(j.desde)) throw new Error('Falta a data de início'); E.desde = C.segunda(j.desde); E.semanas = sem; X.fecharGaveta(); des(); X.toast('Confira e salve'); } catch (e) { X.toast(e instanceof SyntaxError ? 'O texto está incompleto. Copie de novo.' : e.message); } };
  }
  async function salvar() {
    for (const s of E.semanas) for (const p of Object.keys(s)) for (const d of Object.keys(s[p])) { const h = s[p][d]; if (!h.e && !h.s) { delete s[p][d]; continue; } if (!h.e || !h.s || C.min(h.s) <= C.min(h.e) || !h.ii !== !h.fi || (h.ii && (C.min(h.ii) < C.min(h.e) || C.min(h.fi) <= C.min(h.ii) || C.min(h.fi) > C.min(h.s)))) return X.toast(`Confira ${DSL[d]} de ${curto(pes(p))}: os horários não fecham`); }
    const outras = P.escala.vigencias.filter(x => x !== v); if (outras.some(x => x.desde === E.desde)) return X.toast('Já existe uma escala com essa data');
    const n = { vigencias: [...outras, E] }; await gravar(b => { b.set(X.F.doc(X.db, 'ponto_config', 'escala'), X.assina({ json: JSON.stringify(n) })); X.auditDoc(b, 'ponto', v ? 'Editou a escala' : 'Criou uma escala', 'A partir de ' + dma(E.desde), '', E.semanas.length + ' semana(s) no rodízio'); });
  }
  des();
}
