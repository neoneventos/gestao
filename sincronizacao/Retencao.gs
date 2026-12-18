// Neon Gestão — LEITURA DA PLANILHA "Lista de Alunos - Retenção 2026" (OneDrive) → Firebase
// - Baixa a planilha pelo link de leitura guardado em RETENCAO_LINK (Propriedades do script). Nunca altera a planilha.
// - Lê o Excel aqui mesmo (sem copiar o arquivo para o Google Drive).
// - Grava no Firestore só quando a planilha mudou: retencao/dados (sem valores) e retencao/valores (mensalidades, só p/ quem tem Financeiro).
// Usa fsCommit_, docNome_ e campos_fs_ do Sync.gs.

var UA_ = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

function linkRetencao_() {
  var l = PropertiesService.getScriptProperties().getProperty('RETENCAO_LINK');
  if (!l) throw new Error('Falta RETENCAO_LINK nas Propriedades do script.');
  return l.trim();
}

// O link "qualquer pessoa" do OneDrive passa por redirecionamentos que gravam cookies antes de liberar o arquivo.
function baixarComCookies_(url) {
  var cookies = {};
  for (var i = 0; i < 10; i++) {
    var h = { 'User-Agent': UA_ };
    var ck = Object.keys(cookies).map(function (k) { return k + '=' + cookies[k]; }).join('; ');
    if (ck) h.Cookie = ck;
    var r = UrlFetchApp.fetch(url, { method: 'get', followRedirects: false, muteHttpExceptions: true, headers: h });
    var hd = r.getAllHeaders();
    var sc = hd['Set-Cookie'] || hd['set-cookie'];
    (Array.isArray(sc) ? sc : sc ? [sc] : []).forEach(function (c) { var p = String(c).split(';')[0]; var j = p.indexOf('='); if (j > 0) cookies[p.slice(0, j).trim()] = p.slice(j + 1); });
    var code = r.getResponseCode();
    if (code >= 300 && code < 400) {
      var loc = hd.Location || hd.location; if (!loc) return null;
      url = /^https?:/.test(loc) ? loc : url.match(/^https?:\/\/[^\/]+/)[0] + loc; continue;
    }
    if (code !== 200) return null;
    var b = r.getBlob(); var by = b.getBytes();
    return by.length > 2 && by[0] === 0x50 && by[1] === 0x4B ? b : null; // arquivo .xlsx começa com "PK"
  }
  return null;
}
function baixarPlanilha_() {
  var link = linkRetencao_(); var base = link.split('?')[0];
  var u1 = /download=1/.test(link) ? link : link + (link.indexOf('?') >= 0 ? '&' : '?') + 'download=1';
  var b = baixarComCookies_(u1);
  if (!b) {
    var host = base.match(/^https:\/\/[^\/]+/)[0], dono = (base.match(/\/(personal\/[^\/]+)\//) || [])[1], tok = base.split('/').pop();
    if (dono) b = baixarComCookies_(host + '/' + dono + '/_layouts/15/download.aspx?share=' + tok);
  }
  if (!b) throw new Error('O OneDrive não liberou o download. O link precisa ser "Qualquer pessoa com o link · Pode exibir", sem senha e sem bloquear download.');
  return b.setContentType('application/zip');
}

/* ---------- leitor de .xlsx (texto puro, sem serviços extras) ---------- */
function xmlTexto_(s) { return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); }).replace(/&#x([0-9a-f]+);/gi, function (m, n) { return String.fromCharCode(parseInt(n, 16)); }).replace(/&amp;/g, '&'); }
function colIdx_(ref) { var l = ref.replace(/\d+/g, ''), n = 0; for (var i = 0; i < l.length; i++) n = n * 26 + (l.charCodeAt(i) - 64); return n - 1; }
function textoSi_(si) { si = si.replace(/<rPh[\s\S]*?<\/rPh>/g, ''); var out = '', m, re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g; while ((m = re.exec(si))) out += m[1]; return xmlTexto_(out); }
// files: { 'xl/workbook.xml': texto, ... }  →  [{ nome, linhas: [[valores]] }]
function lerWorkbook_(files) {
  var ss = [], m, re;
  if (files['xl/sharedStrings.xml']) { re = /<si>([\s\S]*?)<\/si>/g; while ((m = re.exec(files['xl/sharedStrings.xml']))) ss.push(textoSi_(m[1])); }
  var rels = {}; re = /<Relationship\b[^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"/g; while ((m = re.exec(files['xl/_rels/workbook.xml.rels'] || ''))) rels[m[1]] = m[2];
  re = /<Relationship\b[^>]*?Target="([^"]+)"[^>]*?Id="([^"]+)"/g; while ((m = re.exec(files['xl/_rels/workbook.xml.rels'] || ''))) rels[m[2]] = m[1];
  var abas = []; re = /<sheet\b([^>]*)\/?>/g;
  while ((m = re.exec(files['xl/workbook.xml']))) {
    var at = m[1], nome = xmlTexto_((at.match(/name="([^"]*)"/) || [])[1] || ''), rid = (at.match(/r:id="([^"]*)"/) || [])[1];
    var alvo = (rels[rid] || '').replace(/^\/?(xl\/)?/, ''); var xml = files['xl/' + alvo]; if (!xml) continue;
    var linhas = [], rm, rre = /<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g;
    while ((rm = rre.exec(xml))) {
      var linha = [], cm, cre = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, corpo = rm[1] || '';
      while ((cm = cre.exec(corpo))) {
        var a = cm[1], inner = cm[2] || '', ref = (a.match(/r="([A-Z]+\d+)"/) || [])[1], t = (a.match(/t="([^"]+)"/) || [])[1];
        var v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1], val = null;
        if (t === 's') val = v == null ? null : ss[+v];
        else if (t === 'inlineStr') val = textoSi_(inner);
        else if (t === 'str' || t === 'e') val = v == null ? null : xmlTexto_(v);
        else if (t === 'b') val = v === '1';
        else val = v == null ? null : Number(v);
        if (ref) linha[colIdx_(ref)] = val;
      }
      linhas.push(linha);
    }
    abas.push({ nome: nome, linhas: linhas });
  }
  return abas;
}

/* ---------- organização dos dados ---------- */
function semAcento_(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); }
function dataSerial_(n) { var d = new Date(Math.round((n - 25569) * 864e5)); return ('0' + d.getUTCDate()).slice(-2) + '/' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '/' + d.getUTCFullYear(); }
function txt_(v, data) { if (v == null) return ''; if (typeof v === 'number') return data && v > 20000 && v < 80000 ? dataSerial_(v) : String(v); return String(v).trim(); }
function categoria_(st) {
  var s = semAcento_(st);
  if (!s || s === '*' || s === '-') return 'sem_contato';
  if (/provavel|gostaria de (trancar|sair|parar)|vai trancar|vai interromper|vai sair|pensando em (trancar|sair|parar)/.test(s)) return 'risco';
  if (/tranc|interromp|interomp|cusro|saiu|cancel|desist/.test(s)) return 'saiu';
  if (/aguardando|nao atend|retornar|sem retorno|nao respond/.test(s)) return 'aguardando';
  if (/nao precisa|entrou recentemente|ainda nao inici|nao iniciou/.test(s)) return 'nao_precisa';
  if (/^ligar|entrar em contato|aguardar|esperar|passar (a )?questao|retornar/.test(s)) return 'aguardando';
  if (/fazer pessoalmente|fazer por/.test(s)) return 'sem_contato';
  if (/atendid|feit|presencial|convers|mensagem|ligac|pessoalmente/.test(s)) return 'feito';
  return 'outro';
}
function nota_(v) { if (v == null || v === '') return null; if (typeof v === 'number') return v; var n = String(v).match(/\d+(?:[.,]\d+)?/g); if (!n) return null; var x = n.map(function (z) { return parseFloat(z.replace(',', '.')); }); var m = x.reduce(function (a, b) { return a + b; }, 0) / x.length; return m >= 0 && m <= 10 ? Math.round(m * 10) / 10 : null; }
function pct_(v) { if (v == null) return null; if (typeof v === 'number') return v <= 1 ? Math.round(v * 100) : Math.round(v); var m = String(v).match(/(\d+(?:[.,]\d+)?)\s*%/); return m ? Math.round(parseFloat(m[1].replace(',', '.'))) : null; }
function dinheiro_(v) { if (v == null) return 0; if (typeof v === 'number') return v; return (String(v).match(/\d{1,3}(?:\.\d{3})*,\d{2}|\d+(?:[.,]\d+)?/g) || []).reduce(function (t, z) { return t + parseFloat(z.indexOf(',') >= 0 ? z.replace(/\./g, '').replace(',', '.') : z); }, 0); }
function linhas_(v) { return txt_(v).split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean); }

