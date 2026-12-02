
  // ---------- admin (owner + granted admins): manage everyone's accounts ----------
  const ADMIN_IDS = __OWNER_IDS__;
  let admMe = { owner: false, canGrant: false };
  const isAdmin = () => !!sbUser && (ADMIN_IDS.includes(sbUser.id) || (admUsers || []).some((u) => u.id === sbUser.id && u.admin));
  // isAdmin must work before the first load, so fall back to the owner ids
  const isOwnerNow = () => !!sbUser && ADMIN_IDS.includes(sbUser.id);
  let admUsers = null, admOpen = {}, admSeg = 'approve', admQuery = '';
  async function admCall(action, extra) {
    const { data } = await sb.auth.getSession();
    const tok = data && data.session && data.session.access_token;
    const res = await fetch(SB_URL + '/functions/v1/admin', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + (tok || SB_KEY) }, body: JSON.stringify(Object.assign({ action }, extra || {})) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || ('http ' + res.status));
    return j;
  }
  const admWhen = (iso) => {
    if (!iso) return 'לא נכנס';
    const d = new Date(iso), now = Date.now(), m = Math.floor((now - d) / 60000);
    if (m < 1) return 'עכשיו'; if (m < 60) return 'לפני ' + m + ' דק׳';
    const h = Math.floor(m / 60); if (h < 24) return 'לפני ' + h + ' שע׳';
    const dd = Math.floor(h / 24); if (dd < 7) return 'לפני ' + dd + ' ימים';
    return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + String(d.getFullYear()).slice(2);
  };
  const DAYN2 = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
  const SUG_CATS = { fix: ['תיקון', '🔧'], keep: ['שימור', '💚'], improve: ['שיפור', '✨'], add: ['הוספה', '➕'] };
  const admFirst = (u) => (u.name || '').split(' ')[0] || 'המשתמש';
  const admInit = (u) => (u.name || u.email || '?').trim().charAt(0).toUpperCase() || '★';

  // ----- approve pane -----
  function admWaitRow(u) {
    return '<div class="adm-wait" data-u="' + u.id + '">' +
      '<div class="adm-mono sm">' + esc(admInit(u)) + '</div>' +
      '<div class="adm-who"><b>' + esc(u.name || 'ללא שם') + '</b><small>' + esc(u.email) + '</small></div>' +
      '<div class="adm-wait-act">' +
        '<button class="ok" data-act="confirm" data-u="' + u.id + '">אישור</button>' +
        '<button class="peek" data-act="peek" data-u="' + u.id + '" aria-label="צפייה"><svg class="i" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg></button>' +
        '<button class="no" data-act="del" data-u="' + u.id + '" aria-label="דחייה"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
      '</div></div>';
  }
  function admSugRow(s) {
    const c = SUG_CATS[s.cat] || ['הצעה', '💡'];
    return '<div class="adm-sug" data-u="' + s.uid + '" data-at="' + esc(s.at || '') + '">' +
      '<div class="adm-sug-top"><span class="adm-cat cat-' + esc(s.cat || '') + '">' + c[1] + ' ' + c[0] + '</span><span class="adm-sug-who">' + esc(s.name || '') + ' · ' + esc(admWhen(s.at)) + '</span></div>' +
      '<p class="adm-sug-txt">' + esc(s.text || '') + '</p>' +
      '<button class="adm-sug-done" data-act="sugDone" data-u="' + s.uid + '" data-at="' + esc(s.at || '') + '">סמן כטופל</button></div>';
  }
  function paintApprove() {
    const users = admUsers || [];
    const waiting = users.filter((u) => !u.owner && !u.confirmed);
    const wl = $('admWaitList'); if (wl) wl.innerHTML = waiting.length ? waiting.map(admWaitRow).join('') : '<div class="adm-empty">אין בקשות ממתינות</div>';
    $('admWaitN').textContent = waiting.length;
    const sugs = [];
    users.forEach((u) => (u.suggestions || []).forEach((s) => { if (!s.done) sugs.push(Object.assign({ uid: u.id, name: u.name || u.email }, s)); }));
    sugs.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    const sl = $('admSugList'); if (sl) sl.innerHTML = sugs.length ? sugs.map(admSugRow).join('') : '<div class="adm-empty">אין הצעות חדשות</div>';
    $('admSugN').textContent = sugs.length;
    const total = waiting.length + sugs.length, badge = $('admApBadge');
    if (badge) { badge.textContent = total; badge.hidden = !total; }
  }

  // ----- manage pane -----
  function admRow(u) {
    const tags = (u.owner ? ' <span class="adm-tag me">אתה · בעלים</span>' : u.admin ? ' <span class="adm-tag adm">מנהל' + (u.canGrant ? ' · מעניק' : '') + '</span>' : '') +
      (!u.confirmed ? ' <span class="adm-tag warn">ממתין</span>' : '');
    const canManageAdmins = admMe.owner || admMe.canGrant;
    return '<div class="adm-u' + (u.owner ? ' me' : '') + (admOpen[u.id] ? ' open' : '') + '" data-u="' + u.id + '">' +
      '<div class="adm-head" data-toggle="' + u.id + '" role="button"><div class="adm-mono">' + esc(admInit(u)) + '</div>' +
      '<div class="adm-who"><b>' + esc(u.name || 'ללא שם') + tags + '</b><small>' + esc(u.email) + '</small></div>' +
      '<div class="adm-when"><b>' + esc(admWhen(u.last)) + '</b>כניסה</div></div>' +
      '<div class="adm-body">' +
        '<div class="adm-facts"><div class="adm-fact"><b>' + (u.ticks || 0) + '</b><span>סימונים סה״כ</span></div><div class="adm-fact"><b>' + (u.activeDays || 0) + '</b><span>ימים פעילים</span></div></div>' +
        (u.plan ? '<div class="adm-plan"><b>' + esc(u.plan.title || 'תוכנית') + '</b> <span>· ' + (u.plan.days || []).map((d) => DAYN2[d]).join(' ') + '</span><br><span>' + (u.plan.workouts || []).map(esc).join(' · ') + '</span></div>' : '<div class="adm-plan"><span>אין עדיין תוכנית אישית</span></div>') +
        '<div class="adm-out" id="admOut-' + u.id + '"></div>' +
        (u.owner ? '' : '<div class="adm-acts">' +
          '<button class="peek" data-act="peek" data-u="' + u.id + '">צפייה בחשבון</button>' +
          (!u.confirmed ? '<button class="conf" data-act="confirm" data-u="' + u.id + '">אישור כניסה</button>' : '') +
          '<button data-act="reset" data-u="' + u.id + '">איפוס סיסמה</button>' +
          (canManageAdmins ? (u.admin
            ? '<button class="demote" data-act="revoke" data-u="' + u.id + '">הסרת ניהול</button>'
            : '<button class="promote" data-act="grant" data-u="' + u.id + '">הפיכה למנהל</button>') : '') +
          '<button class="del" data-act="del" data-u="' + u.id + '">מחיקה</button></div>') +
      '</div></div>';
  }
  function admAdminRow(a) {
    return '<div class="adm-admin" data-u="' + a.id + '">' +
      '<div class="adm-mono sm">' + esc((a.name || a.email || '?').charAt(0).toUpperCase()) + '</div>' +
      '<div class="adm-who"><b>' + esc(a.name || 'מנהל') + (a.canGrant ? ' <span class="adm-tag adm">מעניק</span>' : '') + '</b><small>' + esc(a.email || '') + '</small></div>' +
      '<button class="adm-revoke" data-act="revoke" data-u="' + a.id + '">הסרה</button></div>';
  }
  function admAdderHtml() {
    const used = new Set((admAdmins || []).map((a) => a.id));
    const elig = (admUsers || []).filter((u) => !u.owner && !u.admin && u.confirmed && !used.has(u.id));
    if (!elig.length) return '<p class="acc-note">אין משתמשים נוספים להוסיף כרגע.</p>';
    return '<div class="adm-adder">' +
      '<select id="admAddSel"><option value="">בחר משתמש…</option>' + elig.map((u) => '<option value="' + u.id + '">' + esc(u.name || u.email) + '</option>').join('') + '</select>' +
      (admMe.owner ? '<label class="adm-cg"><input type="checkbox" id="admAddGrant"><span>יכול להוסיף מנהלים</span></label>' : '') +
      '<button class="adm-add-go" id="admAddGo" data-act="addAdmin">הוספה לניהול</button></div>';
  }
  function paintManage() {
    const users = admUsers || [];
    const act7 = users.filter((u) => u.last && Date.now() - new Date(u.last) < 7 * 86400000).length;
    $('admTotal').textContent = users.length; $('admActive').textContent = act7;
    const q = admQuery.trim().toLowerCase();
    const shown = users.filter((u) => !q || (u.name || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q));
    const list = $('admList');
    if (list) list.innerHTML = shown.length ? shown.map(admRow).join('') : '<div class="adm-empty">' + (q ? 'אין התאמה לחיפוש' : 'עדיין אין משתמשים חוץ ממך') + '</div>';
    const sec = $('admAdminsSec'), canManage = admMe.owner || admMe.canGrant;
    if (sec) {
      sec.hidden = !canManage;
      if (canManage) $('admAdminList').innerHTML = ((admAdmins || []).length ? (admAdmins || []).map(admAdminRow).join('') : '<div class="adm-empty">אין מנהלים נוספים</div>') + admAdderHtml();
    }
  }
  let admAdmins = [];
  function paintAdmin() {
    if (!admUsers) { const l = $('admList'); if (l) l.innerHTML = '<div class="adm-empty">טוען…</div>'; return; }
    $('admCount').textContent = admUsers.length + ' משתמשים';
    paintApprove(); paintManage();
  }
  function admRevealTab() { const a = $('tbAdmin'); if (a) { a.hidden = !isAdmin(); } $('tabbar').classList.toggle('adm3', isAdmin()); }
  function admBoot() { admRevealTab(); if (sbUser && !admUsers) loadAdmin(); }
  async function loadAdmin(force) {
    if (admUsers && !force) return;
    try { const r = await admCall('list'); admUsers = r.users; admMe = r.me || admMe; admAdmins = r.admins || []; }
    catch (e) {
      admUsers = [];
      if (!/forbidden|403/.test(String(e.message || ''))) island.notify({ title: 'טעינת הניהול נכשלה', sub: String(e.message || ''), stay: 5000 });
    }
    paintAdmin(); admRevealTab();
  }
  function admOut(id, html, warn) { const o = $('admOut-' + id); if (!o) return; o.innerHTML = html; o.className = 'adm-out show' + (warn ? ' warn' : ''); }

  // ----- preview modal -----
  function admHeat(months) {
    let total = 0, done = 0;
    (months || []).forEach((m) => Object.keys(m.days || {}).forEach((k) => { const v = m.days[k]; const arr = Array.isArray(v) ? v : Object.values(v || {}); total += arr.length; done += arr.filter(Boolean).length; }));
    return { total, done };
  }
  async function admPeek(id) {
    const m = $('admModal'), bodyEl = $('admModalBody');
    bodyEl.innerHTML = '<div class="adm-empty">טוען…</div>'; m.hidden = false; document.body.classList.add('adm-lock');
    try {
      const r = await admCall('peek', { id });
      const u = r.user || {}, s = r.settings || {}, goals = Array.isArray(s.goals) ? s.goals : [], prog = s.plans && s.plans._prog;
      const h = admHeat(r.months);
      let html = '<div class="adm-pk-head"><div class="adm-mono">' + esc((u.name || u.email || '?').charAt(0).toUpperCase() || '★') + '</div>' +
        '<div><b>' + esc(u.name || 'ללא שם') + '</b><small>' + esc(u.email || '') + '</small>' +
        '<small>' + (u.confirmed ? 'אושר · ' : 'ממתין לאישור · ') + 'כניסה ' + esc(admWhen(u.last)) + '</small></div></div>';
      html += '<div class="adm-facts"><div class="adm-fact"><b>' + h.done + '</b><span>סימונים סה״כ</span></div><div class="adm-fact"><b>' + (r.months || []).length + '</b><span>חודשים פעילים</span></div></div>';
      html += '<div class="adm-pk-sec"><h4>המטרות שלו</h4>' + (goals.length ? '<div class="adm-pk-goals">' + goals.map((g) => '<span class="adm-pk-goal">' + esc(g.name || g.id) + (g.detail ? ' · ' + esc(g.detail) : '') + '</span>').join('') + '</div>' : '<span class="adm-pk-none">אין מטרות</span>') + '</div>';
      if (prog) {
        html += '<div class="adm-pk-sec"><h4>' + esc(prog.title || 'תוכנית אימון') + '</h4>';
        (prog.order || Object.keys(prog.w || {})).forEach((k) => { const w = (prog.w || {})[k]; if (!w) return; html += '<div class="adm-pk-wk"><b>' + esc(w.title || k) + '</b>' + (w.items || []).map((it) => '<span>' + esc(it[0]) + ' · ' + esc(it[1]) + '</span>').join('') + '</div>'; });
        html += '</div>';
      } else html += '<div class="adm-pk-sec"><h4>תוכנית אימון</h4><span class="adm-pk-none">אין תוכנית אישית</span></div>';
      bodyEl.innerHTML = html;
    } catch (e) { bodyEl.innerHTML = '<div class="adm-empty">הצפייה נכשלה</div>'; }
  }
  function admModalClose() { const m = $('admModal'); if (m) m.hidden = true; document.body.classList.remove('adm-lock'); }

  const admBusy = {};
  async function admAction(act, id, el) {
    const u = (admUsers || []).find((x) => x.id === id) || (admAdmins || []).find((x) => x.id === id) || { id };
    if (act === 'peek') return admPeek(id);
    if (act === 'addAdmin') {
      const sel = $('admAddSel'); if (!sel || !sel.value) return;
      const gid = sel.value, grant = $('admAddGrant') && $('admAddGrant').checked;
      if (admBusy.add) return; admBusy.add = true;
      try { const r = await admCall('grant', { id: gid, canGrant: grant }); admAdmins = r.admins || admAdmins; const uu = admUsers.find((x) => x.id === gid); if (uu) { uu.admin = true; uu.canGrant = grant; } paintAdmin(); island.notify({ title: 'נוסף לניהול', stay: 3000 }); }
      catch (e) { island.notify({ title: 'ההוספה נכשלה', sub: e.message === 'forbidden' ? 'אין לך הרשאה לכך' : '', stay: 4000 }); } finally { admBusy.add = false; }
      return;
    }
    if (admBusy[id]) return;
    if (act === 'confirm') {
      admBusy[id] = true;
      try { await admCall('confirm', { id }); u.confirmed = true; paintAdmin(); island.notify({ title: 'המשתמש אושר', sub: u.name || u.email, stay: 4000 }); }
      catch (e) { island.notify({ title: 'האישור נכשל', stay: 4000 }); } finally { admBusy[id] = false; }
    } else if (act === 'reset') {
      const pass = prompt('סיסמה חדשה ל' + (u.name || u.email) + ' (6 תווים לפחות):'); if (pass == null) return;
      if (pass.length < 6) return admOut(id, 'סיסמה של 6 תווים לפחות', true);
      admBusy[id] = true;
      try { await admCall('reset', { id, password: pass }); admOut(id, 'הסיסמה אופסה. מסרו למשתמש: <span class="code">' + esc(pass) + '</span>'); }
      catch (e) { admOut(id, 'האיפוס נכשל', true); } finally { admBusy[id] = false; }
    } else if (act === 'grant') {
      let grant = false;
      if (admMe.owner) grant = confirm('לתת ל' + admFirst(u) + ' גם הרשאה להוסיף מנהלים? אישור = כן, ביטול = מנהל רגיל.');
      admBusy[id] = true;
      try { const r = await admCall('grant', { id, canGrant: grant }); admAdmins = r.admins || admAdmins; u.admin = true; u.canGrant = grant; paintAdmin(); island.notify({ title: 'הפך למנהל', sub: u.name || u.email, stay: 4000 }); }
      catch (e) { admOut(id, e.message === 'forbidden' ? 'אין לך הרשאה לכך' : 'הפעולה נכשלה', true); } finally { admBusy[id] = false; }
    } else if (act === 'revoke') {
      if (!confirm('להסיר את הניהול מ' + (u.name || u.email) + '?')) return;
      admBusy[id] = true;
      try { const r = await admCall('revoke', { id }); admAdmins = r.admins || admAdmins; const uu = admUsers.find((x) => x.id === id); if (uu) { uu.admin = false; uu.canGrant = false; } paintAdmin(); island.notify({ title: 'הניהול הוסר', stay: 3000 }); }
      catch (e) { island.notify({ title: 'ההסרה נכשלה', stay: 3000 }); } finally { admBusy[id] = false; }
    } else if (act === 'sugDone') {
      const at = el && el.dataset.at;
      admBusy[id + at] = true;
      try { await admCall('suggestDone', { id, at }); const uu = admUsers.find((x) => x.id === id); if (uu) (uu.suggestions || []).forEach((s) => { if (s.at === at) s.done = true; }); paintAdmin(); }
      catch (e) { island.notify({ title: 'השמירה נכשלה', stay: 3000 }); } finally { admBusy[id + at] = false; }
    } else if (act === 'del') {
      if (!confirm('למחוק לגמרי את ' + (u.name || u.email) + '? כל הנתונים שלו יימחקו ואי אפשר לבטל.')) return;
      if (!confirm('בטוח? זו פעולה סופית.')) return;
      admBusy[id] = true;
      try { await admCall('delete', { id }); admUsers = admUsers.filter((x) => x.id !== id); admAdmins = (admAdmins || []).filter((x) => x.id !== id); paintAdmin(); island.notify({ title: 'המשתמש נמחק', sub: u.name || u.email, stay: 4000 }); }
      catch (e) { admOut(id, 'המחיקה נכשלה', true); admBusy[id] = false; }
    }
  }

  // ----- wiring -----
  function admSegTo(seg) {
    admSeg = seg;
    const sa = $('admPaneApprove'), sm = $('admPaneManage'); if (sa) sa.hidden = seg !== 'approve'; if (sm) sm.hidden = seg !== 'manage';
    document.querySelectorAll('.adm-seg-b').forEach((b) => b.classList.toggle('on', b.dataset.seg === seg));
    const ind = document.querySelector('.adm-seg-ind'); if (ind) ind.style.transform = 'translateX(' + (seg === 'manage' ? '-100%' : '0') + ')';
    sfx.tick();
  }
  const admView = $('vAdmin');
  if (admView) admView.addEventListener('click', (e) => {
    const seg = e.target.closest('.adm-seg-b'); if (seg) return admSegTo(seg.dataset.seg);
    if (e.target.closest('#admModalX') || e.target.id === 'admModal') return admModalClose();
    const t = e.target.closest('[data-toggle]');
    if (t) { const id = t.dataset.toggle; admOpen[id] = !admOpen[id]; const c = admView.querySelector('.adm-u[data-u="' + id + '"]'); if (c) c.classList.toggle('open', admOpen[id]); sfx.tick(); return; }
    const b = e.target.closest('[data-act]'); if (b) { e.stopPropagation(); admAction(b.dataset.act, b.dataset.u, b); }
  });
  { const si = $('admSearch'); if (si) si.addEventListener('input', () => { admQuery = si.value; paintManage(); }); }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') admModalClose(); });
