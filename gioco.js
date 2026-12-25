/* Il quizzone di Natale: conduttore, giocatori con prenotazione, schermo TV.
   I messaggi passano da due server pubblici gratuiti (MQTT), che funzionano con qualsiasi rete;
   il collegamento diretto tra telefoni (PeerJS) resta come riserva. */
(() => {
'use strict';
const PREFISSO = 'quizzone-natale-vt-';
const COLORI = ['#ff8a7a','#7cc7ff','#ffd84d','#8fe39b','#d3a6ff','#ffb35c','#6fe3d6','#ff9fd0','#c9dd62','#b8c4ff','#e8c39e','#a8e6ff'];
const NOMI = ['Le Renne','I Panettoni','Gli Elfi','I Pandori','Le Comete','I Torroni','Gli Zampognari','Le Befane','I Pupazzi di Neve','Gli Struffoli','I Re Magi','Le Palline'];
const LETT = 'ABCD';
const AVATAR = [...'🦌🎅🤶⛄🧝🐧🦉🐻🦊🐺🐱🐶🦁🐼🐸🦄🐲🐯🐨🐷🐵🐔🦖🦈🐙🤖👻👽🥷🧙🤠🚀⚽🍕🎸🌶'];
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
let ac; try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} // iPhone: suona anche in silenzioso
const sblocca = () => { try { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); ac.onstatechange = () => { if (ac.state !== 'running' && typeof mus !== 'undefined' && mus?.g) ac.resume().catch(() => {}); }; } if (ac.state === 'suspended') ac.resume(); } catch {} };
function suona(tipo) {
  if (!ac) return;
  const note = { buzz: [[330, 0, .12], [494, .1, .25]], ok: [[523, 0, .12], [659, .12, .12], [784, .24, .3]], no: [[196, 0, .2], [147, .2, .4]], tempo: [[220, 0, .5]], festa: [...Array.from({ length: 26 }, (_, i) => [90 + i * 2, i * .11, .07]), [523, 3, .18], [523, 3.2, .1], [659, 3.35, .18], [784, 3.55, .22], [1047, 3.8, .8], [784, 3.8, .8], [659, 3.8, .8]] }[tipo];
  for (const [f, t, d] of note) { const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime + t; o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(.12, s); g.gain.exponentialRampToValueAtTime(.001, s + d); o.connect(g).connect(ac.destination); o.start(s); o.stop(s + d); }
}
let wl; const sveglio = async () => { try { wl = await navigator.wakeLock.request('screen'); } catch {} };
document.addEventListener('pointerdown', sblocca);

/* ---------- musica: melodie suonate dal gioco o basi caricate ---------- */
let mus = null, ripresa = null; // cosa sta suonando e da dove riprendere
const haMusica = q => !!(q.mel || q.base || q.aud || q.ap), lettore = new Audio(); // un solo lettore: sull'iPhone resta sbloccato
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function fermaMusica() { if (!mus) return; clearTimeout(mus.t); try { if (mus.g) mus.g.disconnect(); else { ripresa = { id: mus.id, t: lettore.currentTime }; lettore.pause(); } } catch {} mus = null; }
// scarica in anticipo il primo minuto dei prossimi brani: così la musica non si inceppa con la rete lenta
const CLIP = {};
async function scarica(m) {
  if (!m?.aud || CLIP[m.aud] !== undefined) return; CLIP[m.aud] = null;
  try {
    const r = await fetch(m.aud, { headers: { Range: 'bytes=0-1799999' } }); if (!r.ok) throw 0; const rd = r.body.getReader(), v = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; v.push(value); n += value.length; if (n > 1800000) { rd.cancel().catch(() => {}); break; } }
    if (n < 60000) throw 0; CLIP[m.aud] = URL.createObjectURL(new Blob(v, { type: /\.m4a/.test(m.aud) ? 'audio/mp4' : 'audio/mpeg' }));
    if (!mus && lettore.dataset.id === m.id && lettore.paused) { lettore.src = CLIP[m.aud]; lettore.load(); }
  } catch { delete CLIP[m.aud]; }
}
async function scaricaProssimi() { let n = 0; for (let k = H.i; k < H.qs.length && k < H.i + 12 && n < 3; k++) { const m = traccia(H.qs[k]); if (m?.aud) { n++; await scarica(m); if (ruolo !== 'host') return; } } }
// prepara il brano prima che la domanda esca, così parte subito
function preparaMusica(q) { const m = q && traccia(q); if (!m?.aud || lettore.dataset.id === m.id) return; lettore.dataset.id = m.id; lettore.preload = 'auto'; lettore.src = CLIP[m.aud] || m.aud; try { lettore.load(); } catch {} }
// se una registrazione non parte, si passa a una melodia che suona il gioco stesso
function ricambio(id, q) {
  if (q.loc && mus?.id === id) { mus = null; suonaMusica({ ...q, aud: '', sint: true }); return disegna(); }
  if (mus?.id !== id || ruolo !== 'host' || H?.fase !== 'gioco') return; mus = null; const ora = D();
  if (!haMusica(ora)) { suonaMusica({ id: id + 'f', fondo: true }); return disegna(); }
  if (H.qf === 'tutti' && Object.keys(H.risposte).length) { suonaMusica({ id: id + 'f', fondo: true }); return disegna(); }
  if (!['aperta', 'letta', 'tutti'].includes(H.qf)) return disegna();
  const no = new Set(H.qs.map(x => x.id)), n = mescola(Object.values(TEMI).flatMap(t => t.qs).filter(x => x.mel && x.kid === ora.kid && !no.has(x.id)))[0]; if (!n) return disegna();
  H.qs[H.i] = { ...n, o: mescola([n.a, ...n.w]) }; suonaMusica(n); tempoTutti(); cambia();
}
// la base vera della canzone citata tra virgolette nella domanda
const pulito = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
let titoli = null;
function baseDi(t) {
  if (!titoli) { titoli = {}; for (const k in window.BASI_TITOLI || {}) titoli[pulito(k)] = window.BASI_TITOLI[k]; for (const x of Object.values(TEMI).flatMap(t => t.qs)) if (x.ap) { const m = x.cr.match(/^"(.+?)", portata/); if (m) titoli[pulito(m[1])] ||= x.ap; } }
  return hit?.u[titoli[pulito(t)]] || null;
}
// musica che accompagna le domande scritte
const ACCOMPAGNA = { 'Chi ha composto "Le quattro stagioni"?': 'La primavera, Vivaldi', 'Quante sinfonie numerate compose Beethoven?': 'Quinta sinfonia, Beethoven', 'In quale tonalità è la Quinta sinfonia di Beethoven?': 'Quinta sinfonia, Beethoven', 'In quale città nacque Mozart?': 'Piccola serenata notturna, Mozart', 'Quale compositore è detto "il re del valzer"?': 'Sul bel Danubio blu, Strauss', 'In quanti tempi si balla il valzer?': 'Sul bel Danubio blu, Strauss', 'Chi compose "Il lago dei cigni"?': 'Il lago dei cigni, Čajkovskij', 'Chi compose il balletto "Lo schiaccianoci"?': 'Danza della fata confetto, Čajkovskij', 'Quale celebre marcia chiude il Concerto di Capodanno di Vienna?': 'Marcia di Radetzky', "Come comincia l'inno d'Italia?": 'Italia', 'In quale Paese nacque "Stille Nacht"?': 'Astro del ciel', 'Chi musicò "Stille Nacht"?': 'Astro del ciel', 'Come si intitola in italiano "Silent Night"?': 'Astro del ciel', 'Completa il titolo: "Jingle..."': 'Jingle Bells', 'Completa: "Nella vecchia fattoria, ia ia..."': 'Nella vecchia fattoria', 'Quale ballo popolare è legato al Salento?': 'Tarantella', 'Quale strumento piccolo a corde è tipico di Napoli?': 'Tarantella', 'Chi era soprannominato "The King"?': null };
function traccia(q) {
  if (haMusica(q)) return q; if (!H?.sotto || H.finale) return null;
  const tit = q.t.match(/"([^"]+)"/)?.[1], base = tit && /^(Musica|Natale)$/.test(TEMI[q.tema]?.cat) && baseDi(tit); if (base) return { id: q.id + '~', aud: base, vol: .8, piano: true }; const n = ACCOMPAGNA[q.t];
  if (n) { const x = Object.values(TEMI).flatMap(t => t.qs).find(x => x.a === n && (x.aud || x.mel)); if (x) return { ...x, id: q.id + '~', vol: (x.vol || 1) * .7, piano: true }; }
  return TEMI[q.tema]?.cat === 'Musica' || /^Canzoni di Natale/.test(q.tema) ? { id: q.id + '~', fondo: true } : null;
}
// giro di accordi originale, da studio televisivo
function sottofondo(g) {
  const t0 = ac.currentTime + .1, u = .27, giri = [[57, 60, 64, 69], [53, 57, 60, 65], [48, 55, 60, 64], [55, 59, 62, 67]], hz = m => 440 * 2 ** ((m - 69) / 12);
  const nota = (m, t, d, v, tipo) => { const o = ac.createOscillator(), e = ac.createGain(); o.type = tipo; o.frequency.value = hz(m); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v, t + .015); e.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(e).connect(g); o.start(t); o.stop(t + d + .05); };
  for (let b = 0; b < 16; b++) { const c = giri[b % 4], t = t0 + b * 8 * u; [0, 3, 4, 6].forEach(k => nota(c[0] - 12, t + k * u, .3, .3, 'triangle')); [0, 2, 1, 3, 2, 1, 3, 2].forEach((n, k) => nota(c[n] + 12, t + k * u, .26, .1, 'sine')); for (let k = 0; k < 8; k++) if (k % 2) nota(100, t + k * u, .04, .035, 'square'); }
  return 16 * 8 * u;
}
// melodie e accompagnamento sono file audio: la sintesi resta solo come riserva, perché l'iPhone in silenzioso la azzera
function suonaMusica(q) {
  fermaMusica(); sblocca(); taci();
  if (!q.aud && !q.base && !q.sint) { const n = q.fondo ? 'fondo' : q.mel ? 'mel-' + window.MELODIE?.[q.mel + '@' + q.bpm] : ''; if (n && !n.endsWith('undefined')) q = { ...q, aud: `voci/${n}.mp3`, vol: q.fondo || q.piano ? .6 : 1, loc: true }; }
  if (q.base || q.aud) {
    const b = q.base && basi.find(x => x.id === q.base); if (q.base && !b) return toast('Questa base non è più su questo dispositivo.');
    const id = q.id, da = ripresa?.id === id ? ripresa.t : q.da || 0; if (lettore.dataset.id !== id) { lettore.dataset.id = id; lettore.src = b ? URL.createObjectURL(b.blob) : CLIP[q.aud] || q.aud; }
    const vai = () => { try { lettore.currentTime = da; } catch {} }; if (lettore.readyState) vai(); else lettore.onloadedmetadata = vai;
    lettore.volume = q.vol || 1; mus = { id, carica: true }; const mio = mus;
    lettore.onplaying = () => { if (mus === mio && mio.carica) { mio.carica = false; clearTimeout(mio.t); if (ruolo === 'host' && H?.qf === 'tutti' && haMusica(D()) && !Object.keys(H.risposte).length && Date.now() - H.aperta > 600) { tempoTutti(); return cambia(); } if (ruolo) disegna(); } };
    if (q.aud) mio.t = setTimeout(() => { if (mus === mio && mio.carica) { lettore.pause(); lettore.dataset.id = ''; ricambio(id, q); } }, 6000);
    lettore.onended = () => { if (q.aud && mus === mio) { lettore.currentTime = q.da || 0; lettore.play().catch(() => {}); return; } mus = null; ripresa = null; disegna(); };
    let fermo; lettore.onwaiting = lettore.onstalled = () => { clearTimeout(fermo); fermo = setTimeout(() => { if (mus !== mio || !q.aud || lettore.readyState > 2) return; const t = lettore.currentTime; if (CLIP[q.aud] && lettore.src !== CLIP[q.aud]) { lettore.src = CLIP[q.aud]; lettore.onloadedmetadata = () => { lettore.currentTime = t; lettore.play().catch(() => {}); }; } }, 700); };
    lettore.play().catch(e => { if (e.name === 'AbortError' || mus !== mio) return; clearTimeout(mio.t); if (q.aud && e.name !== 'NotAllowedError') { lettore.dataset.id = ''; return ricambio(id, q); } mus = null; toast('Non riesco a far partire questo brano: tocca di nuovo oppure cambia domanda.'); disegna(); }); return;
  }
  if ((!q.mel && !q.fondo) || !ac) return;
  const g = ac.createGain(); g.gain.value = q.piano ? .35 : q.fondo ? .4 : .55; g.connect(ac.destination);
  if (q.fondo) { const dur = sottofondo(g), io = mus = { g, id: q.id }; io.t = setTimeout(() => { if (mus === io) { mus = null; suonaMusica(q); } }, dur * 1000); return; }
  let t = ac.currentTime + .15; const u = 60 / q.bpm;
  for (let giro = 0; giro < 2; giro++) { for (const x of q.mel.split(' ')) {
    const [n, d] = x.split(':'), dur = (+d || 1) * u;
    if (n !== 'r') { const m = n.match(/^([A-G])([#b]?)(\d)$/), f = 440 * 2 ** ((NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] - 4) * 12 - 9) / 12);
      for (const [k, v] of [[1, .5], [2, .16], [3, .07]]) { const o = ac.createOscillator(), e = ac.createGain(); o.type = k === 1 ? 'triangle' : 'sine'; o.frequency.value = f * k; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v, t + .012); e.gain.exponentialRampToValueAtTime(.001, t + Math.max(.18, dur * 1.05) + .12); o.connect(e).connect(g); o.start(t); o.stop(t + Math.max(.18, dur * 1.05) + .15); } }
    t += dur; } t += .7; }
  mus = { g, id: q.id, t: setTimeout(() => { mus = null; disegna(); }, (t - ac.currentTime) * 1000) };
}

/* ---------- domande ---------- */
const TEMI = {}; // nome -> {cat, qs}
function leggi(testo, tema) {
  if (Array.isArray(testo)) return testo.map((q, i) => ({ id: tema + '#' + i, tema, ...q }));
  let n = 0; const lv = window.LIVELLI?.[tema], esp = tema.endsWith('per esperti');
  return testo.split('\n').map(r => r.trim()).filter(Boolean).map(r => {
    const kid = r[0] === '*', p = r.replace(/^\*/, '').split('|').map(x => x.trim()).filter(Boolean);
    return p.length < 2 ? null : { id: tema + '#' + p[0], tema, kid, d: kid ? 1 : esp ? 3 : +lv?.[n++] || 2, t: p[0], a: p[1], w: p.slice(2, 5) };
  }).filter(Boolean);
}
const MIE = 'Le nostre domande', BASI = 'Le nostre basi', MEMI = 'I nostri meme';
let memi = []; // immagini caricate dal conduttore: restano sul suo dispositivo e arrivano agli altri cifrate
const ALTRI_MEME = ['Doge', 'Grumpy Cat', 'Nyan Cat', 'Il fidanzato distratto', 'La donna che urla al gatto', 'This Is Fine', 'Rickroll', 'Moo Deng'];
const imgDi = q => q.fh ? memi.find(m => m.fh === q.fh)?.img || FOTO[q.fh] : q.img;
const ALTRI_TITOLI = ['Azzurro', 'Volare', 'Albachiara', 'Certe notti', 'Gloria', 'Felicità', 'Caruso', 'Ti amo', 'Il cielo in una stanza', 'Vita spericolata', "L'italiano", 'Sapore di sale'];
let basi = []; // tracce audio caricate dal conduttore: restano solo su questo dispositivo
const titolo = f => f.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/[([](?:[^)\]]*)(karaoke|strumentale|instrumental|base)[^)\]]*[)\]]/gi, '').replace(/\b(karaoke|strumentale|instrumental)\b/gi, '').replace(/^\d+[\s.-]+/, '').replace(/\s+/g, ' ').replace(/[\s-]+$/, '').trim();
const db = modo => new Promise((ok, no) => { const q = indexedDB.open(MEM + 'basi', 1); q.onupgradeneeded = () => q.result.createObjectStore('b', { keyPath: 'id' }); q.onerror = no; q.onsuccess = () => ok(q.result.transaction('b', modo).objectStore('b')); });
const fatto = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = no; });
async function caricaBasi() { let v = []; try { v = await fatto((await db('readonly')).getAll()); } catch {} basi = v.filter(x => !x.img); memi = v.filter(x => x.img); memi.forEach(m => FOTO[m.fh] = m.img); caricaTemi(); }
function caricaTemi() {
  for (const k in TEMI) delete TEMI[k];
  for (const c of window.DOMANDE) for (const n in c.temi) TEMI[n] = { cat: c.cat, qs: leggi(c.temi[n], n) };
  const mie = leggi(mem.get('mie', ''), MIE); if (mie.length) TEMI[MIE] = { cat: MIE, qs: mie };
  if (memi.length) TEMI[MEMI] = { cat: MEMI, qs: memi.map(m => ({ id: MEMI + '#' + m.id, tema: MEMI, kid: false, d: 1, t: 'Che meme è?', a: m.nome, fh: m.fh, w: mescola([...new Set([...memi.map(x => x.nome), ...(memi.length < 4 ? ALTRI_MEME : [])])].filter(x => x !== m.nome)).slice(0, 3) })) };
  if (basi.length) TEMI[BASI] = { cat: BASI, qs: basi.map(b => ({ id: BASI + '#' + b.id, tema: BASI, kid: false, d: 2, t: 'Che canzone è?', a: b.nome, base: b.id,
    w: mescola([...new Set([...basi.map(x => x.nome), ...(basi.length < 4 ? ALTRI_TITOLI : [])])].filter(x => x !== b.nome)).slice(0, 3) })) };
  mettiHit();
}
// Canzoni di oggi: nel gioco ci sono solo i numeri di catalogo; l'anteprima di 30 secondi si chiede ad Apple al momento
let hit = mem.get('hit', null);
function mettiHit() { if (!hit) return; const m = q => { if (q?.ap && hit.u[q.ap]) q.aud = hit.u[q.ap]; }; Object.values(TEMI).forEach(t => t.qs.forEach(m)); try { H?.qs?.forEach(m); } catch {} }
async function caricaHit() {
  const ids = [...new Set([...Object.values(TEMI).flatMap(t => t.qs).map(q => q.ap), ...Object.values(window.BASI_TITOLI || {}).map(String)].filter(Boolean))], serve = ids.filter(i => !hit?.u[i]);
  if (!ids.length || (hit && Date.now() - hit.q < 864e5 && serve.length < 10)) return mettiHit();
  const u = {}; for (let k = 0; k < ids.length; k += 100) { try { const j = await (await fetch('https://itunes.apple.com/lookup?country=it&id=' + ids.slice(k, k + 100).join(','))).json(); j.results.forEach(x => { if (x.previewUrl) u[x.trackId] = x.previewUrl; }); } catch {} }
  if (Object.keys(u).length) { hit = { q: Date.now(), u: { ...hit?.u, ...u } }; mem.set('hit', hit); } mettiHit();
}
caricaTemi(); caricaHit(); caricaBasi().then(() => { if (H?.fase === 'setup') disegna(); });

