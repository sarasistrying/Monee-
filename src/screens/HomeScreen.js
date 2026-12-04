import React, { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { View, TouchableOpacity, ScrollView } from 'react-native';
import { showAlert } from '../dialog';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '../ui';
import { C, GRADIENT, styles } from '../styles';
import { SectionTitle, TxRow } from '../components';
import { EXPENSE_CATS, FULL_MONTHS } from '../constants';
import { formatRp, formatShort, inMonth, isoDay } from '../utils';
import { budgetToday, dailyStreak, kindLabel, periodInfo, sharedTotal } from '../money';
import { AccountIcon, CategoryIcon, CloudArrowUp, Fire, PencilSimple, Plus, PushPin, Receipt, Warning } from '../icons';
import Avatar from '../Avatar';
import Javo from '../Javo';
import BudgetSheet from '../BudgetSheet';
import VerifyBanner from '../VerifyBanner';
import { showJavo } from '../JavoPopup';
import { notifyMe } from '../push';
import { playSound } from '../sounds';
import { STREAK_MILESTONES, javoSays } from '../tips';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Each account card gets its own mix of your colours
const CARD_GRADIENTS = [
  [C.teal, C.sky],
  [C.navy, C.teal],
  ['#2B4A86', '#5E9CBA'],
  ['#2F6F86', '#1E3260'],
  ['#3A7F99', '#9CC7DD'],
];

export default function HomeScreen({ data, user, displayName, syncing, onEdit, onSettings, onPinAccount, onUpdateAccount, goTab }) {
  // The account whose budget pop-up is open (tap a card to change its budget)
  const [editing, setEditing] = useState(null);
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const todayKey = isoDay(now); // makes the numbers refresh when the day changes

  const main = data.accounts.find((a) => a.id === data.mainAccountId) || data.accounts[0];

  // This month's spending per category (for the budget warnings)
  const catSpent = useMemo(() => {
    const out = {};
    for (const t of data.transactions) {
      if (t.type === 'expense' && inMonth(t.date, y, m)) out[t.category] = (out[t.category] || 0) + t.amount;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, todayKey]);

  // ----- The budget: today, this week, this month (all accounts with a budget added up) -----
  // see budgetToday in money.js for how it's worked out
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const b = useMemo(() => budgetToday(data), [data, todayKey]);
  const allowance = b.allowance;
  const leftToday = b.leftToday;
  const over = leftToday < 0;
  const pctUsed = allowance ? Math.min(100, (b.spentToday / allowance) * 100) : 100;
  const s = { spentTodayMain: b.spentToday, catSpent };

  let caption;
  if (!b.hasBudget) caption = 'Give your accounts a budget in Settings to see what’s left to spend.';
  else if (over) caption = 'Over today’s amount. The next days get a little less, so it evens out.';
  else caption = `Spent ${formatRp(b.spentToday)} of ${formatRp(allowance)} today`;
  const leftText = (n) => (n < 0 ? `over by ${formatRp(-n)}` : `${formatRp(n)} left`);

  // Days in a row you stayed within the daily amount (see dailyStreak in money.js)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const streak = useMemo(() => dailyStreak(data), [data, todayKey]);
  const showStreak = () =>
    showAlert(
      streak.current > 0 ? `${streak.current}-day streak!` : 'Start a streak',
      `A day counts when you spend no more than that day’s budget (all your accounts together). Days with no spending count too, but going over starts it again from 0.\n\nYour best: ${streak.best} ${streak.best === 1 ? 'day' : 'days'}.`
    );

  // ----- What Javo says (tap him for another tip) -----
  const [tipTap, setTipTap] = useState(0);
  const closestGoal = useMemo(() => {
    const all = [
      ...data.goals.map((g) => ({ name: g.name, saved: g.saved, target: g.target })),
      ...(data.sharedGoals || []).map((g) => ({ name: g.name, saved: sharedTotal(g), target: g.target })),
    ].filter((g) => g.target > 0 && g.saved < g.target);
    if (!all.length) return null;
    const best = all.sort((a, b) => b.saved / b.target - a.saved / a.target)[0];
    return { name: best.name, pct: (best.saved / best.target) * 100, leftText: formatRp(best.target - best.saved) };
  }, [data.goals, data.sharedGoals]);
  const javo = javoSays(
    {
      leftToday,
      allowance,
      spentToday: s.spentTodayMain,
      streak: streak.current,
      entries: data.transactions.length,
      closestGoal,
      mainName: main.name,
      hasBudget: b.hasBudget,
    },
    tipTap
  );

  // ----- Celebrate streak milestones (3, 7, 14, 30… days), once each -----
  useEffect(() => {
    const n = streak.current;
    if (!STREAK_MILESTONES.includes(n)) return;
    const key = `monee-streak-party-${data.uid}`;
    const mark = `${n}-${todayKey}`;
    AsyncStorage.getItem(key)
      .then((done) => {
        if (done === mark) return;
        AsyncStorage.setItem(key, mark).catch(() => {});
        notifyMe(`${n}-day streak! 🔥`, `You stayed within your budget ${n} days in a row. Keep going!`, { tag: 'streak' });
        showJavo({
          pose: 'celebrate',
          effect: 'sparkles',
          title: `${n}-day streak! 🔥`,
          message: `You stayed within your daily amount ${n} days in a row. That’s how saving becomes a habit!`,
          button: 'Let’s keep going',
        });
      })
      .catch(() => {});
  }, [streak.current, todayKey, data.uid]);

  const warnings = EXPENSE_CATS.filter(
    (c) => data.budgets[c.key] > 0 && (s.catSpent[c.key] || 0) >= 0.8 * data.budgets[c.key]
  );
  const recent = data.transactions.slice(0, 6);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
      {/* ---------- Header with today's amount ---------- */}
      <LinearGradient
        colors={GRADIENT}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.homeHero, { paddingBottom: 64 }]}
      >
        <View style={styles.heroTop}>
          {/* Tap your picture to open Settings */}
          <TouchableOpacity
            onPress={onSettings}
            style={[styles.rowCenter, { gap: 12, flex: 1 }]}
            accessibilityLabel="Profile and settings"
          >
            <Avatar name={displayName} photo={data.profile.photo} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={styles.heroName} numberOfLines={1}>
                {displayName ? `Hi, ${displayName}` : 'Hi there'}
              </Text>
              <Text style={styles.heroDate}>
                {WEEKDAYS[now.getDay()]}, {now.getDate()} {FULL_MONTHS[m]}
              </Text>
            </View>
          </TouchableOpacity>
          {syncing && <CloudArrowUp size={20} color={C.sky} />}
          <TouchableOpacity
            onPress={showStreak}
            style={[styles.streakPill, streak.current === 0 && { opacity: 0.75 }]}
            accessibilityLabel={`Streak: ${streak.current} days`}
          >
            <Fire size={18} color={streak.current > 0 ? '#FFB547' : C.sky} weight="fill" />
            <Text style={styles.streakText}>{streak.current}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.heroKicker} numberOfLines={1}>
          {over ? 'OVER TODAY’S BUDGET BY' : 'LEFT TO SPEND TODAY'}
        </Text>
        <Text style={[styles.heroAmount, over && styles.heroAmountOver]} numberOfLines={1} adjustsFontSizeToFit>
          {formatRp(Math.abs(leftToday))}
        </Text>
        <View style={styles.heroBarBg}>
          <View style={[styles.heroBarFill, { width: `${pctUsed}%` }, over && { backgroundColor: '#FF9C97' }]} />
        </View>
        <Text style={styles.heroCaption}>{caption}</Text>

        {/* This week + this month, from all your budgets added up */}
        {b.hasBudget ? (
          <View style={styles.heroCols}>
            <View style={styles.heroCol}>
              <Text style={styles.heroFootLabel}>This week</Text>
              <Text style={[styles.heroFootValue, b.weekLeft < 0 && { color: '#FF9C97' }]} numberOfLines={1} adjustsFontSizeToFit>
                {leftText(b.weekLeft)}
              </Text>
              <Text style={styles.heroColSub}>of {formatRp(b.weekBudget)}</Text>
            </View>
            <View style={styles.heroCol}>
              <Text style={styles.heroFootLabel}>This month</Text>
              <Text style={[styles.heroFootValue, b.monthLeft < 0 && { color: '#FF9C97' }]} numberOfLines={1} adjustsFontSizeToFit>
                {leftText(b.monthLeft)}
              </Text>
              <Text style={styles.heroColSub}>of {formatRp(b.monthBudget)}</Text>
            </View>
          </View>
        ) : (
          <TouchableOpacity style={styles.heroSetBudget} onPress={() => setEditing(main)}>
            <Text style={{ color: C.navy, fontWeight: '800' }}>Set your budget</Text>
          </TouchableOpacity>
        )}
      </LinearGradient>

      {/* ---------- Account cards (overlap the header). Tap one to make it your main account ---------- */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.accountRow}
        style={{ marginTop: -46 }}
      >
        {data.accounts.map((acc, i) => {
          const isMain = acc.id === main.id;
          const ab = b.byId[acc.id] || {};
          return (
            <TouchableOpacity key={acc.id} onPress={() => setEditing(acc)} activeOpacity={0.85} accessibilityLabel={`Change ${acc.name} budget`}>
              <LinearGradient
                colors={CARD_GRADIENTS[i % CARD_GRADIENTS.length]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.accountCard, isMain && styles.accountCardMain]}
              >
                <View style={styles.spaceBetween}>
                  <View style={[styles.rowCenter, { flex: 1 }]}>
                    <AccountIcon kind={acc.kind} size={20} color="#fff" weight="fill" />
                    <Text style={styles.accountName} numberOfLines={1}>
                      {acc.name}
                    </Text>
                  </View>
                  {isMain && <PushPin size={18} color={C.yellow} weight="fill" />}
                </View>
                {/* What's left in this account's own budget (or what you spent, if it has no budget) */}
                <View>
                  <Text style={styles.accountAmount} numberOfLines={1} adjustsFontSizeToFit>
                    {ab.budgeted ? formatRp(Math.abs(ab.periodLeft)) : formatRp(ab.spentMonth || 0)}
                  </Text>
                  <Text style={styles.accountKind} numberOfLines={1}>
                    {ab.budgeted
                      ? `${ab.periodLeft < 0 ? 'over' : 'left'} ${periodInfo(acc.period).this}`
                      : 'spent this month'}
                  </Text>
                </View>
                <View style={styles.rowCenter}>
                  <View style={styles.accountPill}>
                    <Text style={styles.accountPillText} numberOfLines={1}>
                      {ab.budgeted ? `${formatShort(acc.budget)} ${periodInfo(acc.period).per.replace('a ', '/ ')}` : 'No budget'}
                    </Text>
                  </View>
                  {isMain && <Text style={styles.accountKind}>Main</Text>}
                </View>
              </LinearGradient>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity onPress={onSettings} style={styles.accountAdd} accessibilityLabel="Add or edit accounts">
          <Plus size={22} color={C.teal} weight="bold" />
          <Text style={[styles.muted, { fontSize: 12 }]}>Accounts</Text>
        </TouchableOpacity>
      </ScrollView>

      <Text style={[styles.hint, { marginTop: 2 }]}>Tap an account to change its budget</Text>

      {/* ---------- Quick actions ---------- */}
      <View style={[styles.actionRow, { marginTop: 14 }]}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => goTab('add', 'manual')}>
          <PencilSimple size={18} color={C.navy} weight="bold" />
          <Text style={styles.actionBtnText}>Add entry</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionBtn} onPress={() => goTab('add', 'scan')}>
          <Receipt size={18} color={C.teal} weight="bold" />
          <Text style={styles.actionBtnText}>Scan receipt</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.screen, { paddingTop: 16 }]}>
        {/* Only shows for email accounts that haven't clicked the verify link yet */}
        {user && <VerifyBanner user={user} />}

        {/* ---------- Javo ---------- */}
        <View style={styles.javoTip}>
          <Javo
            pose={javo.pose}
            effect={javo.effect}
            size={82}
            message={javo.text}
            onPress={() => {
              playSound('pop');
              setTipTap((n) => n + 1);
            }}
            bubbleStyle={{ shadowOpacity: 0, elevation: 0 }}
          />
        </View>

        {/* ---------- Budget warnings (only when needed) ---------- */}
        {warnings.map((c) => {
          const spent = s.catSpent[c.key] || 0;
          const isOver = spent > data.budgets[c.key];
          return (
            <View key={c.key} style={[styles.card, styles.warning, styles.warningRow]}>
              <Warning size={20} color={C.out} weight="fill" />
              <Text style={[styles.text, { flex: 1 }]}>
                {isOver ? 'Over' : 'Almost at'} your {c.key} budget ({formatRp(spent)} of{' '}
                {formatRp(data.budgets[c.key])})
              </Text>
            </View>
          );
        })}

        {/* ---------- Recent ---------- */}
        <SectionTitle
          right={
            data.transactions.length > recent.length ? (
              <TouchableOpacity onPress={() => goTab('history')}>
                <Text style={styles.link}>See all</Text>
              </TouchableOpacity>
            ) : null
          }
        >
          Recent
        </SectionTitle>
        <View style={[styles.card, { paddingVertical: 4 }]}>
          {recent.length === 0 ? (
            <View style={{ alignItems: 'center', paddingVertical: 24, gap: 8 }}>
              <CategoryIcon name="Other" size={32} color={C.sky} />
              <Text style={styles.muted}>Nothing here yet. Add your first entry above.</Text>
            </View>
          ) : (
            recent.map((t, i) => (
              <TxRow
                key={t.id}
                tx={t}
                accounts={data.accounts}
                onPress={() => onEdit(t)}
                last={i === recent.length - 1}
              />
            ))
          )}
        </View>
      </View>
      <BudgetSheet
        account={editing}
        isMain={editing?.id === main.id}
        onSave={onUpdateAccount}
        onMakeMain={() => onPinAccount(editing.id)}
        onMore={onSettings}
        onClose={() => setEditing(null)}
      />
    </ScrollView>
  );
}
