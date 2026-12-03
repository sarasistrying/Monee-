import React, { useMemo, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { Text } from '../ui';
import { C, GRADIENT, styles } from '../styles';
import { LinearGradient } from 'expo-linear-gradient';
import { MonthSwitcher, ProgressBar, SectionTitle } from '../components';
import { CATEGORY_COLORS, MONTHS } from '../constants';
import PieChart from '../PieChart';
import Javo from '../Javo';
import { accountBalances, budgetFor, budgetToday, periodInfo, usesBudget } from '../money';
import { daysInMonth, formatRp, formatShort, inMonth, shiftMonth } from '../utils';
import { AccountIcon, CalendarBlank, CategoryIcon, Leaf } from '../icons';

export default function InsightsScreen({ data }) {
  const now = new Date();
  const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() });

  const s = useMemo(() => {
    const { y, m } = cursor;
    let inc = 0;
    let out = 0;
    let biggest = null;
    const cats = {};
    const spendDays = new Set();
    for (const t of data.transactions) {
      if (!inMonth(t.date, y, m)) continue;
      if (t.type === 'income') inc += t.amount;
      else if (t.type === 'expense') {
        // (money put into goals isn't spending, so it's left out here)
        out += t.amount;
        cats[t.category] = (cats[t.category] || 0) + t.amount;
        spendDays.add(new Date(t.date).getDate());
        if (!biggest || t.amount > biggest.amount) biggest = t;
      }
    }
    const today = new Date();
    const isCurrent = y === today.getFullYear() && m === today.getMonth();
    const daysCounted = isCurrent ? today.getDate() : daysInMonth(y, m);
    const noSpend = Math.max(0, daysCounted - spendDays.size);
    const avg = daysCounted ? out / daysCounted : 0;

    const trend = [];
    for (let i = 5; i >= 0; i--) {
      const c = shiftMonth(cursor, -i);
      const total = data.transactions
        .filter((t) => t.type === 'expense' && inMonth(t.date, c.y, c.m))
        .reduce((a, t) => a + t.amount, 0);
      trend.push({ key: `${c.y}-${c.m}`, label: MONTHS[c.m], total, current: i === 0 });
    }
    const catList = Object.entries(cats).sort((a, b) => b[1] - a[1]);

    // The budget for this month: every account's budget turned into a month, and what was used from it
    const monthDate = new Date(y, m, 1);
    let monthBudget = 0;
    let monthUsed = 0;
    for (const a of data.accounts) {
      if (!(a.budget > 0)) continue;
      monthBudget += Math.round(budgetFor(a, monthDate).month);
      for (const t of data.transactions) {
        if (t.accountId === a.id && usesBudget(t) && inMonth(t.date, y, m)) monthUsed += t.amount;
      }
    }
    const balances = accountBalances(data); // how much is saved for goals in each account
    const budgetNow = budgetToday(data); // what's left right now, per account
    return { inc, out, biggest, noSpend, avg, trend, catList, balances, budgetNow, isCurrent, daysCounted, monthBudget, monthUsed };
  }, [data, cursor]);

  const maxTrend = Math.max(1, ...s.trend.map((t) => t.total));
  const net = s.inc - s.out;

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.title}>Insights</Text>
      <MonthSwitcher cursor={cursor} setCursor={setCursor} />

      {/* Summary: the numbers on the left, where the money went (pie chart) on the right */}
      <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.card, { padding: 18 }]}>
        <View style={styles.summaryRow}>
          <View style={{ flex: 1, gap: 10 }}>
            <View>
              <Text style={styles.summaryLabel}>Money in</Text>
              <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
                {formatRp(s.inc)}
              </Text>
            </View>
            <View>
              <Text style={styles.summaryLabel}>Money out</Text>
              <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit>
                {formatRp(s.out)}
              </Text>
            </View>
            <View style={[styles.summaryDivider, { marginVertical: 0 }]} />
            <View>
              <Text style={styles.summaryLabel}>{net >= 0 ? 'You kept' : 'Spent more than you got by'}</Text>
              <Text style={[styles.bigNumber, net < 0 && { color: '#FF9C97' }]} numberOfLines={1} adjustsFontSizeToFit>
                {formatRp(Math.abs(net))}
              </Text>
            </View>
          </View>

          <PieChart
            size={124}
            thickness={18}
            slices={s.catList.map(([cat, amt]) => ({ key: cat, value: amt, color: CATEGORY_COLORS[cat] || '#B8C4CF' }))}
          >
            {s.out > 0 ? (
              <>
                <Text style={styles.pieCenterLabel}>spent</Text>
                <Text style={styles.pieCenterValue}>{formatShort(s.out)}</Text>
              </>
            ) : (
              <Text style={[styles.pieCenterLabel, { textAlign: 'center' }]}>No spending{'\n'}yet</Text>
            )}
          </PieChart>
        </View>
      </LinearGradient>

      {/* This month's budget (all accounts added up) */}
      <View style={styles.card}>
        {s.monthBudget > 0 ? (
          <>
            <View style={styles.spaceBetween}>
              <Text style={styles.cardTitle}>Budget this month</Text>
              {s.isCurrent && (
                <Text style={styles.muted}>{daysInMonth(cursor.y, cursor.m) - s.daysCounted + 1} days left</Text>
              )}
            </View>
            <ProgressBar
              pct={(s.monthUsed / s.monthBudget) * 100}
              color={s.monthUsed > s.monthBudget ? C.out : s.monthUsed > s.monthBudget * 0.8 ? '#E0A800' : C.teal}
            />
            <Text style={[styles.text, { marginTop: 8 }]}>
              {s.monthUsed <= s.monthBudget
                ? `${formatRp(s.monthBudget - s.monthUsed)} left of ${formatRp(s.monthBudget)}`
                : `Over budget by ${formatRp(s.monthUsed - s.monthBudget)}`}
            </Text>
            <Text style={[styles.muted, { fontSize: 12, marginTop: 2 }]}>Includes money put into goals.</Text>
          </>
        ) : (
          <>
            <Text style={styles.cardTitle}>Budget this month</Text>
            <Text style={styles.muted}>Give your accounts a budget in Settings (tap your picture on Home) to track it here.</Text>
          </>
        )}
      </View>

      {/* Stat tiles */}
      <View style={styles.row}>
        <View style={[styles.card, styles.statTile]}>
          <CalendarBlank size={22} color={C.teal} weight="duotone" />
          <Text style={styles.statValue}>{formatRp(s.avg)}</Text>
          <Text style={styles.muted}>average per day</Text>
        </View>
        <View style={[styles.card, styles.statTile]}>
          <Leaf size={22} color={C.in} weight="duotone" />
          <Text style={styles.statValue}>{s.noSpend} days</Text>
          <Text style={styles.muted}>with no spending</Text>
        </View>
      </View>
      {s.biggest && (
        <View style={styles.card}>
          <Text style={styles.muted}>Biggest expense</Text>
          <View style={[styles.rowCenter, { marginTop: 6 }]}>
            <View style={[styles.iconTile, { backgroundColor: C.skySoft }]}>
              <CategoryIcon name={s.biggest.category} />
            </View>
            <Text style={[styles.text, { flex: 1 }]} numberOfLines={1}>
              {s.biggest.store || s.biggest.note || s.biggest.category}
            </Text>
            <Text style={{ color: C.out, fontWeight: '700' }}>{formatRp(s.biggest.amount)}</Text>
          </View>
        </View>
      )}

      {/* Categories: the legend for the pie chart, biggest first */}
      <SectionTitle>Where your money went</SectionTitle>
      <View style={styles.card}>
        {s.catList.length === 0 ? (
          <Javo pose="banana" effect="hearts" size={80} message="No spending this month. Your wallet is happy!" bubbleStyle={{ backgroundColor: C.bg, shadowOpacity: 0, elevation: 0 }} />
        ) : (
          s.catList.map(([cat, amt], i) => {
            const budget = data.budgets[cat];
            const color = CATEGORY_COLORS[cat] || '#B8C4CF';
            return (
              <View key={cat} style={[styles.legendRow, i === s.catList.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={styles.spaceBetween}>
                  <View style={[styles.rowCenter, { flex: 1 }]}>
                    <View style={[styles.legendDot, { backgroundColor: color }]} />
                    <CategoryIcon name={cat} size={18} />
                    <Text style={styles.text} numberOfLines={1}>
                      {cat}
                    </Text>
                  </View>
                  <Text style={styles.text}>
                    {formatRp(amt)} <Text style={styles.muted}>{Math.round((amt / s.out) * 100)}%</Text>
                  </Text>
                </View>
                {budget > 0 && (
                  <>
                    <ProgressBar pct={(amt / budget) * 100} color={amt > budget ? C.out : C.teal} />
                    <Text style={[styles.muted, { fontSize: 12, marginTop: 2 }]}>
                      Budget {formatRp(budget)}
                      {amt > budget ? ` · over by ${formatRp(amt - budget)}` : ''}
                    </Text>
                  </>
                )}
              </View>
            );
          })
        )}
      </View>

      {/* 6-month trend */}
      <SectionTitle>Spending, last 6 months</SectionTitle>
      <View style={styles.card}>
        <View style={styles.chart}>
          {s.trend.map((t) => (
            <View key={t.key} style={styles.chartCol}>
              <Text style={styles.chartValue}>{t.total ? formatShort(t.total) : ''}</Text>
              <View
                style={[
                  styles.chartBar,
                  {
                    height: Math.max(4, (t.total / maxTrend) * 110),
                    backgroundColor: t.current ? C.yellow : C.sky,
                  },
                ]}
              />
              <Text style={[styles.chartLabel, t.current && { color: C.navy, fontWeight: '800' }]}>{t.label}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* Each account's budget, and what's left of it right now */}
      <SectionTitle>Your budgets</SectionTitle>
      <View style={[styles.card, { paddingVertical: 4 }]}>
        {data.accounts.map((a, i) => {
          const saved = s.balances.byId[a.id]?.saved || 0;
          const t = s.budgetNow.byId[a.id] || {};
          const p = periodInfo(a.period);
          return (
            <View key={a.id} style={[styles.txRow, i === data.accounts.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={[styles.txIcon, { backgroundColor: C.skySoft }]}>
                <AccountIcon kind={a.kind} size={22} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.txTitle}>{a.name}</Text>
                <Text style={styles.muted}>
                  {a.budget > 0 ? `${formatRp(a.budget)} ${p.per}` : 'No budget'}
                  {saved > 0 ? ` · ${formatRp(saved)} in goals` : ''}
                </Text>
              </View>
              {a.budget > 0 ? (
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.txAmount, { color: t.periodLeft < 0 ? C.out : C.navy }]}>
                    {formatRp(Math.abs(t.periodLeft || 0))}
                  </Text>
                  <Text style={[styles.muted, { fontSize: 11 }]}>
                    {t.periodLeft < 0 ? 'over' : 'left'} {p.this}
                  </Text>
                </View>
              ) : (
                <Text style={[styles.muted, { fontSize: 12 }]}>{formatRp(t.spentMonth || 0)} spent</Text>
              )}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}