/* ---------- stato ---------- */
let ruolo = null;           // null | 'host' | 'client'
let H = null, C = null;     // stato del conduttore / del partecipante
const nuovoH = () => ({ step: 1, players: mem.get('players', []), size: 2, come: 'caso', nsq: 2, teams: [], topics: [], n: 15, bimbi: true, secs: 15, subito: true, opzioni: true, malus: false, risposta: 'voce', proietta: false,
  code: null, fase: 'setup', qs: [], i: 0, qf: 'pronta', out: [], buzz: null, esito: null, sba: [], vista: false, dati: [], annullata: false, spar: null,
  modo: 'prenota', livelli: [1, 2, 3], puntiDiff: false, jollyOn: false, finaleOn: false, premiOn: true, torneo: false, nSfida: 5,
  jolly: {}, puntate: {}, risposte: {}, sel: null, fine: 0, aperta: 0, finale: false, finaleFatta: false, st: {}, best: null, storia: [], tab: null, tt: null, campo: null,
  sara: 5, base: 10, io: null, sotto: true, battute: true, voce: true, voceDove: 'host', voceTipo: 'reg', bat: null, dette: [], pagelle: null, pena: null });
const salva = () => { if (H && H.fase !== 'setup') mem.set('partita', { ...H, quando: Date.now() }); };
const giocatore = id => H.players.find(p => p.id === id);
const squadra = id => H.teams.find(t => t.id === id);
const haBimbo = t => t.members.some(id => giocatore(id)?.kid);
const D = () => H.qs[H.i];
const tocco = () => H.risposta === 'tocco' || H.modo === 'tutti';
const eTutti = () => (H.finale || (!H.spar && (H.modo === 'tutti' || haMusica(D())))) && D().o.length > 1; // rispondono tutti insieme
const conOpz = () => (H.opzioni || tocco() || H.finale || haMusica(D())) && D().o.length > 1; // domanda con opzioni visibili
const coperte = () => haMusica(D()) && ['letta', 'aperta'].includes(H.qf); // nella Sarabanda le opzioni si vedono solo dopo la prenotazione
const premioOrecchio = () => haMusica(D()) && H.buzz ? (H.buzz.ms <= 5000 ? 5 : H.buzz.ms <= 10000 ? 3 : 0) : 0;
const segreto = () => H.proietta || !!H.io;
const aTocco = () => tocco() && conOpz();
const inGara = () => H.campo ? H.teams.filter(t => H.campo.includes(t.id)) : H.teams;
const base0 = () => H.base || 10;
const valore = q => q.kid || !H.puntiDiff || H.modo === 'tutti' ? base0() : [0, 5, 10, 15][q.d];
const etichetta = q => q.kid || !H.puntiDiff || H.modo === 'tutti' || H.finale ? '' : ['', 'facile', 'media', 'difficile'][q.d] + ', ' + valore(q) + ' punti';
const jollyVivo = tid => H.jolly[tid] === H.i;
const puoJolly = t => H.jollyOn && H.qf === 'pronta' && !H.spar && !H.finale && puo(t) && (H.jolly[t.id] === undefined || jollyVivo(t.id));
const maxPuntata = t => Math.max(t.pt, 10);
const tagli = m => [...new Set([0, .25, .5, .75, 1].map(x => x === 1 ? m : Math.round(m * x / 5) * 5))].filter(x => x <= m).sort((a, b) => a - b);
const st = tid => H.st[tid] = H.st[tid] || { ok: 0, no: 0, n: 0, ms: 0 };
const puo = t => (!H.campo || H.campo.includes(t.id)) && (!H.spar || H.spar.includes(t.id)) && !H.out.includes(t.id) && (!D().kid || haBimbo(t));

/* ---------- foto delle squadre: rimpicciolite, cifrate in viaggio, mai salvate online ---------- */
const FOTO = {}; // impronta -> immagine
const buonaFoto = (d, max = 24000) => typeof d === 'string' && d.length < max && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(d);
const impronta = d => { let h = 5381; for (let i = 0; i < d.length; i++) h = (h * 33 ^ d.charCodeAt(i)) >>> 0; return h.toString(36) + d.length; };
const avv = t => t.ft && FOTO[t.ft] ? `<img class="avf" src="${FOTO[t.ft]}" alt="">` : t.av || '';
const b64 = u => { let x = ''; for (const c of new Uint8Array(u)) x += String.fromCharCode(c); return btoa(x); }, unb64 = x => Uint8Array.from(atob(x), c => c.charCodeAt(0));
let mieChiavi = null, miaPk = null;
const chiaviPronte = (async () => { try { mieChiavi = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']); miaPk = b64(await crypto.subtle.exportKey('raw', mieChiavi.publicKey)); } catch {} })();
async function accordo(pk) { await chiaviPronte; const k = await crypto.subtle.importKey('raw', unb64(pk), { name: 'ECDH', namedCurve: 'P-256' }, false, []); return crypto.subtle.deriveKey({ name: 'ECDH', public: k }, mieChiavi.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
async function cifra(k, x) { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv: b64(iv), c: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(x))) }; }
async function decifra(k, m) { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(m.iv) }, k, unb64(m.c))); }
function mettiFoto(t, d) { if (!t || !buonaFoto(d)) return false; const h = impronta(d); FOTO[h] = d; t.ft = h; H.foto = H.foto || {}; H.foto[h] = d; for (const k in H.foto) if (!H.teams.some(x => x.ft === k)) delete H.foto[k]; return true; }
const fotoIn = document.createElement('input'); fotoIn.type = 'file'; fotoIn.accept = 'image/*'; fotoIn.hidden = true; document.body.append(fotoIn); let fotoPer = null;
fotoIn.addEventListener('change', () => usaFoto(fotoIn.files[0]));
async function riduci(f, lato, peso) {
  const u = URL.createObjectURL(f), im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = u; });
  const k = Math.min(1, lato / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
  let q = .8, d; do { d = c.toDataURL('image/jpeg', q); q -= .12; } while (d.length > peso && q > .2); return d;
}
async function usaFoto(f) {
  if (!f) return;
  try {
    const u = URL.createObjectURL(f), im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = u; });
    const c = document.createElement('canvas'), L = Math.min(im.naturalWidth, im.naturalHeight); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128);
    x.drawImage(im, (im.naturalWidth - L) / 2, (im.naturalHeight - L) * .35, L, L, 0, 0, 128, 128); URL.revokeObjectURL(u); let q = .82, d; do { d = c.toDataURL('image/jpeg', q); q -= .15; } while (d.length > 23000 && q > .2);
    scegliAv = null;
    if (ruolo === 'host') { mettiFoto(squadra(fotoPer), d); H.fase === 'setup' ? disegna() : cambia(); }
    else if (ruolo === 'client') { if (!C.key) throw 0; cc.send({ k: 'foto', ...await cifra(await C.key, d) }); toast('Foto inviata.'); disegna(); }
  } catch { toast('Non riesco a usare questa foto. Provane un\'altra.'); }
}
const scattaIn = fotoIn.cloneNode(); scattaIn.setAttribute('capture', 'user'); document.body.append(scattaIn); scattaIn.addEventListener('change', () => usaFoto(scattaIn.files[0]));
function chiediFoto() { if (!C?.s || !cc) return; for (const h of [C.s.q?.fh, ...C.s.teams.map(t => t.ft)]) if (h && !FOTO[h] && Date.now() - (chieste[h] || 0) > 2400) { chieste[h] = Date.now(); try { cc.send({ k: 'vfoto', h }); } catch {} } }
const chieste = {}; setInterval(() => ruolo === 'client' && chiediFoto(), 2500);

/* ---------- squadre ---------- */
function divisione() { const n = H.players.length; return H.size === 1 ? n : Math.max(2, n % H.size > H.size / 2 ? Math.ceil(n / H.size) : Math.floor(n / H.size)); }
function descriviDivisione() {
  const n = H.players.length, k = divisione(), b = Math.floor(n / k), r = n % k;
  const f = (q, d) => `${q} ${q === 1 ? 'squadra' : 'squadre'} da ${d}`;
  return r ? `${f(r, b + 1)} e ${f(k - r, b)}` : f(k, b);
}
const nomeSquadra = i => NOMI[i] || 'Squadra ' + (i + 1);
// ogni squadra ha un avatar diverso
function vesti() { const presi = new Set(); for (const t of H.teams) { if (presi.has(t.av)) t.av = null; if (t.av) presi.add(t.av); } const liberi = mescola(AVATAR.filter(a => !presi.has(a))); for (const t of H.teams) if (!t.av) t.av = liberi.pop() || '⭐'; }
function cambiaAvatar(t, a) { if (AVATAR.includes(a) && !H.teams.some(x => x !== t && x.av === a)) { t.av = a; t.ft = null; return true; } return false; }
function singoli() { const v = H.teams; H.teams = H.players.map((p, i) => { const o = v.find(t => t.id === p.id); return { id: p.id, name: o?.name || p.name, av: o?.av, ft: o?.ft, c: COLORI[i % COLORI.length], members: [p.id], pt: 0 }; }); vesti(); }
function aCaso() {
  const k = divisione(), nomi = mescola(NOMI), v = H.teams.length === k && H.size > 1 ? H.teams : [];
  H.teams = Array.from({ length: k }, (_, i) => ({ id: uid(), name: v[i]?.name || (k <= nomi.length ? nomi[i] : nomeSquadra(i)), av: v[i]?.av, c: COLORI[i % COLORI.length], members: [], pt: 0 }));
  // prima i bambini, così finiscono distribuiti tra le squadre
  const fila = [...mescola(H.players.filter(p => p.kid)), ...mescola(H.players.filter(p => !p.kid))];
  fila.forEach((p, i) => H.teams[i % k].members.push(p.id)); vesti();
}
function aMano(k) {
  const v = H.teams; H.nsq = k;
  H.teams = Array.from({ length: k }, (_, i) => v[i] || { id: uid(), name: nomeSquadra(i), c: COLORI[i % COLORI.length], members: [], pt: 0 }); vesti();
}

/* ---------- scelta delle domande ---------- */
const buona = q => (!q.ap || q.aud) && (q.kid || H.livelli.includes(q.d));
function pesca() {
  const N = H.torneo ? H.nSfida : H.n, gara = inGara();
  const usate = new Set(mem.get('usate', [])), no = new Set(mem.get('contestate', []));
  const ordina = a => { const m = mescola(a); return [...m.filter(q => !usate.has(q.id)), ...m.filter(q => usate.has(q.id))]; };
  // giro tra gli argomenti, così nessuno domina
  const alterna = (temi, kid) => { const pile = mescola(temi).map(t => ordina(TEMI[t].qs.filter(q => q.kid === kid && !no.has(q.id) && buona(q)))); const nuove = [], vecchie = []; while (pile.some(p => p.length)) for (const p of pile) if (p.length) { const q = p.shift(); (usate.has(q.id) ? vecchie : nuove).push(q); } return [...nuove, ...vecchie]; };
  const temi = H.topics.filter(t => TEMI[t]);
  const grandi = alterna(temi, false), soli = H.bimbi && gara.every(t => t.members.every(id => giocatore(id)?.kid)), conBimbi = H.bimbi && (H.torneo ? gara.every(haBimbo) : gara.some(haBimbo));
  let piccoli = conBimbi ? alterna(temi, true) : [];
  if (conBimbi) piccoli = piccoli.concat(alterna(Object.keys(TEMI).filter(t => !temi.includes(t) && ![MIE, BASI, MEMI].includes(t) && !soloMusica(t)), true));
  const out = [];
  while (out.length < N && (grandi.length || piccoli.length)) {
    const vuoleBimbo = conBimbi && (soli || out.length % 2 === 1);
    const q = (vuoleBimbo ? piccoli : grandi).shift() || (H.torneo && !soli ? piccoli : []).shift(); if (!q) break;
    out.push({ ...q, o: q.w.length ? mescola([q.a, ...q.w]) : [] });
  }
  if (!H.sara) return out;
  // due canzoni moderne ogni brano classico, inno o melodia di Natale
  const conHit = t => { const moderno = x => TEMI[x].qs.some(q => q.ap), a = alterna(t.filter(moderno), false), b = alterna(t.filter(x => !moderno(x)), false), v = []; while (a.length || b.length) v.push(...a.splice(0, 2), ...b.splice(0, 1)); return v; };
  const m = Object.keys(TEMI).filter(soloMusica), presi = new Set(out.map(q => q.id)), g = [...(TEMI[BASI] ? ordina(TEMI[BASI].qs) : []), ...conHit(m.filter(t => t !== BASI))].filter(q => !presi.has(q.id)), p = alterna(m, true).filter(q => !presi.has(q.id)), con = [];
  out.forEach((q, i) => { con.push(q); if ((i + 1) % H.sara === 0) { const x = (soli ? p : g).shift(); if (x) con.push({ ...x, o: mescola([x.a, ...x.w]) }); } });
  return con;
}
const soloMusica = t => TEMI[t]?.qs.some(haMusica);
// una domanda in più, per sostituire quella contestata o per lo spareggio
function altra(kid, opz) {
  const no = new Set([...H.qs.map(q => q.id), ...mem.get('contestate', [])]), usate = new Set(mem.get('usate', []));
  for (const temi of [H.topics, Object.keys(TEMI).filter(t => !soloMusica(t))]) {
    const c = mescola(temi.flatMap(t => TEMI[t]?.qs || []).filter(q => q.kid === kid && !no.has(q.id) && buona(q) && (!opz || (q.w.length && !haMusica(q)))));
    const q = c.find(q => !usate.has(q.id)) || c[0]; if (q) return { ...q, o: q.w.length ? mescola([q.a, ...q.w]) : [] };
  }
  return null;
}
const inTesta = () => { const g = inGara(), m = Math.max(...g.map(t => t.pt)); return g.filter(t => t.pt === m); };
const nomi = v => v.map(t => t.name).join(v.length > 2 ? ', ' : ' e ');
const disponibili = () => { const g = H.topics.reduce((s, t) => s + (TEMI[t]?.qs.filter(q => !q.kid && buona(q)).length || 0), 0); return H.bimbi && H.teams.some(haBimbo) ? g * 2 : g; };

