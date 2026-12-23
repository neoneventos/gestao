// Gestão Neon: PLANILHA DO PONTO (cópia de segurança e consulta)
// Copia do sistema para esta planilha, de hora em hora. Só LÊ o sistema: não há nenhum comando que grave ou apague lá.
// Os registros copiados nunca são apagados daqui: se um sumir do sistema, a linha fica e é marcada.
// Fica num projeto separado, preso à planilha. Rode primeiro "instalar".

const PROJETO = 'neon-gestao';
const FUSO_SP = 'America/Sao_Paulo';
const ABAS = { ini: 'Início', reg: 'Registros', cor: 'Correções', esc: 'Equipe e escala' };
const CAB = {
  reg: ['Dia', 'Hora', 'Pessoa', 'Tipo', 'Chegou ao sistema em', 'Demora para enviar (min)', 'Diferença do relógio (min)', 'Situação', 'Código'],
  cor: ['Feita em', 'Dia corrigido', 'Pessoa', 'O que mudou', 'Motivo', 'Feita por', 'Situação', 'Código'],
  mes: ['Dia', 'Semana', 'Pessoa', 'Combinado', 'Entrada', 'Intervalo', 'Saída', 'Trabalhadas', 'A mais', 'A menos', 'Situação', 'Corrigido']
};
const SUMIU = 'Não está mais no sistema';
const DSEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/* ---------- comandos ---------- */
function instalar() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(FUSO_SP); ss.setSpreadsheetLocale('pt_BR');
  atualizarPonto();
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'atualizarPonto') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('atualizarPonto').timeBased().everyHours(1).create();
  Logger.log('Tudo pronto. A planilha se atualiza sozinha a cada hora.');
}
function onOpen() { SpreadsheetApp.getUi().createMenu('Ponto Neon').addItem('Atualizar agora', 'atualizarPonto').addToUi(); }

function atualizarPonto() {
  const trava = LockService.getScriptLock(); if (!trava.tryLock(5000)) { Logger.log('Já há uma atualização em andamento.'); return; }
  try {
    const props = PropertiesService.getScriptProperties(), comeco = new Date(), ag = agora_(comeco);
    // 1. lê tudo antes de escrever: se a leitura falhar, a planilha fica como estava
    const pessoas = lista_('ponto_pessoas', ['nome', 'cargo', 'inicio', 'ativo', 'ordem']).sort((a, b) => (a.ordem || 0) - (b.ordem || 0) || a.nome.localeCompare(b.nome));
    const cfg = doc_('ponto_config/escala'), escala = cfg && cfg.json ? JSON.parse(cfg.json) : { vigencias: [] };
    const mesAtual = ag.dia.slice(0, 7), mesAntes = C.mais(mesAtual + '-01', -1).slice(0, 7);
    // o que chegou desde a última vez, de qualquer mês (com 1 dia de folga)
    const ult = props.getProperty('ULTIMA'), desde = ult ? new Date(+new Date(ult) - 864e5) : new Date(0);
    const novosM = chegou_('ponto_marcacoes', desde), novosA = chegou_('ponto_ajustes', desde);
    const meses = [...new Set([mesAntes, mesAtual, ...novosM.map(x => x.dia.slice(0, 7)), ...novosA.map(x => x.dia.slice(0, 7))])].sort(), dados = {};
    meses.forEach(m => { dados[m] = { marcas: mes_('ponto_marcacoes', m).map(marca_), ajustes: mes_('ponto_ajustes', m).map(ajuste_) }; });
    // 2. escreve
    const nome = id => (pessoas.find(p => p.id === id) || { nome: 'Pessoa removida' }).nome, junta = q => [].concat(...meses.map(m => dados[m][q]));
    const nr = acrescenta_(ABAS.reg, CAB.reg, junta('marcas').sort((a, b) => ms_(a.hora) - ms_(b.hora)), x => [dia_(x.dia), hora_(x.hm), tx_(nome(x.pessoa)), x.tipo === 'entrada' ? 'Entrada' : 'Saída', momento_(x.atualizadoEm), x.atraso, x.desvio, 'OK', x.id], 1, meses, ['dd/mm/yyyy', 'hh:mm', '@', '@', 'dd/mm/yyyy hh:mm', '0', '0', '@', '@']);
    const nc = acrescenta_(ABAS.cor, CAB.cor, junta('ajustes').sort((a, b) => a.ordem - b.ordem), x => [momento_(x.atualizadoEm), dia_(x.dia), tx_(nome(x.pessoa)), tx_(mudou_(x, dados[x.dia.slice(0, 7)])), tx_(x.motivo), tx_(x.porNome || x.atualizadoPor), 'OK', x.id], 2, meses, ['dd/mm/yyyy hh:mm', 'dd/mm/yyyy', '@', '@', '@', '@', '@', '@']);
    equipe_(pessoas, escala);
    meses.forEach(m => resumo_(m, dados[m], pessoas, escala, ag));
    inicio_(comeco, nr, nc); ordena_();
    props.setProperty('ULTIMA', comeco.toISOString());
    Logger.log('Planilha atualizada: ' + nr.novos + ' registros novos, ' + nc.novos + ' correções novas. Total: ' + nr.total + ' registros e ' + nc.total + ' correções.' + (nr.sumiu + nc.sumiu ? ' ATENÇÃO: ' + (nr.sumiu + nc.sumiu) + ' linhas não estão mais no sistema.' : ''));
  } finally { trava.releaseLock(); }
}

