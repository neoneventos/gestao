// Neon Gestão — sistema (versão 1: login, permissões, alunos do Emusys, registro de ações)
import * as F from './fb.js';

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
try { if (localStorage.getItem('neon-gestao-tema') === 'dark') document.documentElement.classList.add('dark'); } catch (e) { }

/* ---------- permissões ---------- */
const MODS = [['painel', 'Painel', 1], ['eventos', 'Eventos e escala', 0], ['tarefas', 'Tarefas', 0], ['cronograma', 'Cronograma', 1], ['pendencias', 'Pendências', 1], ['inscricoes', 'Inscrições e bandas', 0], ['financeiro', 'Financeiro', 0], ['alunos', 'Alunos e turmas', 1], ['auditoria', 'Registro de ações', 1], ['config', 'Configurações e permissões', 0]];
const LV = { N: 'Nenhum', V: 'Ver', E: 'Editar' };
const PROF = {
  admin: { n: 'Administrador', d: 'Acesso total, inclusive usuários, permissões e valores.', p: { painel: 'V', eventos: 'E', tarefas: 'E', cronograma: 'V', pendencias: 'V', inscricoes: 'E', financeiro: 'E', alunos: 'V', auditoria: 'V', config: 'E' } },
  gestor: { n: 'Gestor', d: 'Toca eventos, tarefas e inscrições; vê financeiro, alunos e o registro de ações.', p: { painel: 'V', eventos: 'E', tarefas: 'E', cronograma: 'V', pendencias: 'V', inscricoes: 'E', financeiro: 'V', alunos: 'V', auditoria: 'V', config: 'N' } },
  recepcao: { n: 'Recepção', d: 'Cuida das inscrições e pagamentos; vê eventos, tarefas e alunos. Sem financeiro.', p: { painel: 'V', eventos: 'V', tarefas: 'V', cronograma: 'V', pendencias: 'N', inscricoes: 'E', financeiro: 'N', alunos: 'V', auditoria: 'N', config: 'N' } }
};
const efetivas = (perfil, ajustes) => { const p = Object.assign({}, PROF[perfil].p); Object.entries(ajustes || {}).forEach(([m, v]) => p[m] = v); return p; };
const modName = m => (MODS.find(x => x[0] === m) || ['', m])[1];

/* ---------- estado ---------- */
const TELA = new URLSearchParams(location.search).get('tela');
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
  if (!sessionStorage.getItem('neon-login-' + email)) { sessionStorage.setItem('neon-login-' + email, '1'); registrar('config', 'Entrou no sistema', S.me.nome); }
  montarShell(); render();
}
F.onAuthStateChanged(auth, u => { S.user = u; S.me = null; S.alunos = null; S.ret = null; S.retValores = null; S.usuarios = null; S.audit = null; u ? entrar() : telaLogin(); });