/* ---------- rete: filo verso un server MQTT ---------- */
const FILI = window.QUIZZONE_FILI || (window.QUIZZONE_DEMO ? [] : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt']);
const BASE = c => 'quizzone-natale-vt/2/' + c + '/';
const enc = new TextEncoder(), dec = new TextDecoder();
class Filo {
  constructor(url, ascolta, su, msg, giu) {
    Object.assign(this, { su, msg, giu, pronto: false, visto: Date.now(), buf: new Uint8Array(0) });
    let w; try { w = this.w = new WebSocket(url, 'mqtt'); } catch { setTimeout(() => this.fine(), 0); return; }
    w.binaryType = 'arraybuffer';
    w.onopen = () => this.manda(0x10, [...this.str('MQTT'), 4, 2, 0, 40, ...this.str('qz' + uid() + uid())]);
    w.onmessage = e => { this.visto = Date.now(); const n = new Uint8Array(e.data), b = new Uint8Array(this.buf.length + n.length); b.set(this.buf); b.set(n, this.buf.length); this.buf = b; this.leggi(ascolta); };
    w.onclose = w.onerror = () => this.fine();
    this.t = setInterval(() => { if (Date.now() - this.visto > (this.pronto ? 25000 : 9000)) return this.fine(); if (this.pronto) this.manda(0xC0, []); }, 8000);
  }
  str(s) { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
  manda(tipo, corpo) { if (this.w?.readyState !== 1) return; const l = []; let n = corpo.length; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; l.push(b); } while (n); const p = new Uint8Array(1 + l.length + corpo.length); p[0] = tipo; p.set(l, 1); p.set(corpo, 1 + l.length); this.w.send(p); }
  pub(topic, dati) { const t = this.str(topic), d = enc.encode(JSON.stringify(dati)), c = new Uint8Array(t.length + d.length); c.set(t); c.set(d, t.length); this.manda(0x30, c); }
  leggi(ascolta) {
    for (;;) {
      const b = this.buf; if (b.length < 2) return; let i = 1, n = 0, m = 1, x;
      do { if (i >= b.length) return; x = b[i++]; n += (x & 127) * m; m *= 128; } while (x & 128);
      if (b.length < i + n) return; const p = b.subarray(i, i + n), tipo = b[0] >> 4, qos = (b[0] >> 1) & 3; this.buf = b.slice(i + n);
      if (tipo === 2) { if (p[1] !== 0) return this.fine(); this.manda(0x82, [0, 1, ...this.str(ascolta), 0]); }
      else if (tipo === 9) { this.pronto = true; this.su(this); }
      else if (tipo === 3) { const l = p[0] * 256 + p[1]; try { this.msg(JSON.parse(dec.decode(p.subarray(2 + l + (qos ? 2 : 0))))); } catch (e) { if (!(e instanceof SyntaxError)) throw e; } }
    }
  }
  fine() { if (this.morto) return; this.chiudi(); this.giu(this); }
  chiudi() { this.morto = true; this.pronto = false; clearInterval(this.t); try { this.w.onclose = this.w.onerror = null; this.w.close(); } catch {} }
}

/* ---------- rete: conduttore ---------- */
let peer = null, fili = [], conns = new Map(), rete = 'giu', retry, giro = 0;
const opzPeer = () => window.QUIZZONE_PEER || {};
function statoLinea() { const n = fili.some(f => f.pronto) || peer?.open ? 'su' : 'giu'; if (n !== rete) { rete = n; disegna(); } }
function tendiFilo(k, g) {
  const virt = new Map(), code = H.code;
  fili[k] = new Filo(FILI[k], BASE(code) + 'h', statoLinea, x => {
    if (g !== giro || !x?.d || typeof x.m !== 'object') return;
    let c = virt.get(x.d); if (!c) { const f = fili[k]; virt.set(x.d, c = { get open() { return f.pronto; }, send: m => f.pub(BASE(code) + 'c/' + x.d, m), close() {} }); }
    daGiocatore(c, x.m);
  }, () => { for (const c of virt.values()) conns.delete(c); statoLinea(); setTimeout(() => { if (g === giro && ruolo === 'host') tendiFilo(k, g); }, 1500); });
}
function apriStanza(ripresa) {
  const g = ++giro; fili.forEach(f => f.chiudi()); fili = []; conns.clear(); rete = 'giu';
  if (!H.code) H.code = String(Math.floor(1000 + Math.random() * 9000));
  FILI.forEach((_, k) => tendiFilo(k, g)); apriPeer(ripresa);
}
function apriPeer(ripresa) {
  clearTimeout(retry); if (peer) { const p = peer; peer = null; p.destroy(); }
  const p = peer = new Peer(PREFISSO + H.code, opzPeer());
  p.on('open', () => { if (p === peer) statoLinea(); });
  p.on('connection', c => {
    c.on('data', m => { if (p === peer && m && typeof m === 'object') daGiocatore(c, m); });
    const via = () => { if (conns.delete(c)) { if (H?.fase === 'attesa') disegna(); diffondi(); } };
    c.on('close', via); c.on('error', via);
  });
  p.on('disconnected', () => { if (p !== peer) return; statoLinea(); retry = setTimeout(() => { if (p === peer && !p.destroyed) { try { p.reconnect(); } catch {} } }, 3000); });
  p.on('error', e => {
    if (p !== peer) return;
    if (e.type === 'unavailable-id') { if (!ripresa && !conns.size) { H.code = null; retry = setTimeout(() => p === peer && apriStanza(false), 50); } else retry = setTimeout(() => p === peer && apriPeer(true), 4000); }
    else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { statoLinea(); retry = setTimeout(() => p === peer && !p.open && apriPeer(true), 6000); }
  });
}
function daGiocatore(c, m) {
  const info = conns.get(c);
  if (info) info.visto = Date.now();
  if (m.k === 'ciao') { for (const [x, i] of conns) if (x !== c && i.dev === m.dev) conns.delete(x); conns.set(c, { dev: m.dev, pid: m.pid || null, tv: !!m.tv, visto: Date.now(), key: m.pk && miaPk ? accordo(m.pk).catch(() => null) : null }); if (H.fase === 'attesa' || H.fase === 'gioco') disegna(); diffondi(); }
  else if (m.k === 'ping') { if (info) info.aud = !!m.aud; if (info && m.pid !== undefined && (info.pid !== m.pid || info.tv !== !!m.tv)) { info.pid = m.pid; info.tv = !!m.tv; if (H.fase === 'attesa') disegna(); return diffondi(); } if (info && m.n && m.n !== corsa + nStato) spedisci(c); else try { c.send({ k: info ? 'pong' : 'chi' }); } catch {} }
  else if (m.k === 'buzz' && info?.pid && H.fase === 'gioco' && m.i === H.i) {
    const t = H.teams.find(t => t.members.includes(info.pid)); if (t) prenota(t.id, info.pid);
  }
  else if (m.k === 'vfoto') { const d = (H.teams.some(t => t.ft === m.h) || (H.fase === 'gioco' && D()?.fh === m.h && !['pronta', 'puntate'].includes(H.qf))) && FOTO[m.h]; if (d && info?.key) info.key.then(async k => k && c.send({ k: 'foto', h: m.h, ...await cifra(k, d) })).catch(() => {}); }
  else if (m.k === 'foto' && info?.key && info.pid) { const pid = info.pid; info.key.then(k => decifra(k, m)).then(d => { if (H && mettiFoto(H.teams.find(t => t.members.includes(pid)), d)) cambia(); }).catch(() => {}); }
  else if (['jolly', 'punta', 'tutti', 'nome', 'avatar', 'pronto'].includes(m.k) && info?.pid) {
    const t = H.teams.find(t => t.members.includes(info.pid)); if (!t) return;
    if (m.k === 'avatar') { if (cambiaAvatar(t, m.v)) cambia(); return; }
    if (m.k === 'pronto') { if (H.fase === 'attesa') { if (m.nome) battezza(t, m.nome); t.pronta = !!m.v; cambia(); } return; }
    if (m.k === 'nome' && H.fase === 'attesa') { battezza(t, m.v); return cambia(); }
    if (H.fase !== 'gioco' || m.i !== H.i) return;
    if (m.k === 'jolly') giocaJolly(t); if (m.k === 'punta') punta(t, m.n); if (m.k === 'tutti') rispostaTutti(t, m.v, true);
  }
  else if (m.k === 'risposta' && H.fase === 'gioco' && m.i === H.i && H.qf === 'prenotata' && aTocco() && info?.pid && info.pid === H.buzz.pid) scegli(m.v);
}
setInterval(() => { if (ruolo !== 'host') return; let v = false; for (const [c, i] of conns) if (Date.now() - i.visto > 12000) { conns.delete(c); try { c.close(); } catch {} v = true; } if (v) { if (H.fase === 'attesa') disegna(); diffondi(); } }, 4000);
function pubblico() {
  const online = new Set([...conns.values()].map(i => i.pid)); if (H.io) online.add(H.io);
  const s = { k: 'stato', voce: H.voce ? doveVoce() : null, v: VER.n, pk: miaPk, bat: H.bat, bk: H.bk, vt: H.voceTipo, io: H.io, fase: H.fase, i: H.i, tot: H.qs.length, qf: H.qf, out: H.out, malus: H.malus,
    pos: H.pos, teams: H.teams.map(t => ({ id: t.id, name: t.name, av: t.av, ft: t.ft, ok: st(t.id).ok, no: st(t.id).no, pr: !!t.pronta || (H.io && t.members.includes(H.io)), c: t.c, pt: t.pt, kid: haBimbo(t), members: t.members.map(id => { const p = giocatore(id); return { id, name: p.name, kid: p.kid, on: online.has(id) }; }) })) };
  const q = D(); s.spar = H.spar; s.annullata = H.annullata; s.campo = H.campo; s.sfida = H.torneo && H.tt ? nomeTurno() : null; s.finale = H.finale;
  if (H.torneo) s.tab = H.tab; if (H.fase === 'fine') { s.premi = H.premiOn ? premiFinali() : []; s.annuncio = H.annuncio; s.pagelle = H.pagelle; s.pena = H.pena; s.campione = campione(); }
  if (H.fase === 'gioco' && q) {
    s.q = { tema: q.tema, kid: q.kid, et: etichetta(q) }; s.jollyOn = H.jollyOn; s.jolly = H.jolly; s.puoJolly = H.teams.filter(puoJolly).map(t => t.id);
    if (H.qf === 'puntate') s.puntate = Object.keys(H.puntate);
    if (['pronta', 'puntate'].includes(H.qf) && H.i > 0 && !H.annullata) { const p = H.qs[H.i - 1]; s.prec = { t: p.t, a: p.a }; }
    if (H.qf === 'tutti') { s.risposto = Object.keys(H.risposte); s.ms = Math.max(0, H.fine - Date.now()); }
    if (!['pronta', 'puntate'].includes(H.qf)) { s.q.t = q.t; s.q.img = q.fh ? undefined : q.img; s.q.fh = q.fh; s.q.mus = haMusica(q); if (conOpz() && !coperte()) s.q.o = q.o; s.tocco = aTocco(); s.sba = H.sba; }
    if (H.qf === 'svelata') { s.q.a = q.a; s.q.cr = q.cr; s.q.ap = q.ap; s.esito = H.esito; }
    if (H.buzz) s.buzz = { team: H.buzz.team, chi: H.buzz.chi, pid: H.buzz.pid, ms: Math.max(0, H.buzz.fine - Date.now()) };
  }
  return s;
}
// ogni schermata ha un numero: parte due volte e chi l'ha persa la richiede, così nessun telefono resta indietro
const corsa = uid(); let nStato = 0, evStato = null, bis;
function spedisci(c) { const s = pubblico(); s.n = corsa + nStato; if (evStato) s.ev = evStato; try { c.open && c.send(s); } catch {} }
function diffondi(ev) { if (!H) return; nStato++; evStato = ev || null; for (const c of conns.keys()) spedisci(c); clearTimeout(bis); bis = setTimeout(() => { if (ruolo === 'host') for (const c of conns.keys()) spedisci(c); }, 600); }
function cambia(ev) { salva(); diffondi(ev); disegna(); if (ev) suona(ev); }

/* ---------- regole della partita ---------- */
function prenota(tid, pid) {
  if (H.qf !== 'aperta') return; const t = squadra(tid); if (!t || !puo(t)) return;
  const ms = Date.now() - H.aperta; st(tid).n++; if (pid && (!H.best || ms < H.best.ms)) H.best = { chi: giocatore(pid).name, ms };
  fermaMusica(); H.qf = 'prenotata'; H.buzz = { team: tid, pid, ms, chi: pid ? giocatore(pid).name : null, fine: Date.now() + H.secs * 1000 };
  if (D().kid || soloBimbi(t)) H.bat = null; else if (ms < 1200 && !haMusica(D())) di('veloce', pid ? giocatore(pid).name : t.name); else if (ms > 14000) di('lento', pid ? giocatore(pid).name : t.name); else H.bat = null;
  scaduto = false; cambia('buzz');
}
function scegli(v) { if (H.qf !== 'prenotata' || !D().o.includes(v) || H.sba.includes(v)) return; giudica(v === D().a, v); }
function giudica(ok, scelta, tempo) {
  if (H.qf !== 'prenotata') return; const t = squadra(H.buzz.team), ms = H.buzz.ms, prima = posto(t, inGara()), orecchio = premioOrecchio();
  const da = d => { t.pt += d; H.dati.push([t.id, d]); }; st(t.id)[ok ? 'ok' : 'no']++;
  if (ok) { const v = (Math.max(1, valore(D()) - H.out.length) + orecchio) * (jollyVivo(t.id) ? 2 : 1); da(v); commenta(t, true, ms, prima); H.esito = { ok: true, team: t.id, pt: v }; H.qf = 'svelata'; H.buzz = null; segnaUsata(); cambia('ok'); return; }
  if (H.malus && !H.spar) da(-5); commenta(t, false, ms, prima, tempo);
  H.out.push(t.id); H.buzz = null; if (scelta) H.sba.push(scelta);
  const ultima = conOpz() && H.sba.length >= D().o.length - 1; // è rimasta solo quella giusta
  if (H.teams.some(puo) && !ultima && !H.vista) H.qf = 'aperta'; else { H.qf = 'svelata'; H.esito = { ok: false }; segnaUsata(); }
  if (H.qf === 'aperta' && haMusica(D())) { H.aperta = Date.now(); 
    const i = H.i, riparti = () => { clearTimeout(tm); dopoVoce = null; if (H?.i === i && H.qf === 'aperta' && haMusica(D()) && !mus) { suonaMusica(D()); disegna(); } }, tm = setTimeout(riparti, H.bat && quiParla() ? (H.voceTipo === 'tel' ? 600 + durataVoce(H.bat) : 9000) : 900); if (H.bat && quiParla()) dopoVoce = riparti; }
  cambia('no');
}
function segnaUsata() { mem.set('usate', [...new Set([...mem.get('usate', []), D().id])].slice(-3000)); }
// rispondono tutti insieme
const miaSq = () => H.io && H.teams.find(t => t.members.includes(H.io));
// squadra per cui sta per toccare chi conduce: prima la sua, poi quelle senza telefono
function proponi() {
  const fatte = H.qf === 'tutti' ? H.risposte : H.puntate, mia = miaSq(), tel = conTelefono(), manca = H.teams.filter(t => puo(t) && fatte[t.id] === undefined);
  H.sel = (H.qf === 'tutti' && manca.find(t => t === mia) || manca.find(t => t !== mia && !tel(t)))?.id || null;
}
function rispostaTutti(t, v, tel) {
  if (H.qf !== 'tutti' || H.risposte[t.id] || !puo(t) || !D().o.includes(v) || (tel && Date.now() > H.fine + 900)) return;
  H.risposte[t.id] = { v, ms: Date.now() - H.aperta }; if (H.sel === t.id || !H.sel) proponi();
  if (H.teams.filter(puo).every(x => H.risposte[x.id])) chiudiTutti(); else cambia();
}
// il primo che indovina prende il punteggio di partenza, poi uno in meno a testa: mai due squadre con gli stessi punti
const scala = (posto, squadre) => Math.max(1, Math.max(base0(), squadre) - posto);
function chiudiTutti() {
  if (H.qf !== 'tutti') return; const q = D(), g = H.teams.filter(puo);
  const giuste = g.filter(t => H.risposte[t.id]?.v === q.a).sort((a, b) => H.risposte[a.id].ms - H.risposte[b.id].ms);
  const ris = g.map(t => { const x = H.risposte[t.id], ok = x?.v === q.a, posto = giuste.indexOf(t);
    const pt = H.finale ? (ok ? 1 : -1) * (H.puntate[t.id] || 0) : ok ? scala(posto, g.length) * (jollyVivo(t.id) ? 2 : 1) : x && H.malus ? -5 : 0;
    t.pt += pt; H.dati.push([t.id, pt]); if (x) { st(t.id)[ok ? 'ok' : 'no']++; }
    return { team: t.id, ok, pt, v: x?.v || null, ms: x?.ms || null }; });
  H.esito = { tutti: ris.sort((a, b) => b.pt - a.pt) }; commentaTutti([...ris].sort((a, b) => (a.ms || 1e9) - (b.ms || 1e9))); H.qf = 'svelata'; H.sel = null; fermaMusica(); segnaUsata(); cambia(giuste.length ? 'ok' : 'no');
}
function giocaJolly(t) { if (!puoJolly(t)) return; if (jollyVivo(t.id)) delete H.jolly[t.id]; else H.jolly[t.id] = H.i; cambia(); }
function punta(t, n) { if (H.qf !== 'puntate' || !puo(t) || !Number.isInteger(n) || n < 0 || n > maxPuntata(t)) return; H.puntate[t.id] = n; if (H.sel === t.id || !H.sel) proponi(); cambia(); }
function battezza(t, v) { v = String(v || '').trim().slice(0, 24); if (v && !H.teams.some(x => x !== t && x.name.toLowerCase() === v.toLowerCase())) t.name = v; }
// il tempo per rispondere; nella Sarabanda riparte quando il brano comincia davvero
function tempoTutti() { const q = D(); if (H.qf !== 'tutti') return; H.aperta = Date.now(); H.fine = H.aperta + (Math.max(H.secs, H.finale ? 20 : 0) + (haMusica(q) ? 5 : q.img || q.fh ? 4 : 0)) * 1000; }
function apriOra() {
  const q = D(); scaduto = false; H.aperta = Date.now(); H.sel = null;
  if (eTutti()) { H.qf = 'tutti'; H.risposte = {}; proponi(); tempoTutti(); } else H.qf = 'aperta';
  H.bat = null; cambia();
}
const conTelefono = () => { const on = new Set([...conns.values()].map(i => i.pid)); if (H.io) on.add(H.io); return t => t.members.some(id => on.has(id)); };
setInterval(() => { if (ruolo !== 'host' || H.fase !== 'gioco' || H.qf !== 'tutti' || Date.now() < H.fine + 900) return; const tel = conTelefono(); if (H.teams.filter(t => puo(t) && !H.risposte[t.id]).every(tel)) chiudiTutti(); }, 300);

/* ---------- torneo ---------- */
const TURNI = { 1: 'Finale', 2: 'Semifinali', 4: 'Quarti di finale', 8: 'Ottavi di finale', 16: 'Sedicesimi di finale' };
const nomeTurno = (r = H.tt.r) => TURNI[H.tab[r].length];
function sorteggia() {
  const sq = mescola(H.teams.map(t => t.id)); let k = 2; while (k < sq.length) k *= 2;
  const liberi = k - sq.length, primo = [];
  for (let i = 0; i < k / 2; i++) { const a = sq.shift(), b = i < liberi ? null : sq.shift(); primo.push({ a, b, w: b ? null : a }); }
  H.tab = [mescola(primo)]; for (let n = k / 4; n >= 1; n /= 2) H.tab.push(Array.from({ length: n }, () => ({ a: null, b: null, w: null })));
  H.tab[0].forEach((m, i) => m.w && passa(0, i)); prossima();
}
function passa(r, i) { const m = H.tab[r][i], su = H.tab[r + 1]?.[i >> 1]; if (su) su[i % 2 ? 'b' : 'a'] = m.w; }
function prossima() { H.tt = null; H.tab.some((g, r) => g.some((m, i) => { if (!m.w && m.a && m.b) { H.tt = { r, i }; return true; } })); }
const ultimaSfida = () => !H.torneo || (H.tt && H.tab[H.tt.r].length === 1);
const campione = () => H.torneo ? squadra(H.tab?.at(-1)[0].w)?.name || null : null;
function preparaFinale() {
  const ts = inGara().length ? H.teams : [], pr = t => { const x = st(t.id); return x.ok + x.no ? x.ok / (x.ok + x.no) : 0; }, usate = [];
  const voti = window.PAGELLE || {}; const scegli2 = l => { const v = (l || ['']).filter(x => !usate.includes(x)); const x = v.length ? v[Math.floor(Math.random() * v.length)] : l[0]; usate.push(x); return x; };
  const p = {}; for (const t of ts) { const q = pr(t), b = soloBimbi(t); p[t.id] = { voto: b ? Math.max(8, Math.round(4 + q * 6)) : Math.max(4, Math.min(10, Math.round(4 + q * 6))), t: scegli2(b ? voti.bimbi : voti[q >= .85 ? 'top' : q >= .65 ? 'alto' : q >= .45 ? 'medio' : q >= .25 ? 'basso' : 'fondo']) }; }
  const c = campione(), ord = [...ts].sort((a, b) => H.torneo ? pr(a) - pr(b) : a.pt - b.pt).filter(t => t.name !== c); const ult = ord[0];
  H.pagelle = p; H.pena = ult && ts.length > 1 ? { team: ult.id, bimbi: soloBimbi(ult), t: tira(soloBimbi(ult)) } : null;
  di('brindisi', '', true);
  const vince = c || nomi(inTesta()); H.annuncio = `Vince ${vince}! ${H.pena ? (H.pena.bimbi ? 'Premio di consolazione per ' : 'Penitenza per ') + ult.name + ': ' + H.pena.t : ''} ${H.bat || ''}`; parla2(H.annuncio);
}
const tira = b => { const l = (b ? window.CONSOLAZIONI : window.PENITENZE) || ['']; let x; do x = l[Math.floor(Math.random() * l.length)]; while (l.length > 1 && x === H.pena?.t); return x; };
function fineGara() {
  fermaMusica();
  if (!H.torneo) { H.storia.push(H.teams.map(t => t.pt)); H.fase = 'fine'; H.buzz = null; preparaFinale(); return cambia('festa'); }
  const m = H.tab[H.tt.r][H.tt.i], v = inTesta(); if (v.length > 1) return toast('Siete in parità: serve lo spareggio.');
  m.pa = squadra(m.a).pt; m.pb = squadra(m.b).pt; m.w = v[0].id; passa(H.tt.r, H.tt.i);
  const finita = H.tab[H.tt.r].length === 1; H.campo = null; H.spar = null; H.finale = false; H.buzz = null; prossima(); H.fase = finita ? 'fine' : 'tabellone'; H.bat = null; if (finita) preparaFinale(); cambia(finita ? 'festa' : 'ok');
}

/* ---------- premi di fine partita ---------- */
function premiFinali() {
  const v = [], ts = H.teams.map(t => ({ t, ...st(t.id) })), prec = x => x.ok / (x.ok + x.no);
  if (H.best) v.push(['Dito più veloce', H.best.chi, (H.best.ms / 1000).toFixed(1).replace('.', ',') + ' secondi']);
  const cec = ts.filter(x => x.ok + x.no >= 2 && x.ok).sort((a, b) => prec(b) - prec(a) || b.ok - a.ok)[0];
  if (cec) v.push(['Cecchini', cec.t.name, `${cec.ok} ${cec.ok === 1 ? 'giusta' : 'giuste'} su ${cec.ok + cec.no}`]);
  if (!H.torneo && H.storia.length > 2) {
    const posto = (r, i) => r.filter(x => x > r[i]).length, fin = H.storia.at(-1);
    const rim = H.teams.map((t, i) => ({ t, k: Math.max(...H.storia.slice(1).map(r => posto(r, i))) - posto(fin, i) })).sort((a, b) => b.k - a.k)[0];
    if (rim?.k > 0) v.push(['Rimonta', rim.t.name, rim.k === 1 ? 'una posizione recuperata' : rim.k + ' posizioni recuperate']);
  }
  const cor = Object.entries(H.puntate).sort((a, b) => b[1] - a[1])[0]; if (cor && cor[1] > 0 && squadra(cor[0])) v.push(['Coraggio da vendere', squadra(cor[0]).name, cor[1] + ' punti puntati nella finale']);
  const leg = ts.filter(x => x.no).sort((a, b) => b.no - a.no)[0]; if (leg) v.push(['Cucchiaio di legno', leg.t.name, leg.no === 1 ? 'una risposta sbagliata' : leg.no + ' risposte sbagliate']);
  return v;
}

// ---------- battute ----------
function di(cat, chi, muto) {
  H.bat = null; const b = window.BATTUTE?.[cat]; if (!H.battute || !b) return;
  H.dette = mem.get('dette', []); let l = b.filter(x => !H.dette.includes(x)); if (!l.length) { H.dette = H.dette.filter(x => !b.includes(x)).concat(b.slice(-1)); l = b; }
  if (H.voceTipo !== 'tel') { const giu = l.filter(x => VOCI[cat + '-' + b.indexOf(x)]); if (giu.length) l = giu; }
  const x = l[Math.floor(Math.random() * l.length)]; H.dette.push(x); mem.set('dette', H.dette.slice(-400)); setTimeout(scaricaVoci, 2500); H.bat = x.replaceAll('{n}', chi || ''); H.bk = cat + '-' + b.indexOf(x); if (!muto) parla(H.bat, 250, H.bk);
}
// in automatico parla la TV, se è collegata e ha l'audio attivo; altrimenti il telefono di chi conduce
const doveVoce = () => H.voceScelta ? H.voceDove : 'auto';
const quiParla = () => !!H?.voce && (['host', 'tutti'].includes(doveVoce()) || (doveVoce() === 'auto' && ![...conns.values()].some(i => i.tv && i.aud && Date.now() - i.visto < 5000)));
const parla2 = x => { if (quiParla()) racconta(x, 4200, H.bk, H.voceTipo); };
let detto = 0, frase = null, voceMuta = false;
const durataVoce = x => 900 + x.length * 78;
function parla(x, attesa = 250, clip) { if (quiParla()) racconta(x, attesa, clip, H.voceTipo); }
// Le battute registrate (cartella voci) funzionano ovunque come la musica; la voce del telefono dice anche i nomi, ma non tutti i telefoni la fanno partire.
const oratore = new Audio(); let oratoreOk = false;
document.addEventListener('click', () => { if (vocePersa) { const c = vocePersa; vocePersa = null; return registrata(c); } if (oratoreOk || !oratore.paused) return; oratore.src = 'voci/zitto.mp3'; oratore.play().then(() => { oratoreOk = true; }).catch(() => {}); if (!mus && !lettore.dataset.id) { lettore.src = 'voci/zitto.mp3'; lettore.play().catch(() => {}); } }, true);
function abbassa(si) { try { if (mus && !mus.g) lettore.volume = (D()?.vol || 1) * (si ? .3 : 1); } catch {} }
const VOCI = {}; let vocePersa = null; // battute già scaricate; quella rimasta muta riparte al primo tocco
let scarico = false; // tiene pronte tre battute nuove per tipo, senza scaricarle tutte
async function scaricaVoci() {
  if (scarico || ruolo !== 'host' || !H?.voce) return; scarico = true; const dette = new Set(mem.get('dette', []));
  for (const c in window.BATTUTE || {}) { const l = window.BATTUTE[c].map((x, i) => [c + '-' + i, x]).filter(([, x]) => !dette.has(x)); let ho = l.filter(([k]) => VOCI[k]).length; for (const [k] of mescola(l.filter(([k]) => !VOCI[k]))) { if (ho >= 3) break; try { const r = await fetch(`voci/${k}.mp3`); if (r.ok) { VOCI[k] = URL.createObjectURL(await r.blob()); ho++; } } catch {} } }
  scarico = false;
}
function registrata(clip) {
  const fine = () => { abbassa(false); const f = dopoVoce; dopoVoce = null; f?.(); };
  oratore.onended = fine; oratore.onerror = () => { if (VOCI[clip] && oratore.src === VOCI[clip]) { delete VOCI[clip]; return registrata(clip); } fine(); };
  oratore.src = VOCI[clip] || `voci/${clip}.mp3`; oratore.volume = 1; abbassa(true);
  oratore.play().then(() => { oratoreOk = true; vocePersa = null; }).catch(e => { if (e.name === 'AbortError') return; abbassa(false); if (e.name === 'NotAllowedError') { oratoreOk = false; vocePersa = clip; toast('Tocca lo schermo per sentire la voce delle battute.'); } });
}
let dopoVoce = null; // cosa fare quando la battuta è finita
function racconta(x, attesa, clip, tipo) {
  if (tipo === 'tel' || !clip) return pronuncia(x, attesa, clip);
  const n = ++detto; setTimeout(() => { if (n === detto) registrata(clip); }, attesa);
}
// su molte TV l'audio parte anche senza toccare nulla: si prova da soli
setInterval(() => { if (ruolo !== 'client' || !C?.tv || oratoreOk || !oratore.paused) return; oratore.src = 'voci/zitto.mp3'; oratore.play().then(() => { oratoreOk = true; disegna(); }).catch(() => {}); }, 4000);
function taci() { detto++; dopoVoce = null; try { oratore.pause(); } catch {} abbassa(false); window.speechSynthesis?.cancel(); }
// alcune voci sono in elenco ma non funzionano: si provano una dopo l'altra e si ricorda quella buona
function vociItaliane() { const v = window.speechSynthesis?.getVoices().filter(v => /^it/i.test(v.lang)) || [], buona = mem.get('voce'); return [...v.filter(x => x.voiceURI === buona), ...v.filter(x => x.voiceURI !== buona), null]; }
try { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices(); } catch {}
function pronuncia(x, attesa = 0, clip) {
  const S = window.speechSynthesis; if (!x) return; if (!S && clip) { const n = ++detto; setTimeout(() => { if (n === detto) registrata(clip); }, attesa); return; } if (!S) { if (!voceMuta) { voceMuta = true; toast('Questo browser non sa leggere ad alta voce: prova con Chrome o Safari.'); } return; }
  const n = ++detto;
  const tenta = (voci, k) => {
    if (n !== detto) return;
    if (k >= voci.length) { if (clip) return registrata(clip); if (!voceMuta) { voceMuta = true; toast('La voce non parte su questo dispositivo: controlla il volume e la sintesi vocale in italiano nelle impostazioni.'); } return; }
    const occupata = S.speaking || S.pending; if (occupata) S.cancel(); S.resume();
    setTimeout(() => {
      if (n !== detto) return; const v = voci[k], u = frase = new SpeechSynthesisUtterance(x); u.lang = v?.lang.replace('_', '-') || 'it-IT'; if (v) u.voice = v; u.rate = 1.05; // "frase" resta in memoria: su Android altrimenti può interrompersi
      let finito = false; const oltre = () => { if (finito) return; finito = true; tenta(voci, k + 1); };
      u.onstart = () => { finito = true; voceMuta = false; if (v) mem.set('voce', v.voiceURI); }; u.onerror = e => { if (!['canceled', 'interrupted'].includes(e.error)) oltre(); };
      S.speak(u); setTimeout(() => { if (!finito && n === detto) { S.cancel(); oltre(); } }, 2000);
    }, occupata || k ? 140 : 0);
  };
  setTimeout(() => tenta(vociItaliane(), 0), attesa);
}
const sveglia = () => { try { const u = new SpeechSynthesisUtterance('ok'); u.volume = 0; u.lang = 'it-IT'; speechSynthesis.speak(u); } catch {} }; // sblocca la voce con il primo tocco
const soloBimbi = t => t.members.every(id => giocatore(id)?.kid);
const forse = p => Math.random() < p;
function serie(t, ok) { const x = st(t.id); x.s = ok ? Math.max(1, (x.s || 0) + 1) : Math.min(-1, (x.s || 0) - 1); return x.s; }
function commenta(t, ok, ms, prima, tempo) {
  const q = D(), k = serie(t, ok), n = t.name, bimbo = q.kid || soloBimbi(t);
  if (bimbo) return di(ok ? 'bimboSi' : 'bimboNo', n);
  if (jollyVivo(t.id)) return di(ok ? 'jollySi' : 'jollyNo', n);
  if (ok) { const g = inGara(); if (H.i > 1 && posto(t, g) === 1 && prima > 1) return di('testa', n); if (k >= 3 && forse(.7)) return di('serie', n); if (q.d === 3) return di('difficile', n); if (ms && ms < 1500 && forse(.6)) return di('veloce', n); return di('giusto', n); }
  if (tempo) return di('scaduto', n); if (k <= -3 && forse(.6)) return di('nera', n); if (q.d === 1) return di('clamoroso', n); return di('sbagliato', n);
}
function commentaTutti(ris) {
  const v = ris.filter(x => x.v), si = ris.filter(x => x.ok), sq = x => squadra(x.team); ris.forEach(x => x.v && serie(sq(x), x.ok));
  if (D().kid) return si.length ? di('bimboSi', nomi(si.map(sq))) : di('bimboNo', nomi(ris.map(sq)));
  if (!v.length || !si.length) return di('nessuno'); if (si.length === ris.length && ris.length > 1) return di('tutti'); if (si.length === 1 && ris.length > 2) return di('solo', sq(si[0]).name);
  // risultati misti: una volta si loda il più veloce, una volta si prende in giro chi ha sbagliato
  const no = v.filter(x => !x.ok); if (no.length && forse(.5)) return di(D().d === 1 ? 'clamoroso' : 'sbagliato', sq(no[Math.floor(Math.random() * no.length)]).name);
  return di('giusto', sq(si[0]).name);
  const gaffe = v.filter(x => !x.ok && !soloBimbi(sq(x))), lenti = si.filter(x => x.ms > 9000 && !soloBimbi(sq(x)));
  if (D().d === 1 && gaffe.length) return di('clamoroso', sq(gaffe[Math.floor(Math.random() * gaffe.length)]).name);
  if (si[0].ms < 2000 && forse(.5)) return di('veloce', sq(si[0]).name); if (lenti.length && forse(.7)) return di('lento', sq(lenti[0]).name);
  if (st(si[0].team).s >= 3 && forse(.6)) return di('serie', sq(si[0]).name); return D().d === 3 ? di('difficile', sq(si[0]).name) : gaffe.length && forse(.5) ? di('sbagliato', sq(gaffe[0]).name) : di('giusto', sq(si[0]).name);
}

let scaduto = false;
// chi risponde toccando e lascia scadere il tempo, sbaglia
setInterval(() => { if (ruolo === 'host' && H.fase === 'gioco' && H.qf === 'prenotata' && H.buzz.pid && aTocco() && Date.now() > H.buzz.fine + 800) giudica(false, null, true); }, 300);
function batti() {
  const el = document.querySelector('[data-tempo]'); if (!el) return;
  const fine = ruolo === 'host' ? (H?.qf === 'tutti' ? H.fine : H?.buzz?.fine) : C?.fine; if (!fine) return;
  const s = Math.max(0, Math.ceil((fine - Date.now()) / 1000)), x = String(s || 'Tempo!'); if (el.textContent !== x) el.textContent = x;
  if (!s && !scaduto) { scaduto = true; suona('tempo'); }
}
setInterval(batti, 200);

/* ---------- rete: partecipante ---------- */
let cp = null, cf = [], cc = null, cr, cgiro = 0;
const DEV = mem.get('dev') || (() => { const d = uid() + uid(); mem.set('dev', d); return d; })();
const IO = DEV + uid(); // un nome per scheda: due schede dello stesso telefono restano distinte
function entra(code, dati = {}) {
  ruolo = 'client'; C = { code, pid: null, tv: false, s: null, rete: 'giu', visto: 0, err: null, ...dati }; collega(); disegna();
}
function staccaTutto(tranne) { cf.forEach(f => f !== tranne && f.chiudi()); cf = cf.filter(f => f === tranne); if (cp && tranne !== cp) { const o = cp; cp = null; o.destroy(); } }
function collega() {
  clearTimeout(cr); staccaTutto(); cc = null; if (!C) return;
  const g = ++cgiro; C.rete = 'giu'; C.visto = Date.now(); let aperti = 0;
  const ciao = { k: 'ciao', dev: IO, pid: C.pid, tv: C.tv, pk: miaPk };
  const arriva = (canale, tronco) => m => {
    if (g !== cgiro || !C || !m || (cc && cc !== canale)) return;
    if (!cc) { if (m.k !== 'stato') return; cc = canale; clearTimeout(cr); C.rete = 'su'; C.err = null; staccaTutto(tronco); saluta(); }
    C.visto = Date.now(); if (m.k === 'chi') return saluta(); if (m.k === 'stato') riceviStato(m);
    if (m.k === 'foto' && C.key) C.key.then(k => decifra(k, m)).then(d => { if (buonaFoto(d, 120000) && impronta(d) === m.h) { FOTO[m.h] = d; disegna(); } }).catch(() => {});
  };
  const caduto = canale => { if (g === cgiro && cc === canale && C) { C.rete = 'giu'; disegna(); cr = setTimeout(() => g === cgiro && collega(), 700); } };
  FILI.forEach(url => { let canale; const f = new Filo(url, BASE(C.code) + 'c/' + IO, () => { if (g !== cgiro) return; aperti++; canale.send(ciao); }, m => arriva(canale, f)(m), () => caduto(canale)); canale = { send: m => f.pub(BASE(C.code) + 'h', { d: IO, m }) }; cf.push(f); });
  // riserva: collegamento diretto, solo se i server non rispondono in fretta
  setTimeout(() => {
    if (g !== cgiro || cc || !C) return; const p = cp = new Peer(opzPeer());
    p.on('open', () => { if (p !== cp || cc) return; aperti++; const c = p.connect(PREFISSO + C.code, { reliable: true }); c.on('open', () => { if (!cc) c.send(ciao); }); c.on('data', m => arriva(c, p)(m)); c.on('close', () => caduto(c)); });
    p.on('error', () => {});
  }, FILI.length ? 3500 : 0);
  cr = setTimeout(() => { if (g !== cgiro || cc || !C) return;
    C.err = aperti ? 'Non trovo la partita ' + C.code + '. Controllate il codice e che sul telefono del conduttore ci sia la versione ' + VER.n + ' con la partita aperta. Continuo a riprovare.' : 'Questo dispositivo non raggiunge i server del gioco. Provate a passare dal Wi-Fi ai dati mobili, o il contrario. Continuo a riprovare.';
    disegna(); collega(); }, 11000);
}
function riceviStato(m) {
  if (m.n && C.s?.n === m.n && C.vista === cc) return; C.vista = cc;
  if (m.pk && m.pk !== C.pk) { C.pk = m.pk; C.key = accordo(m.pk); C.key.catch(() => {}); }
  const prima = C.s; C.s = m; chiediFoto(); { const f = m.buzz ? Date.now() + m.buzz.ms : m.ms !== undefined ? Date.now() + m.ms : null, uguale = prima && prima.i === m.i && prima.qf === m.qf && prima.buzz?.team === m.buzz?.team; C.fine = uguale && f && C.fine && Math.abs(f - C.fine) < 1500 ? C.fine : f; } if (m.qf !== prima?.qf) scaduto = false;
  if (C.pid && !m.teams.some(t => t.members.some(x => x.id === C.pid))) C.pid = null;
  if (m.ev) { if (m.ev === 'buzz') scaduto = false; if (C.tv) suona(m.ev); else if (m.ev === 'buzz' && navigator.vibrate) navigator.vibrate(120); }
  if (m.voce && m.voce !== 'host' && (m.voce === 'tutti' || C.tv) && (m.voce !== 'auto' || oratoreOk)) { if (m.fase === 'fine' && prima && prima.fase !== 'fine') racconta(m.annuncio, 4200, m.bk, m.vt); else if (m.fase === 'gioco' && m.bat && m.bat !== prima?.bat) racconta(m.bat, 250, m.bk, m.vt); }
  if (!prima || m.i !== prima.i || m.qf !== prima.qf) { C.premuto = C.scelta = false; if (m.qf !== 'puntate') C.punt = null; }
  disegna();
}
// una risposta o una puntata persa per strada viene rimandata
function insisti(msg, fatto) { let k = 0; const i = C.s.i, qf = C.s.qf, manda = () => { try { cc.send(msg); } catch {} }; manda(); const t = setInterval(() => { if (ruolo !== 'client' || !C?.s || C.s.i !== i || C.s.qf !== qf || fatto(C.s) || ++k > 6) return clearInterval(t); manda(); }, 700); }
const miaDi = s => s.teams.find(t => t.members.some(m => m.id === C.pid))?.id;
const saluta = () => { if (!/[?&]tv=1/.test(location.search)) mem.set('io', { code: C.code, pid: C.pid, tv: C.tv }); try { cc?.send({ k: 'ciao', dev: IO, pid: C.pid, tv: C.tv, pk: miaPk }); } catch {} };
setInterval(() => { if (ruolo !== 'client' || !C || C.rete !== 'su') return; try { cc.send({ k: 'ping', n: C.s?.n || '-', pid: C.pid || null, tv: !!C.tv, aud: oratoreOk }); } catch {} if (Date.now() - C.visto > 9000) { C.rete = 'giu'; disegna(); collega(); } }, 1500);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return; if (ruolo) sveglio();
  if (ruolo === 'client' && C && Date.now() - C.visto > 4000) collega();
  if (ruolo === 'host' && H.fase !== 'setup' && peer) { fili.forEach(f => Date.now() - f.visto > 12000 && f.fine()); if (peer.disconnected || peer.destroyed) apriPeer(true); }
});