/* ---------- leitura do sistema (Firestore) ---------- */
function pede_(caminho, corpo) {
  const o = { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROJETO } };
  if (corpo) { o.method = 'post'; o.contentType = 'application/json'; o.payload = JSON.stringify(corpo); }
  let r; for (let i = 0; i < 3; i++) { r = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PROJETO + '/databases/(default)/documents' + caminho, o); if (r.getResponseCode() < 500 && r.getResponseCode() !== 429) break; Utilities.sleep(1500 * (i + 1)); }
  if (r.getResponseCode() === 404) return null;
  if (r.getResponseCode() !== 200) throw new Error('Não consegui ler o sistema (HTTP ' + r.getResponseCode() + '). ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}
function valor_(v) {
  if ('stringValue' in v) return v.stringValue; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue; if ('timestampValue' in v) return new Date(v.timestampValue); return null;
}
function obj_(d) { const o = { id: d.name.split('/').pop() }; Object.keys(d.fields || {}).forEach(k => { o[k] = valor_(d.fields[k]); }); return o; }
function doc_(c) { const d = pede_('/' + c); return d ? obj_(d) : null; }
// Pede só os campos citados: a senha das pessoas (mesmo embaralhada) nunca é lida.
function consulta_(q) { return pede_(':runQuery', { structuredQuery: q }).filter(x => x.document).map(x => obj_(x.document)); }
function lista_(col, campos) { return consulta_({ from: [{ collectionId: col }], select: { fields: campos.map(f => ({ fieldPath: f })) } }); }
function filtro_(campo, op, v) { return { fieldFilter: { field: { fieldPath: campo }, op: op, value: v } }; }
function mes_(col, m) { return consulta_({ from: [{ collectionId: col }], where: { compositeFilter: { op: 'AND', filters: [filtro_('dia', 'GREATER_THAN_OR_EQUAL', { stringValue: m + '-01' }), filtro_('dia', 'LESS_THAN_OR_EQUAL', { stringValue: m + '-31' })] } } }); }
function chegou_(col, t) { return consulta_({ from: [{ collectionId: col }], where: filtro_('atualizadoEm', 'GREATER_THAN_OR_EQUAL', { timestampValue: t.toISOString() }) }); }

/* ---------- conversões ---------- */
const ms_ = t => t ? +new Date(t) : 0;
const agora_ = d => ({ dia: Utilities.formatDate(d, FUSO_SP, 'yyyy-MM-dd'), hm: Utilities.formatDate(d, FUSO_SP, 'HH:mm') });
const marca_ = x => Object.assign(x, { atraso: Math.max(0, Math.round((ms_(x.atualizadoEm) - ms_(x.hora)) / 60000)), desvio: Math.round((ms_(x.enviadoEm) - ms_(x.atualizadoEm)) / 60000) });
const ajuste_ = x => Object.assign(x, { ordem: ms_(x.atualizadoEm) + (x.passo || 0) / 100 });
// Datas e horas entram como número, para não depender do idioma nem do fuso da planilha
const dia_ = d => { const [a, m, x] = d.split('-').map(Number); return Date.UTC(a, m - 1, x) / 864e5 + 25569; };
const hora_ = hm => C.min(hm) / 1440, dur_ = m => m ? m / 1440 : '';
const momento_ = t => { const a = agora_(new Date(t)); return dia_(a.dia) + hora_(a.hm) + 1e-7; }; // folga mínima para o minuto não arredondar para baixo
const br_ = d => d.slice(8) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
const tx_ = s => { s = String(s == null ? '' : s); return /^[=+\-@']/.test(s) ? "'" + s : s; }; // texto nunca vira fórmula
function mudou_(a, d) {
  const q = t => t === 'entrada' ? 'entrada' : 'saída';
  if (a.acao === 'incluir') return 'Incluiu ' + q(a.tipo) + ' ' + a.hm;
  if (a.acao === 'ignorar') { const o = d.marcas.find(m => m.id === a.alvo); return o ? 'Desconsiderou ' + q(o.tipo) + ' ' + o.hm + ' do celular' : 'Desconsiderou um registro do celular'; }
  if (a.acao === 'ocorrencia') return a.ocorrencia ? 'Marcou: ' + a.ocorrencia : 'Tirou a ocorrência';
  const o = d.ajustes.find(m => m.id === a.alvo); return o && o.hm ? 'Desfez ' + q(o.tipo) + ' ' + o.hm : 'Desfez uma correção';
}

/* ---------- escrita na planilha ---------- */
function aba_(nome, cab, larguras) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(); let s = ss.getSheetByName(nome);
  if (!s) {
    s = ss.insertSheet(nome); s.setHiddenGridlines(true);
    if (cab) { s.getRange(1, 1, 1, cab.length).setValues([cab]); cabecalho_(s.getRange(1, 1, 1, cab.length)); s.setFrozenRows(1); }
    (larguras || []).forEach((w, i) => s.setColumnWidth(i + 1, w));
    s.protect().setDescription('Preenchida pelo robô: corrija pelo sistema').setWarningOnly(true);
  }
  return s;
}
function cabecalho_(r) { r.setBackground('#0F1230').setFontColor('#FFFFFF').setFontWeight('bold').setVerticalAlignment('middle').setWrap(true); }

// Só acrescenta. Linha que já existe não muda, a não ser a coluna Situação.
function acrescenta_(nome, cab, itens, linha, colDia, meses, fmt) {
  const s = aba_(nome, cab, nome === ABAS.reg ? [95, 70, 230, 80, 150, 110, 110, 170, 280] : [140, 105, 230, 260, 280, 150, 170, 200]), n = cab.length, ate = s.getLastRow();
  const velhas = ate > 1 ? s.getRange(2, 1, ate - 1, n).getDisplayValues() : [], tem = {}, vivos = {}; velhas.forEach(v => { tem[v[n - 1]] = 1; }); itens.forEach(x => { vivos[x.id] = 1; });
  let sumiu = 0, mudou = false;
  const sit = velhas.map(v => {
    const p = v[colDia - 1].split('/'), m = p[2] + '-' + p[1]; let x = v[n - 2];
    if (v[n - 1] && meses.indexOf(m) >= 0) x = vivos[v[n - 1]] ? 'OK' : SUMIU;
    if (x === SUMIU) sumiu++; if (x !== v[n - 2]) mudou = true; return [x];
  });
  if (mudou) s.getRange(2, n - 1, sit.length, 1).setValues(sit);
  const novas = itens.filter(x => !tem[x.id]).map(linha);
  if (novas.length) { const r = s.getRange(ate + 1, 1, novas.length, n); r.setNumberFormats(novas.map(() => fmt)); r.setValues(novas); }
  return { novos: novas.length, total: velhas.length + novas.length, sumiu: sumiu };
}

function resumo_(m, d, pessoas, escala, ag) {
  const quem = pessoas.filter(p => (p.inicio || '').slice(0, 7) <= m && (p.ativo || d.marcas.some(x => x.pessoa === p.id) || d.ajustes.some(x => x.pessoa === p.id)));
  const existe = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(m); if (!quem.length && !existe) return;
  const n = CAB.mes.length, s = aba_(m, null, [95, 70, 230, 110, 120, 110, 120, 100, 80, 80, 170, 90]), tot = [], linhas = [];
  quem.forEach(p => {
    const l = C.diasDoMes(m).filter(x => x <= ag.dia && (!p.inicio || x >= p.inicio)).map(x => C.calcDia(escala, p.id, x, d.marcas.filter(y => y.pessoa === p.id && y.dia === x), d.ajustes.filter(y => y.pessoa === p.id && y.dia === x), ag));
    // hoje só entra na soma depois da saída (mesma regra da tela Mês)
    const t = C.totais(l.filter(r => r.dia < ag.dia || (r.marcas.length ? !r.aberta : !r.prev.min || !!r.ocorrencia)));
    tot.push([tx_(p.nome), dur_(t.prev), dur_(t.trab), dur_(t.abono), dur_(t.extra), dur_(t.falta), dur_(t.noturno), l.filter(r => r.pend).length]);
    const hs = (r, q) => r.marcas.filter(x => x.tipo === q).map(x => x.hm + (x.origem === 'ajuste' ? '*' : '')).join(' · ');
    l.forEach(r => linhas.push([dia_(r.dia), DSEM[C.semanaDia(r.dia)], tx_(p.nome), r.prev.e ? r.prev.e + '–' + r.prev.s : r.prev.folga ? 'folga' : '', hs(r, 'entrada'), r.inter || '', hs(r, 'saida'), dur_(r.trab), r.dif > 0 ? dur_(r.dif) : '', r.dif < 0 ? dur_(-r.dif) : '', r.status || '', r.ajustado ? 'sim' : '']));
  });
  const h = '[h]:mm', topo = ['Pessoa', 'Combinadas', 'Trabalhadas', 'Abonadas', 'A mais', 'A menos', 'Depois das 22h', 'Dias para corrigir'];
  s.clear(); s.setFrozenRows(0);
  s.getRange(1, 1).setValue(MESES[+m.slice(5) - 1] + ' de ' + m.slice(0, 4) + (m === ag.dia.slice(0, 7) ? ' (parcial, até ' + br_(ag.dia) + ')' : '')).setFontSize(14).setFontWeight('bold');
  s.getRange(3, 3, 1, 8).setValues([topo]); cabecalho_(s.getRange(3, 3, 1, 8));
  if (tot.length) { const r = s.getRange(4, 3, tot.length, 8); r.setNumberFormats(tot.map(() => ['@', h, h, h, h, h, h, '0'])); r.setValues(tot); }
  const l0 = 5 + tot.length; s.getRange(l0, 1, 1, n).setValues([CAB.mes]); cabecalho_(s.getRange(l0, 1, 1, n));
  if (linhas.length) {
    const r = s.getRange(l0 + 1, 1, linhas.length, n); r.setNumberFormats(linhas.map(() => ['dd/mm/yyyy', '@', '@', '@', '@', '@', '@', h, h, h, '@', '@'])); r.setValues(linhas);
    r.setBackgrounds(linhas.map(x => Array(n).fill(/^(Sem registro|Falta a saída|Conferir registros|Falta)$/.test(x[10]) ? '#FDE8EA' : x[3] === 'folga' ? '#F4F5F9' : '#FFFFFF')));
  }
  s.getRange(l0 + linhas.length + 2, 1).setValue('* horário corrigido pela direção. O intervalo é o combinado na escala, não registrado. Para corrigir, use o sistema: esta aba é refeita a cada hora.').setFontColor('#6B7080').setFontSize(9);
}

function equipe_(pessoas, escala) {
  const s = aba_(ABAS.esc, null, [230, 200, 130, 100, 110, 110, 110, 110]), l = [], cabs = [], vz = a => a.concat(Array(8 - a.length).fill('')), nome = id => (pessoas.find(p => p.id === id) || { nome: 'Pessoa removida' }).nome;
  cabs.push(l.length); l.push(vz(['Pessoa', 'Cargo', 'Conta a partir de', 'Situação']));
  pessoas.forEach(p => l.push(vz([tx_(p.nome), tx_(p.cargo || ''), p.inicio ? br_(p.inicio) : '', p.ativo ? 'Ativa' : 'Inativa'])));
  l.push(vz([])); cabs.push(l.length); l.push(['Pessoa', 'Escala a partir de', 'Semana do rodízio', 'Dia', 'Entrada', 'Início do intervalo', 'Fim do intervalo', 'Saída']);
  [...(escala.vigencias || [])].sort((a, b) => a.desde < b.desde ? 1 : -1).forEach(v => v.semanas.forEach((sem, k) => Object.keys(sem).forEach(pid => [1, 2, 3, 4, 5, 6, 0].forEach(d => { const h = sem[pid][d]; if (h && h.e) l.push([tx_(nome(pid)), br_(v.desde), 'Semana ' + (k + 1), DSEM[d], h.e, h.ii || '', h.fi || '', h.s]); }))));
  s.clear(); const r = s.getRange(1, 1, l.length, 8); r.setNumberFormats(l.map(() => Array(8).fill('@'))); r.setValues(l); cabs.forEach(i => cabecalho_(s.getRange(i + 1, 1, 1, 8)));
}

function inicio_(quando, nr, nc) {
  const s = aba_(ABAS.ini, null, [230, 560]), sumiu = nr.sumiu + nc.sumiu;
  const l = [['Ponto Neon', ''], ['Cópia automática do Gestão Neon', ''], ['', ''], ['Última atualização', momento_(quando)], ['Registros copiados', nr.total], ['Correções copiadas', nc.total], ['Conferência', sumiu ? sumiu + ' linhas não estão mais no sistema. Procure "' + SUMIU + '" em Registros e Correções.' : 'Tudo o que está aqui também está no sistema'], ['', ''],
    ['Como usar', 'Só para consulta. Para corrigir um horário, use a página Ponto do sistema.'], ['Se a data acima parar', 'A atualização é de hora em hora. Se passar de 3 horas, use o menu Ponto Neon › Atualizar agora.'], ['Registros', 'Tudo o que saiu do celular, sem nenhuma mudança. Nunca é apagado daqui.'], ['Correções', 'O que a direção corrigiu, com motivo e autor.'], ['Uma aba por mês', 'Horas de cada dia e totais, já com as correções.'], ['Privacidade', 'Tem horários da equipe. Compartilhe só com a diretoria, como Leitor.']];
  s.clear(); const r = s.getRange(1, 1, l.length, 2); r.setNumberFormats(l.map((x, i) => ['@', i === 3 ? 'dd/mm/yyyy hh:mm' : i === 4 || i === 5 ? '0' : '@'])); r.setValues(l); r.setWrap(true).setVerticalAlignment('top').setHorizontalAlignment('left');
  s.getRange(1, 1).setFontSize(18).setFontWeight('bold'); s.getRange(4, 1, l.length - 3, 1).setFontWeight('bold'); if (sumiu) s.getRange(7, 2).setFontColor('#C0262D').setFontWeight('bold');
}

// Início, meses (mais novo primeiro), Registros, Correções, Equipe. Tira a aba vazia que vem na planilha nova.
function ordena_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ['Página1', 'Sheet1', 'Planilha1'].forEach(n => { const s = ss.getSheetByName(n); if (s && s.getLastRow() === 0) ss.deleteSheet(s); });
  const nomes = ss.getSheets().map(s => s.getName()), ms = nomes.filter(n => /^\d{4}-\d{2}$/.test(n)).sort().reverse(), quer = [ABAS.ini, ...ms, ABAS.reg, ABAS.cor, ABAS.esc].filter(n => nomes.indexOf(n) >= 0);
  if (quer.every((n, i) => nomes[i] === n)) return;
  quer.forEach((n, i) => { ss.setActiveSheet(ss.getSheetByName(n)); ss.moveActiveSheet(i + 1); }); ss.setActiveSheet(ss.getSheetByName(ABAS.ini));
}

/* ---------- cópia diária em Excel para o OneDrive (por e-mail + Power Automate) ---------- */
// O endereço fica na propriedade do script EMAIL_COPIA, nunca no código.
function ligarCopiaDiaria() {
  enviarCopia();
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'enviarCopia') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('enviarCopia').timeBased().everyDays(1).atHour(23).inTimezone(FUSO_SP).create();
  Logger.log('Pronto. A cópia em Excel será enviada todo dia, entre 23h e meia-noite.');
}
function enviarCopia() {
  const para = (PropertiesService.getScriptProperties().getProperty('EMAIL_COPIA') || '').trim();
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(para)) throw new Error('Falta a propriedade EMAIL_COPIA, com um único endereço de e-mail.');
  atualizarPonto(); SpreadsheetApp.flush();
  const ag = agora_(new Date()), x = excel_();
  MailApp.sendEmail({ to: para, subject: 'Ponto Neon - copia automatica', body: 'Cópia do ponto em ' + br_(ag.dia) + ' às ' + ag.hm + '. Mensagem do robô: o Power Automate salva o anexo no OneDrive.', attachments: [x], name: 'Ponto Neon' });
  Logger.log('Cópia enviada (' + Math.round(x.getBytes().length / 1024) + ' KB).');
}
// Monta o .xlsx aqui mesmo, para o robô não precisar de permissão sobre o Google Drive.
function excel_() {
  const X = t => String(t).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = n => { let r = ''; for (n++; n; n = Math.floor((n - 1) / 26)) r = String.fromCharCode(65 + (n - 1) % 26) + r; return r; };
  const NF = { 'dd/mm/yyyy': 164, 'dd/mm/yyyy hh:mm': 165, 'hh:mm': 166, '[h]:mm': 167, '0': 1 }, fundos = [], est = [], idx = {};
  const estilo = (f, bg, neg) => { const k = f + '|' + bg + '|' + neg; if (!(k in idx)) { let b = 0; if (bg !== '#ffffff') { b = fundos.indexOf(bg); if (b < 0) b = fundos.push(bg) - 1; b += 2; } idx[k] = est.push([NF[f] || 0, b, bg === '#0f1230' ? 2 : neg ? 1 : 0]); } return idx[k]; };
  const h = t => { const p = /^(\d+):(\d{2})/.exec(t); return p ? (+p[1] * 60 + +p[2]) / 1440 : null; };
  const num = (t, f) => { // usa o que está escrito na célula, para não depender de fuso
    if (f === '0') return /^-?\d+$/.test(t) ? +t : null; if (f === 'hh:mm' || f === '[h]:mm') return h(t);
    const p = /^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{1,2}:\d{2}))?/.exec(t); return p && /^dd/.test(f) ? dia_(p[3] + '-' + p[2] + '-' + p[1]) + (p[4] ? h(p[4]) : 0) : null;
  };
  const abas = SpreadsheetApp.getActiveSpreadsheet().getSheets().filter(s => s.getLastRow() > 0), arq = [], ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const poe = (nome, xml) => arq.push(Utilities.newBlob(cab + xml, 'application/xml', nome));
  abas.forEach((s, i) => {
    const nl = s.getLastRow(), nc = s.getLastColumn(), r = s.getRange(1, 1, nl, nc), v = r.getDisplayValues(), f = r.getNumberFormats(), b = r.getBackgrounds(), w = r.getFontWeights();
    const linhas = v.map((l, y) => '<row r="' + (y + 1) + '">' + l.map((t, x) => {
      const e = estilo(f[y][x], b[y][x].toLowerCase(), w[y][x] === 'bold'), ref = col(x) + (y + 1), n = t === '' ? null : num(t, f[y][x]);
      return t === '' ? (e ? '<c r="' + ref + '" s="' + e + '"/>' : '') : n !== null ? '<c r="' + ref + '" s="' + e + '"><v>' + n + '</v></c>' : '<c r="' + ref + '" s="' + e + '" t="inlineStr"><is><t xml:space="preserve">' + X(t) + '</t></is></c>';
    }).join('') + '</row>').join('');
    const larg = Array.from({ length: nc }, (_, x) => '<col min="' + (x + 1) + '" max="' + (x + 1) + '" width="' + Math.round(s.getColumnWidth(x + 1) / 7) + '" customWidth="1"/>').join(''), fr = s.getFrozenRows();
    poe('xl/worksheets/sheet' + (i + 1) + '.xml', '<worksheet ' + ns + '><sheetViews><sheetView showGridLines="0" workbookViewId="0"' + (i ? '' : ' tabSelected="1"') + '>' + (fr ? '<pane ySplit="' + fr + '" topLeftCell="A' + (fr + 1) + '" activePane="bottomLeft" state="frozen"/>' : '') + '</sheetView></sheetViews><cols>' + larg + '</cols><sheetData>' + linhas + '</sheetData></worksheet>');
  });
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PR = 'http://schemas.openxmlformats.org/package/2006/relationships', CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  poe('xl/styles.xml', '<styleSheet ' + ns + '><numFmts count="4"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy\\ hh:mm"/><numFmt numFmtId="166" formatCode="hh:mm"/><numFmt numFmtId="167" formatCode="[h]:mm"/></numFmts><fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="' + (fundos.length + 2) + '"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + fundos.map(c => '<fill><patternFill patternType="solid"><fgColor rgb="FF' + c.slice(1).toUpperCase() + '"/><bgColor indexed="64"/></patternFill></fill>').join('') + '</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + (est.length + 1) + '"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' + est.map(e => '<xf numFmtId="' + e[0] + '" fontId="' + e[2] + '" fillId="' + e[1] + '" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="top"' + (e[2] === 2 ? ' wrapText="1"' : '') + '/></xf>').join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
  poe('xl/workbook.xml', '<workbook ' + ns + ' xmlns:r="' + R + '"><sheets>' + abas.map((s, i) => '<sheet name="' + X(s.getName()) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>');
  poe('xl/_rels/workbook.xml.rels', '<Relationships xmlns="' + PR + '">' + abas.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + R + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (abas.length + 1) + '" Type="' + R + '/styles" Target="styles.xml"/></Relationships>');
  poe('_rels/.rels', '<Relationships xmlns="' + PR + '"><Relationship Id="rId1" Type="' + R + '/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  poe('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + CT + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + CT + 'styles+xml"/>' + abas.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + CT + 'worksheet+xml"/>').join('') + '</Types>');
  return Utilities.zip(arq.reverse(), 'Ponto Neon.xlsx').setContentType('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').setName('Ponto Neon.xlsx');
}

/* ---------- contas do ponto: cópia exata de ponto/calc.js ---------- */
const C = (() => {
// Contas do ponto: puras, sem tela e sem banco. Usadas pela página do sistema (e testadas à parte).
const FUSO = 'America/Sao_Paulo';
const p2 = n => String(n).padStart(2, '0');
const min = hm => { const m = /^(\d{1,2}):(\d{2})$/.exec(hm || ''); return m ? +m[1] * 60 + +m[2] : null; };
const hhmm = m => { const s = m < 0 ? '-' : ''; m = Math.abs(Math.round(m)); return s + p2(Math.floor(m / 60)) + ':' + p2(m % 60); };
const utc = d => { const [a, m, x] = d.split('-').map(Number); return Date.UTC(a, m - 1, x); };
const semanaDia = d => new Date(utc(d)).getUTCDay();
const mais = (d, n) => new Date(utc(d) + n * 864e5).toISOString().slice(0, 10);
const segunda = d => mais(d, -((semanaDia(d) + 6) % 7));
const diasDoMes = mes => { const [a, m] = mes.split('-').map(Number), n = new Date(Date.UTC(a, m, 0)).getUTCDate(); return Array.from({ length: n }, (_, i) => mes + '-' + p2(i + 1)); };
// Dia e hora no fuso de São Paulo, seja qual for o fuso do aparelho
function local(data) {
  const p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(data).forEach(x => p[x.type] = x.value);
  return { dia: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}`, seg: p.second };
}

// escala = { vigencias: [{ desde: 'AAAA-MM-DD', semanas: [ { idPessoa: { '1': {e,s,ii,fi}, ... } }, ... ] }] }
// As semanas se repetem em rodízio a partir da segunda-feira de "desde".
function vigente(escala, dia) { return ((escala && escala.vigencias) || []).filter(v => v.desde <= dia).sort((a, b) => a.desde < b.desde ? 1 : -1)[0] || null; }
function qualSemana(escala, dia) { const v = vigente(escala, dia); if (!v || !v.semanas.length) return null; return Math.floor((utc(segunda(dia)) - utc(segunda(v.desde))) / (7 * 864e5)) % v.semanas.length; }
function previsto(escala, pid, dia) {
  const v = vigente(escala, dia); if (!v) return { tem: false, min: 0 };
  const h = ((v.semanas[qualSemana(escala, dia)] || {})[pid] || {})[semanaDia(dia)];
  if (!h || !h.e || !h.s) return { tem: true, folga: true, min: 0 };
  const inter = h.ii && h.fi ? min(h.fi) - min(h.ii) : 0;
  return { tem: true, folga: false, e: h.e, s: h.s, ii: h.ii || '', fi: h.fi || '', inter, min: min(h.s) - min(h.e) - inter };
}

// O registro do celular nunca muda. Ajustes são linhas à parte: incluir, ignorar, ocorrencia, desfazer.
function efetivas(marcas, ajustes) {
  const aj = [...ajustes].sort((a, b) => (a.ordem || 0) - (b.ordem || 0)), fora = new Set(aj.filter(a => a.acao === 'ignorar' || a.acao === 'desfazer').map(a => a.alvo));
  const l = marcas.filter(m => !fora.has(m.id)).map(m => ({ id: m.id, tipo: m.tipo, hm: m.hm, origem: 'app', atraso: m.atraso, desvio: m.desvio }));
  aj.filter(a => a.acao === 'incluir' && !fora.has(a.id)).forEach(a => l.push({ id: a.id, tipo: a.tipo, hm: a.hm, origem: 'ajuste', motivo: a.motivo }));
  const oc = aj.filter(a => a.acao === 'ocorrencia' && !fora.has(a.id)).pop();
  return { marcas: l.sort((a, b) => min(a.hm) - min(b.hm) || (a.tipo === 'entrada' ? -1 : 1)), ocorrencia: oc ? oc.ocorrencia : '' };
}

const TOL_MARCA = 5, TOL_DIA = 10; // CLT art. 58 §1º
const ABONA = ['Feriado', 'Férias', 'Atestado', 'Recesso', 'Folga combinada', 'Outro (abonado)'];
const OCORRENCIAS = [...ABONA, 'Falta'];

function calcDia(escala, pid, dia, marcas, ajustes, agora) {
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
function totais(dias) {
  const t = { prev: 0, trab: 0, extra: 0, falta: 0, noturno: 0, abono: 0, pend: 0, dias: 0, oc: {} };
  dias.forEach(d => { t.prev += d.prev.min; t.trab += d.trab; if (d.dif > 0) t.extra += d.dif; if (d.dif < 0) t.falta -= d.dif; t.noturno += d.noturno; if (ABONA.includes(d.ocorrencia)) t.abono += Math.max(0, d.prev.min - d.trab); if (d.pend) t.pend++; if (d.marcas.length) t.dias++; if (d.ocorrencia) t.oc[d.ocorrencia] = (t.oc[d.ocorrencia] || 0) + 1; });
  return t;
}
return { FUSO, min, hhmm, semanaDia, mais, segunda, diasDoMes, local, vigente, qualSemana, previsto, efetivas, TOL_MARCA, ABONA, OCORRENCIAS, calcDia, totais, TOL_DIA };
})();
