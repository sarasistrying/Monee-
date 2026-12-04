// monee-push: sends Monee's push notifications (works even when the website is closed).
//
//   POST /subscribe     { subscription }                 → remember this browser for the logged-in user
//   POST /unsubscribe   { endpoint }                     → forget it
//   POST /prefs         { reminder: true/false }          → turn the evening reminder on/off
//   POST /notify        { to, goalId?, title, body, url?, tag?, skipEndpoint? }
//        to = 'me'                    → your own other devices (e.g. "Over today's budget")
//        to = 'goal'                  → everyone else in a shared goal (e.g. "Budi added Rp 50.000")
//        to = ['uid', …] + goalId     → specific people in that goal (e.g. the friend you just invited)
//   every day at 20:00 WIB             → "Did you log today's spending?" reminder
//
// Every request must come from someone logged in to Monee (a Firebase login token, checked here).
// Who belongs to a shared goal is checked by reading the goal from Firestore WITH the caller's own login,
// so the normal Firestore security rules decide (you can only notify people in goals you're part of).
//
// Storage: Cloudflare KV, one entry per user:  "subs:<uid>" → { subs: [...], reminder: true }
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { buildPushHTTPRequest } from '@pushforge/builder';

const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

const MAX_DEVICES = 8; // per person
const clip = (s, n) => String(s ?? '').slice(0, n);

/* ---------- Login check ---------- */
export async function verifyFirebaseToken(token, projectId) {
  const { payload } = await jwtVerify(token, JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });
  if (!payload.sub) throw new Error('No user in token');
  return payload.sub;
}

/* ---------- Storage ---------- */
const key = (uid) => `subs:${uid}`;
async function getEntry(env, uid) {
  const raw = await env.SUBS.get(key(uid));
  const e = raw ? JSON.parse(raw) : {};
  return { subs: Array.isArray(e.subs) ? e.subs : [], reminder: e.reminder !== false };
}
const putEntry = (env, uid, entry) =>
  entry.subs.length ? env.SUBS.put(key(uid), JSON.stringify(entry)) : env.SUBS.delete(key(uid));

