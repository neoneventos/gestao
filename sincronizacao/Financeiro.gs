/**
 * Financeiro dos eventos — lê a aba "Base Lançamentos" da planilha "Controle Financeiro Eventos"
 * (OneDrive, link "Qualquer pessoa com o link · Pode exibir") e grava no Firebase, em
 * financeiro/planilha_eventos. Só quem tem permissão de Financeiro no Gestão Neon consegue ler.
 *
 * - Nada é alterado na planilha.
 * - O link fica em segredo nas Propriedades do script: FINANCEIRO_LINK (nunca no código).
 * - Só grava quando a planilha mudou (economiza a cota gratuita).
 * Usa funções que já estão no projeto: baixarComCookies_ e xmlTexto_/colIdx_/textoSi_ (Retencao.gs),
 * campos_fs_/docNome_/fsCommit_ (Sync.gs).
 */
var FIN_COLUNAS = { evento: 'evento', edicao: 'edi', data: 'data', tipo: 'tipo', categoria: 'categoria', descricao: 'descri', quantidade: 'quantidade',
  valor_unitario: 'valor unit', valor_bruto: 'valor bruto', forma_pagamento: 'forma', status: 'status', taxa: 'taxa %', valor_taxa: 'valor taxa',
  valor_liquido: 'valor l', receita_concedida: 'receita concedida', observacoes: 'observa' };
var FIN_NUMERICAS = ['quantidade', 'valor_unitario', 'valor_bruto', 'taxa', 'valor_taxa', 'valor_liquido', 'receita_concedida'];

function semAcentoFin_(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase(); }

