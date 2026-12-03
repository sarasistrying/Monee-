// The "Please verify your email" card on Home. Disappears once the email is verified.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, TouchableOpacity, View } from 'react-native';
import { Text } from './ui';
import { C, styles } from './styles';
import { Envelope } from './icons';
import { friendlyVerifyError, sendVerifyEmail, useEmailVerified } from './verifyEmail';
import { showJavo } from './JavoPopup';

export default function VerifyBanner({ user }) {
  const { verified, check } = useEmailVerified(user);
  const [busy, setBusy] = useState(null); // 'send' | 'check' | null
  const [msg, setMsg] = useState(null); // { ok, text }
  const [wait, setWait] = useState(0); // seconds before "Resend" works again
  const timer = useRef(null);

  useEffect(() => () => clearInterval(timer.current), []);
  if (verified) return null;

  const startWait = () => {
    setWait(60);
    clearInterval(timer.current);
    timer.current = setInterval(() => setWait((w) => (w <= 1 ? (clearInterval(timer.current), 0) : w - 1)), 1000);
  };

  const resend = async () => {
    setBusy('send');
    setMsg(null);
    try {
      await sendVerifyEmail();
      setMsg({ ok: true, text: `Sent! Check ${user.email} (and the spam folder).` });
      startWait();
    } catch (e) {
      setMsg({ ok: false, text: friendlyVerifyError(e) });
    }
    setBusy(null);
  };

  const done = async () => {
    setBusy('check');
    setMsg(null);
    const ok = await check();
    setBusy(null);
    if (ok) {
      showJavo({ pose: 'thumbsup', effect: 'sparkles', title: 'Email verified!', message: 'Thanks! Your account is all set.', button: 'Nice' });
    } else {
      setMsg({ ok: false, text: 'Not verified yet. Click the link in the email first, then try again.' });
    }
  };

  return (
    <View style={[styles.card, styles.verifyCard]}>
      <View style={[styles.rowCenter, { alignItems: 'flex-start', gap: 12 }]}>
        <View style={[styles.iconTile, { backgroundColor: C.yellow }]}>
          <Envelope size={20} color={C.navy} weight="fill" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.text, { fontWeight: '700' }]}>Verify your email</Text>
          <Text style={[styles.muted, { marginTop: 2 }]}>
            We sent a link to <Text style={{ fontWeight: '700', color: C.text }}>{user.email}</Text>. Click it to confirm
            this email is yours, so you can always get back into your account.
          </Text>
        </View>
      </View>
      {msg && <Text style={[styles.muted, { marginTop: 8, color: msg.ok ? C.in : C.out }]}>{msg.text}</Text>}
      <View style={[styles.row, { flexWrap: 'nowrap', marginTop: 10 }]}>
        <TouchableOpacity style={[styles.smallBtn, { flex: 1, alignItems: 'center' }]} onPress={done} disabled={!!busy}>
          {busy === 'check' ? <ActivityIndicator color="#fff" /> : <Text style={styles.smallBtnText}>I’ve verified it</Text>}
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.smallBtn, styles.smallBtnAlt, { flex: 1, alignItems: 'center' }, wait > 0 && { opacity: 0.5 }]}
          onPress={resend}
          disabled={!!busy || wait > 0}
        >
          {busy === 'send' ? (
            <ActivityIndicator color={C.navy} />
          ) : (
            <Text style={[styles.smallBtnText, { color: C.navy }]}>{wait > 0 ? `Resend in ${wait}s` : 'Resend email'}</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}
