// Monee: the main file. It decides which screen to show.
// The screens and helpers live in the src/ folder.
import React, { useEffect, useRef, useState } from 'react';
import { View, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator, BackHandler } from 'react-native';
import { showAlert } from './src/dialog';
import { Text } from './src/ui';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { onAuthStateChanged, signOut } from 'firebase/auth';

import { auth, firebaseReady } from './src/firebase';
import { useMoneeData, deleteAccountAndData, getLegacyData, importLegacyData, skipLegacyData } from './src/data';
import { C, styles } from './src/styles';
import { TabBar } from './src/components';
import { exportSpreadsheet } from './src/exportSheet';

import AuthScreen from './src/screens/AuthScreen';
import HomeScreen from './src/screens/HomeScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import AddScreen from './src/screens/AddScreen';
import EditScreen from './src/screens/EditScreen';
import GoalsScreen from './src/screens/GoalsScreen';
import InsightsScreen from './src/screens/InsightsScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import WelcomeModal from './src/WelcomeModal';
import Javo from './src/Javo';
import { DialogHost } from './src/dialog';
import { JavoHost, showJavo } from './src/JavoPopup';
import { todayAllowance } from './src/money';
import { formatRp } from './src/utils';
import { googleSignOut, reauthWithGoogle } from './src/googleAuth';
import { ensureMoneeId } from './src/moneeId';
import { notifyMe, refreshPush } from './src/push';
import { initSounds, playSound } from './src/sounds';

