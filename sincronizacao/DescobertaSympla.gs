/**
 * Sympla: teste de leitura com um evento que já aconteceu. SÓ LEITURA (GET): não faz check-in nem grava nada.
 * Mostra apenas totais: nenhum nome, e-mail ou resposta de comprador ou participante.
 * Antes: Configurações do projeto > Propriedades do script > SYMPLA_TOKEN (gerado no Sympla, em Minha Conta > Integrações).
 * Opcional: propriedade SYMPLA_EVENTO com parte do nome do evento. Sem ela, usa "espet".
 */
function symplaGet_(caminho, params) {
  var token = (PropertiesService.getScriptProperties().getProperty('SYMPLA_TOKEN') || '').trim();
  if (!token) throw new Error('Falta a propriedade SYMPLA_TOKEN nas Propriedades do script.');
  var q = Object.keys(params || {}).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
  var r = UrlFetchApp.fetch('https://api.sympla.com.br/public/v1.5.1' + caminho + (q ? '?' + q : ''), { method: 'get', headers: { s_token: token }, muteHttpExceptions: true });
  var c = r.getResponseCode();
  if (c === 401 || c === 403) throw new Error('O Sympla recusou o token (HTTP ' + c + '). Confira se foi copiado inteiro e se a conta tem a integração liberada.');
  if (c !== 200) throw new Error('O Sympla respondeu HTTP ' + c + ' em ' + caminho.replace(/\/events\/[^\/]+/, '/events/(evento)') + '.');
  return JSON.parse(r.getContentText());
}
function symplaTodos_(caminho, tam) {
  var l = [], completo = false;
  for (var p = 1; p <= 40; p++) {
    var r = symplaGet_(caminho, { page: p, page_size: tam }); l = l.concat(r.data || []);
    if (!r.pagination || !r.pagination.has_next) { completo = true; break; }
    Utilities.sleep(400);
  }
  return { itens: l, completo: completo };
}
function descobrirSympla() {
  var norm = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  var rs = function (v) { return 'R$ ' + (Math.round(v * 100) / 100).toFixed(2).replace('.', ','); }, num = function (v) { return Number(v) || 0; };
  var conta = function (l, f) { var o = {}; l.forEach(function (x) { var k = f(x); o[k] = (o[k] || 0) + 1; }); return Object.keys(o).sort(function (a, b) { return o[b] - o[a]; }).map(function (k) { return k + ' (' + o[k] + ')'; }).join(' · ') || 'nada'; };

  var ev = symplaTodos_('/events', 30), E = ev.itens.sort(function (a, b) { return String(b.start_date).localeCompare(String(a.start_date)); });
  Logger.log('== EVENTOS NO SYMPLA (' + E.length + (ev.completo ? '' : ', leitura incompleta') + ') ==\n' + (E.slice(0, 25).map(function (e) { return '  ' + String(e.start_date).slice(0, 10) + '  ' + e.name + (e.cancelled ? ' [cancelado]' : ''); }).join('\n') || '  nenhum'));
  var alvo = norm(PropertiesService.getScriptProperties().getProperty('SYMPLA_EVENTO') || 'espet'), hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  var e = E.filter(function (x) { return !x.cancelled && norm(x.name).indexOf(alvo) >= 0 && String(x.start_date).slice(0, 10) <= hoje; })[0];
  if (!e) { Logger.log('Nenhum evento já realizado com "' + alvo + '" no nome. Crie a propriedade SYMPLA_EVENTO com parte do nome de um dos eventos acima e rode de novo.'); return; }

  var base = '/events/' + encodeURIComponent(e.id), P = symplaTodos_(base + '/orders', 100), st = {};
  P.itens.forEach(function (o) { var k = o.order_status || '?', x = st[k] = st[k] || { n: 0, b: 0, l: 0 }; x.n++; x.b += num(o.order_total_sale_price); x.l += num(o.order_total_net_value); });
  Logger.log('== PEDIDOS: ' + e.name + ', ' + String(e.start_date).slice(0, 10) + ' (' + P.itens.length + (P.completo ? '' : ', leitura incompleta') + ') ==\n' + Object.keys(st).map(function (k) { return '  situação ' + k + ': ' + st[k].n + ' pedidos · total ' + rs(st[k].b) + ' · líquido ' + rs(st[k].l); }).join('\n') +
    '\n  forma de pagamento: ' + conta(P.itens, function (o) { return o.transaction_type || '(vazio)'; }) + '\n  com cupom: ' + P.itens.filter(function (o) { return o.discount_code; }).length +
    '\n  por mês: ' + conta(P.itens, function (o) { return String(o.order_date).slice(0, 7); }) + '\n  origem do link: ' + conta(P.itens, function (o) { return (o.utm && o.utm.utm_source) || '(sem marcação)'; }));

  var T = symplaTodos_(base + '/participants', 100), tp = {}, perg = {}, entrou = 0;
  T.itens.forEach(function (t) {
    var k = (t.ticket_name || '?') + ' | pedido ' + (t.order_status || '?'), x = tp[k] = tp[k] || { n: 0, b: 0, l: 0, c: 0 }, ci = [].concat(t.checkin || []).some(function (c) { return c && c.check_in; });
    x.n++; x.b += num(t.ticket_sale_price); x.l += num(t.ticket_net_value); if (ci) { x.c++; entrou++; }
    [].concat(t.custom_form || []).forEach(function (f) { if (f && f.name) perg[String(f.name).slice(0, 60)] = 1; });
  });
  Logger.log('== INGRESSOS (' + T.itens.length + (T.completo ? '' : ', leitura incompleta') + ', ' + entrou + ' com check-in) ==\n' + Object.keys(tp).map(function (k) { return '  ' + k + ': ' + tp[k].n + ' · total ' + rs(tp[k].b) + ' · líquido ' + rs(tp[k].l) + ' · check-in ' + tp[k].c; }).join('\n') + '\n  perguntas do formulário (só os títulos): ' + (Object.keys(perg).join(' · ') || 'nenhuma'));
}
