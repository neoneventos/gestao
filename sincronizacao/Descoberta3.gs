/**
 * Descoberta 3: ocupação das SALAS (pedido do Ariel). SÓ LEITURA (GET): não grava nada no Emusys nem no Firebase.
 * Mostra: o que a API diz das salas, se as aulas com data trazem sala e tipo (experimental, reposição, ensaio),
 * e a grade fixa por sala e dia. Nunca mostra nomes de alunos, responsáveis, professores ou turmas.
 * Rode a função descobrirSalas() e mande o registro. Leva uns 2 a 4 minutos.
 * Usa BASE, get_, todos_, aulas_, lista_ (Código.gs) e getDesc_ (Descoberta.gs).
 */
var D3_PESSOA = /alun|professor|responsav|pessoa|usuario|cliente|nome_turma|turma\.nome|observ|anota|descri|conteudo|cpf|email|fone|celular|endereco|nascimento|valor|link|url|foto/i;
var D3_UTIL = /sala|tipo|categoria|cancel|justific|repos|experiment|ensaio|status|situacao|duracao|origem|evento|local|unidade|flag|capacid|lotac|vaga/i;
// Só mostra o nome de salas da escola ("Neon ..."): as outras podem ter nome ou endereço de aluno.
function d3Sala_(n) { return !n ? '' : /^neon/i.test(n) ? String(n) : '(fora do padrão "Neon")'; }

function d3Campos_(o, pre, campos, vals) {
  if (!o || typeof o !== 'object') return;
  if (Array.isArray(o)) { o.forEach(function (x) { d3Campos_(x, pre + '[]', campos, vals); }); return; }
  Object.keys(o).forEach(function (k) {
    var p = pre ? pre + '.' + k : k, v = o[k]; campos[p] = 1;
    if (v !== null && typeof v === 'object') return d3Campos_(v, p, campos, vals);
    if (!D3_UTIL.test(p) || D3_PESSOA.test(p) || /(^|[._])id([._]|$)/i.test(p)) return;
    var s = v === null || v === '' ? '(vazio)' : /sala/i.test(p) && typeof v === 'string' ? d3Sala_(v) : String(v).slice(0, 40); vals[p] = vals[p] || {}; vals[p][s] = (vals[p][s] || 0) + 1;
  });
}
function d3Mostra_(itens) {
  var c = {}, v = {}, l = []; itens.forEach(function (x) { d3Campos_(x, '', c, v); });
  l.push('  campos: ' + (Object.keys(c).join(', ') || '(nenhum)').slice(0, 1800));
  Object.keys(v).forEach(function (k) {
    var o = Object.keys(v[k]).sort(function (a, b) { return v[k][b] - v[k][a]; });
    l.push('  » ' + k + ': ' + o.slice(0, 20).map(function (x) { return x + ' (' + v[k][x] + ')'; }).join(' · ') + (o.length > 20 ? ' … +' + (o.length - 20) : ''));
  });
  return l;
}
function d3Min_(h) { var p = /(\d{1,2}):(\d{2})/.exec(String(h || '')); return p ? +p[1] * 60 + +p[2] : null; }
function d3Hm_(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }
function d3Log_(titulo, l) { Logger.log('== ' + titulo + ' ==\n' + l.join('\n')); }

