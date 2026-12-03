// A pop-up from the bottom for changing one account's budget, right from Home.
// Tap an account card → change the amount or Day/Week/Month → Save. It saves straight away.
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from './ui';
import { C, styles } from './styles';
import { Chip } from './components';
import { AccountIcon, PushPin } from './icons';
import { PERIODS, budgetFor } from './money';
import { formatRp, parseAmount } from './utils';

// "= Rp 10.000 a day · Rp 70.000 a week · Rp 310.000 this month"
export function budgetHint(a) {
  const amount = parseAmount(a.budget);
  if (!amount) return 'No budget: spending from it isn’t counted on Home.';
  const per = budgetFor({ budget: amount, period: a.period });
  const parts = [];
  if (a.period !== 'day') parts.push(`${formatRp(Math.round(per.day))} a day`);
  if (a.period !== 'week') parts.push(`${formatRp(Math.round(per.week))} a week`);
  if (a.period !== 'month') parts.push(`${formatRp(Math.round(per.month))} this month`);
  return `= ${parts.join(' · ')}`;
}

// account = the account to edit (or null to hide). onSave(updatedAccount), onMakeMain(), onMore() = open Settings
export default function BudgetSheet({ account, isMain, onSave, onMakeMain, onMore, onClose }) {
  const [amount, setAmount] = useState('');
  const [period, setPeriod] = useState('week');

  // Fill in the account's current budget every time the sheet opens
  useEffect(() => {
    if (account) {
      setAmount(account.budget ? String(account.budget) : '');
      setPeriod(account.period || 'month');
    }
  }, [account]);

  if (!account) return null;
  const changed = parseAmount(amount) !== (account.budget || 0) || period !== (account.period || 'month');

  const save = () => {
    onSave({ ...account, budget: parseAmount(amount), period });
    onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.sheetHandle} />

        <View style={[styles.rowCenter, { gap: 12, marginBottom: 8 }]}>
          <View style={[styles.iconTile, { backgroundColor: C.skySoft }]}>
            <AccountIcon kind={account.kind} size={22} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, { marginBottom: 0 }]}>{account.name} budget</Text>
            <Text style={styles.muted}>How much can you spend from {account.name}?</Text>
          </View>
        </View>

        <Text style={styles.label}>Amount (Rp)</Text>
        <TextInput
          style={[styles.input, styles.amountInput]}
          placeholder="e.g. 200000"
          placeholderTextColor={C.muted}
          keyboardType="number-pad"
          value={amount}
          onChangeText={setAmount}
          autoFocus
        />

        <Text style={styles.label}>Every</Text>
        <View style={styles.wrap}>
          {PERIODS.map((p) => (
            <Chip key={p.key} label={p.label} active={period === p.key} onPress={() => setPeriod(p.key)} />
          ))}
        </View>
        <Text style={[styles.muted, { marginTop: 8 }]}>{budgetHint({ budget: amount, period })}</Text>

        <TouchableOpacity style={[styles.button, !changed && { opacity: 0.5 }]} onPress={save} disabled={!changed}>
          <Text style={styles.buttonText}>Save budget</Text>
        </TouchableOpacity>

        <View style={[styles.spaceBetween, { marginTop: 14 }]}>
          {!isMain ? (
            <TouchableOpacity
              style={styles.rowCenter}
              onPress={() => {
                onMakeMain();
                onClose();
              }}
            >
              <PushPin size={16} color={C.teal} weight="bold" />
              <Text style={styles.link}>Make main account</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.rowCenter}>
              <PushPin size={16} color={C.teal} weight="fill" />
              <Text style={styles.muted}>Main account</Text>
            </View>
          )}
          <TouchableOpacity
            onPress={() => {
              onClose();
              onMore();
            }}
          >
            <Text style={styles.link}>All accounts</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