function organizar_(abas) {
  var saida = [], valores = {};
  abas.forEach(function (aba, ia) {
    var nomeAba = aba.nome, cab = (aba.linhas[0] || []).map(semAcento_);
    var col = function (prefixos) { for (var i = 0; i < cab.length; i++) if (cab[i] && prefixos.some(function (p) { return cab[i].indexOf(p) === 0; })) return i; return -1; };
    var C = { aluno: col(['aluno']), idade: col(['idade']), mat: col(['data matric']), curso: col(['curso']), prof: col(['professor']), mens: col(['mensalidade']), sala: col(['sala']), dia: col(['dia']), pres: col(['% presen', 'presen']), st: col(['status']), ult: col(['ultimo contato']), nota: col(['nota']), sit: col(['situa']), ret: col(['retorno']) };
    if (C.aluno < 0 || C.st < 0) return;
    var sem = /segundo|2/.test(semAcento_(nomeAba)) && !/primeiro/.test(semAcento_(nomeAba)) ? 2 : 1;
    aba.linhas.slice(1).forEach(function (l, k) {
      var bruto = txt_(l[C.aluno]); if (!bruto) return;
      var partes = bruto.split(/\n/), nome = partes[0].replace(/\s*idade\s*:?.*$/i, '').trim(); if (!nome || /^aluno/i.test(nome)) return;
      var idTxt = C.idade >= 0 ? txt_(l[C.idade]) : bruto.replace(partes[0], ''); var im = idTxt.match(/(\d{1,2})\s*(anos)?/);
      var id = 's' + sem + '-' + (k + 2);
      var st = txt_(l[C.st]);
      saida.push({
        id: id, sem: sem, aba: nomeAba, nome: nome, idade: im ? +im[1] : null,
        matricula: linhas_(C.mat >= 0 ? (typeof l[C.mat] === 'number' ? dataSerial_(l[C.mat]) : l[C.mat]) : '').join(' · '),
        cursos: linhas_(l[C.curso]), professores: linhas_(l[C.prof]).map(function (p) { return p.replace(/^prof(a|\.)?\.?\s*/i, ''); }),
        horario: linhas_(l[C.dia]).join(' · '), sala: C.sala >= 0 ? txt_(l[C.sala]) : '',
        presenca: pct_(l[C.pres]), status: st, categoria: categoria_(st), ultimoContato: txt_(l[C.ult], true),
        nota: nota_(l[C.nota]), situacao: C.sit >= 0 ? txt_(l[C.sit]) : '', retorno: C.ret >= 0 ? txt_(l[C.ret]) : ''
      });
      if (C.mens >= 0) valores[id] = Math.round(dinheiro_(l[C.mens]) * 100) / 100;
    });
  });
  return { linhas: saida, valores: valores };
}

