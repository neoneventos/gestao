/**
 * Retorno da Secretaria: resume leads e matrículas do Emusys (SÓ LEITURA) e grava o resumo no Firebase,
 * em secretaria/resumo. Só a diretoria (perfil Administrador) consegue ler.
 * Não guarda nomes de alunos nem de leads: só contagens por mês e por pessoa da equipe.
 * Usa funções do projeto: getDesc_ (Descoberta.gs), paginar2_/mes2_ (Descoberta2.gs), lista_ (Código.gs),
 * campos_fs_/docNome_/fsCommit_ (Sync.gs).
 */
var SEC_ANA = 'Ana (IA)';

function lerSecretaria() {
  var t0 = Date.now();
  var us = lista_((getDesc_('usuarios', {}).json) || {});
  var nomeU = {}; us.forEach(function (u) { nomeU[u.id] = u.nome; });

  var leads = paginar2_('leads', {}, 120);
  if (!leads.completo) throw new Error('Leitura dos leads incompleta (' + (leads.erro || 'limite de páginas') + '). Nada foi gravado.');
  var M = {}, pessoas = {}, motivos = {}, estagiosTodos = {}, H = {}, horaFmt = {};
  // Mapa de chegada: por ano, dia da semana (0=domingo) e hora. Só contagens.
  function hora_(txt) {
    var r = String(txt || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/); if (!r) return null;
    var d = new Date(+r[1], +r[2] - 1, +r[3]);
    return { ano: r[1], dia: d.getDay(), h: +r[4] };
  }
  function mes(m) { return M[m] = M[m] || { leads: 0, ana: 0, semDono: 0, matriculados: 0, matrAna: 0, arquivados: 0, abandonados: 0, criou: {}, atende: {}, matr: {}, estagio: {} }; }
  leads.forEach(function (l) {
    var m = mes2_(l.data_hora_criacao); if (m === '?') return;
    var o = mes(m), cid = l.criado_por ? l.criado_por.id : null;
    // Quem trouxe o lead: origem "api" = Ana (IA), mesmo que o Emusys depois troque o usuário para quem mexeu nele.
    var usuario = (cid === 0 || cid === '0' || !l.criado_por || !l.criado_por.nome) ? '' : l.criado_por.nome;
    var org = String(l.origem || '?').toLowerCase(), daAna = org === 'api';
    var criador = daAna ? SEC_ANA : (usuario || 'Sem registro');
    var atend = l.nome_atendente || '';
    var est = (l.estagio_funil && l.estagio_funil.nome) || 'Sem estágio';
    o.leads++; if (criador === SEC_ANA) o.ana++; if (!atend) o.semDono++;
    var hr = hora_(l.data_hora_criacao);
    if (hr) {
      var Ha = H[hr.ano] = H[hr.ano] || { total: [], ana: [], semDono: [] };
      ['total', 'ana', 'semDono'].forEach(function (k) { if (!Ha[k].length) for (var i = 0; i < 168; i++) Ha[k].push(0); });
      var ix = hr.dia * 24 + hr.h; Ha.total[ix]++; if (criador === SEC_ANA) Ha.ana[ix]++; if (!atend) Ha.semDono[ix]++;
    }
    horaFmt[String(l.data_hora_criacao || '').replace(/\d/g, '9')] = 1;
    o.criou[criador] = (o.criou[criador] || 0) + 1;
    if (atend) o.atende[atend] = (o.atende[atend] || 0) + 1;
    o.estagio[est] = (o.estagio[est] || 0) + 1; estagiosTodos[est] = 1;
    if (/matriculad/i.test(est)) { o.matriculados++; if (daAna) o.matrAna++; var resp = atend || usuario || criador; o.matr[resp] = (o.matr[resp] || 0) + 1; }
    if (l.status === 'arquivado') o.arquivados++;
    if (l.status === 'abandonado') o.abandonados++;
    if (l.arquivamento && l.arquivamento.motivo_nome) { var a = m.slice(0, 4); motivos[a] = motivos[a] || {}; motivos[a][l.arquivamento.motivo_nome] = (motivos[a][l.arquivamento.motivo_nome] || 0) + 1; }
    pessoas[criador] = 1; if (atend) pessoas[atend] = 1;
  });

  // Mesmo período de cada ano: totais de 1º de janeiro até o dia de ontem (dia/mês), para comparar um ano em andamento com os anteriores.
  var ontem = Utilities.formatDate(new Date(Date.now() - 864e5), 'America/Sao_Paulo', 'yyyy-MM-dd'), anoC = ontem.slice(0, 4), anosC = {};
  anosC[anoC] = { leads: 0, matr: 0 };
  leads.forEach(function (l) {
    var d = String(l.data_hora_criacao || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d.slice(5) > ontem.slice(5)) return;
    var a = anosC[d.slice(0, 4)] = anosC[d.slice(0, 4)] || { leads: 0, matr: 0 }; a.leads++;
    if (/matriculad/i.test((l.estagio_funil && l.estagio_funil.nome) || '')) a.matr++;
  });
  var corte = { ano: anoC, ate: ontem, dias: Math.round((Date.UTC(+anoC, +ontem.slice(5, 7) - 1, +ontem.slice(8, 10)) - Date.UTC(+anoC, 0, 1)) / 864e5) + 1, anos: anosC };
  var resAna = {}; Object.keys(M).forEach(function (m) { var a = m.slice(0, 4), r = resAna[a] = resAna[a] || { leads: 0, daAna: 0, matr: 0, matrAna: 0 }; r.leads += M[m].leads; r.daAna += M[m].ana; r.matr += M[m].matriculados; r.matrAna += M[m].matrAna; });
  Logger.log('Leads e matrículas vindos da Ana, por ano: ' + JSON.stringify(resAna));
  Logger.log('Mesmo período (até ' + ontem + '): ' + JSON.stringify(anosC));

  var mats = paginar2_('matriculas', {}, 40);
  if (!mats.completo) throw new Error('Leitura das matrículas incompleta. Nada foi gravado.');
  var MM = {};
  mats.forEach(function (x) { var m = mes2_(x.data_matricula); if (m === '?') return; MM[m] = MM[m] || { novas: 0, ativasHoje: 0 }; MM[m].novas++; if (x.status === 'ativa') MM[m].ativasHoje++; });

  var ltvAuto = null;
  try { ltvAuto = calcularLtv_(mats); } catch (e) { Logger.log('LTV automático não calculado nesta rodada: ' + e.message); }
  // Premissas ficam nas Propriedades do script (nunca no código, que é público):
  // SEC_CUSTO_ANUAL (ex.: 58800), SEC_LTV (ex.: 3485), SEC_ENTRADA (ex.: 2026-01), SEC_EQUIPE (nomes da Secretaria, separados por vírgula),
  // SEC_DIRECAO (nomes da direção, separados por vírgula), SEC_NOTA (texto curto com a base do custo),
  // SEC_CUSTO_PESSOA_MES (custo mensal de cada uma), SEC_MARGEM (fração que sobra da mensalidade depois do professor, ex.: 0.65),
  // SEC_META_LUCRO_MES (lucro mensal esperado de cada uma acima do custo), SEC_INICIO_ANA (mês em que a IA começou, ex.: 2025-11),
  // SEC_TURNOS (escala, ex.: Juliana:1-5:9-16;Isabella:1-5:16-22;Sábado:6:9-15  → nome:dias(0=dom):horas).
  var P = PropertiesService.getScriptProperties();
  var premissas = { custoAnual: Number(P.getProperty('SEC_CUSTO_ANUAL') || 0), ltv: Number(P.getProperty('SEC_LTV') || 0), entrada: P.getProperty('SEC_ENTRADA') || '',
    equipe: (P.getProperty('SEC_EQUIPE') || '').split(',').map(function (x) { return x.trim(); }).filter(String),
    direcao: (P.getProperty('SEC_DIRECAO') || '').split(',').map(function (x) { return x.trim(); }).filter(String), nota: P.getProperty('SEC_NOTA') || '',
    custoPessoaMes: Number(P.getProperty('SEC_CUSTO_PESSOA_MES') || 0), margem: Number(P.getProperty('SEC_MARGEM') || 0), metaLucroMes: Number(P.getProperty('SEC_META_LUCRO_MES') || 0), inicioAna: P.getProperty('SEC_INICIO_ANA') || '' };
  // SEC_HISTORICO: totais do histórico do CRM (JSON). A API não traz esse histórico; é levantado pela tela do Emusys.
  var historico = null; try { historico = JSON.parse(P.getProperty('SEC_HISTORICO') || 'null'); } catch (e) { Logger.log('SEC_HISTORICO inválido: ' + e.message); }
  Logger.log('Histórico do CRM: ' + (historico ? 'lido (até ' + historico.ate + ')' : 'não informado'));
  var resumo = { premissas: premissas, ltvAuto: ltvAuto, gerado: Utilities.formatDate(new Date(), 'America/Sao_Paulo', "yyyy-MM-dd'T'HH:mm") + '-03:00', totalLeads: leads.length, totalMatriculas: mats.length,
    ana: SEC_ANA, anaPorOrigem: true, horas: H, historico: historico, corte: corte, turnos: P.getProperty('SEC_TURNOS') || '', meses: M, matriculas: MM, motivos: motivos, pessoas: Object.keys(pessoas), estagios: Object.keys(estagiosTodos), usuarios: us.map(function (u) { return u.nome; }) };
  var json = JSON.stringify(resumo);
  // Descoberta (só nomes de campos e formatos, sem dados pessoais): quais horários o lead traz além da criação.
  try {
    var camposData = {};
    leads.slice(0, 300).forEach(function (l) {
      (function varre(obj, pre) {
        Object.keys(obj || {}).forEach(function (k) {
          var v = obj[k], nome = pre + k;
          if (v && typeof v === 'object' && !Array.isArray(v)) varre(v, nome + '.');
          else if (Array.isArray(v) && v.length && typeof v[0] === 'object') varre(v[0], nome + '[].');
          else if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) camposData[nome] = (camposData[nome] || 0) + 1;
        });
      })(l, '');
    });
    Logger.log('Campos com data/hora nos leads (em 300 leads): ' + JSON.stringify(camposData));
    Logger.log('Formato do horário de criação: ' + Object.keys(horaFmt).slice(0, 3).join(' | '));
  } catch (e) { Logger.log('Descoberta de campos não rodou: ' + e.message); }
  fsCommit_([
    { update: { name: docNome_('secretaria', 'resumo'), fields: campos_fs_({ em: new Date(), json: json }) } },
    { update: { name: docNome_('secretaria', 'status'), fields: campos_fs_({ lidaEm: new Date(), leads: leads.length, matriculas: mats.length, segundos: Math.round((Date.now() - t0) / 1000) }) } }
  ]);
  if (ltvAuto) Logger.log('LTV usado no painel (pago por quem saiu): R$ ' + ltvAuto.valor + '. Projeção por matrícula: R$ ' + ltvAuto.projecao + ' (ticket R$ ' + ltvAuto.ticket + ' × ' + ltvAuto.permanencia + ' meses; churn ' + ltvAuto.churnPct + '% ao mês; ' + ltvAuto.saidasMatriculas + ' matrículas encerradas). Por aluno: R$ ' + ltvAuto.porAluno.valor + ' (ticket R$ ' + ltvAuto.porAluno.ticket + ' × ' + ltvAuto.porAluno.permanencia + ' meses). Quem saiu: ' + ltvAuto.saidas + ' alunos, ' + ltvAuto.permReal + ' meses em média. Faturas: ' + ltvAuto.faturas + '.');
  Logger.log('Retorno da Secretaria atualizado: ' + leads.length + ' leads, ' + mats.length + ' matrículas, ' + Object.keys(M).length + ' meses (' + json.length + ' bytes).');
}