/* ---------- pezzi di schermo ---------- */
const pressa = (act, val, txt, on) => `<button class="chip" data-a="${act}" data-v="${esc(val)}" aria-pressed="${!!on}">${esc(txt)}</button>`;
const piede = (h) => `<div class="piede"><div class="row">${h}</div></div>`;
const cartaDomanda = (q, risp, { act, sba = [], scelta } = {}) => `<div class="carta ${q.kid ? 'kid' : ''}"><div class="tema">${esc(q.tema)}${q.kid ? ', domanda per bambini' : ''}${q.et ? ' (' + esc(q.et) + ')' : ''}</div>
  ${imgDi(q) ? `<img class="foto" src="${esc(imgDi(q))}" alt="Immagine della domanda">` : q.fh ? '<p class="tenue picc">Arriva l\'immagine…</p>' : ''}
  <div class="testo">${esc(q.t)}</div>${q.mus ? '<p class="ascolta">🎧 Sarabanda! Ascoltate la musica e toccate la risposta.</p>' : ''}${q.o?.length ? `<ol class="opz">${q.o.map((o, i) => { const no = sba.includes(o), c = [risp && o === q.a && 'giusta', no && 'sba', act && !no && 'tocca', scelta === o && 'scelta'].filter(Boolean).join(' '), d = `<b>${LETT[i]}</b><span>${esc(o)}</span>`; return `<li class="${c}">${act && !no ? `<button data-a="${act}" data-v="${esc(o)}">${d}</button>` : d}</li>`; }).join('')}</ol>` : ''}
  ${risp ? `<div class="risp">Risposta: ${esc(q.a)}</div>${q.cr || q.fh || [MIE, BASI, MEMI, 'Indovinelli', 'Proverbi', 'Matematica e logica'].includes(q.tema) ? '' : `<a class="cred" href="${esc('https://it.wikipedia.org/w/index.php?search=' + encodeURIComponent(q.t.replace(/[?:]/g, '').replace(/^(Chi|Che cosa|Qual è|Quale|Quali|In quale|Di quale|Da quale|A quale|In|Come si chiama)\s+/, '') + ' ' + q.a))}" target="_blank" rel="noopener">Controlla su Wikipedia</a>`}${q.cr ? `<div class="cred">${esc(q.cr)}${q.ap ? ` <a href="https://music.apple.com/it/song/${esc(q.ap)}" target="_blank" rel="noopener">Ascoltala su Apple Music</a>` : ''}</div>` : ''}` : ''}</div>`;
