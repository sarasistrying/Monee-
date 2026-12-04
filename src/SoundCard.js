// Settings → Sound effects on/off
import React, { useState } from 'react';
import { Switch, View } from 'react-native';
import { Text } from './ui';
import { C, styles } from './styles';
import { setSoundsOn, soundsOn } from './sounds';

export default function SoundCard() {
  const [on, setOn] = useState(soundsOn());
  return (
    <View style={styles.card}>
      <View style={styles.spaceBetween}>
        <View style={{ flex: 1, paddingRight: 10 }}>
          <Text style={styles.cardTitle}>Sound effects</Text>
          <Text style={styles.muted}>A coin when you save, a chime when Javo celebrates, and a little “uh-oh” when you go over budget.</Text>
        </View>
        <Switch
          value={on}
          onValueChange={(v) => {
            setOn(v);
            setSoundsOn(v);
          }}
          trackColor={{ true: C.teal, false: C.border }}
          thumbColor="#fff"
          accessibilityLabel="Sound effects"
        />
      </View>
    </View>
  );
}
