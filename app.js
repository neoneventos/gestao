// Neon Gestão — sistema (versão 1: login, permissões, alunos do Emusys, registro de ações)
import * as F from './fb.js';
import { pagina as paginaPonto } from './pagina-ponto.js';
import { pagina as paginaSalas } from './pagina-salas.js';

const app = F.initializeApp(window.FIREBASE_CONFIG);
const auth = F.getAuth(app);
const db = F.getFirestore(app);
const PRIMEIRO_ADMIN = 'jeff_messias@hotmail.com';

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const pad = n => String(n).padStart(2, '0');
const toD = x => x && x.toDate ? x.toDate() : (x ? new Date(x) : null);
const dataHora = x => { const d = toD(x); return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}` : '—'; };
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2600); }
// Temas: claro, escuro e Neon (o Neon usa a base do escuro e acrescenta luz)
const TEMAS = ['light', 'dark', 'neon'];
function aplicarTema(t) { const r = document.documentElement; r.classList.toggle('dark', t !== 'light'); r.classList.toggle('neon', t === 'neon'); }
try { aplicarTema(localStorage.getItem('neon-gestao-tema') || 'light'); } catch (e) { }

/* ---------- permissões ---------- */
const MODS = [['painel', 'Painel', 1], ['eventos', 'Eventos e escala', 0], ['tarefas', 'Tarefas', 0], ['cronograma', 'Cronograma', 1], ['pendencias', 'Pendências', 1], ['inscricoes', 'Inscrições e bandas', 0], ['financeiro', 'Financeiro', 0], ['alunos', 'Alunos e turmas', 1], ['auditoria', 'Registro de ações', 1], ['config', 'Configurações e permissões', 0]];
const LV = { N: 'Nenhum', V: 'Ver', E: 'Editar' };
const PROF = {
  admin: { n: 'Administrador', d: 'Acesso total, inclusive usuários, permissões e valores.', p: { painel: 'V', eventos: 'E', tarefas: 'E', cronograma: 'V', pendencias: 'V', inscricoes: 'E', financeiro: 'E', alunos: 'V', auditoria: 'V', config: 'E' } },
  gestor: { n: 'Gestor', d: 'Toca eventos, tarefas e inscrições; vê financeiro, alunos e o registro de ações.', p: { painel: 'V', eventos: 'E', tarefas: 'E', cronograma: 'V', pendencias: 'V', inscricoes: 'E', financeiro: 'V', alunos: 'V', auditoria: 'V', config: 'N' } },
  recepcao: { n: 'Recepção', d: 'Cuida das inscrições e pagamentos; marca e anota as próprias tarefas; vê eventos e alunos. Sem financeiro.', p: { painel: 'V', eventos: 'V', tarefas: 'E', cronograma: 'V', pendencias: 'N', inscricoes: 'E', financeiro: 'N', alunos: 'V', auditoria: 'N', config: 'N' } },
  quiosque: { n: 'Aparelho de ponto', d: 'Só para o celular que registra o ponto. Não abre o sistema: apenas envia entradas e saídas.', p: { painel: 'N', eventos: 'N', tarefas: 'N', cronograma: 'N', pendencias: 'N', inscricoes: 'N', financeiro: 'N', alunos: 'N', auditoria: 'N', config: 'N' } }
};
const efetivas = (perfil, ajustes) => { const p = Object.assign({}, PROF[perfil].p); Object.entries(ajustes || {}).forEach(([m, v]) => p[m] = v); return p; };
const modName = m => m === 'ponto' ? 'Ponto' : m === 'salas' ? 'Salas' : (MODS.find(x => x[0] === m) || ['', m])[1];

/* ---------- estado ---------- */
const TELA = new URLSearchParams(location.search).get('tela');
const VOLTA = new URLSearchParams(location.search).get('volta'); // quem tentou abrir uma tela protegida sem login volta para ela depois de entrar
if (TELA === 'retencao') document.body.classList.add('foco');
const S = { user: null, me: null, page: TELA === 'retencao' ? 'retencao' : 'painel', sub: 'visao', alunos: null, meta: null, usuarios: null, audit: null, f: { q: '', curso: '', prof: '', local: '', faixa: '', status: 'ativa' }, af: { q: '', u: '', m: '', sync: false } };
const lvl = m => (S.me && S.me.permissoes && S.me.permissoes[m]) || 'N';
const can = m => lvl(m) !== 'N';
const canEdit = m => lvl(m) === 'E';

/* ---------- registro de ações ---------- */
function auditDoc(batch, mod, acao, item, de, para) {
  batch.set(F.doc(F.collection(db, 'auditoria')), { em: F.serverTimestamp(), por: S.user.email.toLowerCase(), porNome: (S.me && S.me.nome) || S.user.email, modulo: mod, acao, item: item || '', de: de == null ? '' : String(de), para: para == null ? '' : String(para) });
}
async function registrar(mod, acao, item, de, para) { const b = F.writeBatch(db); auditDoc(b, mod, acao, item, de, para); try { await b.commit(); } catch (e) { console.warn('auditoria', e); } }

/* ---------- telas de acesso ---------- */
function telaAcesso(html) {
  document.body.innerHTML = `<div class="login"><div class="lcard"><img src="logo-neon.png" alt="Neon" class="llogo"><div class="lsys">Gestão Neon</div>${html}</div><div class="lfoot">Neon Escola de Música · acesso restrito à equipe</div></div><div class="toast" id="toast"></div>`;
}
function telaLogin(msg) {
  telaAcesso(`<h1>Entrar</h1><form id="fl"><label class="fl">E-mail</label><input class="fin" id="le" type="email" autocomplete="username" required>
  <label class="fl">Senha</label><input class="fin" id="lp" type="password" autocomplete="current-password" required>
  <div class="lerr" id="lerr">${msg ? esc(msg) : ''}</div><button class="btn pri lbtn" type="submit">Entrar</button></form>
  <button class="lnk" id="esq">Esqueci minha senha / primeiro acesso</button>`);
  $('#fl').onsubmit = async ev => { ev.preventDefault(); $('#lerr').textContent = ''; const b = $('#fl button'); b.disabled = true; b.textContent = 'Entrando…';
    try { await F.signInWithEmailAndPassword(auth, $('#le').value.trim(), $('#lp').value); }
    catch (e) { b.disabled = false; b.textContent = 'Entrar'; $('#lerr').textContent = /too-many/.test(e.code) ? 'Muitas tentativas. Aguarde alguns minutos.' : 'E-mail ou senha incorretos.'; } };
  $('#esq').onclick = async () => { const e = $('#le').value.trim(); if (!e) { $('#lerr').textContent = 'Digite seu e-mail acima e clique de novo.'; return; }
    try { await F.sendPasswordResetEmail(auth, e); } catch (x) { }
    $('#lerr').textContent = ''; toast('Se o e-mail estiver cadastrado, chega um link para criar a senha. Confira o spam.'); };
}
function telaVerificar() {
  telaAcesso(`<h1>Confirme seu e-mail</h1><p class="ltxt">Por segurança, confirme que <b>${esc(S.user.email)}</b> é seu. Clique em <b>Enviar link</b>, abra o e-mail (confira o spam) e depois volte aqui.</p>
  <button class="btn pri lbtn" id="vv">Enviar link de confirmação</button><button class="btn lbtn" id="vj">Já confirmei</button><button class="lnk" id="vs">Sair</button>`);
  $('#vv').onclick = async () => { try { await F.sendEmailVerification(S.user); toast('Link enviado para ' + S.user.email); } catch (e) { toast('Aguarde um pouco antes de pedir outro link.'); } };
  $('#vj').onclick = async () => { await F.reload(S.user); await S.user.getIdToken(true); if (S.user.emailVerified) entrar(); else toast('Ainda não confirmado. Abra o link do e-mail.'); };
  $('#vs').onclick = () => F.signOut(auth);
}
function telaSemAcesso(txt) {
  telaAcesso(`<h1>Sem acesso</h1><p class="ltxt">${txt}</p><button class="lnk" id="vs">Sair</button>`);
  $('#vs').onclick = () => F.signOut(auth);
}
function telaPrimeiroAdmin() {
  telaAcesso(`<h1>Configuração inicial</h1><p class="ltxt">Este é o primeiro acesso ao sistema. <b>${esc(S.user.email)}</b> vai ser cadastrado como <b>Administrador</b>.</p>
  <label class="fl">Seu nome</label><input class="fin" id="pn" value="Jefferson Messias"><button class="btn pri lbtn" id="pa">Concluir configuração</button>`);
  $('#pa').onclick = async () => { const email = S.user.email.toLowerCase(); const nome = $('#pn').value.trim() || email;
    const b = F.writeBatch(db);
    b.set(F.doc(db, 'usuarios', email), { nome, email, funcao: 'Diretor de eventos', perfil: 'admin', ativo: true, ajustes: {}, permissoes: efetivas('admin', {}), atualizadoPor: email, atualizadoEm: F.serverTimestamp() });
    S.me = { nome }; auditDoc(b, 'config', 'Criou o primeiro administrador', nome, '', 'Administrador');
    try { await b.commit(); entrar(); } catch (e) { toast('Não foi possível concluir: ' + e.message); } };
}

/* ---------- entrada ---------- */
async function entrar() {
  const u = S.user; if (!u) return telaLogin();
  if (!u.emailVerified) return telaVerificar();
  const email = u.email.toLowerCase();
  let snap;
  try { snap = await F.getDoc(F.doc(db, 'usuarios', email)); }
  catch (e) { if (email === PRIMEIRO_ADMIN) return telaPrimeiroAdmin(); return telaSemAcesso('Seu login ainda não foi liberado. Peça ao administrador para cadastrar <b>' + esc(email) + '</b> em Configurações.'); }
  if (!snap.exists()) { if (email === PRIMEIRO_ADMIN) return telaPrimeiroAdmin(); return telaSemAcesso('Seu login ainda não foi liberado. Peça ao administrador para cadastrar <b>' + esc(email) + '</b> em Configurações.'); }
  S.me = snap.data(); if (!S.me.ativo) return telaSemAcesso('Seu acesso está desativado. Fale com o administrador.');
  if (S.me.perfil === 'quiosque') return telaSemAcesso('Este login é só do aplicativo de ponto. No celular da escola, abra o app Ponto Neon.');
  if (!sessionStorage.getItem('neon-login-' + email)) { sessionStorage.setItem('neon-login-' + email, '1'); registrar('config', 'Entrou no sistema', S.me.nome); }
  montarShell(); render();
}
F.onAuthStateChanged(auth, u => { S.user = u; S.me = null; S.alunos = null; S.ret = null; S.retValores = null; S.usuarios = null; S.audit = null; u ? entrar() : telaLogin(); });

/* ---------- shell ---------- */
const IC = { retencao: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-6"/>', painel: '<path d="M3 13h8V3H3zM13 21h8v-8h-8zM3 21h8v-6H3zM13 11h8V3h-8z"/>', eventos: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>', tarefas: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>', cronograma: '<path d="M3 6h10M7 12h12M5 18h8"/>', pendencias: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>', inscricoes: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>', financeiro: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-6"/>', alunos: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>', auditoria: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>', config: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>' };
IC.painelEv = IC.painel;
IC.secretaria = '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 11l2 2 4-4"/>';
IC.salas = '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>';
IC.ponto = '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>';
const ico = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${IC[k]}</svg>`;
const PAGES = [['Gestão de eventos', [['painelEv', 'Painel'], ['eventos', 'Eventos'], ['tarefas', 'Tarefas'], ['cronograma', 'Cronograma', 1], ['inscricoes', 'Inscrições', 1], ['financeiro', 'Painel financeiro']]], ['Gestão administrativa', [['painel', 'Painel'], ['alunos', 'Alunos e turmas'], ['retencao', 'Retenção 2026'], ['salas', 'Ocupação das salas'], ['secretaria', 'Retorno da Secretaria'], ['ponto', 'Ponto']]], ['Sistema', [['auditoria', 'Registro de ações'], ['config', 'Configurações']]]];
const PRONTOS = ['painelEv', 'painel', 'eventos', 'tarefas', 'financeiro', 'alunos', 'retencao', 'secretaria', 'salas', 'ponto', 'auditoria', 'config'];
const PAGEMOD = { retencao: 'alunos', painelEv: 'eventos' };
const canPage = p => ['secretaria', 'salas', 'ponto'].includes(p) ? isAdmin() : can(PAGEMOD[p] || p);
function montarShell() {
  document.body.innerHTML = `<div class="app"><aside class="side"><div class="brand"><img class="sym" src="favicon.png" alt="Neon"><div class="wm"><img src="logo-neon.png" alt="Neon"><div class="sys">Gestão Neon</div></div></div><div class="snav" id="snav"></div><div class="sfoot"><button class="mini-btn" id="miniBtn"></button><span class="ver">Versão 1 · dados reais</span></div></aside>
  <div><div class="top"><div class="crumb" id="crumb"></div><div style="margin-left:auto"></div><span class="vivo" id="vivo" title="Atualiza sozinho"><i></i>ao vivo</span>
  <button class="ibtn" id="theme" title="Tema claro ou escuro"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg></button>
  <div class="user"><span class="av" style="background:#4F46E5">${esc((S.me.nome || '?')[0])}</span><div><b>${esc(S.me.nome)}</b><div style="font-size:11px;color:var(--mute)">${esc(S.me.funcao || '')}${S.me.funcao ? ' · ' : ''}${esc(PROF[S.me.perfil].n)}</div></div><button class="btn sm" id="sair" style="margin-left:6px">Sair</button></div></div>
  <div class="content" id="main"></div></div></div><div class="scrim" id="scrim"></div><div class="drawer" id="drawer"></div><div class="toast" id="toast"></div>`;
  const ICT = { light: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>', dark: '<path d="M12 2l1.8 5.6L19.5 9l-5.7 1.6L12 16l-1.8-5.4L4.5 9l5.7-1.4z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>', neon: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>' };
  const PROX = { light: 'escuro', dark: 'Neon', neon: 'claro' };
  const temaAtual = () => document.documentElement.classList.contains('neon') ? 'neon' : document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  const iconeTema = () => { const t = temaAtual(); $('#theme').innerHTML = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${ICT[t]}</svg>`; $('#theme').title = 'Mudar para o modo ' + PROX[t]; };
  $('#theme').onclick = () => { const t = TEMAS[(TEMAS.indexOf(temaAtual()) + 1) % 3]; aplicarTema(t); try { localStorage.setItem('neon-gestao-tema', t); } catch (e) { } iconeTema(); const fr = $('#finFrame'); if (fr && fr.contentWindow) fr.contentWindow.postMessage('tema', location.origin); };
  iconeTema();
  $('#sair').onclick = () => { (S._ouvEv || []).concat([S._ouvAudit]).forEach(u => { try { if (u) u(); } catch (e) { } }); S._ouvEv = null; S._ouvAudit = null; F.signOut(auth); };
  $('#scrim').onclick = fecharGaveta;
  const miniTx = () => { const m = document.body.classList.contains('mini'); $('#miniBtn').innerHTML = m ? '»' : '« Recolher menu'; $('#miniBtn').title = m ? 'Expandir menu' : 'Recolher menu'; };
  $('#miniBtn').onclick = () => { const m = !document.body.classList.contains('mini'); document.body.classList.toggle('mini', m); try { localStorage.setItem('neon_menu_mini', m ? '1' : ''); } catch (e) { } miniTx(); };
  try { const pm = localStorage.getItem('neon_menu_mini'); document.body.classList.toggle('mini', pm === '1' || (pm === null && innerWidth < 1100)); } catch (e) { } miniTx();
  document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharGaveta(); });
  montarAssistente();
}
function side() {
  $('#snav').innerHTML = PAGES.map(([g, it]) => [g, it.filter(i => canPage(i[0]))]).filter(x => x[1].length).map(([g, it]) => `<div class="sgrp">${g}</div>` + it.map(([k, l, breve]) => `<button class="sl ${S.page === k ? 'on' : ''}" data-p="${k}" title="${esc(l)}${breve ? ' (em breve)' : ''}" ${breve ? 'disabled style="opacity:.5;cursor:default"' : ''}>${ico(k)}<span>${l}</span>${breve ? '<span class="bdg" style="background:#3A3F7A">em breve</span>' : ''}</button>`).join('')).join('');
  document.querySelectorAll('[data-p]').forEach(b => { if (!b.disabled) b.onclick = () => { S.page = b.dataset.p; S.sub = 'visao'; S.evId = null; render(); window.scrollTo(0, 0); }; });
  const n = { salas: 'Ocupação das salas', ponto: 'Ponto', secretaria: 'Retorno da Secretaria', painel: 'Painel administrativo', painelEv: 'Painel de eventos', eventos: S.evId && S.eventos && evDe(S.evId) ? 'Eventos › ' + esc(evDe(S.evId).nome) : 'Eventos', tarefas: 'Tarefas', financeiro: 'Painel financeiro', alunos: 'Alunos e turmas', retencao: 'Retenção 2026', auditoria: 'Registro de ações', config: 'Configurações' };
  $('#crumb').innerHTML = `Neon Gestão › <b>${n[S.page]}</b>`;
}
const M = () => $('#main');
// Colunas só de números (R$, %, notas, contagens) ficam alinhadas à direita, em todas as listas.
const NUM_RE = /^(R\$\s?)?[−-]?\d[\d.,]*\s?%?$/, VAZIO_RE = /^(—|-|–)?$/;
function alinharNumeros(raiz) {
  (raiz || document).querySelectorAll('table.tb:not([data-al])').forEach(tb => {
    tb.setAttribute('data-al', '1'); const linhas = [...tb.rows]; if (linhas.length < 2) return;
    const nc = Math.max(...linhas.map(r => r.cells.length));
    for (let c = 1; c < nc; c++) {
      const cel = linhas.slice(1).map(r => r.cells[c]).filter(Boolean); if (!cel.length || cel.some(td => td.colSpan > 1)) continue;
      const tx = cel.map(td => td.textContent.trim());
      if (tx.some(t => NUM_RE.test(t)) && tx.every(t => NUM_RE.test(t) || VAZIO_RE.test(t))) { cel.forEach(td => td.classList.add('num')); const th = linhas[0].cells[c]; if (th && th.tagName === 'TH') th.classList.add('num'); }
    }
  });
}
const KPI_COR = { 'Alunos na lista': '#3B3F8F', 'Contato feito': '#0E8A5F', 'Aguardando retorno': '#D97706', 'Risco de saída': '#C0262D', 'Saíram': '#9B3B5A', 'Satisfação': '#6D4AE8', 'Mensalidades da lista': '#3B3F8F', 'Em risco de saída': '#C0262D',
  'Novos (30 dias)': '#0E8A5F', 'Frequência média': '#0891B2', 'Aniversariantes do mês': '#DB2777', 'Alertas': '#D97706', 'Locais a definir': '#C0262D', 'Tarefas concluídas': '#0891B2', 'Próximo evento': '#4F46E5', 'Alunos ativos': '#3B3F8F', 'Pedem atenção': '#D97706' };
const PN_COR = [[/atenção|alertas|pontos/i, '#D97706'], [/risco|trancad|não vai renovar/i, '#C0262D'], [/satisfa|faixa etária|aniversari/i, '#6D4AE8'], [/contatos|resultado|onde paramos/i, '#0E8A5F'], [/professor|carga|aulas por semana|sábado|salas/i, '#0891B2'], [/tarefa|fase/i, '#4F46E5'], [/curso|semestre|emusys|cadastro/i, '#3B3F8F']];
function colorir() {
  document.querySelectorAll('.kpi:not([data-cor])').forEach(k => { k.setAttribute('data-cor', '1'); if (k.style.getPropertyValue('--c')) return; const l = (k.querySelector('.l') || {}).textContent || ''; if (KPI_COR[l.trim()]) k.style.setProperty('--c', KPI_COR[l.trim()]); });
  document.querySelectorAll('#main .pn:not(.kpi):not(.evc):not(.tp):not(.empty)').forEach(p => { const h2 = p.querySelector(':scope > .pn-h h2'); if (!h2) return; const t = h2.textContent; const c = (PN_COR.find(([re]) => re.test(t)) || [0, '#3B3F8F'])[1]; p.classList.add('tp'); p.style.setProperty('--tc', c); });
}
new MutationObserver(() => { alinharNumeros(); colorir(); }).observe(document.documentElement, { childList: true, subtree: true });
const header = (t, sub, act) => `<div class="ph"><div><h1>${t}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="act">${act || ''}</div></div>`;
const carregando = () => { if (S._auto) return; M().innerHTML = '<div class="empty" style="padding:60px">Carregando…</div>'; };
function render() {
  if (!S._inicio && VOLTA === 'financeiro' && canPage('financeiro')) { location.replace('financeiro/'); return; }
  if (!S._inicio) { S._inicio = true; if (S.page === 'painel' && TELA !== 'retencao') { let pref = ''; try { pref = localStorage.getItem('neon_painel') || ''; } catch (e) { } S.page = pref && canPage(pref) ? pref : (canPage('painelEv') ? 'painelEv' : 'painel'); } }
  const chave = S.page + '|' + (['alunos', 'eventos'].includes(S.page) ? S.sub : '') + '|' + (S.page === 'eventos' ? (S.evId || '') + (S.evId ? S.evSub || '' : '') : '');
  if (TELA !== 'retencao') { if (S._pop) S._pop = false; else if (!S._chave) history.replaceState({ page: S.page, sub: S.sub, evId: S.evId || null, evSub: S.evSub || null, d: 0 }, ''); else if (S._chave !== chave) { S._d = (S._d || 0) + 1; history.pushState({ page: S.page, sub: S.sub, evId: S.evId || null, evSub: S.evSub || null, d: S._d }, ''); } }
  S._chave = chave;
  document.body.classList.toggle('largo', S.page === 'financeiro');
  if (S.page !== 'retencao' && document.body.classList.contains('foco')) document.body.classList.remove('foco');
  if (!PRONTOS.includes(S.page) || !canPage(S.page)) S.page = PRONTOS.find(p => canPage(p)) || 'painel';
  side();
  ({ painel, painelEv, eventos, tarefas, financeiro, alunos, retencao, secretaria, salas, ponto, auditoria, config })[S.page]();
}

/* ---------- Ponto (tela em pagina-ponto.js; app do celular em ponto/) ---------- */
const salas = () => paginaSalas({ F, db, S, M, $, esc, header, toast, assina, auditDoc, fecharGaveta, erro, dataHora });
const ponto = () => paginaPonto({ F, db, S, M, $, esc, header, toast, assina, auditDoc, fecharGaveta, erro });

/* ---------- Financeiro (painel financeiro dos eventos, embutido) ---------- */
const PAINEL_FIN = 'financeiro/'; // painel financeiro dentro do sistema: lê do Firebase, só com login e permissão de Financeiro
function financeiro() {
  M().innerHTML = header('Painel financeiro de Eventos', 'Painel da planilha "Controle Financeiro Eventos 2026" · atualiza sozinho a cada 10 minutos · só para quem tem Financeiro', `<a class="btn" style="text-decoration:none;color:inherit" href="${PAINEL_FIN}" target="_blank" rel="noopener">Abrir em tela cheia ↗</a>`) +
    `<iframe id="finFrame" src="${PAINEL_FIN}" title="Painel financeiro dos eventos" scrolling="no" style="display:block;width:100%;height:900px;border:0;background:transparent"></iframe>`;
  // mesmo endereço do sistema: a moldura cresce do tamanho do painel, sem barra de rolagem dentro
  const fr = $('#finFrame'); fr.addEventListener('load', () => { try { const d = fr.contentDocument, ajusta = () => { if (document.body.contains(fr)) fr.style.height = Math.max(600, Math.ceil(d.body.getBoundingClientRect().height)) + 'px'; }; ajusta(); new ResizeObserver(ajusta).observe(d.body); } catch (e) { fr.removeAttribute('scrolling'); fr.style.height = 'calc(100vh - 190px)'; } });
}

/* voltar: botão voltar do navegador e clique esquerdo + direito juntos (como no Emusys) */
function voltar() {
  if ($('#drawer') && $('#drawer').classList.contains('open')) return fecharGaveta();
  if ((S._d || 0) > 0) history.back();
}
window.addEventListener('popstate', e => { const st = e.state; if (!st || !S.me) return; S.page = st.page; S.sub = st.sub || 'visao'; S.evId = st.evId || null; S.evSub = st.evSub || null; S._d = st.d || 0; S._pop = true; fecharGaveta(); render(); window.scrollTo(0, 0); });
let acorde = false;
document.addEventListener('mousedown', e => { if ((e.buttons & 3) === 3) { e.preventDefault(); acorde = true; voltar(); } }, true);
document.addEventListener('contextmenu', e => { if (acorde || (e.buttons & 1)) { e.preventDefault(); acorde = true; } }, true);
document.addEventListener('mouseup', e => { if (acorde && e.buttons === 0) setTimeout(() => { acorde = false; }, 0); }, true);
document.addEventListener('click', e => { if (acorde) { e.preventDefault(); e.stopPropagation(); } }, true);

/* ---------- dados ---------- */
async function carregarAlunos(forcar) {
  if (S.alunos && !forcar) return;
  const [a, m] = await Promise.all([F.getDocs(F.collection(db, 'emusys_alunos')), F.getDoc(F.doc(db, 'emusys_meta', 'sync'))]);
  S.alunos = a.docs.map(d => Object.assign({ id: d.id }, d.data())); S.meta = m.exists() ? m.data() : null;
}
async function carregarUsuarios(forcar) {
  if (S.usuarios && !forcar) return;
  const u = await F.getDocs(F.collection(db, 'usuarios'));
  S.usuarios = u.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => String(a.nome).localeCompare(b.nome));
}
async function carregarAudit(forcar) {
  if (S.audit && !forcar) return;
  if (S._ouvAudit) { if (S._rawAudit) S.audit = S._rawAudit; return; }
  const q = F.query(F.collection(db, 'auditoria'), F.orderBy('em', 'desc'), F.limit(600));
  await new Promise((ok, falha) => { let primeiro = true; S._ouvAudit = F.onSnapshot(q, snap => { S._rawAudit = snap.docs.map(d => Object.assign({ id: d.id }, d.data())); S.audit = S._rawAudit; if (primeiro) { primeiro = false; ok(); } else if (S.page === 'auditoria') aoVivo(); }, e => { S._ouvAudit = null; if (primeiro) falha(e); }); });
}

/* ---------- regras dos alunos ---------- */
const ativos = () => S.alunos.filter(a => a.status === 'ativa');
const faixa = i => i == null ? 'Sem idade' : i < 12 ? 'Kids (até 11)' : i < 18 ? 'Teens (12 a 17)' : 'Adultos (18+)';
const freq = a => { const r = (a.presencas || []).filter(x => x !== 'j'); return r.length ? Math.round(100 * r.filter(x => x === 'p').length / r.length) : null; };
// Se o Emusys não trouxe nenhuma falta lançada, a frequência não quer dizer nada: melhor avisar do que mostrar 100%.
const temFaltas = l => l.some(a => (a.presencas || []).some(x => x === 'f'));
const faltasSeg = a => { let n = 0; const p = a.presencas || []; for (let k = p.length - 1; k >= 0 && p[k] === 'f'; k--) n++; return n; };
const risco = a => a.status === 'ativa' && ((freq(a) != null && (a.presencas || []).length >= 3 && freq(a) < 65) || faltasSeg(a) >= 3);
const fqHtml = a => (a.presencas || []).length ? `<span class="fq" title="Últimas aulas: verde presente, vermelho falta registrada, cinza justificada">${a.presencas.map(x => `<i style="background:${x === 'p' ? '#0E8A5F' : x === 'f' ? '#C0262D' : '#CBD0E0'}"></i>`).join('')}</span>` : '<span style="color:var(--mute)">—</span>';
const cursosAt = a => (a.cursos || []).filter(c => c.status === 'ativa');
const COR = ['#4F46E5', '#EC4899', '#0EA5E9', '#F59E0B', '#10B981', '#8B5CF6', '#F97316', '#64748B', '#14B8A6', '#C0262D'];
const corCurso = (() => { const m = {}; let i = 0; return c => m[c] || (m[c] = COR[i++ % COR.length]); })();
const pillStatus = s => `<span class="pill ${s === 'ativa' ? 'p-ok' : s === 'trancada' ? 'p-warn' : ''}">${s === 'ativa' ? 'Ativa' : s === 'trancada' ? 'Trancada' : esc(s)}</span>`;
function barras(obj, cor, manterOrdem) { const e = manterOrdem ? Object.entries(obj) : Object.entries(obj).sort((a, b) => b[1] - a[1]); const mx = Math.max(1, ...e.map(x => x[1])); return e.map(([k, v]) => `<div class="hbar"><span class="nm">${esc(k)}</span><div class="b"><i style="width:${v / mx * 100}%;background:${cor ? cor(k) : 'var(--brand)'}"></i></div><span class="v">${v}</span></div>`).join(''); }
function donut(parts, size) {
  const tot = parts.reduce((t, p) => t + p[1], 0) || 1; let a = -Math.PI / 2; const r = size / 2 - 8, cx = size / 2, cy = size / 2;
  const segs = parts.map(([l, v, c]) => { const a2 = a + 2 * Math.PI * v / tot; const lg = a2 - a > Math.PI ? 1 : 0; const d = v ? `<path d="M${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)} A${r} ${r} 0 ${lg} 1 ${cx + r * Math.cos(a2 - 0.0001)} ${cy + r * Math.sin(a2 - 0.0001)}" stroke="${c}" stroke-width="14" fill="none"/>` : ''; a = a2; return d; }).join('');
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex:none">${segs}<text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="22" font-weight="700" fill="currentColor">${tot}</text><text x="${cx}" y="${cy + 15}" text-anchor="middle" font-size="11" fill="var(--mute)">alunos</text></svg>`;
}
const desde = a => (a.cursos || []).map(c => c.desde).filter(Boolean).sort()[0] || '';
function syncInfo() { return S.meta ? `<span class="src">Emusys sincronizado em ${dataHora(S.meta.em)} · atualiza a cada hora</span>` : ''; }

/* ---------- Painel ---------- */
/* ---------- Painel: visão geral da Neon (cada pessoa vê só os blocos que o perfil libera) ---------- */
async function carregarFinanceiroEventos(forcar) {
  if (S.finEv && !forcar && Date.now() - S.finEv.lido < 600000) return;
  const doc0 = await F.getDoc(F.doc(db, 'financeiro', 'planilha_eventos')); if (!doc0.exists()) throw new Error('sem dados');
  const o0 = doc0.data(), d = { gerado_em: o0.gerado_em, rows: JSON.parse(o0.json || '[]') }, nome = {}, ev = {};
  let receita = 0, despesa = 0;
  (d.rows || []).forEach(x => { const tp = String(x.tipo || '').trim(), v = Number(x.valor_liquido) || 0, k = String(x.evento || '').trim().toLowerCase(); if (!k) return;
    nome[k] = nome[k] || String(x.evento).trim(); ev[k] = ev[k] || { r: 0, d: 0 };
    if (tp === 'Receita') { receita += v; ev[k].r += v; } else if (tp === 'Despesa') { despesa += v; ev[k].d += v; } });
  S.finEv = { lido: Date.now(), gerado: d.gerado_em, receita, despesa, eventos: Object.entries(ev).map(([k, o]) => ({ nome: nome[k], resultado: o.r - o.d, receita: o.r })).filter(e => e.receita || e.resultado).sort((a, b) => b.resultado - a.resultado) };
}
async function painelEv() { return painel('ev'); }
async function painel(modo) {
  modo = modo === 'ev' ? 'ev' : 'adm'; try { localStorage.setItem('neon_painel', modo === 'ev' ? 'painelEv' : 'painel'); } catch (e) { }
  carregando();
  const pode = modo === 'ev' ? { ev: can('eventos'), al: false, fin: can('financeiro') } : { ev: false, al: can('alunos'), fin: false };
  await Promise.allSettled([pode.ev ? carregarEventos() : null, pode.al ? carregarAlunos() : null, pode.al ? carregarRetencao() : null, pode.fin ? carregarFinanceiroEventos() : null]);
  const hj = hojeIso(), nome1 = esc(S.me.nome.split(' ')[0]), D = new Date();
  const dataLonga = `${['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'][D.getDay()]}, ${D.getDate()} de ${MESES[D.getMonth()].toLowerCase()}`;
  const E = pode.ev && S.eventos ? S.eventos.filter(e => e.status !== 'cancelado') : [], prox = E.find(e => e.data >= hj);
  const AL = pode.ev && S.eventos ? alertasEventos() : [], urg = AL.filter(a => a.nivel === 'Erro');
  const T = pode.ev && S.tarefas ? S.tarefas : [], atr = T.filter(atrasada), sem7 = T.filter(t => aberta(t) && t.data && t.data >= hj && difDias(t.data, hj) <= 7);
  const todasMinhas = T.filter(t => aberta(t) && t.data && minha(t)).sort((a, b) => a.data.localeCompare(b.data));
  let minhas = todasMinhas.filter(t => t.data < hj || difDias(t.data, hj) <= 21), minhasProx = false;
  if (!minhas.length && todasMinhas.length) { minhas = todasMinhas.slice(0, 5); minhasProx = true; }
  const at = pode.al && S.alunos ? ativos() : [], rk = at.filter(risco), rev = at.filter(a => a.revisarCadastro), mes = D.getMonth() + 1;
  const aniv = at.filter(a => a.anivMes === mes).sort((a, b) => a.anivDia - b.anivDia);
  const limNovo = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), novos = at.filter(a => desde(a) >= limNovo).length;
  let RT = null; if (pode.al && S.ret && (S.ret.linhas || []).length) { const L0 = S.ret.linhas, sm = Math.max(...L0.map(l => l.sem || 0)), L = L0.filter(l => l.sem === sm), c = k => L.filter(l => l.categoria === k).length, notas = L.map(l => l.nota).filter(x => x != null);
    RT = { sem: sm, total: L.length, feito: c('feito'), aguard: c('aguardando'), risco: c('risco'), saiu: c('saiu'), perm: L.length ? Math.round(100 * (L.length - c('saiu')) / L.length) : null, nota: notas.length ? (notas.reduce((a, b) => a + b, 0) / notas.length) : null, pontos: pontosRetencao(L, S.retValores, S.alunos).length }; }
  const FE = pode.fin ? S.finEv : null, brl0 = v => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
  const COR = { 'Próximo evento': '#4F46E5', 'Alertas de eventos': '#D97706', 'Tarefas': '#0891B2', 'Resultado dos eventos 2026': '#0E8A5F', 'Alunos ativos': '#3B3F8F', 'Matrículas ativas': '#0891B2', 'Neon × Domicílio': '#6D4AE8', 'Pedem atenção': '#D97706', 'Permanência': '#0E8A5F', 'Cadastro a revisar': '#C0262D' };
  const kpi = (l, v, d, cls, ir) => `<div class="pn kpi ${ir ? 'cl' : ''}" style="--c:${COR[l] || '#3B3F8F'}" ${ir ? `data-ir="${ir}"` : ''}><div class="l">${l}</div><div class="n ${cls || ''}">${v}</div><div class="d">${d}</div></div>`;
  const kp = [];
  if (pode.ev) { kp.push(kpi('Alertas de eventos', AL.length, urg.length ? `<b style="color:var(--bad)">${urg.length} urgente${urg.length > 1 ? 's' : ''}</b>` : 'nenhum urgente', urg.length ? 'bad' : AL.length ? 'warn' : '', 'eventos'));
    kp.push(kpi('Tarefas', atr.length ? atr.length + ' atrasada' + (atr.length > 1 ? 's' : '') : 'em dia', `${sem7.length} vencem nos próximos 7 dias`, atr.length ? 'bad' : '', 'tarefas')); }
  if (pode.al) { const dom = at.filter(a => cursosAt(a).some(c => c.local === 'Domicílio')).length;
    kp.push(kpi('Matrículas ativas', at.reduce((s0, a) => s0 + cursosAt(a).length, 0), `${S.alunos.length - at.length} trancados${novos ? ' · ' + novos + ' novos em 30 dias' : ''}`, '', 'alunos:lista'));
    kp.push(kpi('Neon × Domicílio', `${at.length - dom} · ${dom}`, 'alunos com aula na Neon e em domicílio', '', 'alunos'));
    kp.push(kpi('Pedem atenção', temFaltas(at) ? rk.length : '—', temFaltas(at) ? 'frequência baixa ou faltas seguidas' : 'sem faltas lançadas no Emusys', rk.length ? 'warn' : '', 'alunos:atencao'));
    if (RT) kp.push(kpi('Permanência', RT.perm + '%', `${RT.sem}º semestre · ${RT.saiu} saíram`, RT.perm >= 95 ? 'ok' : RT.perm >= 90 ? 'warn' : 'bad', 'retencao'));
    kp.push(kpi('Cadastro a revisar', rev.length, 'data de nascimento vazia ou improvável', rev.length ? 'bad' : '', 'alunos:revisar')); }
  if (FE) kp.push(kpi('Resultado dos eventos 2026', brl0(FE.receita - FE.despesa), `receita ${brl0(FE.receita)} · despesa ${brl0(FE.despesa)}`, FE.receita - FE.despesa >= 0 ? 'ok' : 'bad', 'financeiro'));
  // Precisa de atenção: tudo que pede ação, de todas as áreas liberadas
  const at2 = [];
  urg.forEach(a => at2.push(['Urgente', a.ev ? a.ev.nome : 'Eventos', a.txt, 'eventos']));
  AL.filter(a => a.nivel !== 'Erro').slice(0, 3).forEach(a => at2.push(['Atenção', a.ev ? a.ev.nome : 'Eventos', a.txt, 'eventos']));
  if (rk.length) at2.push(['Atenção', 'Alunos', `${rk.length} aluno${rk.length > 1 ? 's' : ''} com frequência baixa ou faltas seguidas`, 'alunos:atencao']);
  if (RT && RT.risco) at2.push(['Atenção', 'Retenção', `${RT.risco} aluno${RT.risco > 1 ? 's' : ''} sinalizaram que podem sair`, 'retencao']);
  if (RT && RT.pontos) at2.push(['Atenção', 'Retenção', `${RT.pontos} pontos de atenção na planilha da Secretaria`, 'retencao']);
  if (rev.length) at2.push(['Atenção', 'Alunos', `${rev.length} cadastro${rev.length > 1 ? 's' : ''} a revisar no Emusys`, 'alunos:revisar']);
  const blocoEventos = pode.ev && E.length ? `<div class="pn tp tp-vi"><div class="pn-h"><h2>Eventos</h2><div class="r"><button class="btn sm" data-ir="eventos">Abrir</button></div></div>${E.map(e => { const TE = tarefasDe(e.id), f = TE.filter(t => !aberta(t)).length, a = TE.filter(atrasada).length, dd = difDias(e.data, hj);
      return `<div class="alr cl" data-ev="${e.id}" style="padding:12px 16px"><div style="flex:1;min-width:0"><div class="tt"><i class="evdot" style="background:${COR_EV[e.tipo]}"></i>${esc(e.nome)} <span style="color:var(--mute);font-weight:500">· ${ddmm(e.data)}</span></div>
      <div class="bar" style="margin-top:7px"><i style="width:${TE.length ? Math.round(100 * f / TE.length) : 0}%;background:${COR_EV[e.tipo]}"></i></div><div class="dd" style="margin-top:4px">${f} de ${TE.length} tarefas${a ? ` · <b style="color:var(--bad)">${a} atrasada${a > 1 ? 's' : ''}</b>` : ''} · ${e.local ? esc(e.local) : '<span style="color:var(--bad)">local a definir</span>'}</div></div>
      <div style="text-align:right;margin-left:14px"><div style="font-size:20px;font-weight:750;line-height:1">${dd >= 0 ? dd : '✓'}</div><div style="font-size:11px;color:var(--mute)">${dd >= 0 ? 'dias' : 'feito'}</div></div></div>`; }).join('')}</div>` : '';
  const blocoAtencao = `<div class="pn tp tp-am"><div class="pn-h"><h2>Precisa de atenção</h2></div>${at2.length ? `<table class="tb">${at2.slice(0, 9).map(([n, area, txt, ir]) => `<tr class="cl" data-ir="${ir}"><td style="width:92px"><span class="pill ${n === 'Urgente' ? 'p-bad' : 'p-warn'}">${n}</span></td><td style="white-space:nowrap;color:var(--soft);width:120px">${esc(area)}</td><td><b>${esc(txt)}</b></td></tr>`).join('')}</table>` : '<div class="pn-b"><span class="pill p-ok">Tudo em ordem</span></div>'}</div>`;
  const blocoMinhas = pode.ev ? `<div class="pn tp tp-bl"><div class="pn-h"><h2>Minhas tarefas</h2><div class="r" style="font-size:12px;color:var(--mute)">${minhasProx ? 'nada nas próximas 3 semanas · estas são as próximas' : 'atrasadas e próximas 3 semanas'}</div></div>${minhas.length ? `<table class="tb">${minhas.slice(0, 8).map(t => `<tr class="cl" data-td="${t.id}"><td><div style="font-weight:550">${esc(t.titulo)}</div><div style="font-size:11.5px;color:var(--mute)"><i class="evdot" style="background:${COR_EV[(evDe(t.eventoId) || {}).tipo]}"></i>${esc((evDe(t.eventoId) || {}).nome || '')}</div></td><td style="white-space:nowrap;width:90px"><b>${ddmm(t.data)}</b> <span style="color:var(--mute);font-size:12px">${dsem(t.data)}</span></td><td style="width:110px">${pillTarefa(t)}</td></tr>`).join('')}</table>${todasMinhas.length > minhas.slice(0, 8).length ? `<div class="pn-b" style="font-size:12.5px"><a href="#" id="verMinhas">Ver todas as ${todasMinhas.length} tarefas suas</a></div>` : ''}` : '<div class="pn-b" style="color:var(--mute);font-size:13px">Nenhuma tarefa aberta no seu nome.</div>'}</div>` : '';
  const blocoFin = FE ? `<div class="pn tp tp-ok cl" data-ir="financeiro"><div class="pn-h"><h2>Eventos 2026 · resultado</h2><div class="r" style="font-size:12px;color:var(--mute)">planilha financeira${FE.gerado ? ' · ' + esc(String(FE.gerado).slice(8, 10) + '/' + String(FE.gerado).slice(5, 7) + ' ' + String(FE.gerado).slice(11, 16)) : ''}</div></div><div class="pn-b">${(() => { const mx = Math.max(1, ...FE.eventos.map(e => Math.abs(e.resultado))); return FE.eventos.slice(0, 7).map(e => `<div style="display:grid;grid-template-columns:150px 1fr 96px;gap:10px;align-items:center;margin:7px 0;font-size:13px"><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(e.nome)}</span><span style="height:10px;border-radius:5px;background:var(--chip);position:relative"><i style="position:absolute;left:0;top:0;bottom:0;border-radius:5px;width:${Math.round(100 * Math.abs(e.resultado) / mx)}%;background:${e.resultado >= 0 ? '#16A34A' : '#C0262D'}"></i></span><b style="text-align:right;color:${e.resultado >= 0 ? 'inherit' : 'var(--bad)'}">${brl0(e.resultado)}</b></div>`).join(''); })()}</div></div>` : '';
  const blocoRet = RT ? `<div class="pn tp tp-tq cl" data-ir="retencao"><div class="pn-h"><h2>Retenção · ${RT.sem}º semestre</h2></div><div class="pn-b"><div class="g" style="grid-template-columns:repeat(4,1fr);gap:10px;text-align:center">
    <div><div style="font-size:22px;font-weight:750">${RT.total ? Math.round(100 * RT.feito / RT.total) : 0}%</div><div class="dd">contato feito</div></div><div><div style="font-size:22px;font-weight:750;color:#B45309">${RT.aguard}</div><div class="dd">aguardando</div></div>
    <div><div style="font-size:22px;font-weight:750;color:var(--bad)">${RT.risco}</div><div class="dd">risco de saída</div></div><div><div style="font-size:22px;font-weight:750">${RT.nota == null ? '—' : RT.nota.toFixed(1).replace('.', ',')}</div><div class="dd">satisfação</div></div></div></div></div>` : '';
  const blocoAniv = pode.al && at.length ? `<div class="pn tp tp-pk"><div class="pn-h"><h2>Aniversariantes de ${MESES[mes - 1]}</h2><div class="r"><button class="btn sm" data-go="aniv">Ver todos</button></div></div>${aniv.length ? `<table class="tb">${aniv.slice(0, 6).map(a => `<tr class="cl" data-al="${a.id}"><td style="width:46px"><b>${pad(a.anivDia)}</b></td><td>${esc(a.nome)}</td><td style="color:var(--soft)">${esc(cursosAt(a).map(c => c.curso).join(', '))}</td></tr>`).join('')}</table>` : '<div class="pn-b" style="color:var(--mute)">Ninguém faz aniversário este mês.</div>'}</div>` : '';
  const hero = `<div class="rhero" style="margin-bottom:16px"><div class="rh-logo"><img src="logo-neon.png" alt="Neon"></div><div class="rh-tx"><div class="rh-eb">Neon Escola de Música · ${modo === 'ev' ? 'Painel de eventos' : 'Painel administrativo'}</div><h1>Olá, ${nome1}</h1>
    <div class="rh-ln">${dataLonga} · ${urg.length ? `<span class="rh-pill bad">${urg.length} ponto${urg.length > 1 ? 's' : ''} urgente${urg.length > 1 ? 's' : ''}</span>` : '<span class="rh-pill ok">Nada urgente</span>'}${minhas.length && !minhasProx ? ` <span class="rh-pt">${minhas.length} tarefa${minhas.length > 1 ? 's' : ''} sua${minhas.length > 1 ? 's' : ''} nas próximas semanas</span>` : ''}</div>
    <div class="rh-dt">${pode.al && S.meta ? 'Emusys sincronizado em ' + dataHora(S.meta.em) : ''}${pode.al && S.meta && pode.ev ? ' · ' : ''}${pode.ev ? 'eventos e tarefas ao vivo' : ''}</div></div>
    ${modo === 'adm' && pode.al ? `<div style="text-align:center;padding:0 10px"><div style="font-size:40px;font-weight:800;line-height:1">${at.length}</div><div style="font-size:12px;color:#A9ADD6">alunos ativos</div></div>` : ''}${prox ? `<div style="text-align:center;padding:0 10px"><div style="font-size:40px;font-weight:800;line-height:1">${difDias(prox.data, hj)}</div><div style="font-size:12px;color:#A9ADD6">dias para o ${esc(prox.nome)}</div></div>` : ''}</div>`;
  const col = (...b) => b.filter(Boolean).join('');
  M().innerHTML = hero + (kp.length ? `<div class="g kp kp${Math.min(kp.length, 6)}" style=";margin-bottom:16px">${kp.join('')}</div>` : '') +
    (modo === 'ev' ? `<div class="g c11" style="align-items:start"><div style="display:grid;gap:16px">${col(blocoAtencao, blocoMinhas)}</div><div style="display:grid;gap:16px">${col(blocoEventos, blocoFin)}</div></div>`
      : `<div class="g c11" style="align-items:start"><div style="display:grid;gap:16px">${col(blocoAtencao, blocoRet)}</div><div style="display:grid;gap:16px">${col(blocoAniv)}</div></div>`) +
    (!pode.ev && !pode.al ? '<div class="pn empty" style="margin-top:16px">Os módulos liberados para você aparecem no menu.</div>' : '');
  M().querySelectorAll('[data-ir]').forEach(b => b.onclick = () => { const [pg, sub] = b.dataset.ir.split(':'); S.page = pg; S.sub = sub || 'visao'; S.evId = null; render(); window.scrollTo(0, 0); });
  M().querySelectorAll('[data-ev]').forEach(c => c.onclick = () => { S.page = 'eventos'; S.evId = c.dataset.ev; S.evSub = 'tarefas'; render(); window.scrollTo(0, 0); });
  M().querySelectorAll('[data-td]').forEach(r => r.onclick = () => gavetaTarefa(S.tarefas.find(x => x.id === r.dataset.td)));
  M().querySelectorAll('[data-go]').forEach(b => b.onclick = () => { S.page = 'alunos'; S.sub = b.dataset.go; render(); });
  M().querySelectorAll('[data-al]').forEach(r => r.onclick = () => gavetaAluno(r.dataset.al));
  if ($('#verMinhas')) $('#verMinhas').onclick = ev => { ev.preventDefault(); S.page = 'tarefas'; S.tf = Object.assign(S.tf || {}, { periodo: 'abertas', minhas: true }); render(); };
}

