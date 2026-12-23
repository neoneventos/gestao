// Ponto Neon: app de registro de entrada e saída para o celular da escola.
// Regra de ouro: grava no aparelho primeiro; só dá por enviado quando o banco confirma; nunca apaga o que não foi enviado.
import { local, min } from './calc.js';
import { confere, novaSenha } from './pin.js';
const VERSAO = '2';
const $ = s => document.querySelector(s), A = $('#app');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hora = hm => hm.replace(':', 'h');

/* ---------- banco do aparelho ---------- */
let DB;
const abrir = () => new Promise((ok, no) => {
  const r = indexedDB.open('neon-ponto', 1);
  r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('marcas')) d.createObjectStore('marcas', { keyPath: 'id' }); if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta'); };
  r.onsuccess = () => { DB = r.result; DB.onversionchange = () => { DB.close(); DB = null; }; DB.onclose = () => { DB = null; }; ok(DB); }; r.onerror = () => no(r.error);
});
async function tx(loja, modo, f) {
  if (!DB) await abrir();
  return new Promise((ok, no) => {
    let t; try { t = DB.transaction(loja, modo, modo === 'readwrite' ? { durability: 'strict' } : undefined); } catch (e) { DB = null; return no(e); }
    const q = f(t.objectStore(loja)); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('gravação interrompida'));
  });
}
const ler = k => tx('meta', 'readonly', s => s.get(k)), pôr = (k, v) => tx('meta', 'readwrite', s => s.put(v, k));
const todas = () => tx('marcas', 'readonly', s => s.getAll()), guardar = m => tx('marcas', 'readwrite', s => s.put(m));

/* ---------- estado ---------- */
const S = { modo: null, pessoas: [], marcas: [], tela: 'inicio', p: null, tipo: '', pin: '', online: navigator.onLine, semNet: false, enviando: false, erro: '', desvio: null, ultimo: 0 };
const pendentes = () => S.marcas.filter(m => !m.enviado && m.modo === S.modo);
const doDia = (pid, dia) => S.marcas.filter(m => m.pessoa === pid && m.dia === dia && m.modo === S.modo).sort((a, b) => a.quando - b.quando);

