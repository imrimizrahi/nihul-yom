
  // ---------- user suggestions (everyone except the owner) ----------
  (function () {
    const SUG_OWNER = __OWNER_IDS__;
    const sec = $('sugSec'); if (!sec) return;
    let cat = 'fix';
    const msg = (t, ok) => { const m = $('sugMsg'); if (m) { m.textContent = t || ''; m.className = 'sug-msg' + (ok ? ' ok' : ''); } };
    window.paintSuggest = function () { sec.hidden = !(sbUser && SUG_OWNER.indexOf(sbUser.id) < 0); };
    $('sugCats').addEventListener('click', (e) => {
      const b = e.target.closest('.sug-cat'); if (!b) return;
      cat = b.dataset.cat; $('sugCats').querySelectorAll('.sug-cat').forEach((x) => x.classList.toggle('on', x === b)); sfx.tick();
    });
    $('sugGo').addEventListener('click', async () => {
      const txt = $('sugTa').value.trim();
      if (txt.length < 3) return msg('כתוב קצת יותר כדי שאבין 🙂');
      if (!sb || !sbUser) return msg('צריך להיות מחובר');
      const btn = $('sugGo'); btn.disabled = true; msg('שולח…');
      try {
        const { data } = await sb.from('user_data').select('body').eq('user_id', sbUser.id).eq('doc', '_suggest').maybeSingle();
        const items = (data && data.body && Array.isArray(data.body.items)) ? data.body.items : [];
        items.push({ cat, text: txt, at: new Date().toISOString(), done: false });
        const { error } = await sb.from('user_data').upsert({ user_id: sbUser.id, doc: '_suggest', body: { items } }, { onConflict: 'user_id,doc' });
        if (error) throw error;
        $('sugTa').value = ''; msg('נשלח, תודה רבה! 🙏', true); sfx.done && sfx.done();
      } catch (e) { msg('השליחה נכשלה, נסה שוב'); }
      finally { btn.disabled = false; }
    });
    paintSuggest();
  })();
