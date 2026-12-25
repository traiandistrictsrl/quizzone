/* Il quizzone di Natale: conduttore, giocatori con prenotazione, schermo TV.
   I dispositivi si parlano direttamente (WebRTC, libreria PeerJS): non serve un server tuo. */
(() => {
'use strict';
const PREFISSO = 'quizzone-natale-vt-';
const COLORI = ['#ff8a7a','#7cc7ff','#ffd84d','#8fe39b','#d3a6ff','#ffb35c','#6fe3d6','#ff9fd0','#c9dd62','#b8c4ff','#e8c39e','#a8e6ff'];
const NOMI = ['Le Renne','I Panettoni','Gli Elfi','I Pandori','Le Comete','I Torroni','Gli Zampognari','Le Befane','I Pupazzi di Neve','Gli Struffoli','I Re Magi','Le Palline'];
const LETT = 'ABCD';
const $app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const VER = window.VERSIONE || { n: 'anteprima', quando: '' };
const uid = () => Math.random().toString(36).slice(2, 9);
const mescola = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const MEM = window.QUIZZONE_MEM || 'quizzone.'; // l'anteprima usa memorie separate
const mem = {
  get(k, d) { try { const v = localStorage.getItem(MEM + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(MEM + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(MEM + k); } catch {} }
};
let tt; const toast = m => { const t = document.getElementById('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); };

/* ---------- suoni, vibrazione, schermo acceso ---------- */
let ac;
const sblocca = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch {} };
function suona(tipo) {
  if (!ac) return;
  const note = { buzz: [[330, 0, .12], [494, .1, .25]], ok: [[523, 0, .12], [659, .12, .12], [784, .24, .3]], no: [[196, 0, .2], [147, .2, .4]], tempo: [[220, 0, .5]] }[tipo];
  for (const [f, t, d] of note) { const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime + t; o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(.12, s); g.gain.exponentialRampToValueAtTime(.001, s + d); o.connect(g).connect(ac.destination); o.start(s); o.stop(s + d); }
}
let wl; const sveglio = async () => { try { wl = await navigator.wakeLock.request('screen'); } catch {} };
document.addEventListener('pointerdown', sblocca);

/* ---------- domande ---------- */
const TEMI = {}; // nome -> {cat, qs}
function leggi(testo, tema) {
  return testo.split('\n').map(r => r.trim()).filter(Boolean).map(r => {
    const kid = r[0] === '*', p = r.replace(/^\*/, '').split('|').map(x => x.trim()).filter(Boolean);
    return p.length < 2 ? null : { id: tema + '#' + p[0], tema, kid, t: p[0], a: p[1], w: p.slice(2, 5) };
  }).filter(Boolean);
}
const MIE = 'Le nostre domande';
function caricaTemi() {
  for (const k in TEMI) delete TEMI[k];
  for (const c of window.DOMANDE) for (const n in c.temi) TEMI[n] = { cat: c.cat, qs: leggi(c.temi[n], n) };
  const mie = leggi(mem.get('mie', ''), MIE); if (mie.length) TEMI[MIE] = { cat: MIE, qs: mie };
}
caricaTemi();

/* ---------- stato ---------- */
let ruolo = null;           // null | 'host' | 'client'
let H = null, C = null;     // stato del conduttore / del partecipante
const nuovoH = () => ({ step: 1, players: mem.get('players', []), size: 2, come: 'caso', nsq: 2, teams: [], topics: [], n: 15, bimbi: true, secs: 15, subito: true, opzioni: true, malus: false, risposta: 'voce', proietta: false,
  code: null, fase: 'setup', qs: [], i: 0, qf: 'pronta', out: [], buzz: null, esito: null, sba: [], vista: false, dati: [], annullata: false, spar: null });
const salva = () => { if (H && H.fase !== 'setup') mem.set('partita', { ...H, quando: Date.now() }); };
const giocatore = id => H.players.find(p => p.id === id);
const squadra = id => H.teams.find(t => t.id === id);
const haBimbo = t => t.members.some(id => giocatore(id)?.kid);
const D = () => H.qs[H.i];
const conOpz = () => (H.opzioni || H.risposta === 'tocco') && D().o.length > 1; // domanda con opzioni visibili
const aTocco = () => H.risposta === 'tocco' && conOpz();
const puo = t => (!H.spar || H.spar.includes(t.id)) && !H.out.includes(t.id) && (!D().kid || haBimbo(t));

/* ---------- squadre ---------- */
function divisione() { const n = H.players.length; return H.size === 1 ? n : Math.max(2, n % H.size > H.size / 2 ? Math.ceil(n / H.size) : Math.floor(n / H.size)); }
function descriviDivisione() {
  const n = H.players.length, k = divisione(), b = Math.floor(n / k), r = n % k;
  const f = (q, d) => `${q} ${q === 1 ? 'squadra' : 'squadre'} da ${d}`;
  return r ? `${f(r, b + 1)} e ${f(k - r, b)}` : f(k, b);
}
const nomeSquadra = i => NOMI[i] || 'Squadra ' + (i + 1);
function singoli() { H.teams = H.players.map((p, i) => ({ id: p.id, name: p.name, c: COLORI[i % COLORI.length], members: [p.id], pt: 0 })); }
function aCaso() {
  const k = divisione(), nomi = mescola(NOMI);
  H.teams = Array.from({ length: k }, (_, i) => ({ id: uid(), name: k <= nomi.length ? nomi[i] : nomeSquadra(i), c: COLORI[i % COLORI.length], members: [], pt: 0 }));
  // prima i bambini, così finiscono distribuiti tra le squadre
  const fila = [...mescola(H.players.filter(p => p.kid)), ...mescola(H.players.filter(p => !p.kid))];
  fila.forEach((p, i) => H.teams[i % k].members.push(p.id));
}
function aMano(k) {
  const v = H.teams; H.nsq = k;
  H.teams = Array.from({ length: k }, (_, i) => v[i] || { id: uid(), name: nomeSquadra(i), c: COLORI[i % COLORI.length], members: [], pt: 0 });
}

/* ---------- scelta delle domande ---------- */
function pesca() {
  const usate = new Set(mem.get('usate', [])), no = new Set(mem.get('contestate', []));
  const ordina = a => { const m = mescola(a); return [...m.filter(q => !usate.has(q.id)), ...m.filter(q => usate.has(q.id))]; };
  // giro tra gli argomenti, così nessuno domina
  const alterna = (temi, kid) => { const pile = mescola(temi).map(t => ordina(TEMI[t].qs.filter(q => q.kid === kid && !no.has(q.id)))); const nuove = [], vecchie = []; while (pile.some(p => p.length)) for (const p of pile) if (p.length) { const q = p.shift(); (usate.has(q.id) ? vecchie : nuove).push(q); } return [...nuove, ...vecchie]; };
  const temi = H.topics.filter(t => TEMI[t]);
  const grandi = alterna(temi, false), conBimbi = H.bimbi && H.teams.some(haBimbo);
  let piccoli = conBimbi ? alterna(temi, true) : [];
  if (conBimbi) piccoli = piccoli.concat(alterna(Object.keys(TEMI).filter(t => !temi.includes(t)), true));
  const out = [];
  while (out.length < H.n && (grandi.length || piccoli.length)) {
    const vuoleBimbo = conBimbi && out.length % 2 === 1;
    const q = (vuoleBimbo ? piccoli : grandi).shift(); if (!q) break;
    out.push({ ...q, o: q.w.length ? mescola([q.a, ...q.w]) : [] });
  }
  return out;
}
// una domanda in più, per sostituire quella contestata o per lo spareggio
function altra(kid) {
  const no = new Set([...H.qs.map(q => q.id), ...mem.get('contestate', [])]), usate = new Set(mem.get('usate', []));
  for (const temi of [H.topics, Object.keys(TEMI)]) {
    const c = mescola(temi.flatMap(t => TEMI[t]?.qs || []).filter(q => q.kid === kid && !no.has(q.id)));
    const q = c.find(q => !usate.has(q.id)) || c[0]; if (q) return { ...q, o: q.w.length ? mescola([q.a, ...q.w]) : [] };
  }
  return null;
}
const inTesta = () => { const m = Math.max(...H.teams.map(t => t.pt)); return H.teams.filter(t => t.pt === m); };
const nomi = v => v.map(t => t.name).join(v.length > 2 ? ', ' : ' e ');
const disponibili = () => { const g = H.topics.reduce((s, t) => s + (TEMI[t]?.qs.filter(q => !q.kid).length || 0), 0); return H.bimbi && H.teams.some(haBimbo) ? g * 2 : g; };

/* ---------- rete: conduttore ---------- */
let peer = null, conns = new Map(), rete = 'giu', retry;
const opzPeer = () => window.QUIZZONE_PEER || {};
function apriStanza(ripresa) {
  clearTimeout(retry); if (peer) { const p = peer; peer = null; p.destroy(); }
  conns.clear(); rete = 'giu';
  if (!H.code) H.code = String(Math.floor(1000 + Math.random() * 9000));
  const p = peer = new Peer(PREFISSO + H.code, opzPeer());
  p.on('open', () => { if (p !== peer) return; rete = 'su'; disegna(); });
  p.on('connection', c => {
    c.on('data', m => { if (p === peer && m && typeof m === 'object') daGiocatore(c, m); });
    const via = () => { if (conns.delete(c)) { if (H?.fase === 'attesa') disegna(); diffondi(); } };
    c.on('close', via); c.on('error', via);
  });
  p.on('disconnected', () => { if (p !== peer) return; rete = 'giu'; disegna(); retry = setTimeout(() => { if (p === peer && !p.destroyed) { try { p.reconnect(); } catch {} } }, 1500); });
  p.on('error', e => {
    if (p !== peer) return;
    if (e.type === 'unavailable-id') { if (!ripresa) H.code = null; retry = setTimeout(() => p === peer && apriStanza(ripresa), ripresa ? 2500 : 50); }
    else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { rete = 'giu'; disegna(); retry = setTimeout(() => p === peer && !p.open && apriStanza(true), 4000); }
  });
}
function daGiocatore(c, m) {
  const info = conns.get(c);
  if (info) info.visto = Date.now();
  if (m.k === 'ciao') { conns.set(c, { dev: m.dev, pid: m.pid || null, tv: !!m.tv, visto: Date.now() }); if (H.fase === 'attesa' || H.fase === 'gioco') disegna(); diffondi(); }
  else if (m.k === 'ping') { try { c.send({ k: 'pong' }); } catch {} }
  else if (m.k === 'buzz' && info?.pid && H.fase === 'gioco' && m.i === H.i) {
    const t = H.teams.find(t => t.members.includes(info.pid)); if (t) prenota(t.id, info.pid);
  }
  else if (m.k === 'risposta' && H.fase === 'gioco' && m.i === H.i && H.qf === 'prenotata' && aTocco() && info?.pid && info.pid === H.buzz.pid) scegli(m.v);
}
setInterval(() => { if (ruolo !== 'host') return; let v = false; for (const [c, i] of conns) if (Date.now() - i.visto > 12000) { conns.delete(c); try { c.close(); } catch {} v = true; } if (v) { if (H.fase === 'attesa') disegna(); diffondi(); } }, 4000);
function pubblico() {
  const online = new Set([...conns.values()].map(i => i.pid));
  const s = { k: 'stato', v: VER.n, fase: H.fase, i: H.i, tot: H.qs.length, qf: H.qf, out: H.out, malus: H.malus,
    teams: H.teams.map(t => ({ id: t.id, name: t.name, c: t.c, pt: t.pt, kid: haBimbo(t), members: t.members.map(id => { const p = giocatore(id); return { id, name: p.name, kid: p.kid, on: online.has(id) }; }) })) };
  const q = D(); s.spar = H.spar; s.annullata = H.annullata;
  if (H.fase === 'gioco' && q) {
    s.q = { tema: q.tema, kid: q.kid };
    if (H.qf !== 'pronta') { s.q.t = q.t; if (conOpz()) s.q.o = q.o; s.tocco = aTocco(); s.sba = H.sba; }
    if (H.qf === 'svelata') { s.q.a = q.a; s.esito = H.esito; }
    if (H.buzz) s.buzz = { team: H.buzz.team, chi: H.buzz.chi, pid: H.buzz.pid, ms: Math.max(0, H.buzz.fine - Date.now()) };
  }
  return s;
}
function diffondi(ev) { if (!H) return; const s = pubblico(); if (ev) s.ev = ev; for (const c of conns.keys()) { try { c.open && c.send(s); } catch {} } }
function cambia(ev) { salva(); diffondi(ev); disegna(); if (ev) suona(ev); }

/* ---------- regole della partita ---------- */
function prenota(tid, pid) {
  if (H.qf !== 'aperta') return; const t = squadra(tid); if (!t || !puo(t)) return;
  H.qf = 'prenotata'; H.buzz = { team: tid, pid, chi: pid ? giocatore(pid).name : null, fine: Date.now() + H.secs * 1000 };
  scaduto = false; cambia('buzz');
}
function scegli(v) { if (H.qf !== 'prenotata' || !D().o.includes(v) || H.sba.includes(v)) return; giudica(v === D().a, v); }
function giudica(ok, scelta) {
  if (H.qf !== 'prenotata') return; const t = squadra(H.buzz.team);
  const da = d => { t.pt += d; H.dati.push([t.id, d]); };
  if (ok) { da(10); H.esito = { ok: true, team: t.id }; H.qf = 'svelata'; H.buzz = null; segnaUsata(); cambia('ok'); return; }
  if (H.malus && !H.spar) da(-5);
  H.out.push(t.id); H.buzz = null; if (scelta) H.sba.push(scelta);
  const ultima = conOpz() && H.sba.length >= D().o.length - 1; // è rimasta solo quella giusta
  if (H.teams.some(puo) && !ultima && !H.vista) H.qf = 'aperta'; else { H.qf = 'svelata'; H.esito = { ok: false }; segnaUsata(); }
  cambia('no');
}
function segnaUsata() { mem.set('usate', [...new Set([...mem.get('usate', []), D().id])].slice(-3000)); }
let scaduto = false;
// chi risponde toccando e lascia scadere il tempo, sbaglia
setInterval(() => { if (ruolo === 'host' && H.fase === 'gioco' && H.qf === 'prenotata' && H.buzz.pid && aTocco() && Date.now() > H.buzz.fine + 800) giudica(false); }, 300);
setInterval(() => {
  const el = document.querySelector('[data-tempo]'); if (!el) return;
  const fine = ruolo === 'host' ? H?.buzz?.fine : C?.fine; if (!fine) return;
  const s = Math.max(0, Math.ceil((fine - Date.now()) / 1000)); el.textContent = s || 'Tempo!';
  if (!s && !scaduto) { scaduto = true; suona('tempo'); }
}, 200);

/* ---------- rete: partecipante ---------- */
let cp = null, cc = null, cr;
const DEV = mem.get('dev') || (() => { const d = uid() + uid(); mem.set('dev', d); return d; })();
function entra(code, dati = {}) {
  ruolo = 'client'; C = { code, pid: null, tv: false, s: null, rete: 'giu', visto: 0, err: null, ...dati }; collega(); disegna();
}
function collega() {
  clearTimeout(cr); if (cp) { const o = cp; cp = null; o.destroy(); } cc = null;
  if (!C) return; C.rete = 'giu'; C.visto = Date.now();
  const p = cp = new Peer(opzPeer());
  const riprova = ms => { clearTimeout(cr); cr = setTimeout(() => p === cp && collega(), ms); };
  riprova(12000);
  p.on('open', () => {
    if (p !== cp) return; const c = cc = p.connect(PREFISSO + C.code, { reliable: true });
    c.on('open', () => { if (c !== cc) return; clearTimeout(cr); C.rete = 'su'; C.err = null; C.visto = Date.now(); saluta(); });
    c.on('data', m => {
      if (c !== cc || !C || !m) return; C.visto = Date.now(); if (m.k !== 'stato') return;
      const prima = C.s; C.s = m; C.fine = m.buzz ? Date.now() + m.buzz.ms : null;
      if (C.pid && !m.teams.some(t => t.members.some(x => x.id === C.pid))) { C.pid = null; }
      if (m.ev) { if (m.ev === 'buzz') scaduto = false; if (C.tv) suona(m.ev); else if (m.ev === 'buzz' && navigator.vibrate) navigator.vibrate(120); }
      if (!prima || m.i !== prima.i || m.qf !== prima.qf) C.premuto = C.scelta = false;
      disegna();
    });
    c.on('close', () => { if (c === cc) { C.rete = 'giu'; disegna(); riprova(1000); } });
  });
  p.on('error', e => { if (p !== cp || !C) return; C.rete = 'giu'; C.err = e.type === 'peer-unavailable' ? 'Non trovo la partita ' + C.code + '. Controlla il codice; se il conduttore è uscito un attimo, continuo a riprovare.' : 'Connessione assente: riprovo da solo.'; disegna(); riprova(3000); });
}
const saluta = () => { if (!/[?&]tv=1/.test(location.search)) mem.set('io', { code: C.code, pid: C.pid, tv: C.tv }); try { cc?.send({ k: 'ciao', dev: DEV, pid: C.pid, tv: C.tv }); } catch {} };
setInterval(() => { if (ruolo !== 'client' || !C || C.rete !== 'su') return; try { cc.send({ k: 'ping' }); } catch {} if (Date.now() - C.visto > 9000) { C.rete = 'giu'; disegna(); collega(); } }, 3000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return; if (ruolo) sveglio();
  if (ruolo === 'client' && C && Date.now() - C.visto > 4000) collega();
  if (ruolo === 'host' && H.fase !== 'setup' && peer && (peer.disconnected || peer.destroyed)) apriStanza(true);
});

/* ---------- pezzi di schermo ---------- */
const pressa = (act, val, txt, on) => `<button class="chip" data-a="${act}" data-v="${esc(val)}" aria-pressed="${!!on}">${esc(txt)}</button>`;
const piede = (h) => `<div class="piede"><div class="row">${h}</div></div>`;
const cartaDomanda = (q, risp, { act, sba = [], scelta } = {}) => `<div class="carta ${q.kid ? 'kid' : ''}"><div class="tema">${esc(q.tema)}${q.kid ? ', domanda per bambini' : ''}</div>
  <div class="testo">${esc(q.t)}</div>${q.o?.length ? `<ol class="opz">${q.o.map((o, i) => { const no = sba.includes(o), c = [risp && o === q.a && 'giusta', no && 'sba', act && !no && 'tocca', scelta === o && 'scelta'].filter(Boolean).join(' '), d = `<b>${LETT[i]}</b><span>${esc(o)}</span>`; return `<li class="${c}">${act && !no ? `<button data-a="${act}" data-v="${esc(o)}">${d}</button>` : d}</li>`; }).join('')}</ol>` : ''}
  ${risp ? `<div class="risp">Risposta: ${esc(q.a)}</div>` : ''}</div>`;
const cartaTema = q => `<div class="carta ${q.kid ? 'kid' : ''}"><div class="tema">Prossimo argomento${q.kid ? ', per bambini' : ''}</div><div class="testo">${esc(q.tema)}</div></div>`;
const classifica = (teams, mod) => `<table class="punti">${[...teams].sort((a, b) => b.pt - a.pt).map(t => `<tr style="--c:${t.c}"><td class="pal"><i></i></td><td>${esc(t.name)}</td>${mod ? `<td style="width:104px"><button class="mini" data-a="punti" data-v="${t.id}:-5" aria-label="Togli 5 punti a ${esc(t.name)}">−</button> <button class="mini" data-a="punti" data-v="${t.id}:5" aria-label="Aggiungi 5 punti a ${esc(t.name)}">+</button></td>` : ''}<td class="n">${t.pt}</td></tr>`).join('')}</table>`;
const podio = teams => { const m = Math.max(...teams.map(t => t.pt)), v = teams.filter(t => t.pt === m); return `<div class="vince"><p>${v.length > 1 ? 'Parità! Vincono' : 'Vince'}</p><div class="disp">${v.map(t => esc(t.name)).join(' e ')}</div><p>con ${m} punti</p></div>`; };

function vHome() {
  const p = mem.get('partita'), io = mem.get('io');
  const riprendi = p && Date.now() - p.quando < 12 * 3600e3;
  return `<section style="margin-top:9vh"><h1>Il quizzone<br>di Natale</h1><p class="tenue" style="margin-top:16px">Uno conduce, gli altri si prenotano dal proprio telefono. Il primo che preme risponde.</p></section>
  <section class="stack"><button class="btn pri" data-a="conduco">Conduco io</button>
  ${riprendi ? `<button class="btn" data-a="riprendi">Riprendi la partita ${esc(p.code)}</button>` : ''}</section>
  <section><label class="l" for="cod">Partecipo: codice della partita</label><div class="row"><input id="cod" type="text" inputmode="numeric" maxlength="4" autocomplete="off" value="${esc(io?.code || '')}"><button class="btn fix" style="width:auto" data-a="entra">Entra</button></div></section>
  ${installabile ? `<button class="btn" data-a="installa">Installa sul dispositivo</button>` : ''}
  ${/iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone ? `<p class="tenue picc">Per installarlo su iPhone: apri in Safari, tocca Condividi, poi "Aggiungi alla schermata Home".</p>` : ''}`;
}

const passi = n => `<div class="passi" role="img" aria-label="Passo ${n} di 4">${[1, 2, 3, 4].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;
function vGiocatori() {
  return `${passi(1)}<h2>Chi gioca?</h2><p class="tenue">Scrivi i nomi, uno per riga o separati da virgole.</p>
  <textarea id="nomi" aria-label="Nomi dei giocatori" placeholder="Anna, Marco, Giulia"></textarea>
  <button class="btn" data-a="aggiungi" style="margin-top:10px">Aggiungi</button>
  <section>${H.players.length ? `<h3>${H.players.length} giocatori</h3><p class="tenue picc">Segna i bambini: avranno domande più facili, in giallo.</p>` : ''}
  ${H.players.map(p => `<div class="voce"><span class="nome">${esc(p.name)}</span><button class="${p.kid ? 'bimbo' : 'mini'}" style="min-height:44px" data-a="bimbo" data-v="${p.id}" aria-pressed="${p.kid}">Bambino</button><button class="mini" data-a="togli" data-v="${p.id}" aria-label="Togli ${esc(p.name)}">✕</button></div>`).join('')}</section>
  ${piede(`<button class="btn fix" data-a="esci">Esci</button><button class="btn pri" data-a="passo" data-v="2" ${H.players.length < 2 ? 'disabled' : ''}>Squadre</button>`)}`;
}
function vSquadre() {
  const n = H.players.length, tag = [[1, 'Ognuno per sé'], [2, 'Coppie'], [3, 'Da 3'], [4, 'Da 4'], [5, 'Da 5'], [6, 'Da 6']].filter(([k]) => k === 1 || n >= k * 2 || (k === 2 && n >= 3));
  const liberi = H.players.filter(p => !H.teams.some(t => t.members.includes(p.id)));
  return `${passi(2)}<h2>Le squadre</h2>
  <section style="margin-top:14px"><label class="l">Come si gioca</label><div class="chips">${tag.map(([k, t]) => pressa('size', k, t, H.size === k)).join('')}</div></section>
  ${H.size === 1 ? `<p>Ogni giocatore fa squadra da solo.</p>` : `
  <section><label class="l">Chi le forma</label><div class="chips">${pressa('come', 'caso', 'A caso', H.come === 'caso')}${pressa('come', 'mano', 'Le scelgo io', H.come === 'mano')}</div>
  <p class="tenue picc" style="margin-top:10px">${n} giocatori: ${descriviDivisione()}.</p></section>
  ${H.come === 'caso' ? `<button class="btn" data-a="mescola">Rimescola</button>` : `<div class="row"><span>Numero di squadre</span><button class="mini fix" data-a="nsq" data-v="-1" aria-label="Una squadra in meno">−</button><b class="fix">${H.teams.length}</b><button class="mini fix" data-a="nsq" data-v="1" aria-label="Una squadra in più">+</button></div>
  <section>${H.players.map(p => `<div class="voce"><span class="nome">${esc(p.name)} ${p.kid ? '<span class="bimbo">bambino</span>' : ''}</span><select data-c="assegna" data-v="${p.id}" aria-label="Squadra di ${esc(p.name)}" style="width:52%"><option value="">Scegli squadra</option>${H.teams.map(t => `<option value="${t.id}" ${t.members.includes(p.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>`).join('')}</section>`}
  <section class="stack">${H.teams.map(t => `<div class="squadra" style="--c:${t.c}"><input type="text" maxlength="24" data-c="nomesq" data-v="${t.id}" value="${esc(t.name)}" aria-label="Nome della squadra"><div>${t.members.map(id => esc(giocatore(id).name)).join(', ') || '<span class="tenue">Ancora nessuno</span>'}</div></div>`).join('')}</section>`}
  ${H.size > 1 && liberi.length ? `<p>Senza squadra: ${liberi.map(p => esc(p.name)).join(', ')}.</p>` : ''}
  ${piede(`<button class="btn fix" data-a="passo" data-v="1">Indietro</button><button class="btn pri" data-a="passo" data-v="3" ${squadreOk() ? '' : 'disabled'}>Argomenti</button>`)}`;
}
const squadreOk = () => H.teams.filter(t => t.members.length).length >= 2 && H.players.every(p => H.teams.some(t => t.members.includes(p.id)));
let aperte = new Set();
function vTemi() {
  const cats = [...window.DOMANDE.map(c => [c.cat, c.ico, Object.keys(c.temi)]), ...(TEMI[MIE] ? [[MIE, '✍️', [MIE]]] : [])];
  return `${passi(3)}<h2>Di che cosa si parla?</h2><p class="tenue">Tocca una categoria per prenderla tutta, poi togli gli argomenti che non vuoi.</p><p><b>${H.topics.length} argomenti scelti, ${H.topics.reduce((x, t) => x + TEMI[t].qs.length, 0)} domande</b> su ${Object.values(TEMI).reduce((x, t) => x + t.qs.length, 0)}.</p>
  <div class="chips">${pressa('tutti', '1', 'Tutti', false)}${pressa('tutti', '0', 'Nessuno', false)}${pressa('sorpresa', '1', 'Sorprendimi', false)}</div>
  <section>${cats.map(([c, ico, temi]) => {
    const k = temi.filter(t => H.topics.includes(t)).length, giu = aperte.has(c), nq = temi.reduce((x, t) => x + TEMI[t].qs.length, 0);
    return `<div class="cat"><div class="cat-r"><button class="cat-b" role="checkbox" data-a="cat" data-v="${esc(c)}" aria-checked="${k === temi.length ? 'true' : k ? 'mixed' : 'false'}"><i>${k === temi.length ? '✓' : k ? '–' : ''}</i><span><b>${ico} ${esc(c)}</b><small>${k && k < temi.length ? `${k} argomenti su ${temi.length}` : `${temi.length === 1 ? '1 argomento' : temi.length + ' argomenti'}, ${nq} domande`}</small></span></button>${temi.length > 1 ? `<button class="mini" data-a="apricat" data-v="${esc(c)}" aria-expanded="${giu}">${giu ? 'Chiudi' : 'Vedi'}</button>` : ''}</div>${giu && temi.length > 1 ? `<div class="chips">${temi.map(t => pressa('tema', t, t, H.topics.includes(t))).join('')}</div>` : ''}</div>`; }).join('')}
  <details data-cat="_mie" ${aperte.has('_mie') ? 'open' : ''}><summary><h3>Aggiungi domande vostre</h3></summary><p class="tenue picc">Una per riga: Domanda|Giusta|Sbagliata|Sbagliata|Sbagliata. Con * davanti è per bambini. Le sbagliate sono facoltative.</p><textarea id="mie" aria-label="Domande vostre" placeholder="In che anno si sono sposati i nonni?|1968|1971|1965|1970">${esc(mem.get('mie', ''))}</textarea><button class="btn" data-a="mie" style="margin:10px 0 18px">Salva le nostre domande</button></details></section>
  ${piede(`<button class="btn fix" data-a="passo" data-v="2">Indietro</button><button class="btn pri" data-a="passo" data-v="4" ${H.topics.length ? '' : 'disabled'}>Durata</button>`)}`;
}
const spunta = (k, t, s) => `<label class="check"><input type="checkbox" data-c="opz" data-v="${k}" ${H[k] ? 'checked' : ''}><span><b>${t}</b><br><span class="tenue picc">${s}</span></span></label>`;
function vDurata() {
  const d = disponibili(), bimbi = H.players.some(p => p.kid), senza = H.teams.filter(t => t.members.length && !haBimbo(t));
  return `${passi(4)}<h2>Quanto deve durare?</h2>
  <section style="margin-top:14px"><label class="l">Domande</label><div class="chips">${[10, 15, 20, 30, 50, 100].map(n => pressa('n', n, n, H.n === n)).join('')}</div>${d < H.n ? `<p style="margin-top:10px">Con questi argomenti arrivi a ${d} domande. Aggiungine altri per averne ${H.n}.</p>` : ''}</section>
  <section><label class="l">Secondi per rispondere dopo la prenotazione</label><div class="chips">${[5, 10, 15, 20, 30].map(n => pressa('secs', n, n, H.secs === n)).join('')}</div></section>
  <section><label class="l">Come si risponde</label><div class="chips">${pressa('risposta', 'voce', 'A voce', H.risposta === 'voce')}${pressa('risposta', 'tocco', 'Toccando la risposta', H.risposta === 'tocco')}</div><p class="tenue picc" style="margin-top:10px">${H.risposta === 'tocco' ? 'Chi si prenota tocca una delle quattro opzioni sul suo telefono e il gioco corregge da solo. Se scade il tempo, è sbagliato.' : 'Chi si prenota risponde a voce e decidi tu.'}</p></section>
  <section>${spunta('proietta', 'Proietto il mio schermo sulla TV', 'Nasconde la risposta esatta e le domande non ancora uscite. Se rispondono a voce, tocchi l\'opzione che dicono e il gioco corregge.')}
  ${bimbi ? spunta('bimbi', 'Domande per bambini', 'Una su due, in giallo. Si prenotano solo le squadre con un bambino.' + (senza.length ? ' Restano fuori: ' + senza.map(t => esc(t.name)).join(', ') + '.' : '')) : ''}
  ${H.risposta === 'voce' ? spunta('opzioni', 'Mostra quattro opzioni', 'Se togli la spunta si risponde a memoria.') : ''}
  ${spunta('subito', 'Prenotazioni aperte subito', 'Se togli la spunta le apri tu, dopo aver letto la domanda.')}
  ${spunta('malus', 'Penalità', 'Chi sbaglia perde 5 punti. Chi indovina ne prende 10.')}</section>
  ${piede(`<button class="btn fix" data-a="passo" data-v="3">Indietro</button><button class="btn pri" data-a="stanza">Apri la partita</button>`)}`;
}
const linkGioco = () => !window.QUIZZONE_DEMO && /^https?:$/.test(location.protocol) ? location.href.split(/[?#]/)[0] + '?partita=' + H.code : null;
function vAttesa() {
  const on = new Set([...conns.values()].map(i => i.pid)), tv = [...conns.values()].filter(i => i.tv).length, l = linkGioco(); let qr = '';
  if (l && window.qrcode) { const q = qrcode(0, 'M'); q.addData(l); q.make(); qr = `<div class="qr">${q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}</div>`; }
  return `<div class="top"><h2>Fate entrare tutti</h2>${statoRete()}</div>
  <p class="tenue">${l ? 'Inquadrate il QR, oppure aprite il gioco e scrivete il codice.' : 'Scrivete questo codice nel gioco.'}</p>
  <div class="codice" role="img" aria-label="Codice ${H.code}">${[...H.code].map(c => `<b>${c}</b>`).join('')}</div>${qr}
  ${l ? `<button class="btn" data-a="condividi">Manda il link</button><button class="btn" data-a="finestra" style="margin-top:10px">Apri il tabellone in un'altra finestra</button><p class="tenue picc" style="margin-top:8px">Il tabellone non mostra mai la risposta prima del tempo. Va bene per un computer collegato alla TV; su una smart TV apri il gioco dal browser e scrivi il codice.</p>` : ''}
  <section><h3>Collegati: ${H.players.filter(p => on.has(p.id)).length} su ${H.players.length}${tv ? ', più la TV' : ''}</h3><p class="tenue picc">Ne basta uno per squadra. Chi non ha il telefono può alzare la mano: lo prenoti tu.</p>
  <div class="stack">${H.teams.map(t => `<div class="squadra" style="--c:${t.c}"><b>${esc(t.name)}</b><div>${t.members.map(id => (on.has(id) ? '✓ ' : '') + esc(giocatore(id).name)).join(', ')}</div></div>`).join('')}</div></section>
  ${piede(`<button class="btn fix" data-a="modifica">Modifica</button><button class="btn pri" data-a="via">Si comincia</button>`)}`;
}
const statoRete = () => `<span class="stato ${rete === 'su' ? '' : 'giu'}">${rete === 'su' ? 'Partita ' + H.code : 'Senza rete'}</span>`;
function vConduci() {
  const q = D(), ult = H.i === H.qs.length - 1, pari = ult && H.qf === 'svelata' && inTesta().length > 1, opz = conOpz(), sv = H.qf === 'svelata', vedo = !H.proietta || H.vista || sv;
  const testa = `<div class="top"><h3>${H.spar ? 'Spareggio' : `Domanda ${H.i + 1} di ${H.qs.length}`}</h3>${statoRete()}</div>${H.spar ? `<p>Giocano solo ${esc(nomi(H.spar.map(squadra)))}. Chi indovina vince.</p>` : ''}${H.annullata && H.qf === 'pronta' ? '<p><b>Domanda annullata.</b> Eccone un\'altra.</p>' : ''}`;
  const carta = H.proietta && H.qf === 'pronta' ? cartaTema(q) : cartaDomanda({ ...q, o: opz ? q.o : [] }, vedo, { act: H.qf === 'prenotata' && opz ? 'scelta' : null, sba: H.sba });
  let chi = '', h = '';
  if (H.qf === 'pronta') h += `${H.proietta ? '' : '<p class="tenue">Solo tu vedi la domanda.</p>'}<button class="btn pri" data-a="esce">Fai uscire la domanda</button>`;
  if (H.qf === 'letta') h += `<button class="btn pri" data-a="apri">Apri le prenotazioni</button>`;
  if (H.qf === 'aperta') h += `<p><b>Prenotazioni aperte.</b> Aspetto il primo.</p><section><h3>Ha alzato la mano?</h3><p class="tenue picc">Tocca chi si è prenotato a voce.</p><div class="chips">${H.teams.map(t => `<button class="chip" data-a="mano" data-v="${t.id}" ${puo(t) ? '' : 'disabled style="opacity:.4"'}>${esc(t.name)}</button>`).join('')}</div></section><button class="btn" data-a="svela">Nessuno la sa: mostra la risposta</button>`;
  if (H.qf === 'prenotata') {
    const t = squadra(H.buzz.team), daTel = aTocco() && H.buzz.pid;
    chi = `<div class="chi pop" style="--c:${t.c}"><div>Risponde${q.kid ? ' un bambino di' : ''}</div><div class="disp">${esc(t.name)}</div>${H.buzz.chi && H.buzz.chi !== t.name ? `<div>Ha premuto ${esc(H.buzz.chi)}</div>` : ''}<div class="tempo" data-tempo>${H.secs}</div></div>`;
    if (opz) h += `<p>${daTel ? 'Sceglie dal suo telefono. Se serve, puoi toccare tu l\'opzione.' : 'Tocca l\'opzione che dicono: il gioco corregge.'}</p>`;
    if (vedo && !daTel) h += `<div class="row"><button class="btn ok" data-a="giusto">Giusto</button><button class="btn no" data-a="sbagliato">Sbagliato</button></div>`;
    else if (!opz) h += `<button class="btn pri" data-a="scopri">Scopri la risposta</button>`;
    else h += `<button class="btn" data-a="sbagliato">Non risponde: passa agli altri</button>`;
    h += `<button class="link" data-a="annulla">Annulla la prenotazione</button>`;
  }
  if (sv) h += `<p style="margin-top:16px"><b>${H.esito?.ok ? '10 punti a ' + esc(squadra(H.esito.team).name) + '.' : 'Nessun punto.'}</b></p><button class="btn pri" data-a="avanti">${!ult ? 'Prossima domanda' : pari ? 'Spareggio tra ' + esc(nomi(inTesta())) : 'Vai alla classifica finale'}</button>${pari ? '<button class="btn" data-a="pari" style="margin-top:14px">Chiudi in parità</button>' : ''}`;
  if (H.qf !== 'pronta') h += `<button class="link" data-a="contesta">Domanda contestata: annulla e cambia</button>`;
  const occhio = `<button class="link" data-a="proietta">${H.proietta ? 'Non sto più proiettando: mostrami le risposte' : 'Sto proiettando: nascondi le risposte'}</button>`;
  return `${testa}<div class="griglia"><div>${carta}${chi}</div><div style="margin-top:16px">${h}<section><h3>Classifica</h3>${classifica(H.teams, true)}</section>${occhio}<br><button class="link" data-a="fine">Chiudi la partita adesso</button></div></div>`;
}
const vFine = () => podio(H.teams) + classifica(H.teams) + `<section class="stack"><button class="btn pri" data-a="rivincita">Rivincita, stesse squadre</button><button class="btn" data-a="modifica">Cambia squadre o argomenti</button><button class="btn" data-a="esci">Esci</button></section>`;

function vPartecipa() {
  const s = C.s;
  if (!s) return `<section style="margin-top:12vh"><h2>Mi collego alla partita ${esc(C.code)}</h2><p class="tenue">${esc(C.err || 'Un momento.')}</p><button class="btn" data-a="lascia">Torna all'inizio</button></section>`;
  const giu = C.rete !== 'su' ? `<p class="stato giu">Collegamento perso, rientro da solo.</p>` : '';
  if (!C.pid && !C.tv) return `${giu}<h2>Chi sei?</h2><p class="tenue">Tocca il tuo nome. Un telefono per squadra può bastare.</p>
    <div class="stack">${s.teams.map(t => `<div class="squadra" style="--c:${t.c}"><b>${esc(t.name)}</b><div class="chips" style="margin-top:8px">${t.members.map(m => `<button class="chip" data-a="sono" data-v="${m.id}">${esc(m.name)}${m.on ? ' ✓' : ''}</button>`).join('')}</div></div>`).join('')}</div>
    <section><button class="btn" data-a="tv">Usa questo schermo come tabellone (TV)</button></section><button class="link" data-a="lascia">Torna all'inizio</button>`;
  const mia = s.teams.find(t => t.members.some(m => m.id === C.pid)), pren = s.buzz && s.teams.find(t => t.id === s.buzz.team);
  const box = pren ? `<div class="chi pop" style="--c:${pren.c}"><div>${mia && pren.id === mia.id ? (s.tocco ? (s.buzz.pid === C.pid ? 'Tocca la risposta qui sopra!' : 'Tocca a voi!') : 'Tocca a voi, rispondete a voce!') : 'Si è prenotato per primo'}</div><div class="disp">${esc(pren.name)}</div>${s.buzz.chi && s.buzz.chi !== pren.name ? `<div>${esc(s.buzz.chi)}</div>` : ''}<div class="tempo" data-tempo></div></div>` : '';
  const vinc = s.esito ? `<p class="disp" style="font-size:24px;margin:16px 0">${s.esito.ok ? '10 punti a ' + esc(s.teams.find(t => t.id === s.esito.team).name) : 'Nessuno ha indovinato'}</p>` : '';
  const testa = `${giu}<div class="top"><h3>${mia ? esc(mia.name) + ', ' + mia.pt + ' punti' : 'Il quizzone di Natale'}</h3>${s.fase === 'gioco' ? `<span class="tenue">${s.spar ? 'Spareggio' : `${s.i + 1} di ${s.tot}`}</span>` : ''}</div>${s.fase === 'gioco' && s.annullata && s.qf === 'pronta' ? '<p><b>Domanda contestata e annullata.</b> Ne arriva un\'altra.</p>' : ''}${s.fase === 'gioco' && s.spar && s.qf === 'pronta' ? `<p><b>Spareggio</b> tra ${esc(nomi(s.teams.filter(t => s.spar.includes(t.id))))}.</p>` : ''}`;
  if (s.fase === 'fine') return giu + podio(s.teams) + classifica(s.teams);
  if (s.fase !== 'gioco') return `${testa}<section><h2>${C.tv ? 'Tabellone pronto' : 'Ci sei!'}</h2><p class="tenue">Aspettiamo che il conduttore dia il via.</p>${C.tv ? `<div class="codice">${[...C.code].map(c => `<b>${c}</b>`).join('')}</div><section>${classifica(s.teams)}</section>` : ''}</section><button class="link" data-a="cambia">${C.tv ? 'Non usare come tabellone' : 'Non sono io, cambia nome'}</button>`;
  const mioTurno = pren && s.tocco && s.buzz.pid && s.buzz.pid === C.pid && !C.scelta && C.rete === 'su';
  const carta = s.qf === 'pronta' ? cartaTema(s.q) : cartaDomanda(s.q, s.qf === 'svelata', { act: mioTurno ? 'rispondo' : null, sba: s.sba, scelta: C.scelta });
  if (C.tv) return `${testa}<div class="griglia"><div>${carta}${box}${vinc}</div><div><h3>Classifica</h3>${classifica(s.teams)}</div></div>`;
  let pul = '';
  if (s.qf !== 'svelata' && !pren) {
    const fuori = s.out.includes(mia.id), nobimbo = s.q.kid && !mia.kid, escluso = s.spar && !s.spar.includes(mia.id), on = s.qf === 'aperta' && !escluso && !fuori && !nobimbo && !C.premuto && C.rete === 'su';
    pul = `<button class="buzz" data-buzz ${on ? '' : 'disabled'}>${on ? 'Mi prenoto!' : escluso ? 'Spareggio: fate il tifo' : fuori ? 'Avete già risposto' : nobimbo ? 'Tocca ai bambini' : C.premuto ? 'Inviato' : 'Aspetta'}</button>`;
  }
  return `${testa}${carta}${box}${vinc}${pul}${s.qf === 'svelata' ? classifica(s.teams) : ''}`;
}

let ultimo = '';
function disegna() {
  document.body.classList.toggle('tv', !!(ruolo === 'client' ? C?.tv : ruolo === 'host' && H.proietta && H.fase === 'gioco'));
  let h, chiave;
  if (!ruolo) { h = vHome(); chiave = 'home'; }
  else if (ruolo === 'client') { h = vPartecipa(); chiave = 'c' + C.pid + C.s?.fase + C.s?.i + (C.s?.qf === 'pronta'); }
  else if (H.fase === 'setup') { h = [vGiocatori, vSquadre, vTemi, vDurata][H.step - 1](); chiave = 's' + H.step; }
  else { h = { attesa: vAttesa, gioco: vConduci, fine: vFine }[H.fase](); chiave = H.fase + H.i; }
  if (ruolo === 'client' && C.s && C.s.v !== VER.n) h = `<div class="avviso"><b>Il conduttore usa la versione ${esc(C.s.v || 'precedente')}, qui c'è la ${esc(VER.n)}.</b> Se qualcosa non torna, ricaricate la pagina su tutti e due.<button class="btn" data-a="ricarica">Ricarica questa</button></div>` + h;
  h += `<p class="ver">Versione ${esc(VER.n)}${VER.quando ? ', pubblicata il ' + esc(VER.quando) : ''}</p>`;
  $app.innerHTML = h; if (chiave !== ultimo) { ultimo = chiave; scrollTo(0, 0); }
}

/* ---------- azioni ---------- */
function vaiA(n) {
  if (n === 2) { if (H.size > 1 && H.players.length < 3) H.size = 1; const ids = H.players.map(p => p.id).sort().join(), ora = H.teams.flatMap(t => t.members).sort().join(); if (ids !== ora) rifai(); if (H.size === 1) singoli(); }
  if (n === 3) H.teams = H.teams.filter(t => t.members.length);
  H.step = n; disegna();
}
function rifai() { if (H.size === 1) singoli(); else if (H.come === 'caso') aCaso(); else { H.teams = []; aMano(Math.max(2, divisione())); } }
function comincia() { H.qs = pesca(); if (!H.qs.length) return toast('Non ci sono domande per questi argomenti.'); H.i = 0; H.spar = null; H.teams.forEach(t => t.pt = 0); H.fase = 'gioco'; pronta(); }
function pronta(annullata = false) { H.annullata = annullata; H.dati = []; H.qf = 'pronta'; H.out = []; H.sba = []; H.vista = false; H.buzz = null; H.esito = null; if (D().kid && !H.teams.some(puo)) D().kid = false; cambia(); }
function chiudi() { clearTimeout(retry); clearTimeout(cr); if (peer) { const p = peer; peer = null; p.destroy(); } if (cp) { const p = cp; cp = null; p.destroy(); } conns.clear(); cc = null; ruolo = null; H = C = null; if (location.search) history.replaceState(null, '', location.pathname); disegna(); }
let installabile = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installabile = e; if (!ruolo) disegna(); });

const conferma = {}; // doppio tocco per le azioni che chiudono la partita
const sicuro = (k, m) => { if (Date.now() - (conferma[k] || 0) < 4000) { conferma[k] = 0; return true; } conferma[k] = Date.now(); toast(m); return false; };
const A = {
  ricarica() { location.reload(); },
  conduco() { ruolo = 'host'; H = nuovoH(); sveglio(); disegna(); },
  riprendi() { ruolo = 'host'; H = { ...nuovoH(), ...mem.get('partita') }; if (H.buzz) H.buzz.fine = Date.now() + H.secs * 1000; sveglio(); apriStanza(true); disegna(); },
  entra() { const c = document.getElementById('cod').value.replace(/\D/g, ''); if (c.length !== 4) return toast('Il codice ha 4 cifre.'); sveglio(); entra(c); },
  async installa() { installabile.prompt(); await installabile.userChoice; installabile = null; disegna(); },
  esci() { if (H?.fase === 'fine') mem.del('partita'); chiudi(); },
  lascia() { mem.del('io'); chiudi(); },
  aggiungi() {
    const nuovi = document.getElementById('nomi').value.split(/[\n,;]+/).map(x => x.trim().slice(0, 24)).filter(Boolean), dop = [];
    for (const n of nuovi) { if (H.players.some(p => p.name.toLowerCase() === n.toLowerCase())) dop.push(n); else H.players.push({ id: uid(), name: n, kid: false }); }
    mem.set('players', H.players); disegna(); if (dop.length) toast('Già in elenco: ' + dop.join(', ')); else if (!nuovi.length) toast('Scrivi almeno un nome.');
  },
  bimbo(v) { const p = giocatore(v); p.kid = !p.kid; if (H.come === 'caso') H.teams = []; mem.set('players', H.players); disegna(); },
  togli(v) { H.players = H.players.filter(p => p.id !== v); mem.set('players', H.players); disegna(); },
  passo(v) { if (H.step === 1 && document.getElementById('nomi').value.trim()) A.aggiungi(); vaiA(+v); },
  size(v) { H.size = +v; rifai(); disegna(); },
  come(v) { H.come = v; rifai(); disegna(); },
  mescola() { aCaso(); disegna(); },
  nsq(v) { aMano(Math.min(H.players.length, Math.max(2, H.teams.length + +v))); disegna(); },
  tema(v) { H.topics = H.topics.includes(v) ? H.topics.filter(t => t !== v) : [...H.topics, v]; disegna(); },
  cat(v) { const t = Object.keys(TEMI).filter(k => TEMI[k].cat === v), tutti = t.every(k => H.topics.includes(k)); H.topics = H.topics.filter(k => !t.includes(k)); if (tutti) aperte.delete(v); else { H.topics.push(...t); aperte.add(v); } disegna(); },
  apricat(v) { aperte.has(v) ? aperte.delete(v) : aperte.add(v); disegna(); },
  tutti(v) { H.topics = v === '1' ? Object.keys(TEMI) : []; disegna(); },
  sorpresa() { H.topics = mescola(Object.keys(TEMI)).slice(0, 8); aperte = new Set(H.topics.map(t => TEMI[t].cat)); disegna(); },
  mie() { mem.set('mie', document.getElementById('mie').value); caricaTemi(); H.topics = H.topics.filter(t => TEMI[t] && t !== MIE); if (TEMI[MIE]) H.topics.push(MIE); disegna(); toast(TEMI[MIE] ? 'Domande salvate: ' + TEMI[MIE].qs.length : 'Nessuna domanda valida: servono almeno domanda e risposta.'); },
  n(v) { H.n = +v; disegna(); }, secs(v) { H.secs = +v; disegna(); },
  risposta(v) { H.risposta = v; disegna(); },
  stanza() { H.fase = 'attesa'; if (!peer) apriStanza(false); cambia(); },
  modifica() { H.fase = 'setup'; H.step = 1; mem.del('partita'); H.teams.forEach(t => t.pt = 0); disegna(); },
  async condividi() { const u = linkGioco(); try { if (navigator.share) await navigator.share({ title: 'Il quizzone di Natale', text: 'Entra nella partita ' + H.code, url: u }); else { await navigator.clipboard.writeText(u); toast('Link copiato.'); } } catch {} },
  finestra() { open(linkGioco() + '&tv=1', 'tabellone'); },
  via: comincia, rivincita: comincia,
  proietta() { if (H.proietta && !sicuro('occhio', 'Le risposte torneranno visibili su questo schermo. Tocca di nuovo per confermare.')) return; H.proietta = !H.proietta; salva(); disegna(); },
  scelta(v) { scegli(v); },
  scopri() { H.vista = true; salva(); disegna(); },
  rispondo(v) { if (C.scelta) return; C.scelta = v; try { cc.send({ k: 'risposta', i: C.s.i, v }); } catch {} disegna(); },
  esce() { if (H.qf !== 'pronta') return; H.qf = H.subito ? 'aperta' : 'letta'; cambia(); },
  apri() { if (H.qf !== 'letta') return; H.qf = 'aperta'; cambia(); },
  mano(v) { prenota(v, null); },
  annulla() { if (H.qf !== 'prenotata') return; H.buzz = null; H.vista = false; H.qf = 'aperta'; cambia(); },
  giusto() { giudica(true); }, sbagliato() { giudica(false); },
  svela() { if (H.qf !== 'aperta') return; H.qf = 'svelata'; H.esito = { ok: false }; segnaUsata(); cambia(); },
  avanti() { if (H.qf !== 'svelata') return; if (H.i >= H.qs.length - 1) {
      const v = inTesta(); let q = null;
      if (v.length > 1) q = altra(v.every(t => t.members.every(id => giocatore(id).kid)));
      if (!q) { H.fase = 'fine'; return cambia('ok'); }
      H.spar = v.map(t => t.id); H.qs.push(q);
    }
    H.i++; pronta(); },
  pari() { H.fase = 'fine'; cambia('ok'); },
  contesta() {
    if (H.qf === 'pronta' || !sicuro('contesta', 'Tocca di nuovo per annullare la domanda e i suoi punti.')) return;
    const q = altra(D().kid); if (!q) return toast('Non ci sono altre domande con cui sostituirla.');
    H.dati.forEach(([id, d]) => { squadra(id).pt -= d; });
    mem.set('contestate', [...new Set([...mem.get('contestate', []), D().id])]);
    H.qs[H.i] = q; pronta(true); },
  fine() { if (sicuro('fine', 'Tocca di nuovo per chiudere e vedere la classifica.')) { H.fase = 'fine'; H.buzz = null; cambia('ok'); } },
  punti(v) { const [t, d] = v.split(':'); squadra(t).pt += +d; cambia(); },
  sono(v) { C.pid = v; C.tv = false; saluta(); disegna(); },
  tv() { C.tv = true; C.pid = null; saluta(); disegna(); if (!window.QUIZZONE_DEMO) document.documentElement.requestFullscreen?.().catch(() => {}); },
  cambia() { C.pid = null; C.tv = false; saluta(); disegna(); }
};
$app.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) { A[b.dataset.a](b.dataset.v); return; } if (e.target.closest('[data-buzz]')) premi(e); });
function premi(e) { const b = e.target.closest('[data-buzz]'); if (!b || b.disabled || C.premuto) return; e.preventDefault(); C.premuto = true; try { cc.send({ k: 'buzz', i: C.s.i }); } catch {} b.disabled = true; b.textContent = 'Inviato'; }
$app.addEventListener('pointerdown', e => { if (e.target.closest('[data-buzz]')) premi(e); });
$app.addEventListener('toggle', e => { const c = e.target.dataset?.cat; if (c) e.target.open ? aperte.add(c) : aperte.delete(c); }, true);
$app.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'cod') A.entra(); });
$app.addEventListener('change', e => {
  const { c, v } = e.target.dataset;
  if (c === 'nomesq') squadra(v).name = e.target.value.trim() || squadra(v).name;
  if (c === 'opz') { H[v] = e.target.checked; disegna(); }
  if (c === 'assegna') { H.teams.forEach(t => t.members = t.members.filter(id => id !== v)); if (e.target.value) squadra(e.target.value).members.push(v); disegna(); }
});

/* ---------- avvio ---------- */
const cod = window.QUIZZONE_CODICE || new URLSearchParams(location.search).get('partita');
if (/^\d{4}$/.test(cod || '')) { const io = mem.get('io'); entra(cod, /[?&]tv=1/.test(location.search) ? { tv: true } : io?.code === cod ? { pid: io.pid, tv: io.tv } : {}); } else disegna();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
