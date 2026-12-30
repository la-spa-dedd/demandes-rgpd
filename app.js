/* =====================================================================
   Demandes d'exercice de droit (DEDD) – La SPA
   Application : saisie, suivi, prospects/blacklist, paramétrage
   ===================================================================== */
(function () {
'use strict';

const sb = window.supabase.createClient(window.CONFIG.SUPABASE_URL, window.CONFIG.SUPABASE_KEY);

const STATUTS = ['À compléter par la SPA', 'À compléter par DPOC', 'En attente de la personne concerné', 'Terminée'];
const HEX = '<svg class="hex" viewBox="0 0 200 221.41" aria-hidden="true"><path fill="#ff721e" d="M84.92,4.15 A30.18,30.18 0 0 1 115.08,4.15 L184.9,44.43 A30.18,30.18 0 0 1 200,70.57 L200,150.84 A30.18,30.18 0 0 1 184.9,176.98 L115.08,217.26 A30.18,30.18 0 0 1 84.92,217.26 L15.1,176.98 A30.18,30.18 0 0 1 0,150.84 L0,70.57 A30.18,30.18 0 0 1 15.1,44.43 Z"/><text x="100" y="140" text-anchor="middle" font-size="110" font-weight="700" fill="#000" font-family="Arial">N</text></svg>';

const S = {
  profil: null,
  params: { pec: [], types: [], actions: [] },
  dem: [], files: [],
  tab: 'saisie', view: 'encours', pview: 'tous',
  flt: { q: '', statut: '', type: '', base: '' },
  range: { mode: 'years', years: [String(new Date().getFullYear())] },
  sel: null, form: null, tried: false,
  note: { kind: 'texte', date: '', texte: '', acts: {} },
  openFiles: {}
};

/* ---------------- Outils ---------------- */
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function isoOf(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function today() { return isoOf(new Date()); }
function plusM(iso, m) { if (!iso) return ''; const p = iso.split('-'); return isoOf(new Date(+p[0], +p[1] - 1 + m, +p[2])); }
function fr(iso) { if (!iso) return ''; const p = String(iso).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
function norm(v) { return (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function code(l) { return l.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, ''); }
function hex(n) { return HEX.replace('>N<', '>' + n + '<'); }
function isAdmin() { return S.profil && S.profil.role === 'admin'; }
let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 5000); }
function errMsg(e) { return (e && (e.message || e.error_description)) || String(e); }

function csvDownload(name, header, rows) {
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const txt = '\ufeff' + [header].concat(rows).map(r => r.map(q).join(';')).join('\r\n');
  const blob = new Blob([txt], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------------- Liste déroulante à cocher avec recherche ---------------- */
function ddLabel(n) { return n ? n + ' action(s) sélectionnée(s)' : 'Choisir les actions faites en base'; }
function ddHtml(id, attr, items, sel) {
  const n = Object.keys(sel || {}).length;
  return '<div class="dd" id="' + id + '" style="position:relative;max-width:520px;font-weight:400">' +
    '<button type="button" class="inp dd-btn" style="text-align:left;cursor:pointer;display:flex;justify-content:space-between;align-items:center" aria-expanded="false"><span class="dd-txt">' + ddLabel(n) + '</span><span aria-hidden="true">▾</span></button>' +
    '<div class="dd-panel" hidden style="position:absolute;left:0;right:0;top:44px;z-index:30;background:#fff;border:1.5px solid #b9c1cc;border-radius:8px;box-shadow:0 8px 24px rgba(32,60,93,.18);padding:8px;display:flex;flex-direction:column;gap:6px">' +
      '<input class="inp dd-q" placeholder="Rechercher une action…" aria-label="Rechercher une action" style="height:36px">' +
      '<div class="dd-list" style="max-height:220px;overflow:auto">' +
        items.map(a => '<label class="cb dd-item" style="min-height:32px;font-size:14px" data-q="' + esc(norm(a.libelle)) + '"><input type="checkbox" ' + attr + '="' + a.id + '"' + (sel && sel[a.id] ? ' checked' : '') + '> ' + esc(a.libelle) + '</label>').join('') +
        '<div class="dd-none" hidden style="font-size:13px;color:#3d4a5a;padding:6px">Aucune action trouvée.</div></div></div>' +
    '<div class="dd-chips" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px"></div></div>';
}
function ddRefresh(root, sel, attr) {
  const dd = root; if (!dd) return;
  const n = Object.keys(sel).length;
  $('.dd-txt', dd).textContent = ddLabel(n);
  $('.dd-chips', dd).innerHTML = Object.keys(sel).map(id => '<span class="chip" style="background:#e3ecf6;color:#203c5d;display:inline-flex;align-items:center;gap:6px">' + esc(actLabel(Number(id))) + '<button type="button" class="lnk" style="min-height:0;padding:0;color:#203c5d;font-size:14px" data-ddrm="' + id + '" aria-label="Retirer">×</button></span>').join('');
}
document.addEventListener('click', e => {
  const btn = e.target.closest('.dd-btn');
  $$('.dd').forEach(dd => { if (!dd.contains(e.target)) { $('.dd-panel', dd).hidden = true; $('.dd-btn', dd).setAttribute('aria-expanded', 'false'); } });
  if (btn) { const dd = btn.closest('.dd'), p = $('.dd-panel', dd); p.hidden = !p.hidden; btn.setAttribute('aria-expanded', String(!p.hidden)); if (!p.hidden && $('.dd-q', dd)) $('.dd-q', dd).focus(); }
  const rm = e.target.closest('[data-ddrm]');
  if (rm) { const dd = rm.closest('.dd'), cb = dd.querySelector('input[type=checkbox][data-stop="' + rm.dataset.ddrm + '"], input[type=checkbox][data-nact="' + rm.dataset.ddrm + '"]'); if (cb) { cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); } }
});
document.addEventListener('input', e => {
  if (!e.target.classList.contains('dd-q')) return;
  const dd = e.target.closest('.dd'), q = norm(e.target.value); let vis = 0;
  $$('.dd-item', dd).forEach(l => { const ok = !q || l.dataset.q.indexOf(q) >= 0; l.hidden = !ok; if (ok) vis++; });
  $('.dd-none', dd).hidden = vis > 0;
});

/* ---------------- Modale générique ---------------- */
function showModal(o) {
  // o: {title, html, date:{label,value}, comment:bool, okTxt, cancel:bool, onOk:async(ctx)=>bool}
  const m = $('#modal');
  m.innerHTML = '<div class="overlay"><div class="dialog" role="dialog" aria-modal="true">' +
    '<h2 class="h" style="margin:0;font-size:18px;color:#203c5d">' + esc(o.title) + '</h2>' +
    (o.html ? '<div style="font-size:14px;line-height:1.5;white-space:pre-line">' + o.html + '</div>' : '') +
    (o.date ? '<label class="lab" style="width:240px">' + esc(o.date.label) + ' *<input class="inp" type="date" id="mDate" value="' + esc(o.date.value || '') + '"></label>' : '') +
    (o.input ? '<label class="lab">' + esc(o.input.label) + '<input class="inp" id="mInput" value="' + esc(o.input.value || '') + '"></label>' : '') +
    (o.comment ? '<p style="margin:0;font-size:12px;color:#8c1d16">Ne collez aucune donnée sensible (santé, religion, opinions…) : uniquement ce qui est utile au traitement de la demande.</p><textarea class="inp" id="mComment" style="height:260px" placeholder="Collez ici le texte de la demande (e-mail, courrier…)">' + esc(o.commentValue || '') + '</textarea>' : '') +
    '<div id="mErr" class="ko" style="font-size:14px;font-weight:600" hidden></div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end">' +
    (o.cancel ? '<button class="pill" id="mCancel">annuler</button>' : '') +
    '<button class="btn-main" id="mOk" style="min-height:44px;font-size:15px">' + esc(o.okTxt || 'ok') + '</button></div></div></div>';
  const close = () => { m.innerHTML = ''; };
  if (o.cancel) $('#mCancel').onclick = close;
  $('#mOk').onclick = async () => {
    const ctx = { input: o.input ? $('#mInput').value : null, date: o.date ? $('#mDate').value : null, comment: o.comment ? $('#mComment').value : null, err: t => { const e = $('#mErr'); e.textContent = t; e.hidden = false; } };
    $('#mOk').disabled = true;
    let keep = false;
    try { keep = o.onOk ? (await o.onOk(ctx)) === false : false; } catch (e) { ctx.err(errMsg(e)); keep = true; }
    if ($('#mOk')) $('#mOk').disabled = false;
    if (!keep) close();
  };
}

/* ---------------- Connexion ---------------- */
/* Session limitée à 9 h après la connexion (une journée de travail) */
const SESSION_MAX_MS = 9 * 3600 * 1000;
function setLoginStamp(uid) { try { localStorage.setItem('dedd_login_at_' + uid, String(Date.now())); } catch (e) {} }
function loginStamp(user) {
  let local = 0; try { local = Number(localStorage.getItem('dedd_login_at_' + user.id)) || 0; } catch (e) {}
  const srv = Date.parse(user.last_sign_in_at || '') || 0;
  const v = [local, srv].filter(Boolean); return v.length ? Math.min.apply(null, v) : Date.now();
}
async function expireSession() {
  S.profil = null; S.loginAt = null;
  await sb.auth.signOut();
  showLogin('Votre session a expiré (9 h après la connexion). Reconnectez-vous.');
}
function checkSession() { if (S.profil && S.loginAt && Date.now() - S.loginAt > SESSION_MAX_MS) expireSession(); }
setInterval(checkSession, 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkSession(); });
async function init() {
  if (!window.CONFIG.SUPABASE_KEY || window.CONFIG.SUPABASE_KEY.indexOf('COLLER') === 0) {
    $('#login').hidden = false;
    const e = $('#loginErr'); e.textContent = 'Configuration incomplète : la clé publique Supabase n\'est pas renseignée dans config.js.'; e.hidden = false;
    return;
  }
  const { data } = await sb.auth.getSession();
  if (data.session) await afterLogin(); else showLogin();
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') showLogin(); });
}
function showLogin(msg) {
  $('#login').hidden = false; $('#firstLogin').hidden = true; $('#app').hidden = true; $('#tabs').hidden = true; $('#userbar').hidden = true;
  $('#drawer').innerHTML = ''; $('#modal').innerHTML = '';
  const e = $('#loginErr'); e.className = 'ko'; if (msg) { e.textContent = msg; e.hidden = false; } else e.hidden = true;
}
$('#loginForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const btn = $('#loginBtn'); btn.disabled = true;
  const { error } = await sb.auth.signInWithPassword({ email: $('#loginEmail').value.trim(), password: $('#loginPwd').value });
  btn.disabled = false;
  if (error) { showLogin('Identifiants incorrects.'); return; }
  { const s = await sb.auth.getUser(); if (s.data && s.data.user) setLoginStamp(s.data.user.id); }
  $('#loginPwd').value = '';
  await afterLogin();
});
function showFirstLogin(email) {
  $('#login').hidden = true; $('#app').hidden = true; $('#tabs').hidden = true; $('#userbar').hidden = true;
  $('#firstLogin').hidden = false; $('#firstEmail').textContent = 'Compte : ' + email; $('#firstForm').dataset.email = email;
  ['#fpOld', '#fpNew', '#fpNew2'].forEach(s => { $(s).value = ''; }); $('#fpErr').hidden = true; $('#fpOld').focus();
}
$('#firstForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const err = t => { const e = $('#fpErr'); e.textContent = t; e.hidden = false; };
  const email = $('#firstForm').dataset.email, oldP = $('#fpOld').value, n1 = $('#fpNew').value, n2 = $('#fpNew2').value;
  if (n1.length < 12) return err('Le nouveau mot de passe doit contenir au moins 12 caractères.');
  if (n1 !== n2) return err('Les deux nouveaux mots de passe ne sont pas identiques.');
  if (n1 === oldP) return err('Le nouveau mot de passe doit être différent du mot de passe provisoire.');
  const btn = $('#fpBtn'); btn.disabled = true;
  try {
    const chk = await sb.auth.signInWithPassword({ email: email, password: oldP });
    if (chk.error) { err('Le mot de passe actuel est incorrect.'); return; }
    const up = await sb.auth.updateUser({ password: n1 });
    if (up.error) { err('Le nouveau mot de passe a été refusé : ' + errMsg(up.error)); return; }
    const fl = await sb.rpc('mot_de_passe_change');
    if (fl.error) { err('Erreur : ' + errMsg(fl.error)); return; }
    await sb.auth.signOut();
    showLogin();
    $('#loginEmail').value = email;
    const e = $('#loginErr'); e.textContent = 'Mot de passe modifié. Connectez-vous avec votre nouveau mot de passe.'; e.hidden = false; e.className = 'ok';
  } finally { btn.disabled = false; }
});
async function afterLogin() {
  const { data: u } = await sb.auth.getUser();
  if (!u || !u.user) { showLogin(); return; }
  S.loginAt = loginStamp(u.user);
  if (Date.now() - S.loginAt > SESSION_MAX_MS) { await expireSession(); return; }
  const { data: prof, error: pErr } = await sb.from('profils').select('*').eq('id', u.user.id).maybeSingle();
  if (pErr) { await sb.auth.signOut(); showLogin('Erreur technique à la lecture du profil : ' + errMsg(pErr)); return; }
  if (!prof || !prof.actif) { await sb.auth.signOut(); showLogin('Ce compte n\'est pas autorisé à utiliser l\'application.'); return; }
  if (prof.doit_changer_mdp) { showFirstLogin(prof.email); return; }
  S.profil = prof;
  $('#login').hidden = true; $('#app').hidden = false; $('#tabs').hidden = false; $('#userbar').hidden = false;
  renderUserinfo();
  $$('.admin-only').forEach(b => { b.hidden = !isAdmin(); });
  try { await loadParams(); await loadDemandes(); } catch (e) { toast('Erreur de chargement : ' + errMsg(e)); }
  S.form = emptyForm();
  goTab('saisie');
}

/* ---------------- Chargement des données ---------------- */
async function loadParams() {
  const [a, b, c] = await Promise.all([
    sb.from('personnes_en_charge').select('*').order('ordre').order('id'),
    sb.from('types_droit').select('*').order('ordre'),
    sb.from('actions_base').select('*').order('ordre').order('id')
  ]);
  if (a.error || b.error || c.error) throw (a.error || b.error || c.error);
  S.params.pec = a.data; S.params.types = b.data; S.params.actions = c.data;
  const cf = await sb.from('config').select('mode_recette').eq('id', 1).maybeSingle();
  S.recette = !!(cf.data && cf.data.mode_recette);
  renderUserinfo();
}
function renderUserinfo() {
  if (!S.profil) return;
  $('#userinfo').innerHTML = 'Connecté : ' + esc(S.profil.email) + (isAdmin() ? ' (administrateur)' : '') +
    (S.loginAt ? ' <span style="font-size:12px;color:#3d4a5a">· session jusqu\'à ' + new Date(S.loginAt + SESSION_MAX_MS).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + '</span>' : '') +
    (S.recette ? ' <span class="chip" style="background:#fff1e8;color:#a1430b;border:1px solid #ff721e;font-weight:700" title="Les demandes saisies sont des tests, numérotées RECETTE_…, et seront supprimées avant la mise en service.">MODE RECETTE : saisies de test</span>' : '');
}
async function loadDemandes() {
  const { data, error } = await sb.from('demandes')
    .select('*, demande_types(type_code), demande_actions(id, action_id, date_action), suivis(id, date_evenement, texte, created_at, auteur)')
    .order('date_reception', { ascending: true }).order('id', { ascending: true });
  if (error) throw error;
  S.dem = data.map(enrich);
  $('#nbEnCours').textContent = '(' + S.dem.filter(d => d.statut !== 'Terminée').length + ' en cours)';
  if (isAdmin()) await loadFiles();
}
async function loadFiles() {
  const { data, error } = await sb.from('exports_prospects').select('*, export_contacts(demande_id)').order('id', { ascending: false });
  if (!error) S.files = data;
}
function pecLabel(id) { const p = S.params.pec.find(x => x.id === id); return p ? p.libelle : '—'; }
function actLabel(id) { const p = S.params.actions.find(x => x.id === id); return p ? p.libelle : '—'; }
function typeOf(c) { return S.params.types.find(x => x.code === c); }
function enrich(d) {
  const t = today();
  const e = plusM(d.date_reception, d.complexe ? 3 : 1);
  const late = e < t && d.statut !== 'Terminée';
  const codes = (d.demande_types || []).map(x => x.type_code);
  const types = S.params.types.filter(x => codes.indexOf(x.code) >= 0);
  const adr = [d.voie, d.complement, [d.code_postal, d.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return Object.assign(d, {
    codes: codes,
    typeLong: types.map(x => x.libelle), typeShort: types.map(x => x.libelle_court),
    ech: e, late: late, adresse: adr || '—',
    pec: pecLabel(d.personne_en_charge_id),
    actions: (d.demande_actions || []).slice().sort((a, b) => (a.date_action < b.date_action ? -1 : 1)),
    hist: (d.suivis || []).slice().sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id - b.id))
  });
}

/* ---------------- Onglets ---------------- */
function goTab(t) {
  if ((t === 'prosp' || t === 'param') && !isAdmin()) t = 'saisie';
  S.tab = t;
  $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  ['saisie', 'suivi', 'stats', 'prosp', 'param'].forEach(x => { $('#tab-' + x).hidden = x !== t; });
  if (t === 'saisie') renderSaisie();
  if (t === 'suivi') renderSuivi();
  if (t === 'stats') renderStats();
  if (t === 'prosp') renderProsp();
  if (t === 'param') renderParam();
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) goTab(b.dataset.tab); });
document.addEventListener('click', async e => {
  const a = e.target.closest('[data-action="logout"]');
  if (a) { await sb.auth.signOut(); S.profil = null; showLogin(); }
});

