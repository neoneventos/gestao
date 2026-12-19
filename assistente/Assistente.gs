/**
 * Assistente do Gestão Neon — "porteiro" entre o site e a IA (Gemini, cota gratuita).
 *
 * - Guarda a chave da IA em segredo (Propriedades do script: GEMINI_API_KEY). Nunca cole a chave no código.
 * - Só responde a quem está logado no Gestão Neon e tem cadastro ativo.
 * - Recusa mensagens com CPF, RG, telefone ou e-mail (o site também bloqueia nomes de alunos antes de enviar).
 * - Não grava as perguntas em lugar nenhum. A IA recebe só o manual do sistema e a pergunta.
 * - Limite de 40 perguntas por pessoa por dia.
 */
var PROJETO = 'neon-gestao';
var FIREBASE_WEB_KEY = 'AIzaSyA4vhNqR5Gcz9gQZpi9WZdt6_U0sUtQSFA'; // chave pública do site (não é segredo)
var MANUAL_URL = 'https://neoneventos.github.io/gestao/manual.md';
var LIMITE_DIA = 40;
var TEMPOS = [];

function doPost(e) {
  try {
    var corpo = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var pergunta = String(corpo.pergunta || '').trim().slice(0, 800);
    if (!pergunta) return saida_({ ok: false, erro: 'Pergunta vazia.' });
    var email = conferirLogin_(String(corpo.token || ''));
    if (!email) return saida_({ ok: false, erro: 'Faça login no Gestão Neon de novo e tente outra vez.' });
    if (temDadoPessoal_(pergunta)) return saida_({ ok: false, erro: 'A mensagem parece ter CPF, telefone ou e-mail. Reescreva sem dados pessoais.' });
    if (!dentroDoLimite_(email)) return saida_({ ok: false, erro: 'Limite de perguntas de hoje atingido. Amanhã libera de novo.' });
    var historico = (corpo.historico || []).slice(-6).map(function (m) {
      return { role: m.de === 'ia' ? 'model' : 'user', parts: [{ text: String(m.texto || '').slice(0, 1500) }] };
    }).filter(function (m) { return !temDadoPessoal_(m.parts[0].text); });
    var resposta = perguntarIA_(historico.concat([{ role: 'user', parts: [{ text: pergunta }] }]));
    return saida_({ ok: true, resposta: resposta });
  } catch (err) {
    return saida_({ ok: false, erro: 'O assistente não conseguiu responder agora. Tente de novo em instantes.' });
  }
}

function doGet() { return saida_({ ok: true, servico: 'Assistente do Gestão Neon' }); }

function saida_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

// Confere o login do Firebase e se a pessoa tem cadastro ativo no sistema.
function conferirLogin_(token) {
  if (!token) return null;
  var r = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_WEB_KEY, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: token }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return null;
  var u = (JSON.parse(r.getContentText()).users || [])[0];
  if (!u || !u.email || !u.emailVerified) return null;
  var email = u.email.toLowerCase();
  var d = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PROJETO + '/databases/(default)/documents/usuarios/' + encodeURIComponent(email), {
    headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  if (d.getResponseCode() !== 200) return null;
  var f = JSON.parse(d.getContentText()).fields || {};
  return f.ativo && f.ativo.booleanValue === true ? email : null;
}

function temDadoPessoal_(t) {
  return /(\d[\s.()-]*){8,}/.test(t)    // CPF, RG, telefone fixo ou celular (8 ou mais dígitos, com ou sem espaços e pontos)
    || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(t); // e-mail
}

function dentroDoLimite_(email) {
  var c = CacheService.getScriptCache(), k = 'lim_' + Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMdd') + '_' + email;
  var n = parseInt(c.get(k) || '0', 10);
  if (n >= LIMITE_DIA) return false;
  c.put(k, String(n + 1), 21600);
  return true;
}

function manual_() {
  var c = CacheService.getScriptCache(), m = c.get('manual3');
  if (m) return m;
  m = UrlFetchApp.fetch(MANUAL_URL, { muteHttpExceptions: true }).getContentText();
  if (m.length < 90000) c.put('manual3', m, 900); // manual atualizado chega em até 15 minutos
  return m;
}

