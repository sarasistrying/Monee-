import React, { useEffect, useRef, useState } from 'react';
import { View, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { showAlert } from '../dialog';
import { LinearGradient } from 'expo-linear-gradient';
import { Text, TextInput } from '../ui';
import { C, GRADIENT, styles } from '../styles';
import { EXPENSE_CATS } from '../constants';
import { copyText, formatRp, newId, parseAmount } from '../utils';
import { ACCOUNT_KINDS, DEFAULT_ACCOUNTS, MAX_ACCOUNTS, PERIODS, budgetFor } from '../money';
import { friendlyAuthError } from './AuthScreen';
import { AccountIcon, CategoryIcon, CheckCircle, Copy, Export, FloppyDisk, Plus, PushPin, SignOut, X } from '../icons';
import { Chip } from '../components';
import Avatar from '../Avatar';
import Javo from '../Javo';
import { showJavo } from '../JavoPopup';
import { pickSmallImage } from '../images';
import { friendlyGoogleError, hasGoogle, hasPassword } from '../googleAuth';

// The setup tutorial: each step points at one part of this screen
const STEPS = [
  {
    key: 'accounts',
    javo: { pose: 'tada', effect: 'exclaim' },
    title: 'Name your accounts',
    text: 'Type the names of the e-money apps you use, like GoPay or OVO. Add a bank or cash too if you use them. Only the names, no account numbers needed.',
  },
  {
    key: 'budget',
    javo: { pose: 'money', effect: 'sparkles' },
    title: 'Give each one a budget',
    text: 'How much can you spend from each account? Pick per day, week or month, e.g. GoPay Rp 200.000 a week. Every expense takes from it, and Home shows what’s left.',
  },
  {
    key: 'main',
    javo: { pose: 'idea', effect: 'bulb' },
    title: 'Pick your main account',
    text: 'Tap the pin next to the account you use most. New entries use it first, but you can always pick another one.',
  },
];

// "= Rp 10.000 a day · Rp 70.000 a week · Rp 310.000 this month"
function budgetHint(a) {
  const amount = parseAmount(a.budget);
  if (!amount) return 'No budget: spending from it isn’t counted on Home.';
  const per = budgetFor({ budget: amount, period: a.period });
  const parts = [];
  if (a.period !== 'day') parts.push(`${formatRp(Math.round(per.day))} a day`);
  if (a.period !== 'week') parts.push(`${formatRp(Math.round(per.week))} a week`);
  if (a.period !== 'month') parts.push(`${formatRp(Math.round(per.month))} this month`);
  return `= ${parts.join(' · ')}`;
}

const NAME_HINTS = ['e.g. GoPay', 'e.g. OVO', 'e.g. DANA', 'e.g. BCA', 'e.g. ShopeePay'];

export default function SettingsScreen({
  data,
  user,
  actions,
  tutorial = false,
  onExport,
  onLogout,
  onDeleteAccount,
  onClose,
}) {
  // ---------- Edits are kept here and saved when you leave the screen ----------
  const [name, setName] = useState(data.profile.name || '');
  const [budgets, setBudgets] = useState(() => {
    const b = {};
    EXPENSE_CATS.forEach((c) => (b[c.key] = data.budgets[c.key] ? String(data.budgets[c.key]) : ''));
    return b;
  });

  // Accounts. A brand-new user gets two empty e-money slots + Cash to fill in.
  const neverSetUp = !data.onboarded && data.accounts.length === 1 && data.accounts[0].id === DEFAULT_ACCOUNTS[0].id;
  const [accounts, setAccounts] = useState(() =>
    neverSetUp
      ? [
          { id: newId(), name: '', kind: 'ewallet', budget: '', period: 'week' },
          { id: newId(), name: '', kind: 'ewallet', budget: '', period: 'week' },
          { ...DEFAULT_ACCOUNTS[0], budget: '', period: 'day' },
        ]
      : data.accounts.map((a) => ({ ...a, budget: a.budget ? String(a.budget) : '' }))
  );
  const [mainId, setMainId] = useState(() => (neverSetUp ? null : data.mainAccountId));

  const [step, setStep] = useState(tutorial ? 0 : -1);
  const [stepError, setStepError] = useState('');

  const [showDelete, setShowDelete] = useState(false);
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // ---------- Scrolling to the right part during the tutorial ----------
  const scrollRef = useRef(null);
  const sectionY = useRef({});
  const remember = (key) => (e) => (sectionY.current[key] = e.nativeEvent.layout.y);
  useEffect(() => {
    if (step < 0) return;
    const key = 'accounts'; // every step is about the accounts card
    const y = sectionY.current[key];
    if (y != null) scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
  }, [step]);

  // ---------- Saving ----------
  // Reads the accounts from latest.current (not from `accounts` directly): when you leave this screen,
  // the "save on leave" code runs with the variables from when the screen first opened, and the old list
  // would overwrite the accounts you just added. latest.current is always the newest list.
  const cleanAccounts = () => {
    const list = latest.current.accounts
      .map((a) => ({ id: a.id, name: a.name.trim(), kind: a.kind, budget: parseAmount(a.budget), period: a.period || 'month' }))
      .filter((a) => a.name);
    return list.length ? list : DEFAULT_ACCOUNTS.map((a) => ({ ...a, budget: 0, period: 'month' }));
  };

  const latest = useRef();
  latest.current = { name, budgets, accounts, mainId };
  // Always compare with the newest data from the database (not the data from when this screen opened)
  const dataRef = useRef(data);
  dataRef.current = data;
  const skipSave = useRef(false);

  // Works out what would be saved, and whether anything is different from what's saved now
  const pending = () => {
    const d = dataRef.current;
    const { name: n, budgets: b } = latest.current;
    // monthlyBudget was the old single budget; budgets now live on each account, so it's cleared
    const profile = { name: n.trim(), monthlyBudget: 0 };
    const nums = {};
    Object.entries(b).forEach(([k, v]) => (nums[k] = parseAmount(v)));
    const accs = cleanAccounts();
    const main = accs.some((a) => a.id === latest.current.mainId) ? latest.current.mainId : accs[0].id;
    const changed =
      profile.name !== (d.profile.name || '') ||
      EXPENSE_CATS.some((c) => nums[c.key] !== (d.budgets[c.key] || 0)) ||
      JSON.stringify(accs) !== JSON.stringify(d.accounts) ||
      main !== d.mainAccountId;
    return { changed, fields: { profile, budgets: nums, accounts: accs, mainAccountId: main } };
  };

  const saveNow = (extra = {}) => {
    const { changed, fields } = pending();
    return changed || Object.keys(extra).length > 0
      ? actions.saveSettings({ ...fields, ...extra })
      : Promise.resolve();
  };

  // The Save button (also, anything unsaved is still saved when you leave this screen)
  const dirty = pending().changed;
  const [saved, setSaved] = useState(false);
  const saveTimer = useRef(null);
  const pressSave = () => {
    saveNow(); // shows up straight away; Firestore uploads it in the background (even after you go offline)
    setSaved(true);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => setSaved(false), 1800);
  };
  useEffect(() => () => clearTimeout(saveTimer.current), []);

  useEffect(
    () => () => {
      if (!skipSave.current) saveNow();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // ---------- Account editing ----------
  const usage = (id) =>
    data.transactions.filter((t) => t.accountId === id).length + data.goals.filter((g) => g.accountId === id).length;

  const updateAccount = (id, field, value) =>
    setAccounts((list) => list.map((a) => (a.id === id ? { ...a, [field]: value } : a)));

  const removeAccount = (acc) => {
    const used = usage(acc.id);
    if (used > 0) {
      showAlert(
        `Can’t remove ${acc.name || 'this account'} yet`,
        `It still has ${used} entr${used === 1 ? 'y' : 'ies'} or goals in it. Move them to another account first (tap an entry to edit it), then try again.`
      );
      return;
    }
    if (accounts.length <= 1) {
      showAlert('You need at least one account');
      return;
    }
    setAccounts((list) => list.filter((a) => a.id !== acc.id));
    if (mainId === acc.id) setMainId(null);
  };

  const addAccount = () => {
    if (accounts.length >= MAX_ACCOUNTS) return;
    setAccounts((list) => [...list, { id: newId(), name: '', kind: 'ewallet', budget: '', period: 'week' }]);
  };

  // ---------- Tutorial buttons ----------
  const next = () => {
    setStepError('');
    if (STEPS[step].key === 'accounts' && !accounts.some((a) => a.name.trim())) {
      setStepError('Give at least one account a name.');
      return;
    }
    if (STEPS[step].key === 'budget' && !accounts.some((a) => a.name.trim() && parseAmount(a.budget) > 0)) {
      setStepError('Give at least one account a budget, so Home can show what’s left to spend.');
      return;
    }
    if (STEPS[step].key === 'main') {
      const named = accounts.filter((a) => a.name.trim());
      if (!named.some((a) => a.id === mainId)) setMainId(named[0]?.id || null);
    }
    if (step < STEPS.length - 1) setStep(step + 1);
    else finish();
  };

  const finish = async () => {
    skipSave.current = true;
    saveNow({ onboarded: true });
    onClose();
    showJavo({
      pose: 'celebrate',
      effect: 'sparkles',
      title: 'You’re all set!',
      message: 'Add what you spend, or snap a receipt and I’ll read it for you. Let’s save some money together!',
      button: 'Let’s go!',
    });
  };

  const skipTutorial = () =>
    showAlert('Skip setup?', 'You can set up your accounts and budget here in Settings any time.', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Skip', onPress: finish },
    ]);

  // ---------- Account settings (log out / delete) ----------
  const logout = async () => {
    await Promise.race([saveNow(), new Promise((r) => setTimeout(r, 3000))]);
    skipSave.current = true;
    onLogout();
  };

  const confirmLogout = () =>
    showAlert('Log out?', 'Your data stays safe in your account. Log in again any time.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: logout },
    ]);

  const confirmWipe = () =>
    showAlert(
      'Delete all entries and goals?',
      'Your settings and accounts stay, but every entry and goal is erased. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete everything',
          style: 'destructive',
          onPress: () => {
            saveNow();
            skipSave.current = true;
            actions.wipeEntries();
            onClose();
          },
        },
      ]
    );

  // Google-only accounts confirm by picking their Google account again instead of typing a password
  const usesPassword = hasPassword(user);

  const deleteAccount = async () => {
    if (usesPassword && !password) return setDeleteError('Type your password to confirm.');
    setDeleting(true);
    setDeleteError('');
    try {
      skipSave.current = true;
      await onDeleteAccount(usesPassword ? password : null);
    } catch (e) {
      skipSave.current = false;
      setDeleteError(usesPassword ? friendlyAuthError(e) : friendlyGoogleError(e) || 'You closed the Google window. Try again to confirm.');
      setDeleting(false);
    }
  };

  const inTutorial = step >= 0;
  const focus = inTutorial ? STEPS[step].key : null;

  return (
    <View style={{ flex: 1 }}>
      {/* ---------- Tutorial guide (stays at the top while you scroll) ---------- */}
      {inTutorial && (
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.guide}>
            <View style={styles.spaceBetween}>
              <Text style={styles.guideStep}>
                STEP {step + 1} OF {STEPS.length}
              </Text>
              <TouchableOpacity onPress={skipTutorial}>
                <Text style={{ color: C.sky, fontSize: 13 }}>Skip</Text>
              </TouchableOpacity>
            </View>
            {/* Javo explains each step */}
            <View style={[styles.rowCenter, { alignItems: 'flex-start', gap: 12, marginTop: 6 }]}>
              <Javo pose={STEPS[step].javo.pose} effect={STEPS[step].javo.effect} size={88} />
              <View style={{ flex: 1 }}>
                <Text style={styles.guideTitle}>{STEPS[step].title}</Text>
                <Text style={styles.guideText}>{STEPS[step].text}</Text>
              </View>
            </View>
            {!!stepError && <Text style={[styles.guideText, { color: '#FFB3AE' }]}>{stepError}</Text>}
            <View style={[styles.row, { flexWrap: 'nowrap' }]}>
              {step > 0 && (
                <TouchableOpacity
                  style={[styles.guideBtn, { flex: 1, backgroundColor: 'rgba(255,255,255,0.2)' }]}
                  onPress={() => setStep(step - 1)}
                >
                  <Text style={[styles.guideBtnText, { color: '#fff' }]}>Back</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={[styles.guideBtn, { flex: 2 }]} onPress={next}>
                <Text style={styles.guideBtnText}>{step === STEPS.length - 1 ? 'Finish' : 'Next'}</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      )}

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.screen, !inTutorial && { paddingBottom: 110 }]}
        keyboardShouldPersistTaps="handled"
      >
        {!inTutorial && (
          <View style={styles.spaceBetween}>
            <Text style={styles.title}>Settings</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.link}>{dirty ? 'Save & close' : 'Done'}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ---------- Accounts ---------- */}
        <View
          onLayout={remember('accounts')}
          style={[styles.card, focus && styles.highlight]}
        >
          <Text style={styles.cardTitle}>Your accounts</Text>
          <Text style={[styles.muted, { marginBottom: 4 }]}>
            Where your money is kept, and how much you can spend from each. The pinned one is your main account.
          </Text>

          {accounts.map((a, i) => {
            const isMain = a.id === mainId;
            return (
              <View key={a.id} style={styles.accountEditRow}>
                <View style={styles.rowCenter}>
                  <View style={[styles.iconTile, { backgroundColor: C.skySoft }]}>
                    <AccountIcon kind={a.kind} size={20} />
                  </View>
                  <TextInput
                    style={[styles.input, { flex: 1, marginBottom: 0, paddingVertical: 10 }]}
                    placeholder={a.kind === 'cash' ? 'Cash' : NAME_HINTS[i % NAME_HINTS.length]}
                    placeholderTextColor={C.muted}
                    value={a.name}
                    onChangeText={(v) => updateAccount(a.id, 'name', v)}
                    maxLength={20}
                  />
                  <TouchableOpacity
                    onPress={() => setMainId(a.id)}
                    style={{ padding: 6 }}
                    accessibilityLabel={`Make ${a.name || 'this'} the main account`}
                  >
                    <PushPin size={22} color={isMain ? C.teal : C.border} weight={isMain ? 'fill' : 'regular'} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => removeAccount(a)} style={{ padding: 6 }} accessibilityLabel="Remove">
                    <X size={18} color={C.muted} />
                  </TouchableOpacity>
                </View>
                <View style={[styles.wrap, { marginLeft: 48 }]}>
                  {ACCOUNT_KINDS.map((k) => (
                    <Chip
                      key={k.key}
                      label={k.label}
                      active={a.kind === k.key}
                      onPress={() => updateAccount(a.id, 'kind', k.key)}
                      style={{ paddingVertical: 5, paddingHorizontal: 10 }}
                    />
                  ))}
                </View>

                {/* Budget: amount + per day / week / month */}
                <View style={[styles.budgetBox, focus === 'budget' && { backgroundColor: C.yellowSoft }]}>
                  <Text style={[styles.muted, { fontWeight: '700', color: C.navy }]}>Budget</Text>
                  <View style={[styles.rowCenter, { flexWrap: 'wrap' }]}>
                    <TextInput
                      style={[styles.input, styles.budgetAmount]}
                      placeholder="Rp 0"
                      placeholderTextColor={C.muted}
                      keyboardType="number-pad"
                      value={a.budget}
                      onChangeText={(v) => updateAccount(a.id, 'budget', v)}
                    />
                    <Text style={styles.muted}>per</Text>
                    {PERIODS.map((p) => (
                      <Chip
                        key={p.key}
                        label={p.label}
                        active={a.period === p.key}
                        onPress={() => updateAccount(a.id, 'period', p.key)}
                        style={{ paddingVertical: 5, paddingHorizontal: 10 }}
                      />
                    ))}
                  </View>
                  <Text style={[styles.muted, { fontSize: 12 }]}>{budgetHint(a)}</Text>
                </View>
              </View>
            );
          })}

          {accounts.length < MAX_ACCOUNTS && (
            <TouchableOpacity onPress={addAccount} style={[styles.rowCenter, { paddingTop: 12 }]}>
              <Plus size={16} color={C.teal} weight="bold" />
              <Text style={styles.link}>Add account</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* ---------- You ---------- */}
        <View onLayout={remember('you')} style={styles.card}>
          <Text style={styles.cardTitle}>You</Text>

          <View style={[styles.rowCenter, { gap: 14, marginTop: 6 }]}>
            <Avatar name={name} photo={data.profile.photo} size={60} />
            <View style={{ gap: 6 }}>
              <TouchableOpacity
                onPress={async () => {
                  const img = await pickSmallImage({ aspect: [1, 1], width: 320 });
                  if (img) actions.setProfilePhoto(img);
                }}
              >
                <Text style={styles.link}>{data.profile.photo ? 'Change photo' : 'Add a profile photo'}</Text>
              </TouchableOpacity>
              {!!data.profile.photo && (
                <TouchableOpacity onPress={() => actions.setProfilePhoto(null)}>
                  <Text style={[styles.link, { color: C.muted, fontSize: 13 }]}>Remove photo</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {!!data.moneeId && (
            <>
              <Text style={styles.label}>Your Monee ID</Text>
              <TouchableOpacity
                style={[styles.idRow, { backgroundColor: C.skySoft, marginBottom: 0 }]}
                onPress={() => copyText(data.moneeId, 'Your Monee ID')}
              >
                <Text style={styles.idCode}>{data.moneeId}</Text>
                <Copy size={16} color={C.teal} weight="bold" />
              </TouchableOpacity>
              <Text style={[styles.muted, { marginTop: 4 }]}>Friends type this to invite you to a shared goal.</Text>
            </>
          )}

          <Text style={styles.label}>Your name</Text>
          <TextInput
            style={styles.input}
            placeholder="What should Monee call you?"
            placeholderTextColor={C.muted}
            value={name}
            onChangeText={setName}
          />
        </View>

        {/* Everything below is hidden during the tutorial to keep it simple */}
        {!inTutorial && (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Category budgets</Text>
              <Text style={[styles.muted, { marginBottom: 8 }]}>
                Optional. Monee warns you when you reach 80% of a category’s budget.
              </Text>
              {EXPENSE_CATS.map((c) => (
                <View key={c.key} style={styles.budgetRow}>
                  <View style={[styles.rowCenter, { flex: 1 }]}>
                    <CategoryIcon name={c.key} size={18} />
                    <Text style={styles.text}>{c.key}</Text>
                  </View>
                  <TextInput
                    style={[styles.input, styles.budgetInput]}
                    placeholder="No limit"
                    placeholderTextColor={C.muted}
                    keyboardType="number-pad"
                    value={budgets[c.key]}
                    onChangeText={(v) => setBudgets((b) => ({ ...b, [c.key]: v }))}
                  />
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Spreadsheet export</Text>
              <Text style={[styles.muted, { marginBottom: 4 }]}>
                A designed spreadsheet with your insights and every entry. Open it in Google Sheets or Excel.
              </Text>
              <TouchableOpacity style={styles.button} onPress={onExport}>
                <View style={styles.btnContent}>
                  <Export size={18} color="#fff" weight="bold" />
                  <Text style={styles.buttonText}>Export to spreadsheet</Text>
                </View>
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Login</Text>
              <Text style={styles.muted}>Logged in as</Text>
              <Text style={styles.text}>{user.email}</Text>
              {hasGoogle(user) && (
                <Text style={[styles.muted, { marginTop: 2 }]}>
                  {usesPassword ? 'With Google or your password' : 'With your Google account'}
                </Text>
              )}
              <Text style={[styles.muted, { marginTop: 8 }]}>
                Your entries and goals are saved online, so they show up on any phone you log in on.
              </Text>
              <TouchableOpacity style={[styles.button, styles.buttonOutline]} onPress={confirmLogout}>
                <View style={styles.btnContent}>
                  <SignOut size={18} color={C.navy} weight="bold" />
                  <Text style={[styles.buttonText, { color: C.navy }]}>Log out</Text>
                </View>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={[styles.button, styles.buttonDanger, { marginTop: 0 }]} onPress={confirmWipe}>
              <Text style={[styles.buttonText, { color: C.out }]}>Delete all entries and goals</Text>
            </TouchableOpacity>

            {!showDelete ? (
              <TouchableOpacity onPress={() => setShowDelete(true)} style={{ alignSelf: 'center', marginTop: 18 }}>
                <Text style={[styles.link, { color: C.out }]}>Delete my Monee account</Text>
              </TouchableOpacity>
            ) : (
              <View style={[styles.card, styles.warning, { marginTop: 12 }]}>
                <Text style={styles.cardTitle}>Delete your Monee account?</Text>
                <Text style={styles.text}>
                  {usesPassword
                    ? 'This erases your login and everything in it, for good. Type your password to confirm.'
                    : 'This erases your login and everything in it, for good. Pick your Google account again to confirm.'}
                </Text>
                {usesPassword && (
                  <TextInput
                    style={[styles.input, { marginTop: 10 }]}
                    placeholder="Your password"
                    placeholderTextColor={C.muted}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    autoCapitalize="none"
                  />
                )}
                {!!deleteError && <Text style={styles.errorText}>{deleteError}</Text>}
                <TouchableOpacity
                  style={[styles.button, { backgroundColor: C.out }, deleting && { opacity: 0.7 }]}
                  onPress={deleteAccount}
                  disabled={deleting}
                >
                  {deleting ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.buttonText}>
                      {usesPassword ? 'Delete my account forever' : 'Confirm with Google and delete'}
                    </Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setShowDelete(false);
                    setPassword('');
                    setDeleteError('');
                  }}
                  style={{ alignSelf: 'center', marginTop: 12 }}
                >
                  <Text style={styles.link}>Cancel</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Shows up as soon as you change something */}
      {!inTutorial && dirty && (
        <View style={styles.saveBar}>
          <Text style={styles.saveBarText}>You have unsaved changes</Text>
          <TouchableOpacity style={styles.saveBarBtn} onPress={pressSave} accessibilityLabel="Save changes">
            <FloppyDisk size={18} color={C.navy} weight="bold" />
            <Text style={styles.saveBarBtnText}>Save</Text>
          </TouchableOpacity>
        </View>
      )}
      {!inTutorial && saved && !dirty && (
        <View style={styles.savedPill}>
          <CheckCircle size={18} color="#fff" weight="fill" />
          <Text style={{ color: '#fff', fontWeight: '700' }}>Saved!</Text>
        </View>
      )}
    </View>
  );
}