const cartaTema = (q, finale) => `<div class="carta ${q.kid ? 'kid' : ''}"><div class="tema">${finale ? 'Domanda finale, si punta su' : 'Prossimo argomento' + (q.kid ? ', per bambini' : '')}${q.et ? ' (' + esc(q.et) + ')' : ''}</div><div class="testo">${esc(q.tema)}</div></div>`;
const segno = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const vEsito = (e, teams) => { const n = id => { const t = teams.find(t => t.id === id); return t ? (e?.tutti ? nomeAv(t) : esc(t.name)) : ''; };
  if (e?.tutti) return `<table class="punti esito">${e.tutti.map(x => `<tr class="${x.ok ? 'si' : ''}"><td>${x.ok ? '✓' : '✗'}</td><td>${n(x.team)}<br><span class="tenue picc">${x.v ? esc(x.v) + (x.ok && x.ms ? ', ' + (x.ms / 1000).toFixed(1).replace('.', ',') + ' s' : '') : 'nessuna risposta'}</span></td><td class="n">${segno(x.pt)}</td></tr>`).join('')}</table>`;
  return `<p class="disp" style="font-size:24px;margin:16px 0">${e?.ok ? e.pt + ' punti a ' + n(e.team) : 'Nessuno ha indovinato'}</p>`; };
const vBat = x => x ? `<p class="battuta"><span aria-hidden="true">🎙️</span><span>${esc(x)}</span></p>` : '';
const vPremi = p => p?.length ? `<section><h3>I premi della partita</h3><ul class="premi">${p.map(x => `<li><span class="tenue">${esc(x[0])}</span><b>${esc(x[1])}</b><span>${esc(x[2])}</span></li>`).join('')}</ul></section>` : '';
const vTab = (tab, teams, ora) => { const n = id => { const t = id && teams.find(t => t.id === id); return t ? nomeAv(t) : null; }; return `<div class="tab" tabindex="0">${tab.map((g, r) => `<div class="turno"><h3>${TURNI[g.length]}</h3>${g.map((m, i) => { const riga = (id, p) => `<div class="${m.w && m.w === id ? 'v' : m.w ? 'p' : ''}"><span>${n(id) || (r === 0 ? 'passa il turno' : 'da decidere')}</span><b>${p ?? ''}</b></div>`; return `<div class="sfida ${ora && ora.r === r && ora.i === i ? 'ora' : ''}">${riga(m.a, m.pa)}${riga(m.b, m.pb)}</div>`; }).join('')}</div>`).join('')}</div>`; };
const nomeAv = t => `<span class="av" aria-hidden="true">${avv(t)}</span> ${esc(t.name)}`;
const posto = (t, ts) => 1 + ts.filter(x => x.pt > t.pt).length;
let dett = null, scegliAv = null; // riga aperta in classifica, squadra che sta scegliendo l'avatar
const vAvatar = (t, teams, act) => `<div class="avatar" role="group" aria-label="Scegli l'avatar"><button data-a="scatta" data-v="${t.id}" class="scatta" aria-label="Scatta una foto">📸<small>Scatta</small></button><button data-a="foto" data-v="${t.id}" class="scatta" aria-label="Scegli una foto dalla galleria">${t.ft && FOTO[t.ft] ? avv(t) : '🖼️'}<small>Galleria</small></button>${AVATAR.map(a => { const p = teams.some(x => x !== t && x.id !== t.id && x.av === a); return `<button data-a="${act}" data-v="${a}" aria-pressed="${!t.ft && t.av === a}" ${p ? 'disabled' : ''}>${a}</button>`; }).join('')}</div>`;
function classifica(teams, mod) {
  const pos = (ruolo === 'host' ? H.pos : C?.s?.pos) || {}, max = Math.max(1, ...teams.map(t => t.pt)), giocato = teams.some(t => t.pt !== 0), mio = ruolo === 'client' && C.pid;
  return `<div class="lista punti">${[...teams].sort((a, b) => b.pt - a.pt).map(t => {
    const p = posto(t, teams), d = pos[t.id] ? pos[t.id] - p : 0, x = ruolo === 'host' ? { ...t, ...st(t.id), membri: t.members.map(id => giocatore(id)?.name) } : { ...t, membri: t.members.map(m => m.name) }, mia = mio && t.members.some(m => m.id === C.pid);
    return `<div class="riga ${mia ? 'mia' : ''}" data-r="${t.id}" style="--c:${t.c}"><button data-a="dett" data-v="${t.id}" aria-expanded="${dett === t.id}"><span class="pos">${giocato ? (p === 1 ? '👑' : p + 'º') : ''}</span><span class="av">${avv(t)}</span><span class="nm">${esc(t.name)}<i class="barra"><i data-b style="width:${Math.max(0, t.pt / max * 100)}%"></i></i></span>${d ? `<span class="mov ${d > 0 ? 'su' : 'gi'}" aria-label="${d > 0 ? 'sale' : 'scende'} di ${Math.abs(d)}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span>` : ''}<span class="n">${t.pt}</span></button>
    ${dett === t.id ? `<div class="dett"><p>${x.membri.length > 1 || x.membri[0] !== t.name ? esc(x.membri.join(', ')) + '. ' : ''}Risposte giuste ${x.ok || 0}, sbagliate ${x.no || 0}.${p > 1 ? ` A ${Math.max(...teams.map(y => y.pt)) - t.pt} punti dalla testa.` : ''}</p>${mod ? `<div class="row"><span>Correggi i punti</span><button class="mini fix" data-a="punti" data-v="${t.id}:-5" aria-label="Togli 5 punti a ${esc(t.name)}">−5</button><button class="mini fix" data-a="punti" data-v="${t.id}:5" aria-label="Aggiungi 5 punti a ${esc(t.name)}">+5</button></div>` : ''}${mia ? (scegliAv === t.id ? vAvatar(t, C.s.teams, 'avatar2') : `<button class="link" data-a="apriav" data-v="${t.id}">Cambia avatar</button>`) : ''}</div>` : ''}</div>`; }).join('')}</div>`;
}
const vPosizione = (mia, ts) => { if (!mia || !ts.includes(mia) || !ts.some(t => t.pt)) return ''; const p = posto(mia, ts), o = [...ts].sort((a, b) => b.pt - a.pt), pari = ts.filter(t => t.pt === mia.pt).length > 1;
  if (p === 1) { const s2 = o.find(t => t.pt < mia.pt); return `<p class="posiz">${pari ? 'Siete in testa a pari punti!' : `Siete in testa${s2 ? `, ${mia.pt - s2.pt} punti su ${esc(s2.name)}` : ''}!`}</p>`; }
  const su = [...o].reverse().find(t => t.pt > mia.pt); return `<p class="posiz">Siete al ${p}º posto, a ${su.pt - mia.pt} punti da ${esc(su.name)}.</p>`; };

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

