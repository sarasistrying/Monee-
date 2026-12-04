// Push notifications (website only for now)
//
// How it works:
//   1. You tap "Turn on notifications" in Settings → the browser asks for permission
//   2. The browser gives us a "subscription" (an address for this device) → we send it to the monee-push server
//   3. When something happens (over budget, goal reached, a friend invites you…) Monee asks the server
//      to send a notification to the right people. It arrives even if their Monee tab is closed.
//
// Set these in .env (and on Vercel / expo.dev). Both are safe to be public:
//   EXPO_PUBLIC_PUSH_URL=https://monee-push.<your-name>.workers.dev
//   EXPO_PUBLIC_VAPID_PUBLIC_KEY=B....   (the PUBLIC key from "npm run vapid")
import { Platform } from 'react-native';
import { auth } from './firebase';

const PUSH_URL = (process.env.EXPO_PUBLIC_PUSH_URL || '').replace(/\/+$/, '');
const VAPID_PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY || '';
const ON_KEY = 'monee-push-on';

const hasWindow = typeof window !== 'undefined';
export const pushConfigured = !!(PUSH_URL && VAPID_PUBLIC_KEY);

// Can this browser do push notifications at all?
export function pushSupport() {
  if (Platform.OS !== 'web' || !hasWindow) return { ok: false, reason: 'app' };
  if (!pushConfigured) return { ok: false, reason: 'setup' };
  const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
  // iPhones only allow notifications for sites added to the Home Screen
  if (iOS && !installed) return { ok: false, reason: 'ios-install' };
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return { ok: false, reason: 'browser' };
  }
  return { ok: true };
}

const permission = () => (hasWindow && 'Notification' in window ? Notification.permission : 'default');

// The VAPID key is written in "base64url"; the browser wants raw bytes
function keyBytes(base64url) {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

async function registration() {
  return navigator.serviceWorker.register('/monee-sw.js');
}

async function currentSubscription() {
  if (!pushSupport().ok) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

async function call(path, body) {
  const user = auth?.currentUser;
  if (!PUSH_URL || !user) throw new Error('Please log in first.');
  const res = await fetch(`${PUSH_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `The notification server returned an error (${res.status}).`);
  return data;
}

// Is it on for this browser right now?
export async function pushStatus() {
  const support = pushSupport();
  if (!support.ok) return { ...support, on: false };
  const sub = await currentSubscription().catch(() => null);
  return { ok: true, on: !!sub && permission() === 'granted', permission: permission() };
}

export async function enablePush() {
  const support = pushSupport();
  if (!support.ok) throw new Error('This browser can’t show notifications.');
  const result = await Notification.requestPermission();
  if (result !== 'granted') {
    throw new Error(
      result === 'denied'
        ? 'Notifications are blocked for this site. Allow them in your browser’s site settings (the icon next to the address), then try again.'
        : 'You didn’t allow notifications.'
    );
  }
  const reg = await registration();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
    } catch (e) {
      throw new Error(
        `This browser couldn’t turn on notifications (${e.message}). Try normal Chrome, Edge or Firefox, not a private/incognito window.`
      );
    }
  }
  const data = await call('/subscribe', { subscription: sub.toJSON() });
  try {
    localStorage.setItem(ON_KEY, '1');
  } catch (e) {
    // not important
  }
  return data;
}

export async function disablePush() {
  const sub = await currentSubscription().catch(() => null);
  if (sub) {
    await call('/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  try {
    localStorage.removeItem(ON_KEY);
  } catch (e) {
    // not important
  }
}

export const setEveningReminder = (on) => call('/prefs', { reminder: on });

// Keeps the server's copy fresh (browsers sometimes change the subscription) — called when Monee opens
export async function refreshPush() {
  try {
    if (localStorage.getItem(ON_KEY) !== '1' || permission() !== 'granted') return;
    const sub = await currentSubscription();
    if (sub) await call('/subscribe', { subscription: sub.toJSON() });
  } catch (e) {
    // try again next time
  }
}

/* ---------- Sending ---------- */
// Fire-and-forget: Monee never waits for these, and a failure never bothers you.

// To your OTHER devices (this one already shows Javo's pop-up)
export async function notifyMe(title, body, extra = {}) {
  if (!PUSH_URL) return;
  try {
    const sub = await currentSubscription().catch(() => null);
    await call('/notify', { to: 'me', title, body, skipEndpoint: sub?.endpoint, ...extra });
  } catch (e) {
    // not important
  }
}

// To people in a shared goal: to = 'goal' (everyone else in it) or a list of their user ids
export async function notifyGoal(goalId, to, title, body, extra = {}) {
  if (!PUSH_URL) return;
  try {
    await call('/notify', { to, goalId, title, body, url: '/', ...extra });
  } catch (e) {
    // not important
  }
}

// "Send a test notification" button in Settings: goes to ALL your devices, including this one
export const sendTestPush = () =>
  call('/notify', { to: 'me', title: 'Javo here 🐵', body: 'Notifications work! This is what Monee’s notifications look like.', tag: 'test' });
