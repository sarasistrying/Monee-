// What Javo says on Home.
// He reacts to what's going on (over budget, a streak, a goal that's almost done…),
// and otherwise shares a money tip for teens. A new tip every day; tap Javo for another one.

export const TIPS = [
  'Bring a tumbler. A refill is way cheaper than buying a drink every day.',
  'Saw something cool on TikTok? Wait 24 hours. If you still want it tomorrow, then think about it.',
  'Check for promo codes and free-delivery vouchers before you check out.',
  'Saving Rp 5.000 a day adds up to about Rp 150.000 a month!',
  'Split the bill right after eating out, so nobody forgets (including you).',
  'Got angpao or THR money? Try saving at least half before spending any.',
  'Going the same way as a friend? Share the ojek and split the cost.',
  'Free fun exists: car free day, the library, a picnic at the park.',
  'Treats are okay! Just put them in your budget so they don’t surprise you.',
  'Pack a snack from home before a long day out. Hungry shopping is expensive.',
  'Before buying, ask: do I need it, or do I just want it right now?',
  'Turn off shopping app notifications. Fewer flash-sale temptations!',
  'Sell clothes or stuff you don’t use anymore and put the money in a goal.',
  'Compare prices on two apps before buying anything big.',
  'Check your subscriptions. Are you still using all of them?',
  'Set aside savings first when your allowance comes in, then spend the rest.',
  'Small daily jajan adds up fast. Check Insights to see where it goes.',
  'Buying a gift? Set a price limit first, then find something within it.',
  'Your future self says thanks for every rupiah you save. 🐵',
  'Snap your receipts right away, before they get crumpled or lost.',
];

// Today's tip (changes every day). `extra` lets you tap for the next one.
export function tipOfTheDay(extra = 0, now = new Date()) {
  const day = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
  return TIPS[(day + extra) % TIPS.length];
}

// Picks what Javo should say on Home right now.
// info = { leftToday, allowance, spentToday, streak, entries, closestGoal, mainName, hasBudget }
export function javoSays(info, extra = 0) {
  const { leftToday, allowance, spentToday, streak, entries, closestGoal, mainName } = info;

  if (extra === 0) {
    if (!entries) {
      return {
        pose: 'wave',
        effect: 'sparkles',
        text: 'Hi! Add your first entry, or snap a receipt and I’ll read it for you.',
      };
    }
    if (leftToday < 0) {
      return {
        pose: 'nervous',
        effect: 'exclaim',
        text: 'Waduh, you’re over today’s amount. Go easy on jajan for the rest of the day!',
      };
    }
    if (allowance > 0 && spentToday === 0 && new Date().getHours() >= 19) {
      return { pose: 'thumbsup', effect: 'sparkles', text: 'No spending today? Nice! That counts for your streak.' };
    }
    if (!info.hasBudget) {
      return {
        pose: 'confused',
        effect: 'exclaim',
        text: 'Give your accounts a budget in Settings, then I can tell you what’s left to spend!',
      };
    }
    if (allowance === 0) {
      return {
        pose: 'nervous',
        effect: 'exclaim',
        text: 'Your budget is used up for now. Try a no-spend day, it counts for your streak!',
      };
    }
    if (closestGoal && closestGoal.pct >= 80 && closestGoal.pct < 100) {
      return {
        pose: 'money',
        effect: 'sparkles',
        text: `Almost there! Just ${closestGoal.leftText} to go for “${closestGoal.name}”.`,
      };
    }
    if (streak >= 3) {
      return { pose: 'celebrate', effect: 'sparkles', text: `${streak} days in a row within budget. Keep it going! 🔥` };
    }
  }
  return { pose: extra % 2 ? 'banana' : 'idea', effect: extra % 2 ? 'hearts' : 'bulb', text: tipOfTheDay(extra) };
}

// Streak numbers worth a celebration
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100];