const passi = n => `<div class="passi" role="img" aria-label="Passo ${n} di 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;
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
  ${H.size === 1 ? `<p>Ogni giocatore fa squadra da solo. Può scegliersi nome di battaglia e avatar, qui o dal suo telefono.</p>` : `
  <section><label class="l">Chi le forma</label><div class="chips">${pressa('come', 'caso', 'A caso', H.come === 'caso')}${pressa('come', 'mano', 'Le scelgo io', H.come === 'mano')}</div>
  <p class="tenue picc" style="margin-top:10px">${n} giocatori: ${descriviDivisione()}.</p></section>
  ${H.come === 'caso' ? `<button class="btn" data-a="mescola">Rimescola</button>` : `<div class="row"><span>Numero di squadre</span><button class="mini fix" data-a="nsq" data-v="-1" aria-label="Una squadra in meno">−</button><b class="fix">${H.teams.length}</b><button class="mini fix" data-a="nsq" data-v="1" aria-label="Una squadra in più">+</button></div>
  <section>${H.players.map(p => `<div class="voce"><span class="nome">${esc(p.name)} ${p.kid ? '<span class="bimbo">bambino</span>' : ''}</span><select data-c="assegna" data-v="${p.id}" aria-label="Squadra di ${esc(p.name)}" style="width:52%"><option value="">Scegli squadra</option>${H.teams.map(t => `<option value="${t.id}" ${t.members.includes(p.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>`).join('')}</section>`}
`}
  <section class="stack"><div class="row"><h3>Nomi e avatar</h3>${H.size > 1 ? '<button class="mini fix" data-a="nomicaso">Nomi a caso</button>' : ''}</div>${H.teams.map(t => `<div class="squadra" style="--c:${t.c}"><div class="row"><button class="avbtn fix" data-a="apriav" data-v="${t.id}" aria-expanded="${scegliAv === t.id}" aria-label="Cambia avatar di ${esc(t.name)}">${avv(t)}</button><div><label class="tenue picc" for="n${t.id}">${H.size === 1 ? 'Nome di battaglia' : 'Nome della squadra'}</label><input id="n${t.id}" class="nomesq" type="text" maxlength="24" data-c="nomesq" data-v="${t.id}" value="${esc(t.name)}"></div></div>${scegliAv === t.id ? vAvatar(t, H.teams, 'avatarhost') : ''}${H.size > 1 ? `<div>${t.members.map(id => esc(giocatore(id).name)).join(', ') || '<span class="tenue">Ancora nessuno</span>'}</div>` : ''}</div>`).join('')}</section>
  ${H.size > 1 && liberi.length ? `<p>Senza squadra: ${liberi.map(p => esc(p.name)).join(', ')}.</p>` : ''}
  ${piede(`<button class="btn fix" data-a="passo" data-v="1">Indietro</button><button class="btn pri" data-a="passo" data-v="3" ${squadreOk() ? '' : 'disabled'}>Argomenti</button>`)}`;
}
const squadreOk = () => H.teams.filter(t => t.members.length).length >= 2 && H.players.every(p => H.teams.some(t => t.members.includes(p.id)));
let aperte = new Set();
function vTemi() {
  const cats = [...window.DOMANDE.map(c => [c.cat, c.ico, Object.keys(c.temi)]), ...(TEMI[MIE] ? [[MIE, '✍️', [MIE]]] : []), ...(TEMI[BASI] ? [[BASI, '🎤', [BASI]]] : []), ...(TEMI[MEMI] ? [[MEMI, '😂', [MEMI]]] : [])];
  return `${passi(3)}<h2>Di che cosa si parla?</h2><p class="tenue">Tocca una categoria per prenderla tutta. Con la freccia vedi gli argomenti e togli quelli che non vuoi.</p><p><b>${H.topics.length} argomenti scelti, ${H.topics.reduce((x, t) => x + TEMI[t].qs.length, 0)} domande</b> su ${Object.values(TEMI).reduce((x, t) => x + t.qs.length, 0)}.</p>
  <div class="chips">${pressa('tutti', '1', 'Tutti', false)}${pressa('tutti', '0', 'Nessuno', false)}${pressa('sorpresa', '1', 'Sorprendimi', false)}</div>
  <section>${cats.map(([c, ico, temi]) => {
    const k = temi.filter(t => H.topics.includes(t)).length, giu = aperte.has(c), nq = temi.reduce((x, t) => x + TEMI[t].qs.length, 0);
    return `<div class="cat"><div class="cat-r"><button class="cat-b" role="checkbox" data-a="cat" data-v="${esc(c)}" aria-checked="${k === temi.length ? 'true' : k ? 'mixed' : 'false'}"><i>${k === temi.length ? '✓' : k ? '–' : ''}</i><span><b>${ico} ${esc(c)}</b><small>${k && k < temi.length ? `${k} argomenti su ${temi.length}` : `${temi.length === 1 ? '1 argomento' : temi.length + ' argomenti'}, ${nq} domande`}</small></span></button>${temi.length > 1 ? `<button class="mini freccia" data-a="apricat" data-v="${esc(c)}" aria-expanded="${giu}" aria-label="Argomenti di ${esc(c)}"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` : ''}</div>${giu && temi.length > 1 ? `<div class="chips">${temi.map(t => pressa('tema', t, t, H.topics.includes(t))).join('')}</div>` : ''}</div>`; }).join('')}
  <details data-cat="_mie" ${aperte.has('_mie') ? 'open' : ''}><summary><h3>Aggiungi domande vostre</h3></summary><p class="tenue picc">Una per riga: Domanda|Giusta|Sbagliata|Sbagliata|Sbagliata. Con * davanti è per bambini. Le sbagliate sono facoltative.</p><textarea id="mie" aria-label="Domande vostre" placeholder="In che anno si sono sposati i nonni?|1968|1971|1965|1970">${esc(mem.get('mie', ''))}</textarea><button class="btn" data-a="mie" style="margin:10px 0 18px">Salva le nostre domande</button></details>
  <details data-cat="_basi" ${aperte.has('_basi') ? 'open' : ''}><summary><h3>Carica le vostre basi musicali</h3></summary><p class="tenue picc">Scegli file audio senza voce che hai già sul dispositivo. Il nome del file è la risposta, per esempio "Azzurro.mp3". Restano solo qui e si sentono da questo dispositivo.</p>
  <label class="btn" style="cursor:pointer">Scegli i file audio<input type="file" accept="audio/*" multiple data-c="basi" hidden></label>${basi.map(b => `<div class="voce"><span class="nome">${esc(b.nome)}</span><button class="mini" data-a="provabase" data-v="${b.id}" aria-label="Ascolta ${esc(b.nome)}">▶</button><button class="mini" data-a="togliBase" data-v="${b.id}" aria-label="Togli ${esc(b.nome)}">✕</button></div>`).join('')}<div style="height:14px"></div></details>
  <details data-cat="_memi" ${aperte.has('_memi') ? 'open' : ''}><summary><h3>Carica i vostri meme</h3></summary><p class="tenue picc">Scegli le immagini dalla galleria, poi scrivi il nome di ciascuna: è la risposta giusta. Restano su questo telefono e arrivano cifrate solo a chi gioca. Al gioco si aggiunge la categoria "I nostri meme".</p><label class="btn" style="cursor:pointer">Scegli le immagini<input type="file" accept="image/*" multiple data-c="memi" hidden></label>${memi.map(m => `<div class="voce"><img src="${m.img}" alt="" style="width:52px;height:52px;object-fit:cover;border-radius:8px;flex:none"><input id="m${m.id}" type="text" maxlength="60" data-c="nomememe" data-v="${m.id}" value="${esc(m.nome)}" aria-label="Nome del meme"><button class="mini" data-a="togliBase" data-v="${m.id}" aria-label="Togli ${esc(m.nome)}">✕</button></div>`).join('')}<div style="height:14px"></div></details></section>
  ${piede(`<button class="btn fix" data-a="passo" data-v="2">Indietro</button><button class="btn pri" data-a="passo" data-v="4" ${H.topics.length ? '' : 'disabled'}>Regole</button>`)}`;
}
const spunta = (k, t, s) => `<label class="check"><input type="checkbox" data-c="opz" data-v="${k}" ${H[k] ? 'checked' : ''}><span><b>${t}</b><br><span class="tenue picc">${s}</span></span></label>`;
function vRegole() {
  const bimbi = H.players.some(p => p.kid), senza = H.teams.filter(t => t.members.length && !haBimbo(t)), tutti = H.modo === 'tutti';
  return `${passi(4)}<h2>Come si gioca</h2>
  <section style="margin-top:14px"><label class="l">Chi conduce gioca?</label><div class="chips">${pressa('io', '', 'No, conduco e basta', !H.io)}${H.players.map(p => pressa('io', p.id, 'Sì, sono ' + p.name, H.io === p.id)).join('')}</div>${H.io ? '<p class="tenue picc" style="margin-top:10px">Non vedrai le risposte in anticipo e avrai il tuo pulsante. Il gioco corregge da solo: se rispondono a voce, tocca l\'opzione che dicono.</p>' : ''}</section>
  <section><label class="l">Chi risponde</label><div class="chips">${pressa('modo', 'prenota', 'Chi si prenota', !tutti)}${pressa('modo', 'tutti', 'Tutti insieme', tutti)}</div><p class="tenue picc" style="margin-top:10px">${tutti ? 'Ogni squadra sceglie dal telefono entro il tempo. Il primo che indovina prende il punteggio di partenza, il secondo uno in meno, e così via: mai due squadre con gli stessi punti.' : 'Il primo che preme il pulsante risponde. Se sbaglia, tocca agli altri.'}</p></section>
  ${tutti ? '' : `<section><label class="l">Come si risponde</label><div class="chips">${pressa('risposta', 'voce', 'A voce', H.risposta === 'voce')}${pressa('risposta', 'tocco', 'Toccando la risposta', H.risposta === 'tocco')}</div><p class="tenue picc" style="margin-top:10px">${H.risposta === 'tocco' ? 'Chi si prenota tocca una delle quattro opzioni sul suo telefono e il gioco corregge da solo. Se scade il tempo, è sbagliato.' : 'Chi si prenota risponde a voce e decidi tu.'}</p></section>`}
  <section><label class="l">Secondi per rispondere</label><div class="chips">${[5, 10, 15, 20, 30].map(n => pressa('secs', n, n, H.secs === n)).join('')}</div></section>
  <section><label class="l">Difficoltà delle domande</label><div class="chips">${[[1, 'Facili'], [2, 'Medie'], [3, 'Difficili']].map(([n, t]) => pressa('livello', n, t, H.livelli.includes(n))).join('')}</div>
  <label class="l" style="display:block;margin-top:16px">Da quanti punti si parte</label><div class="chips">${[5, 10, 15, 20, 30].map(n => pressa('base', n, n, base0() === n)).join('')}</div><p class="tenue picc" style="margin:8px 0 12px">${tutti ? `Per esempio ${[0, 1, 2, 3].map(k => scala(k, H.teams.length)).join(', ')}… fino a 1.` : 'Se il primo sbaglia, chi risponde dopo prende un punto in meno.'}</p>
  ${tutti ? '' : spunta('puntiDiff', 'Punti in base alla difficoltà', 'Facili 5, medie 10, difficili 15. Se togli la spunta vale il punteggio di partenza.')}</section>
  <section>${bimbi ? spunta('bimbi', 'Domande per bambini', H.torneo ? 'Una su due, in giallo, nelle sfide in cui tutte e due le squadre hanno un bambino.' : 'Una su due, in giallo. Rispondono solo le squadre con un bambino.' + (senza.length ? ' Restano fuori: ' + senza.map(t => esc(t.name)).join(', ') + '.' : '')) : ''}
  ${!tutti && H.risposta === 'voce' ? spunta('opzioni', 'Mostra quattro opzioni', 'Se togli la spunta si risponde a memoria.') : ''}
  ${spunta('subito', tutti ? 'Risposte aperte subito' : 'Prenotazioni aperte subito', 'Se togli la spunta le apri tu, dopo aver letto la domanda.')}
  ${spunta('malus', 'Penalità', 'Chi sbaglia perde 5 punti.')}
  ${spunta('proietta', 'Proietto il mio schermo sulla TV', 'Nasconde la risposta esatta e le domande non ancora uscite. Se rispondono a voce, tocchi l\'opzione che dicono e il gioco corregge.')}</section>
  ${piede(`<button class="btn fix" data-a="passo" data-v="3">Indietro</button><button class="btn pri" data-a="passo" data-v="5">Durata ed extra</button>`)}`;
}
function vDurata() {
  const d = disponibili(), n = H.teams.length; let k = 2; while (k < n) k *= 2; const tor = H.torneo, N = tor ? (n - 1) * H.nSfida : H.n;
  return `${passi(5)}<h2>Durata ed extra</h2>
  <section style="margin-top:14px"><label class="l">Formula</label><div class="chips">${pressa('formula', '0', 'Partita unica', !tor)}<button class="chip" data-a="formula" data-v="1" aria-pressed="${tor}" ${n < 3 || n > 32 ? 'disabled style="opacity:.45"' : ''}>Torneo</button></div>
  <p class="tenue picc" style="margin-top:10px">${n < 3 ? 'Per il torneo servono almeno tre squadre.' : tor ? `Sfide a due, chi perde esce. Con ${n} squadre si parte da: ${TURNI[k / 2].toLowerCase()}. ${k > n ? `Al primo turno ${k - n === 1 ? 'una squadra passa' : k - n + ' squadre passano'} senza giocare.` : ''} In tutto ${n - 1} sfide.` : 'Tutte le squadre giocano insieme fino alla classifica finale.'}</p></section>
  <section><label class="l">${tor ? 'Domande per ogni sfida' : 'Domande'}</label><div class="chips">${tor ? [3, 5, 7, 10, 15].map(x => pressa('nSfida', x, x, H.nSfida === x)).join('') : [10, 15, 20, 30, 50, 100].map(x => pressa('n', x, x, H.n === x)).join('')}</div>${d < N ? `<p style="margin-top:10px">Con questi argomenti e livelli ci sono ${d} domande, ne servono ${N}. ${tor ? 'Alcune potrebbero ripetersi.' : 'Aggiungine altri per arrivarci.'}</p>` : ''}</section>
  <section><label class="l">Sarabanda: domande musicali in più</label><div class="chips">${[[0, 'Nessuna'], [10, 'Ogni 10'], [5, 'Ogni 5'], [3, 'Ogni 3']].map(([v, t]) => pressa('sara', v, t, H.sara === v)).join('')}</div><p class="tenue picc" style="margin-top:10px">Parte un brano senza parole e continua finché c'è tempo. Niente prenotazione: ognuno tocca la risposta dal suo telefono, e chi indovina prima prende più punti.</p></section>
  <section>${spunta('sotto', 'Musica nelle domande sulla musica', 'Accompagna anche le domande scritte che parlano di canzoni e musicisti. Si ferma quando qualcuno si prenota.')}
  ${spunta('battute', 'Battute del conduttore', 'Commenti su veloci, lenti ed errori clamorosi. Con i bambini sono sempre gentili.')}
  ${H.battute ? spunta('voce', 'Battute ad alta voce', 'Una voce italiana le legge a ogni risposta.') + (H.voce ? `<div class="chips" style="margin:2px 0 10px">${[['auto', 'Automatico'], ['host', 'Da questo telefono'], ['tv', 'Dalla TV'], ['tutti', 'Da tutti']].map(([v, t]) => pressa('dove', v, t, doveVoce() === v)).join('')}</div><div class="chips" style="margin:2px 0 10px">${[['reg', 'Voce registrata'], ['tel', 'Voce del telefono']].map(([v, t]) => pressa('tipovoce', v, t, (H.voceTipo || 'reg') === v)).join('')}</div><p class="tenue picc">La voce registrata funziona su tutti i telefoni. Quella del telefono dice anche i nomi, ma su alcuni modelli resta muta.</p><button class="btn" data-a="provavoce">Prova la voce</button>` : '') : ''}
  ${spunta('jollyOn', 'Jolly', `Ogni squadra ne ha uno ${tor ? 'per sfida' : 'a partita'}. Lo gioca quando conosce solo l'argomento: se indovina, i punti raddoppiano.`)}
  ${spunta('finaleOn', 'Domanda finale con puntata', `${tor ? 'Solo nella finale del torneo. ' : ''}Si vede l'argomento e ogni squadra punta i suoi punti. Chi indovina li guadagna, chi sbaglia li perde.`)}
  ${spunta('premiOn', 'Premi di fine partita', 'Dito più veloce, cecchini, rimonta e cucchiaio di legno.')}</section>
  ${piede(`<button class="btn fix" data-a="passo" data-v="4">Indietro</button><button class="btn pri" data-a="stanza">Apri la partita</button>`)}`;
}
const linkGioco = () => !window.QUIZZONE_DEMO && /^https?:$/.test(location.protocol) ? location.href.split(/[?#]/)[0] + '?partita=' + H.code : null;
function vAttesa() {
  const on = new Set([...[...conns.values()].map(i => i.pid), H.io]), tv = [...conns.values()].filter(i => i.tv).length, l = linkGioco(); let qr = '';
  if (l && window.qrcode) { const q = qrcode(0, 'M'); q.addData(l); q.make(); qr = `<div class="qr">${q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}</div>`; }
  return `<div class="top"><h2>Fate entrare tutti</h2>${statoRete()}</div>
  <p class="tenue">${l ? 'Inquadrate il QR, oppure aprite il gioco e scrivete il codice.' : 'Scrivete questo codice nel gioco.'}</p>
  <div class="codice" role="img" aria-label="Codice ${H.code}">${[...H.code].map(c => `<b>${c}</b>`).join('')}</div>${qr}
  ${l ? `<button class="btn" data-a="condividi">Manda il link</button><button class="btn" data-a="finestra" style="margin-top:10px">Apri il tabellone in un'altra finestra</button><p class="tenue picc" style="margin-top:8px">Il tabellone non mostra mai la risposta prima del tempo. Va bene per un computer collegato alla TV; su una smart TV apri il gioco dal browser e scrivi il codice.</p>` : ''}
  <section><h3>Collegati: ${H.players.filter(p => on.has(p.id)).length} su ${H.players.length}${tv ? ', più la TV' : ''}</h3><p><b>Pronte ${H.teams.filter(t => t.pronta || t.members.includes(H.io)).length} squadre su ${H.teams.length}.</b></p><p class="tenue picc">Ne basta uno per squadra. Chi non ha il telefono può alzare la mano: lo prenoti tu.</p>
  <div class="stack">${H.teams.map(t => `<div class="squadra" style="--c:${t.c}"><b>${nomeAv(t)}${t.pronta || t.members.includes(H.io) ? ' ✅' : ''}</b><div>${t.members.map(id => (on.has(id) ? '✓ ' : '') + esc(giocatore(id).name)).join(', ')}</div></div>`).join('')}</div></section>
  ${piede(`<button class="btn fix" data-a="modifica">Modifica</button><button class="btn pri" data-a="via">${H.torneo ? 'Vai al tabellone' : 'Si comincia'}</button>`)}`;
}
const statoRete = () => `<span class="stato ${rete === 'su' ? '' : 'giu'}">${rete === 'su' ? 'Partita ' + H.code : 'Senza rete'}</span>`;
function vTabellone() {
  const m = H.tt && H.tab[H.tt.r][H.tt.i], nuovo = !H.tab.some(g => g.some(x => x.pa !== undefined));
  return `<div class="top"><h2>Tabellone</h2>${statoRete()}</div>${m ? `<div class="carta"><div class="tema">${nomeTurno()}, prossima sfida</div><div class="testo">${esc(squadra(m.a).name)} contro ${esc(squadra(m.b).name)}</div></div><button class="btn pri" data-a="sfida" style="margin:16px 0">Inizia la sfida</button>` : ''}
  ${nuovo ? '<button class="btn" data-a="sorteggio">Rifai il sorteggio</button>' : ''}<section>${vTab(H.tab, H.teams, H.tt)}</section><button class="link" data-a="modifica2">Annulla il torneo e torna alle impostazioni</button>`;
}
function vConduci() {
  const q = D(), ult = H.i === H.qs.length - 1, conFinale = ult && H.finaleOn && !H.finaleFatta && !H.spar && ultimaSfida(), pari = ult && !conFinale && H.qf === 'svelata' && inTesta().length > 1, opz = conOpz(), sv = H.qf === 'svelata', vedo = !segreto() || H.vista || sv, mia = miaSq();
  const testa = `<div class="top"><h3>${mia ? `<span class="av">${avv(mia)}</span> ` : ''}${H.torneo ? esc(nomeTurno()) + ', ' : ''}${H.spar ? 'Spareggio' : H.finale ? 'Domanda finale' : `Domanda ${H.i + 1} di ${H.qs.length}`}</h3>${statoRete()}</div>${H.spar ? `<p>Giocano solo ${esc(nomi(H.spar.map(squadra)))}. Chi indovina vince.</p>` : ''}${H.annullata && ['pronta', 'puntate'].includes(H.qf) ? '<p><b>Domanda annullata.</b> Eccone un\'altra.</p>' : ''}`;
  const qq = { ...q, et: etichetta(q) }, carta = (segreto() && H.qf === 'pronta') || H.qf === 'puntate' ? cartaTema(qq, H.finale) : cartaDomanda({ ...qq, o: opz && !(segreto() && coperte()) ? q.o : [] }, vedo, { act: opz && (H.qf === 'prenotata' || (H.qf === 'tutti' && H.sel)) ? 'scelta' : null, sba: H.sba });
  let chi = '', h = '';
  if (H.qf === 'pronta') h += `${segreto() ? '' : '<p class="tenue">Solo tu vedi la domanda.</p>'}<button class="btn pri" data-a="esce">Fai uscire la domanda</button>`;
  if (H.qf === 'pronta' && H.jollyOn && !H.spar) { const g = inGara(); h += `<section><h3>Jolly</h3><p class="tenue picc">Si gioca adesso, dal telefono o toccando qui.</p><div class="chips">${g.map(t => `<button class="chip" data-a="jolly" data-v="${t.id}" aria-pressed="${jollyVivo(t.id)}" ${puoJolly(t) ? '' : 'disabled style="opacity:.4"'}>${esc(t.name)}${H.jolly[t.id] !== undefined && !jollyVivo(t.id) ? ', già usato' : ''}</button>`).join('')}</div></section>`; }
  if (H.qf === 'puntate') { const g = H.teams.filter(puo), k = g.filter(t => H.puntate[t.id] !== undefined).length, sel = H.sel && squadra(H.sel);
    if (mia && puo(mia)) h += `<section class="mia" style="margin-top:0"><h3>Quanto puntate voi, ${esc(mia.name)}?</h3><p class="tenue picc">Se indovinate li guadagnate, se sbagliate li perdete.</p><div class="chips">${tagli(maxPuntata(mia)).map(n => pressa('puntamia', n, n, H.puntate[mia.id] === n)).join('')}</div></section>`;
    const altre = g.filter(t => t !== mia);
    h += `<p style="margin-top:14px">Le altre squadre puntano dal telefono. <b>Pronte ${k} su ${g.length}.</b></p>${altre.length ? `<p class="tenue picc">Chi non ha il telefono: tocca la squadra e scegli la puntata.</p><div class="chips">${altre.map(t => `<button class="chip" data-a="sel" data-v="${t.id}" aria-pressed="${H.sel === t.id}">${H.puntate[t.id] !== undefined ? '✓ ' : ''}${esc(t.name)}</button>`).join('')}</div>` : ''}
    ${sel && sel !== mia ? `<section><label class="l">${esc(sel.name)} punta</label><div class="chips">${tagli(maxPuntata(sel)).map(n => `<button class="chip" data-a="puntahost" data-v="${n}">${n}</button>`).join('')}</div></section>` : ''}<button class="btn pri" data-a="esce" style="margin-top:16px">Chiudi le puntate e fai uscire la domanda</button>`; }
  if (H.qf === 'tutti') { const g = H.teams.filter(puo), k = Object.keys(H.risposte).length;
    chi = `<div class="chi" style="--c:var(--carta)"><div>Hanno risposto ${k} su ${g.length}</div><div class="tempo" data-tempo></div></div>`;
    h += `<p class="tenue picc">${H.sel ? (mia?.id === H.sel ? '<b>Tocca la tua risposta qui sopra.</b>' : `Tocca la risposta di <b>${esc(squadra(H.sel).name)}</b>.`) : 'Chi non ha il telefono: tocca la squadra, poi la sua risposta.'}</p><div class="chips">${g.map(t => `<button class="chip" data-a="sel" data-v="${t.id}" aria-pressed="${H.sel === t.id}" ${H.risposte[t.id] ? 'disabled' : ''}>${H.risposte[t.id] ? '✓ ' : ''}${esc(t.name)}</button>`).join('')}</div><button class="btn" data-a="chiuditutti" style="margin-top:16px">Chiudi le risposte</button>`; }
  if (H.qf === 'pronta' && !H.spar) h += `<button class="btn" data-a="lancia" style="margin-top:14px">🎧 Lancia una Sarabanda adesso</button>`;
  if (H.qf === 'letta') h += `<button class="btn pri" data-a="apri">${eTutti() ? 'Apri le risposte' : 'Apri le prenotazioni'}</button>`;
  if ((haMusica(q) || (traccia(q) && ['letta', 'aperta', 'tutti'].includes(H.qf))) && !['pronta', 'puntate'].includes(H.qf)) h = `<button class="btn" data-a="musica" style="margin-bottom:14px">${mus ? (mus.carica ? '⏳ Arriva la musica…' : '■ Ferma la musica') : '▶ Fai sentire la musica'}</button>` + h;
  if (H.qf === 'aperta') h += `${mia ? `<button class="buzz" data-a="miobuzz" ${puo(mia) ? '' : 'disabled'}>${puo(mia) ? 'Mi prenoto!' : H.out.includes(mia.id) ? 'Hai già risposto' : 'Tocca agli altri'}</button>` : '<p><b>Prenotazioni aperte.</b> Aspetto il primo.</p>'}<section><h3>Ha alzato la mano?</h3><p class="tenue picc">Tocca chi si è prenotato a voce.</p><div class="chips">${inGara().map(t => `<button class="chip" data-a="mano" data-v="${t.id}" ${puo(t) ? '' : 'disabled style="opacity:.4"'}>${esc(t.name)}</button>`).join('')}</div></section><button class="btn" data-a="svela">Nessuno la sa: mostra la risposta</button>`;
  if (H.qf === 'prenotata') {
    const t = squadra(H.buzz.team), daTel = aTocco() && H.buzz.pid;
    chi = `<div class="chi pop" data-chi="${H.i}-${t.id}" style="--c:${t.c}"><div>Risponde${q.kid ? ' un bambino di' : ''}</div><div class="disp">${nomeAv(t)}</div>${H.buzz.chi && H.buzz.chi !== t.name ? `<div>Ha premuto ${esc(H.buzz.chi)}</div>` : ''}<div class="tempo" data-tempo></div></div>`;
    if (opz) h += `<p>${H.buzz.pid && H.buzz.pid === H.io ? '<b>Tocca la tua risposta qui sopra.</b>' : daTel ? 'Sceglie dal suo telefono. Se serve, puoi toccare tu l\'opzione.' : 'Tocca l\'opzione che dicono: il gioco corregge.'}</p>`;
    if (vedo && !daTel) h += `<div class="row"><button class="btn ok" data-a="giusto">Giusto</button><button class="btn no" data-a="sbagliato">Sbagliato</button></div>`;
    else if (!opz) h += `<button class="btn pri" data-a="scopri">Scopri la risposta</button>`;
    else h += `<button class="btn" data-a="sbagliato">Non risponde: passa agli altri</button>`;
    h += `<button class="link" data-a="annulla">Annulla la prenotazione</button>`;
  }
  if (sv) h += `${vEsito(H.esito, H.teams)}<button class="btn pri" data-a="avanti">${!ult ? 'Prossima domanda' : conFinale ? 'Domanda finale con puntata' : pari ? 'Spareggio tra ' + esc(nomi(inTesta())) : H.torneo ? 'Chiudi la sfida: passa ' + esc(inTesta()[0].name) : 'Vai alla classifica finale'}</button>${pari && !H.torneo ? '<button class="btn" data-a="pari" style="margin-top:14px">Chiudi in parità</button>' : ''}`;
  if (!['pronta', 'puntate'].includes(H.qf)) h += `<button class="link" data-a="contesta">Domanda contestata: annulla e cambia</button>`;
  const occhio = H.io ? '' : `<button class="link" data-a="proietta">${H.proietta ? 'Non sto più proiettando: mostrami le risposte' : 'Sto proiettando: nascondi le risposte'}</button>`;
  return `${testa}<div class="griglia"><div>${carta}${chi}${vBat(H.bat)}</div><div style="margin-top:16px">${h}<section><h3>${H.torneo ? 'Punti della sfida' : 'Classifica'}</h3>${classifica(inGara(), true)}</section>${occhio}${H.battute ? `<br><button class="link" data-a="zitto">${H.voce ? 'Fai tacere la voce delle battute' : 'Leggi le battute ad alta voce'}</button>` : ''}<br><button class="link" data-a="fine">${H.torneo ? 'Chiudi la sfida adesso' : 'Chiudi la partita adesso'}</button></div></div>`;
}
const vCampione = (nome, tab, teams) => { const t = teams.find(x => x.name === nome); return `<div class="vince sorpresa" style="--d:3s"><p>Vince il torneo</p><div class="avgrande">${t ? avv(t) : ''}</div><div class="disp">${esc(nome)}</div></div>${vTab(tab, teams)}`; };
let inizioFine = 0; // le animazioni non ripartono se lo schermo si ridisegna
function festa() {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches || document.getElementById('festa')) return;
  const d = document.createElement('div'); d.id = 'festa'; d.setAttribute('aria-hidden', 'true');
  d.innerHTML = Array.from({ length: 90 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${COLORI[i % COLORI.length]};animation-delay:${3 + Math.random() * 2.5}s;animation-duration:${2.6 + Math.random() * 2.4}s;--x:${Math.round(Math.random() * 160 - 80)}px;${i % 3 ? '' : 'border-radius:50%'}"></i>`).join('');
  document.body.append(d); setTimeout(() => d.remove(), 12000);
}
function vPodio(teams) {
  const o = [...teams].sort((a, b) => b.pt - a.pt).slice(0, 3), v = teams.filter(t => t.pt === o[0].pt), giro = Date.now() - inizioFine;
  const col = (t, k) => t ? `<div class="gradino g${k} sorpresa" style="--d:${[3, 1.7, .6][k - 1]}s;--c:${t.c}"><span class="avgrande">${avv(t)}</span><b>${esc(t.name)}</b><div class="blocco"><span>${posto(t, teams)}º</span><small>${t.pt}</small></div></div>` : '';
  return `<div class="podio">${col(o[1], 2)}${col(o[0], 1)}${col(o[2], 3)}</div><div class="vince sorpresa" style="--d:3.4s;padding:6px 0 18px"><p>${v.length > 1 ? 'Parità! Vincono' : 'Vince'}</p><div class="disp">${v.map(t => esc(t.name)).join(' e ')}</div><p>con ${o[0].pt} punti</p></div>`;
}
const vExtra = (pag, pena, bat, teams, host) => { const n = id => teams.find(t => t.id === id); return `${vBat(bat)}${pena && n(pena.team) ? `<section class="pena"><h3>${pena.bimbi ? 'Premio di consolazione' : 'La penitenza'}</h3><p><b>${nomeAv(n(pena.team))}</b></p><p class="disp">${esc(pena.t)}</p>${host ? '<button class="btn" data-a="altrapena">Un\'altra!</button>' : ''}</section>` : ''}${pag ? `<section><h3>Le pagelle</h3><ul class="pagelle">${[...teams].filter(t => pag[t.id]).sort((a, b) => pag[b.id].voto - pag[a.id].voto).map(t => `<li><span class="voto">${pag[t.id].voto}</span><div><b>${nomeAv(t)}</b><br>${esc(pag[t.id].t)}</div></li>`).join('')}</ul></section>` : ''}`; };
const vFine = () => (H.torneo ? vCampione(campione(), H.tab, H.teams) : vPodio(H.teams) + classifica(H.teams)) + vExtra(H.pagelle, H.pena, H.bat, H.teams, true) + (H.premiOn ? vPremi(premiFinali()) : '') + `<section class="stack"><button class="btn pri" data-a="rivincita">${H.torneo ? 'Nuovo torneo' : 'Rivincita'}, stesse squadre</button><button class="btn" data-a="modifica">Cambia squadre o argomenti</button><button class="btn" data-a="esci">Esci</button></section>`;