/* ---------- Alunos e turmas ---------- */
// Último contato da Secretaria com o aluno, pela planilha de Retenção (comparação pelo nome).
// Fica com o semestre mais recente e, se houver mais de um curso, com a situação que mais pede ação.
const ORDEM_CT = ['risco', 'sem_contato', 'fora', 'outro', 'aguardando', 'nao_precisa', 'saiu', 'feito'];
function contatoDe(a) {
  const l = ((S.ret || {}).linhas || []).filter(x => norm(x.nome) === norm(a.nome)); if (!l.length) return { cat: 'fora', rot: 'Não está na lista', cor: '#94A3B8', quando: '' };
  const sm = Math.max(...l.map(x => x.sem)), x = l.filter(y => y.sem === sm).sort((p, q) => ORDEM_CT.indexOf(p.categoria) - ORDEM_CT.indexOf(q.categoria))[0], c = CAT[x.categoria];
  // contato feito só no 1º semestre já é antigo: volta para a fila
  if (sm === 1 && x.categoria === 'feito' && S.ret.linhas.some(y => y.sem === 2)) return { cat: 'outro', rot: 'Só no 1º semestre', cor: '#64748B', quando: x.ultimoContato || '' };
  return { cat: x.categoria, rot: c ? c[0] : x.status || 'Outro', cor: c ? c[1] : '#94A3B8', quando: (x.ultimoContato || '') + (sm === 1 ? (x.ultimoContato ? ' · ' : '') + '1º semestre' : '') };
}
const faltaFalar = c => ['risco', 'sem_contato', 'fora', 'aguardando', 'outro'].includes(c.cat);
async function alunos() {
  carregando(); try { await carregarAlunos(); } catch (e) { return erro(e); }
  if (S.sub === 'atencao') try { await carregarRetencao(); } catch (e) { console.warn('retenção', e); }
  const A = S.alunos, at = ativos(); const rk = at.filter(risco); const rev = A.filter(a => a.revisarCadastro);
  const tabs = [['visao', 'Visão geral'], ['lista', 'Alunos'], ['agenda', isAdmin() ? 'Professores' : 'Agenda e salas'], ['atencao', 'Atenção', rk.length], ['aniv', 'Aniversariantes'], ['revisar', 'Revisar cadastro', rev.length]];
  let body = '';
  if (S.sub === 'visao') {
    const byC = {}, byF = {};
    at.forEach(a => { byF[faixa(a.idade)] = (byF[faixa(a.idade)] || 0) + 1; cursosAt(a).forEach(c => { byC[c.curso] = (byC[c.curso] || 0) + 1; }); });
    const fs = at.map(freq).filter(x => x != null); const fm = fs.length ? Math.round(fs.reduce((t, x) => t + x, 0) / fs.length) : 0;
    const lim = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10); const novos = at.filter(a => desde(a) >= lim).length;
    const mes = new Date().getMonth() + 1; const an = at.filter(a => a.anivMes === mes).length;
    const FX = [['Kids (até 11)', '#F97316', 'Vídeo Clipe Kids, Recital Kids'], ['Teens (12 a 17)', '#8B5CF6', 'Neon Festival, Recital Teens'], ['Adultos (18+)', '#1F6BFF', 'Neon Festival, Práticas de Bandas'], ['Sem idade', '#CBD0E0', 'cadastro a revisar']];
    body = `<div class="g kp kp5" style="margin-bottom:16px"><div class="pn kpi"><div class="l">Alunos ativos</div><div class="n">${at.length}</div><div class="d">${A.length - at.length} trancados · ${at.reduce((t, a) => t + cursosAt(a).length, 0)} matrículas</div></div><div class="pn kpi"><div class="l">Novos (30 dias)</div><div class="n ok">${novos}</div></div><div class="pn kpi"><div class="l">Frequência média</div><div class="n">${temFaltas(at) ? fm + '%' : '—'}</div><div class="d">${temFaltas(at) ? 'últimas 8 aulas com chamada' : 'sem faltas lançadas no Emusys'}</div></div><div class="pn kpi"><div class="l">Pedem atenção</div><div class="n warn">${temFaltas(at) ? rk.length : '—'}</div><div class="d">${temFaltas(at) ? 'frequência baixa ou faltas seguidas' : 'sem faltas lançadas no Emusys'}</div></div><div class="pn kpi"><div class="l">Aniversariantes do mês</div><div class="n">${an}</div></div></div>
    <div class="g c11" style="margin-bottom:16px"><div class="pn"><div class="pn-h"><h2>Alunos ativos por curso</h2></div><div class="pn-b">${barras(byC, corCurso)}</div></div>
    <div class="pn"><div class="pn-h"><h2>Faixa etária × categorias dos eventos</h2></div><div class="pn-b" style="display:flex;gap:18px;align-items:center">${donut(FX.map(([l, c]) => [l, byF[l] || 0, c]), 150)}<div class="legend" style="flex-direction:column;gap:8px">${FX.filter(([l]) => byF[l]).map(([l, c, e]) => `<span><i style="background:${c}"></i><b>${byF[l] || 0}</b> ${l}<br><small style="color:var(--mute);margin-left:15px">${e}</small></span>`).join('')}</div></div></div></div>`;
  }
  if (S.sub === 'lista') {
    const f = S.f, q = norm(f.q);
    const cursos = [...new Set(A.flatMap(a => (a.cursos || []).map(c => c.curso)))].sort(), profs = [...new Set(A.flatMap(a => (a.cursos || []).map(c => c.professor)).filter(Boolean))].sort();
    const l = A.filter(a => (!f.status || a.status === f.status) && (!f.faixa || faixa(a.idade) === f.faixa) && (!q || norm(a.nome).includes(q))
      && (!f.curso || (a.cursos || []).some(c => c.curso === f.curso)) && (!f.prof || (a.cursos || []).some(c => c.professor === f.prof)) && (!f.local || (a.cursos || []).some(c => c.local === f.local))).sort((a, b) => a.nome.localeCompare(b.nome));
    const sel = (k, ops, todos) => `<select class="fi af" data-k="${k}"><option value="">${todos}</option>${ops.map(o => `<option ${f[k] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    body = `<div class="pn"><div class="filters"><input class="fi s" id="alq" placeholder="Buscar aluno" value="${esc(f.q)}">${sel('curso', cursos, 'Todos os cursos')}${sel('prof', profs, 'Todos os professores')}${sel('local', ['Neon', 'Domicílio'], 'Neon e Domicílio')}${sel('faixa', ['Kids (até 11)', 'Teens (12 a 17)', 'Adultos (18+)', 'Sem idade'], 'Todas as idades')}<select class="fi af" data-k="status">${[['ativa', 'Ativos'], ['trancada', 'Trancados'], ['', 'Todos']].map(([k, n]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="src" style="margin-left:auto">${l.length} aluno(s)</span></div>
    <div class="scroll"><table class="tb"><tr><th>Aluno</th><th>Idade</th><th>Cursos</th><th>Professor</th><th>Horário</th><th>Últimas aulas</th><th>Situação</th></tr>${l.map(a => { const cs = (a.cursos || []); return `<tr class="cl ${risco(a) ? 'flag' : ''}" data-al="${a.id}"><td><b>${esc(a.nome)}</b></td><td>${a.idade == null ? '—' : a.idade}</td><td>${cs.map(c => `<span class="pill np" style="color:${corCurso(c.curso)}">${esc(c.curso)}${c.local === 'Domicílio' ? ' · dom.' : ''}</span>`).join(' ')}</td><td>${esc([...new Set(cs.map(c => c.professor))].join(', '))}</td><td style="white-space:nowrap">${cs.map(c => esc((c.dia || '').replace('-feira', '') + ' ' + c.hora)).join('<br>')}</td><td>${fqHtml(a)}</td><td>${pillStatus(a.status)}</td></tr>`; }).join('')}</table></div></div>`;
  }
  if (S.sub === 'agenda') {
    const D = [['Segunda-feira', 'Seg'], ['Terça-feira', 'Ter'], ['Quarta-feira', 'Qua'], ['Quinta-feira', 'Qui'], ['Sexta-feira', 'Sex'], ['Sábado', 'Sáb']];
    const slots = {}; at.forEach(a => cursosAt(a).forEach(c => { if (!c.sala) return; const k = c.sala + '|' + c.dia + '|' + c.hora; slots[k] = slots[k] || { sala: c.sala, dia: c.dia, hora: c.hora, curso: c.curso, prof: c.professor, n: 0 }; slots[k].n++; }));
    const sl = Object.values(slots); const salasNeon = [...new Set(sl.filter(s => /^Neon/i.test(s.sala)).map(s => s.sala))].sort();
    const cnt = (s, d) => sl.filter(x => x.sala === s && x.dia === d).length; const mx = Math.max(1, ...salasNeon.flatMap(s => D.map(d => cnt(s, d[0]))));
    const horasSab = [...new Set(sl.filter(x => x.dia === 'Sábado' && salasNeon.includes(x.sala)).map(x => x.hora))].sort();
    const profs = {};
    at.forEach(a => cursosAt(a).forEach(c => { if (!c.professor) return; const p = profs[c.professor] = profs[c.professor] || { alunos: new Set(), slots: {} }; p.alunos.add(a.id); const k = c.dia + '|' + c.hora; p.slots[k] = Math.max(p.slots[k] || 0, c.duracao || 60); }));
    const lst = Object.entries(profs).map(([n, p]) => ({ n, alunos: p.alunos.size, aulas: Object.keys(p.slots).length, h: Object.values(p.slots).reduce((t, m) => t + m, 0) / 60 })).sort((a, b) => b.h - a.h);
    const mxc = Math.max(1, ...lst.map(p => p.h)); const fh = h => (Math.round(h * 10) / 10).toString().replace('.', ',') + 'h';
    // A diretoria vê as salas em Ocupação das salas; aqui ficam só para quem não tem aquela página.
    const quadroSalas = isAdmin() ? `<div class="pn" style="margin-bottom:16px"><div class="pn-b" style="display:flex;gap:12px;align-items:center;font-size:13px"><span>Horários das salas, livres e ocupados, ficam em <b>Ocupação das salas</b>.</span><button class="btn sm" id="irSalas" style="margin-left:auto">Abrir</button></div></div>` : `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Aulas por semana nas salas da Neon</h2><div class="r"><span class="src">quantidade de aulas</span></div></div><div class="pn-b"><div class="hm" style="grid-template-columns:150px repeat(6,1fr)"><div></div>${D.map(d => `<div style="color:var(--mute)">${d[1]}</div>`).join('')}${salasNeon.map(s => `<div style="text-align:left;font-weight:600">${esc(s)}</div>` + D.map(d => { const n = cnt(s, d[0]); return `<div style="background:${n ? `rgba(79,70,229,${.15 + .75 * n / mx})` : 'var(--chip)'};color:${n / mx > .55 ? '#fff' : 'var(--ink)'}">${n}</div>`; }).join('')).join('')}</div></div></div>`;
    const sabado = isAdmin() ? '' : `<div class="pn"><div class="pn-h"><h2>Sábado na Neon, por horário</h2><div class="r"><span class="src">dia de ensaio dos eventos</span></div></div><div class="scroll"><table class="tb"><tr><th>Horário</th>${salasNeon.map(s => `<th>${esc(s)}</th>`).join('')}</tr>${horasSab.map(h => `<tr><td><b>${h}</b></td>${salasNeon.map(s => { const x = sl.find(y => y.dia === 'Sábado' && y.sala === s && y.hora === h); return `<td>${x ? `<span class="pill np" style="color:${corCurso(x.curso)}">${esc(x.curso)}${x.n > 1 ? ' · ' + x.n : ''}</span><div style="font-size:11px;color:var(--mute)">${esc(x.prof)}</div>` : '<span class="pill p-ok">Livre</span>'}</td>`; }).join('')}</tr>`).join('')}</table></div></div>`;
    body = quadroSalas + `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Carga dos professores</h2><div class="r"><span class="src">horas-aula por semana</span></div></div><div class="pn-b">${lst.map(p => `<div class="hbar"><span class="nm" style="width:260px">${esc(p.n)}<small style="color:var(--mute)"> · ${p.alunos} alunos · ${p.aulas} aulas</small></span><div class="b"><i style="width:${p.h / mxc * 100}%;background:var(--brand)"></i></div><span class="v">${fh(p.h)}</span></div>`).join('')}<div style="font-size:12px;color:var(--mute);margin-top:10px">Turma conta uma vez só. Base para escalar professores nos eventos sem sobrecarregar.</div></div></div>` + sabado;
  }
  if (S.sub === 'atencao') {
    const nr = at.filter(a => a.naoRenova); const tr = A.filter(a => a.status !== 'ativa').sort((a, b) => a.nome.localeCompare(b.nome));
    const temRet = ((S.ret || {}).linhas || []).length > 0, rc = rk.map(a => ({ a, c: contatoDe(a) })).sort((x, y) => ORDEM_CT.indexOf(x.c.cat) - ORDEM_CT.indexOf(y.c.cat) || (freq(x.a) || 0) - (freq(y.a) || 0));
    const falar = rc.filter(x => faltaFalar(x.c)), fa = S.fAt || '', vis = !temRet || !fa ? rc : fa === 'falar' ? falar : rc.filter(x => !faltaFalar(x.c));
    body = `<div class="pn" style="margin-bottom:16px"><div class="pn-h" style="flex-wrap:wrap"><h2>Alunos que pedem atenção</h2><span class="src">frequência abaixo de 65% ou 3 faltas seguidas</span>${temRet && rc.length ? `<div class="r"><div class="seg">${[['', 'Todos', rc.length], ['falar', 'Falar primeiro', falar.length], ['ok', 'Já contatados', rc.length - falar.length]].map(([k, l, n]) => `<button data-fat="${k}" class="${fa === k ? 'on' : ''}">${l} (${n})</button>`).join('')}</div></div>` : ''}</div><div class="scroll"><table class="tb"><tr><th>Aluno</th><th>Curso</th><th>Professor</th><th>Últimas aulas</th><th>Frequência</th><th>Faltas seguidas</th>${temRet ? '<th>Contato da Secretaria</th>' : ''}</tr>${vis.map(({ a, c }) => `<tr class="cl flag" data-al="${a.id}"><td><b>${esc(a.nome)}</b></td><td>${esc(cursosAt(a).map(c => c.curso).join(', '))}</td><td>${esc([...new Set(cursosAt(a).map(c => c.professor))].join(', '))}</td><td>${fqHtml(a)}</td><td class="${(freq(a) || 0) < 50 ? 'bad' : 'warn'}"><b>${freq(a) == null ? '—' : freq(a) + '%'}</b></td><td>${faltasSeg(a) || '—'}</td>${temRet ? `<td><span class="pill" style="background:${c.cor}22;color:${c.cor}">${esc(c.rot)}</span>${c.quando ? `<div style="font-size:11.5px;color:var(--mute);margin-top:3px">${esc(c.quando)}</div>` : ''}</td>` : ''}</tr>`).join('') || `<tr><td colspan="7" class="empty">${temFaltas(at) ? (rc.length ? 'Ninguém neste filtro.' : 'Ninguém em alerta.') : 'Nenhuma falta lançada no Emusys nas últimas aulas. Sem isso, não dá para saber quem está faltando.'}</td></tr>`}</table></div><div class="pn-b" style="font-size:12px;color:var(--mute)">O Emusys marca "ausente" sozinho em aula sem chamada. Aqui a ausência só conta como falta se o professor fez chamada naquele dia; as justificadas não entram. Confirme com o professor antes de falar com a família. ${temRet ? 'O contato vem da planilha de Retenção, comparado pelo nome: se a grafia for diferente, aparece "Não está na lista". ' : ''}Participar de um evento costuma reengajar o aluno: vale o professor convidar.</div></div>
    ${nr.length ? `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Marcados como "não vai renovar"</h2></div><div class="scroll"><table class="tb"><tr><th>Aluno</th><th>Curso</th><th>Professor</th></tr>${nr.map(a => `<tr class="cl" data-al="${a.id}"><td><b>${esc(a.nome)}</b></td><td>${esc(cursosAt(a).map(c => c.curso).join(', '))}</td><td>${esc([...new Set(cursosAt(a).map(c => c.professor))].join(', '))}</td></tr>`).join('')}</table></div></div>` : ''}
    <div class="pn"><div class="pn-h"><h2>Trancados</h2><span class="pill np">${tr.length}</span></div><div class="scroll"><table class="tb"><tr><th>Aluno</th><th>Curso</th><th>Professor</th><th>Situação</th></tr>${tr.map(a => `<tr class="cl" data-al="${a.id}"><td><b>${esc(a.nome)}</b></td><td>${esc((a.cursos || []).map(c => c.curso).join(', '))}</td><td>${esc([...new Set((a.cursos || []).map(c => c.professor))].join(', '))}</td><td>${pillStatus(a.status)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Nenhum trancado.</td></tr>'}</table></div></div>`;
  }
  if (S.sub === 'aniv') {
    const m = new Date().getMonth() + 1, m2 = m % 12 + 1;
    const blk = mm => { const l = at.filter(a => a.anivMes === mm).sort((a, b) => a.anivDia - b.anivDia); return `<div class="pn"><div class="pn-h"><h2>${MESES[mm - 1]}</h2><span class="pill np">${l.length}</span></div><table class="tb"><tr><th>Dia</th><th>Aluno</th><th>Fará</th><th>Cursos</th></tr>${l.map(a => `<tr class="cl" data-al="${a.id}"><td><b>${pad(a.anivDia)}</b></td><td>${esc(a.nome)}</td><td>${a.idade == null ? '—' : (a.idade + 1) + ' anos'}</td><td>${esc(cursosAt(a).map(c => c.curso).join(', '))}</td></tr>`).join('')}</table></div>`; };
    body = `<div class="g c11">${blk(m)}${blk(m2)}</div>`;
  }
  if (S.sub === 'revisar') {
    body = `<div class="pn"><div class="pn-h"><h2>Cadastros para revisar no Emusys</h2><div class="r"><span class="src">a correção é feita no Emusys; aqui atualiza na próxima sincronização</span></div></div><table class="tb"><tr><th>Aluno</th><th>Motivo</th><th>Idade registrada</th><th>Cursos</th><th>Situação</th></tr>${rev.sort((a, b) => a.nome.localeCompare(b.nome)).map(a => `<tr class="cl" data-al="${a.id}"><td><b>${esc(a.nome)}</b></td><td><span class="pill p-warn">${esc(a.revisarCadastro)}</span></td><td>${a.idade == null ? '—' : a.idade}</td><td>${esc((a.cursos || []).map(c => c.curso).join(', '))}</td><td>${pillStatus(a.status)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Nada a revisar.</td></tr>'}</table></div>`;
  }
  M().innerHTML = header('Alunos e turmas', `Dados do Emusys, somente leitura · ${at.length} alunos ativos`, syncInfo() + `<button class="btn" id="recarregar">↻ Atualizar</button>`) +
    `<div class="tabs">${tabs.map(([k, l, c]) => `<button data-as="${k}" class="${S.sub === k ? 'on' : ''}">${l}${c ? `<span class="c">${c}</span>` : ''}</button>`).join('')}</div>${body}`;
  M().querySelectorAll('[data-as]').forEach(b => b.onclick = () => { S.sub = b.dataset.as; render(); });
  M().querySelectorAll('[data-al]').forEach(r => r.onclick = () => gavetaAluno(r.dataset.al));
  M().querySelectorAll('[data-fat]').forEach(b => b.onclick = () => { S.fAt = b.dataset.fat; render(); });
  if ($('#irSalas')) $('#irSalas').onclick = () => { S.page = 'salas'; render(); window.scrollTo(0, 0); };
  $('#recarregar').onclick = async () => { await carregarAlunos(true); render(); toast('Dados recarregados do banco'); };
  const aq = $('#alq'); if (aq) aq.oninput = () => { S.f.q = aq.value; const p = aq.selectionStart; render(); setTimeout(() => { const n = $('#alq'); if (n) { n.focus(); n.setSelectionRange(p, p); } }); };
  M().querySelectorAll('.af').forEach(x => x.onchange = () => { S.f[x.dataset.k] = x.value; render(); });
}
function gavetaAluno(id) {
  const a = S.alunos.find(x => x.id === id); if (!a) return; const DR = $('#drawer');
  DR.innerHTML = `<div class="dh"><div style="flex:1"><h2>${esc(a.nome)}</h2><div style="margin-top:6px;display:flex;gap:6px">${pillStatus(a.status)}${risco(a) ? '<span class="pill p-warn">Pede atenção</span>' : ''}${a.revisarCadastro ? '<span class="pill p-bad">Revisar cadastro</span>' : ''}</div></div><button class="ibtn" id="dx" title="Fechar">✕</button></div>
  <div class="db"><div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 14px"><div><span class="fl">Idade</span>${a.idade == null ? '—' : a.idade + ' anos · ' + faixa(a.idade)}</div><div><span class="fl">Aniversário</span>${a.anivDia ? pad(a.anivDia) + '/' + pad(a.anivMes) : '—'}</div>${a.responsavel ? `<div><span class="fl">Responsável</span>${esc(a.responsavel)}</div>` : ''}</div>
  <span class="fl">Cursos</span>${(a.cursos || []).map(c => `<div class="alr" style="padding:8px 0"><div><div class="tt">${esc(c.curso)} <span class="pill np">${esc(c.local)}</span>${c.turma ? ` <span class="pill np">${esc(c.turma)}</span>` : ''}</div><div class="dd">${esc(c.professor)} · ${esc(c.dia)} ${esc(c.hora)}${c.duracao ? ' (' + c.duracao + ' min)' : ''} · ${esc(c.sala)}</div></div><div class="rt">${pillStatus(c.status)}</div></div>`).join('')}
  <span class="fl">Presença (últimas aulas)</span><div style="display:flex;gap:10px;align-items:center">${fqHtml(a)}<b>${freq(a) == null ? '' : freq(a) + '%'}</b>${faltasSeg(a) >= 2 ? `<span class="pill p-bad">${faltasSeg(a)} faltas seguidas</span>` : ''}</div>
  <div class="proto" style="margin-top:18px">Somente leitura: para alterar dados do aluno, use o Emusys.</div></div><div class="df"><button class="btn" id="dc">Fechar</button></div>`;
  DR.classList.add('open'); $('#scrim').classList.add('open'); $('#dx').onclick = fecharGaveta; $('#dc').onclick = fecharGaveta;
}
function fecharGaveta() { const d = $('#drawer'), s = $('#scrim'); if (d) d.classList.remove('open'); if (s) s.classList.remove('open'); if (S._pend) setTimeout(aoVivo, 50); }

/* ---------- Retenção 2026 (planilha da Secretaria) ---------- */
const CAT = { feito: ['Contato feito', '#0E8A5F'], aguardando: ['Aguardando retorno', '#F59E0B'], risco: ['Risco de saída', '#EA580C'], saiu: ['Saíram', '#C0262D'], sem_contato: ['Sem contato registrado', '#94A3B8'], nao_precisa: ['Não precisa / recém-chegado', '#CBD5E1'] };
const brl = v => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
async function carregarRetencao(forcar) {
  if (S.ret && !forcar) return;
  const [d, st] = await Promise.all([F.getDoc(F.doc(db, 'retencao', 'dados')), F.getDoc(F.doc(db, 'retencao', 'status'))]);
  S.ret = d.exists() ? d.data() : { linhas: [] }; S.retStatus = st.exists() ? st.data() : null; S.retValores = null;
  if (can('financeiro')) { try { const v = await F.getDoc(F.doc(db, 'retencao', 'valores')); S.retValores = v.exists() ? v.data().valores || {} : null; } catch (e) { S.retValores = null; } }
}
/* pontos de atenção da planilha de retenção (só leitura: aponta onde corrigir) */
function pontosRetencao(L, V, alunos) {
  const out = [], add = (l, nivel, coluna, problema, sugestao) => out.push({ nivel, aba: l.aba, linha: +String(l.id).split('-')[1], id: l.id, nome: l.nome, coluna, problema, sugestao });
  const hoje = new Date(); hoje.setHours(23, 59, 59);
  const grupos = {}; L.forEach(l => { const k = l.sem + '|' + norm(l.nome); (grupos[k] = grupos[k] || []).push(l); });
  const grafias = campo => { const g = {}; L.forEach(l => l[campo].forEach(v => { const k = norm(v).replace(/\s+/g, ' '); (g[k] = g[k] || new Set()).add(v); })); return Object.values(g).filter(x => x.size > 1).map(x => [...x]); };
  const em = {}; (alunos || []).forEach(a => { em[norm(a.nome)] = a; });
  L.forEach(l => {
    const uc = l.ultimoContato || '';
    (uc.match(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g) || []).forEach(d => {
      const [dd, mm, aa] = d.split('/').map(Number); const ano = aa ? (aa < 100 ? 2000 + aa : aa) : 2026;
      if (!dd || dd > 31 || !mm || mm > 12) add(l, 'Erro', 'Último contato', `Data "${d}" não existe (dia ou mês fora do calendário).`, 'Corrigir para o formato dia/mês, por exemplo 14/12.');
      else if (new Date(ano, mm - 1, dd) > hoje) add(l, 'Atenção', 'Último contato', `Data "${d}" está no futuro.`, 'Conferir se dia e mês não foram invertidos.');
    });
    if (l.presenca != null && l.presenca > 100) add(l, 'Erro', '% Presença', `Presença de ${l.presenca}%.`, 'A presença vai de 0% a 100%: conferir o valor.');
    if (l.categoria === 'feito' && !uc.trim()) add(l, 'Atenção', 'Último contato', 'Status indica contato feito, mas o Último contato está vazio.', 'Registrar a data do contato (ou como foi feito).');
    if (l.categoria === 'sem_contato' && (l.situacao || '').trim()) add(l, 'Atenção', 'Status', 'Tem comentário em Situação, mas o Status está vazio.', 'Preencher o Status para o aluno entrar na contagem certa.');
    if (l.nota != null && ['sem_contato', 'aguardando'].includes(l.categoria)) add(l, 'Atenção', 'Nota', `Tem nota (${String(l.nota).replace('.', ',')}), mas o Status diz que o contato não foi feito.`, 'Atualizar o Status ou conferir a nota.');
    if (V && l.categoria !== 'saiu' && !V[l.id]) add(l, 'Atenção', 'Mensalidade', 'Mensalidade vazia ou zerada.', 'Preencher o valor (se for bolsista, anotar em Situação).');
    if (l.sem === 2 && alunos && alunos.length) {
      const a = em[norm(l.nome)];
      if (!a) { /* grafias diferentes já aparecem em "Ativos fora da lista" */ }
      else if (l.categoria === 'saiu' && a.status === 'ativa') add(l, 'Atenção', 'Status', 'A planilha registra saída, mas a matrícula continua ativa no Emusys.', 'Conferir se o trancamento ou cancelamento foi lançado no Emusys.');
      else if (l.categoria !== 'saiu' && a.status === 'trancada') add(l, 'Atenção', 'Status', 'A matrícula está trancada no Emusys, mas a planilha não registra a saída.', 'Atualizar o Status na planilha.');
    }
    if (l.categoria === 'outro') add(l, 'Padronização', 'Status', `Status "${l.status}" não se encaixa em nenhuma situação.`, 'Usar um dos termos de sempre: Atendida, Aguardando retorno, Provável trancamento, Trancou…');
    if (!l.cursos.length) add(l, 'Padronização', 'Curso', 'Curso não preenchido.', 'Preencher o curso.');
    if (!l.professores.length) add(l, 'Padronização', 'Professor', 'Professor não preenchido.', 'Preencher o professor.');
    if (l.presenca == null) add(l, 'Padronização', '% Presença', 'Presença não preenchida.', 'Preencher com o % do Emusys.');
    if (l.idade == null) add(l, 'Padronização', 'Idade', 'Idade não preenchida.', 'Preencher a idade.');
  });
  Object.values(grupos).filter(g => g.length > 1).forEach(g => g.forEach(l => add(l, 'Atenção', 'Aluno', `Aluno aparece ${g.length} vezes na mesma aba (linhas ${g.map(x => x.id.split('-')[1]).join(', ')}).`, 'Manter uma linha só por aluno (vários cursos podem ficar na mesma célula).')));
  [['professores', 'Professor'], ['cursos', 'Curso']].forEach(([c, nome]) => grafias(c).forEach(vs => L.filter(l => l[c].some(v => vs.includes(v) && v !== vs[0])).forEach(l => add(l, 'Padronização', nome, `"${l[c].find(v => vs.includes(v) && v !== vs[0])}" aparece escrito de outro jeito em outras linhas ("${vs[0]}").`, 'Usar sempre a mesma grafia.'))));
  const ord = { 'Erro': 0, 'Atenção': 1, 'Padronização': 2 };
  return out.sort((a, b) => ord[a.nivel] - ord[b.nivel] || a.aba.localeCompare(b.aba) || a.linha - b.linha);
}
async function retencao() {
  carregando(); try { await carregarRetencao(); await carregarAlunos(); } catch (e) { return erro(e); }
  S.rf = S.rf || { sem: 2, lista: 'risco', q: '' }; const f = S.rf;
  const todas = S.ret.linhas || [];
  if (!todas.length) { M().innerHTML = header('Retenção 2026', 'Planilha "Lista de Alunos - Retenção 2026" da Secretaria') + '<div class="pn empty">A planilha ainda não foi lida. Confira a leitura no Apps Script.</div>'; return; }
  const L = todas.filter(l => !f.sem || l.sem === f.sem); const V = S.retValores;
  const n = k => L.filter(l => l.categoria === k).length; const pc = (a, b) => b ? Math.round(100 * a / b) : 0;
  const notas = L.map(l => l.nota).filter(x => x != null); const media = notas.length ? (notas.reduce((t, x) => t + x, 0) / notas.length) : null;
  const prom = notas.filter(x => x >= 9).length, neut = notas.filter(x => x >= 7 && x < 9).length, detr = notas.filter(x => x < 7).length; const nps = notas.length ? Math.round(100 * (prom - detr) / notas.length) : null;
  const soma = cat => V ? L.filter(l => !cat || l.categoria === cat).reduce((t, l) => t + (V[l.id] || 0), 0) : 0;
  // por professor
  const P = {}; L.forEach(l => (l.professores.length ? l.professores : ['(sem professor)']).forEach(p => { const x = P[p] = P[p] || { n: 0, feito: 0, ag: 0, risco: 0, saiu: 0, notas: [] }; x.n++; if (l.categoria === 'feito') x.feito++; if (l.categoria === 'aguardando') x.ag++; if (l.categoria === 'risco') x.risco++; if (l.categoria === 'saiu') x.saiu++; if (l.nota != null) x.notas.push(l.nota); }));
  // comparativo
  const resumo = s => { const X = todas.filter(l => l.sem === s); const nt = X.map(l => l.nota).filter(x => x != null); return { n: X.length, feito: pc(X.filter(l => l.categoria === 'feito').length, X.length), media: nt.length ? (nt.reduce((t, x) => t + x, 0) / nt.length).toFixed(1).replace('.', ',') : '—', prom: pc(nt.filter(x => x >= 9).length, nt.length), saiu: X.filter(l => l.categoria === 'saiu').length, ag: X.filter(l => l.categoria === 'aguardando').length }; };
  const r1 = resumo(1), r2 = resumo(2);
  // cruzamento com o Emusys (lista do 2º semestre)
  const nomes2 = new Set(todas.filter(l => l.sem === 2).map(l => norm(l.nome)));
  const fora = (S.alunos || []).filter(a => a.status === 'ativa' && !nomes2.has(norm(a.nome)));
  const LISTAS = [['risco', 'Risco de saída', L.filter(l => l.categoria === 'risco')], ['aguardando', 'Aguardando retorno', L.filter(l => l.categoria === 'aguardando')], ['sem_contato', 'Sem contato', L.filter(l => l.categoria === 'sem_contato')], ['saiu', 'Saíram', L.filter(l => l.categoria === 'saiu')], ['notas', 'Notas até 8', L.filter(l => l.nota != null && l.nota <= 8)], ['fora', 'Ativos fora da lista', null]];
  const q = norm(f.q); const lista = LISTAS.find(x => x[0] === f.lista) || LISTAS[0];
  let tabela;
  if (lista[0] === 'fora') {
    const l2 = fora.filter(a => !q || norm(a.nome).includes(q)).sort((a, b) => a.nome.localeCompare(b.nome));
    tabela = `<table class="tb"><tr><th>Aluno (Emusys)</th><th>Cursos</th><th>Professor</th><th>Matrícula desde</th></tr>${l2.map(a => `<tr class="cl" data-al="${a.id}"><td><b>${esc(a.nome)}</b></td><td>${esc(cursosAt(a).map(c => c.curso).join(', '))}</td><td>${esc([...new Set(cursosAt(a).map(c => c.professor))].join(', '))}</td><td>${esc(desde(a).split('-').reverse().join('/'))}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Todos os alunos ativos estão na lista.</td></tr>'}</table><div class="pn-b" style="font-size:12px;color:var(--mute)">Alunos com matrícula ativa no Emusys que não aparecem na aba do 2º semestre da planilha (comparação pelo nome; grafias diferentes podem aparecer aqui).</div>`;
  } else {
    const l2 = lista[2].filter(l => !q || norm(l.nome + ' ' + l.professores.join(' ') + ' ' + l.cursos.join(' ')).includes(q));
    tabela = `<table class="tb"><tr><th>Aluno</th><th>Curso</th><th>Professor</th><th>Presença</th><th>Status na planilha</th><th>Último contato</th><th>Nota</th><th>Comentário</th>${V ? '<th class="right">Mensalidade</th>' : ''}</tr>${l2.map(l => `<tr class="cl" data-rt="${esc(l.id)}"><td><b>${esc(l.nome)}</b>${f.sem ? '' : `<div style="font-size:11px;color:var(--mute)">${l.sem}º semestre</div>`}</td><td>${esc(l.cursos.join(', '))}</td><td>${esc(l.professores.join(', '))}</td><td>${l.presenca == null ? '—' : l.presenca + '%'}</td><td><span class="pill" style="background:${CAT[l.categoria][1]}22;color:${CAT[l.categoria][1]}">${esc(l.status || '—')}</span></td><td>${esc(l.ultimoContato || '—')}</td><td>${l.nota == null ? '—' : String(l.nota).replace('.', ',')}</td><td style="max-width:320px;color:var(--soft)">${esc((l.situacao || '').slice(0, 110))}${(l.situacao || '').length > 110 ? '…' : ''}</td>${V ? `<td class="right">${brl(V[l.id])}</td>` : ''}</tr>`).join('') || `<tr><td colspan="9" class="empty">Nenhum aluno nesta lista.</td></tr>`}</table>`;
  }
  const PT = pontosRetencao(L, V, S.alunos); f.pt = f.pt || ''; const NIV = { 'Erro': 'p-bad', 'Atenção': 'p-warn', 'Padronização': 'p-info' }; const cnt = k => PT.filter(p => p.nivel === k).length;
  const ptVis = PT.filter(p => !f.pt || p.nivel === f.pt);
  const kpi = (l, v, d, cls) => `<div class="pn kpi"><div class="l">${l}</div><div class="n ${cls || ''}">${v}</div>${d ? `<div class="d">${d}</div>` : ''}</div>`;
  const leitura = S.retStatus ? `Planilha lida em ${dataHora(S.retStatus.lidaEm)} · alterada pela última vez em ${dataHora(S.ret.em)}` : '';
  const lidaD = S.retStatus ? toD(S.retStatus.lidaEm) : null, haMin = lidaD ? Math.max(0, Math.round((Date.now() - lidaD) / 60000)) : null;
  const perm = L.length ? Math.round(100 * (L.length - n('saiu')) / L.length) : null;
  const permCls = perm == null ? '' : perm >= 95 ? 'ok' : perm >= 90 ? 'warn' : 'bad';
  const hero = `<div class="rhero"><div class="rh-logo"><img src="logo-neon.png" alt="Neon"></div><div class="rh-tx"><div class="rh-eb">Neon Escola de Música · Secretaria 2026</div><h1>Painel de Retenção de Alunos</h1>
    <div class="rh-ln">${f.sem ? f.sem + 'º semestre' : 'Ano todo'} · ${perm == null ? '' : `<span class="rh-pill ${permCls}">Permanência ${perm}%</span>`} ${PT.length ? `<a href="#pontos" id="irPontos" class="rh-pt">⚠ ${PT.length} ${PT.length === 1 ? 'ponto' : 'pontos'} de atenção na planilha</a>` : '<span class="rh-pt">✓ Planilha sem pontos de atenção</span>'}</div>
    <div class="rh-dt">${lidaD ? `Dados atualizados em ${dataHora(lidaD).replace(' ', ' às ')} (${haMin < 1 ? 'agora' : haMin < 60 ? 'há ' + haMin + ' min' : 'há ' + Math.round(haMin / 60) + ' h'})` : 'Aguardando a primeira leitura da planilha'}${S.ret.em ? ` · planilha alterada em ${dataHora(S.ret.em).replace(' ', ' às ')}` : ''}</div></div>
    <div class="rh-sel"><label>Período</label><select id="rsem">${[[2, '2º semestre'], [1, '1º semestre'], [0, 'Ano todo']].map(([k, l]) => `<option value="${k}" ${f.sem === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>`;
  M().innerHTML = (TELA === 'retencao' ? '' : header('Retenção 2026', 'Painel da planilha "Lista de Alunos - Retenção 2026" · atualiza sozinho a cada 10 minutos', '<a class="btn" style="text-decoration:none;color:inherit" href="?tela=retencao" target="_blank" rel="noopener">Abrir em tela cheia ↗</a>')) + hero +
  `<div class="g kp kp6" style=";margin-bottom:16px">${kpi('Alunos na lista', L.length, V ? brl(soma()) + ' por mês' : f.sem ? '' : 'dois semestres')}${kpi('Contato feito', n('feito'), pc(n('feito'), L.length) + '% da lista', 'ok')}${kpi('Aguardando retorno', n('aguardando'), V ? brl(soma('aguardando')) + ' por mês' : 'pendências de contato', 'warn')}${kpi('Risco de saída', n('risco'), V ? brl(soma('risco')) + ' por mês' : 'sinalizaram que podem sair', 'bad')}${kpi('Saíram', n('saiu'), V ? brl(soma('saiu')) + ' por mês a menos' : 'trancaram ou interromperam')}${kpi('Satisfação', media == null ? '—' : media.toFixed(1).replace('.', ','), notas.length ? `nota média · ${pc(prom, notas.length)}% deram 9 ou 10` : 'sem notas')}</div>
  <div class="g c11" style="margin-bottom:16px"><div class="pn tp tp-ok"><div class="pn-h"><h2>Situação dos contatos</h2></div><div class="pn-b" style="display:flex;gap:20px;align-items:center">${donut(Object.keys(CAT).map(k => [CAT[k][0], n(k), CAT[k][1]]), 160).replace('>alunos<', '>na lista<')}<div class="legend" style="flex-direction:column;gap:7px">${Object.keys(CAT).filter(k => n(k)).map(k => `<span><i style="background:${CAT[k][1]}"></i><b>${n(k)}</b> ${CAT[k][0]} <span style="color:var(--mute)">· ${pc(n(k), L.length)}%</span></span>`).join('')}</div></div><div class="pn-b" style="font-size:12px;color:var(--mute);padding-top:0">Agrupado a partir da coluna Status, que é texto livre na planilha.</div></div>
  <div class="pn tp tp-vi"><div class="pn-h"><h2>Satisfação (nota de 0 a 10)</h2><div class="r">${nps == null ? '' : `<span class="pill ${nps >= 75 ? 'p-ok' : nps >= 50 ? 'p-info' : 'p-warn'}">Índice ${nps}</span>`}</div></div><div class="pn-b">${barras({ 'Nota 10': notas.filter(x => x === 10).length, 'Nota 9': notas.filter(x => x >= 9 && x < 10).length, 'Nota 8': notas.filter(x => x >= 8 && x < 9).length, 'Nota 7': notas.filter(x => x >= 7 && x < 8).length, 'Até 6': detr, 'Sem nota': L.length - notas.length }, k => ({ 'Nota 10': '#0E8A5F', 'Nota 9': '#16A34A', 'Nota 8': '#F59E0B', 'Nota 7': '#F59E0B', 'Até 6': '#C0262D' }[k] || '#CBD5E1'), true)}<div style="font-size:12px;color:var(--mute);margin-top:8px">${prom} deram 9 ou 10 · ${neut} deram 7 ou 8 · ${detr} deram até 6. Índice = % de 9 e 10 menos % até 6 (de −100 a 100).</div></div></div></div>
  <div class="g c11" style="margin-bottom:16px"><div class="pn tp tp-nv"><div class="pn-h"><h2>Por professor</h2></div><div class="scroll"><table class="tb"><tr><th>Professor</th><th>Alunos</th><th>Contato feito</th><th>Nota média</th><th>Aguardando</th><th>Risco</th><th>Saíram</th></tr>${Object.entries(P).sort((a, b) => b[1].n - a[1].n).map(([p, x]) => `<tr><td style="white-space:nowrap"><b>${esc(p)}</b></td><td>${x.n}</td><td>${pc(x.feito, x.n)}%</td><td>${x.notas.length ? (x.notas.reduce((t, v) => t + v, 0) / x.notas.length).toFixed(1).replace('.', ',') : '—'}</td><td>${x.ag || '—'}</td><td class="${x.risco ? 'bad' : ''}">${x.risco || '—'}</td><td>${x.saiu || '—'}</td></tr>`).join('')}</table></div></div>
  <div class="pn tp tp-tq"><div class="pn-h"><h2>1º × 2º semestre</h2></div><table class="tb"><tr><th></th><th class="right">1º semestre</th><th class="right">2º semestre</th></tr>${[['Alunos na lista', r1.n, r2.n], ['Contato feito', r1.feito + '%', r2.feito + '%'], ['Nota média', r1.media, r2.media], ['Deram 9 ou 10', r1.prom + '%', r2.prom + '%'], ['Aguardando retorno', r1.ag, r2.ag], ['Saíram', r1.saiu, r2.saiu]].map(([l, a, b]) => `<tr><td>${l}</td><td class="right">${a}</td><td class="right"><b>${b}</b></td></tr>`).join('')}</table>
  <div class="pn-h" style="border-top:1px solid var(--line2)"><h2>Cruzamento com o Emusys</h2></div><div class="pn-b"><div style="display:flex;gap:10px;align-items:center"><div style="font-size:26px;font-weight:750">${fora.length}</div><div style="color:var(--soft)">alunos ativos no Emusys não estão na lista do 2º semestre</div><button class="btn sm" id="verFora" style="margin-left:auto">Ver lista</button></div></div></div></div>
  <div class="pn tp tp-bl"><div class="tabs" style="margin:0 12px">${LISTAS.map(([k, l, arr]) => `<button data-li="${k}" class="${f.lista === k ? 'on' : ''}">${l}<span class="c">${arr ? arr.length : fora.length}</span></button>`).join('')}</div><div class="filters"><input class="fi s" id="rq" placeholder="Buscar aluno, curso ou professor" value="${esc(f.q)}"><span class="src" style="margin-left:auto">Clique num aluno para ver o comentário completo</span></div><div class="scroll">${tabela}</div></div>
  <div class="pn tp tp-am" id="pontos" style="margin-top:16px;scroll-margin-top:72px"><div class="pn-h"><h2>Pontos de atenção na planilha</h2><div class="r">${PT.length ? ['Erro', 'Atenção', 'Padronização'].filter(cnt).map(k => `<button class="pill ${NIV[k]}" data-pt="${f.pt === k ? '' : k}" style="border:0;cursor:pointer;${f.pt && f.pt !== k ? 'opacity:.45' : ''}">${cnt(k)} ${k === 'Erro' ? (cnt(k) === 1 ? 'erro' : 'erros') : k === 'Atenção' ? 'de atenção' : 'de padronização'}</button>`).join('') : '<span class="pill p-ok">Nada fora do padrão</span>'}</div></div>
  <div class="pn-b" style="font-size:12px;color:var(--mute);padding-top:0">Preenchimentos que parecem ter erro ou fogem do padrão, com a aba, a linha e a coluna para corrigir na planilha. Nada é alterado no arquivo: corrigido lá, some daqui em até 10 minutos.${f.sem ? ' Mostrando só o semestre selecionado.' : ''}</div>
  ${PT.length ? `<div class="scroll"><table class="tb"><tr><th>Nível</th><th>Aba</th><th>Linha</th><th>Coluna</th><th>Aluno</th><th>O que foi encontrado</th><th>Como corrigir</th></tr>${ptVis.map(p => `<tr class="cl" data-rt="${esc(p.id)}"><td><span class="pill ${NIV[p.nivel]}">${p.nivel}</span></td><td style="white-space:nowrap">${esc(p.aba)}</td><td><b>${p.linha}</b></td><td style="white-space:nowrap">${esc(p.coluna)}</td><td style="white-space:nowrap">${esc(p.nome)}</td><td style="min-width:240px">${esc(p.problema)}</td><td style="min-width:220px;color:var(--soft)">${esc(p.sugestao)}</td></tr>`).join('')}</table></div>` : ''}</div>`;
  M().querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { f.pt = b.dataset.pt; render(); setTimeout(() => $('#pontos').scrollIntoView({ block: 'start' })); });
  const lp = $('#irPontos'); if (lp) lp.onclick = e => { e.preventDefault(); $('#pontos').scrollIntoView({ behavior: 'smooth' }); };
  $('#rsem').onchange = e => { f.sem = +e.target.value; render(); };
  M().querySelectorAll('[data-li]').forEach(b => b.onclick = () => { f.lista = b.dataset.li; render(); });
  $('#verFora').onclick = () => { f.lista = 'fora'; render(); setTimeout(() => $('#rq').scrollIntoView({ behavior: 'smooth' })); };
  const rq = $('#rq'); rq.oninput = () => { f.q = rq.value; const p = rq.selectionStart; render(); setTimeout(() => { const x = $('#rq'); x.focus(); x.setSelectionRange(p, p); }); };
  M().querySelectorAll('[data-rt]').forEach(r => r.onclick = () => gavetaRetencao(r.dataset.rt));
  M().querySelectorAll('[data-al]').forEach(r => r.onclick = () => gavetaAluno(r.dataset.al));
}
function gavetaRetencao(id) {
  const l = (S.ret.linhas || []).find(x => x.id === id); if (!l) return; const V = S.retValores; const DR = $('#drawer');
  const campo = (t, v) => v ? `<span class="fl">${t}</span><div style="white-space:pre-wrap">${esc(v)}</div>` : '';
  DR.innerHTML = `<div class="dh"><div style="flex:1"><div style="font-size:11.5px;color:var(--mute);font-weight:700;text-transform:uppercase;letter-spacing:.05em">${l.sem}º semestre · planilha de retenção</div><h2>${esc(l.nome)}</h2><div style="margin-top:6px"><span class="pill" style="background:${CAT[l.categoria][1]}22;color:${CAT[l.categoria][1]}">${CAT[l.categoria][0]}</span></div></div><button class="ibtn" id="dx">✕</button></div>
  <div class="db"><div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 14px"><div><span class="fl">Idade</span>${l.idade == null ? '—' : l.idade + ' anos'}</div><div><span class="fl">Matrícula</span>${esc(l.matricula || '—')}</div><div><span class="fl">Curso</span>${esc(l.cursos.join(', '))}</div><div><span class="fl">Professor</span>${esc(l.professores.join(', '))}</div><div><span class="fl">Horário</span>${esc(l.horario || '—')}</div><div><span class="fl">Presença</span>${l.presenca == null ? '—' : l.presenca + '%'}</div><div><span class="fl">Nota</span>${l.nota == null ? '—' : String(l.nota).replace('.', ',')}</div>${V ? `<div><span class="fl">Mensalidade</span>${brl(V[l.id])}</div>` : ''}</div>
  ${campo('Status na planilha', l.status)}${campo('Último contato', l.ultimoContato)}${campo('Comentário (Situação)', l.situacao)}${campo('Retorno da escola', l.retorno)}
  <div class="proto" style="margin-top:18px">Somente leitura: para alterar, edite a planilha da Secretaria no OneDrive. O sistema atualiza em até 10 minutos.</div></div><div class="df"><button class="btn" id="dc">Fechar</button></div>`;
  DR.classList.add('open'); $('#scrim').classList.add('open'); $('#dx').onclick = fecharGaveta; $('#dc').onclick = fecharGaveta;
}

/* ---------- Registro de ações ---------- */
async function auditoria() {
  carregando(); try { await carregarAudit(); } catch (e) { return erro(e); }
  const f = S.af, q = norm(f.q);
  const pessoas = [...new Map(S.audit.filter(a => a.por !== 'sistema').map(a => [a.por, a.porNome || a.por])).entries()];
  const l = S.audit.filter(a => (f.sync || a.por !== 'sistema') && (!f.u || a.por === f.u) && (!f.m || a.modulo === f.m) && (!q || norm([a.acao, a.item, a.de, a.para, a.porNome].join(' ')).includes(q)));
  M().innerHTML = header('Registro de ações', 'Quem fez o quê, quando, como era e como ficou. Gravado com o horário do servidor; ninguém edita nem apaga.', `<button class="btn" id="recarregar">↻ Atualizar</button>`) +
    `<div class="pn"><div class="filters"><input class="fi s" id="aq" placeholder="Buscar no registro" value="${esc(f.q)}"><select class="fi" id="au"><option value="">Todas as pessoas</option>${pessoas.map(([e, n]) => `<option value="${esc(e)}" ${f.u === e ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><select class="fi" id="am"><option value="">Todos os módulos</option>${MODS.map(([m, n]) => `<option value="${m}" ${f.m === m ? 'selected' : ''}>${n}</option>`).join('')}</select><label class="src"><input type="checkbox" id="asy" ${f.sync ? 'checked' : ''}> mostrar sincronizações automáticas</label><span class="src" style="margin-left:auto">${l.length} registro(s)</span></div>
    ${l.length ? `<div class="scroll"><table class="tb"><tr><th>Data e hora</th><th>Pessoa</th><th>Módulo</th><th>Ação</th><th>Item</th><th>Antes → depois</th></tr>${l.map(a => `<tr><td style="white-space:nowrap">${dataHora(a.em)}</td><td>${a.por === 'sistema' ? '<span class="pill np">Sistema</span>' : esc(a.porNome || a.por)}</td><td><span class="pill np">${esc(modName(a.modulo))}</span></td><td><b>${esc(a.acao)}</b></td><td>${esc(a.item)}</td><td class="diff">${a.de || a.para ? `${a.de ? `<s>${esc(a.de)}</s>` : ''}${a.de && a.para ? ' → ' : ''}${a.para ? `<b>${esc(a.para)}</b>` : ''}` : '<span style="color:var(--mute)">—</span>'}</td></tr>`).join('')}</table></div>` : '<div class="empty">Nenhum registro.</div>'}</div>`;
  const aq = $('#aq'); aq.oninput = () => { f.q = aq.value; const p = aq.selectionStart; render(); setTimeout(() => { const n = $('#aq'); n.focus(); n.setSelectionRange(p, p); }); };
  $('#au').onchange = e => { f.u = e.target.value; render(); }; $('#am').onchange = e => { f.m = e.target.value; render(); }; $('#asy').onchange = e => { f.sync = e.target.checked; render(); };
  $('#recarregar').onclick = async () => { await carregarAudit(true); render(); };
}

/* ---------- Configurações ---------- */
async function config() {
  carregando(); try { await carregarUsuarios(); } catch (e) { return erro(e); }
  const ed = canEdit('config'); const U = S.usuarios;
  M().innerHTML = header('Configurações', 'Usuários e permissões. Toda mudança fica no registro de ações.', ed ? '<button class="btn pri" id="novo">+ Adicionar usuário</button>' : '') +
    `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Usuários</h2></div><div class="scroll"><table class="tb"><tr><th>Nome</th><th>E-mail de login</th><th>Função</th><th>Perfil</th><th>Ajustes</th><th>Acesso</th></tr>${U.map(u => `<tr><td><b>${esc(u.nome)}</b></td><td>${esc(u.email)}</td><td>${esc(u.funcao || '')}</td><td>${ed ? `<select class="fi uprof" data-u="${esc(u.id)}">${Object.entries(PROF).map(([k, v]) => `<option value="${k}" ${u.perfil === k ? 'selected' : ''}>${v.n}</option>`).join('')}</select>` : esc(PROF[u.perfil].n)}</td><td>${Object.keys(u.ajustes || {}).length ? `<span class="pill p-warn">${Object.keys(u.ajustes).length} ajuste(s)</span>` : '<span style="color:var(--mute)">nenhum</span>'}</td><td>${ed ? `<button class="btn sm uat" data-u="${esc(u.id)}">${u.ativo ? 'Ativo · desativar' : 'Inativo · ativar'}</button>` : (u.ativo ? '<span class="pill p-ok">Ativo</span>' : '<span class="pill">Inativo</span>')}</td></tr>`).join('')}</table></div></div>
    <div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Permissões por módulo</h2><div class="r legend"><span><i style="background:var(--okbg);outline:1px solid var(--ok)"></i>Editar</span><span><i style="background:var(--infobg);outline:1px solid var(--info)"></i>Ver</span><span><i style="background:var(--chip)"></i>Nenhum</span><span><i style="outline:2px solid var(--warn)"></i>ajustado fora do perfil</span></div></div>
    <div class="pn-b" style="font-size:12.5px;color:var(--soft);padding-bottom:0"><b>Nenhum</b> esconde o módulo; <b>Ver</b> mostra sem permitir mudanças; <b>Editar</b> libera alterações. As regras do banco aplicam isso de verdade, não só na tela. Módulos marcados "em breve" já ficam configurados para quando entrarem.</div>
    <div class="scroll"><table class="tb"><tr><th>Módulo</th>${U.map(u => `<th style="text-align:center">${esc(u.nome.split(' ')[0])}<div style="font-weight:500;text-transform:none;letter-spacing:0">${PROF[u.perfil].n}</div></th>`).join('')}</tr>
    ${MODS.filter(x => x[0] !== 'pendencias').map(([m, l, vo]) => `<tr><td><b>${l}</b>${vo ? '<div style="font-size:11px;color:var(--mute)">só consulta</div>' : ''}</td>${U.map(u => { const v = (u.permissoes || {})[m] || 'N'; const ov = u.ajustes && u.ajustes[m]; return `<td style="text-align:center"><select class="pm ${v} ${ov ? 'ov' : ''}" data-u="${esc(u.id)}" data-m="${m}" ${ed ? '' : 'disabled'} title="${ov ? 'Ajustado. Perfil: ' + LV[PROF[u.perfil].p[m]] : 'Igual ao perfil'}">${(vo ? ['N', 'V'] : ['N', 'V', 'E']).map(o => `<option value="${o}" ${o === v ? 'selected' : ''}>${LV[o]}</option>`).join('')}</select></td>`; }).join('')}</tr>`).join('')}</table></div></div>
    <div class="pn"><div class="pn-h"><h2>Perfis de acesso</h2></div>${Object.values(PROF).map(p => `<div class="alr"><div><div class="tt">${p.n}</div><div class="dd">${p.d}</div></div></div>`).join('')}</div>`;
  if (!ed) return;
  const admins = lista => lista.filter(u => u.ativo && (u.permissoes || {}).config === 'E').length;
  const salvar = async (u, novo, acao, de, para, item) => {
    const teste = S.usuarios.map(x => x.id === u.id ? Object.assign({}, x, novo) : x);
    if (!admins(teste)) { toast('Precisa sobrar ao menos uma pessoa ativa com Configurações = Editar.'); render(); return; }
    const b = F.writeBatch(db); const me = S.user.email.toLowerCase();
    b.update(F.doc(db, 'usuarios', u.id), Object.assign({}, novo, { atualizadoPor: me, atualizadoEm: F.serverTimestamp() }));
    auditDoc(b, 'config', acao, item || u.nome, de, para);
    try { await b.commit(); Object.assign(u, novo); if (u.id === me) S.me = Object.assign(S.me, novo); S.audit = null; toast('Salvo'); render(); } catch (e) { toast('Não foi possível salvar: ' + e.message); render(); }
  };
  M().querySelectorAll('.uprof').forEach(s => s.onchange = () => { const u = U.find(x => x.id === s.dataset.u); salvar(u, { perfil: s.value, ajustes: {}, permissoes: efetivas(s.value, {}) }, 'Mudou perfil', PROF[u.perfil].n, PROF[s.value].n); });
  M().querySelectorAll('.uat').forEach(b => b.onclick = () => { const u = U.find(x => x.id === b.dataset.u); salvar(u, { ativo: !u.ativo }, u.ativo ? 'Desativou acesso' : 'Ativou acesso', u.ativo ? 'Ativo' : 'Inativo', u.ativo ? 'Inativo' : 'Ativo'); });
  M().querySelectorAll('.pm').forEach(s => s.onchange = () => { const u = U.find(x => x.id === s.dataset.u), m = s.dataset.m; const aj = Object.assign({}, u.ajustes || {}); const old = (u.permissoes || {})[m] || 'N';
    if (s.value === PROF[u.perfil].p[m]) delete aj[m]; else aj[m] = s.value;
    salvar(u, { ajustes: aj, permissoes: efetivas(u.perfil, aj) }, 'Ajustou permissão', LV[old], LV[s.value], u.nome + ' · ' + modName(m)); });
  $('#novo').onclick = gavetaNovoUsuario;
}
function gavetaNovoUsuario() {
  const DR = $('#drawer');
  DR.innerHTML = `<div class="dh"><div style="flex:1"><h2>Adicionar usuário</h2></div><button class="ibtn" id="dx">✕</button></div><div class="db">
  <label class="fl">Nome</label><input class="fin" id="nn"><label class="fl">E-mail de login</label><input class="fin" id="ne" type="email"><label class="fl">Função na escola</label><input class="fin" id="nf" placeholder="Ex.: Diretora Administrativa">
  <label class="fl">Perfil</label><select class="fin" id="np">${Object.entries(PROF).map(([k, v]) => `<option value="${k}" ${k === 'gestor' ? 'selected' : ''}>${v.n}</option>`).join('')}</select>
  <div class="proto" style="margin-top:16px;display:block">Depois de salvar aqui, crie o mesmo e-mail no Firebase em <b>Authentication › Usuários › Adicionar usuário</b>. A pessoa entra no site, clica em <b>Esqueci minha senha / primeiro acesso</b> e cria a própria senha.</div></div>
  <div class="df"><button class="btn" id="dc">Cancelar</button><button class="btn pri" id="ns">Salvar</button></div>`;
  DR.classList.add('open'); $('#scrim').classList.add('open'); $('#dx').onclick = fecharGaveta; $('#dc').onclick = fecharGaveta;
  $('#ns').onclick = async () => { const nome = $('#nn').value.trim(), email = $('#ne').value.trim().toLowerCase(), funcao = $('#nf').value.trim(), perfil = $('#np').value;
    if (!nome || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Preencha nome e um e-mail válido'); return; }
    if (S.usuarios.some(u => u.id === email)) { toast('Esse e-mail já está cadastrado'); return; }
    const me = S.user.email.toLowerCase(); const dados = { nome, email, funcao, perfil, ativo: true, ajustes: {}, permissoes: efetivas(perfil, {}) };
    const b = F.writeBatch(db); b.set(F.doc(db, 'usuarios', email), Object.assign({}, dados, { atualizadoPor: me, atualizadoEm: F.serverTimestamp() })); auditDoc(b, 'config', 'Adicionou usuário', nome + ' (' + email + ')', '', PROF[perfil].n);
    try { await b.commit(); S.usuarios.push(Object.assign({ id: email }, dados)); S.audit = null; fecharGaveta(); toast('Usuário adicionado'); render(); } catch (e) { toast('Não foi possível salvar: ' + e.message); } };
}

/* =====================================================================
   GESTÃO DE EVENTOS · Fase 1: eventos, tarefas por modelo, onde paramos e alertas
   ===================================================================== */
const FASES = ['Definição', 'Planejamento', 'Inscrições', 'Repertório e formações', 'Ensaios e produção', 'Semana do evento', 'Dia do evento', 'Pós-evento'];
const PAPEIS = [['exec', 'Direção executiva'], ['dir', 'Direção de eventos'], ['ped', 'Pedagógico'], ['adm', 'Administrativo'], ['sec', 'Secretaria']];
const PAPEIS_SUG = { exec: 'Ariel', dir: 'Jefferson Messias', ped: 'Diógenes', adm: 'Amanda Paxiega', sec: 'Ju e Isa' };
const TIPOS = { festival: 'Festival', recital: 'Recital', espetaculo: 'Espetáculo', clipe: 'Videoclipe', outro: 'Outro' };
// Tipo "Outro" (workshop, oficina, show externo): lista enxuta, com os prazos encolhidos para a antecedência escolhida
const BASICO_OUTRO = ['t01', 't02', 't03', 't12', 't13', 't16', 't20', 't33', 't36', 't37', 't42', 't44', 't46', 't47', 't48', 't49'];
const ANC = { ev: 'data do evento', abre: 'abertura das inscrições', fecha: 'fechamento das inscrições', grav: 'gravação' };
const ST_T = { aberta: 'A fazer', andamento: 'Em andamento', feita: 'Feita', na: 'Não se aplica' };
const ST_E = { planejamento: 'Planejamento', inscricoes: 'Inscrições abertas', producao: 'Produção', realizado: 'Realizado', cancelado: 'Cancelado' };
// Modelo padrão (sugestão inicial; o Administrador ajusta em Eventos › Modelo e papéis).
// a = âncora do prazo, d = dias em relação à âncora (negativo = antes), p = papel, so = só para esses tipos, f = fase
const MODELO_PADRAO = [
  ['t01', 0, 'Definir formato, sessões e público', 'ev', -150, 'dir'], ['t02', 0, 'Buscar e reservar o local (ofício, se for teatro público)', 'ev', -150, 'exec'],
  ['t03', 0, 'Orçamento previsto por categoria e meta de lucro', 'ev', -140, 'dir'], ['t04', 0, 'Simular preço: inscrição, ingresso, isentos, descontos e taxas', 'ev', -135, 'dir'],
  ['t05', 0, 'Fechar a tabela de valores da equipe', 'ev', -130, 'dir'], ['t06', 0, 'Primeira visita técnica ao local', 'ev', -120, 'dir'], ['t07', 0, 'Local confirmado por escrito', 'ev', -120, 'exec'],
  ['t08', 1, 'Reunião de alinhamento: cronograma, técnicos, comunicação e divulgação', 'ev', -110, 'dir'], ['t09', 1, 'Orçar e contratar fornecedores (luz, foto e vídeo, palco, técnico da casa)', 'ev', -100, 'dir'],
  ['t10', 1, 'Contrato ou aprovação por escrito de cada fornecedor', 'ev', -90, 'dir'], ['t11', 1, 'Plano de comunicação e régua de mensagens', 'abre', -21, 'sec'],
  ['t15', 1, 'Definir blocos de repertório, níveis e duração máxima', 'abre', -14, 'ped'], ['t12', 1, 'Circular do evento (data, local, valores, prazos, descontos, imagem)', 'abre', -10, 'sec'],
  ['t13', 1, 'Formulário de inscrição com termo de ciência', 'abre', -7, 'sec'], ['t14', 1, 'Link de ingressos para convidados', 'abre', -7, 'adm'],
  ['t16', 2, 'Abrir inscrições e enviar o comunicado inicial por perfil de aluno', 'abre', 0, 'sec'], ['t17', 2, 'Lembrete geral para quem ainda não respondeu', 'fecha', -14, 'sec'],
  ['t18', 2, 'Reforço individual para pendentes e incompletos', 'fecha', -7, 'sec'], ['t19', 2, 'Último aviso de inscrição', 'fecha', -1, 'sec'],
  ['t20', 2, 'Fechar inscrições e conferir a lista com o Emusys', 'fecha', 0, 'sec'], ['t21', 2, 'Inscrições pagas ou isentas, sem pendência', 'ev', -30, 'adm'],
  ['t22', 3, 'Escolher repertório por bloco e nível', 'fecha', 3, 'ped'], ['t23', 3, 'Formar as bandas e validar inconsistências', 'fecha', 7, 'ped'],
  ['t24', 3, 'Conferir a duração de cada sessão contra o teto', 'fecha', 9, 'ped'], ['t25', 3, 'Avisar os professores das músicas e formações', 'fecha', 10, 'ped'],
  ['t26', 3, 'Montar a grade de ensaios e lançar no Emusys', 'ev', -32, 'sec'], ['t27', 3, 'Suporte de palco: quem toca cada parte, timbres e afinações', 'ev', -30, 'ped'],
  ['t28', 4, 'Começar os ensaios, com controle de presença', 'ev', -28, 'ped'], ['t29', 4, 'Segunda visita técnica, com os fornecedores', 'ev', -25, 'dir'],
  ['t30', 4, 'Input list, mapa de palco, backline, cabos e energia', 'ev', -21, 'dir'], ['t31', 4, 'Pedir reforço de segurança (GCM)', 'ev', -21, 'exec', ['espetaculo']],
  ['t32', 4, 'Cronograma do show (roteiro e visão dos apresentadores)', 'ev', -18, 'dir'], ['t33', 4, 'Escala do dia com chegada, almoço e janta de cada pessoa', 'ev', -14, 'dir'],
  ['t34', 4, 'Materiais: pulseiras, backdrop, brindes, pilhas', 'ev', -14, 'adm'], ['t35', 4, 'Transporte de equipe e equipamento', 'ev', -10, 'adm'],
  ['t36', 4, 'Comunicado final aos alunos: chegada, figurino, o que levar', 'ev', -10, 'sec'], ['t52', 4, 'Contratar a recreação infantil', 'ev', -45, 'adm', ['festival']],
  ['t53', 4, 'Entrevistadora e backdrop do Recital', 'ev', -45, 'dir', ['recital']],
  ['t37', 5, 'Confirmar fornecedores, horários e técnicos da casa', 'ev', -3, 'dir'], ['t38', 5, 'Checklist técnico: tablets, SSD de gravação, pilhas, cena da mesa', 'ev', -2, 'dir'],
  ['t39', 5, 'Cópia offline do cronograma e QR Code para a equipe', 'ev', -2, 'dir'], ['t40', 5, 'Lembrete com o horário exato para alunos e famílias', 'ev', -2, 'sec'], ['t41', 5, 'Ensaio geral', 'ev', -1, 'ped'],
  ['t42', 6, 'Chegada da equipe e montagem de palco e luz', 'ev', 0, 'dir'], ['t43', 6, 'Passagem de som e luz antes da abertura', 'ev', 0, 'dir'],
  ['t44', 6, 'Recepção de alunos e convidados no horário', 'ev', 0, 'sec'], ['t45', 6, 'Execução e gravação do show', 'ev', 0, 'dir'], ['t46', 6, 'Desmontagem e checklist de encerramento', 'ev', 0, 'dir'],
  ['t47', 7, 'Enviar a pesquisa de satisfação', 'ev', 1, 'sec'], ['t48', 7, 'Pagar a equipe conforme a tabela', 'ev', 5, 'adm'],
  ['t49', 7, 'Lançar despesas e receitas finais no Controle Financeiro', 'ev', 7, 'dir'], ['t50', 7, 'Publicar fotos e vídeos', 'ev', 10, 'sec'], ['t51', 7, 'Comparar o resultado com a meta e registrar lições', 'ev', 15, 'dir'],
].map(([id, f, t, a, d, p, so]) => ({ id, f, t, a, d, p, so: so || null, nao: ['clipe'] })).concat([
  ['c01', 0, 'Definir música, arranjo e turma do clipe', 'grav', -75, 'ped'], ['c02', 0, 'Orçamento, meta de lucro e preço da participação', 'grav', -70, 'dir'],
  ['c03', 1, 'Fechar equipe de áudio e vídeo (contratos)', 'grav', -60, 'dir'], ['c04', 2, 'Abrir inscrições do clipe', 'abre', 0, 'sec'], ['c05', 2, 'Fechar inscrições do clipe', 'fecha', 0, 'sec'],
  ['c06', 3, 'Roteiro, locação e figurino', 'grav', -30, 'dir'], ['c07', 4, 'Começar os ensaios do clipe', 'grav', -21, 'ped'],
  ['c08', 4, 'Comunicado aos pais: data, horário, figurino e autorização de imagem', 'grav', -10, 'sec'], ['c09', 5, 'Gravação do áudio', 'grav', -3, 'dir'],
  ['c10', 6, 'Gravação do vídeo', 'grav', 0, 'dir'], ['c11', 7, 'Edição e mixagem', 'grav', 45, 'dir'], ['c12', 7, 'Aprovação final do clipe', 'ev', -30, 'dir'],
  ['c13', 7, 'Material de divulgação do lançamento', 'ev', -14, 'sec'], ['c14', 7, 'Lançamento online', 'ev', 0, 'sec'], ['c15', 7, 'Resultados e lições do clipe', 'ev', 15, 'dir'],
].map(([id, f, t, a, d, p]) => ({ id, f, t, a, d, p, so: ['clipe'], nao: null })));
// Sugestão inicial dos eventos de 2027 (datas do calendário aprovado; locais a definir)
const EVENTOS_2027 = [
  { id: 'festival-2027', nome: 'Neon Festival', tipo: 'festival', data: '2027-06-20', inscAbre: '2027-03-15', inscFecha: '2027-05-06', obs: 'Superstars + Family Time + Práticas de Banda, num dia só.' },
  { id: 'recital-2027', nome: 'Recital de Gala', tipo: 'recital', data: '2027-09-26', inscAbre: '2027-06-01', inscFecha: '2027-08-12', obs: '' },
  { id: 'espetaculo-2027', nome: 'Espetáculo Neon', tipo: 'espetaculo', data: '2027-11-28', inscAbre: '2027-06-01', inscFecha: '2027-10-14', obs: 'Sessões Kids e Teens & Adultos.' },
  { id: 'clipe-2027', nome: 'Vídeo Clipe Kids', tipo: 'clipe', data: '2027-10-08', inscAbre: '2027-03-15', inscFecha: '2027-04-15', gravacao: '', obs: 'Data = lançamento online. Gravações no 1º semestre.' },
];
const COR_EV = { festival: '#7C3AED', recital: '#0E7490', espetaculo: '#4F46E5', clipe: '#DB2777', outro: '#475569' };

/* ---------- datas ---------- */
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const deIso = s => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const somaDias = (s, n) => { const d = deIso(s); if (!d) return ''; d.setDate(d.getDate() + n); return iso(d); };
const hojeIso = () => iso(new Date());
const difDias = (a, b) => Math.round((deIso(a) - deIso(b)) / 864e5);
const ddmm = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '—';
const ddmmaa = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—';
const DSEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const dsem = s => s ? DSEM[deIso(s).getDay()] : '';
const ancoraData = (ev, a) => ({ ev: ev.data, abre: ev.inscAbre, fecha: ev.inscFecha, grav: ev.gravacao })[a] || '';
const prazoDe = (ev, a, d) => { const b = ancoraData(ev, a); return b ? somaDias(b, d) : ''; };
// Tarefas que precisam estar prontas ANTES de abrir as inscrições (dias antes da abertura, no máximo).
// Quando as inscrições abrem cedo, o prazo delas é puxado para antes da abertura.
const ANTES_ABRIR = { t01: -45, t02: -40, t03: -35, t04: -30, t05: -30, t06: -30, t07: -21, t08: -25 };
const prazoT = (ev, mid, a, d) => { const p = prazoDe(ev, a, d), lim = ANTES_ABRIR[mid]; if (!lim || !ev.inscAbre || !p) return p; const q = somaDias(ev.inscAbre, lim); return q < p ? q : p; };
const serveTipo = (m, tipo) => tipo === 'outro' ? BASICO_OUTRO.includes(m.id) : (!m.so || m.so.includes(tipo)) && (!m.nao || !m.nao.includes(tipo));
const isAdmin = () => S.me && S.me.perfil === 'admin';
const assina = o => Object.assign(o, { atualizadoPor: S.user.email.toLowerCase(), atualizadoEm: F.serverTimestamp() });
const papelNome = p => (PAPEIS.find(x => x[0] === p) || ['', p || '—'])[1];
const quem = t => t.responsavel || (S.papeis || {})[t.papel] || '';
// "É minha?": o responsável (ou quem ocupa o papel) bate com o primeiro nome de quem está logado.
// Aceita apelido: "Ju" vale para Juliana, "Isa" para Isabela ("Ju e Isa" = as duas).
const nomesDe = txt => norm(txt).split(/\s+e\s+|,|\/|\s+/).map(x => x.trim()).filter(x => x.length >= 2);
const minha = t => { const eu = norm(S.me.nome).split(/\s+/)[0]; if (!eu) return false; return nomesDe(quem(t)).some(n => n === eu || (n.length >= 2 && eu.startsWith(n) && nomesDe(quem(t)).length > 1) || (n.length >= 3 && eu.startsWith(n))); };
const aberta = t => t.status !== 'feita' && t.status !== 'na';
const atrasada = t => aberta(t) && t.data && t.data < hojeIso();

/* ---------- carga ---------- */
async function carregarEventos(forcar) {
  if (S.eventos && !forcar) return;
  if (!S._ouvEv) {
    // Escuta o banco: depois da primeira leitura, só o que muda é enviado (e conta na cota gratuita).
    const ouvir = (col, chave) => new Promise((ok, falha) => { let primeiro = true; const u = F.onSnapshot(F.collection(db, col), snap => { S[chave] = snap.docs.map(d => Object.assign({ id: d.id }, d.data())); if (primeiro) { primeiro = false; ok(u); } else { montarEventos(); if (['eventos', 'tarefas', 'painelEv'].includes(S.page)) aoVivo(); } }, e => { if (primeiro) falha(e); }); });
    const [u1, u2] = await Promise.all([ouvir('eventos', '_rawE'), can('tarefas') ? ouvir('tarefas', '_rawT') : Promise.resolve(null)]);
    if (!can('tarefas')) S._rawT = [];
    S._ouvEv = [u1, u2];
  }
  if (forcar || !S.modelo) { const sc = await Promise.all(['modelo', 'papeis'].map(k => F.getDoc(F.doc(db, 'config', k)))); S.modelo = sc[0].exists() ? sc[0].data().tarefas : MODELO_PADRAO; S.papeis = sc[1].exists() ? sc[1].data().papeis : {}; }
  montarEventos();
}
function montarEventos() {
  const todosE = S._rawE || [], todasT = S._rawT || [];
  S.eventos = todosE.filter(e => !e.excluido).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  const vivos = new Set(S.eventos.map(e => e.id));
  S.tarefas = todasT.filter(t => !t.excluido && vivos.has(t.eventoId));
  S.lixeira = { eventos: todosE.filter(e => e.excluido), tarefas: todasT.filter(t => t.excluido && vivos.has(t.eventoId)), todas: todasT };
}
const tarefasDe = id => S.tarefas.filter(t => t.eventoId === id).sort((a, b) => a.f - b.f || (a.data || '9').localeCompare(b.data || '9') || (a.ordem || 0) - (b.ordem || 0));
const evDe = id => S.eventos.find(e => e.id === id);

/* ---------- monitor de alertas: tudo que pode estourar sem a gente ver ---------- */
function alertasEventos() {
  const A = [], hj = hojeIso(), add = (nivel, ev, txt, dica, ir) => A.push({ nivel, ev, txt, dica, ir });
  const ativos = S.eventos.filter(e => e.status !== 'cancelado' && e.status !== 'realizado');
  ativos.forEach(e => {
    const T = tarefasDe(e.id), atr = T.filter(atrasada);
    if (atr.length) add('Erro', e, `${atr.length} ${atr.length === 1 ? 'tarefa atrasada' : 'tarefas atrasadas'}`, 'A mais antiga: ' + atr.sort((a, b) => a.data.localeCompare(b.data))[0].titulo, 'tarefas');
    const ate = difDias(e.data, hj);
    const jan = e.tipo === 'outro' ? (e.antecedencia || 60) : 150, lim = Math.round(jan * 0.8);
    if (!e.local && ate <= jan) add(ate <= lim ? 'Erro' : 'Atenção', e, 'Local ainda não definido', `Faltam ${ate} dias. O modelo pede o local confirmado até ${ddmm(somaDias(e.data, -lim))}.`, 'dados');
    if (e.tipo === 'clipe' && !e.gravacao) add('Atenção', e, 'Data de gravação não definida', `${T.filter(t => !t.data).length} tarefas de produção estão sem prazo até a data ser marcada.`, 'dados');
    if (e.metaLucro == null && e.inscAbre && difDias(e.inscAbre, hj) <= 21) add('Atenção', e, 'Meta de lucro não registrada', `As inscrições abrem em ${ddmm(e.inscAbre)}. Registre a meta para comparar no fechamento.`, 'dados');
    [['inscAbre', 'abertura'], ['inscFecha', 'fechamento']].forEach(([k, n]) => { const d = e[k]; if (d && [0, 6].includes(deIso(d).getMonth()) && !(e.tipo === 'clipe' && k === 'inscFecha')) add('Atenção', e, `${n === 'abertura' ? 'Abertura' : 'Fechamento'} das inscrições em mês de férias (${ddmm(d)})`, 'Em férias a resposta das famílias costuma cair.', 'dados'); });
    if (e.inscAbre && e.inscFecha && e.inscFecha < e.inscAbre) add('Erro', e, 'Inscrições fecham antes de abrir', `Abre ${ddmm(e.inscAbre)}, fecha ${ddmm(e.inscFecha)}.`, 'dados');
    if (e.inscFecha && e.tipo !== 'clipe' && difDias(e.data, e.inscFecha) < 35) add('Atenção', e, 'Pouco tempo entre fechar inscrições e o evento', `${difDias(e.data, e.inscFecha)} dias para formar bandas e ensaiar (o modelo prevê 45).`, 'dados');
    const semResp = T.filter(t => aberta(t) && !quem(t)); if (semResp.length) add('Atenção', e, `${semResp.length} tarefas sem responsável`, 'Defina quem ocupa cada papel em Modelo e papéis.', 'tarefas');
  });
  // prazos fora de ordem (ex.: preço e local depois da abertura das inscrições)
  const desat = prazosDesatualizados(); if (desat.length) add('Erro', null, `${desat.length} prazos fora de ordem`, `Tarefas de definição (formato, local, preço, equipe) estão caindo depois da abertura das inscrições. ${isAdmin() ? 'Clique para corrigir.' : 'O Administrador corrige com um clique.'}`, 'corrigir');
  // choques entre eventos
  const pico = e => { const c = e.tipo === 'clipe' ? e.gravacao : e.data; return c ? [somaDias(c, -28), c] : null; };
  for (let i = 0; i < ativos.length; i++) for (let j = 0; j < ativos.length; j++) {
    if (i === j) continue; const a = ativos[i], b = ativos[j], pa = pico(a), pb = pico(b);
    if (i < j && pa && pb && pa[0] <= pb[1] && pb[0] <= pa[1]) add('Erro', a, `Reta final junto com ${b.nome}`, `Ensaios e produção de ${a.nome} (${ddmm(pa[0])} a ${ddmm(pa[1])}) e de ${b.nome} (${ddmm(pb[0])} a ${ddmm(pb[1])}) se sobrepõem: mesma equipe nos dois.`, 'linha');
    if (a.inscAbre && a.inscFecha && pb && a.inscAbre <= pb[1] && pb[0] <= a.inscFecha) add('Atenção', a, `Inscrições abertas durante a reta final de ${b.nome}`, `De ${ddmm(pb[0])} a ${ddmm(pb[1])} a Secretaria cuida das duas coisas ao mesmo tempo.`, 'linha');
  }
  // semanas carregadas por papel (soma de todos os eventos)
  const carga = {}; S.tarefas.filter(aberta).forEach(t => { if (!t.data || t.data < hj) return; const d = deIso(t.data); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const k = t.papel + '|' + iso(d); (carga[k] = carga[k] || []).push(t); });
  Object.entries(carga).filter(([k, v]) => v.length >= 7 && new Set(v.map(t => t.eventoId)).size > 1).sort().slice(0, 6).forEach(([k, v]) => { const [p, seg] = k.split('|'); add('Atenção', null, `Semana carregada para ${papelNome(p)}: ${v.length} tarefas`, `Semana de ${ddmm(seg)} a ${ddmm(somaDias(seg, 6))}, em ${new Set(v.map(t => t.eventoId)).size} eventos.`, 'semana:' + seg); });
  const vazios = PAPEIS.filter(([k]) => !(S.papeis || {})[k]); if (S.eventos.length && vazios.length) add('Atenção', null, `${vazios.length === PAPEIS.length ? 'Nenhum papel' : vazios.map(v => v[1]).join(', ')} sem pessoa definida`, 'Só o Administrador define, em Eventos › Modelo e papéis.', 'modelo');
  const ord = { Erro: 0, 'Atenção': 1 }; return A.sort((a, b) => ord[a.nivel] - ord[b.nivel]);
}

function prazosDesatualizados() { return S.tarefas.filter(t => !t.manual && t.ancora && t.modeloId && aberta(t)).map(t => [t, prazoT(evDe(t.eventoId) || {}, t.modeloId, t.ancora, t.dias)]).filter(([t, nd]) => nd && nd !== t.data); }
async function corrigirPrazos() {
  const L = prazosDesatualizados(); if (!L.length) return;
  if (!confirm(`Corrigir ${L.length} prazos?\n\nAs tarefas de definição passam a vencer antes da abertura das inscrições. Prazos ajustados à mão não mudam.`)) return;
  const b = F.writeBatch(db); L.forEach(([t, nd]) => b.update(F.doc(db, 'tarefas', t.id), assina({ data: nd })));
  new Set(L.map(([t]) => t.eventoId)).forEach(id => auditDoc(b, 'tarefas', 'Corrigiu prazos fora de ordem', (evDe(id) || {}).nome || id, '', L.filter(([t]) => t.eventoId === id).length + ' tarefas'));
  try { await b.commit(); L.forEach(([t, nd]) => t.data = nd); S.audit = null; toast(`${L.length} prazos corrigidos`); render(); } catch (e) { toast('Não foi possível corrigir: ' + e.message); }
}

/* ---------- linha do tempo do ano ---------- */
function linhaDoTempo() {
  const E = S.eventos.filter(e => e.status !== 'cancelado'); if (!E.length) return '';
  const ano = +(E[0].data || hojeIso()).slice(0, 4), ini = `${ano}-01-01`, fim = `${ano}-12-31`, tot = difDias(fim, ini) + 1;
  const W = 1000, L = 150, R = 16, x = s => L + Math.max(0, Math.min(tot, difDias(s, ini))) / tot * (W - L - R), RH = 34, H = 28 + E.length * RH + 26;
  const meses = MESES.map((m, i) => { const s = `${ano}-${pad(i + 1)}-01`; return `<line x1="${x(s)}" y1="22" x2="${x(s)}" y2="${H - 22}" stroke="var(--line)"/><text x="${x(s) + 3}" y="16" font-size="10.5" fill="var(--mute)">${m.slice(0, 3)}</text>`; }).join('');
  const rows = E.map((e, i) => { const y = 30 + i * RH, c = COR_EV[e.tipo] || '#4F46E5', ini0 = tarefasDe(e.id).map(t => t.data).filter(Boolean).sort()[0] || somaDias(e.data, e.tipo === 'outro' ? -(e.antecedencia || 60) : -150);
    const pk = e.tipo === 'clipe' ? e.gravacao : e.data; let s = `<text x="${L - 10}" y="${y + 13}" font-size="12" text-anchor="end" fill="var(--ink)" font-weight="600">${esc(e.nome)}</text>`;
    s += `<rect x="${x(ini0)}" y="${y + 3}" width="${Math.max(2, x(e.data) - x(ini0))}" height="16" rx="4" fill="${c}" opacity=".13"/>`;
    if (e.inscAbre && e.inscFecha) s += `<rect x="${x(e.inscAbre)}" y="${y + 3}" width="${Math.max(2, x(e.inscFecha) - x(e.inscAbre))}" height="16" rx="4" fill="${c}" opacity=".38"><title>Inscrições ${ddmm(e.inscAbre)} a ${ddmm(e.inscFecha)}</title></rect>`;
    if (pk) s += `<rect x="${x(somaDias(pk, -28))}" y="${y + 3}" width="${Math.max(2, x(pk) - x(somaDias(pk, -28)))}" height="16" rx="4" fill="${c}" opacity=".85"><title>Reta final ${ddmm(somaDias(pk, -28))} a ${ddmm(pk)}</title></rect>`;
    s += `<path d="M${x(e.data)} ${y - 1}l7 12l-7 12l-7-12z" fill="${c}" stroke="#fff" stroke-width="1.5"><title>${esc(e.nome)} · ${ddmmaa(e.data)}</title></path>`;
    return s; }).join('');
  const hj = hojeIso(); const today = hj >= ini && hj <= fim ? `<line x1="${x(hj)}" y1="22" x2="${x(hj)}" y2="${H - 22}" stroke="#C0262D" stroke-dasharray="3 3"/><text x="${x(hj) + 3}" y="${H - 10}" font-size="10.5" fill="#C0262D">hoje</text>` : '';
  return `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Linha do tempo ${ano}</h2><div class="r legend"><span><i style="background:#4F46E522"></i>Preparação (da primeira tarefa ao evento)</span><span><i style="background:#4F46E566"></i>Inscrições</span><span><i style="background:#4F46E5"></i>Reta final (ensaios e produção)</span><span>◆ Evento</span></div></div>
  <div class="pn-b" style="padding-top:4px"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block">${meses}${rows}${today}</svg>
  <div style="font-size:12px;color:var(--mute)">Barras escuras que se encostam em linhas diferentes mostram choques de equipe. O Videoclipe usa a data de gravação como reta final.</div></div></div>`;
}

/* ---------- tela Eventos ---------- */
const pillNivel = n => `<span class="pill ${n === 'Erro' ? 'p-bad' : 'p-warn'}">${n === 'Erro' ? 'Urgente' : 'Atenção'}</span>`;
const pillTarefa = t => atrasada(t) ? '<span class="pill p-bad">Atrasada</span>' : t.status === 'feita' ? '<span class="pill p-ok">Feita</span>' : t.status === 'na' ? '<span class="pill np">Não se aplica</span>' : t.status === 'andamento' ? '<span class="pill p-info">Em andamento</span>' : (t.data && difDias(t.data, hojeIso()) <= 7 ? '<span class="pill p-warn">Esta semana</span>' : '<span class="pill np">A fazer</span>');
async function eventos() {
  carregando(); try { await carregarEventos(); } catch (e) { return erro(e); }
  if (S.evId && evDe(S.evId)) return eventoDetalhe(evDe(S.evId));
  S.evId = null; const E = S.eventos, sub = ['visao', 'modelo', 'lixeira'].includes(S.sub) ? S.sub : 'visao';
  if (!E.length && !(sub === 'lixeira' && isAdmin())) {
    M().innerHTML = header('Eventos', 'Planejamento dos eventos, com tarefas, prazos e alertas.') + `<div class="pn empty" style="padding:40px">Nenhum evento cadastrado ainda.${isAdmin() ? `<br><br>Os 4 eventos de 2027 do calendário aprovado podem ser criados de uma vez, já com as tarefas do modelo e os prazos calculados.<br><br><button class="btn pri" id="semear">Criar os eventos de 2027</button> <button class="btn" id="novoEv">+ Novo evento</button>${S.lixeira.eventos.length ? ' <button class="btn" id="verLix">Ver Lixeira</button>' : ''}` : '<br>Peça ao Administrador para criar os eventos de 2027.'}</div>`;
    if ($('#semear')) { $('#semear').onclick = semearEventos; $('#novoEv').onclick = gavetaNovoEvento; if ($('#verLix')) $('#verLix').onclick = () => { S.sub = 'lixeira'; render(); }; } return;
  }
  const AL = alertasEventos(), adm = isAdmin();
  const tabs = `<div class="tabs">${[['visao', 'Visão geral'], ['modelo', 'Modelo e papéis']].concat(adm ? [['lixeira', `Lixeira${S.lixeira.eventos.length + S.lixeira.tarefas.length ? ` <span class="c">${S.lixeira.eventos.length + S.lixeira.tarefas.length}</span>` : ''}`]] : []).map(([k, l]) => `<button class="${sub === k ? 'on' : ''}" data-sub="${k}">${l}</button>`).join('')}</div>`;
  if (sub === 'lixeira' && adm) { M().innerHTML = header('Eventos', 'Nada some de verdade: o que foi excluído fica aqui e volta com um clique.') + tabs + lixeiraHtml(); ligarLixeira(); ligarTabs(); return; }
  if (sub === 'modelo') { M().innerHTML = header('Eventos', 'Modelo de tarefas e papéis. Só o Administrador altera.') + tabs + modeloPapeisHtml(adm); ligarModelo(adm); ligarTabs(); return; }
  const cards = E.map(e => { const T = tarefasDe(e.id), f = T.filter(t => !aberta(t)).length, atr = T.filter(atrasada).length, prox = T.filter(t => aberta(t) && t.data).sort((a, b) => a.data.localeCompare(b.data))[0], ate = difDias(e.data, hojeIso());
    return `<div class="pn evc cl" data-ev="${e.id}" style="--c:${COR_EV[e.tipo]}"><div class="pn-b"><div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div><div style="font-size:11.5px;color:var(--mute);text-transform:uppercase;letter-spacing:.08em;font-weight:650">${TIPOS[e.tipo] || ''} · ${ST_E[e.status] || 'Planejamento'}</div><div style="font-size:17px;font-weight:750;margin-top:2px">${esc(e.nome)}</div></div><div style="text-align:right"><div style="font-size:22px;font-weight:750;line-height:1">${ate >= 0 ? ate : '—'}</div><div style="font-size:11px;color:var(--mute)">${ate >= 0 ? 'dias' : 'realizado'}</div></div></div>
    <div style="font-size:13px;margin-top:8px">${ddmmaa(e.data)} (${dsem(e.data)}) · ${e.local ? esc(e.local) : '<b style="color:var(--bad)">Local a definir</b>'}</div>
    <div class="bar" style="margin:12px 0 6px"><i style="width:${T.length ? Math.round(100 * f / T.length) : 0}%;background:${COR_EV[e.tipo]}"></i></div>
    <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--soft)"><span>${f} de ${T.length} tarefas</span>${atr ? `<b style="color:var(--bad)">${atr} atrasada${atr > 1 ? 's' : ''}</b>` : '<span>em dia</span>'}</div>
    ${prox ? `<div style="font-size:12px;margin-top:10px;padding-top:10px;border-top:1px solid var(--line)"><span style="color:var(--mute)">Próxima:</span> ${esc(prox.titulo)} <b>· ${ddmm(prox.data)}</b></div>` : ''}</div></div>`; }).join('');
  const futuros = E.filter(e => e.data >= hojeIso()), semLocal = futuros.filter(e => !e.local).length, feitasT = S.tarefas.filter(t => !aberta(t)).length;
  M().innerHTML = header('Eventos', `${E.length} eventos · ${S.tarefas.length} tarefas · prazos calculados a partir do modelo`, `<button class="btn" id="irTar">Ver tarefas</button>${adm ? ' <button class="btn pri" id="novoEv">+ Novo evento</button>' : ''}`) + tabs +
    `<div class="g kp4" style="margin-bottom:16px"><div class="pn kpi"><div class="l">Próximo evento</div><div class="n" style="font-size:20px">${esc((E.find(e => e.data >= hojeIso()) || {}).nome || '—')}</div><div class="d">${(E.find(e => e.data >= hojeIso()) || {}).data ? 'em ' + difDias(E.find(e => e.data >= hojeIso()).data, hojeIso()) + ' dias' : ''}</div></div>
    <div class="pn kpi"><div class="l">Alertas</div><div class="n ${AL.some(a => a.nivel === 'Erro') ? 'bad' : AL.length ? 'warn' : ''}">${AL.length}</div><div class="d">${AL.filter(a => a.nivel === 'Erro').length} urgentes</div></div>
    <div class="pn kpi"><div class="l">Locais a definir</div><div class="n ${semLocal ? 'warn' : ''}">${semLocal}</div><div class="d">de ${futuros.length} eventos pela frente</div></div>
    <div class="pn kpi"><div class="l">Tarefas concluídas</div><div class="n">${feitasT}</div><div class="d">de ${S.tarefas.length} em todos os eventos</div></div></div>
    <div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Central de alertas</h2><div class="r" style="font-size:12px;color:var(--mute)">Atualiza sozinha: prazos, locais, choques entre eventos e semanas carregadas</div></div>
    ${AL.length ? `<div class="scroll"><table class="tb">${AL.map((a, i) => `<tr class="cl" data-al="${i}"><td style="width:92px">${pillNivel(a.nivel)}</td><td style="white-space:nowrap;color:var(--soft)">${a.ev ? esc(a.ev.nome) : 'Todos os eventos'}</td><td><b>${esc(a.txt)}</b><div style="font-size:12px;color:var(--soft);margin-top:2px">${esc(a.dica)}</div></td></tr>`).join('')}</table></div>` : '<div class="pn-b"><span class="pill p-ok">Nada fora do previsto</span></div>'}</div>
    <div class="g evg" style="margin-bottom:16px">${cards}</div>${linhaDoTempo()}`;
  ligarTabs();
  M().querySelectorAll('[data-ev]').forEach(c => c.onclick = () => { S.evId = c.dataset.ev; S.evSub = 'tarefas'; render(); window.scrollTo(0, 0); });
  M().querySelectorAll('[data-al]').forEach(r => r.onclick = () => { const a = AL[+r.dataset.al];
    if (a.ir === 'modelo') { S.sub = 'modelo'; return render(); }
    if (a.ir === 'corrigir') { if (isAdmin()) corrigirPrazos(); return; }
    if (a.ir && a.ir.startsWith('semana:')) { S.page = 'tarefas'; S.tf = Object.assign(S.tf || {}, { periodo: 'semana:' + a.ir.slice(7) }); return render(); }
    if (a.ev) { S.evId = a.ev.id; S.evSub = a.ir === 'dados' ? 'dados' : 'tarefas'; render(); window.scrollTo(0, 0); } });
  $('#irTar').onclick = () => { S.page = 'tarefas'; render(); }; if ($('#novoEv')) $('#novoEv').onclick = gavetaNovoEvento;
}
function ligarTabs() { M().querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { S.sub = b.dataset.sub; render(); }); }

/* ---------- criar os eventos de 2027 (Administrador, uma vez) ---------- */
async function semearEventos() {
  if (!confirm('Criar os 4 eventos de 2027 com as tarefas do modelo? Isso grava no sistema e fica no registro de ações.')) return;
  const b = F.writeBatch(db); let n = 0;
  b.set(F.doc(db, 'config', 'modelo'), assina({ tarefas: MODELO_PADRAO }));
  b.set(F.doc(db, 'config', 'papeis'), assina({ papeis: PAPEIS_SUG }));
  EVENTOS_2027.forEach(e => { const ev = Object.assign({ status: 'planejamento', local: '', metaLucro: null, gravacao: e.gravacao || '' }, e); delete ev.id;
    b.set(F.doc(db, 'eventos', e.id), assina(Object.assign({}, ev)));
    MODELO_PADRAO.filter(m => serveTipo(m, e.tipo)).forEach((m, i) => { n++; b.set(F.doc(db, 'tarefas', e.id + '-' + m.id), assina({ eventoId: e.id, modeloId: m.id, f: m.f, titulo: m.t, ancora: m.a, dias: m.d, papel: m.p, data: prazoT(ev, m.id, m.a, m.d), status: 'aberta', manual: false, responsavel: '', nota: '', ordem: i })); });
    auditDoc(b, 'eventos', 'Criou evento', e.nome, '', `${MODELO_PADRAO.filter(m => serveTipo(m, e.tipo)).length} tarefas`); });
  auditDoc(b, 'config', 'Definiu modelo e papéis', 'Eventos', '', 'Sugestão inicial');
  try { await b.commit(); S.eventos = null; S.modelo = null; S.audit = null; toast(`4 eventos e ${n} tarefas criados`); render(); } catch (e) { toast('Não foi possível criar: ' + e.message); }
}

/* ---------- página do evento ---------- */
async function eventoDetalhe(e) {
  const sub = S.evSub || 'tarefas', T = tarefasDe(e.id), edT = canEdit('tarefas'), edE = canEdit('eventos'), adm = isAdmin();
  const f = T.filter(t => !aberta(t)).length, atr = T.filter(atrasada).length, ate = difDias(e.data, hojeIso());
  const AL = alertasEventos().filter(a => a.ev && a.ev.id === e.id);
  const hero = `<div class="rhero" style="margin-bottom:16px"><div class="rh-tx"><div class="rh-eb">${TIPOS[e.tipo] || 'Evento'} · ${ST_E[e.status] || 'Planejamento'}</div><h1>${esc(e.nome)}</h1>
    <div class="rh-ln">${ddmmaa(e.data)} (${dsem(e.data)}) · ${e.local ? esc(e.local) : '<span class="rh-pill bad">Local a definir</span>'} · <span class="rh-pill ${atr ? 'bad' : 'ok'}">${atr ? atr + ' atrasada' + (atr > 1 ? 's' : '') : 'Tarefas em dia'}</span>${AL.length ? ` <span class="rh-pt">⚠ ${AL.length} alerta${AL.length > 1 ? 's' : ''}</span>` : ''}</div>
    <div class="rh-dt">Inscrições ${ddmm(e.inscAbre)} a ${ddmm(e.inscFecha)}${e.tipo === 'clipe' ? ' · gravação ' + (e.gravacao ? ddmm(e.gravacao) : 'a definir') : ''} · ${f} de ${T.length} tarefas concluídas</div></div>
    <div style="text-align:center;padding:0 10px"><div style="font-size:40px;font-weight:800;line-height:1">${ate >= 0 ? ate : '✓'}</div><div style="font-size:12px;color:#A9ADD6">${ate >= 0 ? 'dias para o evento' : 'realizado'}</div></div></div>`;
  const tabs = `<div class="tabs">${[['tarefas', 'Tarefas'], ['diario', 'Onde paramos'], ['dados', 'Dados do evento']].map(([k, l]) => `<button class="${sub === k ? 'on' : ''}" data-es="${k}">${l}</button>`).join('')}</div>`;
  let corpo = '';
  if (sub === 'tarefas') {
    const tf = S.etf || 'abertas'; const filtro = t => tf === 'todas' || (tf === 'abertas' ? aberta(t) : tf === 'atrasadas' ? atrasada(t) : !aberta(t));
    corpo = `<div class="pn"><div class="pn-h"><h2>Tarefas por fase</h2><div class="r"><div class="seg">${[['abertas', 'Abertas'], ['atrasadas', 'Atrasadas'], ['feitas', 'Feitas'], ['todas', 'Todas']].map(([k, l]) => `<button data-etf="${k}" class="${tf === k ? 'on' : ''}">${l}</button>`).join('')}</div>${edT ? '<button class="btn pri sm" id="novaT">+ Tarefa</button>' : ''}</div></div>
    ${FASES.map((fn, i) => { const L = T.filter(t => t.f === i && filtro(t)); if (!L.length) return ''; return `<div class="fase-h">${i} · ${fn}<span>${T.filter(t => t.f === i && !aberta(t)).length}/${T.filter(t => t.f === i).length}</span></div><table class="tb">${L.map(t => linhaTarefa(t, edT, false)).join('')}</table>`; }).join('') || '<div class="pn-b empty">Nenhuma tarefa neste filtro.</div>'}</div>`;
  } else if (sub === 'diario') {
    corpo = `<div class="pn"><div class="pn-h"><h2>Onde paramos</h2><div class="r" style="font-size:12px;color:var(--mute)">Registro curto de cada passo, para qualquer pessoa continuar de onde parou</div></div>
    ${(edT || edE) ? `<div class="pn-b"><textarea class="fin" id="dtx" rows="3" placeholder="Ex.: Liguei para o teatro; retornam até sexta com a disponibilidade de 20/06."></textarea><div style="text-align:right;margin-top:8px"><button class="btn pri" id="dsv">Registrar</button></div></div>` : ''}
    <div id="dlist" class="pn-b" style="padding-top:0">Carregando…</div></div>`;
  } else {
    const camposAdm = adm ? '' : 'disabled';
    corpo = `<div class="pn"><div class="pn-h"><h2>Dados do evento</h2><div class="r" style="font-size:12px;color:var(--mute)">${adm ? 'Mudar uma data recalcula os prazos das tarefas que não foram ajustadas à mão.' : 'Datas: só o Administrador altera.'}</div></div><div class="pn-b">
    <div class="g c11" style="gap:4px 18px"><div><label class="fl">Nome</label><input class="fin" id="enome" value="${esc(e.nome)}" ${camposAdm}></div><div><label class="fl">Status</label><select class="fin" id="est" ${edE ? '' : 'disabled'}>${Object.entries(ST_E).map(([k, v]) => `<option value="${k}" ${(e.status || 'planejamento') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <div><label class="fl">${e.tipo === 'clipe' ? 'Lançamento' : 'Data do evento'}</label><input class="fin" type="date" id="edata" value="${e.data || ''}" ${camposAdm}></div><div><label class="fl">Local</label><input class="fin" id="eloc" value="${esc(e.local || '')}" placeholder="A definir" ${edE ? '' : 'disabled'}></div>
    <div><label class="fl">Inscrições abrem</label><input class="fin" type="date" id="eab" value="${e.inscAbre || ''}" ${camposAdm}></div><div><label class="fl">Inscrições fecham</label><input class="fin" type="date" id="efe" value="${e.inscFecha || ''}" ${camposAdm}></div>
    ${e.tipo === 'clipe' ? `<div><label class="fl">Gravação</label><input class="fin" type="date" id="egr" value="${e.gravacao || ''}" ${camposAdm}></div>` : ''}<div><label class="fl">Meta de lucro (R$)</label><input class="fin" id="emeta" inputmode="decimal" value="${e.metaLucro == null ? '' : e.metaLucro}" placeholder="Não registrada" ${edE ? '' : 'disabled'}></div></div>
    <label class="fl">Observações</label><textarea class="fin" id="eobs" rows="3" ${edE ? '' : 'disabled'}>${esc(e.obs || '')}</textarea>
    ${edE ? `<div style="display:flex;justify-content:space-between;margin-top:12px">${adm ? '<button class="btn" id="exEv" style="color:var(--bad)">Excluir evento</button>' : '<span></span>'}<button class="btn pri" id="esv">Salvar</button></div>` : ''}</div></div>`;
  }
  M().innerHTML = `<div class="ph"><div><button class="btn sm" id="voltarEv">‹ Eventos</button></div><div class="act"></div></div>` + hero + tabs + corpo;
  $('#voltarEv').onclick = () => { S.evId = null; render(); };
  M().querySelectorAll('[data-es]').forEach(b => b.onclick = () => { S.evSub = b.dataset.es; render(); });
  if (sub === 'tarefas') { M().querySelectorAll('[data-etf]').forEach(b => b.onclick = () => { S.etf = b.dataset.etf; render(); }); ligarTarefas(); if ($('#novaT')) $('#novaT').onclick = () => gavetaTarefa(null, e.id); }
  if (sub === 'diario') carregarDiario(e);
  if (sub === 'dados' && edE) { $('#esv').onclick = () => salvarEvento(e); if ($('#exEv')) $('#exEv').onclick = () => excluirEvento(e); }
}
function linhaTarefa(t, edT, mostraEv) {
  const e = evDe(t.eventoId) || {}; const ok = !aberta(t);
  return `<tr class="${atrasada(t) ? 'tr-atr' : ''}"><td style="width:34px">${edT ? `<input type="checkbox" class="tck" data-t="${t.id}" ${t.status === 'feita' ? 'checked' : ''} ${t.status === 'na' ? 'disabled' : ''} title="Marcar como feita">` : ''}</td>
  <td class="cl" data-td="${t.id}"><div style="${ok ? 'text-decoration:line-through;color:var(--mute)' : 'font-weight:550'}">${esc(t.titulo)}</div>${mostraEv ? `<div style="font-size:11.5px;color:var(--mute)"><i class="evdot" style="background:${COR_EV[e.tipo]}"></i>${esc(e.nome || '')} · ${FASES[t.f]}</div>` : ''}${t.nota ? `<div style="font-size:12px;color:var(--soft);margin-top:2px">${esc(t.nota)}</div>` : ''}</td>
  <td style="white-space:nowrap;width:110px"><b>${t.data ? ddmm(t.data) : '—'}</b> <span style="color:var(--mute);font-size:12px">${t.data ? dsem(t.data) : 'sem data'}</span>${t.manual ? ' <span title="Prazo ajustado à mão" style="color:var(--mute)">✎</span>' : ''}</td>
  <td style="white-space:nowrap;width:180px"><div>${esc(quem(t) || '—')}</div><div style="font-size:11.5px;color:var(--mute)">${papelNome(t.papel)}</div></td><td style="width:120px">${pillTarefa(t)}</td></tr>`;
}
function ligarTarefas() {
  M().querySelectorAll('.tck').forEach(c => c.onclick = async ev => { ev.stopPropagation(); const t = S.tarefas.find(x => x.id === c.dataset.t); await salvarTarefa(t, { status: c.checked ? 'feita' : 'aberta' }, c.checked ? 'Concluiu tarefa' : 'Reabriu tarefa'); });
  M().querySelectorAll('[data-td]').forEach(r => r.onclick = () => gavetaTarefa(S.tarefas.find(x => x.id === r.dataset.td)));
}
async function salvarTarefa(t, novo, acao) {
  const me = S.user.email.toLowerCase(), b = F.writeBatch(db), de = ST_T[t.status], ev = evDe(t.eventoId);
  if (novo.status === 'feita') { novo.feitaEm = F.serverTimestamp(); novo.feitaPor = me; }
  b.update(F.doc(db, 'tarefas', t.id), assina(Object.assign({}, novo)));
  auditDoc(b, 'tarefas', acao, `${ev ? ev.nome + ' · ' : ''}${t.titulo}`, novo.status ? de : '', novo.status ? ST_T[novo.status] : '');
  try { await b.commit(); Object.assign(t, novo, novo.status === 'feita' ? { feitaEm: new Date() } : {}); S.audit = null; toast('Salvo'); render(); } catch (e) { toast('Não foi possível salvar: ' + e.message); render(); }
}
function gavetaTarefa(t, evId) {
  const novo = !t, e = evDe(novo ? evId : t.eventoId), adm = isAdmin(), edT = canEdit('tarefas'), DR = $('#drawer');
  t = t || { f: 0, titulo: '', data: '', papel: 'dir', status: 'aberta', nota: '', responsavel: '' };
  const podeData = adm || novo;
  DR.innerHTML = `<div class="dh"><div style="flex:1"><h2>${novo ? 'Nova tarefa' : esc(t.titulo)}</h2><div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><span class="pill np"><i class="evdot" style="background:${COR_EV[e.tipo]}"></i>${esc(e.nome)}</span>${novo ? '' : pillTarefa(t)}</div></div><button class="ibtn" id="dx">✕</button></div><div class="db">
  ${novo || adm ? `<label class="fl">Tarefa</label><input class="fin" id="tt" value="${esc(t.titulo)}">` : ''}
  <div class="g c11" style="gap:4px 14px"><div><label class="fl">Fase</label><select class="fin" id="tf" ${novo || adm ? '' : 'disabled'}>${FASES.map((n, i) => `<option value="${i}" ${t.f === i ? 'selected' : ''}>${i} · ${n}</option>`).join('')}</select></div>
  <div><label class="fl">Prazo</label><input class="fin" type="date" id="tdt" value="${t.data || ''}" ${podeData ? '' : 'disabled'}></div>
  <div><label class="fl">Papel</label><select class="fin" id="tp" ${novo || adm ? '' : 'disabled'}>${PAPEIS.map(([k, l]) => `<option value="${k}" ${t.papel === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  <div><label class="fl">Responsável</label><input class="fin" id="tr" value="${esc(t.responsavel || '')}" placeholder="${esc((S.papeis || {})[t.papel] || 'Pelo papel')}" ${novo || adm ? '' : 'disabled'}></div></div>
  <label class="fl">Situação</label><select class="fin" id="ts" ${edT ? '' : 'disabled'}>${Object.entries(ST_T).map(([k, v]) => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
  <label class="fl">Anotação</label><textarea class="fin" id="tn" rows="3" ${edT ? '' : 'disabled'} placeholder="Ex.: aguardando retorno do fornecedor">${esc(t.nota || '')}</textarea>
  ${!novo && t.ancora ? `<div class="proto" style="margin-top:14px;display:block">Prazo do modelo: ${t.dias >= 0 ? t.dias + ' dias depois' : -t.dias + ' dias antes'} da ${ANC[t.ancora]}.${t.manual ? ' <b>Ajustado à mão</b>: não muda se a data do evento mudar.' : ''}${adm ? '' : ' Só o Administrador altera prazo, papel e responsável.'}</div>` : ''}
  ${!novo && t.feitaPor ? `<div style="font-size:12px;color:var(--mute);margin-top:10px">Concluída por ${esc(t.feitaPor)}${t.feitaEm ? ' em ' + dataHora(t.feitaEm) : ''}</div>` : ''}</div>
  <div class="df">${!novo && adm ? '<button class="btn" id="tex" style="color:var(--bad);margin-right:auto">Excluir</button>' : ''}<button class="btn" id="dc">Fechar</button>${edT ? '<button class="btn pri" id="tsv">Salvar</button>' : ''}</div>`;
  DR.classList.add('open'); $('#scrim').classList.add('open'); $('#dx').onclick = fecharGaveta; $('#dc').onclick = fecharGaveta;
  if ($('#tex')) $('#tex').onclick = () => excluirTarefa(t);
  if (!edT) return;
  $('#tsv').onclick = async () => {
    const d = { status: $('#ts').value, nota: $('#tn').value.trim() };
    if (novo || adm) Object.assign(d, { titulo: $('#tt').value.trim(), f: +$('#tf').value, papel: $('#tp').value, responsavel: $('#tr').value.trim() });
    if (podeData) d.data = $('#tdt').value;
    if (novo) { if (!d.titulo) { toast('Escreva a tarefa'); return; }
      const nova = assina(Object.assign({ eventoId: e.id, modeloId: '', ancora: '', dias: null, manual: true, ordem: 999 }, d)); const ref = F.doc(F.collection(db, 'tarefas')); const b = F.writeBatch(db); b.set(ref, nova); auditDoc(b, 'tarefas', 'Criou tarefa', e.nome + ' · ' + d.titulo, '', d.data ? ddmmaa(d.data) : 'sem prazo');
      try { await b.commit(); S.tarefas.push(Object.assign({ id: ref.id }, nova)); fecharGaveta(); S.audit = null; toast('Tarefa criada'); render(); } catch (x) { toast('Não foi possível salvar: ' + x.message); } return; }
    const mud = {}; Object.keys(d).forEach(k => { if ((t[k] == null ? '' : t[k]) !== d[k]) mud[k] = d[k]; });
    if (!Object.keys(mud).length) { fecharGaveta(); return; }
    if ('data' in mud) mud.manual = true;
    const acao = 'data' in mud ? 'Mudou prazo' : 'status' in mud ? (mud.status === 'feita' ? 'Concluiu tarefa' : 'Mudou situação') : 'Editou tarefa';
    fecharGaveta(); await salvarTarefa(t, mud, acao);
  };
}
async function salvarEvento(e) {
  const adm = isAdmin(), num = v => { const n = parseFloat(String(v).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : null; };
  const d = { status: $('#est').value, local: $('#eloc').value.trim(), metaLucro: $('#emeta').value.trim() === '' ? null : num($('#emeta').value), obs: $('#eobs').value.trim() };
  if (adm) Object.assign(d, { nome: $('#enome').value.trim() || e.nome, data: $('#edata').value, inscAbre: $('#eab').value, inscFecha: $('#efe').value }, e.tipo === 'clipe' ? { gravacao: $('#egr').value } : {});
  const mud = {}; Object.keys(d).forEach(k => { if ((e[k] == null ? '' : e[k]) !== (d[k] == null ? '' : d[k])) mud[k] = d[k]; });
  if (!Object.keys(mud).length) { toast('Nada mudou'); return; }
  const datasMudaram = ['data', 'inscAbre', 'inscFecha', 'gravacao'].some(k => k in mud), novoEv = Object.assign({}, e, mud);
  const recalc = datasMudaram ? tarefasDe(e.id).filter(t => !t.manual && t.ancora).map(t => [t, prazoT(novoEv, t.modeloId, t.ancora, t.dias)]).filter(([t, nd]) => nd !== t.data) : [];
  if (recalc.length && !confirm(`${recalc.length} prazos de tarefas vão ser recalculados pela nova data. Continuar?`)) return;
  const b = F.writeBatch(db); b.update(F.doc(db, 'eventos', e.id), assina(Object.assign({}, mud)));
  const nomes = { status: 'Status', local: 'Local', metaLucro: 'Meta de lucro', obs: 'Observações', nome: 'Nome', data: 'Data', inscAbre: 'Abertura das inscrições', inscFecha: 'Fechamento das inscrições', gravacao: 'Gravação' };
  Object.keys(mud).forEach(k => auditDoc(b, 'eventos', 'Alterou ' + nomes[k].toLowerCase(), e.nome, k === 'status' ? ST_E[e[k]] || e[k] : /data|insc|grav/i.test(k) ? ddmmaa(e[k]) : e[k], k === 'status' ? ST_E[mud[k]] : /data|insc|grav/i.test(k) ? ddmmaa(mud[k]) : mud[k]));
  recalc.forEach(([t, nd]) => b.update(F.doc(db, 'tarefas', t.id), assina({ data: nd })));
  if (recalc.length) auditDoc(b, 'tarefas', 'Recalculou prazos', e.nome, '', recalc.length + ' tarefas');
  try { await b.commit(); Object.assign(e, mud); recalc.forEach(([t, nd]) => t.data = nd); S.audit = null; toast(recalc.length ? `Salvo · ${recalc.length} prazos recalculados` : 'Salvo'); render(); } catch (x) { toast('Não foi possível salvar: ' + x.message); }
}
async function carregarDiario(e) {
  let L = []; try { const s = await F.getDocs(F.collection(db, 'diario')); L = s.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(x => x.eventoId === e.id).sort((a, b) => toD(b.em) - toD(a.em)); } catch (x) { $('#dlist').innerHTML = '<span style="color:var(--mute)">Não foi possível carregar.</span>'; return; }
  $('#dlist').innerHTML = L.length ? L.map(x => `<div class="alr"><div><div class="dd" style="margin-bottom:3px"><b>${esc(x.porNome || x.por)}</b> · ${dataHora(x.em)}</div><div class="tt" style="font-weight:450;white-space:pre-wrap">${esc(x.texto)}</div></div></div>`).join('') : '<span style="color:var(--mute)">Nenhum registro ainda. Anote aqui cada passo importante.</span>';
  if ($('#dsv')) $('#dsv').onclick = async () => { const tx = $('#dtx').value.trim(); if (!tx) return; const b = F.writeBatch(db), me = S.user.email.toLowerCase();
    b.set(F.doc(F.collection(db, 'diario')), { eventoId: e.id, texto: tx, por: me, porNome: S.me.nome, em: F.serverTimestamp() }); auditDoc(b, 'eventos', 'Registrou em Onde paramos', e.nome, '', tx.slice(0, 80));
    try { await b.commit(); S.audit = null; toast('Registrado'); render(); } catch (x) { toast('Não foi possível salvar: ' + x.message); } };
}

/* ---------- modelo e papéis (Administrador) ---------- */
function modeloPapeisHtml(adm) {
  const M0 = S.modelo || MODELO_PADRAO, dis = adm ? '' : 'disabled';
  const tp = m => m.so ? m.so.map(k => TIPOS[k]).join(', ') : m.nao ? 'Todos, menos ' + m.nao.map(k => TIPOS[k]).join(', ') : 'Todos';
  return `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Papéis</h2><div class="r" style="font-size:12px;color:var(--mute)">Quem responde por cada papel em todos os eventos. Uma tarefa pode ter responsável próprio.</div></div><div class="pn-b"><div class="g c11" style="gap:4px 18px">
  ${PAPEIS.map(([k, l]) => `<div><label class="fl">${l}</label><input class="fin pap" data-k="${k}" value="${esc((S.papeis || {})[k] || '')}" ${dis}></div>`).join('')}</div>${adm ? '<div style="text-align:right;margin-top:12px"><button class="btn pri" id="papSv">Salvar papéis</button></div>' : ''}</div></div>
  <div class="pn"><div class="pn-h"><h2>Modelo de tarefas</h2><div class="r" style="font-size:12px;color:var(--mute)">Vale para eventos criados daqui em diante. Prazo em dias: negativo = antes da âncora.</div></div>
  <div class="scroll"><table class="tb"><tr><th>Fase</th><th>Tarefa</th><th>Prazo (dias)</th><th>Âncora</th><th>Papel</th><th>Vale para</th></tr>
  ${M0.slice().sort((a, b) => a.f - b.f).map(m => `<tr><td style="white-space:nowrap">${m.f} · ${FASES[m.f]}</td><td><input class="fin mt" data-id="${m.id}" value="${esc(m.t)}" ${dis} style="margin:0"></td><td style="width:90px"><input class="fin md" data-id="${m.id}" type="number" value="${m.d}" ${dis} style="margin:0"></td><td style="white-space:nowrap;color:var(--soft)">${ANC[m.a]}</td>
  <td style="width:170px"><select class="fin mp" data-id="${m.id}" ${dis} style="margin:0">${PAPEIS.map(([k, l]) => `<option value="${k}" ${m.p === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td><td style="font-size:12px;color:var(--soft)">${tp(m)}</td></tr>`).join('')}</table></div>
  ${adm ? '<div class="pn-b" style="text-align:right"><button class="btn pri" id="modSv">Salvar modelo</button></div>' : ''}</div>`;
}
function ligarModelo(adm) {
  if (!adm) return;
  $('#papSv').onclick = async () => { const p = {}; M().querySelectorAll('.pap').forEach(i => p[i.dataset.k] = i.value.trim()); const b = F.writeBatch(db); b.set(F.doc(db, 'config', 'papeis'), assina({ papeis: p }));
    PAPEIS.forEach(([k, l]) => { if (((S.papeis || {})[k] || '') !== p[k]) auditDoc(b, 'config', 'Alterou papel', l, (S.papeis || {})[k] || '', p[k]); });
    try { await b.commit(); S.papeis = p; S.audit = null; toast('Papéis salvos'); render(); } catch (x) { toast('Não foi possível salvar: ' + x.message); } };
  $('#modSv').onclick = async () => { const M0 = (S.modelo || MODELO_PADRAO).map(m => Object.assign({}, m)); let n = 0;
    M0.forEach(m => { const t = M().querySelector(`.mt[data-id="${m.id}"]`).value.trim(), d = parseInt(M().querySelector(`.md[data-id="${m.id}"]`).value, 10), p = M().querySelector(`.mp[data-id="${m.id}"]`).value;
      if (t && t !== m.t) { m.t = t; n++; } if (isFinite(d) && d !== m.d) { m.d = d; n++; } if (p !== m.p) { m.p = p; n++; } });
    if (!n) { toast('Nada mudou'); return; } const b = F.writeBatch(db); b.set(F.doc(db, 'config', 'modelo'), assina({ tarefas: M0 })); auditDoc(b, 'config', 'Alterou modelo de tarefas', 'Eventos', '', n + ' ajustes');
    try { await b.commit(); S.modelo = M0; S.audit = null; toast('Modelo salvo'); render(); } catch (x) { toast('Não foi possível salvar: ' + x.message); } };
}

/* ---------- telas sempre atualizadas (sem recarregar a página) ---------- */
function ocupado() { const a = document.activeElement, d = $('#drawer');
  return (d && d.classList.contains('open')) || (a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) && !a.closest('#asw')) || document.visibilityState !== 'visible'; }
function aoVivo() {
  if (TELA === 'retencao' && S.page !== 'retencao') return;
  if (ocupado()) { S._pend = true; return; }
  S._pend = false; const y = window.scrollY; S._auto = true;
  try { const r = render(); Promise.resolve(r).finally(() => { S._auto = false; requestAnimationFrame(() => window.scrollTo(0, y)); }); } catch (e) { S._auto = false; }
  S._vivoEm = new Date(); marcaVivo();
}
function marcaVivo() { const el = $('#vivo'); if (!el) return; el.title = 'Atualiza sozinho. Última atualização: ' + (S._vivoEm ? pad(S._vivoEm.getHours()) + ':' + pad(S._vivoEm.getMinutes()) : 'agora'); }
let _ciclo = 0;
async function verificarNovidades() {
  if (!S.me || document.visibilityState !== 'visible') return;
  _ciclo++;
  try {
    // Emusys (1 leitura a cada 5 min): se sincronizou de novo, recarrega os alunos
    if (_ciclo % 5 === 0 && S.meta && (can('alunos'))) { const m = await F.getDoc(F.doc(db, 'emusys_meta', 'sync')); const em = m.exists() ? toD(m.data().em) : null;
      if (em && (!toD(S.meta.em) || em.getTime() !== toD(S.meta.em).getTime())) { await carregarAlunos(true); if (['painel', 'alunos'].includes(S.page)) aoVivo(); } }
    // Retenção (1 leitura a cada 3 min, só com a tela aberta): se a planilha mudou, recarrega
    if (_ciclo % 3 === 0 && S.page === 'retencao' && S.ret) { const st = await F.getDoc(F.doc(db, 'retencao', 'status')); const s0 = st.exists() ? st.data() : null;
      if (s0 && (s0.mudou || _ciclo % 30 === 0)) { await carregarRetencao(true); aoVivo(); } else if (s0) { S.retStatus = s0; aoVivo(); } }
  } catch (e) { console.warn('atualização automática', e); }
  if (S._pend) aoVivo();
}
setInterval(verificarNovidades, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S._pend) aoVivo(); });
document.addEventListener('focusout', () => setTimeout(() => { if (S._pend) aoVivo(); }, 300));

/* ---------- novo evento, exclusão e lixeira (Administrador) ---------- */
function gavetaNovoEvento() {
  const DR = $('#drawer');
  DR.innerHTML = `<div class="dh"><div style="flex:1"><h2>Novo evento</h2><div style="font-size:12.5px;color:var(--soft);margin-top:4px">As tarefas do modelo são criadas sozinhas, com os prazos calculados.</div></div><button class="ibtn" id="dx">✕</button></div><div class="db">
  <label class="fl">Nome</label><input class="fin" id="nvn" placeholder="Ex.: Workshop de Bateria">
  <label class="fl">Tipo</label><select class="fin" id="nvt">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}" ${k === 'outro' ? 'selected' : ''}>${k === 'outro' ? 'Outro (workshop, oficina, show externo…)' : v}</option>`).join('')}</select>
  <div class="g c11" style="gap:4px 14px"><div><label class="fl" id="nvdl">Data do evento</label><input class="fin" type="date" id="nvd"></div><div id="nvaw"><label class="fl">Antecedência (dias de preparação)</label><input class="fin" type="number" id="nva" value="60" min="7" max="365"></div>
  <div><label class="fl">Inscrições abrem</label><input class="fin" type="date" id="nvab"></div><div><label class="fl">Inscrições fecham</label><input class="fin" type="date" id="nvfe"></div>
  <div id="nvgw" style="display:none"><label class="fl">Gravação</label><input class="fin" type="date" id="nvg"></div><div><label class="fl">Local</label><input class="fin" id="nvl" placeholder="A definir"></div></div>
  <label class="fl">Observações</label><textarea class="fin" id="nvo" rows="2"></textarea>
  <div class="proto" id="nvinfo" style="margin-top:14px;display:block"></div></div>
  <div class="df"><button class="btn" id="dc">Cancelar</button><button class="btn pri" id="nvs">Criar evento</button></div>`;
  DR.classList.add('open'); $('#scrim').classList.add('open'); $('#dx').onclick = fecharGaveta; $('#dc').onclick = fecharGaveta;
  const info = () => { const tp = $('#nvt').value, n = (S.modelo || MODELO_PADRAO).filter(m => serveTipo(m, tp)).length;
    $('#nvaw').style.display = tp === 'outro' ? '' : 'none'; $('#nvgw').style.display = tp === 'clipe' ? '' : 'none'; $('#nvdl').textContent = tp === 'clipe' ? 'Lançamento' : 'Data do evento';
    $('#nvinfo').innerHTML = tp === 'outro' ? `Lista enxuta de <b>${n} tarefas</b> básicas, com os prazos encolhidos para caber na antecedência. Sem datas de inscrição, as tarefas de inscrição ficam de fora. Depois dá para criar outras tarefas e marcar as que não servem.` : `Modelo completo de <b>${n} tarefas</b> para ${TIPOS[tp]}, com os prazos padrão.`; };
  $('#nvt').onchange = info; info();
  $('#nvs').onclick = async () => {
    const tp = $('#nvt').value, ev = { nome: $('#nvn').value.trim(), tipo: tp, data: $('#nvd').value, inscAbre: $('#nvab').value, inscFecha: $('#nvfe').value, gravacao: tp === 'clipe' ? $('#nvg').value : '', local: $('#nvl').value.trim(), obs: $('#nvo').value.trim(), status: 'planejamento', metaLucro: null };
    if (!ev.nome || !ev.data) { toast('Preencha nome e data'); return; }
    if ((ev.inscAbre && !ev.inscFecha) || (!ev.inscAbre && ev.inscFecha)) { toast('Preencha as duas datas de inscrição, ou nenhuma'); return; }
    const ant = Math.max(7, Math.min(365, parseInt($('#nva').value, 10) || 60)), escala = tp === 'outro' ? ant / 150 : 1;
    if (tp === 'outro') ev.antecedencia = ant;
    const M0 = (S.modelo || MODELO_PADRAO).filter(m => serveTipo(m, tp) && (ev.inscAbre || !['abre', 'fecha'].includes(m.a)));
    const id = norm(ev.nome).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + '-' + ev.data.slice(0, 4) + '-' + Math.random().toString(36).slice(2, 6);
    const b = F.writeBatch(db); b.set(F.doc(db, 'eventos', id), assina(Object.assign({}, ev)));
    M0.forEach((m, i) => { const d = m.a === 'ev' && m.d < 0 ? Math.round(m.d * escala) : m.d; b.set(F.doc(db, 'tarefas', id + '-' + m.id), assina({ eventoId: id, modeloId: m.id, f: m.f, titulo: m.t, ancora: m.a, dias: d, papel: m.p, data: prazoT(ev, m.id, m.a, d), status: 'aberta', manual: false, responsavel: '', nota: '', ordem: i })); });
    auditDoc(b, 'eventos', 'Criou evento', ev.nome, '', `${TIPOS[tp]} · ${ddmmaa(ev.data)} · ${M0.length} tarefas`);
    try { await b.commit(); S.eventos = null; S.audit = null; fecharGaveta(); toast(`Evento criado com ${M0.length} tarefas`); S.evId = id; S.evSub = 'tarefas'; render(); } catch (x) { toast('Não foi possível criar: ' + x.message); }
  };
}
async function excluirEvento(e) {
  const n = tarefasDe(e.id).length;
  if (!confirm(`Excluir "${e.nome}"?\n\nO evento e as ${n} tarefas dele saem das telas, mas ficam na Lixeira e podem ser restaurados a qualquer momento.`)) return;
  const b = F.writeBatch(db); b.update(F.doc(db, 'eventos', e.id), assina({ excluido: true, excluidoPor: S.user.email.toLowerCase(), excluidoEm: F.serverTimestamp() }));
  auditDoc(b, 'eventos', 'Excluiu evento (foi para a Lixeira)', e.nome, '', `${n} tarefas junto`);
  try { await b.commit(); S.eventos = null; S.audit = null; S.evId = null; toast('Evento movido para a Lixeira'); render(); } catch (x) { toast('Não foi possível excluir: ' + x.message); }
}
async function excluirTarefa(t) {
  const ev = evDe(t.eventoId); if (!confirm(`Excluir a tarefa "${t.titulo}"?\n\nEla vai para a Lixeira e pode ser restaurada.`)) return;
  const b = F.writeBatch(db); b.update(F.doc(db, 'tarefas', t.id), assina({ excluido: true, excluidoPor: S.user.email.toLowerCase(), excluidoEm: F.serverTimestamp() }));
  auditDoc(b, 'tarefas', 'Excluiu tarefa (foi para a Lixeira)', `${ev ? ev.nome + ' · ' : ''}${t.titulo}`, '', '');
  try { await b.commit(); S.eventos = null; S.audit = null; fecharGaveta(); toast('Tarefa movida para a Lixeira'); render(); } catch (x) { toast('Não foi possível excluir: ' + x.message); }
}
function lixeiraHtml() {
  const LE = S.lixeira.eventos, LT = S.lixeira.tarefas, quando = x => `${esc(x.excluidoPor || '')}${x.excluidoEm ? ' · ' + dataHora(x.excluidoEm) : ''}`;
  if (!LE.length && !LT.length) return '<div class="pn empty" style="padding:40px">A Lixeira está vazia.<br><small>Quando um evento ou uma tarefa for excluído, ele aparece aqui e pode ser restaurado.</small></div>';
  return `${LE.length ? `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Eventos excluídos</h2></div><table class="tb"><tr><th>Evento</th><th>Data</th><th>Tarefas</th><th>Excluído por</th><th></th></tr>${LE.map(e => `<tr><td><b>${esc(e.nome)}</b><div style="font-size:11.5px;color:var(--mute)">${TIPOS[e.tipo] || ''}</div></td><td>${ddmmaa(e.data)}</td><td>${S.lixeira.todas.filter(t => t.eventoId === e.id && !t.excluido).length}</td><td style="font-size:12.5px;color:var(--soft)">${quando(e)}</td><td style="text-align:right"><button class="btn sm" data-rev="${e.id}">Restaurar</button></td></tr>`).join('')}</table></div>` : ''}
  ${LT.length ? `<div class="pn"><div class="pn-h"><h2>Tarefas excluídas</h2></div><table class="tb"><tr><th>Tarefa</th><th>Evento</th><th>Prazo</th><th>Excluída por</th><th></th></tr>${LT.map(t => `<tr><td><b>${esc(t.titulo)}</b></td><td>${esc((evDe(t.eventoId) || {}).nome || '')}</td><td>${ddmm(t.data)}</td><td style="font-size:12.5px;color:var(--soft)">${quando(t)}</td><td style="text-align:right"><button class="btn sm" data-rta="${t.id}">Restaurar</button></td></tr>`).join('')}</table></div>` : ''}`;
}
function ligarLixeira() {
  const restaurar = async (col, x, nome) => { const b = F.writeBatch(db); b.update(F.doc(db, col, x.id), assina({ excluido: false, excluidoPor: '', excluidoEm: null }));
    auditDoc(b, col, col === 'eventos' ? 'Restaurou evento da Lixeira' : 'Restaurou tarefa da Lixeira', nome, '', '');
    try { await b.commit(); S.eventos = null; S.audit = null; toast('Restaurado'); render(); } catch (e) { toast('Não foi possível restaurar: ' + e.message); } };
  M().querySelectorAll('[data-rev]').forEach(b => b.onclick = () => { const e = S.lixeira.eventos.find(x => x.id === b.dataset.rev); restaurar('eventos', e, e.nome); });
  M().querySelectorAll('[data-rta]').forEach(b => b.onclick = () => { const t = S.lixeira.tarefas.find(x => x.id === b.dataset.rta); restaurar('tarefas', t, ((evDe(t.eventoId) || {}).nome || '') + ' · ' + t.titulo); });
}

/* ---------- tela Tarefas (todos os eventos) ---------- */
async function tarefas() {
  carregando(); try { await carregarEventos(); } catch (e) { return erro(e); }
  const inicial = S.tarefas.some(atrasada) ? 'atrasadas' : S.tarefas.some(t => aberta(t) && t.data && t.data >= hojeIso() && difDias(t.data, hojeIso()) <= 30) ? '30' : 'abertas';
  const tf = S.tf = Object.assign({ periodo: inicial, papel: '', ev: '', minhas: false }, S.tf || {}), hj = hojeIso(), edT = canEdit('tarefas');
  const meu = norm(S.me.nome).split(' ')[0];
  const sem = tf.periodo.startsWith('semana:') ? tf.periodo.slice(7) : null;
  const okP = t => tf.periodo === 'atrasadas' ? atrasada(t) : tf.periodo === '7' ? aberta(t) && t.data && t.data >= hj && difDias(t.data, hj) <= 7 : tf.periodo === '30' ? aberta(t) && t.data && t.data >= hj && difDias(t.data, hj) <= 30 : tf.periodo === 'abertas' ? aberta(t) : tf.periodo === 'feitas' ? !aberta(t) : sem ? aberta(t) && t.data >= sem && t.data <= somaDias(sem, 6) : true;
  const L = S.tarefas.filter(t => okP(t) && (!tf.papel || t.papel === tf.papel) && (!tf.ev || t.eventoId === tf.ev) && (!tf.minhas || minha(t))).sort((a, b) => (a.data || '9').localeCompare(b.data || '9'));
  const cnt = k => S.tarefas.filter(t => ({ atrasadas: atrasada(t), 7: aberta(t) && t.data && t.data >= hj && difDias(t.data, hj) <= 7 })[k]).length;
  M().innerHTML = header('Tarefas', 'Todas as tarefas dos eventos, por prazo.') +
    `<div class="pn"><div class="pn-h" style="flex-wrap:wrap;gap:10px"><div class="seg">${[['atrasadas', `Atrasadas (${cnt('atrasadas')})`], ['7', `Próximos 7 dias (${cnt('7')})`], ['30', 'Próximos 30 dias'], ['abertas', 'Todas abertas'], ['feitas', 'Feitas']].concat(sem ? [[tf.periodo, 'Semana de ' + ddmm(sem)]] : []).map(([k, l]) => `<button data-pe="${k}" class="${tf.periodo === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="r" style="gap:8px"><select class="fi" id="fpe"><option value="">Todos os papéis</option>${PAPEIS.map(([k, l]) => `<option value="${k}" ${tf.papel === k ? 'selected' : ''}>${l}</option>`).join('')}</select><select class="fi" id="fev"><option value="">Todos os eventos</option>${S.eventos.map(e => `<option value="${e.id}" ${tf.ev === e.id ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}</select><label style="font-size:13px;display:flex;gap:6px;align-items:center;white-space:nowrap"><input type="checkbox" id="fmi" ${tf.minhas ? 'checked' : ''}>Só as minhas</label></div></div>
    ${L.length ? `<div class="scroll"><table class="tb">${L.map(t => linhaTarefa(t, edT, true)).join('')}</table></div>` : `<div class="pn-b empty">${tf.periodo === 'atrasadas' ? 'Nenhuma tarefa atrasada.' : 'Nenhuma tarefa neste filtro.'}</div>`}</div>`;
  M().querySelectorAll('[data-pe]').forEach(b => b.onclick = () => { tf.periodo = b.dataset.pe; render(); });
  $('#fpe').onchange = e => { tf.papel = e.target.value; render(); }; $('#fev').onchange = e => { tf.ev = e.target.value; render(); }; $('#fmi').onchange = e => { tf.minhas = e.target.checked; render(); };
  ligarTarefas();
}

/* ---------- Assistente (dúvidas de uso; IA gratuita, sem acesso a dados) ---------- */
const ASSISTENTE_URL = 'https://script.google.com/macros/s/AKfycbwZCwzPvvgywWqOdutNDqUXEGGiD3MUcSVJtWjv1SEABAMjp3J8_edcAiooyZxq5Uki/exec';
const AS = { msgs: [], enviando: false };
function montarAssistente() {
  if (!ASSISTENTE_URL || TELA) return;
  const w = document.createElement('div'); w.id = 'asw';
  w.innerHTML = `<button id="asb" class="as-btn" title="Assistente do Gestão Neon"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/></svg></button>
  <div id="asp" class="as-pan"><div class="as-h"><div><b>Assistente Neon</b><div>Dúvidas de uso do sistema</div></div><button class="ibtn" id="asx" title="Fechar">✕</button></div>
  <div class="as-aviso">Não escreva nomes ou dados de alunos aqui. O assistente só conhece o manual do sistema, não os dados.</div>
  <div class="as-m" id="asm"></div>
  <form class="as-f" id="asf"><textarea id="ast" rows="2" maxlength="800" placeholder="Pergunte sobre o sistema…"></textarea><button class="btn pri" id="ase" type="submit">Enviar</button></form></div>`;
  document.body.appendChild(w);
  $('#asb').onclick = () => { $('#asp').classList.toggle('open'); if ($('#asp').classList.contains('open')) { desenharAssistente(); $('#ast').focus(); if (can('alunos') && !S.alunos) carregarAlunos().catch(() => { }); } };
  $('#asx').onclick = () => $('#asp').classList.remove('open');
  $('#ast').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#asf').requestSubmit(); } };
  $('#asf').onsubmit = e => { e.preventDefault(); enviarAssistente($('#ast').value); };
}
const mdLeve = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\n]+?)\*(?=[\s.,:;)!?]|$)/gm, '$1<i>$2</i>').replace(/^\s*[-*] (.+)$/gm, '• $1').replace(/\n/g, '<br>');
function desenharAssistente() {
  const sug = ['Como crio um evento?', 'O que é "prazo fora de ordem"?', 'Como recupero algo excluído?', 'Como marco uma tarefa como feita?'];
  $('#asm').innerHTML = AS.msgs.length ? AS.msgs.map(m => `<div class="as-msg ${m.de}">${m.de === 'ia' ? mdLeve(m.texto) : esc(m.texto)}</div>`).join('') + (AS.enviando ? '<div class="as-msg ia as-dig">Pensando…</div>' : '')
    : `<div class="as-vazio">Olá, ${esc(S.me.nome.split(' ')[0])}! Posso explicar como usar qualquer parte do sistema.</div>${sug.map(s => `<button class="as-sug">${esc(s)}</button>`).join('')}`;
  $('#asm').querySelectorAll('.as-sug').forEach(b => b.onclick = () => enviarAssistente(b.textContent));
  $('#asm').scrollTop = $('#asm').scrollHeight;
}
// Bloqueia, ainda no navegador, mensagens com nome de aluno, CPF, telefone ou e-mail.
function bloqueioPrivacidade(t) {
  if (/\d{3}[\s.]*\d{3}[\s.]*\d{3}[\s.-]*\d{2}\b/.test(t) && /cpf|documento|rg\b/i.test(t)) return 'um CPF';
  if (/(\d[\s.()-]*){8,}/.test(t)) return 'um número de documento ou telefone';
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(t)) return 'um e-mail';
  if (S.alunos && S.alunos.length) {
    const w = norm(t).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean), pares = new Set(w.slice(1).map((x, i) => w[i] + ' ' + x));
    const contexto = /\b(aluno|aluna|alunos|alunas|filho|filha|mae|pai|responsavel|crianca)\b/.test(w.join(' '));
    for (const a of S.alunos) { const n = norm(a.nome).replace(/[^a-z ]/g, ' ').split(/\s+/).filter(x => x.length >= 3);
      for (let i = 0; i < n.length - 1; i++) if (pares.has(n[i] + ' ' + n[i + 1])) return 'o nome de um aluno';
      if (contexto && n[0] && n[0].length >= 4 && w.includes(n[0])) return 'o nome de um aluno'; }
  }
  return '';
}
async function enviarAssistente(txt) {
  txt = String(txt || '').trim(); if (!txt || AS.enviando) return;
  const b = bloqueioPrivacidade(txt);
  if (b) { toast(`Mensagem não enviada: parece ter ${b}. Reescreva sem dados pessoais.`); return; }
  $('#ast').value = ''; AS.msgs.push({ de: 'eu', texto: txt }); AS.enviando = true; desenharAssistente();
  try {
    const token = await S.user.getIdToken();
    const r = await fetch(ASSISTENTE_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token, pergunta: txt, historico: AS.msgs.slice(0, -1).slice(-6) }) });
    const j = await r.json(); AS.msgs.push({ de: 'ia', texto: j.ok ? j.resposta : (j.erro || 'Não consegui responder agora.') });
  } catch (e) { AS.msgs.push({ de: 'ia', texto: 'Não consegui falar com o assistente agora. Tente de novo em instantes.' }); }
  AS.enviando = false; desenharAssistente();
}

function erro(e) { console.error(e); M().innerHTML = `<div class="pn empty">Não foi possível carregar os dados.<br><small>${esc(e.code || e.message)}</small></div>`; }

/* ---------- Retorno da Secretaria (só diretoria / Administrador) ---------- */
// Custo, datas e nomes da equipe NÃO ficam no código (o repositório é público): vêm do resumo gravado pelo
// Apps Script a partir das Propriedades do script, e só a diretoria consegue ler (regra secretaria/*).
const SEC_PALETA = ['#7C5CFF', '#0891B2', '#DB2777', '#0E8A5F'];
let SEC = { custoAnual: 0, ltv: 0, entrada: '', equipe: [], direcao: [], nota: '' }, SEC_COR = {}, secNome = n => n;
function secPreparar(R) {
  SEC = Object.assign({ custoAnual: 0, ltv: 0, entrada: '', equipe: [], direcao: [], nota: '' }, R.premissas || {});
  SEC.auto = R.ltvAuto && R.ltvAuto.valor > 0 ? R.ltvAuto : null; if (SEC.auto) SEC.ltv = SEC.auto.valor; // LTV calculado do Emusys tem prioridade sobre o valor fixo
  const primeiro = n => String(n).split(' ')[0];
  const eq = SEC.equipe.map(primeiro), dir = SEC.direcao.map(primeiro);
  secNome = n => /^ana \(ia\)/i.test(n) ? 'Ana (IA)' : eq.includes(primeiro(n)) ? primeiro(n) : dir.includes(primeiro(n)) ? 'Direção' : 'Outros';
  SEC_COR = { 'Ana (IA)': '#F59E0B', 'Direção': '#3B3F8F', Outros: '#A3A8C3' }; eq.forEach((n, i) => { SEC_COR[n] = SEC_PALETA[i % SEC_PALETA.length]; });
  return [...eq, 'Ana (IA)', 'Direção', 'Outros'];
}
async function carregarSecretaria() {
  const d = await F.getDoc(F.doc(db, 'secretaria', 'resumo'));
  if (!d.exists()) throw new Error('O resumo da Secretaria ainda não foi gerado. Rode lerSecretaria no Apps Script.');
  S.sec = JSON.parse(d.data().json || '{}');
  // Lucro desejado escolhido na tela tem prioridade sobre SEC_META_LUCRO_MES
  try { const m = await F.getDoc(F.doc(db, 'secretaria', 'meta')); if (m.exists() && S.sec.premissas) { S.sec.premissas.metaLucroMes = m.data().lucroMes; S.sec.metaPor = m.data().atualizadoPor || ''; } } catch (e) { console.warn('meta', e); }
}
async function secretaria() {
  if (!isAdmin()) { M().innerHTML = '<div class="pn empty" style="padding:40px">Esta página é só da diretoria.</div>'; return; }
  carregando(); try { await carregarSecretaria(); } catch (e) { return erro(e); }
  const R = S.sec, meses = Object.keys(R.meses || {}).sort(), anoAt = new Date().getFullYear(); const ordem = secPreparar(R);
  if (!S.secAno) S.secAno = meses.some(m => m.startsWith(String(anoAt))) ? String(anoAt) : meses[meses.length - 1].slice(0, 4);
  const ano = S.secAno, anoAnt = String(+ano - 1);
  const doAno = a => meses.filter(m => m.startsWith(a));
  const soma = (a, f) => doAno(a).reduce((t, m) => t + f(R.meses[m]), 0);
  const porPessoa = (a, campo) => { const o = {}; doAno(a).forEach(m => Object.entries(R.meses[m][campo] || {}).forEach(([k, v]) => { const n = secNome(k); o[n] = (o[n] || 0) + v; })); return o; };
  const leadsA = soma(ano, x => x.leads);
  const matA = soma(ano, x => x.matriculados);
  const porMat = SEC.ltv * (SEC.margem || 1), equilibrio = SEC.custoAnual && SEC.ltv ? Math.ceil(SEC.custoAnual / porMat) : 0;
  // Ano em andamento: compara o mesmo período dos outros anos (R.corte = totais de cada ano até o mesmo dia e mês, contando até ontem)
  const cor = R.corte && String(R.corte.ano) === ano && R.corte.anos && R.corte.anos[ano] ? R.corte : null;
  const per = a => cor ? (cor.anos[a] || { leads: 0, matr: 0 }) : { leads: soma(a, x => x.leads), matr: soma(a, x => x.matriculados) };
  const cA = per(ano), cB = per(anoAnt), ddmm = cor ? cor.ate.slice(8, 10) + '/' + cor.ate.slice(5, 7) : '', noPer = cor ? 'o mesmo período de ' : '';
  // "Se paga?" compara com o último ano SEM a Secretaria, senão, a partir do 2º ano delas, o ganho seria sempre perto de zero
  const anoEnt = +(SEC.entrada || '').slice(0, 4) || 0, semSec = anoEnt && +ano < anoEnt, anoBase = anoEnt && +ano >= anoEnt ? String(anoEnt - 1) : anoAnt;
  // Quanto do ganho veio de leads que a Ana trouxe (mesmos meses nos dois anos)
  const mesFim = cor ? cor.ate.slice(5, 7) : '12', anaMat = a => doAno(a).filter(m => m.slice(5) <= mesFim).reduce((t, m) => t + (R.meses[m].matrAna || 0), 0), ganhoAna = R.anaPorOrigem ? anaMat(ano) - anaMat(anoBase) : 0;
  const brl0 = v => brl(Math.round(v / 100) * 100);
  const ganho = cA.matr - per(anoBase).matr, dias = cor ? cor.dias : 365, equilP = Math.ceil(equilibrio * Math.min(1, dias / 365)), cedo = cor && dias < 90;
  const mn = m => { const [a, b] = m.split('-'); return ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+b - 1] + '/' + a.slice(2); };
  const pc = (a, b) => b ? Math.round(100 * a / b) : 0;
  const kpi = (l, v, d, c) => `<div class="pn kpi" style="--c:${c}"><div class="l">${l}</div><div class="n">${v}</div><div class="d">${d}</div></div>`;
  const anos = [...new Set(meses.map(m => m.slice(0, 4)))].filter(a => +a >= 2024).reverse();
  const sel = `<select class="fin" id="secAno" style="width:auto">${anos.map(a => `<option ${a === ano ? 'selected' : ''}>${a}</option>`).join('')}</select>`;

  // gráfico 1: leads por mês, empilhados por quem registrou (últimos 24 meses)
  const jan = meses.slice(-24);
  const pilha = jan.map(m => { const o = {}; Object.entries(R.meses[m].criou || {}).forEach(([k, v]) => { const n = secNome(k); o[n] = (o[n] || 0) + v; }); return { m, o, t: R.meses[m].leads, sem: R.meses[m].semDono, mat: R.meses[m].matriculados }; });
  const W = 1500, H = 300, x0 = 46, x1 = 1484, y0 = 30, y1 = 250, mx = Math.max(10, ...pilha.map(p => p.t)), bw = (x1 - x0) / Math.max(1, pilha.length);
  const y = v => y1 - v / mx * (y1 - y0);
  const iEntrada = SEC.entrada ? pilha.findIndex(p => p.m >= SEC.entrada) : -1;
  const iAna = SEC.inicioAna ? pilha.findIndex(p => p.m >= SEC.inicioAna) : -1;
  const g1 = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Leads por mês, por quem registrou">
    ${[0, .25, .5, .75, 1].map(f => `<line x1="${x0}" x2="${x1}" y1="${y(mx * f)}" y2="${y(mx * f)}" stroke="var(--line)"/><text x="${x0 - 6}" y="${y(mx * f) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${Math.round(mx * f)}</text>`).join('')}
    ${pilha.map((p, i) => { let acc = 0; return ordem.map(k => { const v = p.o[k] || 0; if (!v) return ''; const yy = y(acc + v), h = y(acc) - yy; acc += v; return `<rect x="${x0 + i * bw + 3}" y="${yy}" width="${bw - 6}" height="${h}" fill="${SEC_COR[k]}" rx="1.5"><title>${mn(p.m)} · ${k}: ${v} leads</title></rect>`; }).join('') + `<text x="${x0 + i * bw + bw / 2}" y="${y(p.t) - 4}" text-anchor="middle" font-size="10" fill="var(--soft)">${p.t}</text>` + (i % 3 === 0 || i === pilha.length - 1 ? `<text x="${x0 + i * bw + bw / 2}" y="${y1 + 16}" text-anchor="middle" font-size="11" fill="var(--mute)">${mn(p.m)}</text>` : ''); }).join('')}
    ${iEntrada > 0 ? `<line x1="${x0 + iEntrada * bw}" x2="${x0 + iEntrada * bw}" y1="${y0 - 6}" y2="${y1}" stroke="var(--ink)" stroke-dasharray="4 4" opacity=".55"/><text x="${x0 + iEntrada * bw + 6}" y="${y0 + 4}" font-size="11" fill="var(--soft)">entrada da Secretaria</text>` : ''}
    ${iAna > 0 ? `<line x1="${x0 + iAna * bw}" x2="${x0 + iAna * bw}" y1="${y0 - 6}" y2="${y1}" stroke="#D97706" stroke-dasharray="4 4"/><text x="${x0 + iAna * bw - 6}" y="${y0 + 4}" text-anchor="end" font-size="11" fill="#D97706">início da Ana (IA)</text>` : ''}
  </svg><div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--soft);margin-top:6px">${ordem.map(k => `<span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${SEC_COR[k]};margin-right:5px"></i>${k}</span>`).join('')}</div>`;

  // gráfico 2: leads que chegaram a Matriculados, mês a mês, ano anterior × ano escolhido
  const ms = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
  const va = ms.map(k => (R.meses[ano + '-' + k] || {}).matriculados), vb = ms.map(k => (R.meses[anoAnt + '-' + k] || {}).matriculados);
  const W2 = 760, x12 = 744, mx2 = Math.max(5, ...va.filter(v => v != null), ...vb.filter(v => v != null)), H2 = 220, y2b = 180, y2 = v => y2b - v / mx2 * 150, bw2 = (x12 - x0) / 12;
  const g2 = `<svg viewBox="0 0 ${W2} ${H2}" style="width:100%;max-width:900px;height:auto" role="img" aria-label="Leads matriculados por mês">
    <line x1="${x0}" x2="${x12}" y1="${y2b}" y2="${y2b}" stroke="var(--line)"/>
    ${ms.map((k, i) => { const a = va[i], b = vb[i], cx = x0 + i * bw2; return (b != null ? `<rect x="${cx + bw2 * .18}" y="${y2(b)}" width="${bw2 * .3}" height="${y2b - y2(b)}" fill="var(--mute)" opacity=".45"><title>${mn(anoAnt + '-' + k)}: ${b} matriculados</title></rect>` : '') + (a != null ? `<rect x="${cx + bw2 * .52}" y="${y2(a)}" width="${bw2 * .3}" height="${y2b - y2(a)}" fill="#0E8A5F"><title>${mn(ano + '-' + k)}: ${a} matriculados</title></rect><text x="${cx + bw2 * .67}" y="${y2(a) - 4}" text-anchor="middle" font-size="10" fill="var(--soft)">${a}</text>` : '') + `<text x="${cx + bw2 / 2}" y="${y2b + 16}" text-anchor="middle" font-size="11" fill="var(--mute)">${mn(ano + '-' + k).slice(0, 3)}</text>`; }).join('')}
  </svg><div style="display:flex;gap:14px;font-size:12px;color:var(--soft);margin-top:6px"><span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:var(--mute);opacity:.45;margin-right:5px"></i>${anoAnt}</span><span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#0E8A5F;margin-right:5px"></i>${ano}</span></div>`;

  // tabela por pessoa (ano escolhido)
  const cr = porPessoa(ano, 'criou'), at = porPessoa(ano, 'atende'), mt = porPessoa(ano, 'matr');
  const nm = Math.max(1, doAno(ano).length);
  const linhas = ordem.filter(k => cr[k] || at[k] || mt[k]).map(k => `<tr><td><i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${SEC_COR[k]};margin-right:7px"></i><b>${k}</b></td><td>${cr[k] || 0}</td><td>${at[k] || 0}</td><td>${mt[k] || 0}</td><td>${at[k] ? pc(mt[k] || 0, at[k]) + '%' : '—'}</td><td>${((cr[k] || 0) / nm).toFixed(1).replace('.', ',')}</td></tr>`).join('');
  const mot = R.motivos && R.motivos[ano] ? Object.entries(R.motivos[ano]).sort((a, b) => b[1] - a[1]) : [];

  const HC = secHistorico(R, ano);
  M().innerHTML = header('Retorno da Secretaria', `Leads e matrículas do Emusys · só para a diretoria · atualizado em ${esc((R.gerado || '').replace(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}).*$/, '$3/$2/$1 às $4'))}`, sel) +
    `<div class="g kp kp4" style="margin-bottom:16px">
      ${kpi('Custo anual estimado', SEC.custoAnual ? brl(SEC.custoAnual) : '—', SEC.custoAnual ? (SEC.custoPessoaMes ? 'cerca de ' + brl(SEC.custoPessoaMes) + ' por mês cada uma · ' : 'Secretaria · ') + esc(SEC.nota || 'estimativa') : 'informe SEC_CUSTO_ANUAL no Apps Script', '#64748B')}
      ${kpi('Ponto de equilíbrio', equilibrio ? equilibrio + ' matrículas/ano' : '—', SEC.ltv ? (SEC.margem ? 'para cobrir o custo: cada matrícula deixa em média ' + brl(porMat) + ' para a escola' : 'custo ÷ valor de vida do aluno (' + brl(SEC.ltv) + (SEC.auto ? ', pago por quem saiu, do Emusys' : '') + ')') : 'informe SEC_LTV no Apps Script', '#3B3F8F')}
      ${kpi('Matriculados via leads', matA, (cA.matr >= cB.matr ? '+' : '') + (cA.matr - cB.matr) + ' sobre ' + noPer + anoAnt + ' (' + cB.matr + ')' + (cor ? ' · até ' + ddmm : '') + (R.anaPorOrigem ? ' · ' + soma(ano, x => x.matrAna || 0) + ' de leads que a Ana trouxe' : ''), '#0E8A5F')}
      ${kpi('Leads em ' + ano, leadsA, (cB.leads ? (cA.leads >= cB.leads ? '+' : '') + pc(cA.leads - cB.leads, cB.leads) + '% sobre ' + noPer + anoAnt + ' (' + cB.leads + ')' + (cor ? ' · até ' + ddmm : '') : '—') + (R.anaPorOrigem ? ' · ' + pc(soma(ano, x => x.ana), leadsA) + '% trazidos pela Ana (IA)' : ''), '#7C5CFF')}
    </div>
    ${secMetas(R, ano, meses, porPessoa)}
    ${secMensal(R, ano, meses)}
    <div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>A Secretaria se paga?</h2></div><div class="pn-b">
      <div style="display:flex;gap:28px;align-items:center;flex-wrap:wrap">
        ${semSec ? '' : `<div style="flex:1;min-width:260px">${[['Matriculados a mais que ' + anoBase + (cor ? ', até ' + ddmm : ''), Math.max(0, ganho), '#0E8A5F'], ['Ponto de equilíbrio' + (cor ? ' até ' + ddmm : ''), equilP, '#64748B']].map(([l, v, c]) => `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--soft)"><span>${l}</span><b style="color:var(--ink)">${v}</b></div><div style="height:12px;background:var(--line2);border-radius:6px;overflow:hidden"><div style="height:100%;width:${Math.min(100, 100 * v / Math.max(equilP, ganho, 1))}%;background:${c};border-radius:6px"></div></div></div>`).join('')}</div>`}
        <div style="flex:1.3;min-width:280px;font-size:13px;color:var(--soft);line-height:1.55">${!equilibrio ? 'Informe o custo anual e o LTV nas Propriedades do script para calcular.' : semSec ? `Em ${ano} a Secretaria ainda não tinha começado, então a conta não se aplica a este ano.` : cedo ? `<b style="color:var(--ink)">Ainda é cedo para dizer.</b> São só ${dias} dias de ${ano}, e um lead novo leva um tempo até virar matrícula. A resposta aparece depois de 90 dias. Por enquanto: ${ganho >= 0 ? '+' : ''}${ganho} matriculados sobre o mesmo período de ${anoBase}, o último ano sem a Secretaria.` : ganho >= equilP ? `<b style="color:var(--ok)">${ganho >= equilP * 1.25 ? 'Sim, com folga.' : 'Sim, com pouca folga.'}</b> Em ${ano}${cor ? ' (até ' + ddmm + ')' : ''}, ${ganho} leads a mais que ${cor ? 'no mesmo período de ' : 'em '}${anoBase}, o último ano sem a Secretaria, chegaram a matrícula. Para se pagar${cor ? ' nesse período' : ''}, ela precisa de ${equilP}${SEC.margem ? ', contando só o que sobra depois do professor' : ''}${cor ? ` (${equilibrio} no ano inteiro)` : ''}. Por essa conta, sobram cerca de <b>${brl0(ganho * porMat - SEC.custoAnual * Math.min(1, dias / 365))}</b> ${cor ? 'no período' : 'no ano'}, as duas juntas.` : `<b style="color:var(--warn)">Ainda não, pelo critério de matrículas.</b> Em ${ano}${cor ? ' (até ' + ddmm + ')' : ''}, ${ganho >= 0 ? ganho + ' matriculados a mais' : -ganho + ' matriculados a menos'} que ${cor ? 'no mesmo período de ' : 'em '}${anoBase}; o ponto de equilíbrio ${cor ? 'do período ' : ''}é ${equilP}.`} ${semSec ? '' : (ganhoAna > 0 && ganho > 0 && !cedo ? `<b>O resultado é do conjunto:</b> ${Math.min(ganhoAna, ganho)} dessas ${ganho} matrículas vieram de leads que a Ana trouxe e a equipe fechou. O custo da Ana não está nesta conta.` : 'Nem todo o ganho é só delas: a Ana, o marketing e os eventos também trazem alunos.') + ' Retenção e o tempo liberado da direção também não entram.'}</div>
      </div></div></div>
    <div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Leads por mês, por quem trouxe ou cadastrou</h2><div class="r" style="font-size:12px;color:var(--mute)">últimos 24 meses</div></div><div class="pn-b">${g1}</div></div>
    <div class="g ${HC.espera || HC.aviso ? 'c11' : ''}" style="margin-bottom:16px;align-items:start">
      <div class="pn"><div class="pn-h"><h2>Leads que viraram matrícula · ${anoAnt} × ${ano}</h2></div><div class="pn-b">${g2}</div></div>
      ${HC.espera || HC.aviso}
    </div>
    <details class="pn" style="margin-bottom:16px"><summary style="cursor:pointer;padding:14px 16px;font-weight:600;font-size:14px">Ver detalhes <span style="font-weight:400;color:var(--mute);font-size:12.5px">· horários de chegada, atuação no CRM, leads por pessoa, motivos de arquivamento e premissas</span></summary><div style="padding:4px 16px 16px">
    ${HC.espera ? HC.aviso : ''}${HC.atuacao}
    ${secHoras(R, ano)}
    <div class="g c11" style="margin-bottom:16px">
      ${HC.feito}
      <div class="pn"><div class="pn-h"><h2>Por que os leads foram arquivados · ${ano}</h2></div><div class="pn-b">${mot.length ? barras(Object.fromEntries(mot), () => '#D97706') : '<span style="color:var(--mute)">Nenhum arquivamento com motivo neste ano.</span>'}</div></div>
    </div>
    <div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Leads por pessoa · ${ano}</h2></div><div class="scroll"><table class="tb"><tr><th>Quem</th><th>Registrou</th><th>Atendeu</th><th>Matriculados</th><th>Conversão</th><th>Por mês</th></tr>${linhas}</table></div>
      <div class="pn-b" style="font-size:12px;color:var(--mute)">Matriculados = leads no estágio "Matriculados", atribuídos a quem atendeu (ou a quem registrou, se não houver atendente). Conversão = matriculados ÷ atendidos. As duas costumam atuar no mesmo aluno, então a divisão entre elas é aproximada.</div></div>
    <div class="pn" style="margin-top:16px"><div class="pn-b" style="font-size:12px;color:var(--mute);line-height:1.6"><b style="color:var(--soft)">Premissas:</b> custo anual de ${SEC.custoAnual ? brl(SEC.custoAnual) : '(não informado)'}${SEC.nota ? ' (' + esc(SEC.nota) + ')' : ''}. Valor de vida do aluno (LTV) de ${SEC.ltv ? brl(SEC.ltv) : '(não informado)'}${SEC.auto ? `, calculado do Emusys todo dia pelo critério conservador: quanto, em média, os ${SEC.auto.saidas} alunos que saíram em ${esc(SEC.auto.periodo)} pagaram de fato, em ${String(SEC.auto.permReal).replace('.', ',')} meses. Uma projeção por matrícula (ticket médio de ${brl(SEC.auto.ticket)} ÷ ${String(SEC.auto.churnPct).replace('.', ',')}% de saída por mês) daria ${brl(SEC.auto.projecao || 0)}, mas depende de supor que a saída continue igual` : ' (valor fixo)'}. Entrada da Secretaria: ${esc(SEC.entrada || '(não informada)')}. Lead com origem "API" no Emusys = Ana (IA). Lead sem usuário registrado entra em Outros. Matrícula, cadastro e cobrança não registram quem fez na API do Emusys, por isso não entram por pessoa.</div></div>
    </div></details>`;
  secMetaLigar(); secMinLigar();
  const s = $('#secAno'); if (s) s.onchange = () => { S.secAno = s.value; secretaria(); };
}


// Quanto cada pessoa da Secretaria gera: matrículas que ela fechou × valor de vida do aluno × margem (o que sobra depois do professor),
// comparado ao custo mensal dela. Mesma lógica que a direção usa para professores (gera × recebe).
// Quanto cada uma gera por mês (como nos professores) e a meta para o lucro desejado, escolhido na tela.
function secMetaDados(R, ano, meses, porPessoa) {
  const eq = (SEC.equipe || []).map(n => String(n).split(' ')[0]);
  if (!eq.length || !SEC.ltv || !SEC.margem || !SEC.custoPessoaMes || (SEC.entrada && ano < SEC.entrada.slice(0, 4))) return null;
  const atual = new Date().toISOString().slice(0, 7), ms = meses.filter(m => m.startsWith(ano) && (!SEC.entrada || m >= SEC.entrada));
  const matr = porPessoa(ano, 'matr'), atend = porPessoa(ano, 'atende');
  const pessoas = eq.map(n => {
    const at = ms.filter(m => ['criou', 'atende', 'matr'].some(c => Object.keys(R.meses[m][c] || {}).some(k => secNome(k) === n))), cheios = at.filter(m => m !== atual).length;
    const qt = cheios + (at.includes(atual) ? new Date().getDate() / 30 : 0);
    return { n, ok: cheios > 0, mens: cheios ? (matr[n] || 0) / qt : 0, leads: cheios ? (atend[n] || 0) / qt : 0 };
  }).filter(x => x.ok);
  const sm = eq.reduce((t, n) => t + (matr[n] || 0), 0), sa = eq.reduce((t, n) => t + (atend[n] || 0), 0);
  return { ano, pessoas, custo: SEC.custoPessoaMes, porAluno: SEC.ltv * SEC.margem, conv: sa ? sm / sa : null };
}
const secF1 = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function secMetaCalc(D, lucro) {
  const r1 = v => Math.round(v * 10) / 10, min = D.custo / D.porAluno, alvo = (D.custo + lucro) / D.porAluno, mx = Math.max(alvo, min, ...D.pessoas.map(x => x.mens));
  const barra = (l, v, c) => `<div style="margin:8px 0"><div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--soft)"><span>${l}</span><b style="color:var(--ink)">${secF1(v)} por mês</b></div><div style="height:12px;background:var(--line2);border-radius:6px;overflow:hidden"><div style="height:100%;width:${100 * v / mx}%;background:${c};border-radius:6px"></div></div></div>`;
  const falta = D.pessoas.map(x => ({ n: x.n, f: r1(r1(alvo) - r1(x.mens)) })), quem = falta.filter(x => x.f > 0), ja = falta.filter(x => x.f <= 0).map(x => esc(x.n));
  const txt = [`Para sobrar ${brl(lucro)}, cada uma precisa de <b>${secF1(alvo)} matrículas por mês</b>.`,
    ja.length ? `${ja.join(' e ')} já ${ja.length > 1 ? 'alcançam' : 'alcança'} essa meta.` : '',
    quem.length ? `${quem.map((x, k) => `${k ? '' : quem.length > 1 || x.f !== 1 ? 'Faltam ' : 'Falta '}<b>${secF1(x.f)}</b> para a ${esc(x.n)}`).join(' e ')}.` : '',
    quem.length && D.conv ? `Mantendo a conversão de ${Math.round(D.conv * 100)}%, seriam cerca de ${Math.round(alvo / D.conv)} leads atendidos por mês cada uma (hoje, ${D.pessoas.map(x => `${esc(x.n)} ${Math.round(x.leads)}`).join(' e ')}).` : ''].filter(Boolean).join(' ');
  return `${D.pessoas.map(x => barra(esc(x.n), x.mens, SEC_COR[x.n])).join('')}${barra('Mínimo para cobrir o custo, cada uma', min, '#64748B')}${barra('Meta para o lucro desejado, cada uma', alvo, '#0E8A5F')}<div style="font-size:13px;color:var(--soft);line-height:1.55;margin-top:10px">${txt}</div>`;
}
function secMetas(R, ano, meses, porPessoa) {
  const D = secMetaDados(R, ano, meses, porPessoa); S.secMeta = D; if (!D) return '';
  const v = SEC.metaLucroMes || 0, bola = n => `<i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${SEC_COR[n]};margin-right:7px"></i>`;
  const tab = D.pessoas.length ? `<div class="scroll"><table class="tb"><tr><th>Por mês</th><th>Matrículas</th><th>Receita gerada</th><th>Fica com a escola</th><th>Custo</th><th>Sobra</th><th>Lucro %</th></tr>${D.pessoas.map(x => { const fica = x.mens * D.porAluno, sb = fica - D.custo; return `<tr><td style="white-space:nowrap">${bola(x.n)}<b>${esc(x.n)}</b></td><td>${secF1(x.mens)}</td><td>${brl(Math.round(x.mens * SEC.ltv))}</td><td>${brl(Math.round(x.mens * D.porAluno))}</td><td>${brl(D.custo)}</td><td><b style="color:var(--${sb >= 0 ? 'ok' : 'bad'})">${brl(Math.round(sb))}</b></td><td>${fica ? Math.round(100 * sb / fica) + '%' : '—'}</td></tr>`; }).join('')}</table></div>
    <div style="margin:14px 16px 0;padding:10px 14px;border-left:4px solid #D97706;border-radius:6px;background:rgba(217,119,6,.10);font-size:13px;color:var(--ink);line-height:1.55"><b>Este valor não entra todo no mês.</b> É o que os alunos matriculados no mês pagam, em média, durante todo o tempo em que ficam na escola${SEC.auto && SEC.auto.permReal ? ` (cerca de ${Math.round(SEC.auto.permReal)} meses)` : ''}. No professor é diferente: a receita é a mensalidade que entra naquele mês.</div>
    <div class="pn-b" style="font-size:12.5px;color:var(--mute);line-height:1.55;padding-bottom:0">Receita gerada = matrículas × ${brl(SEC.ltv)}, o que um aluno paga em média enquanto fica. Fica com a escola = ${Math.round(SEC.margem * 100)}%, depois do professor. Lucro % = sobra ÷ o que fica com a escola. <b>Leia como estimativa:</b> conta toda matrícula de lead que ela atendeu, inclusive de quem viria de qualquer jeito, e as duas costumam atuar no mesmo aluno. Por isso, a soma é maior que o saldo de "A Secretaria se paga?", que só conta o que passou do último ano sem elas.</div>`
    : `<div class="pn-b" style="font-size:13px;color:var(--mute);padding-bottom:0">Os valores de cada uma aparecem quando ${esc(ano)} tiver um mês completo. Para ver o ano passado, troque o ano no seletor.</div>`;
  return `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Quanto cada uma gera por mês · ${esc(ano)}</h2></div>${tab}<div class="pn-b">
    <div style="display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-bottom:12px"><label for="secLucro" style="font-size:13px;font-weight:600">Lucro desejado por mês, por pessoa: R$</label><input id="secLucro" class="fin" type="number" inputmode="numeric" min="0" max="100000" step="500" value="${v}" style="width:120px"><button class="btn" id="secLucroSv" style="display:none">Salvar para a diretoria</button><span id="secLucroMsg" style="font-size:12px;color:var(--mute)">Mude o valor e a meta recalcula na hora.</span></div>
    <div id="secMetaOut">${secMetaCalc(D, v)}</div></div></div>`;
}
// Mês a mês: matrículas de cada uma, sobra do mês e se a dupla bateu o mínimo
function secMensal(R, ano, meses) {
  const D = S.secMeta; if (!D) return '';
  const atual = new Date().toISOString().slice(0, 7), eq = (SEC.equipe || []).map(n => String(n).split(' ')[0]);
  const de = (o, n) => Object.entries(o || {}).reduce((t, [k, v]) => t + (secNome(k) === n ? v : 0), 0);
  const L = meses.filter(m => m.startsWith(ano) && (!SEC.entrada || m >= SEC.entrada)).map(m => {
    const x = R.meses[m], q = eq.map(n => de(x.matr, n)), ativas = eq.filter(n => ['criou', 'atende', 'matr'].some(c => de(x[c], n) > 0)).length, t = q.reduce((a, b) => a + b, 0);
    return { m, q, t, ativas, sobra: t * D.porAluno - ativas * D.custo, aberto: m === atual };
  }).filter(x => x.ativas);
  if (!L.length) return '';
  S.secMensal = { L, eq, ano }; const v = S.secMin == null ? 10 : S.secMin;
  return `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Mês a mês: as duas batem o mínimo? · ${esc(ano)}</h2></div><div class="pn-b" style="padding-bottom:6px">
    <div style="display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center"><label for="secMin" style="font-size:13px;font-weight:600">Mínimo de matrículas por mês, as duas juntas:</label><input id="secMin" class="fin" type="number" inputmode="numeric" min="1" max="100" step="1" value="${v}" style="width:90px"><span style="font-size:12px;color:var(--mute)">Mude para simular. Não fica salvo.</span></div></div>
    <div id="secMensalOut">${secMensalCalc(S.secMensal, v, D)}</div></div>`;
}
function secMensalCalc(M0, min, D) {
  const mes = m => ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+m.slice(5) - 1] + '/' + m.slice(2, 4), { L, eq, ano } = M0;
  const fech = L.filter(x => !x.aberto), ok = fech.filter(x => x.t >= min).length, ent = L.find(x => x.m === SEC.entrada), neg = fech.filter(x => x.sobra < 0 && x !== ent), tot = L.reduce((t, x) => t + x.sobra, 0), porP = (min / eq.length) * D.porAluno - D.custo;
  const linhas = L.map(x => { const f = min - x.t, sit = f <= 0 ? '<b style="color:var(--ok)">Bateu</b>' : x.aberto ? '<span style="color:var(--mute)">Em andamento</span>' : `<b style="color:var(--bad)">${f === 1 ? 'Faltou 1' : 'Faltaram ' + f}</b>`; return `<tr><td>${mes(x.m)}${x === ent ? '<div style="font-size:11.5px;color:var(--mute)">mês de entrada</div>' : ''}</td>${x.q.map(v => `<td>${v}</td>`).join('')}<td><b>${x.t}</b></td><td><span style="color:var(--${x.sobra >= 0 ? 'ink' : 'bad'})">${brl(Math.round(x.sobra))}</span></td><td style="text-align:right">${sit}</td></tr>`; }).join('');
  return `<div class="scroll"><table class="tb"><tr><th>Mês</th>${eq.map(n => `<th>${esc(n)}</th>`).join('')}<th>Juntas</th><th>Sobra do mês</th><th style="text-align:right">Mínimo de ${min}</th></tr>${linhas}</table></div>
    <div class="pn-b" style="font-size:13px;color:var(--soft);line-height:1.55">${fech.length ? `<b>${ok} de ${fech.length} meses completos</b> bateram o mínimo de ${min}. ${neg.length ? `Em ${neg.length === 1 ? '1 mês' : neg.length + ' meses'} (${neg.map(x => mes(x.m)).join(', ')}), o que elas trouxeram não cobriu o custo.` : `Nenhum mês ${ent && ent.sobra < 0 ? 'depois da entrada ' : ''}ficou abaixo do custo.`} ` : ''}Somando ${esc(ano)}, a sobra é de <b>${brl(Math.round(tot / 100) * 100)}</b>, as duas juntas. Com o mínimo de ${min}, ${porP >= 0 ? `sobrariam ${brl(Math.round(porP))}` : `faltariam ${brl(Math.round(-porP))}`} por pessoa, por mês.
    <div style="font-size:12.5px;color:var(--mute);margin-top:6px">O mês é o da chegada do lead, não o da assinatura. Por isso, os meses mais recentes ainda podem subir, quando leads em aberto fecharem. É a mesma estimativa do quadro de cima.${ent ? ` Em ${mes(ent.m)}, a Secretaria começou no meio do mês, mas a conta cobra o custo do mês cheio.` : ''}</div></div>`;
}
function secMinLigar() {
  const i = $('#secMin'); if (!i || !S.secMensal) return;
  i.oninput = () => { const v = Math.round(Number(i.value)); if (!i.value.trim() || !(v >= 1 && v <= 100)) return; S.secMin = v; $('#secMensalOut').innerHTML = secMensalCalc(S.secMensal, v, S.secMeta); };
}
function secMetaLigar() {
  const i = $('#secLucro'), b = $('#secLucroSv'), msg = $('#secLucroMsg'); if (!i || !S.secMeta) return;
  let salvo = SEC.metaLucroMes || 0;
  const ler = () => { const v = Number(i.value); return i.value.trim() !== '' && isFinite(v) && v >= 0 && v <= 100000 ? v : null; };
  i.oninput = () => { const v = ler(); if (v == null) { b.style.display = 'none'; msg.textContent = 'Digite um valor de 0 a 100.000.'; return; } $('#secMetaOut').innerHTML = secMetaCalc(S.secMeta, v); const mud = v !== salvo; b.style.display = mud ? '' : 'none'; msg.textContent = mud ? 'Simulação: só você está vendo. Salve para virar a meta de todos.' : 'Mude o valor e a meta recalcula na hora.'; };
  b.onclick = async () => {
    const v = ler(); if (v == null) return; b.disabled = true;
    try { const w = F.writeBatch(db); w.set(F.doc(db, 'secretaria', 'meta'), assina({ lucroMes: v })); auditDoc(w, 'config', 'Alterou a meta da Secretaria', 'Retorno da Secretaria', '', ''); await w.commit(); salvo = v; SEC.metaLucroMes = v; b.style.display = 'none'; msg.textContent = 'Meta salva.'; }
    catch (e) { console.warn('meta', e); msg.textContent = e && e.code === 'permission-denied' ? 'Não salvou: falta publicar as regras novas no Firebase. A simulação continua funcionando.' : 'Não salvou. Confira a conexão e tente de novo.'; }
    b.disabled = false;
  };
}

function secTurnos(txt) {
  const faixa = t => { const o = []; String(t).split(',').forEach(p => { const [a, b] = p.split('-').map(Number); for (let i = a; i <= (isNaN(b) ? a : b); i++) o.push(i); }); return o; };
  return String(txt || '').split(';').map(x => x.trim()).filter(Boolean).map(x => {
    const [nome, dias, horas] = x.split(':'); const [h0, h1] = String(horas || '').split('-').map(Number);
    return { nome: (nome || '').trim(), dias: faixa(dias || ''), h0, h1 };
  }).filter(t => t.nome && t.dias.length && !isNaN(t.h0) && !isNaN(t.h1));
}

function secHoras(R, ano) {
  const H0 = (R.horas || {})[ano], ini = SEC.inicioAna || '2025-11';
  if (H0 && String(ano) < ini.slice(0, 4)) return '';
  const H = H0 && H0.ana ? { total: H0.ana, semDono: [], ana: [] } : null;   // só leads da Ana entram na hora em que a pessoa escreve
  if (!H || !H.total) return `<div class="pn" style="margin-bottom:16px"><div class="pn-b" style="font-size:13px;color:var(--mute)">O mapa de chegada dos leads aparece depois que o lerSecretaria rodar com a versão nova.</div></div>`;
  const T = secTurnos(R.turnos), PAL = ['#7C5CFF', '#0EA5A4', '#E0559A', '#D97706', '#3B82F6'];
  const corT = T.map((t, i) => SEC_COR[t.nome.split(' ')[0]] || PAL[i % PAL.length]);
  const turnoDe = (d, h) => T.findIndex(t => t.dias.includes(d) && h >= t.h0 && h < t.h1);
  const DIAS = [[1, 'Seg'], [2, 'Ter'], [3, 'Qua'], [4, 'Qui'], [5, 'Sex'], [6, 'Sáb'], [0, 'Dom']];
  const max = Math.max(1, ...H.total), tot = H.total.reduce((a, b) => a + b, 0);
  // resumo por turno e fora do expediente
  const grupos = T.map((t, i) => ({ nome: t.nome, cor: corT[i], n: 0, sd: 0, ana: 0, desc: `${t.dias.length === 5 && t.dias[0] === 1 ? 'seg a sex' : t.dias.map(d => DIAS.find(x => x[0] === d)[1].toLowerCase()).join(', ')}, ${t.h0}h–${t.h1}h` }));
  const fora = { noite: { nome: 'Dia útil, fora do horário', n: 0, sd: 0, ana: 0 }, sab: { nome: 'Sábado, fora do horário', n: 0, sd: 0, ana: 0 }, dom: { nome: 'Domingo', n: 0, sd: 0, ana: 0 } };
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) {
    const ix = d * 24 + h, v = H.total[ix]; if (!v) continue;
    const ti = turnoDe(d, h), g = ti >= 0 ? grupos[ti] : (d === 0 ? fora.dom : d === 6 ? fora.sab : fora.noite);
    g.n += v; g.sd += (H.semDono || [])[ix] || 0; g.ana += (H.ana || [])[ix] || 0;
  }
  const foraTot = fora.noite.n + fora.sab.n + fora.dom.n, pc = (a, b) => b ? Math.round(100 * a / b) : 0;
  // mapa
  const cel = (d, h) => {
    const v = H.total[d * 24 + h], ti = T.length ? turnoDe(d, h) : -1, a = v ? .12 + .88 * v / max : 0;
    return `<td title="${DIAS.find(x => x[0] === d)[1]} ${h}h: ${v} lead${v === 1 ? '' : 's'}${ti >= 0 ? ' · turno ' + esc(T[ti].nome) : T.length ? ' · fora do expediente' : ''}" style="padding:0;height:26px;min-width:22px;text-align:center;font-size:10.5px;color:${a > .55 ? '#fff' : 'var(--soft)'};background:${v ? `rgba(124,92,255,${a.toFixed(2)})` : 'transparent'};box-shadow:inset 0 -3px 0 ${ti >= 0 ? corT[ti] : 'transparent'};border:1px solid var(--line2)">${v || ''}</td>`;
  };
  const mapa = `<div class="scroll"><table style="border-collapse:collapse;width:100%"><tr><th></th>${Array.from({ length: 24 }, (_, h) => `<th style="font-size:10.5px;font-weight:500;color:var(--mute);padding:2px 0">${h}h</th>`).join('')}</tr>${DIAS.map(([d, n]) => `<tr><th style="font-size:12px;font-weight:500;color:var(--soft);text-align:right;padding-right:8px">${n}</th>${Array.from({ length: 24 }, (_, h) => cel(d, h)).join('')}</tr>`).join('')}</table></div>`;
  const leg = T.length ? `<div style="display:flex;flex-wrap:wrap;gap:14px;margin-top:10px;font-size:12px;color:var(--soft)">${grupos.map(g => `<span style="display:inline-flex;align-items:center;gap:6px"><span style="width:14px;height:3px;background:${g.cor};display:inline-block"></span>${esc(g.nome)} (${g.desc})</span>`).join('')}<span>sem traço = fora do expediente</span></div>` : '';
  const linha = (g, cor) => `<tr><td>${cor ? `<span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${cor};margin-right:7px"></span>` : ''}${esc(g.nome)}${g.desc ? `<div style="font-size:11.5px;color:var(--mute)">${g.desc}</div>` : ''}</td><td>${g.n}</td><td>${pc(g.n, tot)}%</td></tr>`;
  const tabela = T.length ? `<div class="scroll"><table class="tb"><tr><th>Quando chegou</th><th>Leads</th><th>% do total</th></tr>${grupos.map(g => linha(g, g.cor)).join('')}${Object.values(fora).map(g => linha(g, '#94A3B8')).join('')}</table></div>
    <div class="pn-b" style="font-size:13px;color:var(--soft);line-height:1.55"><b>${pc(foraTot, tot)}% dos leads da Ana em ${ano}</b> (${foraTot} de ${tot}) chegaram fora do expediente. Só entram aqui os leads que a Ana registra, porque o horário deles é o da mensagem. Lead cadastrado pela equipe tem o horário do cadastro, não o da chegada.</div>`
    : `<div class="pn-b" style="font-size:13px;color:var(--mute)">Para separar por turno, informe a escala em SEC_TURNOS nas Propriedades do script (ex.: Juliana:1-5:9-16;Isabella:1-5:16-22;Sábado:6:9-15).</div>`;
  return `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Quando os leads chegam pela Ana · ${ano}</h2><div class="r" style="font-size:12px;color:var(--mute)">pelo horário de criação no Emusys · ${tot} leads</div></div><div class="pn-b">${mapa}${leg}</div>${tabela}</div>`;
}

// Histórico de ações do CRM (tela do Emusys; a API não traz). Totais em SEC_HISTORICO, sem nomes de leads.
function secHistorico(R, ano) {
  const h = R.historico; const nada = { aviso: '', atuacao: '', feito: '', espera: '' }; if (!h) return nada;
  const outroAno = String(h.ano) !== String(ano); if (outroAno && String(ano) !== String(new Date().getFullYear())) return nada;
  // Validade da varredura manual: 30 dias depois da última
  const [dd, mm, aa] = String(h.ate).split('/').map(Number), vence = new Date(aa, mm - 1, dd + 30), hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const falta = Math.round((vence - hoje) / 864e5), venceTxt = vence.toLocaleDateString('pt-BR'), cv = falta < 0 ? '#C0262D' : falta <= 7 ? '#D97706' : '#0E8A5F';
  const situ = falta < 0 ? `Vencido há ${-falta} dia${falta === -1 ? '' : 's'}` : falta === 0 ? 'Vence hoje' : `Vence em ${falta} dia${falta === 1 ? '' : 's'}`;
  const selo = `<span style="display:inline-block;margin-left:8px;padding:2px 8px;border-radius:99px;font-size:10.5px;font-weight:700;letter-spacing:.05em;vertical-align:middle;color:#fff;background:#7C3AED">TESTE</span>`;
  const val = `<div class="r" style="font-size:12px;font-weight:600;color:${cv}">dados até ${esc(h.ate)} · ${falta < 0 ? 'venceu' : 'vence'} em ${venceTxt}</div>`;
  const aviso = `<div class="pn" style="margin-bottom:16px;border-left:4px solid ${cv}"><div class="pn-b" style="display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;font-size:13px;color:var(--soft);line-height:1.5"><span><b style="color:var(--ink)">Histórico do CRM</b>${selo}</span><b style="color:${cv}">${situ}</b><span>Última varredura: <b>${esc(h.ate)}</b></span><span>Próxima varredura: <b>${venceTxt}</b></span><span style="flex-basis:100%">${outroAno ? `Ainda não há varredura de ${esc(ano)}. Para ver os quadros da última, escolha ${esc(h.ano)} no seletor de ano.` : 'Os quadros com o selo TESTE não atualizam sozinhos: dependem de uma nova varredura no Emusys. O resto da página atualiza todo dia.'}</span></div></div>`;
  if (outroAno) return { ...nada, aviso };
  const pc = (a, b) => b ? Math.round(100 * a / b) : 0, hr = v => v == null ? '—' : v >= 48 ? (v / 24).toFixed(1).replace('.', ',') + ' dias' : String(v).replace('.', ',') + ' h';
  const nomes = Object.keys(h.horas), cor = n => SEC_COR[n] || '#3B3F8F';
  const mapa = `<div class="scroll"><table style="border-collapse:collapse;width:100%"><tr><th></th>${h.horas[nomes[0]].map((_, i) => `<th style="font-size:10.5px;font-weight:500;color:var(--mute);padding:2px 0">${i + h.h0}h</th>`).join('')}</tr>${nomes.map(n => { const mx = Math.max(1, ...h.horas[n]); return `<tr><th style="font-size:12px;font-weight:500;color:var(--soft);text-align:right;padding-right:8px">${esc(n)}</th>${h.horas[n].map((v, i) => `<td title="${esc(n)} ${i + h.h0}h: ${v} ações" style="position:relative;padding:0;height:30px;min-width:30px;text-align:center;font-size:11px;border:1px solid var(--line2)"><span style="position:absolute;inset:0;background:${cor(n)};opacity:${v ? (.08 + .5 * v / mx).toFixed(2) : 0}"></span><span style="position:relative;color:var(--ink)">${v || ''}</span></td>`).join('')}</tr>`; }).join('')}</table></div>`;
  const feito = `<div class="scroll"><table class="tb"><tr><th>O que fez no CRM</th>${nomes.map(n => `<th>${esc(n)}</th>`).join('')}</tr>${Object.entries(h.feito).map(([k, v]) => `<tr><td>${esc(k)}</td>${v.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const e = h.espera, esp = `<div class="scroll"><table class="tb"><tr><th>Lead da Ana chegou</th><th>Leads</th><th>Espera</th><th>Sem ação</th></tr>${e.chegada.map(c => `<tr><td>${esc(c[0])}</td><td>${c[1]}</td><td>${hr(c[3])}</td><td>${c[2]}</td></tr>`).join('')}</table></div>`;
  return { aviso, atuacao: `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Atuação no CRM por hora do dia, segunda a sexta · ${esc(ano)}${selo}</h2>${val}</div><div class="pn-b">${mapa}</div>
    <div class="pn-b" style="font-size:13px;color:var(--soft);line-height:1.55"><b>É trabalho de dupla:</b> das ${h.matr.total} matrículas criadas, ${h.matr.duas} (${pc(h.matr.duas, h.matr.total)}%) passaram pelas duas antes de fechar. Mostra o que foi registrado no Emusys; conversa no WhatsApp, recepção, salas e planilhas não aparecem aqui.</div></div>`, feito: `<div class="pn"><div class="pn-h"><h2>Quem faz o quê · ${esc(ano)}${selo}</h2>${val}</div>${feito}</div>`, espera: `<div class="pn"><div class="pn-h"><h2>Quanto o lead espera · ${esc(ano)}${selo}</h2>${val}</div>${esp}<div class="pn-b" style="font-size:12.5px;color:var(--soft);line-height:1.55">Tempo até a primeira ação registrada por uma pessoa. Metade dos leads espera até <b>${hr(e.med)}</b>; ${pc(e.h24, e.n)}% têm ação em 24 horas e ${e.sem} de ${e.n} não têm nenhuma. As horas de escola fechada contam na espera. Quem responde no WhatsApp e só registra depois aparece com espera maior que a real.</div></div>` };
}

