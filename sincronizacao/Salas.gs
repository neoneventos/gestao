/**
 * Ocupação das salas da sede: lê aulas e matrículas do Emusys (SÓ LEITURA) e grava um resumo no Firebase, na coleção "salas".
 * Só a diretoria (perfil Administrador) consegue ler. Não guarda nomes de alunos, responsáveis, professores nem turmas:
 * apenas sala, dia, horário, duração, curso e tipo da aula.
 *  - salas/grade: horários fixos das matrículas ativas (semana normal)
 *  - salas/m-AAAA-MM: aulas com data daquele mês
 *  - salas/status: quando rodou e até que dia há informação
 * Usa todos_, get_, lista_ (Código.gs) e campos_fs_, docNome_, fsCommit_ (Sync.gs).
 * Rode lerSalas() uma vez e depois instalarAgendamentoSalas().
 */
var SALAS_SEDE = /^neon (est[uú]dio|sala\s*\d+)/i;
function salaMin_(h) { var p = /(\d{1,2}):(\d{2})/.exec(String(h || '')); return p ? +p[1] * 60 + +p[2] : null; }
function salaCurso_(n) { return String(n || '').replace(/\s*\((Neon|Domic[ií]lio)\)\s*$/i, '').trim() || 'Aula'; }

function lerSalas() {
  var t0 = Date.now(), tz = 'America/Sao_Paulo', hoje = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), ano = +hoje.slice(0, 4), mes = +hoje.slice(5, 7);
  var iso = function (d) { return d.toISOString().slice(0, 10); };
  var de = iso(new Date(Date.UTC(ano, mes - 2, 1))), ate = iso(new Date(Date.UTC(ano, mes + 2, 0))); // mês passado até o fim do 2º mês seguinte
  var sal = get_('salas', {}); if (sal.erro) throw new Error('Emusys (salas): ' + JSON.stringify(sal));
  var salas = lista_(sal).map(function (s) { return String(s.nome || '').trim(); }).filter(function (n) { return SALAS_SEDE.test(n); }).sort();
  if (!salas.length) throw new Error('Nenhuma sala da sede encontrada. Nada foi gravado.');

  // um mês por vez, para não pedir um período grande demais; descobre o formato de data que a API aceita
  var meses = {}, m = de.slice(0, 7), itens = [], sep = null;
  while (m <= ate.slice(0, 7)) {
    meses[m] = [];
    var fimMes = iso(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0))), r = null, tenta = sep ? [sep] : ['T', ' '];
    for (var k0 = 0; k0 < tenta.length; k0++) { r = todos_('aulas', { data_hora_inicial: m + '-01' + tenta[k0] + '00:00:00', data_hora_final: fimMes + tenta[k0] + '23:59:59' }, 60); if (!r.erro) { sep = tenta[k0]; break; } }
    if (r.erro || !r.completo) throw new Error('Emusys (aulas de ' + m + '): leitura incompleta; nada foi gravado. ' + JSON.stringify(r.erro || ''));
    itens = itens.concat(r.itens); m = iso(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 1))).slice(0, 7);
  }
  var mat = todos_('matriculas', { status: 'ativa' }, 60);
  if (mat.erro || !mat.completo) throw new Error('Emusys (matrículas): leitura incompleta; nada foi gravado. ' + JSON.stringify(mat.erro || ''));

  itens.forEach(function (a) {
    var i = salas.indexOf(String(a.sala_nome || '').trim()), d = String(a.data_hora_inicio || ''), ini = salaMin_(d.slice(10)), x = meses[d.slice(0, 7)]; if (i < 0 || ini === null || !x) return;
    x.push([i, +d.slice(8, 10), ini, a.duracao_minutos || 50, String(a.categoria || 'normal').slice(0, 12), a.cancelada ? 1 : 0, salaCurso_(a.curso_nome)]);
  });
  var DIAS = { dom: 0, seg: 1, ter: 2, qua: 3, qui: 4, sex: 5, sab: 6 }, g = {};
  mat.itens.forEach(function (x) { ((x.contrato_atual || {}).disciplinas || []).forEach(function (d) { (d.agendamentos || []).forEach(function (h) {
    var i = salas.indexOf(String(h.nome_sala || '').trim()), dn = DIAS[String(h.dia_da_semana_nome || '').toLowerCase().replace('á', 'a').slice(0, 3)], ini = salaMin_(h.horario); if (i < 0 || dn === undefined || ini === null) return;
    var c = salaCurso_(d.nome), k = [i, dn, ini, c].join('|'); if (!g[k]) g[k] = [i, dn, ini, h.duracao_em_minutos || 50, c, 0]; g[k][5]++;
  }); }); });
  var grade = Object.keys(g).map(function (k) { return g[k]; }), agora = new Date(), w = [];
  var poe = function (id, o) { o.em = agora; w.push({ update: { name: docNome_('salas', id), fields: campos_fs_(o) } }); };
  Object.keys(meses).forEach(function (k) { poe('m-' + k, { json: JSON.stringify({ salas: salas, aulas: meses[k] }) }); });
  poe('grade', { json: JSON.stringify({ salas: salas, grade: grade }) });
  poe('status', { de: de, ate: ate });
  fsCommit_(w);
  Logger.log('Salas: ' + salas.join(', ') + ' | grade fixa: ' + grade.length + ' horários | ' + Object.keys(meses).map(function (k) { return k + ': ' + meses[k].length; }).join(' · ') + ' aulas | ' + Math.round((Date.now() - t0) / 1000) + ' s');
}
function instalarAgendamentoSalas() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'lerSalas') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('lerSalas').timeBased().everyDays(1).atHour(5).inTimezone('America/Sao_Paulo').create();
  Logger.log('Agendado: todo dia, entre 5h e 6h.');
}