// Escolhe sozinho um modelo "Flash" disponível na cota gratuita (os nomes mudam com o tempo).
function modelos_() {
  var c = CacheService.getScriptCache(), m = c.get('modelos2');
  if (m) return JSON.parse(m);
  var chave = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  var r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': chave }, muteHttpExceptions: true });
  var lista = (JSON.parse(r.getContentText()).models || []).filter(function (x) {
    return (x.supportedGenerationMethods || []).indexOf('generateContent') >= 0 && /flash/.test(x.name) && !/image|tts|audio|live|preview|exp|thinking/.test(x.name);
  }).map(function (x) { return x.name; });
  lista.sort(function (a, b) { var va = parseFloat((a.match(/(\d+(\.\d+)?)/) || [0, 0])[1]), vb = parseFloat((b.match(/(\d+(\.\d+)?)/) || [0, 0])[1]); return (/lite/.test(b) ? 1 : 0) - (/lite/.test(a) ? 1 : 0) || vb - va; });
  c.put('modelos2', JSON.stringify(lista.slice(0, 4)), 86400);
  return lista.slice(0, 4);
}

function perguntarIA_(conteudos) {
  var chave = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!chave) throw new Error('sem chave');
  var instrucao = 'Você é o assistente do Gestão Neon, o sistema interno da Neon Escola de Música. Responda em português do Brasil, de forma curta e direta, com passos numerados quando for um "como faço". Em cada passo, diga onde fica: o caminho no menu (por exemplo, Eventos › nome do evento › aba Tarefas) e o nome exato do botão. ' +
    'Use SOMENTE o manual abaixo. Se a resposta não estiver no manual, diga que não sabe e sugira falar com o Jefferson. Não invente telas, botões ou funções. ' +
    'Você não tem acesso a nenhum dado do sistema (alunos, tarefas, valores); se perguntarem sobre dados, explique onde a pessoa encontra a informação no sistema. ' +
    'Nunca peça nomes, documentos ou dados de alunos.\n\n=== MANUAL ===\n' + manual_();
  var ultimo = '';
  var lista = modelos_();
  for (var i = 0; i < lista.length; i++) {
    // 1ª tentativa: resposta direta, sem tempo de raciocínio; se o modelo não aceitar o ajuste, tenta sem ele
    var configs = [{ temperature: 0.2, maxOutputTokens: 2048, thinkingConfig: { thinkingBudget: 0 } }, { temperature: 0.2, maxOutputTokens: 2048, thinkingConfig: { thinkingLevel: 'low' } }, { temperature: 0.2, maxOutputTokens: 2048 }];
    for (var k = 0; k < configs.length; k++) {
      var t0 = Date.now();
      var r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/' + lista[i] + ':generateContent', {
        method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': chave }, muteHttpExceptions: true,
        payload: JSON.stringify({ systemInstruction: { parts: [{ text: instrucao }] }, contents: conteudos, generationConfig: configs[k] }) });
      TEMPOS.push(lista[i].replace('models/', '') + ' [ajuste ' + (k + 1) + ']: ' + r.getResponseCode() + ' em ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
      if (r.getResponseCode() === 200) {
        var j = JSON.parse(r.getContentText());
        var partes = (((j.candidates || [])[0] || {}).content || {}).parts || [];
        var texto = partes.filter(function (p) { return !p.thought; }).map(function (p) { return p.text || ''; }).join('').trim();
        if (texto) return texto + ((((j.candidates || [])[0] || {}).finishReason === 'MAX_TOKENS') ? '…' : '');
      }
      ultimo = r.getResponseCode();
      if (r.getResponseCode() !== 400) break; // 400 = ajuste não aceito: tenta o próximo ajuste; outro erro: próximo modelo
    }
  }
  throw new Error('IA indisponível ' + ultimo);
}

// Rode esta função uma vez, pelo editor, para conferir se a chave e a IA funcionam.
function testarAssistente() {
  CacheService.getScriptCache().remove('modelos2');
  Logger.log('Modelos (em ordem de preferência): ' + modelos_().join(', '));
  var t0 = Date.now(), resp = perguntarIA_([{ role: 'user', parts: [{ text: 'Como eu marco uma tarefa como feita?' }] }]);
  Logger.log('Tentativas: ' + TEMPOS.join(' | '));
  Logger.log('Tempo total: ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  Logger.log(resp);
}
