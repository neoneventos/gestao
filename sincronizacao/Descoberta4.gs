/**
 * Descoberta 4: como o Emusys registra as FALTAS. SÓ LEITURA (GET): não grava nada.
 * Mostra apenas contagens: nenhum nome de aluno, professor ou turma.
 * Rode descobrirPresencas() e mande o registro. Usa aulas_ (Código.gs).
 */
function descobrirPresencas() {
  var aul = aulas_(56); if (aul.erro) throw new Error('Emusys (aulas): ' + JSON.stringify(aul.erro));
  var hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd'), soma = {}, semanas = {}, n = 0;
  var v = function (x) { return x === null || x === undefined || x === '' ? '(vazio)' : String(x).slice(0, 30); };
  aul.itens.forEach(function (a) {
    var dia = String(a.data_hora_inicio || '').slice(0, 10); if (!dia || dia >= hoje) return;
    (a.alunos || []).forEach(function (al) {
      n++;
      var k = 'presenca=' + v(al.presenca) + ' | registro=' + v(al.registro_presenca) + ' | horario=' + (al.horario_presenca ? 'sim' : 'não') + ' | cancelada=' + (a.cancelada ? 'sim' : 'não') + ' | justificada=' + (a.justificada ? 'sim' : 'não') + ' | reagendada=' + (a.reagendada ? 'sim' : 'não');
      soma[k] = (soma[k] || 0) + 1;
      if (!a.cancelada) { var m = dia.slice(0, 7); semanas[m] = semanas[m] || {}; var p = v(al.presenca) + '/' + v(al.registro_presenca); semanas[m][p] = (semanas[m][p] || 0) + 1; }
    });
  });
  Logger.log('== PRESENÇAS EM 56 DIAS (' + n + ' alunos em aula' + (aul.completo ? '' : ', leitura incompleta') + ') ==\n' + Object.keys(soma).sort(function (a, b) { return soma[b] - soma[a]; }).map(function (k) { return '  ' + soma[k] + '  ' + k; }).join('\n'));
  Logger.log('== POR MÊS, SEM AS CANCELADAS ==\n' + Object.keys(semanas).sort().map(function (m) { return '  ' + m + ': ' + Object.keys(semanas[m]).map(function (p) { return p + ' ' + semanas[m][p]; }).join(' · '); }).join('\n'));
}