/* ---------- envio ---------- */
let FB = null, usuario; // usuario: undefined = ainda não sei; null = fora; objeto = dentro
async function firebase() {
  if (FB) return FB;
  const b = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [a, u, d] = await Promise.all([import(b + 'firebase-app.js'), import(b + 'firebase-auth.js'), import(b + 'firebase-firestore-lite.js')]);
  const app = a.initializeApp(window.FIREBASE_CONFIG, 'ponto'), auth = u.getAuth(app); // app com nome próprio: o login daqui não se mistura com o do sistema
  const F = { u, d, auth, db: d.getFirestore(app) };
  await new Promise(ok => u.onAuthStateChanged(auth, x => { usuario = x; ok(); }));
  return FB = F;
}
const prazo = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('demorou'), { code: 'tempo' })), ms))]);
const email = () => usuario.email.toLowerCase();
let vez = Promise.resolve(), espera = 0;
const sincronizar = forcar => vez = vez.then(() => _sinc(forcar)).catch(e => console.warn('envio', e));
async function _sinc(forcar) {
  if (!S.modo) return;
  if (S.modo === 'teste') { // no teste não há banco: "envia" só para mostrar o comportamento
    if (S.semNet) return status(); for (const m of pendentes()) { await new Promise(r => setTimeout(r, 700)); if (S.semNet) break; const n = { ...m, enviado: Date.now() }; await guardar(n); Object.assign(m, n); } return status();
  }
  if (!forcar && Date.now() < espera) return;
  S.enviando = true; status();
  try {
    const f = await prazo(firebase(), 20000), d = f.d;
    if (!usuario) { S.erro = 'login'; return; }
    let recusado = null;
    for (const m of pendentes().sort((a, b) => a.seq - b.seq)) {
      const r = d.doc(f.db, 'ponto_marcacoes', m.id), envio = new Date();
      try {
        await prazo(d.setDoc(r, { pessoa: m.pessoa, tipo: m.tipo, dia: m.dia, hm: m.hm, hora: new Date(m.quando), enviadoEm: envio, seq: m.seq, versao: VERSAO, atualizadoPor: email(), atualizadoEm: d.serverTimestamp() }), 20000);
      } catch (e) {
        // Se a resposta se perdeu, o registro pode já estar lá: confere pelo código único antes de insistir.
        if (e.code !== 'permission-denied') throw e;
        const j = await prazo(d.getDoc(r), 20000); if (!j.exists() || j.data().hm !== m.hm || j.data().pessoa !== m.pessoa) { recusado = e; continue; } // continua guardado aqui; os outros seguem
      }
      const n = { ...m, enviado: Date.now() }; await guardar(n); Object.assign(m, n); status();
    }
    if (forcar || Date.now() - S.ultimo > 4.5 * 60e3) {
      // equipe atualizada + sinal de vida do aparelho (o sistema avisa se o celular sumir)
      const q = await prazo(d.getDocs(d.collection(f.db, 'ponto_pessoas')), 20000);
      const l = q.docs.map(x => ({ id: x.id, ...x.data() })).filter(x => x.ativo).map(x => ({ id: x.id, nome: x.nome, cor: x.cor, ordem: x.ordem || 0, sal: x.sal, codigo: x.codigo, tam: x.tam })).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome));
      await pôr('pessoas', l); S.pessoas = l;
      const ap = d.doc(f.db, 'ponto_aparelhos', email()), t0 = Date.now();
      await prazo(d.setDoc(ap, { pendentes: pendentes().length, horaAparelho: new Date(t0), versao: VERSAO, atualizadoPor: email(), atualizadoEm: d.serverTimestamp() }), 20000);
      const t1 = Date.now(), v = await prazo(d.getDoc(ap), 20000), srv = v.data().atualizadoEm.toMillis(); S.desvio = Math.round((t0 + t1) / 2 - srv);
      await pôr('desvio', S.desvio); S.ultimo = Date.now(); if (S.tela === 'inicio') inicio();
    }
    if (recusado) throw recusado; S.erro = ''; espera = 0;
  } catch (e) {
    console.warn('envio', e.code || e); S.erro = e.code === 'permission-denied' ? 'permissao' : 'rede'; espera = Date.now() + Math.min(5 * 60e3, espera ? 60e3 : 15e3);
  } finally { S.enviando = false; status(); }
}