/* =====================================================================
   1. SAISIE
   ===================================================================== */
function pecLocked() { return !!(S.profil && S.profil.groupe_id && S.profil.role !== 'admin'); }
function emptyForm() {
  return { date: '', complexe: false, source: '', pec: (S.profil && S.profil.groupe_id) ? String(S.profil.groupe_id) : '', urgence: false, civ: '', nom: '', prenom: '', email: '', voie: '', compl: '', cp: '', ville: '',
    enBase: '', idDon: '', procuration: false, tiersNom: '', tiersPrenom: '', tiersEmail: '', statut: '', dateRep: '', stops: {}, dateActions: '', types: {}, comment: '' };
}
function pills(field, opts, statut) {
  return '<div class="pills" data-pills="' + field + '">' + opts.map((o, i) =>
    '<button type="button" class="pill' + (statut ? ' st' + i : '') + '" data-v="' + esc(o.v) + '">' + esc(o.l) + '</button>').join('') + '</div>';
}
function renderSaisie() {
  const P = S.params;
  const pecOpts = P.pec.filter(x => x.actif).map(x => ({ v: String(x.id), l: x.libelle }));
  const sec = (n, id, title, body, extraStyle) => '<section class="card" id="' + id + '"' + (extraStyle ? ' style="' + extraStyle + '"' : '') + '><div class="sec-title">' + hex(n) + '<h2>' + title + '</h2></div>' + body + '</section>';
  $('#tab-saisie').innerHTML = '<div class="wrap" style="display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start">' +
  '<div style="flex:999 1 640px;min-width:0;display:flex;flex-direction:column;gap:16px">' +
  sec(1, 'sec1', 'Réception de la demande',
    '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr));align-items:end">' +
      '<label class="lab">Date de réception *<input class="inp" type="date" data-f="date"></label>' +
      '<label class="cb" style="min-height:40px"><input type="checkbox" data-f="complexe"> Demande complexe (délai prolongé à 3 mois)</label>' +
      '<div class="lab">Date maximale de réponse<div style="font-size:15px;font-weight:700;color:#203c5d" id="dateMax">—</div></div></div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:24px;align-items:flex-end">' +
      '<div class="lab">Source de la demande *' + pills('source', [{ v: 'Email', l: 'Email' }, { v: 'Courrier', l: 'Courrier' }]) + '</div>' +
      (pecLocked() ? '<div class="lab">Personne en charge<div class="pills" data-pills="pec" data-locked="1"><button type="button" class="pill on" data-v="' + esc(S.form.pec) + '" disabled style="cursor:default;opacity:1">' + esc(pecLabel(S.profil.groupe_id)) + '</button><span style="font-size:12px;font-weight:400;color:#3d4a5a;align-self:center">votre groupe (automatique)</span></div></div>'
        : '<div class="lab">Personne en charge *' + pills('pec', pecOpts) + '</div>') +
      '<label class="cb" style="min-height:40px"><input type="checkbox" data-f="urgence"> Demande urgente</label></div>') +
  sec(2, 'sec2', 'Personne concernée',
    '<div class="lab">Civilité' + pills('civ', [{ v: 'MME', l: 'MME' }, { v: 'M', l: 'M' }, { v: 'AUT', l: 'AUT' }]) + '</div>' +
    '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">' +
      '<label class="lab">Nom *<input class="inp" data-f="nom"></label><label class="lab">Prénom *<input class="inp" data-f="prenom"></label>' +
      '<label class="lab">Adresse e-mail<input class="inp" type="email" data-f="email"></label></div>' +
    '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">' +
      '<label class="lab">Numéro + voie<input class="inp" data-f="voie"></label><label class="lab">Complément d\'adresse<input class="inp" data-f="compl"></label>' +
      '<label class="lab">Code postal<input class="inp" inputmode="numeric" maxlength="5" data-f="cp"></label><label class="lab">Ville<input class="inp" data-f="ville"></label></div>') +
  sec(3, 'sec3', 'Recherche en base et demande par un tiers',
    '<div class="lab">Résultat de la recherche en base *' + pills('enBase', [{ v: 'OUI', l: 'Retrouvée en base' }, { v: 'NON', l: 'Infos suffisantes, non retrouvée → prospect' }]) + '</div>' +
    '<div class="alert-red" id="blkInsuf"><strong>Infos insuffisantes pour retrouver la personne ?</strong> Ne saisissez pas la demande : informez d\'abord la personne qu\'elle est incomplète (ex. « je suis donateur, supprimez-moi » depuis un e-mail inconnu) et demandez adresse postale, e-mail utilisé ou n° donateur.</div>' +
    '<label class="lab" style="max-width:320px" id="blkIdDon">Numéro donateur *<input class="inp" data-f="idDon"></label>' +
    '<div id="blkProsp" style="background:#d32f62;color:#fff;border-radius:8px;padding:12px 16px;font-size:14px;line-height:1.45"><strong class="h">PROSPECT – hors base.</strong> Adresse postale complète obligatoire (numéro + voie, code postal, ville) : notre prospection est uniquement papier. Ces contacts ne sont pas intégrés en base ; ils servent seulement à les exclure des prochaines campagnes faites par les routeurs sur leurs bases de location. Une fois la demande terminée, ils sortent dans l\'export prospection.</div>' +
    '<div style="border:2px solid #203c5d;border-radius:10px;padding:12px 16px;display:flex;flex-direction:column;gap:12px;background:#fff">' +
      '<label class="cb" style="font-weight:700;color:#203c5d;font-size:15px"><input type="checkbox" style="width:20px;height:20px" data-f="procuration"> La demande est faite par un tiers (procuration, mandataire, proche…)</label>' +
      '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))" id="blkTiers">' +
        '<label class="lab">Nom du tiers *<input class="inp" data-f="tiersNom"></label><label class="lab">Prénom du tiers *<input class="inp" data-f="tiersPrenom"></label>' +
        '<label class="lab">E-mail du tiers *<input class="inp" type="email" data-f="tiersEmail"></label></div></div>') +
  sec(4, 'sec4', 'Type de demande *',
    '<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px">' +
      P.types.filter(x => x.actif).map(t => '<label class="tc" data-tc="' + esc(t.code) + '"><input type="checkbox" style="width:20px;height:20px;margin-top:2px;flex:none" data-type="' + esc(t.code) + '"><span style="display:flex;flex-direction:column;gap:3px"><span class="h" style="font-size:15px;font-weight:700;color:#203c5d">' + esc(t.libelle) + '</span><span style="font-size:13px;color:#3d4a5a;font-style:italic;line-height:1.35">' + esc(t.description || '') + '</span></span></label>').join('') + '</div>' +
    '<div style="font-size:14px">Motif enregistré : <strong class="h" style="color:#203c5d" id="motifAff"></strong></div>') +
  sec(5, 'sec5', 'Statut et actions faites en base',
    '<div class="lab">Statut *' + pills('statut', STATUTS.map(s => ({ v: s, l: s })), true) + '</div>' +
    '<div id="blkDateRep" style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end"><label class="lab" style="width:240px">Date de réponse à la personne *<input class="inp" type="date" data-f="dateRep"></label>' +
      '<p style="margin:0;font-size:13px;color:#3d4a5a;max-width:440px">Statut Terminée : la demande a bien été traitée et la personne concernée a reçu la réponse sur le traitement de sa demande. Elle est enregistrée pour l\'historique et les exports, mais n\'apparaît pas dans le suivi des demandes en cours.</p></div>' +
    '<div class="lab" id="blkActions">Actions faites en base' + ddHtml('ddSaisie', 'data-stop', P.actions.filter(x => x.actif), S.form.stops) + '</div>' +
    '<p id="blkActionsNA" style="margin:0;font-size:13px;color:#3d4a5a">Actions faites en base : sans objet pour un prospect (la personne n\'est pas en base).</p>' +
    '<label class="lab" style="width:260px" id="blkDateAct">Date des actions en base *<input class="inp" type="date" data-f="dateActions"></label>' +
    '<div style="border-top:1px solid #e6e2dc;padding-top:14px;display:flex;flex-direction:column;gap:8px">' +
      '<div class="lab">Commentaire (facultatif – repris dans l\'historique du suivi)</div>' +
      '<div id="commentApercu" style="font-size:13px;background:#f6f4f1;border-radius:8px;padding:10px 12px;white-space:pre-line"></div>' +
      '<button type="button" class="pill" style="align-self:flex-start" id="btnComment"></button></div>' +
    '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:16px;padding-top:4px;border-top:1px solid #e6e2dc;padding-top:16px">' +
      '<button type="button" class="btn-main" id="btnSave">enregistrer la demande</button>' +
      '<button type="button" class="pill" id="btnReset">vider le formulaire</button>' +
      '<span class="ko" style="font-size:14px;font-weight:600" id="saveErr" hidden>Enregistrement impossible : complétez les sections encadrées en rouge.</span></div>',
    'border-color:#ff721e') +
  '</div>' +
  '<aside style="flex:1 1 300px;background:#fff;border-radius:12px;padding:20px 24px;display:flex;flex-direction:column;gap:14px;border-top:6px solid #ff721e">' +
    '<h2 class="h" style="margin:0;font-size:17px;color:#203c5d">Contrôle de la saisie</h2>' +
    '<ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px" id="checks"></ul>' +
    '<div id="assoc"></div></aside></div>';

  // valeurs initiales du formulaire
  const f = S.form;
  $$('#tab-saisie [data-f]').forEach(el => { const k = el.dataset.f; if (el.type === 'checkbox') el.checked = !!f[k]; else el.value = f[k] || ''; });
  $$('#tab-saisie [data-stop]').forEach(el => { el.checked = !!f.stops[el.dataset.stop]; });
  $$('#tab-saisie [data-type]').forEach(el => { el.checked = !!f.types[el.dataset.type]; });

  const root = $('#tab-saisie');
  if (!root.dataset.bound) { root.dataset.bound = '1';
  root.addEventListener('input', onSaisieInput);
  root.addEventListener('change', onSaisieInput);
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-pills] .pill'); if (!b) return;
    if (b.parentElement.dataset.locked) return;
    const field = b.parentElement.dataset.pills, v = b.dataset.v;
    S.form[field] = S.form[field] === v ? '' : v;
    if (field === 'statut' && S.form.statut !== 'Terminée') S.form.dateRep = '';
    if (field === 'statut') $('[data-f="dateRep"]').value = S.form.dateRep;
    refreshSaisie();
  }); }
  $('#btnComment').onclick = () => showModal({ title: 'Commentaire de la demande', comment: true, commentValue: S.form.comment, okTxt: 'valider', cancel: true, onOk: ctx => { S.form.comment = ctx.comment; refreshSaisie(); } });
  $('#btnReset').onclick = () => { S.form = emptyForm(); S.tried = false; renderSaisie(); };
  $('#btnSave').onclick = saveDemande;
  refreshSaisie();
}
function onSaisieInput(e) {
  const el = e.target, f = S.form;
  if (el.dataset.f) f[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value;
  else if (el.dataset.stop) { if (el.checked) f.stops[el.dataset.stop] = true; else delete f.stops[el.dataset.stop]; }
  else if (el.dataset.type) { f.types[el.dataset.type] = el.checked; }
  else return;
  refreshSaisie();
}
function saisieChecks() {
  const f = S.form;
  const adrOk = !!(f.voie && f.cp && f.ville), emOk = !!f.email;
  const tiersOk = !f.procuration || !!(f.tiersNom && f.tiersPrenom && f.tiersEmail);
  const motif = S.params.types.filter(t => f.types[t.code]).map(t => t.code);
  const hasStops = Object.keys(f.stops).length > 0;
  return { motif: motif, list: [
    ['Date de réception', f.date ? 'ok' : 'ko', 1],
    ['Source de la demande', f.source ? 'ok' : 'ko', 1],
    ['Personne en charge', f.pec ? 'ok' : 'ko', 1],
    ['Nom et prénom', (f.nom && f.prenom) ? 'ok' : 'ko', 2],
    ['E-mail', emOk ? 'ok' : ((adrOk || f.enBase === 'NON') ? 'na' : 'ko'), 2],
    [f.enBase === 'NON' ? 'Adresse postale complète (obligatoire : prospect)' : 'Adresse postale complète', adrOk ? 'ok' : ((emOk && f.enBase !== 'NON') ? 'na' : 'ko'), 2],
    ['Recherche en base', f.enBase ? 'ok' : 'ko', 3],
    ['N° donateur', f.enBase !== 'OUI' ? 'na' : (f.idDon ? 'ok' : 'ko'), 3],
    ['Tiers : nom, prénom, e-mail', !f.procuration ? 'na' : (tiersOk ? 'ok' : 'ko'), 3],
    ['Type de demande', motif.length ? 'ok' : 'ko', 4],
    ['Statut', f.statut ? 'ok' : 'ko', 5],
    ['Date de réponse', f.statut !== 'Terminée' ? 'na' : (f.dateRep ? 'ok' : 'ko'), 5],
    ['Date des actions en base', !hasStops ? 'na' : (f.dateActions ? 'ok' : 'ko'), 5]
  ] };
}
function refreshSaisie() {
  const f = S.form;
  if (f.enBase === 'NON' && (Object.keys(f.stops).length || f.dateActions)) { f.stops = {}; f.dateActions = ''; const da = $('#tab-saisie [data-f=dateActions]'); if (da) da.value = ''; $$('#tab-saisie [data-stop]').forEach(el => { el.checked = false; }); }
  const c = saisieChecks();
  $('#dateMax').innerHTML = f.date ? esc(fr(plusM(f.date, f.complexe ? 3 : 1))) + ' <span style="font-weight:500;color:#3d4a5a">(' + (f.complexe ? '3 mois' : '1 mois') + ')</span>' : '—';
  $$('#tab-saisie [data-pills]').forEach(g => { const v = f[g.dataset.pills]; $$('.pill', g).forEach(b => b.classList.toggle('on', b.dataset.v === String(v))); });
  $('#blkInsuf').hidden = !!f.enBase;
  $('#blkIdDon').hidden = f.enBase !== 'OUI';
  $('#blkProsp').hidden = f.enBase !== 'NON';
  $('#blkTiers').hidden = !f.procuration;
  $('#blkDateRep').hidden = f.statut !== 'Terminée';
  $('#blkActions').hidden = f.enBase === 'NON';
  $('#blkActionsNA').hidden = f.enBase !== 'NON';
  $('#blkDateAct').hidden = f.enBase === 'NON' || Object.keys(f.stops).length === 0;
  ddRefresh($('#ddSaisie'), f.stops, 'data-stop');
  $$('#tab-saisie [data-tc]').forEach(l => l.classList.toggle('on', !!f.types[l.dataset.tc]));
  $('#motifAff').textContent = c.motif.length ? c.motif.join(' + ') : '— aucun type coché —';
  $('#commentApercu').hidden = !f.comment.trim();
  $('#commentApercu').textContent = f.comment.length > 220 ? f.comment.slice(0, 220) + '…' : f.comment;
  $('#btnComment').textContent = f.comment.trim() ? 'modifier le commentaire' : 'ajouter un commentaire (ex. copie de l\'e-mail reçu)';
  $('#checks').innerHTML = c.list.map(r => '<li style="display:flex;gap:10px;align-items:center;font-size:14px"><span class="' + (r[1] === 'ok' ? 'ok' : r[1] === 'na' ? 'na' : 'ko') + '" style="font-weight:700;width:52px;flex:none">' + (r[1] === 'ok' ? 'OK' : r[1] === 'na' ? 'N/A' : 'à faire') + '</span><span class="' + (r[1] === 'na' ? 'na' : '') + '">' + esc(r[0]) + '</span></li>').join('');
  const miss = {}; c.list.forEach(r => { if (r[1] === 'ko') miss[r[2]] = true; });
  [1, 2, 3, 4, 5].forEach(i => $('#sec' + i).classList.toggle('err', S.tried && !!miss[i]));
  $('#saveErr').hidden = !(S.tried && Object.keys(miss).length);
  // demandes associées
  const yr = (f.date || today()).slice(0, 4), nf = norm(f.nom) + '|' + norm(f.prenom);
  const assoc = [];
  S.dem.forEach(d => {
    const cur = d.statut !== 'Terminée'; if (!cur && d.date_reception.slice(0, 4) !== yr) return;
    const why = [];
    if (f.email && d.email && norm(f.email) === norm(d.email)) why.push('même e-mail');
    if (f.nom && f.prenom && norm(d.nom) + '|' + norm(d.prenom) === nf) why.push('même nom et prénom (accents, tirets et espaces ignorés)');
    if (f.idDon && d.id_donateur && norm(f.idDon) === norm(d.id_donateur)) why.push('même n° donateur');
    if (why.length) assoc.push('<div style="line-height:1.4"><strong>' + esc(d.numero) + '</strong> – ' + esc([d.civilite, d.nom, d.prenom].filter(Boolean).join(' ')) + ' · ' + (cur ? 'en cours (' + esc(d.statut) + ')' : 'terminée') + ' · reçue le ' + esc(fr(d.date_reception)) + '<div style="color:#6b4e00;font-size:12px">' + esc(why.join(', ')) + '</div></div>');
  });
  $('#assoc').innerHTML = assoc.length ? '<div style="background:#fff3cc;border:2px solid #e0b100;border-radius:8px;padding:10px 12px;font-size:13px;display:flex;flex-direction:column;gap:6px"><strong class="h" style="color:#6b4e00;font-size:14px">Demande(s) associée(s) trouvée(s)</strong>' + assoc.join('') + '<span style="color:#6b4e00;font-size:12px">Vérifiez s\'il faut plutôt ajouter un suivi à cette demande.</span></div>' : '';
}
async function saveDemande() {
  const f = S.form, c = saisieChecks();
  if (c.list.some(r => r[1] === 'ko')) {
    S.tried = true; refreshSaisie();
    const first = $('#tab-saisie .card.err'); if (first) first.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const p = {
    date_reception: f.date, complexe: f.complexe, source: f.source, personne_en_charge_id: Number(f.pec), urgence: f.urgence,
    civilite: f.civ, nom: f.nom.trim(), prenom: f.prenom.trim(), email: f.email.trim(), voie: f.voie.trim(), complement: f.compl.trim(),
    code_postal: f.cp.trim(), ville: f.ville.trim(), en_base: f.enBase, id_donateur: f.enBase === 'OUI' ? f.idDon.trim() : '',
    procuration: f.procuration, tiers_nom: f.procuration ? f.tiersNom.trim() : '', tiers_prenom: f.procuration ? f.tiersPrenom.trim() : '', tiers_email: f.procuration ? f.tiersEmail.trim() : '',
    statut: f.statut, date_reponse: f.statut === 'Terminée' ? f.dateRep : '',
    types: c.motif, actions: f.enBase === 'NON' ? [] : Object.keys(f.stops).map(id => ({ action_id: Number(id), date_action: f.dateActions })),
    commentaire: f.comment.trim()
  };
  const btn = $('#btnSave'); btn.disabled = true;
  const { data, error } = await sb.rpc('creer_demande', { p: p });
  btn.disabled = false;
  if (error) { toast('Erreur à l\'enregistrement : ' + errMsg(error)); return; }
  const num = data && data[0] ? data[0].new_numero : '';
  S.form = emptyForm(); S.tried = false;
  await loadDemandes();
  renderSaisie();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  toast(num + ' enregistrée' + (p.statut === 'Terminée' ? ' (terminée : visible dans la vue « terminées »).' : ' et ajoutée au suivi.'));
}

/* =====================================================================
   2. SUIVI
   ===================================================================== */
function chip(st) { return 'chip c' + STATUTS.indexOf(st); }
/* ---------- Période (date de réception) ---------- */
// S.range : { mode: 'years', years: ['2026'] } | { mode: 'custom', from, to } | { mode: 'all' }
function inRange(d) {
  const r = S.range, y = d.date_reception.slice(0, 4);
  if (r.mode === 'all') return true;
  if (r.mode === 'years') return r.years.indexOf(y) >= 0 && d.date_reception <= today();
  return (!r.from || d.date_reception >= r.from) && (!r.to || d.date_reception <= r.to);
}
function rangeDem() { return S.dem.filter(inRange); }
function rangeLabel() {
  const r = S.range, cy = String(new Date().getFullYear());
  if (r.mode === 'all') return 'toutes les dates';
  if (r.mode === 'years') return r.years.length ? 'année' + (r.years.length > 1 ? 's ' : ' ') + r.years.slice().sort().map(y => y === cy ? y + ' (à ce jour)' : y).join(', ') : 'aucune année choisie';
  return (r.from ? 'du ' + fr(r.from) : 'depuis le début') + ' ' + (r.to ? 'au ' + fr(r.to) : 'à aujourd\'hui');
}
function allYears() { return Array.from(new Set(S.dem.map(d => d.date_reception.slice(0, 4)).concat([String(new Date().getFullYear())]))).sort().reverse(); }
function rowsSuivi() {
  const q = S.flt.q.trim().toLowerCase(), v = S.view;
  return rangeDem().filter(d => {
    const term = d.statut === 'Terminée';
    if (v === 'encours' && term) return false;
    if (v === 'late' && !d.late) return false;
    if (v === 'urg' && (term || !d.urgence)) return false;
    if (v === 'term' && !term) return false;
    if (S.flt.statut && d.statut !== S.flt.statut) return false;
    if (S.flt.type && d.codes.indexOf(S.flt.type) < 0) return false;
    if (S.flt.base && d.en_base !== S.flt.base) return false;
    if (q && [d.nom, d.prenom, d.email, d.numero, d.id_donateur].join(' ').toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
}
const VIEWS = [['encours', 'demandes en cours'], ['late', 'en retard (échéance dépassée)'], ['urg', 'urgentes'], ['term', 'terminées'], ['tout', 'toutes les demandes (terminées incluses)']];
function renderSuivi() {
  const cy = String(new Date().getFullYear()), r = S.range;
  const yrs = r.mode === 'years' ? r.years : [];
  $('#tab-suivi').innerHTML = '<div class="wrap" style="display:flex;flex-direction:column;gap:20px">' +
    '<div style="background:#fff;border-radius:12px;padding:14px 16px;display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end">' +
      '<div class="lab">Période (date de réception)' +
        '<div class="dd" id="ddYears" style="position:relative;width:260px;font-weight:400">' +
          '<button type="button" class="inp dd-btn" style="text-align:left;cursor:pointer;display:flex;justify-content:space-between;align-items:center" aria-expanded="false"><span id="yearsTxt"></span><span aria-hidden="true">▾</span></button>' +
          '<div class="dd-panel" hidden style="position:absolute;left:0;right:0;top:44px;z-index:30;background:#fff;border:1.5px solid #b9c1cc;border-radius:8px;box-shadow:0 8px 24px rgba(32,60,93,.18);padding:8px;display:flex;flex-direction:column;gap:2px">' +
            allYears().map(y => '<label class="cb" style="min-height:32px"><input type="checkbox" data-year="' + y + '"' + (yrs.indexOf(y) >= 0 ? ' checked' : '') + '> ' + (y === cy ? y + ' (au ' + fr(today()) + ')' : y + ' (année complète)') + '</label>').join('') +
          '</div></div></div>' +
      '<button class="pill' + (r.mode === 'all' ? ' on' : '') + '" id="rAll">toutes les dates</button>' +
      '<span style="font-size:13px;color:#3d4a5a;padding-bottom:10px">ou période libre :</span>' +
      '<label class="lab" style="width:170px">Du<input class="inp" type="date" id="rFrom" value="' + esc(r.mode === 'custom' ? r.from : '') + '"></label>' +
      '<label class="lab" style="width:170px">Au<input class="inp" type="date" id="rTo" value="' + esc(r.mode === 'custom' ? r.to : '') + '"></label></div>' +
    '<div id="suiviAlert"></div>' +
    '<div style="display:flex;flex-direction:column;gap:8px"><div style="font-size:13px;color:#3d4a5a;font-weight:600">Afficher (cliquez sur une vue) :</div><div id="suiviViews" class="grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px"></div></div>' +
    '<div style="background:#fff;border-radius:12px;padding:16px;display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end">' +
      '<label class="lab" style="flex:2 1 240px">Rechercher (nom, e-mail, n° de demande, n° donateur)<input class="inp" id="fQ" placeholder="ex. Durand" value="' + esc(S.flt.q) + '"></label>' +
      '<label class="lab" style="flex:1 1 200px">Statut<select class="inp" id="fStatut"></select></label>' +
      '<label class="lab" style="flex:1 1 180px">Type de droit<select class="inp" id="fType"><option value="">Tous</option>' + S.params.types.map(t => '<option value="' + esc(t.code) + '"' + (S.flt.type === t.code ? ' selected' : '') + '>' + esc(t.libelle) + '</option>').join('') + '</select></label>' +
      '<label class="lab" style="flex:1 1 160px">En base<select class="inp" id="fBase"><option value="">Tous</option><option value="OUI"' + (S.flt.base === 'OUI' ? ' selected' : '') + '>Donateurs (en base)</option><option value="NON"' + (S.flt.base === 'NON' ? ' selected' : '') + '>Prospects (hors base)</option></select></label>' +
      '<button class="pill" id="btnCsv">exporter la liste affichée (Excel)</button></div>' +
    '<div id="suiviTable"></div></div>';
  $$('#ddYears [data-year]').forEach(c => c.onchange = () => {
    const ys = $$('#ddYears [data-year]').filter(x => x.checked).map(x => x.dataset.year);
    S.range = ys.length ? { mode: 'years', years: ys } : { mode: 'all' };
    $('#rFrom').value = ''; $('#rTo').value = ''; $('#rAll').classList.toggle('on', !ys.length);
    refreshSuivi();
  });
  $('#rAll').onclick = () => { S.range = { mode: 'all' }; renderSuivi(); };
  const setR = () => { const f = $('#rFrom').value, t = $('#rTo').value; S.range = (!f && !t) ? { mode: 'all' } : { mode: 'custom', from: f, to: t }; renderSuivi(); };
  $('#rFrom').onchange = setR; $('#rTo').onchange = setR;
  $('#fQ').oninput = e => { S.flt.q = e.target.value; renderSuiviTable(); };
  $('#fStatut').onchange = e => { S.flt.statut = e.target.value; renderSuiviTable(); };
  $('#fType').onchange = e => { S.flt.type = e.target.value; renderSuiviTable(); };
  $('#fBase').onchange = e => { S.flt.base = e.target.value; renderSuiviTable(); };
  $('#btnCsv').onclick = exportListe;
  refreshSuivi();
}
function refreshSuivi() {
  const R = rangeDem(), enCours = R.filter(d => d.statut !== 'Terminée');
  const recs = { encours: enCours, late: enCours.filter(d => d.late), urg: enCours.filter(d => d.urgence), term: R.filter(d => d.statut === 'Terminée'), tout: R };
  const counts = { encours: enCours.length, late: enCours.filter(d => d.late).length, urg: enCours.filter(d => d.urgence).length, term: R.length - enCours.length, tout: R.length };
  const hors = S.dem.filter(d => d.statut !== 'Terminée' && !inRange(d)).length;
  const r = S.range;
  $('#yearsTxt').textContent = r.mode === 'years' ? 'Année(s) : ' + r.years.slice().sort().join(', ') : r.mode === 'all' ? 'Toutes les années' : 'Période libre';
  $('#suiviAlert').innerHTML = hors ? '<div class="alert-red" style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;justify-content:space-between"><span><strong>' + hors + ' demande(s) en cours</strong> reçue(s) en dehors de la période affichée (' + esc(rangeLabel()) + ').</span><button class="pill" id="rAll2">afficher toutes les dates</button></div>' : '';
  if ($('#rAll2')) $('#rAll2').onclick = () => { S.range = { mode: 'all' }; renderSuivi(); };
  $('#suiviViews').innerHTML = VIEWS.map(v => '<button class="kv' + (S.view === v[0] ? ' on' : '') + '" data-view="' + v[0] + '" aria-pressed="' + (S.view === v[0]) + '"><span class="h" style="font-size:30px;font-weight:700;display:block">' + counts[v[0]] + '</span><span style="font-size:13px;display:block">' + v[1] + '</span>' + (recs[v[0]].some(d => d.demo) ? '<span style="font-size:11px;display:block;opacity:.85">dont ' + recs[v[0]].filter(d => d.demo).length + ' de recette</span>' : '') + '<span class="h" style="font-size:12px;font-weight:600;display:block;margin-top:6px">' + (S.view === v[0] ? 'vue affichée' : 'afficher ›') + '</span></button>').join('');
  $$('#suiviViews [data-view]').forEach(b => b.onclick = () => { S.view = b.dataset.view; S.flt.statut = ''; refreshSuivi(); });
  const stOpts = STATUTS.filter(x => S.view === 'tout' || S.view === 'term' || x !== 'Terminée');
  if (stOpts.indexOf(S.flt.statut) < 0) S.flt.statut = '';
  $('#fStatut').innerHTML = '<option value="">Tous</option>' + stOpts.map(s => '<option' + (S.flt.statut === s ? ' selected' : '') + '>' + esc(s) + '</option>').join('');
  renderSuiviTable();
}
function renderSuiviTable() {
  const rows = rowsSuivi(), title = VIEWS.find(v => v[0] === S.view)[1];
  $('#suiviTable').innerHTML = '<div style="font-size:14px;color:#203c5d;margin-bottom:10px"><strong>' + esc(title) + '</strong> – ' + esc(rangeLabel()) + ' – ' + rows.length + ' demande(s)</div>' +
    (rows.length ? '<div style="overflow-x:auto"><table class="t click" style="min-width:1100px"><thead><tr>' +
    '<th scope="col" style="width:13%">N° demande</th><th scope="col" style="width:7%">Réception</th><th scope="col" style="width:7%">Échéance</th><th scope="col" style="width:5%">En charge</th><th scope="col" style="width:6%">Source</th><th scope="col" style="width:13%">Nom Prénom</th><th scope="col" style="width:14%">E-mail</th><th scope="col" style="width:11%">Donateur / prospect</th><th scope="col" style="width:11%">Motif</th><th scope="col" style="width:4%">Urg.</th><th scope="col" style="width:12%">Statut</th></tr></thead><tbody>' +
    rows.map(d => '<tr data-id="' + d.id + '"><td><strong>' + esc(d.numero) + '</strong>' + (d.demo ? ' <span class="chip" style="background:#fff1e8;color:#a1430b">RECETTE</span>' : '') + '</td><td>' + esc(fr(d.date_reception)) + '</td><td class="' + (d.late ? 'late' : '') + '">' + esc(fr(d.ech)) + '</td><td>' + esc(d.pec) + '</td><td>' + esc(d.source) + '</td>' +
      '<td>' + esc([d.civilite, d.nom, d.prenom].filter(Boolean).join(' ')) + (d.procuration ? '<div><span class="chip" style="background:#e3ecf6;color:#203c5d;margin-top:3px">VIA UN TIERS</span></div>' : '') + '</td><td>' + esc(d.email || '') + '</td>' +
      '<td>' + (d.en_base === 'NON' ? '<span class="chip" style="background:#d32f62;color:#fff">PROSPECT</span><div style="font-size:11px;color:#3d4a5a">' + (d.export_date ? 'exporté le ' + esc(fr(d.export_date)) : d.statut === 'Terminée' ? 'à exporter' : 'export après clôture') + '</div>' : '<span style="font-weight:600;color:#203c5d">' + esc(d.id_donateur || '') + '</span>') + '</td>' +
      '<td>' + d.typeShort.map(t => '<div>' + esc(t) + '</div>').join('') + '</td><td>' + (d.urgence ? '<span class="chip" style="background:#fff0c2;color:#c0261d">OUI</span>' : '') + '</td><td><span class="' + chip(d.statut) + '">' + esc(d.statut) + '</span></td></tr>').join('') +
    '</tbody></table></div>' : '<p style="margin:0;font-size:14px;color:#3d4a5a">Aucune demande ne correspond aux filtres.</p>');
  $$('#suiviTable tr[data-id]').forEach(tr => tr.onclick = () => openFiche(Number(tr.dataset.id)));
}
/* ---------------- Export Excel (.xlsx) sans librairie externe ---------------- */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u) { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  files.forEach(f => {
    const name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, 0, true); h.setUint16(12, 33, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, 0, true); c.setUint16(14, 33, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  });
  const cdSize = central.reduce((s, p) => s + p.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
  return new Blob(parts.concat(central, [new Uint8Array(e.buffer)]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function xmlEsc(v) { return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function colName(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function xlsxDownload(fileName, sheetName, cols, rows) {
  // cols: [{h: titre, w: largeur, type: 'text'|'date'|'wrap'}]; rows: tableaux de valeurs (dates au format AAAA-MM-JJ)
  const serial = iso => (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86400000;
  const cell = (ref, v, c) => {
    if (v == null || v === '') return '';
    if (c.type === 'date' && /^\d{4}-\d{2}-\d{2}/.test(v)) return '<c r="' + ref + '" s="4"><v>' + serial(v) + '</v></c>';
    return '<c r="' + ref + '" s="' + (c.type === 'wrap' ? 2 : 1) + '" t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(v) + '</t></is></c>';
  };
  let sd = '<row r="1" ht="32" customHeight="1">' + cols.map((c, i) => '<c r="' + colName(i) + '1" s="3" t="inlineStr"><is><t>' + xmlEsc(c.h) + '</t></is></c>').join('') + '</row>';
  rows.forEach((r, ri) => {
    let lines = 1;
    cols.forEach((c, i) => { if (c.type === 'wrap' && r[i]) { const n = String(r[i]).split('\n').reduce((s, l) => s + Math.max(1, Math.ceil(l.length / (c.w * 1.15))), 0); lines = Math.max(lines, n); } });
    const rn = ri + 2;
    sd += '<row r="' + rn + '" ht="' + Math.min(409, lines * 13.5 + 3) + '" customHeight="1">' + cols.map((c, i) => cell(colName(i) + rn, r[i], c)).join('') + '</row>';
  });
  const last = colName(cols.length - 1), ref = 'A1:' + last + (rows.length + 1);
  const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>' +
    '<cols>' + cols.map((c, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + c.w + '" customWidth="1"/>').join('') + '</cols>' +
    '<sheetData>' + sd + '</sheetData><autoFilter ref="' + ref + '"/></worksheet>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>' +
    '<fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF203C5D"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" horizontal="left"/></xf></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets><sheet name="' + xmlEsc(sheetName) + '" sheetId="1" r:id="rId1"/></sheets>' +
    '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">\'' + xmlEsc(sheetName) + '\'!$A$1:$' + last + '$' + (rows.length + 1) + '</definedName></definedNames></workbook>';
  const blob = zipStore([
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: wb },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: styles },
    { name: 'xl/worksheets/sheet1.xml', data: sheet }
  ]);
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exportListe() {
  const rows = rowsSuivi(), types = S.params.types, on = b => (b ? 'OUI' : 'NON');
  const cols = [
    { h: 'N° demande', w: 19 }, { h: 'Date de réception', w: 12, type: 'date' }, { h: 'Échéance initiale (1 mois)', w: 12, type: 'date' }, { h: 'Échéance maximale (3 mois)', w: 12, type: 'date' },
    { h: 'Demande complexe', w: 10 }, { h: 'Statut (au ' + fr(today()) + ')', w: 24, type: 'wrap' }, { h: 'Date de réponse', w: 12, type: 'date' }, { h: 'Personne en charge', w: 11 },
    { h: 'Source', w: 10 }, { h: 'Urgente', w: 9 }, { h: 'Identité validée', w: 10 },
    { h: 'Civilité', w: 8 }, { h: 'Nom', w: 16 }, { h: 'Prénom', w: 14 }, { h: 'E-mail', w: 28 }, { h: 'Numéro + voie', w: 24 }, { h: 'Complément', w: 14 }, { h: 'Code postal', w: 9 }, { h: 'Ville', w: 16 },
    { h: 'En base', w: 8 }, { h: 'N° donateur', w: 12 }, { h: 'Demande par un tiers', w: 10 }, { h: 'Nom du tiers', w: 14 }, { h: 'Prénom du tiers', w: 14 }, { h: 'E-mail du tiers', w: 26 }
  ].concat(types.map(t => ({ h: t.libelle_court, w: 12 })))
   .concat([{ h: 'Actions en base', w: 38, type: 'wrap' }, { h: 'Date export prospection', w: 12, type: 'date' }, { h: 'Recette', w: 9 }, { h: 'Historique du suivi', w: 90, type: 'wrap' }]);
  const data = rows.map(d => [d.numero, d.date_reception, plusM(d.date_reception, 1), plusM(d.date_reception, 3), on(d.complexe), d.statut, d.date_reponse, d.pec, d.source, on(d.urgence), on(d.identite_validee),
    d.civilite, d.nom, d.prenom, d.email, d.voie, d.complement, d.code_postal, d.ville, d.en_base, d.id_donateur,
    on(d.procuration), d.procuration ? d.tiers_nom : '', d.procuration ? d.tiers_prenom : '', d.procuration ? d.tiers_email : '']
    .concat(types.map(t => on(d.codes.indexOf(t.code) >= 0)))
    .concat([d.actions.map(a => '[' + fr(a.date_action) + '] ' + actLabel(a.action_id)).join('\n'), d.export_date, on(d.demo),
      d.hist.map(h => '[' + fr(h.date_evenement) + '] ' + h.texte.replace(/\r?\n+/g, ' ') + '  (saisi le ' + fr(h.created_at) + (h.auteur ? ' par ' + h.auteur : '') + ')').join('\n')]));
  xlsxDownload('demandes_' + today() + '.xlsx', 'Demandes', cols, data);
}

/* ---------- Fiche (panneau latéral) ---------- */
function openFiche(id) { S.sel = id; S.note = { kind: 'texte', date: '', texte: '', acts: {} }; renderFiche(); }
function closeFiche() { S.sel = null; $('#drawer').innerHTML = ''; }
/* Rechargement automatique (toutes les 30 s et au retour sur l'onglet), sans toucher à une saisie en cours */
let autoBusy = false, autoPending = false;
function sigDem() { return (S.dem || []).map(d => d.id + ':' + d.updated_at + ':' + d.hist.length + ':' + d.actions.length + ':' + d.codes.length).join('|') + '#' + (S.files || []).map(f => f.id + ':' + (f.export_contacts || []).length).join('|'); }
function userIsTyping() {
  const a = document.activeElement;
  return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'radio');
}
function applyAutoRefresh() {
  if (userIsTyping() || $('#modal').innerHTML || document.querySelector('.dd-panel:not([hidden])')) { autoPending = true; return; }
  autoPending = false;
  if (S.tab === 'saisie') refreshSaisie();
  else if (S.tab === 'suivi') renderSuivi();
  else if (S.tab === 'stats') renderStats();
  else if (S.tab === 'prosp') renderProsp();
  if (S.sel) { keepNote(); renderFiche(); }
}
async function autoRefresh() {
  if (!S.profil || autoBusy || document.hidden || $('#app').hidden) return;
  autoBusy = true;
  try {
    const before = sigDem();
    await loadDemandes();
    if (before !== sigDem() || autoPending) applyAutoRefresh();
  } catch (e) { /* réseau momentanément indisponible : on réessaiera */ }
  finally { autoBusy = false; }
}
setInterval(autoRefresh, 30 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) autoRefresh(); });
document.addEventListener('focusout', () => setTimeout(() => { if (autoPending && S.profil) applyAutoRefresh(); }, 400));
async function refreshAfterChange() { await loadDemandes(); if (S.tab === 'suivi') renderSuiviTable(); if (S.sel) renderFiche(); }
function renderFiche() {
  const d = S.dem.find(x => x.id === S.sel); if (!d) { closeFiche(); return; }
  const rw = (l, v) => '<div class="rw"><span class="rl">' + l + '</span><span>' + v + '</span></div>';
  const n = S.note;
  $('#drawer').innerHTML = '<div class="drawer-bg"><button aria-label="Fermer la fiche" id="dClose1" style="flex:1 1 auto;border:0;background:transparent;cursor:pointer"></button>' +
  '<section class="drawer" role="dialog" aria-label="Fiche de la demande">' +
    '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px"><div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px"><h2 class="h" style="margin:0;font-size:21px;color:#203c5d">' + esc(d.numero) + '</h2><span class="' + chip(d.statut) + '">' + esc(d.statut) + '</span></div><button class="pill" id="dClose2">fermer la fiche ×</button></div>' +
    '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:18px;align-items:start">' +
      '<div class="big"><h3 class="bt">Dossier</h3>' +
        '<div class="blk"><h4 class="st">Personne concernée</h4>' +
          rw('Nom', '<strong>' + esc([d.civilite, d.nom, d.prenom].filter(Boolean).join(' ')) + '</strong>') + rw('E-mail', esc(d.email || '—')) + rw('Adresse postale', esc(d.adresse)) +
          rw('Base de données', d.en_base === 'OUI' ? 'Retrouvée en base' : 'Prospect (hors base)' + (d.export_date ? ' – exporté le ' + esc(fr(d.export_date)) : '') + ' <button class="lnk" id="dToDon" style="color:#203c5d;text-decoration:underline;font-size:13px;padding:0;min-height:0;margin-left:6px">corriger : retrouvé en base</button>') +
          rw('N° donateur', esc(d.id_donateur || '—')) +
          rw('Demande par un tiers', d.procuration ? 'Oui – ' + esc(d.tiers_prenom + ' ' + d.tiers_nom) + ' (' + esc(d.tiers_email || '') + ')' : 'Non') + '</div>' +
        '<div class="blk"><h4 class="st">Demande</h4>' +
          rw('Type(s) de demande', d.typeLong.map(t => '<span style="display:block">' + esc(t) + '</span>').join('') || '—') +
          rw('Reçue le', esc(fr(d.date_reception))) +
          rw('Échéance', '<span class="' + (d.late ? 'late' : '') + '">' + esc(fr(d.ech)) + '</span> <span style="font-size:12px;color:#3d4a5a">(' + (d.complexe ? 'demande complexe : 3 mois' : 'délai standard : 1 mois') + ')</span>') +
          rw('Source', esc(d.source)) + rw('Personne en charge', esc(d.pec)) + '</div></div>' +
      '<div class="big"><h3 class="bt">Traitement</h3>' +
        '<div class="blk"><h4 class="st">Statut et compléments</h4>' +
          '<div class="pills">' + STATUTS.map((s, i) => '<button class="pill st' + i + (d.statut === s ? ' on' : '') + '" data-dst="' + esc(s) + '">' + esc(s) + '</button>').join('') + '</div>' +
          (d.statut === 'Terminée' ? '<label class="lab" style="width:240px">Date de réponse *<input class="inp" type="date" id="dDateRep" value="' + esc(d.date_reponse || '') + '"></label>' : '') +
          '<div style="display:flex;flex-direction:column;border-top:1px solid #f0ece6;padding-top:6px">' +
            '<label class="cb"><input type="checkbox" id="dUrg"' + (d.urgence ? ' checked' : '') + '> Demande urgente</label>' +
            '<label class="cb"><input type="checkbox" id="dCplx"' + (d.complexe ? ' checked' : '') + '> Demande complexe (délai de 3 mois)</label>' +
            '<label class="cb"><input type="checkbox" id="dId"' + (d.identite_validee ? ' checked' : '') + '> Identité du demandeur validée</label></div></div>' +
        '<div class="blk"><h4 class="st">Actions faites en base</h4>' +
          (d.actions.length ? d.actions.map(a => '<div class="rw" style="grid-template-columns:minmax(0,1fr) auto"><span>' + esc(actLabel(a.action_id)) + '</span><span style="font-size:13px;color:#3d4a5a">' + esc(fr(a.date_action)) + '</span></div>').join('') : '<p style="margin:0;font-size:13px;color:#3d4a5a">Aucune action en base pour l\'instant. Ajoutez-en via un nouveau suivi.</p>') + '</div></div></div>' +
    '<div class="big"><h3 class="bt">Historique du suivi</h3>' +
      '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:18px;align-items:start">' +
        '<div class="blk" style="gap:10px">' + (d.hist.length ? d.hist.map(h => {
          const lg = h.texte.length > 140;
          return '<div class="hist"><strong>' + esc(fr(h.date_evenement)) + '</strong> – ' + esc(lg ? h.texte.slice(0, 140) + '…' : h.texte) +
            (lg ? ' <button class="lnk" style="color:#203c5d;text-decoration:underline;font-size:13px;padding:0;min-height:0" data-hist="' + h.id + '">lire tout</button>' : '') +
            '<div style="font-size:11px;color:#3d4a5a">saisi le ' + esc(fr(h.created_at)) + (h.auteur ? ' par ' + esc(h.auteur) : '') + '</div></div>';
        }).join('') : '<p style="margin:0;font-size:13px;color:#3d4a5a">Aucun suivi.</p>') + '</div>' +
        '<div class="blk" style="gap:10px"><h4 class="st">Nouveau suivi</h4>' +
          '<div class="pills"><button class="pill' + (n.kind === 'texte' ? ' on' : '') + '" data-nk="texte" style="min-height:34px;font-size:13px">Texte</button><button class="pill' + (n.kind === 'action' ? ' on' : '') + '" data-nk="action" style="min-height:34px;font-size:13px">Action faite en base</button></div>' +
          '<label class="lab" style="width:200px">Date de l\'événement *<input class="inp" type="date" id="nDate" value="' + esc(n.date) + '"></label>' +
          (n.kind === 'action' ? '<div class="lab">Actions faites en base (plusieurs possibles)' + ddHtml('ddNote', 'data-nact', S.params.actions.filter(a => a.actif), n.acts) + '</div>' : '') +
          '<textarea class="inp" id="nTexte" placeholder="' + (n.kind === 'action' ? 'Précision (facultatif)' : 'Information (pièce reçue, relance…)') + '">' + esc(n.texte) + '</textarea>' +
          '<button class="pill" id="nAdd" style="align-self:flex-start">ajouter au suivi</button></div></div></div>' +
  '</section></div>';

  $('#dClose1').onclick = closeFiche; $('#dClose2').onclick = closeFiche;
  $$('#drawer [data-dst]').forEach(b => b.onclick = () => changeStatut(d, b.dataset.dst));
  if ($('#dDateRep')) $('#dDateRep').onchange = async e => {
    if (!e.target.value) { toast('La date de réponse est obligatoire pour une demande terminée.'); e.target.value = d.date_reponse || ''; return; }
    const r = await sb.from('demandes').update({ date_reponse: e.target.value }).eq('id', d.id);
    if (r.error) toast(errMsg(r.error)); else { await refreshAfterChange(); }
  };
  $('#dUrg').onclick = e => { e.preventDefault(); const nv = !d.urgence;
    showModal({ title: nv ? 'Marquer la demande comme urgente ?' : 'Retirer l\'urgence ?', cancel: true, okTxt: 'confirmer',
      html: esc(nv ? 'La demande ' + d.numero + ' sera marquée urgente : elle apparaîtra dans la vue « urgentes » et ce changement sera inscrit dans l\'historique du suivi.' : 'La demande ' + d.numero + ' ne sera plus urgente. Ce changement sera inscrit dans l\'historique du suivi.'),
      onOk: async () => { const r = await sb.from('demandes').update({ urgence: nv }).eq('id', d.id); if (r.error) throw r.error; await refreshAfterChange(); } }); };
  $('#dId').onclick = e => { e.preventDefault(); const nv = !d.identite_validee;
    showModal({ title: nv ? 'Valider l\'identité du demandeur ?' : 'Annuler la validation d\'identité ?', cancel: true, okTxt: 'confirmer',
      html: esc(nv ? 'Vous confirmez avoir vérifié l\'identité du demandeur (pièce reçue et conforme). La demande ' + d.numero + ' pourra alors être traitée. La validation sera inscrite dans l\'historique du suivi.' : 'L\'identité du demandeur ne sera plus considérée comme validée : la demande ' + d.numero + ' ne devra pas être traitée tant qu\'elle ne l\'est pas. Ce changement sera inscrit dans l\'historique.'),
      onOk: async () => { const r = await sb.from('demandes').update({ identite_validee: nv }).eq('id', d.id); if (r.error) throw r.error; await refreshAfterChange(); } }); };
  $('#dCplx').onchange = async e => {
    const r = await sb.from('demandes').update({ complexe: e.target.checked }).eq('id', d.id);
    if (r.error) toast(errMsg(r.error)); else { await refreshAfterChange(); }
  };
  if ($('#dToDon')) $('#dToDon').onclick = () => showModal({ title: 'Passer ' + d.numero + ' en « retrouvée en base » ?', cancel: true, okTxt: 'enregistrer',
    html: esc('À utiliser si la personne a finalement été retrouvée en base. La demande ne sera plus un prospect : elle sortira de la liste des prospects et des prochains exports pour la blacklist.' + (d.export_date ? '\nElle figure déjà dans l\'export du ' + fr(d.export_date) + ' : ce fichier reste inchangé.' : '') + '\nLa correction sera inscrite dans l\'historique du suivi.'),
    input: { label: 'N° donateur *', value: '' },
    onOk: async ctx => {
      const num = (ctx.input || '').trim();
      if (!num) { ctx.err('Saisissez le n° donateur.'); return false; }
      const r = await sb.from('demandes').update({ en_base: 'OUI', id_donateur: num }).eq('id', d.id); if (r.error) throw r.error;
      await refreshAfterChange();
    } });
  $$('#drawer [data-hist]').forEach(b => b.onclick = () => { const h = d.hist.find(x => x.id === Number(b.dataset.hist)); showModal({ title: 'Suivi du ' + fr(h.date_evenement), html: esc(h.texte), okTxt: 'fermer' }); });
  $$('#drawer [data-nk]').forEach(b => b.onclick = () => { keepNote(); S.note.kind = b.dataset.nk; renderFiche(); });
  $$('#drawer [data-nact]').forEach(c => c.onchange = () => { if (c.checked) S.note.acts[c.dataset.nact] = true; else delete S.note.acts[c.dataset.nact]; ddRefresh($('#ddNote'), S.note.acts, 'data-nact'); });
  if ($('#ddNote')) ddRefresh($('#ddNote'), S.note.acts, 'data-nact');
  $('#nAdd').onclick = () => addNote(d);
}
function keepNote() { if ($('#nDate')) S.note.date = $('#nDate').value; if ($('#nTexte')) S.note.texte = $('#nTexte').value; }
async function addSuivi(id, date, texte) { const r = await sb.from('suivis').insert({ demande_id: id, date_evenement: date, texte: texte }); if (r.error) throw r.error; }
async function addNote(d) {
  keepNote();
  const n = S.note, txt = n.texte.trim();
  if (!n.date) { toast('Renseignez la date de l\'événement avant d\'ajouter le suivi.'); return; }
  try {
    if (n.kind === 'action') {
      const ids = Object.keys(n.acts).map(Number);
      if (!ids.length) { toast('Cochez au moins une action faite en base.'); return; }
      const r = await sb.from('demande_actions').insert(ids.map(id => ({ demande_id: d.id, action_id: id, date_action: n.date })));
      if (r.error) throw r.error;
      if (txt) await addSuivi(d.id, n.date, txt);   // la ligne « Actions en base » est écrite par la base
    } else {
      if (!txt) { toast('Saisissez le texte du suivi.'); return; }
      await addSuivi(d.id, n.date, txt);
    }
    S.note = { kind: n.kind, date: '', texte: '', acts: {} };
    await refreshAfterChange();
    toast('Suivi ajouté.');
  } catch (e) { toast('Erreur : ' + errMsg(e)); }
}
function changeStatut(d, v) {
  if (v === d.statut) return;
  if (v === 'Terminée') {
    showModal({ title: 'Passer la demande en « Terminée » ?', cancel: true, okTxt: 'valider', date: { label: 'Date de réponse à la personne', value: d.date_reponse || '' },
      html: 'Statut Terminée : la demande a bien été traitée et la personne concernée a reçu la réponse sur le traitement de sa demande. La date de réponse est obligatoire pour valider.',
      onOk: async ctx => {
        if (!ctx.date) { ctx.err('Renseignez la date de réponse pour valider.'); return false; }
        const r = await sb.from('demandes').update({ statut: 'Terminée', date_reponse: ctx.date }).eq('id', d.id); if (r.error) throw r.error;
        await refreshAfterChange();
      } });
    return;
  }
  (async () => {
    const r = await sb.from('demandes').update({ statut: v, date_reponse: null }).eq('id', d.id);
    if (r.error) { toast(errMsg(r.error)); return; }
    await refreshAfterChange();
  })();
}

/* =====================================================================
   3. PROSPECTS ET BLACKLIST (admin)
   ===================================================================== */
function fileName(fi) { return 'prospection_' + fi.date_export + '_' + String(fi.id).padStart(2, '0') + '.csv'; }
function fileRows(fi) { return (fi.export_contacts || []).map(c => S.dem.find(d => d.id === c.demande_id)).filter(Boolean); }
function downloadFile(fi) {
  csvDownload(fileName(fi), ['N° demande', 'Nom', 'Prénom', 'Numéro + voie', 'Complément', 'Code postal', 'Ville'],
    fileRows(fi).map(d => [d.numero, d.nom, d.prenom, d.voie, d.complement, d.code_postal, d.ville]));
}
function dontRec(l) { const n = l.filter(d => d.demo).length; return n ? ' (dont ' + n + ' de recette)' : ''; }
function renderProsp() {
  const prosp = S.dem.filter(d => d.en_base === 'NON');
  const aExpL = prosp.filter(d => d.statut === 'Terminée' && !d.export_date), aExp = aExpL.length;
  const pv = S.pview;
  const list = prosp.filter(d => pv === 'aexp' ? (d.statut === 'Terminée' && !d.export_date) : pv === 'exp' ? !!d.export_date : pv === 'enc' ? d.statut !== 'Terminée' : true);
  const fileOf = d => S.files.find(f => f.date_export === d.export_date && (f.export_contacts || []).some(c => c.demande_id === d.id));
  $('#tab-prosp').innerHTML = '<div class="wrap" style="display:flex;flex-direction:column;gap:20px">' +
    '<p style="margin:0;font-size:14px;color:#3d4a5a;max-width:900px">Prospects = personnes non retrouvées en base. Ils ne sont pas intégrés en base : ils sont seulement exportés pour être exclus des prochaines campagnes papier des routeurs. Seules les demandes terminées sont exportées.</p>' +
    '<div style="background:#fff;border-radius:12px;padding:16px 20px;display:flex;flex-direction:column;gap:14px;border-left:6px solid #d32f62">' +
      '<div style="display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between"><div style="flex:1 1 420px"><h2 class="h" style="margin:0 0 4px;font-size:16px;color:#203c5d">Export pour la blacklist prospection</h2>' +
      '<div style="font-size:14px"><strong>' + aExp + '</strong> prospect(s) avec une demande terminée, pas encore exporté(s)' + esc(dontRec(aExpL)) + '. Chaque export crée un fichier daté (n° de demande, nom, prénom, voie, complément, CP, ville) et marque les contacts qu\'il contient.</div></div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:10px"><button class="btn-main" style="min-height:44px;font-size:15px" id="pNew">exporter les nouveaux</button><button class="pill" id="pAll">exporter tous les prospects terminés</button></div></div>' +
      '<h3 class="h" style="margin:4px 0 0;font-size:14px;color:#203c5d">Fichiers déjà exportés</h3>' +
      (S.files.length ? '<table class="t"><thead><tr><th scope="col" style="width:34%">Fichier</th><th scope="col" style="width:14%">Date d\'export</th><th scope="col" style="width:14%">Contacts</th><th scope="col" style="width:38%">Actions</th></tr></thead><tbody>' +
        S.files.map(fi => '<tr><td><strong>' + esc(fileName(fi)) + '</strong>' + (S.openFiles[fi.id] ? '<div style="margin-top:6px;font-size:12px;color:#3d4a5a;line-height:1.5">' + fileRows(fi).map(d => esc([d.numero, d.nom, d.prenom, d.voie, d.complement, d.code_postal, d.ville].filter(Boolean).join(' ; '))).join('<br>') + '</div>' : '') + '</td><td>' + esc(fr(fi.date_export)) + '</td><td>' + (fi.export_contacts || []).length + '<span style="font-size:12px;color:#a1430b">' + esc(dontRec(fileRows(fi))) + '</span></td>' +
          '<td><div style="display:flex;flex-wrap:wrap;gap:8px"><button class="pill" style="min-height:34px;font-size:13px" data-ftog="' + fi.id + '">' + (S.openFiles[fi.id] ? 'masquer les contacts' : 'voir les contacts') + '</button><button class="pill" style="min-height:34px;font-size:13px" data-fdl="' + fi.id + '">re-télécharger</button></div></td></tr>').join('') + '</tbody></table>' : '<p style="margin:0;font-size:13px;color:#3d4a5a">Aucun export pour l\'instant.</p>') + '</div>' +
    '<div style="display:flex;flex-direction:column;gap:10px"><div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between"><h2 class="h" style="margin:0;font-size:16px;color:#203c5d">Liste des prospects</h2>' +
      '<div class="pills">' + [['tous', 'Tous'], ['aexp', 'À exporter'], ['exp', 'Déjà exportés'], ['enc', 'Demande en cours']].map(o => '<button class="pill' + (pv === o[0] ? ' on' : '') + '" data-pv="' + o[0] + '">' + o[1] + '</button>').join('') + '</div></div>' +
      (list.length ? '<div style="overflow-x:auto"><table class="t" style="min-width:900px"><thead><tr><th scope="col" style="width:16%">N° demande</th><th scope="col" style="width:16%">Nom Prénom</th><th scope="col" style="width:28%">Adresse postale</th><th scope="col" style="width:16%">Statut</th><th scope="col" style="width:24%">Export</th></tr></thead><tbody>' +
        list.map(d => { const fi = d.export_date ? fileOf(d) : null; return '<tr><td><strong>' + esc(d.numero) + '</strong></td><td>' + esc(d.nom + ' ' + d.prenom) + '</td><td>' + esc(d.adresse) + '</td><td><span class="' + chip(d.statut) + '">' + esc(d.statut) + '</span></td><td>' + (d.export_date ? 'exporté le ' + esc(fr(d.export_date)) + (fi ? ' – ' + esc(fileName(fi)) : '') : d.statut === 'Terminée' ? 'à exporter' : 'export après clôture de la demande') + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<p style="margin:0;font-size:14px;color:#3d4a5a">Aucun prospect dans cette vue.</p>') + '</div></div>';
  $('#pNew').onclick = () => doExport(false);
  $('#pAll').onclick = () => doExport(true);
  $$('#tab-prosp [data-pv]').forEach(b => b.onclick = () => { S.pview = b.dataset.pv; renderProsp(); });
  $$('#tab-prosp [data-ftog]').forEach(b => b.onclick = () => { S.openFiles[b.dataset.ftog] = !S.openFiles[b.dataset.ftog]; renderProsp(); });
  $$('#tab-prosp [data-fdl]').forEach(b => b.onclick = () => downloadFile(S.files.find(f => f.id === Number(b.dataset.fdl))));
}
async function doExport(tous) {
  const { data, error } = await sb.rpc('exporter_prospects', { p_tous: tous });
  if (error) { toast(errMsg(error)); return; }
  await loadDemandes();
  const fi = S.files.find(f => f.id === data);
  if (fi) downloadFile(fi);
  renderProsp();
  toast((fi ? fileName(fi) + ' créé : ' + (fi.export_contacts || []).length + ' contact(s).' : 'Export créé.'));
}

/* =====================================================================
   STATISTIQUES (tous les utilisateurs)
   ===================================================================== */
let statYear = '';
function days(a, b) { return Math.round((new Date(b) - new Date(a)) / 86400000); }
function bars(title, entries, unit) {
  const max = Math.max(1, ...entries.map(e => e[1]));
  return '<section class="card" style="gap:8px"><h2 class="h" style="margin:0;font-size:16px;color:#203c5d">' + esc(title) + '</h2>' +
    (entries.length ? entries.map(e => '<div class="bar-row" title="' + esc(e[0] + ' : ' + e[1] + (unit || '')) + '"><span>' + esc(e[0]) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + (e[1] / max * 100).toFixed(1) + '%"></div></div><strong style="text-align:right">' + e[1] + (unit || '') + '</strong></div>').join('')
      : '<p style="margin:0;font-size:13px;color:#3d4a5a">Aucune donnée.</p>') + '</section>';
}
function countBy(list, fn, order) {
  const m = new Map(); list.forEach(d => [].concat(fn(d)).forEach(k => { if (k == null || k === '') return; m.set(k, (m.get(k) || 0) + 1); }));
  let e = Array.from(m.entries());
  if (order) e.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])); else e.sort((a, b) => b[1] - a[1]);
  return e;
}
function renderStats() {
  const years = Array.from(new Set(S.dem.map(d => d.date_reception.slice(0, 4)))).sort().reverse();
  if (statYear && years.indexOf(statYear) < 0) statYear = '';
  const L = S.dem.filter(d => !statYear || d.date_reception.slice(0, 4) === statYear);
  const term = L.filter(d => d.statut === 'Terminée' && d.date_reponse);
  const delais = term.map(d => days(d.date_reception, d.date_reponse));
  const moy = delais.length ? Math.round(delais.reduce((a, b) => a + b, 0) / delais.length) : null;
  const med = delais.length ? delais.slice().sort((a, b) => a - b)[Math.floor(delais.length / 2)] : null;
  const dansDelai = term.filter(d => d.date_reponse <= d.ech).length;
  const tiles = [
    [L.length, 'demandes reçues'],
    [L.filter(d => d.statut !== 'Terminée').length, 'en cours'],
    [L.filter(d => d.late).length, 'en retard (échéance dépassée)'],
    [term.length, 'terminées'],
    [moy == null ? '—' : moy + ' j', 'délai moyen de clôture'],
    [med == null ? '—' : med + ' j', 'délai médian de clôture'],
    [term.length ? Math.round(dansDelai / term.length * 100) + ' %' : '—', 'terminées dans le délai légal'],
    [L.filter(d => d.en_base === 'NON').length, 'prospects (hors base)']
  ];
  const tranches = ['0 à 15 jours', '16 à 30 jours', '31 à 60 jours', '61 à 90 jours', 'plus de 90 jours'];
  const tr = n => n <= 15 ? tranches[0] : n <= 30 ? tranches[1] : n <= 60 ? tranches[2] : n <= 90 ? tranches[3] : tranches[4];
  const mois = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const parAnnee = countBy(S.dem, d => d.date_reception.slice(0, 4)).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const parMois = statYear ? mois.map((m, i) => [m, L.filter(d => +d.date_reception.slice(5, 7) === i + 1).length]) : null;
  const delaiType = S.params.types.map(t => { const l = term.filter(d => d.codes.indexOf(t.code) >= 0); return [t.libelle_court, l.length ? Math.round(l.reduce((a, d) => a + days(d.date_reception, d.date_reponse), 0) / l.length) : null]; }).filter(e => e[1] != null);
  const actions = countBy(L, d => d.actions.map(a => actLabel(a.action_id)));
  $('#tab-stats').innerHTML = '<div class="wrap" style="display:flex;flex-direction:column;gap:18px">' +
    '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;justify-content:space-between">' +
      '<p style="margin:0;font-size:13px;color:#3d4a5a;max-width:720px">Année = année de la date de réception. Délai de clôture = date de réponse moins date de réception, pour les demandes terminées. Délai légal = 1 mois, ou 3 mois pour une demande complexe.' + (L.some(d => d.demo) ? ' <strong style="color:#a1430b">Ces chiffres incluent ' + L.filter(d => d.demo).length + ' demande(s) de recette.</strong>' : '') + '</p>' +
      '<label class="lab" style="width:220px">Période<select class="inp" id="statYear"><option value="">Toutes les années</option>' + years.map(y => '<option' + (y === statYear ? ' selected' : '') + '>' + y + '</option>').join('') + '</select></label></div>' +
    '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px">' + tiles.map(t => '<div class="tile"><div class="v">' + esc(t[0]) + '</div><div class="l">' + esc(t[1]) + '</div></div>').join('') + '</div>' +
    '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:16px;align-items:start">' +
      (statYear ? bars('Demandes reçues par mois (' + statYear + ')', parMois) : bars('Demandes reçues par année', parAnnee)) +
      bars('Par type de demande', countBy(L, d => d.typeShort)) +
      bars('Par statut', countBy(L, d => d.statut, STATUTS)) +
      bars('Par source', countBy(L, d => d.source)) +
      bars('Par personne en charge', countBy(L, d => d.pec)) +
      bars('Donateurs / prospects', countBy(L, d => d.en_base === 'OUI' ? 'Retrouvés en base' : 'Prospects (hors base)')) +
      bars('Délai de clôture (demandes terminées)', countBy(term, d => tr(days(d.date_reception, d.date_reponse)), tranches)) +
      bars('Délai moyen de clôture par type', delaiType, ' j') +
      bars('Actions faites en base', actions) +
      bars('Demandes par un tiers', countBy(L, d => d.procuration ? 'Via un tiers' : 'Par la personne elle-même')) +
    '</div></div>';
  $('#statYear').onchange = e => { statYear = e.target.value; renderStats(); };
}

/* ---------- Comptes utilisateurs (admin) ---------- */
function mdpProvisoire() {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', a = new Uint32Array(14); crypto.getRandomValues(a);
  return Array.from(a, n => c[n % c.length]).join('').replace(/^(.{4})(.{5})(.{5})$/, '$1-$2-$3');
}
async function renderComptes() {
  const box = $('#comptes'); if (!box) return;
  const { data, error } = await sb.from('profils').select('*').order('email');
  if (error) { box.innerHTML = '<p class="ko">Erreur : ' + esc(errMsg(error)) + '</p>'; return; }
  const me = S.profil.id;
  box.innerHTML = '<h2 class="h" style="margin:0;font-size:17px;color:#203c5d">Comptes utilisateurs</h2>' +
    '<div style="border:1px solid #e6e2dc;border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:10px"><h3 class="h" style="margin:0;font-size:15px;color:#203c5d">Créer un compte</h3>' +
      '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end">' +
        '<label class="lab" style="flex:2 1 240px">E-mail *<input class="inp" id="ncEmail" type="email" autocomplete="off"></label>' +
        '<label class="lab" style="flex:1 1 120px">Rôle<select class="inp" id="ncRole"><option value="user">user</option><option value="admin">admin</option></select></label>' +
        '<label class="lab" style="flex:1 1 160px">Groupe<select class="inp" id="ncGrp"><option value="">— aucun —</option>' + S.params.pec.filter(g => g.actif).map(g => '<option value="' + g.id + '">' + esc(g.libelle) + '</option>').join('') + '</select></label>' +
        '<label class="lab" style="flex:1 1 200px">Mot de passe provisoire *<input class="inp" id="ncMdp" autocomplete="off" value="' + esc(mdpProvisoire()) + '"></label>' +
        '<button class="pill" id="ncBtn" style="min-height:44px">créer le compte</button></div>' +
      '<p style="margin:0;font-size:13px;color:#3d4a5a;line-height:1.45">Le compte est créé actif. Transmettez le mot de passe provisoire par un canal sûr (pas dans le même message que l\'identifiant) : à sa première connexion, la personne devra choisir son propre mot de passe. Un utilisateur rattaché à un groupe saisit toujours pour ce groupe ; un administrateur peut en choisir un autre.</p></div>' +
    '<div style="overflow-x:auto"><table class="t" style="min-width:980px"><thead><tr><th scope="col" style="width:25%">E-mail</th><th scope="col" style="width:12%">Rôle</th><th scope="col" style="width:16%">Groupe</th><th scope="col" style="width:8%">Actif</th><th scope="col" style="width:11%">Mot de passe</th><th scope="col" style="width:28%">Actions</th></tr></thead><tbody>' +
    data.map(u => '<tr><td>' + esc(u.email) + (u.id === me ? ' <span class="chip c1">vous</span>' : '') + '</td>' +
      '<td><select class="inp" style="height:34px" data-urole="' + u.id + '"' + (u.id === me ? ' disabled' : '') + '><option value="user"' + (u.role === 'user' ? ' selected' : '') + '>user</option><option value="admin"' + (u.role === 'admin' ? ' selected' : '') + '>admin</option></select></td>' +
      '<td><select class="inp" style="height:34px" data-ugrp="' + u.id + '"><option value="">— aucun —</option>' + S.params.pec.filter(g => g.actif || g.id === u.groupe_id).map(g => '<option value="' + g.id + '"' + (u.groupe_id === g.id ? ' selected' : '') + '>' + esc(g.libelle) + '</option>').join('') + '</select></td>' +
      '<td><label class="cb"><input type="checkbox" data-uactif="' + u.id + '"' + (u.actif ? ' checked' : '') + (u.id === me ? ' disabled' : '') + '> ' + (u.actif ? 'oui' : 'non') + '</label></td>' +
      '<td>' + (u.doit_changer_mdp ? '<span class="chip c2">provisoire</span>' : '<span class="chip c3">personnel</span>') + '</td>' +
      '<td><div style="display:flex;gap:8px;flex-wrap:nowrap"><button class="pill" style="min-height:32px;padding:0 12px;font-size:13px;white-space:nowrap" title="Réinitialiser le mot de passe" data-ureset="' + esc(u.email) + '">réinitialiser le mdp</button>' + (u.id === me ? '' : '<button class="pill" style="min-height:32px;padding:0 12px;font-size:13px;white-space:nowrap;color:#c0261d;border-color:#c0261d" title="Supprimer le compte" data-udel="' + u.id + '" data-umail="' + esc(u.email) + '">supprimer</button>') + '</div></td></tr>').join('') +
    '</tbody></table></div>';
  $('#ncBtn').onclick = async () => {
    const email = $('#ncEmail').value.trim().toLowerCase(), mdp = $('#ncMdp').value, role = $('#ncRole').value, grp = $('#ncGrp').value;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Saisissez une adresse e-mail valide.'); return; }
    if (mdp.length < 12) { toast('Le mot de passe provisoire doit contenir au moins 12 caractères.'); return; }
    $('#ncBtn').disabled = true;
    const r = await sb.rpc('creer_compte', { p_email: email, p_mdp: mdp, p_role: role, p_groupe: grp ? Number(grp) : null });
    $('#ncBtn').disabled = false;
    if (r.error) { toast(errMsg(r.error)); return; }
    showModal({ title: 'Compte créé : ' + email, okTxt: 'fermer', html: 'Mot de passe provisoire à transmettre par un canal sûr :<br><strong style="font-size:16px;user-select:all">' + esc(mdp) + '</strong><br>Il ne sera plus affiché après fermeture de cette fenêtre.' });
    renderComptes();
  };
  $$('#comptes [data-ugrp]').forEach(s => s.onchange = async () => { const r = await sb.from('profils').update({ groupe_id: s.value ? Number(s.value) : null }).eq('id', s.dataset.ugrp); toast(r.error ? errMsg(r.error) : 'Groupe mis à jour.' + (s.dataset.ugrp === S.profil.id ? ' Reconnectez-vous pour qu\'il s\'applique à votre saisie.' : '')); renderComptes(); });
  $$('#comptes [data-urole]').forEach(s => s.onchange = async () => { const r = await sb.from('profils').update({ role: s.value }).eq('id', s.dataset.urole); toast(r.error ? errMsg(r.error) : 'Rôle mis à jour.'); renderComptes(); });
  $$('#comptes [data-uactif]').forEach(c => c.onchange = async () => { const r = await sb.from('profils').update({ actif: c.checked }).eq('id', c.dataset.uactif); toast(r.error ? errMsg(r.error) : (c.checked ? 'Compte activé.' : 'Compte désactivé : il ne peut plus accéder aux données.')); renderComptes(); });
  $$('#comptes [data-udel]').forEach(b => b.onclick = () => {
    const email = b.dataset.umail;
    showModal({ title: 'Supprimer le compte ' + email + ' ?', cancel: true, okTxt: 'supprimer définitivement',
      html: 'La personne ne pourra plus se connecter. Cette suppression est définitive : pour recréer l\'accès, il faudra créer un nouveau compte.\nLes demandes et l\'historique ne sont pas touchés : les lignes de suivi gardent l\'e-mail de leur auteur.\nPour couper l\'accès de façon temporaire, décochez plutôt « Actif ».',
      input: { label: 'Pour confirmer, retapez l\'adresse e-mail du compte', value: '' },
      onOk: async ctx => {
        if ((ctx.input || '').trim().toLowerCase() !== email.toLowerCase()) { ctx.err('L\'adresse saisie ne correspond pas.'); return false; }
        const r = await sb.rpc('supprimer_compte', { p_id: b.dataset.udel }); if (r.error) throw r.error;
        toast('Compte ' + email + ' supprimé.'); renderComptes();
      } });
  });
  $$('#comptes [data-ureset]').forEach(b => b.onclick = () => {
    const email = b.dataset.ureset;
    showModal({ title: 'Réinitialiser le mot de passe de ' + email + ' ?', cancel: true, okTxt: 'réinitialiser', input: { label: 'Mot de passe provisoire (12 caractères minimum)', value: mdpProvisoire() },
      html: 'Le mot de passe actuel sera remplacé par ce mot de passe provisoire. Communiquez-le à la personne par un canal sûr (pas dans le même e-mail que son identifiant). À sa prochaine connexion, elle devra choisir un nouveau mot de passe.',
      onOk: async ctx => {
        if ((ctx.input || '').length < 12) { ctx.err('12 caractères minimum.'); return false; }
        const r = await sb.rpc('reinitialiser_mot_de_passe', { p_email: email, p_mdp: ctx.input }); if (r.error) throw r.error;
        toast('Mot de passe provisoire enregistré pour ' + email + '.'); renderComptes();
      } });
  });
}

/* =====================================================================
   4. PARAMÉTRAGE (admin)
   ===================================================================== */
function purgeHtml() {
  const years = Array.from(new Set(S.dem.filter(d => d.statut === 'Terminée').map(d => d.date_reception.slice(0, 4)))).sort();
  const nDemo = S.dem.filter(d => d.demo).length, rec = !!S.recette;
  return '<section class="card" style="border-top:5px solid #c0261d;max-width:640px"><h2 class="h" style="margin:0;font-size:17px;color:#203c5d">Purge des demandes terminées</h2>' +
    '<p style="margin:0;font-size:13px;color:#3d4a5a">Supprime définitivement toutes les demandes <strong>terminées</strong> reçues pendant l\'année choisie (date de réception), avec leur historique. À utiliser selon la durée de conservation décidée par la SPA.</p>' +
    (years.length ? '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end"><label class="lab" style="width:220px">Année de réception<select class="inp" id="purgeYear">' + years.map(y => '<option>' + y + '</option>').join('') + '</select></label><button class="btn-danger" id="purgeBtn">purger cette année</button></div>' : '<p style="margin:0;font-size:13px">Aucune demande terminée.</p>') + '</section>' +
    '<section class="card" style="border-top:5px solid #ff721e;max-width:640px"><h2 class="h" style="margin:0;font-size:17px;color:#203c5d">Mode recette (tests)</h2>' +
    '<label class="cb" style="font-size:15px;font-weight:600"><input type="checkbox" id="recToggle"' + (rec ? ' checked' : '') + '> Mode recette ' + (rec ? 'activé' : 'désactivé') + '</label>' +
    '<p style="margin:0;font-size:13px;color:#3d4a5a;line-height:1.45">' + (rec
      ? 'Toutes les nouvelles saisies sont des tests : elles sont marquées « RECETTE », numérotées RECETTE_année_n (incluses dans les exports, pour les tester), et ne consomment pas la numérotation réelle.'
      : 'Les saisies sont réelles : numérotées SPA_DEDD_année_n (le compteur repart à 1 chaque année).') + '</p>' +
    '<p style="margin:0;font-size:13px;color:#3d4a5a"><strong>' + nDemo + '</strong> demande(s) de recette enregistrée(s).</p>' +
    (nDemo ? '<div><button class="btn-danger" id="demoBtn">supprimer les ' + nDemo + ' demandes de recette</button></div>' : '') +
    '<p style="margin:0;font-size:12px;color:#3d4a5a">Passage en production : supprimez les demandes de recette, puis désactivez le mode recette.</p></section>';
}
function bindPurge() {
  if ($('#purgeBtn')) $('#purgeBtn').onclick = () => {
    const y = $('#purgeYear').value, list = S.dem.filter(d => d.statut === 'Terminée' && d.date_reception.slice(0, 4) === y);
    showModal({ title: 'Purger les ' + list.length + ' demande(s) terminée(s) reçue(s) en ' + y + ' ?', cancel: true, okTxt: 'purger définitivement', date: null,
      html: 'Les demandes terminées dont la date de réception est en ' + esc(y) + ' seront supprimées définitivement, avec leurs suivis, types et actions. Les demandes encore en cours de cette année ne sont pas touchées.\n\nPour confirmer, saisissez l\'année ci-dessous :<input class="inp" id="purgeConfirm" style="margin-top:8px;max-width:160px">',
      onOk: async ctx => {
        if (($('#purgeConfirm').value || '').trim() !== y) { ctx.err('Saisissez ' + y + ' pour confirmer.'); return false; }
        const r = await sb.from('demandes').delete().eq('statut', 'Terminée').gte('date_reception', y + '-01-01').lte('date_reception', y + '-12-31');
        if (r.error) throw r.error;
        await loadDemandes(); renderParam(); toast(list.length + ' demande(s) terminée(s) de ' + y + ' supprimée(s).');
      } });
  };
  if ($('#demoBtn')) $('#demoBtn').onclick = () => {
    const n = S.dem.filter(d => d.demo).length;
    showModal({ title: 'Supprimer les ' + n + ' demandes de recette ?', cancel: true, okTxt: 'supprimer', html: 'Seules les demandes marquées « RECETTE » sont supprimées, avec leur historique. Les fichiers d\'export qui ne contenaient que de la recette sont supprimés aussi. Les demandes réelles ne sont pas touchées.',
      onOk: async () => { const r = await sb.rpc('supprimer_recette'); if (r.error) throw r.error; await loadDemandes(); if (typeof loadFiles === 'function') { try { await loadFiles(); } catch (e) {} } renderParam(); toast(r.data + ' demande(s) de recette supprimée(s).'); } });
  };
  if ($('#recToggle')) $('#recToggle').onclick = e => {
    e.preventDefault(); const nv = !S.recette, nDemo = S.dem.filter(d => d.demo).length;
    showModal({ title: nv ? 'Activer le mode recette ?' : 'Passer en production (désactiver le mode recette) ?', cancel: true, okTxt: 'confirmer',
      html: esc(nv ? 'Toutes les nouvelles saisies, par tous les utilisateurs, seront des tests marqués « RECETTE ». Les demandes réelles déjà enregistrées ne changent pas.'
        : 'Toutes les nouvelles saisies seront des demandes réelles, numérotées SPA_DEDD_année_n.' + (nDemo ? '\n\nAttention : ' + nDemo + ' demande(s) de recette sont encore enregistrées. Pensez à les supprimer (bouton rouge) pour qu\'elles ne se mélangent pas aux vraies.' : '')),
      onOk: async () => { const r = await sb.from('config').update({ mode_recette: nv }).eq('id', 1); if (r.error) throw r.error; S.recette = nv; renderUserinfo(); renderParam(); toast(nv ? 'Mode recette activé.' : 'Mode recette désactivé : les saisies sont désormais réelles.'); } });
  };
}
const PARAM_DEF = [
  { key: 'pec', table: 'personnes_en_charge', title: 'Personnes en charge (groupes)', ph: 'Nouveau groupe (ex. DAJ)' },
  { key: 'types', table: 'types_droit', title: 'Types de droit', ph: 'Nouveau type de droit' },
  { key: 'actions', table: 'actions_base', title: 'Actions en base', ph: 'Nouvelle action (ex. date de décès)' }
];
let pEdit = null;
function renderParam() {
  $('#tab-param').innerHTML = '<div class="wrap" style="display:flex;flex-direction:column;gap:16px">' +
    '<p style="margin:0;font-size:14px;color:#3d4a5a;max-width:760px">Ces listes alimentent les choix proposés dans la saisie et le suivi. Modifier un libellé le met à jour aussi dans les demandes déjà enregistrées ; retirer une valeur la masque des choix sans modifier les demandes existantes.</p>' +
    '<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));align-items:start">' +
    PARAM_DEF.map(p => '<section class="card" style="border-top:5px solid #ff721e"><h2 class="h" style="margin:0;font-size:17px;color:#203c5d">' + p.title + '</h2>' +
      '<ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px">' +
      S.params[p.key].filter(it => it.actif).map(it => { const id = it.id != null ? it.id : it.code, ed = pEdit && pEdit.key === p.key && String(pEdit.id) === String(id);
        return '<li style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:14px;border-bottom:1px solid #eee9e3;padding:4px 0">' +
          (ed ? '<input class="inp" style="height:34px" id="pEditVal" value="' + esc(it.libelle) + '" aria-label="Nouveau libellé"><button class="lnk" style="color:#1b6b35;font-weight:600" data-psave>enregistrer</button><button class="lnk" style="color:#3d4a5a" data-pcancel>annuler</button>'
              : '<span style="flex:1">' + esc(it.libelle) + '</span><button class="lnk" style="color:#203c5d" data-pedit="' + p.key + '|' + esc(id) + '">modifier</button><button class="lnk" style="color:#c0261d" data-pdel="' + p.key + '|' + esc(id) + '">retirer</button>') + '</li>'; }).join('') +
      '</ul><div style="display:flex;gap:8px"><input class="inp" placeholder="' + esc(p.ph) + '" aria-label="' + esc(p.ph) + '" data-padd-in="' + p.key + '"><button class="pill" style="flex:none" data-padd="' + p.key + '">ajouter</button></div></section>').join('') + '</div>' +
    '<section class="card" style="border-top:5px solid #c0261d;max-width:640px"><h2 class="h" style="margin:0;font-size:17px;color:#203c5d">Supprimer une demande</h2>' +
      '<p style="margin:0;font-size:13px;color:#3d4a5a">Uniquement en cas d\'erreur de saisie (doublon, demande saisie par erreur). Toute demande réelle doit être conservée et historisée.</p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end"><label class="lab" style="flex:1 1 260px">N° de la demande<input class="inp" id="delNum" placeholder="ex. SPA_DEDD_2026_12"></label><button class="btn-danger" id="delBtn">supprimer</button></div></section>' +
    purgeHtml() +
    '<section class="card" style="border-top:5px solid #ff721e" id="comptes"><h2 class="h" style="margin:0;font-size:17px;color:#203c5d">Comptes utilisateurs</h2><p style="margin:0;font-size:13px;color:#3d4a5a">Chargement…</p></section></div>';
  renderComptes();

  const def = k => PARAM_DEF.find(p => p.key === k);
  const find = (k, id) => S.params[k].find(it => String(it.id != null ? it.id : it.code) === String(id));
  const idCol = k => (k === 'types' ? 'code' : 'id');
  $$('#tab-param [data-pedit]').forEach(b => b.onclick = () => { const [k, id] = b.dataset.pedit.split('|'); pEdit = { key: k, id: id }; renderParam(); const i = $('#pEditVal'); if (i) i.focus(); });
  $$('#tab-param [data-pcancel]').forEach(b => b.onclick = () => { pEdit = null; renderParam(); });
  $$('#tab-param [data-psave]').forEach(b => b.onclick = async () => {
    const nv = $('#pEditVal').value.trim(); if (!nv) return;
    const it = find(pEdit.key, pEdit.id), old = it.libelle;
    const patch = { libelle: nv }; if (pEdit.key === 'types') patch.libelle_court = nv.length <= 20 ? nv : it.libelle_court;
    const r = await sb.from(def(pEdit.key).table).update(patch).eq(idCol(pEdit.key), pEdit.id);
    if (r.error) { toast(errMsg(r.error)); return; }
    pEdit = null; await loadParams(); await loadDemandes(); renderParam();
    toast('« ' + old + ' » renommé en « ' + nv + ' » (demandes existantes mises à jour).');
  });
  $$('#tab-param [data-pdel]').forEach(b => b.onclick = () => {
    const [k, id] = b.dataset.pdel.split('|'); const it = find(k, id);
    showModal({ title: 'Retirer « ' + it.libelle + ' » ?', cancel: true, okTxt: 'retirer', html: 'Cette valeur ne sera plus proposée dans la saisie et le suivi. Les demandes existantes qui l\'utilisent ne sont pas modifiées.',
      onOk: async () => { const r = await sb.from(def(k).table).update({ actif: false }).eq(idCol(k), id); if (r.error) throw r.error; await loadParams(); renderParam(); } });
  });
  $$('#tab-param [data-padd]').forEach(b => b.onclick = async () => {
    const k = b.dataset.padd, inp = $('[data-padd-in="' + k + '"]'), v = inp.value.trim(); if (!v) return;
    const list = S.params[k], ordre = list.reduce((m, x) => Math.max(m, x.ordre || 0), 0) + 1;
    const existing = list.find(x => norm(x.libelle) === norm(v));
    let r;
    if (existing) r = await sb.from(def(k).table).update({ actif: true, libelle: v }).eq(idCol(k), existing.id != null ? existing.id : existing.code);
    else if (k === 'types') r = await sb.from('types_droit').insert({ code: code(v), libelle: v, libelle_court: v, description: '', ordre: ordre });
    else r = await sb.from(def(k).table).insert({ libelle: v, ordre: ordre });
    if (r.error) { toast(errMsg(r.error)); return; }
    await loadParams(); renderParam(); toast('« ' + v + ' » ajouté.');
  });
  bindPurge();
  $('#delBtn').onclick = () => {
    const n = $('#delNum').value.trim().toUpperCase(), d = S.dem.find(x => x.numero.toUpperCase() === n);
    if (!d) { toast(n ? 'Aucune demande trouvée avec le n° ' + n + '.' : 'Saisissez le n° de la demande à supprimer.'); return; }
    showModal({ title: 'Supprimer définitivement la demande ' + d.numero + ' ?', cancel: true, okTxt: 'supprimer définitivement',
      html: esc('Personne concernée : ' + [d.civilite, d.nom, d.prenom].filter(Boolean).join(' ') + '\nE-mail : ' + (d.email || '—') + '\nAdresse : ' + d.adresse + '\nReçue le ' + fr(d.date_reception) + ' – ' + d.source + ' – en charge : ' + d.pec + '\nType(s) : ' + d.typeLong.join(', ') + '\nStatut : ' + d.statut + '\nSuivis enregistrés : ' + d.hist.length) +
        '\n\n<strong>Attention :</strong> la suppression ne doit être faite qu\'en cas d\'erreur de saisie (doublon, demande saisie par erreur). Toute demande réelle doit être conservée et historisée. Cette action est irréversible.',
      onOk: async () => { const r = await sb.from('demandes').delete().eq('id', d.id); if (r.error) throw r.error; if (S.sel === d.id) closeFiche(); await loadDemandes(); renderParam(); toast('Demande ' + d.numero + ' supprimée.'); } });
  };
}

init();
})();
