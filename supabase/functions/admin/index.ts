// Admin for ניהול יום. The permanent owner (Imri) plus any admins he grants.
// Guards on the caller's own JWT. The owner is permanent and can never be removed or demoted.
// Admins are stored in user_data (owner's row, doc '_admins'); only the owner, or an admin the
// owner gave the "can grant" permission, may add or remove admins, and a granted admin can only
// ever create plain admins (never another granter, never touch the owner).
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const OWNER_IDS = ["dfdf0d4d-ad6e-48bf-9e58-4cfdc3cb724c"]; // Imri — the permanent owner
const ADMINS_DOC = "_admins";
const SUGGEST_DOC = "_suggest";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(url, service);
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: me } = await admin.auth.getUser(token);
  const callerId = me?.user?.id || "";
  if (!callerId) return json({ error: "forbidden" }, 403);

  // --- who can do what ---
  const ownerId = OWNER_IDS[0];
  const isOwner = OWNER_IDS.includes(callerId);
  const { data: adminRow } = await admin.from("user_data").select("body").eq("user_id", ownerId).eq("doc", ADMINS_DOC).maybeSingle();
  let adminList: Array<{ id: string; name?: string; email?: string; canGrant?: boolean }> = Array.isArray(adminRow?.body?.list) ? adminRow!.body.list : [];
  adminList = adminList.filter((a) => a && typeof a.id === "string" && !OWNER_IDS.includes(a.id));
  const myEntry = adminList.find((a) => a.id === callerId);
  const isAdmin = isOwner || !!myEntry;
  const canGrant = isOwner || !!(myEntry && myEntry.canGrant);
  if (!isAdmin) return json({ error: "forbidden" }, 403);

  const saveAdmins = async (list: typeof adminList) =>
    admin.from("user_data").upsert({ user_id: ownerId, doc: ADMINS_DOC, body: { list } }, { onConflict: "user_id,doc" });

  let body: any; try { body = await req.json(); } catch { return json({ error: "body" }, 400); }
  const action = body.action, id = typeof body.id === "string" ? body.id : "";
  const targetIsOwner = OWNER_IDS.includes(id);

  if (action === "list") {
    const { data: list, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (error) return json({ error: "list" }, 500);
    const ids = list.users.map((u) => u.id);
    const { data: rows } = await admin.from("user_data").select("user_id, doc, body").in("user_id", ids.length ? ids : ["-"]);
    const byUser: Record<string, any[]> = {};
    (rows || []).forEach((r) => { (byUser[r.user_id] = byUser[r.user_id] || []).push(r); });
    const adminIds = new Set(adminList.map((a) => a.id));
    const users = list.users.map((u) => {
      const docs = byUser[u.id] || [], settings = docs.find((d) => d.doc === "settings")?.body || {};
      const prog = settings.plans?._prog;
      const suggest = docs.find((d) => d.doc === SUGGEST_DOC)?.body;
      const items = Array.isArray(suggest?.items) ? suggest.items : [];
      let ticks = 0, days = 0;
      docs.filter((d) => d.doc.startsWith("m-")).forEach((d) => { const dd = d.body?.days || {}; Object.keys(dd).forEach((k) => { days++; const v = dd[k]; ticks += Array.isArray(v) ? v.filter(Boolean).length : Object.values(v || {}).filter(Boolean).length; }); });
      return {
        id: u.id, name: (u.user_metadata?.name) || "", email: u.email || "",
        created: u.created_at, last: u.last_sign_in_at || null,
        confirmed: OWNER_IDS.includes(u.id) || !!(u.user_metadata && u.user_metadata.approved),
        owner: OWNER_IDS.includes(u.id), admin: adminIds.has(u.id),
        canGrant: !!adminList.find((a) => a.id === u.id)?.canGrant,
        plan: prog ? { title: prog.title, days: prog.days, workouts: (prog.order || []).map((k: string) => prog.w[k]?.title) } : null,
        ticks, activeDays: days,
        suggestions: items.map((it: any) => ({ cat: it.cat, text: it.text, at: it.at, done: !!it.done })),
        suggestOpen: items.filter((it: any) => !it.done).length,
      };
    }).sort((a, b) => (b.last || b.created).localeCompare(a.last || a.created));
    return json({ users, me: { id: callerId, owner: isOwner, canGrant }, admins: adminList });
  }

  if (action === "peek") {
    if (!id || targetIsOwner) return json({ error: "bad-id" }, 400);
    const { data: u } = await admin.auth.admin.getUserById(id);
    const { data: docs } = await admin.from("user_data").select("doc, body").eq("user_id", id);
    const settings = (docs || []).find((d) => d.doc === "settings")?.body || {};
    const months = (docs || []).filter((d) => d.doc.startsWith("m-")).map((d) => ({ doc: d.doc, days: d.body?.days || {} }));
    return json({ user: { name: u?.user?.user_metadata?.name || "", email: u?.user?.email || "", created: u?.user?.created_at, last: u?.user?.last_sign_in_at || null, confirmed: OWNER_IDS.includes(id) || !!(u?.user?.user_metadata && u.user.user_metadata.approved) }, settings, months });
  }

  // --- admin management (needs the can-grant permission) ---
  if (action === "grant") {
    if (!canGrant) return json({ error: "forbidden" }, 403);
    if (!id || targetIsOwner) return json({ error: "bad-id" }, 400);
    const { data: u } = await admin.auth.admin.getUserById(id);
    if (!u?.user) return json({ error: "no-user" }, 404);
    const wantGrant = isOwner && !!body.canGrant; // only the owner can create a granter
    const next = adminList.filter((a) => a.id !== id);
    next.push({ id, name: u.user.user_metadata?.name || "", email: u.user.email || "", canGrant: wantGrant });
    const { error } = await saveAdmins(next);
    if (error) return json({ error: "save" }, 500);
    return json({ ok: true, admins: next });
  }
  if (action === "revoke") {
    if (!canGrant) return json({ error: "forbidden" }, 403);
    if (!id || targetIsOwner) return json({ error: "bad-id" }, 400); // the owner can never be removed
    const next = adminList.filter((a) => a.id !== id);
    const { error } = await saveAdmins(next);
    if (error) return json({ error: "save" }, 500);
    return json({ ok: true, admins: next });
  }

  // --- user actions (any admin) ---
  if (!id || targetIsOwner) return json({ error: "bad-id" }, 400); // never act on the owner

  if (action === "reset") {
    const pass = typeof body.password === "string" ? body.password : "";
    if (pass.length < 6) return json({ error: "short" }, 400);
    const { error } = await admin.auth.admin.updateUserById(id, { password: pass });
    if (error) return json({ error: "reset" }, 500);
    return json({ ok: true });
  }
  if (action === "confirm") {
    const { data: cu } = await admin.auth.admin.getUserById(id);
    const meta = { ...(cu?.user?.user_metadata || {}), approved: true };
    const { error } = await admin.auth.admin.updateUserById(id, { email_confirm: true, user_metadata: meta });
    if (error) return json({ error: "confirm" }, 500);
    return json({ ok: true });
  }
  if (action === "suggestDone") {
    const at = body.at;
    const { data: row } = await admin.from("user_data").select("body").eq("user_id", id).eq("doc", SUGGEST_DOC).maybeSingle();
    const items = Array.isArray(row?.body?.items) ? row!.body.items : [];
    items.forEach((it: any) => { if (!at || it.at === at) it.done = true; });
    const { error } = await admin.from("user_data").upsert({ user_id: id, doc: SUGGEST_DOC, body: { items } }, { onConflict: "user_id,doc" });
    if (error) return json({ error: "save" }, 500);
    return json({ ok: true });
  }
  if (action === "delete") {
    await admin.from("push_queue").delete().eq("user_id", id);
    await admin.from("push_subs").delete().eq("user_id", id);
    await admin.from("user_data").delete().eq("user_id", id);
    // also drop them from the admin list if present
    if (adminList.some((a) => a.id === id)) await saveAdmins(adminList.filter((a) => a.id !== id));
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) return json({ error: "delete" }, 500);
    return json({ ok: true });
  }
  return json({ error: "action" }, 400);
});