export default function App() {
  // Load Monee's fonts before showing anything
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
  });

  if (!fontsLoaded && !fontError) {
    return (
      <View style={[styles.center, { backgroundColor: C.navy }]}>
        <ActivityIndicator color={C.yellow} size="large" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[styles.safe, Platform.OS === 'web' && styles.webPage]} edges={['top']}>
        <StatusBar style="light" />
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {/* On a computer screen, keep Monee phone-width in the middle */}
          <View style={Platform.OS === 'web' ? styles.webFrame : { flex: 1 }}>
            <Root />
          </View>
        </KeyboardAvoidingView>
        <DialogHost />
        <JavoHost />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

/* ---------- Logged in or not? ---------- */
function Root() {
  const [user, setUser] = useState(undefined); // undefined = still checking

  useEffect(() => {
    if (!auth) return undefined;
    return onAuthStateChanged(auth, (u) => setUser(u || null));
  }, []);

  if (!firebaseReady) {
    return (
      <Message
        title="Firebase isn’t set up yet"
        text={'Monee couldn’t find your Firebase settings.\n\nCheck that your .env file has all the EXPO_PUBLIC_FIREBASE_... lines, then restart with:\nnpx expo start -c'}
      />
    );
  }
  if (user === undefined) return <Loading text="Opening Monee…" />;
  if (!user) return <AuthScreen />;
  return <MainApp key={user.uid} user={user} />; // key: a fresh app for each account
}

function Loading({ text }) {
  return (
    <View style={[styles.center, { backgroundColor: C.navy }]}>
      <Javo pose="banana" effect="hearts" size={130} />
      <Text style={{ color: C.sky, marginTop: 16 }}>{text}</Text>
    </View>
  );
}

function Message({ title, text, action }) {
  return (
    <View style={[styles.center, { backgroundColor: C.bg }]}>
      <Text style={[styles.title, { textAlign: 'center' }]}>{title}</Text>
      <Text style={[styles.text, { textAlign: 'center' }]}>{text}</Text>
      {action}
    </View>
  );
}

/* ---------- The app itself, for one logged-in person ---------- */
function MainApp({ user }) {
  const { data, syncing, error, actions } = useMoneeData(user.uid);
  const [tab, setTab] = useState('home');
  const [addMode, setAddMode] = useState('manual');
  const [overlay, setOverlay] = useState(null); // { type: 'edit', tx } or { type: 'settings' }

  // Offer to move entries from the old phone-only version into this account (asked once)
  const askedLegacy = useRef(false);
  useEffect(() => {
    if (!data || syncing || askedLegacy.current) return;
    askedLegacy.current = true;
    getLegacyData(user.uid).then((legacy) => {
      if (!legacy) return;
      const count = `${legacy.transactions.length} entries and ${legacy.goals.length} goals`;
      showAlert(
        'Move your old data?',
        `This phone has ${count} from before you had an account. Move them into this account?`,
        [
          { text: 'Not now', style: 'cancel', onPress: () => skipLegacyData(user.uid) },
          {
            text: 'Move them',
            onPress: () =>
              importLegacyData(user.uid, legacy, data.profile)
                .then(() => showAlert('Done!', `Moved ${count} into your account.`))
                .catch((e) => showAlert('Couldn’t move the data', `${e.message}\n\nTry again next time you open the app.`)),
          },
        ]
      );
    });
  }, [data, syncing, user.uid]);

  // Android's back button closes Settings / Edit (which also saves Settings) instead of closing the app
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (overlay) {
        setOverlay(null);
        return true;
      }
      if (tab !== 'home') {
        setTab('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [overlay, tab]);

  // Keep this browser's notification address up to date (if notifications are on)
  useEffect(() => {
    refreshPush();
    initSounds();
  }, []);

  // Everyone gets a short Monee ID, so friends can invite them to shared goals (see src/moneeId.js)
  const myName = data?.profile.name || user.displayName || '';
  const hasData = !!data && !syncing;
  const makingId = useRef(false);
  useEffect(() => {
    if (!hasData || (!data.moneeId && makingId.current)) return;
    if (!data.moneeId) makingId.current = true; // only make one, even if this runs twice
    ensureMoneeId(user.uid, data.moneeId, myName)
      .catch((e) => {
        makingId.current = false;
        console.warn('Monee ID:', e.code, e.message);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasData, data?.moneeId, myName, user.uid]);

  // First time here? Show the welcome popup, which leads into the setup tutorial in Settings
  const [welcomeDone, setWelcomeDone] = useState(false);
  const showWelcome = !!data && !syncing && !data.onboarded && !welcomeDone && !overlay;

  if (!data) {
    if (error) {
      return (
        <Message
          title="Couldn’t load your data"
          text={`${error.message}\n\nCheck your internet connection. If it keeps happening, check the Firestore security rules.`}
          action={
            <TouchableOpacity style={[styles.button, { paddingHorizontal: 24 }]} onPress={() => signOut(auth)}>
              <Text style={styles.buttonText}>Log out</Text>
            </TouchableOpacity>
          }
        />
      );
    }
    return <Loading text="Loading your money…" />;
  }

  const confirmDeleteTx = (id) =>
    showAlert('Delete this entry?', 'This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          actions.deleteTx(id);
          setOverlay(null);
        },
      },
    ]);

  const goTab = (t, mode) => {
    if (mode) setAddMode(mode);
    setTab(t);
  };
  const openEdit = (tx) =>
    tx.type === 'saving'
      ? showAlert('Saved for a goal', `This was ${tx.amount < 0 ? 'taken out of' : 'put into'} “${tx.note}”. Change it from the Goals page.`)
      : setOverlay({ type: 'edit', tx });

  // Saves an entry. If it pushes today's spending over the daily amount, Javo gives a heads-up.
  const saveEntry = (t) => {
    const before = todayAllowance(data);
    const others = data.transactions.filter((x) => x.id !== t.id);
    const after = todayAllowance({ ...data, transactions: [t, ...others] });
    actions.saveTx(t);
    const wentOver = (t.type === 'expense' || t.type === 'saving') && t.amount > 0 && before.left >= 0 && after.left < 0 && after.allowance > 0;
    if (!wentOver) playSound('coin'); // 🪙 (going over plays Javo's "uh-oh" instead)
    if (wentOver) {
      notifyMe('Over today’s budget', `You’re ${formatRp(-after.left)} over today’s ${formatRp(after.allowance)}.`, { tag: 'over-budget' });
      showJavo({
        pose: 'nervous',
        effect: 'exclaim',
        title: 'Whoa, over today’s amount!',
        message: `That’s ${formatRp(-after.left)} more than today’s ${formatRp(after.allowance)}. No worries, tomorrow’s amount just gets a little smaller.`,
        button: 'Got it',
      });
    }
  };

  let content;
  if (overlay?.type === 'edit') {
    content = (
      <EditScreen
        tx={overlay.tx}
        accounts={data.accounts}
        mainAccountId={data.mainAccountId}
        onClose={() => setOverlay(null)}
        onSave={(t) => {
          saveEntry(t);
          setOverlay(null);
        }}
        onDelete={() => confirmDeleteTx(overlay.tx.id)}
      />
    );
  } else if (overlay?.type === 'settings') {
    content = (
      <SettingsScreen
        data={data}
        user={user}
        actions={actions}
        tutorial={!!overlay.tutorial}
        onExport={() => exportSpreadsheet(data, myName)}
        onLogout={() => googleSignOut(user).finally(() => signOut(auth))}
        onDeleteAccount={(password) => deleteAccountAndData(user, { password, reauthWithGoogle })}
        onClose={() => setOverlay(null)}
      />
    );
  } else if (tab === 'home') {
    content = (
      <HomeScreen
        data={data}
        user={user}
        displayName={data.profile.name || user.displayName || ''}
        syncing={syncing}
        onEdit={openEdit}
        onSettings={() => setOverlay({ type: 'settings' })}
        onPinAccount={actions.setMainAccount}
        onUpdateAccount={(acc) =>
          // Save just this account's new budget (and retire the old single monthly budget from older versions)
          actions.saveSettings({
            accounts: data.accounts.map((a) => (a.id === acc.id ? { ...a, budget: acc.budget, period: acc.period } : a)),
            profile: { monthlyBudget: 0 },
          })
        }
        goTab={goTab}
      />
    );
  } else if (tab === 'history') {
    content = <HistoryScreen transactions={data.transactions} accounts={data.accounts} onEdit={openEdit} />;
  } else if (tab === 'add') {
    content = (
      <AddScreen
        mode={addMode}
        setMode={setAddMode}
        accounts={data.accounts}
        mainAccountId={data.mainAccountId}
        onSave={(t) => {
          saveEntry(t);
          setTab('home');
        }}
      />
    );
  } else if (tab === 'goals') {
    content = <GoalsScreen data={data} actions={actions} myName={myName} recordSaving={saveEntry} />;
  } else {
    content = <InsightsScreen data={data} />;
  }

  return (
    <View style={styles.body}>
      <View style={{ flex: 1 }}>{content}</View>
      {!overlay && <TabBar tab={tab} setTab={setTab} />}
      <WelcomeModal
        visible={showWelcome}
        name={data.profile.name || user.displayName || ''}
        onStart={() => {
          setWelcomeDone(true);
          setOverlay({ type: 'settings', tutorial: true });
        }}
      />
    </View>
  );
}