/* ---------- Shared goals (read with the caller's own login, so Firestore rules apply) ---------- */
export async function readSharedGoal(env, idToken, goalId, fetchFn = fetch) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(goalId || '')) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/sharedGoals/${goalId}`;
  const res = await fetchFn(url, { headers: { Authorization: `Bearer ${idToken}` } });
  if (!res.ok) return null; // not found, or you're not in it
  const doc = await res.json();
  const f = doc.fields || {};
  const list = (field) => (f[field]?.arrayValue?.values || []).map((v) => v.stringValue).filter(Boolean);
  return { members: list('members'), invited: list('invited'), name: f.name?.stringValue || '' };
}

/* ---------- Sending ---------- */
// Sends one notification to every device of each person. Removes devices that no longer exist.
export async function sendTo(env, uids, payload, { skipEndpoint, fetchFn = fetch } = {}) {
  const privateJWK = JSON.parse(env.VAPID_PRIVATE_KEY);
  let sent = 0;
  for (const uid of uids) {
    const entry = await getEntry(env, uid);
    if (!entry.subs.length) continue;
    const keep = [];
    for (const sub of entry.subs) {
      if (skipEndpoint && sub.endpoint === skipEndpoint) {
        keep.push(sub);
        continue;
      }
      try {
        const req = await buildPushHTTPRequest({
          privateJWK,
          subscription: sub,
          message: {
            payload,
            adminContact: env.ADMIN_CONTACT || 'https://monee-f5c8f.web.app',
            options: { ttl: 6 * 3600, urgency: 'normal' },
          },
        });
        const res = await fetchFn(req.endpoint, { method: 'POST', headers: req.headers, body: req.body });
        if (res.status === 404 || res.status === 410) continue; // that browser unsubscribed: forget it
        if (res.status >= 200 && res.status < 300) sent += 1;
        keep.push(sub);
      } catch (e) {
        keep.push(sub); // try again next time
      }
    }
    if (keep.length !== entry.subs.length) await putEntry(env, uid, { ...entry, subs: keep });
  }
  return sent;
}

// A little protection against spam: each person can ask for 30 notifications a minute (per server)
const recent = new Map();
function tooMany(uid) {
  const now = Date.now();
  const list = (recent.get(uid) || []).filter((t) => now - t < 60000);
  list.push(now);
  recent.set(uid, list);
  return list.length > 30;
}

/* ---------- The requests ---------- */
export async function handle(request, env, deps = {}) {
  const verify = deps.verify || ((t) => verifyFirebaseToken(t, env.FIREBASE_PROJECT_ID));
  const fetchFn = deps.fetch || fetch;
  const url = new URL(request.url);

  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (request.method === 'GET') return json({ ok: true, service: 'monee-push' });
  if (request.method !== 'POST') return json({ error: 'Use POST' }, 405);

  // Who is asking?
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Please log in first.' }, 401);
  let uid;
  try {
    uid = await verify(token);
  } catch (e) {
    return json({ error: 'Your login has expired. Log in again.' }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ error: 'Bad request' }, 400);
  }

  if (url.pathname === '/subscribe') {
    const s = body.subscription;
    if (!s || typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || !s.keys?.p256dh || !s.keys?.auth) {
      return json({ error: 'Bad subscription' }, 400);
    }
    const entry = await getEntry(env, uid);
    const sub = { endpoint: s.endpoint, keys: { p256dh: String(s.keys.p256dh), auth: String(s.keys.auth) } };
    entry.subs = [sub, ...entry.subs.filter((x) => x.endpoint !== sub.endpoint)].slice(0, MAX_DEVICES);
    await putEntry(env, uid, entry);
    return json({ ok: true, devices: entry.subs.length, reminder: entry.reminder });
  }

  if (url.pathname === '/unsubscribe') {
    const entry = await getEntry(env, uid);
    entry.subs = entry.subs.filter((x) => x.endpoint !== body.endpoint);
    await putEntry(env, uid, entry);
    return json({ ok: true });
  }

  if (url.pathname === '/prefs') {
    const entry = await getEntry(env, uid);
    if (!entry.subs.length) return json({ error: 'Turn on notifications first.' }, 400);
    entry.reminder = body.reminder !== false;
    await putEntry(env, uid, entry);
    return json({ ok: true, reminder: entry.reminder });
  }

  if (url.pathname === '/notify') {
    if (tooMany(uid)) return json({ error: 'Too many notifications. Slow down a bit.' }, 429);
    const payload = {
      title: clip(body.title, 80) || 'Monee',
      body: clip(body.body, 240),
      tag: clip(body.tag, 60) || undefined,
      url: typeof body.url === 'string' && body.url.startsWith('/') ? clip(body.url, 100) : '/',
    };

    let targets = [];
    if (body.to === 'me') {
      targets = [uid];
    } else {
      // Everyone must be in a shared goal you're part of
      const goal = await readSharedGoal(env, token, body.goalId, fetchFn);
      if (!goal || !(goal.members.includes(uid) || goal.invited.includes(uid))) {
        return json({ error: 'You’re not in that goal.' }, 403);
      }
      const everyone = [...goal.members, ...goal.invited];
      if (body.to === 'goal') targets = goal.members.filter((m) => m !== uid);
      else if (Array.isArray(body.to)) targets = body.to.filter((t) => t !== uid && everyone.includes(t)).slice(0, 10);
      else return json({ error: 'Bad "to"' }, 400);
    }
    const sent = await sendTo(env, targets, payload, { skipEndpoint: body.skipEndpoint, fetchFn });
    return json({ ok: true, sent });
  }

  return json({ error: 'Not found' }, 404);
}

/* ---------- Every evening: a gentle reminder ---------- */
const REMINDERS = [
  'Did you buy anything today? Add it now so your budget stays right.',
  'Quick check: log today’s jajan before you forget!',
  'How did today go? Add your spending to keep your streak going 🔥',
  'Snap any receipts from today before they get crumpled!',
];

export async function evening(env, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const day = Math.floor(Date.now() / 86400000);
  const payload = { title: 'Javo here 🐵', body: REMINDERS[day % REMINDERS.length], tag: 'evening', url: '/' };
  let cursor;
  let sent = 0;
  do {
    const page = await env.SUBS.list({ prefix: 'subs:', cursor });
    for (const k of page.keys) {
      const uid = k.name.slice(5);
      const entry = await getEntry(env, uid);
      if (entry.reminder) sent += await sendTo(env, [uid], payload, { fetchFn });
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return sent;
}

export default {
  fetch: (request, env) =>
    handle(request, env).catch((e) => {
      console.error(e);
      return json({ error: 'Something went wrong on the server.' }, 500);
    }),
  scheduled: (event, env, ctx) => ctx.waitUntil(evening(env)),
};
