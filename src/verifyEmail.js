// "Verify your email"
//
// When someone signs up with email + password, Firebase sends them a link to confirm the address is theirs.
// Monee keeps showing a reminder on Home until they click it. (Google accounts are verified already.)
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { sendEmailVerification } from 'firebase/auth';
import { auth } from './firebase';

// Only email + password accounts need it
export const needsVerifying = (user) =>
  !!user && !user.emailVerified && user.providerData?.some((p) => p.providerId === 'password');

export async function sendVerifyEmail(user = auth?.currentUser) {
  if (!user) return;
  await sendEmailVerification(user);
}

// Turns Firebase's errors into normal sentences
export function friendlyVerifyError(e) {
  if (e?.code === 'auth/too-many-requests') return 'We just sent one. Wait a minute, then try again.';
  if (e?.code === 'auth/network-request-failed') return 'No internet connection. Try again in a moment.';
  return e?.message || 'Couldn’t send the email. Try again later.';
}

// Is this person's email verified? Checks again whenever they come back to the app
// (for example after clicking the link in their email app).
export function useEmailVerified(user) {
  const [verified, setVerified] = useState(!needsVerifying(user));

  const check = useCallback(async () => {
    const u = auth?.currentUser;
    if (!u || !needsVerifying(u)) {
      setVerified(true);
      return true;
    }
    try {
      await u.reload(); // asks Firebase for the newest info about this account
    } catch (e) {
      // offline: try again next time
    }
    const ok = !needsVerifying(auth.currentUser);
    setVerified(ok);
    if (ok) await auth.currentUser.getIdToken(true).catch(() => {}); // refresh the login so it knows too
    return ok;
  }, []);

  useEffect(() => {
    if (verified) return undefined;
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    // On the website, also check when you switch back to the tab
    const onFocus = () => check();
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('focus', onFocus);
    return () => {
      sub.remove();
      if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('focus', onFocus);
    };
  }, [verified, check]);

  return { verified, check };
}