/* ---------- telas ---------- */
const topo = volta => `<div class="topo"><img src="../logo-neon.png" alt="Neon"><span class="t">Ponto</span>${volta ? '<button data-v aria-label="Voltar">✕</button>' : '<button data-o aria-label="Opções">⚙</button>'}</div>${S.modo === 'teste' ? '<div class="teste">Demonstração: nada vai para o sistema</div>' : ''}`;
function ligar() { const v = $('[data-v]'), o = $('[data-o]'); if (v) v.onclick = inicio; if (o) o.onclick = opcoes; }
const LONGO = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: 'numeric', month: 'long' });
function relogio() { const h = $('#hr'); if (!h) return; const a = new Date(), l = local(a); h.textContent = l.hm; $('#dt').textContent = LONGO.format(a); if (h.dataset.dia !== l.dia) { h.dataset.dia = l.dia; if (h.dataset.pronto) inicio(); h.dataset.pronto = 1; } }
function status() {
  const f = $('#fe'); if (f) { const m = S.marcas.find(x => x.id === f.dataset.id); f.textContent = m && m.enviado ? '✓ Enviado ao sistema' : 'Salvo neste celular. Será enviado sozinho.'; }
  const s = $('#st'); if (!s) return; const n = pendentes().length, off = !S.online || (S.modo === 'teste' && S.semNet);
  s.className = 'stat' + (S.erro === 'login' || S.erro === 'permissao' ? ' erro' : n || (S.desvio != null && Math.abs(S.desvio) > 120000) ? ' pend' : '');
  const reg = n === 1 ? '1 registro salvo aqui' : n + ' registros salvos aqui';
  s.innerHTML = '<i></i><span>' + (S.erro === 'login' ? (n ? reg + '. ' : '') + 'Celular desconectado do sistema. Avise a direção.' : S.erro === 'permissao' ? (n ? reg + '. ' : '') + 'O sistema não aceitou o envio. Avise a direção.' : n && S.enviando ? 'Enviando…' : n ? reg + (off ? ', esperando a internet voltar' : ', tentando enviar') : S.desvio != null && Math.abs(S.desvio) > 120000 ? 'O relógio deste celular está errado. Avise a direção.' : off ? 'Sem internet. Pode registrar normalmente.' : 'Tudo enviado') + '</span>';
}
function inicio() {
  clearTimeout(volta); S.tela = 'inicio'; S.p = null; S.pin = ''; const h = local(new Date()).dia;
  A.innerHTML = topo() + `<div class="rel"><div class="h" id="hr"></div><div class="d" id="dt"></div></div>` +
    (S.pessoas.length ? `<p class="perg">Toque no seu nome</p><div class="pess">${S.pessoas.map(p => { const u = doDia(p.id, h).pop(); return `<button class="p" data-p="${esc(p.id)}"><div class="av" style="background:${/^#[0-9a-f]{6}$/i.test(p.cor) ? p.cor : '#7C6CFF'}">${esc(p.nome[0])}</div><div><b>${esc(p.nome.split(' ')[0])}</b><span>${u ? (u.tipo === 'entrada' ? 'Entrou às ' : 'Saiu às ') + hora(u.hm) : 'Sem registro hoje'}</span></div></button>`; }).join('')}</div>` : `<div class="cx"><h2>Falta cadastrar a equipe</h2><p>No Gestão Neon, abra Ponto › Equipe e escala. Depois toque em Atualizar.</p><button class="bt" id="at">Atualizar</button></div>`) + `<button class="stat" id="st"></button>`;
  ligar(); relogio(); status(); $('#st').onclick = () => { espera = 0; sincronizar(true); }; if ($('#at')) $('#at').onclick = () => sincronizar(true);
  A.querySelectorAll('[data-p]').forEach(b => b.onclick = () => senha(S.pessoas.find(p => p.id === b.dataset.p)));
}
let volta; const descanso = ms => { clearTimeout(volta); volta = setTimeout(inicio, ms); };
function senha(p) {
  S.tela = 'senha'; S.p = p; S.pin = ''; const u = doDia(p.id, local(new Date()).dia).pop(); S.tipo = u && u.tipo === 'entrada' ? 'saida' : 'entrada'; descanso(45000);
  A.innerHTML = topo(true) + `<div class="quem"><div class="av" style="background:${/^#[0-9a-f]{6}$/i.test(p.cor) ? p.cor : '#7C6CFF'}">${esc(p.nome[0])}</div><div><b>${esc(p.nome.split(' ')[0])}</b><div>${u ? (u.tipo === 'entrada' ? 'Entrou às ' : 'Saiu às ') + hora(u.hm) : 'Primeiro registro de hoje'}</div></div></div>
  <div class="seg" role="group" aria-label="Tipo de registro"><button data-t="entrada">Entrada</button><button data-t="saida">Saída</button></div>
  <div class="dots" id="dots"></div><div class="msg" id="msg" role="alert"></div>
  <div class="tec">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-n="${n}">${n}</button>`).join('')}<button class="vz" data-v2>Voltar</button><button data-n="0">0</button><button class="vz" data-x aria-label="Apagar">Apagar</button></div>`;
  ligar(); const segs = () => A.querySelectorAll('[data-t]').forEach(b => { b.classList.toggle('on', b.dataset.t === S.tipo); b.setAttribute('aria-pressed', b.dataset.t === S.tipo); b.onclick = () => { S.tipo = b.dataset.t; segs(); descanso(45000); }; }); segs(); pontos();
  $('[data-v2]').onclick = inicio; $('[data-x]').onclick = () => { S.pin = S.pin.slice(0, -1); pontos(); };
  A.querySelectorAll('[data-n]').forEach(b => b.onclick = () => tecla(b.dataset.n)); bloqueio();
}
const pontos = () => { const n = S.p.tam || 4; $('#dots').innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < S.pin.length ? 'on' : ''}"></i>`).join(''); $('#dots').setAttribute('aria-label', S.pin.length + ' de ' + n + ' números'); };
const tent = {};
async function bloqueio() { const t = tent[S.p.id] = tent[S.p.id] || (await ler('tent-' + S.p.id)) || { n: 0, ate: 0 }; const f = Math.ceil((t.ate - Date.now()) / 1000); if (f > 0 && f <= 300) { const m = $('#msg'); if (m && S.tela === 'senha') { m.textContent = `Muitas tentativas. Aguarde ${f} s.`; setTimeout(bloqueio, 1000); } return true; } if ($('#msg') && /Muitas/.test($('#msg').textContent)) $('#msg').textContent = ''; return false; }
let ocupado = false;
async function tecla(n) {
  som(); if (ocupado || S.pin.length >= (S.p.tam || 4)) return; descanso(45000); S.pin += n; pontos(); if (S.pin.length < (S.p.tam || 4)) return;
  ocupado = true; const agora = new Date(), p = S.p; // o horário que vale é o do último toque
  try {
    if (await bloqueio()) { S.pin = ''; pontos(); return; }
    const t = tent[p.id], certo = await confere(S.pin, p); S.pin = '';
    if (!certo) { t.n++; if (t.n % 5 === 0) t.ate = Date.now() + 30000 * Math.min(10, t.n / 5); await pôr('tent-' + p.id, t); pontos(); $('#msg').textContent = 'Senha incorreta. Tente de novo.'; $('#dots').classList.remove('treme'); void $('#dots').offsetWidth; $('#dots').classList.add('treme'); bloqueio(); return; }
    t.n = 0; t.ate = 0; await pôr('tent-' + p.id, t);
    const l = local(agora), rep = doDia(p.id, l.dia).filter(m => m.tipo === S.tipo).pop();
    if (rep && min(l.hm) - min(rep.hm) < 3 && !(await perguntar(`Você já registrou ${S.tipo === 'entrada' ? 'entrada' : 'saída'} às ${hora(rep.hm)}`, 'Registrar de novo?', 'Registrar de novo'))) return inicio();
    await registrar(p, S.tipo, agora);
  } catch (e) { console.error(e); aviso('Não foi possível salvar', 'Este registro NÃO foi feito. Anote o horário no papel e avise a direção.'); }
  finally { ocupado = false; }
}
async function registrar(p, tipo, quando) {
  const l = local(quando), seq = ((await ler('seq')) || 0) + 1;
  const m = { id: crypto.randomUUID(), modo: S.modo, pessoa: p.id, tipo, quando: quando.getTime(), dia: l.dia, hm: l.hm, seq, enviado: 0 };
  await pôr('seq', seq); await guardar(m); // só passa daqui quando o aparelho confirmou a gravação
  S.marcas.push(m); S.tela = 'fim'; bip(tipo); espera = 0; sincronizar();
  A.insertAdjacentHTML('beforeend', `<div class="fim ${tipo === 'saida' ? 's' : ''}" role="status"><svg viewBox="0 0 96 96" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><circle cx="48" cy="48" r="42" opacity=".35"/><path d="M29 50l13 13 26-29"/></svg><h1>${tipo === 'entrada' ? 'Entrada registrada' : 'Saída registrada'}</h1><div class="g">${l.hm}</div><p>${tipo === 'entrada' ? 'Bom trabalho, ' : 'Até a próxima, '}${esc(p.nome.split(' ')[0])}!</p><div class="e" id="fe" data-id="${m.id}"></div></div>`);
  status(); $('.fim').onclick = inicio; descanso(5000);
}
const caixa = (h, p, b) => { document.querySelectorAll('.pop').forEach(x => x.remove()); A.insertAdjacentHTML('beforeend', `<div class="fim pop" style="background:rgba(8,9,30,.94)"><div class="cx" style="width:100%;max-width:420px;text-align:left"><h2>${h}</h2><p>${p}</p>${b}</div></div>`); };
const perguntar = (h, p, sim) => new Promise(ok => { clearTimeout(volta); caixa(esc(h), esc(p), `<button class="bt" id="qs">${esc(sim)}</button><button class="bt sec" id="qn">Cancelar</button>`); const f = v => { $('.pop').remove(); ok(v); }; $('#qs').onclick = () => f(true); $('#qn').onclick = () => f(false); });
function aviso(h, p) { clearTimeout(volta); caixa(esc(h), esc(p), '<button class="bt" id="qs">Entendi</button>'); $('#qs').onclick = inicio; }
async function opcoes() {
  S.tela = 'opcoes'; descanso(120000); const n = pendentes();
  A.innerHTML = topo(true) + `<div class="cx"><h2>Este celular</h2><div class="lin"><span>Esperando envio</span><span>${n.length}</span></div><div class="lin"><span>Relógio</span><span>${S.desvio == null ? 'ainda não conferido' : Math.abs(S.desvio) <= 120000 ? 'certo' : 'diferença de ' + Math.round(Math.abs(S.desvio) / 60000) + ' min'}</span></div><div class="lin"><span>Versão</span><span>${VERSAO}</span></div>${n.map(m => `<div class="lin"><span>${esc((S.pessoas.find(p => p.id === m.pessoa) || { nome: '?' }).nome.split(' ')[0])}</span><span>${m.tipo === 'entrada' ? 'entrada' : 'saída'} ${m.dia.slice(8)}/${m.dia.slice(5, 7)} ${m.hm}</span></div>`).join('')}
  <button class="bt" id="ev">${S.modo === 'teste' ? (S.semNet ? 'Voltar a internet' : 'Simular queda de internet') : 'Enviar e atualizar agora'}</button><button class="bt sec" id="sai">${S.modo === 'teste' ? 'Sair da demonstração' : 'Desconectar este celular'}</button></div>`;
  ligar(); $('#ev').onclick = () => { if (S.modo === 'teste') { S.semNet = !S.semNet; sincronizar(); } else sincronizar(true); inicio(); };
  $('#sai').onclick = async () => {
    if (S.modo === 'real' && pendentes().length) return aviso('Ainda há registros para enviar', 'Conecte à internet e espere o envio antes de desconectar.');
    if (!(await perguntar(S.modo === 'teste' ? 'Sair da demonstração?' : 'Desconectar este celular?', S.modo === 'teste' ? 'Os registros de demonstração serão apagados.' : 'Para registrar de novo, será preciso entrar com o e-mail e a senha do aparelho.', 'Sair'))) return opcoes();
    if (S.modo === 'teste') for (const m of S.marcas.filter(x => x.modo === 'teste')) await tx('marcas', 'readwrite', s => s.delete(m.id)); else { try { const f = await prazo(firebase(), 15000); await f.u.signOut(f.auth); } catch (e) { return aviso('Sem internet', 'Conecte à internet para desconectar.'); } }
    await pôr('modo', null); location.reload();
  };
}
function entrar(msg) {
  S.tela = 'entrar'; clearTimeout(volta);
  const app = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  A.innerHTML = `<div class="topo"><img src="../logo-neon.png" alt="Neon"><span class="t">Ponto</span></div>${app ? '' : '<div class="cx"><h2>Instale antes de usar</h2><p style="margin:0">No iPhone, abra no Safari, toque em Compartilhar e em Adicionar à Tela de Início. Depois abra pelo ícone. Sem instalar, o iPhone pode apagar registros que não foram enviados.</p></div>'}
  <form class="cx" id="fl"><h2>Conectar ao sistema</h2><p>Feito uma vez só, pela direção.</p><label for="em">E-mail do aparelho</label><input id="em" type="email" autocomplete="username" required><label for="se">Senha</label><input id="se" type="password" autocomplete="current-password" required><div class="msg" id="msg" role="alert">${esc(msg || '')}</div><button class="bt" id="be">Conectar</button></form>
  <div class="cx"><h2>Só quer conhecer?</h2><p>A demonstração usa duas pessoas fictícias. As senhas são 1111 e 2222.</p><button class="bt sec" id="dm">Abrir a demonstração</button></div>`;
  $('#dm').onclick = async () => { const [a, b] = await Promise.all([novaSenha('1111'), novaSenha('2222')]); await pôr('demo', [{ id: 'demo-1', nome: 'Clara', cor: '#0EA5B7', ...a }, { id: 'demo-2', nome: 'Bia', cor: '#8B5CF6', ...b }]); await pôr('modo', 'teste'); comecar(); };
  $('#fl').onsubmit = async e => {
    e.preventDefault(); const b = $('#be'); b.disabled = true; b.textContent = 'Conectando…'; $('#msg').textContent = '';
    try {
      const f = await prazo(firebase(), 25000), c = await f.u.signInWithEmailAndPassword(f.auth, $('#em').value.trim(), $('#se').value); usuario = c.user;
      const me = await f.d.getDoc(f.d.doc(f.db, 'usuarios', email())); if (!me.exists() || me.data().perfil !== 'quiosque') { await f.u.signOut(f.auth); throw { code: 'perfil' }; }
      await pôr('modo', 'real'); await comecar();
    } catch (x) { const m = { 'auth/invalid-credential': 'E-mail ou senha incorretos.', 'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.', perfil: 'Este login não é o do aparelho de ponto. Use o e-mail com perfil Aparelho de ponto.', 'permission-denied': 'Login ainda não liberado no Gestão Neon, ou e-mail não confirmado.' }[x.code] || 'Não foi possível conectar. Confira a internet.'; if ($('#msg')) { $('#msg').textContent = m; b.disabled = false; b.textContent = 'Conectar'; } }
  };
}

