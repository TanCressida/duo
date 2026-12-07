// Notifications push web (iOS 16.4+ une fois l'appli ajoutée à l'écran d'accueil) et pastille d'icône.
import { api, VAPID_PUBLIC } from "./api.js";

export const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const permission = () => (pushSupported() ? Notification.permission : "unsupported");

function b64ToBytes(s) {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const b = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

// À appeler uniquement dans un geste de l'utilisateur (tap).
export async function enablePush() {
  if (!pushSupported()) return { ok: false, reason: standalone() ? "unsupported" : "install" };
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return { ok: false, reason: perm };
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) });
  await api.savePush(sub);
  return { ok: true };
}

// Réenregistre l'abonnement existant (il peut changer) à chaque ouverture.
export async function refreshPush() {
  if (!pushSupported() || Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    // Autorisation accordée mais abonnement perdu : on se réabonne.
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) });
    await api.savePush(sub);
  } catch { /* hors ligne */ }
}

// À la déconnexion : l'iPhone ne doit plus recevoir les notifications du foyer.
export async function dropPush() {
  try {
    if (!pushSupported()) return;
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await api.deletePush(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
  } catch { /* rien à faire */ }
}

export function updateBadge(n) {
  try {
    if (!("setAppBadge" in navigator)) return;
    n ? navigator.setAppBadge(n) : navigator.clearAppBadge();
  } catch { /* non supporté */ }
}

// Navigateur intégré (Gmail, WhatsApp, Instagram) : impossible d'installer depuis là.
export function inAppBrowser() {
  const ua = navigator.userAgent;
  return /FBAN|FBAV|Instagram|Line\/|GSA\/|WhatsApp|Gmail|GoogleApp|LinkedInApp|Snapchat/i.test(ua) ||
    (/iPhone|iPad/.test(ua) && !/Safari\//.test(ua) && !standalone());
}
