// Neon Gestão — TESTE AO VIVO da API do Emusys (Google Apps Script, gratuito)
// - Só faz consultas (GET) em: matriculas, aulas, professores, salas.
// - O token fica nas Propriedades do script (Configurações do projeto), nunca no código.
// - Descarta CPF, endereço, e-mail, telefone, dados financeiros e de saúde antes de mostrar.

var BASE = 'https://api.emusys.com.br/v1/';
var PERMITIDOS = ['matriculas', 'aulas', 'professores', 'salas'];
var SENSIVEL = /cpf|rg|endereco|email|telefone|celular|observ|valor|cobranca|fatura|vencimento|forma_pagamento|inadimplente|desconto|bolsa|plano|anamnese|foto|campos_personalizados\.|responsavel\.data_nascimento/i;

// A página já sai pronta: o script lê o Emusys antes e coloca os dados nela.
function doGet() {
  var d;
  try { d = carregar(); } catch (e) { d = { falha: String(e && e.message || e) }; }
  var t = HtmlService.createTemplateFromFile('Pagina');
  t.dados = JSON.stringify(d).replace(/</g, '\\u003c');
  t.url = ScriptApp.getService().getUrl();
  return t.evaluate()
    .setTitle('Neon Gestão · teste ao vivo do Emusys')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function token_() {
  var t = PropertiesService.getScriptProperties().getProperty('EMUSYS_TOKEN');
  if (!t) throw new Error('Falta o token: em Configurações do projeto > Propriedades do script, crie EMUSYS_TOKEN.');
  return t;
}

function get_(caminho, params) {
  if (PERMITIDOS.indexOf(caminho) < 0) throw new Error('Endpoint não permitido: ' + caminho);
  var q = [];
  for (var k in params) if (params[k] !== null && params[k] !== undefined && params[k] !== '') q.push(k + '=' + encodeURIComponent(params[k]));
  var url = BASE + caminho + (q.length ? '?' + q.join('&') : '');
  var t = token_();
  for (var tentativa = 0; tentativa < 3; tentativa++) {
    var r = UrlFetchApp.fetch(url, { method: 'get', muteHttpExceptions: true, headers: { token: t, Authorization: 'Bearer ' + t, Accept: 'application/json' } });
    var code = r.getResponseCode();
    if (code === 429) { Utilities.sleep(5000); continue; }
    if (code < 200 || code >= 300) return { erro: 'HTTP ' + code, corpo: String(r.getContentText()).slice(0, 200) };
    return JSON.parse(r.getContentText());
  }
  return { erro: 'Limite de consultas atingido (429)' };
}

// Acha a lista dentro da resposta, qualquer que seja o nome dela.
function lista_(r) {
  if (Array.isArray(r)) return r;
  if (!r || typeof r !== 'object') return [];
  if (Array.isArray(r.items)) return r.items;
  if (Array.isArray(r.itens)) return r.itens;
  if (Array.isArray(r.data)) return r.data;
  for (var k in r) if (Array.isArray(r[k]) && k !== 'erros') return r[k];
  return [];
}

function todos_(caminho, params, maxPaginas) {
  var itens = [], cursor = null, erro = null, completo = false;
  for (var p = 0; p < maxPaginas; p++) {
    var pr = JSON.parse(JSON.stringify(params || {})); pr.limite = 50; if (cursor) pr.cursor = cursor;
    var r = get_(caminho, pr);
    if (r.erro) { erro = r; break; }
    itens = itens.concat(lista_(r));
    if (!r.paginacao || !r.paginacao.tem_mais) { completo = true; break; }
    cursor = r.paginacao.proximo_cursor;
    Utilities.sleep(1100);
  }
  return { itens: itens, erro: erro, completo: completo };
}

// Lista só os NOMES dos campos que vieram (sem valores), para ajustar o sistema.
function campos_(obj, prefixo, out) {
  out = out || {};
  if (!obj || typeof obj !== 'object') return out;
  if (Array.isArray(obj)) { if (obj.length) campos_(obj[0], prefixo + '[]', out); return out; }
  for (var k in obj) { var p = prefixo ? prefixo + '.' + k : k; out[p] = true; if (obj[k] && typeof obj[k] === 'object') campos_(obj[k], p, out); }
  return out;
}
function nomesCampos_(obj) { return Object.keys(campos_(obj || {}, '')).filter(function (k) { return !SENSIVEL.test(k); }); }

function idade_(nasc) {
  if (!nasc) return null;
  var n = new Date(nasc), h = new Date();
  var i = h.getFullYear() - n.getFullYear();
  if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) i--;
  return i;
}

// Aulas: o Emusys recusou a data no formato ISO. Tenta os formatos mais comuns até um funcionar.
function aulas_(dias) {
  var fim = new Date(), ini = new Date(); ini.setDate(ini.getDate() - dias);
  var tz = 'America/Sao_Paulo';
  var formatos = ["yyyy-MM-dd'T'HH:mm:ss", 'yyyy-MM-dd HH:mm:ss', "yyyy-MM-dd'T'HH:mm", 'yyyy-MM-dd'];
  var ultimo = null;
  for (var i = 0; i < formatos.length; i++) {
    var r = todos_('aulas', { data_hora_inicial: Utilities.formatDate(ini, tz, formatos[i]), data_hora_final: Utilities.formatDate(fim, tz, formatos[i]) }, 40);
    if (!r.erro) { r.formato = formatos[i]; return r; }
    ultimo = r;
    if (String(r.erro.corpo || '').indexOf('data') < 0) break; // erro que não é de data: não adianta tentar outro formato
  }
  return ultimo;
}

