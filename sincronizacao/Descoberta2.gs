/**
 * Descoberta 2 (SÓ LEITURA): resume leads, matrículas e faturas por mês, sem nomes de alunos ou leads.
 * Mostra: quem criou e quem atende os leads, origem, estágio do funil, motivos de arquivamento,
 * matrículas novas por mês e faturas pagas por mês. Nada é gravado em lugar nenhum.
 * Rode a função resumoSecretaria() e mande o registro.
 */
function paginar2_(caminho, params, maxPag) {
  var itens = [], cursor = null, pags = 0, completo = false;
  for (; pags < maxPag; pags++) {
    var pr = JSON.parse(JSON.stringify(params || {})); pr.limite = 50; if (cursor) pr.cursor = cursor;
    var r = getDesc_(caminho, pr);
    if (r.code !== 200 || !r.json) { itens.erro = 'HTTP ' + r.code; break; }
    itens = itens.concat(lista_(r.json));
    if (!r.json.paginacao || !r.json.paginacao.tem_mais) { completo = true; break; }
    cursor = r.json.paginacao.proximo_cursor; Utilities.sleep(900);
  }
  itens.completo = completo; return itens;
}
function conta2_(obj, k) { obj[k] = (obj[k] || 0) + 1; }
function top2_(obj, n) { return Object.keys(obj).sort(function (a, b) { return obj[b] - obj[a]; }).slice(0, n || 15).map(function (k) { return k + ' (' + obj[k] + ')'; }).join(' · '); }
function mes2_(s) { s = String(s || ''); var m = s.match(/^(\d{4})-(\d{2})/); if (m) return m[1] + '-' + m[2]; m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? m[3] + '-' + m[2] : '?'; }

function resumoSecretaria() {
  var L = [];
  var us = lista_((getDesc_('usuarios', {}).json) || {});
  L.push('USUÁRIOS DO EMUSYS: ' + us.map(function (u) { return u.id + '=' + u.nome; }).join(' · '));

  var leads = paginar2_('leads', {}, 80);
  L.push('\nLEADS: ' + leads.length + (leads.completo ? '' : ' (incompleto ' + (leads.erro || 'limite de páginas') + ')'));
  var criou = {}, atende = {}, origem = {}, status = {}, estagio = {}, motivo = {}, porMes = {};
  leads.forEach(function (l) {
    var quem = l.criado_por && l.criado_por.nome ? l.criado_por.nome : 'sistema (id ' + (l.criado_por && l.criado_por.id) + ')';
    var at = l.nome_atendente || '(sem atendente)';
    conta2_(criou, quem); conta2_(atende, at); conta2_(origem, l.origem || '?'); conta2_(status, l.status || '?');
    conta2_(estagio, (l.estagio_funil && l.estagio_funil.nome) || '(sem estágio)');
    if (l.arquivamento && l.arquivamento.motivo_nome) conta2_(motivo, l.arquivamento.motivo_nome);
    var m = mes2_(l.data_hora_criacao); porMes[m] = porMes[m] || { n: 0, quem: {}, at: {}, est: {} };
    porMes[m].n++; conta2_(porMes[m].quem, quem); conta2_(porMes[m].at, at); conta2_(porMes[m].est, (l.estagio_funil && l.estagio_funil.nome) || '-');
  });
  L.push('criado por: ' + top2_(criou)); L.push('atendente: ' + top2_(atende)); L.push('origem: ' + top2_(origem));
  L.push('status: ' + top2_(status)); L.push('estágio do funil: ' + top2_(estagio, 20)); L.push('motivo de arquivamento: ' + top2_(motivo));
  L.push('por mês (total | criado por | atendente | estágio):');
  Object.keys(porMes).sort().forEach(function (m) { var p = porMes[m]; L.push('  ' + m + ': ' + p.n + ' | ' + top2_(p.quem, 5) + ' | ' + top2_(p.at, 5) + ' | ' + top2_(p.est, 6)); });

  var mats = paginar2_('matriculas', {}, 30);
  L.push('\nMATRÍCULAS: ' + mats.length + (mats.completo ? '' : ' (incompleto)'));
  var mm = {}; mats.forEach(function (x) { var m = mes2_(x.data_matricula); mm[m] = mm[m] || { n: 0, ativa: 0, inativa: 0, trancada: 0 }; mm[m].n++; if (mm[m][x.status] !== undefined) mm[m][x.status]++; });
  Object.keys(mm).sort().forEach(function (m) { var p = mm[m]; L.push('  ' + m + ': ' + p.n + ' novas (hoje: ' + p.ativa + ' ativas, ' + p.inativa + ' inativas, ' + p.trancada + ' trancadas)'); });

  var fat = paginar2_('faturas', {}, 90);
  L.push('\nFATURAS: ' + fat.length + (fat.completo ? '' : ' (incompleto)'));
  var fm = {}, st = {};
  fat.forEach(function (f) { conta2_(st, f.status || '?'); if (!f.data_pagamento) return; var m = mes2_(f.data_pagamento); fm[m] = fm[m] || { n: 0, v: 0 }; fm[m].n++; fm[m].v += Number(f.valor_pago || 0); });
  L.push('status: ' + top2_(st));
  Object.keys(fm).sort().forEach(function (m) { L.push('  ' + m + ': ' + fm[m].n + ' pagas · R$ ' + Math.round(fm[m].v)); });

  for (var i = 0; i < L.length; i += 30) Logger.log(L.slice(i, i + 30).join('\n'));
}
