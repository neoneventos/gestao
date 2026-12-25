// Neon Gestão — SINCRONIZAÇÃO Emusys → Firebase (Firestore)
// Usa as funções de leitura do Código.gs (get_, todos_, aulas_, lista_), que só fazem GET.
// Grava no Firestore com a própria conta Google da escola (dona do projeto Firebase): sem chave extra, sem custo.
// Propriedades do script necessárias: EMUSYS_TOKEN e FIREBASE_PROJECT_ID.

function projeto_() {
  var p = PropertiesService.getScriptProperties().getProperty('FIREBASE_PROJECT_ID');
  if (!p) throw new Error('Falta FIREBASE_PROJECT_ID nas Propriedades do script.');
  return p;
}
function fsBase_() { return 'https://firestore.googleapis.com/v1/projects/' + projeto_() + '/databases/(default)/documents'; }
function fsHeaders_() { return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': projeto_() }; }

// Converte valores JS para o formato do Firestore.
function fv_(v) {
  if (v === null || v === undefined) return { nullValue: 'NULL_VALUE' };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') { if (!isFinite(v)) return { nullValue: 'NULL_VALUE' }; return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; }
  if (v instanceof Date) return isNaN(v.getTime()) ? { nullValue: 'NULL_VALUE' } : { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fv_) } };
  if (typeof v === 'object') { var f = {}; for (var k in v) f[k] = fv_(v[k]); return { mapValue: { fields: f } }; }
  return { stringValue: String(v) };
}
function campos_fs_(obj) { var f = {}; for (var k in obj) f[k] = fv_(obj[k]); return f; }

// Grava em lotes de até 400 operações.
function fsCommit_(writes) {
  for (var i = 0; i < writes.length; i += 400) {
    var r = UrlFetchApp.fetch(fsBase_().replace('/documents', '/documents:commit'), {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: fsHeaders_(),
      payload: JSON.stringify({ writes: writes.slice(i, i + 400) })
    });
    if (r.getResponseCode() !== 200) throw new Error('Firestore: HTTP ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
  }
}
function docNome_(col, id) { return 'projects/' + projeto_() + '/databases/(default)/documents/' + col + '/' + id; }

// Lista os ids que já existem numa coleção (para apagar quem saiu).
function fsIds_(col) {
  var ids = [], token = null;
  do {
    var url = fsBase_() + '/' + col + '?pageSize=300&mask.fieldPaths=__name__' + (token ? '&pageToken=' + encodeURIComponent(token) : '');
    var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: fsHeaders_() });
    if (r.getResponseCode() !== 200) throw new Error('Firestore (listar ' + col + '): HTTP ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
    var j = JSON.parse(r.getContentText());
    (j.documents || []).forEach(function (d) { ids.push(d.name.split('/').pop()); });
    token = j.nextPageToken;
  } while (token);
  return ids;
}

function substituirColecao_(col, docs) {
  var novos = {}, writes = [];
  docs.forEach(function (d) { novos[String(d.id)] = true; writes.push({ update: { name: docNome_(col, d.id), fields: campos_fs_(d.dados) } }); });
  fsIds_(col).forEach(function (id) { if (!novos[id]) writes.push({ delete: docNome_(col, id) }); });
  fsCommit_(writes);
  return docs.length;
}

function separaCurso_(nome) {
  var m = /^(.*?)\s*\((Neon|Domicílio|Domicilio)\)\s*$/.exec(nome || '');
  return m ? { curso: m[1], local: m[2] === 'Neon' ? 'Neon' : 'Domicílio' } : { curso: nome || '', local: 'Neon' };
}

// Presenças por aluno. O Emusys deixa "ausente" quando ninguém faz a chamada e não diz qual é qual (registro_presenca vem vazio).
// Por isso a ausência só vira falta quando há sinal de que o professor fez a chamada naquele dia: deu presença a alguém,
// ou a presença dele próprio tem horário. Sem esse sinal, a aula não conta. Aulas de hoje também não.
function presencas_(aulas, hoje) {
  var dia = function (a) { return String(a.data_hora_inicio || '').slice(0, 10); }, chamada = {}, pres = {}, n = { presentes: 0, faltas: 0, justificadas: 0, semChamada: 0, soPeloProfessor: 0 };
  var validas = aulas.filter(function (a) { return !a.cancelada && dia(a) && dia(a) < hoje; });
  validas.forEach(function (a) {
    var deu = (a.alunos || []).some(function (al) { return al.presenca === 'presente'; });
    if (deu) (a.professores || []).forEach(function (p) { chamada[p.id + '|' + dia(a)] = true; });
  });
  validas.sort(function (a, b) { return String(a.data_hora_inicio).localeCompare(String(b.data_hora_inicio)); }).forEach(function (a) {
    var peloDia = (a.professores || []).some(function (p) { return chamada[p.id + '|' + dia(a)]; }), peloProf = (a.professores || []).some(function (p) { return p.presenca === 'presente' && p.horario_presenca; });
    (a.alunos || []).forEach(function (al) {
      var v = null;
      if (al.presenca === 'presente') { v = 'p'; n.presentes++; }
      else if (al.presenca === 'ausente') {
        if (a.justificada) { v = 'j'; n.justificadas++; }
        else if (peloDia || peloProf) { v = 'f'; n.faltas++; if (!peloDia) n.soPeloProfessor++; }
        else n.semChamada++;
      }
      if (!v) return;
      var l = pres[al.id_aluno] || []; l.push(v); pres[al.id_aluno] = l.slice(-8);
    });
  });
  return { pres: pres, n: n };
}