// Chamada pela página.
function carregar() {
  var t0 = Date.now();
  var status = {};
  var ativas = todos_('matriculas', { status: 'ativa' }, 60);
  var tranc = todos_('matriculas', { status: 'trancada' }, 20);
  var mats = ativas.itens.concat(tranc.itens);
  status.matriculas = ativas.erro ? ativas.erro : { ok: true, n: mats.length, obs: (ativas.completo && tranc.completo) ? 'completo' : 'INCOMPLETO (teto de páginas)' };
  var aul = aulas_(28);
  status.aulas = aul.erro ? aul.erro : { ok: true, n: aul.itens.length, obs: 'formato de data: ' + aul.formato };
  var prof = get_('professores', {});
  status.professores = prof.erro ? prof : { ok: true, n: lista_(prof).length };
  var sal = get_('salas', {});
  status.salas = sal.erro ? sal : { ok: true, n: lista_(sal).length };

  // presenças: só faltas REGISTRADAS contam (o Emusys marca "ausente" por padrão)
  var pres = {};
  (aul.itens || []).filter(function (a) { return !a.cancelada; })
    .sort(function (a, b) { return String(a.data_hora_inicio).localeCompare(String(b.data_hora_inicio)); })
    .forEach(function (a) {
      (a.alunos || []).forEach(function (al) {
        var v = null;
        if (al.presenca === 'presente') v = 'p';
        else if (al.presenca === 'ausente' && al.registro_presenca === 'registrado') v = 'f';
        if (!v) return;
        var l = pres[al.id_aluno] || []; l.push(v); pres[al.id_aluno] = l.slice(-8);
      });
    });

  var alunos = mats.map(function (m) {
    var a = m.aluno || {}, c = m.contrato_atual || {}, d = (c.disciplinas || [])[0] || {}, g = (d.agendamentos || [])[0] || {};
    var nasc = a.data_nascimento ? new Date(a.data_nascimento) : null;
    return {
      nome: a.nome || '', idade: idade_(a.data_nascimento),
      aniv: nasc ? ('0' + nasc.getUTCDate()).slice(-2) + '/' + ('0' + (nasc.getUTCMonth() + 1)).slice(-2) : '',
      status: m.status || '', dm: m.data_matricula || '',
      curso: d.nome || '', turma: d.nome_turma || '',
      prof: d.nome_professor || (d.professor && d.professor.nome) || '',
      dia: g.dia_da_semana_nome || g.dia_semana || '', hora: String(g.horario || '').slice(0, 5), sala: g.nome_sala || g.sala_nome || '',
      freqEmusys: d.frequencia_de_aulas == null ? '' : String(d.frequencia_de_aulas),
      naoRenova: !!c.flag_nao_vai_renovar,
      nDisc: (c.disciplinas || []).length,
      fr: pres[a.id] || []
    };
  });

  return {
    em: new Date().toISOString(), segundos: Math.round((Date.now() - t0) / 1000), status: status, alunos: alunos,
    camposMatricula: nomesCampos_(mats[0]),
    camposAula: nomesCampos_((aul.itens || [])[0]),
    camposProfessor: nomesCampos_(lista_(prof)[0]),
    camposSala: nomesCampos_(lista_(sal)[0]),
    chavesProfessores: prof && !prof.erro && !Array.isArray(prof) ? Object.keys(prof) : [],
    chavesSalas: sal && !sal.erro && !Array.isArray(sal) ? Object.keys(sal) : []
  };
}

// Teste pelo editor: escolha "teste" na barra de cima e clique em Executar.
// Mostra só se cada consulta funcionou, quantidades e os NOMES dos campos (sem dados de alunos).
function teste() {
  var r = carregar();
  Logger.log('Consultas: ' + JSON.stringify(r.status));
  Logger.log('Tempo: ' + r.segundos + ' s · Matrículas (ativas + trancadas): ' + r.alunos.length);
  Logger.log('Com curso: ' + r.alunos.filter(function (a) { return a.curso; }).length + ' · com professor: ' + r.alunos.filter(function (a) { return a.prof; }).length + ' · com dia e hora: ' + r.alunos.filter(function (a) { return a.dia && a.hora; }).length + ' · com sala: ' + r.alunos.filter(function (a) { return a.sala; }).length + ' · com presença: ' + r.alunos.filter(function (a) { return a.fr.length; }).length + ' · marcados "não vai renovar": ' + r.alunos.filter(function (a) { return a.naoRenova; }).length);
  Logger.log('Exemplos de frequência_de_aulas: ' + r.alunos.slice(0, 5).map(function (a) { return a.freqEmusys; }).join(' | '));
  Logger.log('Campos da aula: ' + r.camposAula.join(', '));
  Logger.log('Professores, chaves da resposta: ' + r.chavesProfessores.join(', ') + ' · campos: ' + r.camposProfessor.join(', '));
  Logger.log('Salas, chaves da resposta: ' + r.chavesSalas.join(', ') + ' · campos: ' + r.camposSala.join(', '));
}