function descobrirSalas() {
  // 1. salas
  var sal = get_('salas', {}); if (sal.erro) throw new Error('Emusys (salas): ' + JSON.stringify(sal));
  var salas = lista_(sal);
  d3Log_('SALAS (' + salas.length + ')', d3Mostra_(salas).concat('  nomes: ' + salas.map(function (s) { return d3Sala_(s.nome) || '?'; }).join(' · ')));

  // 2. aulas com data: últimas 8 semanas
  var aul = aulas_(56); if (aul.erro) throw new Error('Emusys (aulas): ' + JSON.stringify(aul.erro));
  var datas = aul.itens.map(function (a) { return String(a.data_hora_inicio || '').slice(0, 10); }).filter(String).sort();
  d3Log_('AULAS PASSADAS (' + aul.itens.length + (aul.completo ? '' : ', leitura incompleta') + ', de ' + datas[0] + ' a ' + datas[datas.length - 1] + ')',
    d3Mostra_(aul.itens).concat('  sem nenhum aluno: ' + aul.itens.filter(function (a) { return !(a.alunos || []).length; }).length));

  // 3. aulas futuras: a API mostra o que já está marcado?
  var tz = 'America/Sao_Paulo', ini = new Date(), fim = new Date(+ini + 35 * 864e5);
  var fut = todos_('aulas', { data_hora_inicial: Utilities.formatDate(ini, tz, aul.formato), data_hora_final: Utilities.formatDate(fim, tz, aul.formato) }, 30), fd = {};
  if (fut.erro) d3Log_('AULAS FUTURAS', ['  a API recusou: ' + JSON.stringify(fut.erro).slice(0, 250)]);
  else { fut.itens.forEach(function (a) { var d = String(a.data_hora_inicio || '').slice(0, 10); fd[d] = (fd[d] || 0) + 1; }); d3Log_('AULAS DOS PRÓXIMOS 35 DIAS (' + fut.itens.length + (fut.completo ? '' : ', leitura incompleta') + ')', ['  por dia: ' + (Object.keys(fd).sort().map(function (d) { return d.slice(8) + '/' + d.slice(5, 7) + ' ' + fd[d]; }).join(' · ') || 'nenhuma')]); }

  // 4. grade fixa das matrículas ativas
  var mat = todos_('matriculas', { status: 'ativa' }, 60); if (mat.erro) throw new Error('Emusys (matrículas): ' + JSON.stringify(mat.erro));
  var slots = {}, varios = 0, semSala = 0, total = 0, cursos = {};
  mat.itens.forEach(function (m) {
    ((m.contrato_atual || {}).disciplinas || []).forEach(function (d) {
      var ag = d.agendamentos || []; if (ag.length > 1) varios++;
      ag.forEach(function (g) {
        total++; var s = d3Sala_(g.nome_sala); if (!s) { semSala++; return; }
        var i = d3Min_(g.horario), k = s + '|' + (g.dia_da_semana_nome || g.dia_da_semana) + '|' + i;
        if (i === null) return;
        slots[k] = slots[k] || { s: s, d: g.dia_da_semana_nome || String(g.dia_da_semana), i: i, m: 0 }; slots[k].m = Math.max(slots[k].m, g.duracao_em_minutos || 60);
        var c = String(d.nome || '?').replace(/\s*\((Neon|Domic[ií]lio)\)\s*$/, ''); cursos[s] = cursos[s] || {}; cursos[s][c] = (cursos[s][c] || 0) + 1;
      });
    });
  });
  var porSala = {}; Object.keys(slots).forEach(function (k) { var x = slots[k]; porSala[x.s] = porSala[x.s] || {}; (porSala[x.s][x.d] = porSala[x.s][x.d] || []).push(x); });
  var l = ['  horários de alunos: ' + total + ' · sem sala: ' + semSala + ' · cursos com mais de um horário por semana: ' + varios + (mat.completo ? '' : ' · leitura incompleta')];
  Object.keys(porSala).sort().forEach(function (s) {
    l.push('  ' + s + ': ' + Object.keys(porSala[s]).map(function (d) { var x = porSala[s][d], t = x.reduce(function (a, b) { return a + b.m; }, 0); return d.slice(0, 3) + ' ' + Math.round(t / 6) / 10 + 'h (' + d3Hm_(Math.min.apply(null, x.map(function (y) { return y.i; }))) + '–' + d3Hm_(Math.max.apply(null, x.map(function (y) { return y.i + y.m; }))) + ')'; }).join(' · '));
    l.push('     cursos: ' + Object.keys(cursos[s]).sort(function (a, b) { return cursos[s][b] - cursos[s][a]; }).slice(0, 8).map(function (c) { return c + ' (' + cursos[s][c] + ')'; }).join(' · '));
  });
  d3Log_('GRADE FIXA POR SALA', l);

  // 5. há algum endereço para reservas, ensaios ou horário de funcionamento? Só diz se existe e os nomes dos campos.
  var ex = [];
  ['reservas', 'reservas_salas', 'locacoes', 'ensaios', 'eventos', 'agenda', 'bloqueios', 'feriados', 'disponibilidade', 'horarios', 'horarios_funcionamento', 'unidades', 'disciplinas', 'cursos', 'planos'].forEach(function (c) {
    var r = getDesc_(c, { limite: 5 }); Utilities.sleep(1100);
    if (r.code !== 200) { ex.push('  — ' + c + ': HTTP ' + r.code); return; }
    var f = {}; d3Campos_(lista_(r.json), '', f, {}); ex.push('  ✓ ' + c + ': ' + (Object.keys(f).join(', ') || 'existe, sem itens').slice(0, 500));
  });
  d3Log_('OUTROS ENDEREÇOS', ex);
}