// Sincronização completa. Rode pelo editor ou deixe o agendamento diário fazer.
function sincronizar() {
  var t0 = Date.now();
  var ativas = todos_('matriculas', { status: 'ativa' }, 60);
  var tranc = todos_('matriculas', { status: 'trancada' }, 20);
  if (ativas.erro) throw new Error('Emusys (matrículas): ' + JSON.stringify(ativas.erro));
  if (!ativas.completo || !tranc.completo) throw new Error('Emusys: leitura de matrículas incompleta; nada foi gravado.');
  var aul = aulas_(56);
  if (aul.erro) throw new Error('Emusys (aulas): ' + JSON.stringify(aul.erro));
  var prof = get_('professores', {}), sal = get_('salas', {});

  var P = presencas_(aul.itens, Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd')), pres = P.pres;

  // agrupa matrículas por aluno
  var porAluno = {};
  ativas.itens.concat(tranc.itens).forEach(function (m) {
    var a = m.aluno || {}; if (!a.id) return;
    var x = porAluno[a.id];
    if (!x) {
      var nasc = a.data_nascimento ? new Date(a.data_nascimento) : null;
      x = porAluno[a.id] = {
        nome: a.nome || '', idade: idade_(a.data_nascimento),
        anivDia: nasc ? nasc.getUTCDate() : null, anivMes: nasc ? nasc.getUTCMonth() + 1 : null,
        responsavel: m.responsavel && m.responsavel.nome ? String(m.responsavel.nome).split(' ')[0] : '',
        status: 'trancada', naoRenova: false, cursos: [], presencas: pres[a.id] || []
      };
    }
    if (m.status === 'ativa') x.status = 'ativa';
    var c = m.contrato_atual || {};
    if (c.flag_nao_vai_renovar) x.naoRenova = true;
    (c.disciplinas || []).forEach(function (d) {
      var sc = separaCurso_(d.nome), g = (d.agendamentos || [])[0] || {};
      x.cursos.push({ curso: sc.curso, local: sc.local, turma: d.nome_turma || '', professor: d.nome_professor || '', profId: d.id_professor || null,
        dia: g.dia_da_semana_nome || '', diaN: g.dia_da_semana == null ? null : g.dia_da_semana, hora: String(g.horario || '').slice(0, 5),
        duracao: g.duracao_em_minutos || null, sala: g.nome_sala || '', status: m.status || '', desde: m.data_matricula || '' });
    });
  });

  var alunos = Object.keys(porAluno).map(function (id) {
    var x = porAluno[id];
    var kids = x.cursos.some(function (c) { return /musicaliza/i.test(c.curso); });
    x.revisarCadastro = x.idade === null ? 'sem data de nascimento' : (x.idade < 3 && !kids ? 'idade improvável para o curso' : '');
    x.atualizadoEm = new Date();
    return { id: id, dados: x };
  });
  var profs = lista_(prof).map(function (p) { return { id: p.id, dados: { nome: p.nome || '' } }; });
  var salas = lista_(sal).map(function (s) { return { id: s.id, dados: { nome: s.nome || '' } }; });

  var nA = substituirColecao_('emusys_alunos', alunos);
  substituirColecao_('emusys_professores', profs);
  substituirColecao_('emusys_salas', salas);
  var meta = { em: new Date(), alunos: nA, matriculas: ativas.itens.length + tranc.itens.length, aulas: aul.itens.length, professores: profs.length, salas: salas.length, segundos: Math.round((Date.now() - t0) / 1000) };
  fsCommit_([
    { update: { name: docNome_('emusys_meta', 'sync'), fields: campos_fs_(meta) } },
    { update: { name: docNome_('auditoria', 'sync_' + Date.now()), fields: campos_fs_({ em: new Date(), por: 'sistema', modulo: 'alunos', acao: 'Sincronizou com o Emusys', item: nA + ' alunos, ' + meta.matriculas + ' matrículas', de: '', para: meta.segundos + ' s' }) } }
  ]);
  Logger.log('Sincronizado: ' + JSON.stringify(meta));
  Logger.log('Presenças em 56 dias: ' + P.n.presentes + ' presentes, ' + P.n.faltas + ' faltas (' + P.n.soPeloProfessor + ' só pelo horário do professor), ' + P.n.justificadas + ' justificadas, ' + P.n.semChamada + ' ausentes sem sinal de chamada, que não contam.');
  return meta;
}

// Rode UMA vez: agenda a sincronização a cada 1 hora (substitui qualquer agendamento anterior).
// Cada rodada leva ~1,5 min; 24 por dia = ~36 min, dentro do limite gratuito de 90 min/dia.
function instalarAgendamento() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sincronizar') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sincronizar').timeBased().everyHours(1).create();
  Logger.log('Agendamento criado: a cada 1 hora.');
}