function vPartecipa() {
  const s = C.s;
  if (!s) return `<section style="margin-top:12vh"><h2>Mi collego alla partita ${esc(C.code)}</h2><p class="tenue">${esc(C.err || 'Un momento.')}</p><button class="btn" data-a="lascia">Torna all'inizio</button></section>`;
  const giu = C.rete !== 'su' ? `<p class="stato giu">Collegamento perso, rientro da solo.</p>` : '';
  if (!C.pid && !C.tv) return `${giu}<h2>Chi sei?</h2><p class="tenue">Tocca il tuo nome. Un telefono per squadra può bastare.</p>
    <div class="stack">${s.teams.map(t => `<div class="squadra" style="--c:${t.c}"><b>${nomeAv(t)}</b><div class="chips" style="margin-top:8px">${t.members.map(m => `<button class="chip" data-a="sono" data-v="${m.id}">${esc(m.name)}${m.on ? ' ✓' : ''}</button>`).join('')}</div></div>`).join('')}</div>
    <section><button class="btn" data-a="tv">Usa questo schermo come tabellone (TV)</button></section><button class="link" data-a="lascia">Torna all'inizio</button>`;
  const mia = s.teams.find(t => t.members.some(m => m.id === C.pid)), pren = s.buzz && s.teams.find(t => t.id === s.buzz.team);
  const box = pren ? `<div class="chi pop" data-chi="${s.i}-${pren.id}" style="--c:${pren.c}"><div>${mia && pren.id === mia.id ? (s.tocco ? (s.buzz.pid === C.pid ? 'Tocca la risposta qui sopra!' : 'Tocca a voi!') : 'Tocca a voi, rispondete a voce!') : 'Si è prenotato per primo'}</div><div class="disp">${nomeAv(pren)}</div>${s.buzz.chi && s.buzz.chi !== pren.name ? `<div>${esc(s.buzz.chi)}</div>` : ''}<div class="tempo" data-tempo></div></div>` : '';
  const vinc = s.esito ? vEsito(s.esito, s.teams) : '';
  const testa = `${giu}<div class="top"><h3>${mia ? nomeAv(mia) + ', ' + mia.pt + ' punti' : 'Il quizzone di Natale'}</h3>${s.fase === 'gioco' ? `<span class="tenue">${s.sfida ? esc(s.sfida) + ', ' : ''}${s.spar ? 'spareggio' : s.finale ? 'domanda finale' : `${s.i + 1} di ${s.tot}`}</span>` : ''}</div>${s.fase === 'gioco' && s.annullata && s.qf === 'pronta' ? '<p><b>Domanda contestata e annullata.</b> Ne arriva un\'altra.</p>' : ''}${s.fase === 'gioco' && s.spar && s.qf === 'pronta' ? `<p><b>Spareggio</b> tra ${esc(nomi(s.teams.filter(t => s.spar.includes(t.id))))}.</p>` : ''}`;
  const prec = s.prec ? `<p class="tenue picc" style="margin:12px 0">Risposta di prima: <b>${esc(s.prec.a)}</b><br>${esc(s.prec.t)}</p>` : '';
  if (s.fase === 'fine') return giu + (s.campione ? vCampione(s.campione, s.tab, s.teams) : vPodio(s.teams) + classifica(s.teams)) + vExtra(s.pagelle, s.pena, s.bat, s.teams) + vPremi(s.premi);
  if (s.fase === 'tabellone') return `${testa}<section><h2>Tabellone</h2>${vTab(s.tab, s.teams)}</section>`;
  if (s.fase !== 'gioco') {
    const testa2 = `${giu}<div class="top"><h3>${mia ? nomeAv(mia) : 'Il quizzone di Natale'}</h3><span class="tenue">Partita ${esc(C.code)}</span></div>`, pronte = s.teams.filter(t => t.pr).length;
    const elenco = `<section><h3>Pronte ${pronte} su ${s.teams.length}</h3><div class="stack">${s.teams.map(t => `<div class="squadra attende ${t.pr ? 'si' : ''}" style="--c:${t.c}"><b>${nomeAv(t)}</b><span>${t.pr ? '✓ pronta' : t.members.some(m => m.on) ? 'sceglie nome e avatar…' : 'non ancora collegata'}</span></div>`).join('')}</div></section>`;
    const esci = `<button class="link" data-a="cambia">${C.tv ? 'Non usare come tabellone' : 'Non sono io, cambia nome'}</button>`;
    if (C.tv) return `${testa2}<section><h2>Tabellone pronto</h2><p class="tenue">Aspettiamo che tutti siano pronti e che il conduttore dia il via.</p><div class="codice">${[...C.code].map(c => `<b>${c}</b>`).join('')}</div></section>${elenco}${esci}`;
    if (mia?.pr || C.salvo) return `${testa2}<section class="aspetta"><div class="avgrande dondola">${mia ? avv(mia) : ''}</div><h2>${pronte === s.teams.length ? 'Ci siamo tutti!' : 'Tutto salvato!'}</h2><p>${pronte === s.teams.length ? '<b>La partita sta per iniziare.</b> Tocca al conduttore dare il via.' : '<b>La partita sta per iniziare.</b> Aspettiamo che gli altri salvino nome e avatar.'}</p><div class="puntini" aria-hidden="true"><i></i><i></i><i></i></div></section>${elenco}<button class="btn" data-a="ripensa">Cambia nome o avatar</button>${esci}`;
    return `${testa2}<section><h2>Ci sei!</h2><p class="tenue">Scegli il nome e l'avatar, poi tocca <b>Salva</b>.</p>${mia ? `<section><label class="l" for="mionome">Il nome della vostra squadra</label><input id="mionome" type="text" maxlength="24" value="${esc(C.bozza ?? mia.name)}"><p class="l" style="font-weight:700;margin:18px 0 6px">Il vostro avatar</p><p class="tenue picc">La foto arriva cifrata solo ai telefoni di questa partita e non resta online.</p>${vAvatar(mia, s.teams, 'avatar2')}</section>` : ''}</section>${esci}${piede('<button class="btn pri" data-a="pronto">Salva, siamo pronti</button>')}`;
  }
  const giocano = s.campo ? s.teams.filter(t => s.campo.includes(t.id)) : s.teams, dentro = mia && giocano.includes(mia) && (!s.spar || s.spar.includes(mia.id)) && (!s.q.kid || mia.kid);
  const mioTurno = pren && s.tocco && s.buzz.pid && s.buzz.pid === C.pid && !C.scelta && C.rete === 'su';
  const tuttiOra = s.qf === 'tutti' && dentro && !C.scelta && !s.risposto.includes(mia.id) && C.rete === 'su';
  const carta = ['pronta', 'puntate'].includes(s.qf) ? cartaTema(s.q, s.finale) : cartaDomanda(s.q, s.qf === 'svelata', { act: mioTurno ? 'rispondo' : tuttiOra ? 'tutti2' : null, sba: s.sba, scelta: C.scelta });
  const conta = s.qf === 'tutti' ? `<div class="chi" style="--c:var(--carta)"><div>${C.tv || !dentro ? `Hanno risposto in ${s.risposto.length}` : tuttiOra ? 'Tocca la risposta qui sopra!' : 'Risposta inviata'}</div><div class="tempo" data-tempo></div></div>` : s.qf === 'puntate' && C.tv ? `<p class="disp" style="font-size:28px;margin:20px 0">Puntate pronte: ${s.puntate.length}</p>` : '';
  if (C.tv) return `${testa}<div class="griglia"><div>${carta}${prec}${box}${conta}${vinc}${vBat(s.bat)}</div><div><h3>${s.campo ? 'La sfida' : 'Classifica'}</h3>${classifica(giocano)}</div></div>`;
  let pul = conta;
  if (s.qf === 'puntate') pul = dentro ? `<section><h3>Quanto puntate?</h3><p class="tenue picc">Se indovinate li guadagnate, se sbagliate li perdete. Potete cambiare finché il conduttore non chiude.</p><div class="chips">${tagli(Math.max(mia.pt, 10)).map(n => pressa('punto', n, n, C.punt === n && s.puntate.includes(mia.id))).join('')}</div></section>` : '<p>Tocca alle altre squadre.</p>';
  else if (s.qf === 'pronta' && s.jollyOn && !s.spar && mia) { const vivo = s.jolly[mia.id] === s.i, usato = s.jolly[mia.id] !== undefined && !vivo;
    pul = usato ? '<p class="tenue" style="margin-top:16px">Jolly già usato.</p>' : s.puoJolly.includes(mia.id) ? `<button class="btn ${vivo ? 'ok' : ''}" style="margin-top:18px" data-a="jolly2" aria-pressed="${vivo}">${vivo ? 'Jolly giocato: punti doppi! Tocca per ritirarlo' : 'Gioca il jolly su questa domanda'}</button>` : ''; }
  else if (s.qf !== 'svelata' && s.qf !== 'tutti' && !pren) {
    const fuori = s.out.includes(mia.id), nobimbo = s.q.kid && !mia.kid, escluso = (s.spar && !s.spar.includes(mia.id)) || !giocano.includes(mia), on = s.qf === 'aperta' && !escluso && !fuori && !nobimbo && !C.premuto && C.rete === 'su';
    pul = `<button class="buzz" data-buzz ${on ? '' : 'disabled'}>${on ? 'Mi prenoto!' : escluso ? (s.spar ? 'Spareggio: fate il tifo' : 'Non è la vostra sfida: fate il tifo') : fuori ? 'Avete già risposto' : nobimbo ? 'Tocca ai bambini' : C.premuto ? 'Inviato' : 'Aspetta'}</button>`;
  }
  return `${testa}${vPosizione(mia, giocano)}${carta}${prec}${box}${vinc}${vBat(s.bat)}${pul}<section><h3>${s.campo ? 'La sfida' : 'Classifica'}</h3><p class="tenue picc">Tocca una squadra per i dettagli.</p>${classifica(giocano)}</section>`;
}

let ultimo = '';
let dito = 0, rimandato = false;
const alzato = () => { clearTimeout(dito); dito = 0; if (rimandato) { rimandato = false; disegna(); } };
document.addEventListener('pointerdown', e => { if (!$app.contains(e.target) || e.target.closest('.buzz')) return; clearTimeout(dito); dito = setTimeout(alzato, 700); }, true);
['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, () => { if (dito) { clearTimeout(dito); dito = setTimeout(alzato, 80); } }, true));
document.addEventListener('click', () => { clearTimeout(dito); dito = 0; if (rimandato) setTimeout(() => { if (rimandato && !dito) { rimandato = false; disegna(); } }, 0); }, true);
function disegna() {
  if (dito) { rimandato = true; return; } rimandato = false;
  const finita = (ruolo === 'host' ? H.fase : C?.s?.fase) === 'fine'; if (finita && !inizioFine) { inizioFine = Date.now(); festa(); } if (!finita && inizioFine) { inizioFine = 0; document.getElementById('festa')?.remove(); }
  document.documentElement.style.setProperty('--passato', finita ? (inizioFine - Date.now()) / 1000 + 's' : '0s');
  document.body.classList.toggle('tv', !!(ruolo === 'client' ? C?.tv : ruolo === 'host' && H.proietta && ['gioco', 'tabellone'].includes(H.fase)));
  let h, chiave;
  if (!ruolo) { h = vHome(); chiave = 'home'; }
  else if (ruolo === 'client') { h = vPartecipa(); chiave = 'c' + C.pid + C.s?.fase + !!C.s?.teams?.find(t => t.id === miaDi(C.s))?.pr + C.s?.i + (C.s?.qf === 'pronta') + (C.s?.qf === 'svelata'); }
  else if (H.fase === 'setup') { h = [vGiocatori, vSquadre, vTemi, vRegole, vDurata][H.step - 1](); chiave = 's' + H.step; }
  else { h = { attesa: vAttesa, gioco: vConduci, tabellone: vTabellone, fine: vFine }[H.fase](); chiave = H.fase + H.i; }
  if (ruolo === 'client' && C.tv && C.s?.voce && C.s.voce !== 'host' && !oratoreOk) h = '<button class="btn pri" data-a="audiotv" style="margin-bottom:14px">🔊 Tocca qui per sentire la voce dalla TV</button>' + h;
  if (ruolo === 'client' && C.s && C.s.v !== VER.n) h = `<div class="avviso"><b>Il conduttore usa la versione ${esc(C.s.v || 'precedente')}, qui c'è la ${esc(VER.n)}.</b> Se qualcosa non torna, ricaricate la pagina su tutti e due.<button class="btn" data-a="ricarica">Ricarica questa</button></div>` + h;
  h += `<p class="ver">Versione ${esc(VER.n)}${VER.quando ? ', pubblicata il ' + esc(VER.quando) : ''}</p>`;
  const f = document.activeElement, tengo = f?.id && $app.contains(f) && /INPUT|TEXTAREA/.test(f.tagName) && chiave === ultimo ? { id: f.id, v: f.value, a: f.selectionStart, b: f.selectionEnd } : null;
  const vecchie = new Map(); document.querySelectorAll('.lista').forEach(l => { const y = l.getBoundingClientRect().top; l.querySelectorAll('[data-r]').forEach(e => vecchie.set(e.dataset.r, [e.getBoundingClientRect().top - y, e.querySelector('[data-b]').style.width, e.querySelector('.n').textContent])); });
  const ordine = [...vecchie.keys()].join();
  const foto = $app.querySelector('img.foto'), chi = $app.querySelector('.chi.pop, .chi.fermo')?.dataset.chi;
  $app.innerHTML = h; batti();
  const f2 = $app.querySelector('img.foto'); if (foto && f2 && foto.getAttribute('src') === f2.getAttribute('src')) f2.replaceWith(foto); // la foto non si ricarica
  const c2 = $app.querySelector('.chi.pop'); if (c2 && c2.dataset.chi === chi) c2.classList.replace('pop', 'fermo'); // il riquadro si anima una volta sola
  if (vecchie.size && !matchMedia('(prefers-reduced-motion:reduce)').matches) document.querySelectorAll('.lista').forEach(l => { const y = l.getBoundingClientRect().top, mossa = [...l.querySelectorAll('[data-r]')].map(e => e.dataset.r).join() !== ordine; l.querySelectorAll('[data-r]').forEach(e => {
    const v = vecchie.get(e.dataset.r); if (!v || !e.animate) return; const d = v[0] - (e.getBoundingClientRect().top - y), b = e.querySelector('[data-b]'), n = e.querySelector('.n'), opz = { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' };
    if (mossa && Math.abs(d) > 2) e.animate([{ transform: `translateY(${d}px)`, zIndex: d > 0 ? 2 : 1 }, { transform: 'none' }], opz);
    if (v[1] !== b.style.width) b.animate([{ width: v[1] }, { width: b.style.width }], opz); if (v[2] !== n.textContent) n.animate([{ transform: 'scale(1.5)' }, { transform: 'none' }], opz); }); });
  if (tengo) { const n = document.getElementById(tengo.id); if (n) { n.value = tengo.v; n.focus(); try { n.setSelectionRange(tengo.a, tengo.b); } catch {} } }
  if (chiave !== ultimo) { ultimo = chiave; scrollTo(0, 0); }
}

/* ---------- azioni ---------- */
function vaiA(n) {
  if (n === 2) { if (H.size > 1 && H.players.length < 3) H.size = 1; const ids = H.players.map(p => p.id).sort().join(), ora = H.teams.flatMap(t => t.members).sort().join(); if (ids !== ora) rifai(); if (H.size === 1) singoli(); }
  if (n === 3) H.teams = H.teams.filter(t => t.members.length);
  H.step = n; disegna();
}
function rifai() { if (H.size === 1) singoli(); else if (H.come === 'caso') aCaso(); else { H.teams = []; aMano(Math.max(2, divisione())); } }
function comincia() {
  H.st = {}; H.best = null; H.puntate = {}; H.storia = []; H.campo = null; H.tab = H.tt = null; H.teams.forEach(t => t.pt = 0);
  if (H.torneo && (H.teams.length < 3 || H.teams.length > 32)) H.torneo = false;
  if (!H.torneo) return avvia();
  sorteggia(); H.spar = null; H.finale = false; H.fase = 'tabellone'; cambia();
}
function avvia() { H.qs = pesca(); if (!H.qs.length) return toast('Non ci sono domande con questi argomenti e questa difficoltà.'); H.i = 0; H.spar = null; H.finale = H.finaleFatta = false; H.jolly = {}; H.dette = H.dette || []; H.teams.forEach(t => t.pt = 0); H.fase = 'gioco'; pronta(); setTimeout(scaricaVoci, 3000); }
function pronta(annullata = false) { fermaMusica(); ripresa = null; H.bat = null; detto++; H.annullata = annullata; H.dati = []; H.pos = Object.fromEntries(inGara().map(t => [t.id, posto(t, inGara())])); H.stPrima = JSON.stringify([H.st, H.best]); H.risposte = {}; H.sel = null; if (H.finale) H.puntate = {}; H.qf = H.finale ? 'puntate' : 'pronta'; H.out = []; H.sba = []; H.vista = false; H.buzz = null; H.esito = null; if (D().kid && (H.finale || !H.teams.some(puo))) D().kid = false; if (H.finale) proponi(); cambia(); if (ruolo === 'host' && H.fase === 'gioco') { preparaMusica(D()); scaricaProssimi(); } }
function chiudi() { fermaMusica(); clearTimeout(retry); clearTimeout(cr); giro++; cgiro++; fili.forEach(f => f.chiudi()); fili = []; if (peer) { const p = peer; peer = null; p.destroy(); } staccaTutto(); conns.clear(); cc = null; ruolo = null; H = C = null; if (location.search) history.replaceState(null, '', location.pathname); disegna(); }
let installabile = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installabile = e; if (!ruolo) disegna(); });

