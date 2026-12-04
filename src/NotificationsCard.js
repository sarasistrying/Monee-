// Settings → Notifications: turn push notifications on/off for this browser, and the evening reminder.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Switch, TouchableOpacity, View } from 'react-native';
import { Text } from './ui';
import { C, styles } from './styles';
import { disablePush, enablePush, pushStatus, sendTestPush, setEveningReminder } from './push';

const WHY_NOT = {
  app: 'Notifications work on the Monee website for now. Open Monee in your browser to turn them on.',
  setup: 'Notifications aren’t set up yet (EXPO_PUBLIC_PUSH_URL and EXPO_PUBLIC_VAPID_PUBLIC_KEY are missing).',
  'ios-install':
    'On iPhone, notifications only work after you add Monee to your Home Screen: tap Share → “Add to Home Screen”, then open Monee from there.',
  browser: 'This browser can’t show notifications. Try Chrome, Edge or Firefox.',
};

export default function NotificationsCard() {
  const [status, setStatus] = useState(null); // { ok, on, reason }
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [reminder, setReminder] = useState(true);

  const refresh = () => pushStatus().then(setStatus).catch(() => setStatus({ ok: false, reason: 'browser' }));
  useEffect(() => {
    refresh();
  }, []);

  const turnOn = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await enablePush();
      setReminder(r.reminder !== false);
      setMsg({ ok: true, text: 'Notifications are on for this browser!' });
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    }
    await refresh();
    setBusy(false);
  };

  const turnOff = async () => {
    setBusy(true);
    setMsg(null);
    await disablePush();
    await refresh();
    setBusy(false);
  };

  const test = async () => {
    setMsg(null);
    try {
      const r = await sendTestPush();
      setMsg(
        r.sent > 0
          ? { ok: true, text: 'Sent! It should pop up in a few seconds (check the corner of your screen).' }
          : { ok: false, text: 'The server couldn’t reach this browser. Try turning notifications off and on again.' }
      );
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    }
  };

  const toggleReminder = async (v) => {
    setReminder(v);
    try {
      await setEveningReminder(v);
    } catch (e) {
      setReminder(!v);
      setMsg({ ok: false, text: e.message });
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Notifications</Text>
      <Text style={[styles.muted, { marginBottom: 6, lineHeight: 19 }]}>
        Get a notification when a friend invites you to a goal or adds money to it, when a goal is reached, when you go over
        today’s budget, when you hit a streak, and a reminder at 8 PM to log your spending.
      </Text>

      {!status ? (
        <ActivityIndicator color={C.teal} style={{ marginVertical: 10 }} />
      ) : !status.ok ? (
        <View style={styles.tip}>
          <Text style={styles.tipText}>{WHY_NOT[status.reason] || WHY_NOT.browser}</Text>
        </View>
      ) : status.on ? (
        <>
          <View style={[styles.spaceBetween, { marginTop: 6 }]}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.text, { fontWeight: '700' }]}>Evening reminder</Text>
              <Text style={styles.muted}>Every day at 8 PM</Text>
            </View>
            <Switch
              value={reminder}
              onValueChange={toggleReminder}
              trackColor={{ true: C.teal, false: C.border }}
              thumbColor="#fff"
            />
          </View>
          <TouchableOpacity style={[styles.button, styles.buttonYellow]} onPress={test} disabled={busy}>
            <Text style={[styles.buttonText, { color: C.navy }]}>Send a test notification</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.button, styles.buttonOutline]} onPress={turnOff} disabled={busy}>
            {busy ? <ActivityIndicator color={C.navy} /> : <Text style={[styles.buttonText, { color: C.navy }]}>Turn off notifications</Text>}
          </TouchableOpacity>
        </>
      ) : (
        <TouchableOpacity style={styles.button} onPress={turnOn} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Turn on notifications</Text>}
        </TouchableOpacity>
      )}
      {msg && <Text style={[styles.muted, { marginTop: 8, color: msg.ok ? C.in : C.out }]}>{msg.text}</Text>}
    </View>
  );
}