function baixarFinanceiro_() {
  var link = PropertiesService.getScriptProperties().getProperty('FINANCEIRO_LINK');
  if (!link) throw new Error('Falta FINANCEIRO_LINK nas Propriedades do script.');
  link = link.trim(); var base = link.split('?')[0];
  var u1 = /download=1/.test(link) ? link : link + (link.indexOf('?') >= 0 ? '&' : '?') + 'download=1';
  var b = baixarComCookies_(u1);
  if (!b) {
    var host = base.match(/^https:\/\/[^\/]+/)[0], dono = (base.match(/\/(personal\/[^\/]+)\//) || [])[1], tok = base.split('/').pop();
    if (dono) b = baixarComCookies_(host + '/' + dono + '/_layouts/15/download.aspx?share=' + tok);
  }
  if (!b) throw new Error('O OneDrive não liberou o download. O link precisa ser "Qualquer pessoa com o link · Pode exibir", sem senha e sem bloquear download.');
  return b.setContentType('application/zip');
}

// Lê só a aba "Base Lançamentos", guardando o número real de cada linha (igual ao Excel).
function abaBaseLancamentos_(blob) {
  var files = {}; Utilities.unzip(blob).forEach(function (f) { var n = f.getName(); if (/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^\/]+\.xml)$/.test(n)) files[n] = f.getDataAsString('UTF-8'); });
  var ss = [], m, re;
  if (files['xl/sharedStrings.xml']) { re = /<si>([\s\S]*?)<\/si>/g; while ((m = re.exec(files['xl/sharedStrings.xml']))) ss.push(textoSi_(m[1])); }
  var rels = {}; re = /<Relationship\b([^>]*)\/?>/g; while ((m = re.exec(files['xl/_rels/workbook.xml.rels'] || ''))) { var id = (m[1].match(/Id="([^"]+)"/) || [])[1], tg = (m[1].match(/Target="([^"]+)"/) || [])[1]; if (id) rels[id] = tg; }
  var nomeAba = null, xml = null, abas = []; re = /<sheet\b([^>]*)\/?>/g;
  while ((m = re.exec(files['xl/workbook.xml']))) {
    var nome = xmlTexto_((m[1].match(/name="([^"]*)"/) || [])[1] || ''); abas.push(nome);
    if (semAcentoFin_(nome).indexOf('base lan') === 0) { nomeAba = nome; xml = files['xl/' + (rels[(m[1].match(/r:id="([^"]*)"/) || [])[1]] || '').replace(/^\/?(xl\/)?/, '')]; }
  }
  if (!xml) throw new Error('A aba "Base Lançamentos" não foi encontrada. Abas: ' + abas.join(', '));
  var linhas = {}, rm, rre = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  while ((rm = rre.exec(xml))) {
    var num = +((rm[1].match(/\br="(\d+)"/) || [])[1] || 0); if (!num) continue;
    var linha = [], cm, cre = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    while ((cm = cre.exec(rm[2] || ''))) {
      var a = cm[1], inner = cm[2] || '', ref = (a.match(/r="([A-Z]+\d+)"/) || [])[1], t = (a.match(/t="([^"]+)"/) || [])[1];
      var v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1], val = null;
      if (t === 's') val = v == null ? null : ss[+v]; else if (t === 'inlineStr') val = textoSi_(inner); else if (t === 'str' || t === 'e') val = v == null ? null : xmlTexto_(v); else if (t === 'b') val = v === '1'; else val = v == null ? null : Number(v);
      if (ref) linha[colIdx_(ref)] = val;
    }
    linhas[num] = linha;
  }
  return { aba: nomeAba, linhas: linhas };
}

function organizarFinanceiro_(aba) {
  var nums = Object.keys(aba.linhas).map(Number).sort(function (a, b) { return a - b; }), cab = null, idx = {};
  for (var i = 0; i < nums.length && nums[i] <= 20; i++) {
    var nomes = (aba.linhas[nums[i]] || []).map(semAcentoFin_);
    if (nomes.indexOf('evento') >= 0 && nomes.some(function (x) { return x.indexOf('tipo') === 0; })) {
      cab = nums[i]; Object.keys(FIN_COLUNAS).forEach(function (c) { var p = FIN_COLUNAS[c], k = -1; for (var j = 0; j < nomes.length; j++) if (nomes[j] && nomes[j].indexOf(p) === 0) { k = j; break; } idx[c] = k >= 0 ? k : null; });
      break;
    }
  }
  if (!cab) throw new Error('Não achei a linha de cabeçalho (Evento, Tipo...) na aba Base Lançamentos.');
  ['evento', 'tipo', 'valor_liquido'].forEach(function (c) { if (idx[c] == null) throw new Error('Coluna não encontrada: ' + c); });
  var numero = function (v) { if (v == null || v === '') return 0; if (typeof v === 'number') return Math.round(v * 1e6) / 1e6; var t = String(v).replace('R$', '').replace(/\s/g, ''), pct = /%$/.test(t); t = t.replace(/%$/, ''); if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.'); var x = parseFloat(t); return isFinite(x) ? (pct ? x / 100 : x) : 0; };
  var dataIso = function (v) { if (typeof v === 'number' && v > 20000 && v < 80000) return Utilities.formatDate(new Date(Math.round((v - 25569) * 864e5)), 'UTC', 'yyyy-MM-dd'); var t = String(v == null ? '' : v).trim(); if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10); var p = t.split('/'); return p.length === 3 && p.every(function (x) { return /^\d+$/.test(x); }) ? p[2] + '-' + ('0' + p[1]).slice(-2) + '-' + ('0' + p[0]).slice(-2) : t; };
  var texto = function (v) { if (v == null) return ''; if (typeof v === 'number' && Math.floor(v) === v) return String(v); return String(v).trim(); };
  var rows = [];
  nums.filter(function (n) { return n > cab; }).forEach(function (n) {
    var row = aba.linhas[n], r = { linha: n };
    Object.keys(FIN_COLUNAS).forEach(function (c) { var i = idx[c], v = i != null ? row[i] : null; r[c] = FIN_NUMERICAS.indexOf(c) >= 0 ? numero(v) : c === 'data' ? dataIso(v) : texto(v); });
    if (!r.evento && !r.tipo && !r.descricao) return;
    rows.push(r);
  });
  return rows;
}

function lerFinanceiro() {
  var t0 = Date.now(), props = PropertiesService.getScriptProperties();
  var blob = baixarFinanceiro_();
  var hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, blob.getBytes()));
  var mudou = hash !== props.getProperty('FINANCEIRO_HASH'), writes = [], rows = null;
  if (mudou) {
    var aba = abaBaseLancamentos_(blob); rows = organizarFinanceiro_(aba);
    if (!rows.length) throw new Error('Planilha lida, mas nenhum lançamento foi reconhecido.');
    var json = JSON.stringify(rows); if (json.length > 900000) throw new Error('Dados grandes demais para um documento (' + json.length + ' bytes).');
    var agora = Utilities.formatDate(new Date(), 'America/Sao_Paulo', "yyyy-MM-dd'T'HH:mm") + '-03:00';
    writes.push({ update: { name: docNome_('financeiro', 'planilha_eventos'), fields: campos_fs_({ em: new Date(), gerado_em: agora, aba: aba.aba, linhas: rows.length, json: json }) } });
    writes.push({ update: { name: docNome_('auditoria', 'fin_' + Date.now()), fields: campos_fs_({ em: new Date(), por: 'sistema', modulo: 'financeiro', acao: 'Leu a planilha financeira dos eventos', item: rows.length + ' lançamentos', de: '', para: 'planilha alterada' }) } });
  }
  writes.push({ update: { name: docNome_('financeiro', 'planilha_status'), fields: campos_fs_({ lidaEm: new Date(), mudou: mudou, segundos: Math.round((Date.now() - t0) / 1000) }) } });
  fsCommit_(writes);
  if (mudou) props.setProperty('FINANCEIRO_HASH', hash);
  if (rows) { var soma = function (tp) { return rows.filter(function (r) { return r.tipo === tp; }).reduce(function (a, r) { return a + r.valor_liquido; }, 0); }; Logger.log('Conferência: receita ' + soma('Receita').toFixed(2) + ' | despesa ' + soma('Despesa').toFixed(2) + ' | resultado ' + (soma('Receita') - soma('Despesa')).toFixed(2)); }
  Logger.log(mudou ? 'Planilha financeira atualizada no sistema (' + rows.length + ' lançamentos).' : 'Planilha financeira sem mudanças desde a última leitura.');
}
function limparMemoriaFinanceiro() { PropertiesService.getScriptProperties().deleteProperty('FINANCEIRO_HASH'); Logger.log('Pronto: a próxima leitura grava a planilha de novo.'); }
function instalarAgendamentoFinanceiro() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'lerFinanceiro') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('lerFinanceiro').timeBased().everyMinutes(10).create();
  Logger.log('Agendamento criado: planilha financeira a cada 10 minutos.');
}