const conferma = {}; // doppio tocco per le azioni che chiudono la partita
const sicuro = (k, m) => { if (Date.now() - (conferma[k] || 0) < 4000) { conferma[k] = 0; return true; } conferma[k] = Date.now(); toast(m); return false; };
const A = {
  ricarica() { location.reload(); },
  conduco() { ruolo = 'host'; H = nuovoH(); sveglio(); disegna(); },
  riprendi() { ruolo = 'host'; H = { ...nuovoH(), ...mem.get('partita') }; for (const k in H.foto || {}) if (buonaFoto(H.foto[k])) FOTO[k] = H.foto[k]; vesti(); if (H.buzz) H.buzz.fine = Date.now() + H.secs * 1000; if (H.qf === 'tutti') H.fine = Date.now() + H.secs * 1000; sveglio(); apriStanza(true); disegna(); },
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
  togli(v) { H.players = H.players.filter(p => p.id !== v); if (H.io === v) H.io = null; mem.set('players', H.players); disegna(); },
  passo(v) { if (H.step === 1 && +v === 2 && document.getElementById('nomi').value.trim()) A.aggiungi(); vaiA(+v); },
  size(v) { H.size = +v; rifai(); disegna(); },
  come(v) { H.come = v; rifai(); disegna(); },
  mescola() { aCaso(); disegna(); },
  nsq(v) { aMano(Math.min(H.players.length, Math.max(2, H.teams.length + +v))); disegna(); },
  tema(v) { H.topics = H.topics.includes(v) ? H.topics.filter(t => t !== v) : [...H.topics, v]; disegna(); },
  cat(v) { const t = Object.keys(TEMI).filter(k => TEMI[k].cat === v), tutti = t.every(k => H.topics.includes(k)); H.topics = H.topics.filter(k => !t.includes(k)); if (!tutti) H.topics.push(...t); disegna(); },
  apricat(v) { aperte.has(v) ? aperte.delete(v) : aperte.add(v); disegna(); },
  tutti(v) { H.topics = v === '1' ? Object.keys(TEMI) : []; disegna(); },
  sorpresa() { H.topics = mescola(Object.keys(TEMI)).slice(0, 8); disegna(); },
  mie() { mem.set('mie', document.getElementById('mie').value); caricaTemi(); H.topics = H.topics.filter(t => TEMI[t] && t !== MIE); if (TEMI[MIE]) H.topics.push(MIE); disegna(); toast(TEMI[MIE] ? 'Domande salvate: ' + TEMI[MIE].qs.length : 'Nessuna domanda valida: servono almeno domanda e risposta.'); },
  n(v) { H.n = +v; disegna(); }, secs(v) { H.secs = +v; disegna(); },
  risposta(v) { H.risposta = v; disegna(); },
  stanza() { H.teams.forEach(t => { t.pronta = false; }); try { if (H.voce) sveglia(); } catch {}  H.fase = 'attesa'; if (!peer) apriStanza(false); cambia(); },
  modifica() { fermaMusica(); H.campo = null; H.fase = 'setup'; H.step = 1; mem.del('partita'); H.teams.forEach(t => t.pt = 0); disegna(); },
  async condividi() { const u = linkGioco(); try { if (navigator.share) await navigator.share({ title: 'Il quizzone di Natale', text: 'Entra nella partita ' + H.code, url: u }); else { await navigator.clipboard.writeText(u); toast('Link copiato.'); } } catch {} },
  finestra() { open(linkGioco() + '&tv=1', 'tabellone'); },
  via: comincia, rivincita: comincia,
  proietta() { if (H.proietta && !sicuro('occhio', 'Le risposte torneranno visibili su questo schermo. Tocca di nuovo per confermare.')) return; H.proietta = !H.proietta; salva(); disegna(); },
  scelta(v) { if (H.qf === 'tutti') { if (H.sel) rispostaTutti(squadra(H.sel), v); } else scegli(v); },
  scopri() { H.vista = true; salva(); disegna(); },
  rispondo(v) { if (C.scelta) return; C.scelta = v; insisti({ k: 'risposta', i: C.s.i, v }, () => false); disegna(); },
  esce() { if (!['pronta', 'puntate'].includes(H.qf)) return; const q = D(); const tr = traccia(q); if (tr) suonaMusica(tr); if (H.subito || H.finale) apriOra(); else { H.qf = 'letta'; cambia(); } },
  apri() { if (H.qf === 'letta') apriOra(); },
  musica() { if (mus) fermaMusica(); else { const tr = traccia(D()); if (tr) suonaMusica(tr); } disegna(); },
  modo(v) { H.modo = v; disegna(); }, nSfida(v) { H.nSfida = +v; disegna(); }, formula(v) { H.torneo = v === '1'; disegna(); },
  livello(v) { v = +v; const l = H.livelli.includes(v) ? H.livelli.filter(x => x !== v) : [...H.livelli, v]; if (!l.length) return toast('Serve almeno un livello.'); H.livelli = l; disegna(); },
  miobuzz() { const t = miaSq(), i = H.i; if (!t) return; document.querySelector('.buzz').disabled = true; setTimeout(() => { if (H?.i === i) prenota(t.id, H.io); }, 120); }, // piccolo ritardo per compensare quello della rete degli altri
  lancia() { const no = new Set(H.qs.map(q => q.id)), us = new Set(mem.get('usate', [])), cont = new Set(mem.get('contestate', [])), kid = inGara().every(soloBimbi); const t = Object.keys(TEMI).filter(soloMusica), l = mescola((TEMI[BASI] && forse(.6) ? [BASI] : t).flatMap(x => TEMI[x].qs).filter(q => q.kid === kid && !no.has(q.id) && !cont.has(q.id) && buona(q))), q = l.find(q => !us.has(q.id)) || l[0]; if (!q) return toast('Avete già ascoltato tutti i brani di questa partita.'); H.qs.splice(H.i, 0, { ...q, o: mescola([q.a, ...q.w]) }); pronta(); },
  tipovoce(v) { H.voceTipo = v; salva(); disegna(); },
  dove(v) { H.voceDove = v; H.voceScelta = v !== 'auto'; disegna(); },
  provavoce() { voceMuta = false; racconta('Ciao! Sono il conduttore. Se mi sentite, siete già a metà dell\'opera.', 0, 'prova', H.voceTipo); },
  zitto() { H.voce = !H.voce; if (!H.voce) taci(); salva(); disegna(); },
  altrapena() { H.pena.t = tira(H.pena.bimbi); parla(H.pena.t, 100); cambia(); },
  base(v) { H.base = +v; disegna(); }, sara(v) { H.sara = +v; disegna(); }, io(v) { H.io = v || null; disegna(); },
  dett(v) { dett = dett === v ? null : v; scegliAv = null; disegna(); },
  apriav(v) { scegliAv = scegliAv === v ? null : v; disegna(); },
  scatta(v) { fotoPer = v; scattaIn.value = ''; scattaIn.click(); },
  foto(v) { fotoPer = v; fotoIn.value = ''; fotoIn.click(); },
  avatarhost(v) { cambiaAvatar(squadra(scegliAv), v); scegliAv = null; disegna(); },
  avatar2(v) { scegliAv = null; try { cc.send({ k: 'avatar', v }); } catch {} },
  nomicaso() { const n = mescola(NOMI); H.teams.forEach((t, i) => t.name = n[i] || nomeSquadra(i)); disegna(); },
  jolly(v) { giocaJolly(squadra(v)); }, jolly2() { cc.send({ k: 'jolly', i: C.s.i }); },
  sel(v) { H.sel = v; disegna(); }, puntahost(v) { if (H.sel) punta(squadra(H.sel), +v); }, puntamia(v) { const t = miaSq(); if (t) punta(t, +v); },
  punto(v) { C.punt = +v; insisti({ k: 'punta', i: C.s.i, n: +v }, s => C.punt !== +v || (s.puntate || []).includes(miaDi(s))); disegna(); },
  tutti2(v) { if (C.scelta) return; C.scelta = v; insisti({ k: 'tutti', i: C.s.i, v }, s => (s.risposto || []).includes(miaDi(s))); disegna(); },
  chiuditutti() { chiudiTutti(); },
  pronto() { const v = document.getElementById('mionome').value.trim(); document.activeElement?.blur(); C.salvo = true; disegna();
    insisti({ k: 'pronto', v: true, nome: v }, s => s.teams.find(t => t.id === miaDi(s))?.pr); setTimeout(() => { const t = C?.s?.teams.find(t => t.id === miaDi(C.s)); if (C) { C.salvo = false; C.bozza = null; if (t && v && t.name !== v) toast('Questo nome è già preso: ne usiamo un altro.'); disegna(); } }, 1500); },
  ripensa() { C.bozza = null; insisti({ k: 'pronto', v: false }, s => !s.teams.find(t => t.id === miaDi(s))?.pr); },
  audiotv() { setTimeout(disegna, 500); },
  sfida() { const m = H.tab[H.tt.r][H.tt.i]; H.campo = [m.a, m.b]; avvia(); },
  sorteggio() { sorteggia(); cambia(); },
  modifica2() { if (sicuro('mod', 'Tocca di nuovo per annullare il torneo.')) A.modifica(); },
  provabase(v) { if (mus) { fermaMusica(); return; } suonaMusica({ id: 'prova', base: v }); },
  async togliBase(v) { try { await fatto((await db('readwrite')).delete(v)); } catch {} await caricaBasi(); H.topics = H.topics.filter(t => TEMI[t]); disegna(); },
  mano(v) { prenota(v, null); },
  annulla() { if (H.qf !== 'prenotata') return; [H.st, H.best] = JSON.parse(H.stPrima || '[{},null]'); H.buzz = null; H.vista = false; H.qf = 'aperta'; cambia(); },
  giusto() { giudica(true); }, sbagliato() { giudica(false); },
  svela() { if (H.qf !== 'aperta') return; fermaMusica(); di('nessuno'); H.qf = 'svelata'; H.esito = { ok: false }; segnaUsata(); cambia(); },
  avanti() { if (H.qf !== 'svelata') return; if (H.i >= H.qs.length - 1) {
      if (H.finaleOn && !H.finaleFatta && !H.spar && ultimaSfida()) { const q = altra(false, true); H.finaleFatta = true; if (q) { H.storia.push(H.teams.map(t => t.pt)); H.finale = true; H.qs.push(q); H.i++; return pronta(); } }
      H.finale = false;
      const v = inTesta(); let q = null;
      if (v.length > 1) q = altra(v.every(t => t.members.every(id => giocatore(id).kid)));
      if (!q) return fineGara();
      H.spar = v.map(t => t.id); H.qs.push(q);
    }
    H.storia.push(H.teams.map(t => t.pt)); H.i++; pronta(); },
  pari() { fineGara(); },
  contesta() {
    if (H.qf === 'pronta' || !sicuro('contesta', 'Tocca di nuovo per annullare la domanda e i suoi punti.')) return;
    const q = altra(D().kid, H.finale); if (!q) return toast('Non ci sono altre domande con cui sostituirla.');
    H.dati.forEach(([id, d]) => { squadra(id).pt -= d; });
    mem.set('contestate', [...new Set([...mem.get('contestate', []), D().id])]);
    [H.st, H.best] = JSON.parse(H.stPrima || '[{},null]'); for (const t in H.jolly) if (H.jolly[t] === H.i) delete H.jolly[t];
    H.qs[H.i] = q; pronta(true); },
  fine() { if (sicuro('fine', 'Tocca di nuovo per chiudere e vedere la classifica.')) fineGara(); },
  punti(v) { const [t, d] = v.split(':'); squadra(t).pt += +d; cambia(); },
  sono(v) { if (C.s?.voce === 'tutti') sveglia(); C.pid = v; C.tv = false; saluta(); disegna(); },
  tv() { sveglia(); C.tv = true; C.pid = null; saluta(); disegna(); if (!window.QUIZZONE_DEMO) document.documentElement.requestFullscreen?.().catch(() => {}); },
  cambia() { C.pid = null; C.tv = false; saluta(); disegna(); }
};
$app.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) { A[b.dataset.a](b.dataset.v); return; } if (e.target.closest('[data-buzz]')) premi(e); });
function premi(e) { const b = e.target.closest('[data-buzz]'); if (!b || b.disabled || C.premuto) return; e.preventDefault(); C.premuto = true; insisti({ k: 'buzz', i: C.s.i }, () => false); b.disabled = true; b.textContent = 'Inviato'; }
$app.addEventListener('pointerdown', e => { if (e.target.closest('[data-buzz]')) premi(e); });
$app.addEventListener('toggle', e => { const c = e.target.dataset?.cat; if (c) e.target.open ? aperte.add(c) : aperte.delete(c); }, true);
$app.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'cod') A.entra(); });
$app.addEventListener('input', e => { if (e.target.id === 'mionome' && C) C.bozza = e.target.value; }); // il nome scritto resta anche se si cambia avatar
$app.addEventListener('change', e => {
  const { c, v } = e.target.dataset;
  if (c === 'nomesq') { battezza(squadra(v), e.target.value); if (squadra(v).name !== e.target.value.trim()) toast('Nome vuoto o già usato.'); }
  if (c === 'memi') { (async () => { let n = 0; for (const f of e.target.files) { try { const img = await riduci(f, 560, 70000); await fatto((await db('readwrite')).put({ id: uid(), nome: titolo(f.name).slice(0, 60) || 'Meme', img, fh: impronta(img) })); n++; } catch {} } await caricaBasi(); if (TEMI[MEMI] && !H.topics.includes(MEMI)) H.topics.push(MEMI); aperte.add('_memi'); disegna(); toast(n ? 'Meme caricati: ' + n + '. Ora scrivi i nomi.' : 'Non riesco a usare queste immagini.'); })(); }
  if (c === 'nomememe') { const m = memi.find(x => x.id === v), t = e.target.value.trim(); if (m && t) { m.nome = t; (async () => { try { await fatto((await db('readwrite')).put(m)); } catch {} caricaTemi(); })(); } }
  if (c === 'basi') { (async () => { let n = 0; for (const f of e.target.files) { try { await fatto((await db('readwrite')).put({ id: uid(), nome: titolo(f.name) || f.name, blob: f })); n++; } catch {} } await caricaBasi(); if (TEMI[BASI] && !H.topics.includes(BASI)) H.topics.push(BASI); disegna(); toast(n ? 'Basi caricate: ' + n : 'Non riesco a salvare questi file.'); })(); }
  if (c === 'opz') { H[v] = e.target.checked; disegna(); }
  if (c === 'assegna') { H.teams.forEach(t => t.members = t.members.filter(id => id !== v)); if (e.target.value) squadra(e.target.value).members.push(v); disegna(); }
});

/* ---------- avvio ---------- */
const cod = window.QUIZZONE_CODICE || new URLSearchParams(location.search).get('partita');
if (/^\d{4}$/.test(cod || '')) { const io = mem.get('io'); entra(cod, /[?&]tv=1/.test(location.search) ? { tv: true } : io?.code === cod ? { pid: io.pid, tv: io.tv } : {}); } else disegna();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