/* ---------- som, tela acesa e início ---------- */
let ac; const audio = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) { } return ac; };
function tom(f, t0, d, v) { const a = audio(); if (!a) return; const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; g.gain.setValueAtTime(v, a.currentTime + t0); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + t0 + d); o.connect(g).connect(a.destination); o.start(a.currentTime + t0); o.stop(a.currentTime + t0 + d); }
const som = () => tom(620, 0, .05, .05), bip = t => { const n = t === 'entrada' ? [660, 880] : [880, 660]; tom(n[0], 0, .16, .25); tom(n[1], .15, .3, .25); if (navigator.vibrate) navigator.vibrate(120); };
let trava; async function acesa() { try { if ('wakeLock' in navigator && document.visibilityState === 'visible') trava = await navigator.wakeLock.request('screen'); } catch (e) { } }
async function comecar() {
  S.modo = await ler('modo'); S.marcas = await todas(); S.desvio = (await ler('desvio')) ?? null;
  if (!S.modo) return entrar();
  S.pessoas = (await ler(S.modo === 'teste' ? 'demo' : 'pessoas')) || []; if (S.modo === 'teste') S.desvio = null;
  inicio(); sincronizar(true);
  // enviados há mais de 90 dias saem do aparelho; não enviados nunca saem
  for (const m of S.marcas.filter(x => x.enviado && x.enviado < Date.now() - 90 * 864e5)) tx('marcas', 'readwrite', s => s.delete(m.id));
}
setInterval(relogio, 1000); setInterval(() => sincronizar(), 30000);
addEventListener('online', () => { S.online = true; espera = 0; status(); sincronizar(); }); addEventListener('offline', () => { S.online = false; status(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { S.online = navigator.onLine; acesa(); espera = 0; sincronizar(); if (S.tela === 'inicio' && S.modo) inicio(); } });
document.addEventListener('pointerdown', () => { audio(); if (!trava || trava.released) acesa(); });
if ('serviceWorker' in navigator) {
  const tinha = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').then(r => setInterval(() => r.update().catch(() => { }), 3600e3)).catch(e => console.warn('sw', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!tinha) return; const t = setInterval(() => { if ((S.tela === 'inicio' || S.tela === 'entrar') && !ocupado && !S.enviando) { clearInterval(t); location.reload(); } }, 1000); });
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
acesa(); comecar().catch(e => { console.error(e); A.innerHTML = '<div class="cx"><h2>Não foi possível abrir</h2><p>O armazenamento deste celular não respondeu. Feche o app e abra de novo. Se continuar, anote o horário no papel e avise a direção.</p><button class="bt" onclick="location.reload()">Tentar de novo</button></div>'; });
