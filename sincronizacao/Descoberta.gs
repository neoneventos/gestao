/**
 * Descoberta da API do Emusys: SÓ LEITURA (GET). Não grava nada no Emusys nem no Firebase.
 * Objetivo: saber o que a API registra com "quem fez" (usuário/atendente) e o que vem da IA (Ana),
 * para montar o painel de retorno da Secretaria.
 *
 * O que aparece no registro:
 *  - quais endereços existem e quantos itens trazem;
 *  - os NOMES dos campos (sem valores);
 *  - só para campos de "quem fez / origem / situação" (usuário, atendente, canal, status...):
 *    os valores distintos e quantas vezes aparecem. Nunca nomes de alunos ou responsáveis.
 * Rode a função descobrirApi() e mande o print (ou copie o texto) do registro.
 */
var DESC_CANDIDATOS = ['', 'leads', 'interessados', 'contatos', 'prospects', 'oportunidades', 'negociacoes', 'funil', 'crm',
  'atendimentos', 'conversas', 'mensagens', 'tarefas', 'agendamentos', 'aulas_experimentais', 'experimentais', 'visitas',
  'alunos', 'matriculas', 'rematriculas', 'contratos', 'turmas', 'cursos', 'ocorrencias', 'historico', 'logs', 'atividades',
  'usuarios', 'funcionarios', 'colaboradores', 'atendentes', 'equipe',
  'cobrancas', 'financeiro', 'lancamentos', 'contas_receber', 'recebimentos', 'pagamentos', 'mensalidades', 'faturas', 'boletos',
  'trancamentos', 'cancelamentos', 'evasao', 'frequencia', 'presencas', 'aulas', 'professores', 'salas'];
var DESC_QUEM = /usuario|user|criad|cadastrad|operador|atendente|vendedor|consultor|funcionario|colaborador|autor|registrad|alterad|modificad|captad|origem|canal|fonte|etapa|status|situacao|tipo|motivo|meio|responsavel_(interno|atendimento|comercial)/i;
var DESC_PESSOA = /aluno|nome_responsavel|responsavel\.(nome|cpf|email|telefone)|^responsavel$|cpf|email|telefone|celular|endereco|nascimento/i;
var DESC_DATA = /data|_em$|criado|atualizado|hora|date|timestamp/i;

function getDesc_(caminho, params) {
  var q = []; for (var k in params) q.push(k + '=' + encodeURIComponent(params[k]));
  var url = BASE + caminho + (q.length ? '?' + q.join('&') : '');
  var t = token_();
  for (var i = 0; i < 3; i++) {
    var r = UrlFetchApp.fetch(url, { method: 'get', muteHttpExceptions: true, headers: { token: t, Authorization: 'Bearer ' + t, Accept: 'application/json' } });
    var c = r.getResponseCode();
    if (c === 429) { Utilities.sleep(5000); continue; }
    var txt = r.getContentText(), j = null; try { j = JSON.parse(txt); } catch (e) { }
    return { code: c, json: j, texto: j ? '' : String(txt).slice(0, 160) };
  }
  return { code: 429, json: null, texto: 'limite' };
}

function camposDesc_(o, pre, out, vals) {
  if (o === null || typeof o !== 'object') return;
  if (Array.isArray(o)) { o.slice(0, 3).forEach(function (x) { camposDesc_(x, pre + '[]', out, vals); }); return; }
  Object.keys(o).forEach(function (k) {
    var p = pre ? pre + '.' + k : k, v = o[k];
    out[p] = true;
    if (v !== null && typeof v === 'object') return camposDesc_(v, p, out, vals);
    if (DESC_QUEM.test(p) && !DESC_PESSOA.test(p) && v !== null && v !== '' && String(v).length < 60 && !/^\d{4}-\d{2}|^\d{2}\/\d{2}\/\d{4}/.test(String(v))) {
      vals[p] = vals[p] || {}; var s = String(v); vals[p][s] = (vals[p][s] || 0) + 1;
    }
  });
}

function descobrirApi() {
  var linhas = [];
  DESC_CANDIDATOS.forEach(function (c) {
    var r = getDesc_(c, c ? { limite: 50 } : {});
    Utilities.sleep(1100);
    if (r.code === 404 || r.code === 405) { linhas.push('— ' + (c || '(raiz)') + ': não existe (' + r.code + ')'); return; }
    if (r.code < 200 || r.code >= 300) { linhas.push('✕ ' + (c || '(raiz)') + ': HTTP ' + r.code + ' ' + (r.texto || JSON.stringify(r.json || '').slice(0, 160))); return; }
    var itens = lista_(r.json), campos = {}, vals = {};
    (itens.length ? itens : [r.json]).forEach(function (it) { camposDesc_(it, '', campos, vals); });
    var nomes = Object.keys(campos).filter(function (k) { return !DESC_PESSOA.test(k); });
    var datas = nomes.filter(function (k) { return DESC_DATA.test(k); });
    linhas.push('✓ ' + (c || '(raiz)') + ': ' + itens.length + ' itens' + (r.json && r.json.paginacao && r.json.paginacao.tem_mais ? ' (tem mais páginas)' : ''));
    linhas.push('   campos: ' + nomes.join(', ').slice(0, 1500));
    if (datas.length) linhas.push('   datas: ' + datas.join(', ').slice(0, 400));
    Object.keys(vals).forEach(function (k) {
      var top = Object.keys(vals[k]).sort(function (a, b) { return vals[k][b] - vals[k][a]; }).slice(0, 12).map(function (v) { return v + ' (' + vals[k][v] + ')'; });
      linhas.push('   » ' + k + ': ' + top.join(' · '));
    });
  });
  // registro em blocos, para caber no visor do Apps Script
  for (var i = 0; i < linhas.length; i += 25) Logger.log(linhas.slice(i, i + 25).join('\n'));
}