/* ---------- shell ---------- */
const IC = { retencao: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-6"/>', painel: '<path d="M3 13h8V3H3zM13 21h8v-8h-8zM3 21h8v-6H3zM13 11h8V3h-8z"/>', eventos: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>', tarefas: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>', cronograma: '<path d="M3 6h10M7 12h12M5 18h8"/>', pendencias: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>', inscricoes: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>', financeiro: '<path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>', alunos: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>', auditoria: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>', config: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>' };
const ico = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${IC[k]}</svg>`;
const PAGES = [['Gestão de eventos', [['eventos', 'Eventos', 1], ['tarefas', 'Tarefas', 1], ['cronograma', 'Cronograma', 1], ['inscricoes', 'Inscrições', 1], ['financeiro', 'Financeiro']]], ['Gestão administrativa', [['painel', 'Painel'], ['alunos', 'Alunos e turmas'], ['retencao', 'Retenção 2026']]], ['Sistema', [['auditoria', 'Registro de ações'], ['config', 'Configurações']]]];
const PRONTOS = ['painel', 'financeiro', 'alunos', 'retencao', 'auditoria', 'config'];
const PAGEMOD = { retencao: 'alunos' };
const canPage = p => can(PAGEMOD[p] || p);
function montarShell() {
  document.body.innerHTML = `<div class="app"><aside class="side"><div class="brand"><img class="sym" src="favicon.png" alt="Neon"><div class="wm"><img src="logo-neon.png" alt="Neon"><div class="sys">Gestão Neon</div></div></div><div class="snav" id="snav"></div><div class="sfoot"><button class="mini-btn" id="miniBtn"></button><span class="ver">Versão 1 · dados reais</span></div></aside>
  <div><div class="top"><div class="crumb" id="crumb"></div><div style="margin-left:auto"></div>
  <button class="ibtn" id="theme" title="Tema claro ou escuro"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg></button>
  <div class="user"><span class="av" style="background:#4F46E5">${esc((S.me.nome || '?')[0])}</span><div><b>${esc(S.me.nome)}</b><div style="font-size:11px;color:var(--mute)">${esc(S.me.funcao || '')}${S.me.funcao ? ' · ' : ''}${esc(PROF[S.me.perfil].n)}</div></div><button class="btn sm" id="sair" style="margin-left:6px">Sair</button></div></div>
  <div class="content" id="main"></div></div></div><div class="scrim" id="scrim"></div><div class="drawer" id="drawer"></div><div class="toast" id="toast"></div>`;
  $('#theme').onclick = () => { const d = document.documentElement.classList.toggle('dark'); try { localStorage.setItem('neon-gestao-tema', d ? 'dark' : 'light'); } catch (e) { } };
  $('#sair').onclick = () => F.signOut(auth);
  $('#scrim').onclick = fecharGaveta;
  const miniTx = () => { const m = document.body.classList.contains('mini'); $('#miniBtn').innerHTML = m ? '»' : '« Recolher menu'; $('#miniBtn').title = m ? 'Expandir menu' : 'Recolher menu'; };
  $('#miniBtn').onclick = () => { const m = !document.body.classList.contains('mini'); document.body.classList.toggle('mini', m); try { localStorage.setItem('neon_menu_mini', m ? '1' : ''); } catch (e) { } miniTx(); };
  try { document.body.classList.toggle('mini', localStorage.getItem('neon_menu_mini') === '1'); } catch (e) { } miniTx();
  document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharGaveta(); });
}
function side() {
  $('#snav').innerHTML = PAGES.map(([g, it]) => [g, it.filter(i => canPage(i[0]))]).filter(x => x[1].length).map(([g, it]) => `<div class="sgrp">${g}</div>` + it.map(([k, l, breve]) => `<button class="sl ${S.page === k ? 'on' : ''}" data-p="${k}" title="${esc(l)}${breve ? ' (em breve)' : ''}" ${breve ? 'disabled style="opacity:.5;cursor:default"' : ''}>${ico(k)}<span>${l}</span>${breve ? '<span class="bdg" style="background:#3A3F7A">em breve</span>' : ''}</button>`).join('')).join('');
  document.querySelectorAll('[data-p]').forEach(b => { if (!b.disabled) b.onclick = () => { S.page = b.dataset.p; S.sub = 'visao'; render(); window.scrollTo(0, 0); }; });
  const n = { painel: 'Painel', financeiro: 'Financeiro', alunos: 'Alunos e turmas', retencao: 'Retenção 2026', auditoria: 'Registro de ações', config: 'Configurações' };
  $('#crumb').innerHTML = `Neon Gestão › <b>${n[S.page]}</b>`;
}
const M = () => $('#main');
const header = (t, sub, act) => `<div class="ph"><div><h1>${t}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="act">${act || ''}</div></div>`;
const carregando = () => { M().innerHTML = '<div class="empty" style="padding:60px">Carregando…</div>'; };
function render() {
  const chave = S.page + '|' + (S.page === 'alunos' ? S.sub : '');
  if (TELA !== 'retencao') { if (S._pop) S._pop = false; else if (!S._chave) history.replaceState({ page: S.page, sub: S.sub, d: 0 }, ''); else if (S._chave !== chave) { S._d = (S._d || 0) + 1; history.pushState({ page: S.page, sub: S.sub, d: S._d }, ''); } }
  S._chave = chave;
  if (S.page !== 'retencao' && document.body.classList.contains('foco')) document.body.classList.remove('foco');
  if (!PRONTOS.includes(S.page) || !canPage(S.page)) S.page = PRONTOS.find(p => canPage(p)) || 'painel';
  side();
  ({ painel, financeiro, alunos, retencao, auditoria, config })[S.page]();
}

/* ---------- Financeiro (painel financeiro dos eventos, embutido) ---------- */
const PAINEL_FIN = 'https://neoneventos.github.io/painel-financeiro/';
function financeiro() {
  M().innerHTML = header('Financeiro dos eventos', 'Painel da planilha "Controle Financeiro Eventos 2026" · atualiza sozinho a cada 10 minutos', `<a class="btn" style="text-decoration:none;color:inherit" href="${PAINEL_FIN}" target="_blank" rel="noopener">Abrir em tela cheia ↗</a>`) +
    `<div class="pn" style="padding:0;overflow:hidden"><iframe src="${PAINEL_FIN}" title="Painel financeiro dos eventos" style="display:block;width:100%;height:calc(100vh - 190px);min-height:560px;border:0" loading="lazy"></iframe></div>`;
}

/* voltar: botão voltar do navegador e clique esquerdo + direito juntos (como no Emusys) */
function voltar() {
  if ($('#drawer') && $('#drawer').classList.contains('open')) return fecharGaveta();
  if ((S._d || 0) > 0) history.back();
}
window.addEventListener('popstate', e => { const st = e.state; if (!st || !S.me) return; S.page = st.page; S.sub = st.sub || 'visao'; S._d = st.d || 0; S._pop = true; fecharGaveta(); render(); window.scrollTo(0, 0); });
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
  const q = F.query(F.collection(db, 'auditoria'), F.orderBy('em', 'desc'), F.limit(600));
  S.audit = (await F.getDocs(q)).docs.map(d => Object.assign({ id: d.id }, d.data()));
}

/* ---------- regras dos alunos ---------- */
const ativos = () => S.alunos.filter(a => a.status === 'ativa');
const faixa = i => i == null ? 'Sem idade' : i < 12 ? 'Kids (até 11)' : i < 18 ? 'Teens (12 a 17)' : 'Adultos (18+)';
const freq = a => { const r = (a.presencas || []).filter(x => x !== 'j'); return r.length ? Math.round(100 * r.filter(x => x === 'p').length / r.length) : null; };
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
async function painel() {
  if (!can('alunos')) { M().innerHTML = header(`Olá, ${esc(S.me.nome.split(' ')[0])}`, 'Bem-vindo ao Gestão Neon.') + '<div class="pn empty">Os módulos liberados para você aparecem no menu.</div>'; return; }
  carregando(); try { await carregarAlunos(); } catch (e) { return erro(e); }
  const at = ativos(); const rk = at.filter(risco); const mes = new Date().getMonth() + 1, hoje = new Date().getDate();
  const aniv = at.filter(a => a.anivMes === mes).sort((a, b) => a.anivDia - b.anivDia); const rev = at.filter(a => a.revisarCadastro);
  const dom = at.filter(a => cursosAt(a).some(c => c.local === 'Domicílio')).length;
  M().innerHTML = header(`Olá, ${esc(S.me.nome.split(' ')[0])}`, syncInfo()) +
    `<div class="g k5" style="margin-bottom:16px">
     <div class="pn kpi"><div class="l">Alunos ativos</div><div class="n">${at.length}</div><div class="d">${S.alunos.length - at.length} trancados</div></div>
     <div class="pn kpi"><div class="l">Matrículas ativas</div><div class="n">${at.reduce((s, a) => s + cursosAt(a).length, 0)}</div><div class="d">um aluno pode ter mais de um curso</div></div>
     <div class="pn kpi"><div class="l">Neon × Domicílio</div><div class="n">${at.length - dom} · ${dom}</div><div class="d">alunos com aula em domicílio: ${dom}</div></div>
     <div class="pn kpi"><div class="l">Pedem atenção</div><div class="n warn">${rk.length}</div><div class="d">frequência baixa ou faltas seguidas</div></div>
     <div class="pn kpi"><div class="l">Cadastro a revisar</div><div class="n bad">${rev.length}</div><div class="d">data de nascimento vazia ou improvável</div></div></div>
    <div class="g c11"><div class="pn"><div class="pn-h"><h2>Aniversariantes de ${MESES[mes - 1]}</h2><div class="r"><button class="btn sm" data-go="aniv">Ver todos</button></div></div>${aniv.length ? `<table class="tb">${aniv.slice(0, 8).map(a => `<tr class="cl" data-al="${a.id}"><td style="width:50px"><b>${pad(a.anivDia)}</b></td><td>${esc(a.nome)}${a.anivDia === hoje ? ' <span class="pill p-info">hoje</span>' : ''}</td><td>${esc(cursosAt(a).map(c => c.curso).join(', '))}</td></tr>`).join('')}</table>` : '<div class="empty">Nenhum este mês.</div>'}</div>
     <div class="pn"><div class="pn-h"><h2>Pedem atenção</h2><div class="r"><button class="btn sm" data-go="atencao">Ver todos</button></div></div>${rk.length ? `<table class="tb">${rk.sort((a, b) => (freq(a) || 0) - (freq(b) || 0)).slice(0, 8).map(a => `<tr class="cl" data-al="${a.id}"><td>${esc(a.nome)}</td><td>${fqHtml(a)}</td><td>${esc(cursosAt(a).map(c => c.professor.split(' ')[0]).join(', '))}</td></tr>`).join('')}</table>` : '<div class="empty">Ninguém em alerta.</div>'}</div></div>`;
  M().querySelectorAll('[data-go]').forEach(b => b.onclick = () => { S.page = 'alunos'; S.sub = b.dataset.go; render(); });
  M().querySelectorAll('[data-al]').forEach(r => r.onclick = () => gavetaAluno(r.dataset.al));
}

/* ---------- Alunos e turmas ---------- */
async function alunos() {
  carregando(); try { await carregarAlunos(); } catch (e) { return erro(e); }
  const A = S.alunos, at = ativos(); const rk = at.filter(risco); const rev = A.filter(a => a.revisarCadastro);
  const tabs = [['visao', 'Visão geral'], ['lista', 'Alunos'], ['agenda', 'Agenda e salas'], ['atencao', 'Atenção', rk.length], ['aniv', 'Aniversariantes'], ['revisar', 'Revisar cadastro', rev.length]];
  let body = '';
  if (S.sub === 'visao') {
    const byC = {}, byF = {};
    at.forEach(a => { byF[faixa(a.idade)] = (byF[faixa(a.idade)] || 0) + 1; cursosAt(a).forEach(c => { byC[c.curso] = (byC[c.curso] || 0) + 1; }); });
    const fs = at.map(freq).filter(x => x != null); const fm = fs.length ? Math.round(fs.reduce((t, x) => t + x, 0) / fs.length) : 0;
    const lim = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10); const novos = at.filter(a => desde(a) >= lim).length;
    const mes = new Date().getMonth() + 1; const an = at.filter(a => a.anivMes === mes).length;
    const FX = [['Kids (até 11)', '#F97316', 'Vídeo Clipe Kids, Recital Kids'], ['Teens (12 a 17)', '#8B5CF6', 'Neon Festival, Recital Teens'], ['Adultos (18+)', '#1F6BFF', 'Neon Festival, Práticas de Bandas'], ['Sem idade', '#CBD0E0', 'cadastro a revisar']];
    body = `<div class="g k5" style="margin-bottom:16px"><div class="pn kpi"><div class="l">Alunos ativos</div><div class="n">${at.length}</div><div class="d">${A.length - at.length} trancados · ${at.reduce((t, a) => t + cursosAt(a).length, 0)} matrículas</div></div><div class="pn kpi"><div class="l">Novos (30 dias)</div><div class="n ok">${novos}</div></div><div class="pn kpi"><div class="l">Frequência média</div><div class="n">${fm}%</div><div class="d">só presenças registradas</div></div><div class="pn kpi"><div class="l">Pedem atenção</div><div class="n warn">${rk.length}</div><div class="d">frequência baixa ou faltas seguidas</div></div><div class="pn kpi"><div class="l">Aniversariantes do mês</div><div class="n">${an}</div></div></div>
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
    body = `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Aulas por semana nas salas da Neon</h2><div class="r"><span class="src">quantidade de horários ocupados</span></div></div><div class="pn-b"><div class="hm" style="grid-template-columns:150px repeat(6,1fr)"><div></div>${D.map(d => `<div style="color:var(--mute)">${d[1]}</div>`).join('')}${salasNeon.map(s => `<div style="text-align:left;font-weight:600">${esc(s)}</div>` + D.map(d => { const n = cnt(s, d[0]); return `<div style="background:${n ? `rgba(79,70,229,${.15 + .75 * n / mx})` : 'var(--chip)'};color:${n / mx > .55 ? '#fff' : 'var(--ink)'}">${n}</div>`; }).join('')).join('')}</div></div></div>
    <div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Carga dos professores</h2><div class="r"><span class="src">horas-aula por semana</span></div></div><div class="pn-b">${lst.map(p => `<div class="hbar"><span class="nm" style="width:260px">${esc(p.n)}<small style="color:var(--mute)"> · ${p.alunos} alunos · ${p.aulas} aulas</small></span><div class="b"><i style="width:${p.h / mxc * 100}%;background:var(--brand)"></i></div><span class="v">${fh(p.h)}</span></div>`).join('')}<div style="font-size:12px;color:var(--mute);margin-top:10px">Turma conta uma vez só. Base para escalar professores nos eventos sem sobrecarregar.</div></div></div>
    <div class="pn"><div class="pn-h"><h2>Sábado na Neon, por horário</h2><div class="r"><span class="src">dia de ensaio dos eventos</span></div></div><div class="scroll"><table class="tb"><tr><th>Horário</th>${salasNeon.map(s => `<th>${esc(s)}</th>`).join('')}</tr>${horasSab.map(h => `<tr><td><b>${h}</b></td>${salasNeon.map(s => { const x = sl.find(y => y.dia === 'Sábado' && y.sala === s && y.hora === h); return `<td>${x ? `<span class="pill np" style="color:${corCurso(x.curso)}">${esc(x.curso)}${x.n > 1 ? ' · ' + x.n : ''}</span><div style="font-size:11px;color:var(--mute)">${esc(x.prof)}</div>` : '<span class="pill p-ok">Livre</span>'}</td>`; }).join('')}</tr>`).join('')}</table></div></div>`;
  }
  if (S.sub === 'atencao') {
    const nr = at.filter(a => a.naoRenova); const tr = A.filter(a => a.status !== 'ativa').sort((a, b) => a.nome.localeCompare(b.nome));
    body = `<div class="pn" style="margin-bottom:16px"><div class="pn-h"><h2>Alunos que pedem atenção</h2><div class="r"><span class="src">frequência abaixo de 65% ou 3 faltas seguidas</span></div></div><div class="scroll"><table class="tb"><tr><th>Aluno</th><th>Curso</th><th>Professor</th><th>Últimas aulas</th><th>Frequência</th><th>Faltas seguidas</th></tr>${rk.sort((a, b) => (freq(a) || 0) - (freq(b) || 0)).map(a => `<tr class="cl flag" data-al="${a.id}"><td><b>${esc(a.nome)}</b></td><td>${esc(cursosAt(a).map(c => c.curso).join(', '))}</td><td>${esc([...new Set(cursosAt(a).map(c => c.professor))].join(', '))}</td><td>${fqHtml(a)}</td><td class="${(freq(a) || 0) < 50 ? 'bad' : 'warn'}"><b>${freq(a) == null ? '—' : freq(a) + '%'}</b></td><td>${faltasSeg(a) || '—'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Ninguém em alerta.</td></tr>'}</table></div><div class="pn-b" style="font-size:12px;color:var(--mute)">O Emusys marca "ausente" por padrão em aula sem chamada; aqui só contam faltas registradas. Participar de um evento costuma reengajar o aluno: vale o professor convidar.</div></div>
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
function fecharGaveta() { const d = $('#drawer'), s = $('#scrim'); if (d) d.classList.remove('open'); if (s) s.classList.remove('open'); }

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
  `<div class="g" style="grid-template-columns:repeat(6,minmax(0,1fr));margin-bottom:16px">${kpi('Alunos na lista', L.length, f.sem ? '' : 'dois semestres')}${kpi('Contato feito', n('feito'), pc(n('feito'), L.length) + '% da lista', 'ok')}${kpi('Aguardando retorno', n('aguardando'), 'pendências de contato', 'warn')}${kpi('Risco de saída', n('risco'), 'sinalizaram que podem sair', 'bad')}${kpi('Saíram', n('saiu'), 'trancaram ou interromperam')}${kpi('Satisfação', media == null ? '—' : media.toFixed(1).replace('.', ','), notas.length ? `nota média · ${pc(prom, notas.length)}% deram 9 ou 10` : 'sem notas')}</div>
  <div class="g c11" style="margin-bottom:16px"><div class="pn"><div class="pn-h"><h2>Situação dos contatos</h2></div><div class="pn-b" style="display:flex;gap:20px;align-items:center">${donut(Object.keys(CAT).map(k => [CAT[k][0], n(k), CAT[k][1]]), 160).replace('>alunos<', '>na lista<')}<div class="legend" style="flex-direction:column;gap:7px">${Object.keys(CAT).filter(k => n(k)).map(k => `<span><i style="background:${CAT[k][1]}"></i><b>${n(k)}</b> ${CAT[k][0]} <span style="color:var(--mute)">· ${pc(n(k), L.length)}%</span></span>`).join('')}</div></div><div class="pn-b" style="font-size:12px;color:var(--mute);padding-top:0">Agrupado a partir da coluna Status, que é texto livre na planilha.</div></div>
  <div class="pn"><div class="pn-h"><h2>Satisfação (nota de 0 a 10)</h2><div class="r">${nps == null ? '' : `<span class="pill ${nps >= 75 ? 'p-ok' : nps >= 50 ? 'p-info' : 'p-warn'}">Índice ${nps}</span>`}</div></div><div class="pn-b">${barras({ 'Nota 10': notas.filter(x => x === 10).length, 'Nota 9': notas.filter(x => x >= 9 && x < 10).length, 'Nota 8': notas.filter(x => x >= 8 && x < 9).length, 'Nota 7': notas.filter(x => x >= 7 && x < 8).length, 'Até 6': detr, 'Sem nota': L.length - notas.length }, k => ({ 'Nota 10': '#0E8A5F', 'Nota 9': '#16A34A', 'Nota 8': '#F59E0B', 'Nota 7': '#F59E0B', 'Até 6': '#C0262D' }[k] || '#CBD5E1'), true)}<div style="font-size:12px;color:var(--mute);margin-top:8px">${prom} deram 9 ou 10 · ${neut} deram 7 ou 8 · ${detr} deram até 6. Índice = % de 9 e 10 menos % até 6 (de −100 a 100).</div></div></div></div>
  ${V ? `<div class="g" style="grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:16px">${kpi('Mensalidades da lista', brl(soma()), 'soma mensal')}${kpi('Em risco de saída', brl(soma('risco')), n('risco') + ' aluno(s)', 'bad')}${kpi('Aguardando retorno', brl(soma('aguardando')), n('aguardando') + ' aluno(s)', 'warn')}${kpi('Saíram', brl(soma('saiu')), 'receita mensal que deixou de entrar')}</div>` : ''}
  <div class="g c11" style="margin-bottom:16px"><div class="pn"><div class="pn-h"><h2>Por professor</h2></div><div class="scroll"><table class="tb"><tr><th>Professor</th><th>Alunos</th><th>Contato feito</th><th>Nota média</th><th>Aguardando</th><th>Risco</th><th>Saíram</th></tr>${Object.entries(P).sort((a, b) => b[1].n - a[1].n).map(([p, x]) => `<tr><td style="white-space:nowrap"><b>${esc(p)}</b></td><td>${x.n}</td><td>${pc(x.feito, x.n)}%</td><td>${x.notas.length ? (x.notas.reduce((t, v) => t + v, 0) / x.notas.length).toFixed(1).replace('.', ',') : '—'}</td><td>${x.ag || '—'}</td><td class="${x.risco ? 'bad' : ''}">${x.risco || '—'}</td><td>${x.saiu || '—'}</td></tr>`).join('')}</table></div></div>
  <div class="pn"><div class="pn-h"><h2>1º × 2º semestre</h2></div><table class="tb"><tr><th></th><th class="right">1º semestre</th><th class="right">2º semestre</th></tr>${[['Alunos na lista', r1.n, r2.n], ['Contato feito', r1.feito + '%', r2.feito + '%'], ['Nota média', r1.media, r2.media], ['Deram 9 ou 10', r1.prom + '%', r2.prom + '%'], ['Aguardando retorno', r1.ag, r2.ag], ['Saíram', r1.saiu, r2.saiu]].map(([l, a, b]) => `<tr><td>${l}</td><td class="right">${a}</td><td class="right"><b>${b}</b></td></tr>`).join('')}</table>
  <div class="pn-h" style="border-top:1px solid var(--line2)"><h2>Cruzamento com o Emusys</h2></div><div class="pn-b"><div style="display:flex;gap:10px;align-items:center"><div style="font-size:26px;font-weight:750">${fora.length}</div><div style="color:var(--soft)">alunos ativos no Emusys não estão na lista do 2º semestre</div><button class="btn sm" id="verFora" style="margin-left:auto">Ver lista</button></div></div></div></div>
  <div class="pn"><div class="tabs" style="margin:0 12px">${LISTAS.map(([k, l, arr]) => `<button data-li="${k}" class="${f.lista === k ? 'on' : ''}">${l}<span class="c">${arr ? arr.length : fora.length}</span></button>`).join('')}</div><div class="filters"><input class="fi s" id="rq" placeholder="Buscar aluno, curso ou professor" value="${esc(f.q)}"><span class="src" style="margin-left:auto">Clique num aluno para ver o comentário completo</span></div><div class="scroll">${tabela}</div></div>
  <div class="pn" id="pontos" style="margin-top:16px;scroll-margin-top:72px"><div class="pn-h"><h2>Pontos de atenção na planilha</h2><div class="r">${PT.length ? ['Erro', 'Atenção', 'Padronização'].filter(cnt).map(k => `<button class="pill ${NIV[k]}" data-pt="${f.pt === k ? '' : k}" style="border:0;cursor:pointer;${f.pt && f.pt !== k ? 'opacity:.45' : ''}">${cnt(k)} ${k === 'Erro' ? (cnt(k) === 1 ? 'erro' : 'erros') : k === 'Atenção' ? 'de atenção' : 'de padronização'}</button>`).join('') : '<span class="pill p-ok">Nada fora do padrão</span>'}</div></div>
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
    ${MODS.map(([m, l, vo]) => `<tr><td><b>${l}</b>${vo ? '<div style="font-size:11px;color:var(--mute)">só consulta</div>' : ''}</td>${U.map(u => { const v = (u.permissoes || {})[m] || 'N'; const ov = u.ajustes && u.ajustes[m]; return `<td style="text-align:center"><select class="pm ${v} ${ov ? 'ov' : ''}" data-u="${esc(u.id)}" data-m="${m}" ${ed ? '' : 'disabled'} title="${ov ? 'Ajustado. Perfil: ' + LV[PROF[u.perfil].p[m]] : 'Igual ao perfil'}">${(vo ? ['N', 'V'] : ['N', 'V', 'E']).map(o => `<option value="${o}" ${o === v ? 'selected' : ''}>${LV[o]}</option>`).join('')}</select></td>`; }).join('')}</tr>`).join('')}</table></div></div>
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

function erro(e) { console.error(e); M().innerHTML = `<div class="pn empty">Não foi possível carregar os dados.<br><small>${esc(e.code || e.message)}</small></div>`; }
