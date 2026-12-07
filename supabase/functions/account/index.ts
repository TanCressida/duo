// Comptes : création par l'administrateur (clé d'installation), activation et récupération par lien à usage unique.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const url = Deno.env.get("SUPABASE_URL")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(url, service, { auth: { persistSession: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-setup-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomToken(bytes = 32) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function secret(key: string) {
  const { data } = await admin.from("app_secrets").select("value").eq("key", key).single();
  return data?.value as string;
}
function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function makeLink(userId: string, kind: "activation" | "recovery", createdBy: string | null, days: number) {
  // Un seul lien valide à la fois par personne et par type.
  await admin.from("invites").update({ expires_at: new Date().toISOString() })
    .eq("user_id", userId).eq("kind", kind).is("used_at", null);
  const token = randomToken();
  const { error } = await admin.from("invites").insert({
    user_id: userId,
    kind,
    token_hash: await sha256(token),
    expires_at: new Date(Date.now() + days * 864e5).toISOString(),
    created_by: createdBy,
  });
  const base = await secret("app_url");
  if (error || !base) throw new Error("invite");
  return `${base}#/activer/${token}`;
}
async function findInvite(token: string) {
  if (typeof token !== "string" || token.length < 30 || token.length > 100) return null;
  const { data } = await admin.from("invites").select("*").eq("token_hash", await sha256(token)).maybeSingle();
  if (!data || data.used_at || new Date(data.expires_at) < new Date()) return null;
  return data;
}

async function notice(userId: string, title: string, body: string) {
  try {
    await fetch(`${url}/functions/v1/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-cron-key": await secret("cron_key") },
      body: JSON.stringify({ mode: "notice", user_id: userId, title, body }),
    });
  } catch (e) { console.error("notice", e); }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "json" }, 400); }
  const action = body.action;

  try {
    if (action === "setup") {
      if (!safeEqual(req.headers.get("x-setup-key") ?? "", await secret("setup_key"))) return json({ error: "forbidden" }, 403);
      const email = String(body.email ?? "").trim().toLowerCase();
      const name = String(body.display_name ?? "").trim();
      if (!email.includes("@") || !name) return json({ error: "params" }, 400);
      let { data: hh } = await admin.from("households").select("id").limit(1).maybeSingle();
      if (!hh) hh = (await admin.from("households").insert({}).select("id").single()).data;
      let userId: string | undefined;
      const { data: list } = await admin.auth.admin.listUsers({ perPage: 200 });
      userId = list?.users.find((u) => u.email?.toLowerCase() === email)?.id;
      if (userId) {
        // Un compte déjà activé ne peut plus recevoir de lien d'activation : seul son titulaire choisit son mot de passe.
        const { data: used } = await admin.from("invites").select("id").eq("user_id", userId).not("used_at", "is", null).limit(1);
        if (used?.length) return json({ error: "already_active" }, 409);
        const { data: m } = await admin.from("members").select("household_id").eq("user_id", userId).maybeSingle();
        if (m && m.household_id !== hh!.id) return json({ error: "other_household" }, 409);
      }
      if (!userId) {
        const { data, error } = await admin.auth.admin.createUser({ email, password: randomToken(24), email_confirm: true });
        if (error) throw error;
        userId = data.user!.id;
      }
      await admin.from("members").upsert({ user_id: userId, household_id: hh!.id, display_name: name }, { onConflict: "user_id", ignoreDuplicates: true });
      return json({ link: await makeLink(userId!, "activation", null, 7) });
    }

    if (action === "check") {
      const inv = await findInvite(String(body.token ?? ""));
      if (!inv) return json({ valid: false });
      const { data: u } = await admin.auth.admin.getUserById(inv.user_id);
      const { data: m } = await admin.from("members").select("display_name").eq("user_id", inv.user_id).single();
      return json({ valid: true, kind: inv.kind, email: u.user?.email, display_name: m?.display_name });
    }

    if (action === "activate") {
      const password = String(body.password ?? "");
      if (password.length < 8 || password.length > 72) return json({ error: "password" }, 400);
      const inv = await findInvite(String(body.token ?? ""));
      if (!inv) return json({ error: "invalid" }, 400);
      // Marque le lien comme utilisé avant tout, pour qu'il ne serve qu'une fois.
      const { data: claimed } = await admin.from("invites").update({ used_at: new Date().toISOString() })
        .eq("id", inv.id).is("used_at", null).select("id");
      if (!claimed?.length) return json({ error: "invalid" }, 400);
      const { data: u, error } = await admin.auth.admin.updateUserById(inv.user_id, { password });
      if (error) {
        // Échec : le lien redevient utilisable.
        await admin.from("invites").update({ used_at: null }).eq("id", inv.id);
        return json({ error: /weak|short|pwned/i.test(error.message) ? "weak" : "server" }, 400);
      }
      // Après une récupération, toutes les sessions ouvertes du compte sont fermées.
      if (inv.kind === "recovery") await admin.rpc("revoke_sessions", { p_user: inv.user_id });
      return json({ email: u.user?.email });
    }

    if (action === "recovery") {
      const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
      const { data: caller } = await admin.auth.getUser(jwt);
      if (!caller?.user) return json({ error: "auth" }, 401);
      const { data: me } = await admin.from("members").select("household_id").eq("user_id", caller.user.id).single();
      if (!me) return json({ error: "auth" }, 401);
      const { data: other } = await admin.from("members").select("user_id, display_name")
        .eq("household_id", me.household_id).neq("user_id", caller.user.id).limit(1).maybeSingle();
      if (!other) return json({ error: "nobody" }, 404);
      const link = await makeLink(other.user_id, "recovery", caller.user.id, 1);
      const { data: meName } = await admin.from("members").select("display_name").eq("user_id", caller.user.id).single();
      await notice(other.user_id, "Lien de récupération créé", `${meName?.display_name ?? "L'autre membre"} a créé un lien pour réinitialiser ton mot de passe. Il est visible dans tes réglages.`);
      return json({ link, display_name: other.display_name });
    }

    if (action === "delete_me") {
      const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
      const { data: caller } = await admin.auth.getUser(jwt);
      if (!caller?.user) return json({ error: "auth" }, 401);
      await admin.auth.admin.deleteUser(caller.user.id);
      return json({ ok: true });
    }

    return json({ error: "action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "server" }, 500);
  }
});