function instalarAgendamentoSecretaria() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'lerSecretaria') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('lerSecretaria').timeBased().everyDays(1).atHour(6).inTimezone('America/Sao_Paulo').create();
  Logger.log('Agendamento criado: Retorno da Secretaria uma vez por dia, por volta das 6h.');
}

/**
 * LTV direto do Emusys (faturas pagas × matrículas), nos últimos 12 meses completos.
 * - Ticket médio = receita paga no mês ÷ alunos que pagaram no mês (média dos 12 meses).
 * - Churn mensal = alunos que saíram no mês ÷ alunos que pagaram no mês. Saída = aluno sem matrícula ativa, no mês do último pagamento.
 * - Permanência = 1 ÷ churn. LTV = ticket × permanência (mesma fórmula das Métricas Financeiras).
 * - LTV real = média do total pago por quem saiu nos 12 meses (para conferir).
 * Só valores somados; nenhum nome sai daqui.
 */
function calcularLtv_(mats) {
  var alunoDaMat = {}, ativo = {};
  mats.forEach(function (x) { var a = (x.aluno && x.aluno.id) ? 'a' + x.aluno.id : (x.responsavel && x.responsavel.id ? 'r' + x.responsavel.id : 'm' + x.id); alunoDaMat[x.id] = a; if (x.status === 'ativa' || x.status === 'trancada' || x.trancamento_ativo) ativo[a] = true; });
  var fat = [], cursor = null, completo = false;
  for (var pag = 0; pag < 260; pag++) {
    var pr = { limite: 50 }; if (cursor) pr.cursor = cursor;
    var r = getDesc_('faturas', pr);
    if (r.code !== 200 || !r.json) throw new Error('faturas HTTP ' + r.code);
    fat = fat.concat(lista_(r.json));
    if (!r.json.paginacao || !r.json.paginacao.tem_mais) { completo = true; break; }
    cursor = r.json.paginacao.proximo_cursor; Utilities.sleep(350);
  }
  if (!completo) throw new Error('faturas incompletas (' + fat.length + ')');
  var receita = {}, pagantes = {}, porAluno = {};
  fat.forEach(function (f) {
    if (f.status !== 'paga' || !f.data_pagamento) return;
    var m = mes2_(f.data_pagamento); if (m === '?') return;
    var v = Number(f.valor_pago || 0), a = alunoDaMat[f.matricula_id] || 'm' + f.matricula_id;
    receita[m] = (receita[m] || 0) + v; pagantes[m] = pagantes[m] || {}; pagantes[m][a] = 1;
    var p = porAluno[a] = porAluno[a] || { total: 0, ini: m, fim: m }; p.total += v; if (m < p.ini) p.ini = m; if (m > p.fim) p.fim = m;
  });
  var hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM'), meses = [];
  var d = new Date(); d.setDate(1);
  for (var i = 0; i < 12; i++) { d.setMonth(d.getMonth() - 1); meses.push(Utilities.formatDate(d, 'America/Sao_Paulo', 'yyyy-MM')); }
  var rec12 = 0, pag12 = 0, saidasMes = {};
  meses.forEach(function (m) { rec12 += receita[m] || 0; pag12 += Object.keys(pagantes[m] || {}).length; });
  var saidas = Object.keys(porAluno).filter(function (a) { var p = porAluno[a]; return !ativo[a] && meses.indexOf(p.fim) >= 0; });
  saidas.forEach(function (a) { var m = porAluno[a].fim; saidasMes[m] = (saidasMes[m] || 0) + 1; });
  if (!pag12 || !saidas.length) throw new Error('dados insuficientes');
  var ticket = rec12 / pag12, churn = saidas.length / pag12, perm = 1 / churn;
  var mesesEntre = function (a, b) { return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5) - +a.slice(5)) + 1; };
  var ltvReal = saidas.reduce(function (t, a) { return t + porAluno[a].total; }, 0) / saidas.length;
  var permReal = saidas.reduce(function (t, a) { return t + mesesEntre(porAluno[a].ini, porAluno[a].fim); }, 0) / saidas.length;
  // Mesma conta por MATRÍCULA (unidade das Métricas Financeiras do Emusys): cada curso conta separado.
  var matAtiva = {}; mats.forEach(function (x) { if (x.status === 'ativa' || x.status === 'trancada' || x.trancamento_ativo) matAtiva[x.id] = true; });
  var pagM = {}, porMat = {};
  fat.forEach(function (f) { if (f.status !== 'paga' || !f.data_pagamento) return; var m = mes2_(f.data_pagamento); if (m === '?') return; pagM[m] = pagM[m] || {}; pagM[m][f.matricula_id] = 1; var q = porMat[f.matricula_id] = porMat[f.matricula_id] || { fim: m }; if (m > q.fim) q.fim = m; });
  var pagM12 = 0; meses.forEach(function (m) { pagM12 += Object.keys(pagM[m] || {}).length; });
  var saidasM = Object.keys(porMat).filter(function (id) { return !matAtiva[id] && meses.indexOf(porMat[id].fim) >= 0; }).length;
  var ticketM = rec12 / pagM12, churnM = saidasM / pagM12;
  var r2 = function (x) { return Math.round(x * 100) / 100; }, rm = {};
  Object.keys(receita).sort().forEach(function (m) { rm[m] = { receita: Math.round(receita[m]), alunos: Object.keys(pagantes[m]).length }; });
  // Valor usado no painel = o conservador: quanto quem saiu realmente pagou (dinheiro recebido, sem projeção).
  return { valor: Math.round(ltvReal), metodo: 'pago por quem saiu', projecao: Math.round(ticketM / churnM), ticket: r2(ticketM), permanencia: r2(1 / churnM), churnPct: r2(churnM * 100), unidade: 'matrícula',
    porAluno: { valor: Math.round(ticket * perm), ticket: r2(ticket), permanencia: r2(perm), churnPct: r2(churn * 100) }, saidasMatriculas: saidasM,
    ltvReal: Math.round(ltvReal), permReal: r2(permReal),
    saidas: saidas.length, faturas: fat.length, periodo: meses[11] + ' a ' + meses[0], mesAtual: hoje, receitaMes: rm, saidasMes: saidasMes };
}