/* ---------- execução ---------- */
function lerRetencao() {
  var t0 = Date.now(), props = PropertiesService.getScriptProperties();
  var blob = baixarPlanilha_();
  var hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, blob.getBytes()));
  var mudou = hash !== props.getProperty('RETENCAO_HASH');
  var writes = [];
  if (mudou) {
    var files = {}; Utilities.unzip(blob).forEach(function (f) { var n = f.getName(); if (/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^\/]+\.xml)$/.test(n)) files[n] = f.getDataAsString('UTF-8'); });
    var r = organizar_(lerWorkbook_(files));
    if (!r.linhas.length) throw new Error('Planilha lida, mas nenhuma linha de aluno foi reconhecida. Os títulos das colunas mudaram?');
    var tam = JSON.stringify(r.linhas).length; if (tam > 900000) throw new Error('Dados grandes demais para um documento (' + tam + ' bytes).');
    writes.push({ update: { name: docNome_('retencao', 'dados'), fields: campos_fs_({ em: new Date(), linhas: r.linhas }) } });
    writes.push({ update: { name: docNome_('retencao', 'valores'), fields: campos_fs_({ em: new Date(), valores: r.valores }) } });
    writes.push({ update: { name: docNome_('auditoria', 'ret_' + Date.now()), fields: campos_fs_({ em: new Date(), por: 'sistema', modulo: 'alunos', acao: 'Leu a planilha de retenção', item: r.linhas.length + ' linhas', de: '', para: 'planilha alterada' }) } });
  }
  writes.push({ update: { name: docNome_('retencao', 'status'), fields: campos_fs_({ lidaEm: new Date(), mudou: mudou, segundos: Math.round((Date.now() - t0) / 1000) }) } });
  fsCommit_(writes);
  if (mudou) props.setProperty('RETENCAO_HASH', hash);
  Logger.log(mudou ? 'Planilha de retenção atualizada no sistema.' : 'Planilha sem mudanças desde a última leitura.');
}

// Força regravar na próxima leitura (use se mexer neste código).
function limparMemoriaRetencao() { PropertiesService.getScriptProperties().deleteProperty('RETENCAO_HASH'); Logger.log('Ok: a próxima leitura regrava tudo.'); }

// Rode UMA vez: lê a planilha a cada 10 minutos.
function instalarAgendamentoRetencao() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'lerRetencao') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('lerRetencao').timeBased().everyMinutes(10).create();
  Logger.log('Agendamento criado: planilha de retenção a cada 10 minutos.');
}
