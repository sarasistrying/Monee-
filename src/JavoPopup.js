// A pop-up card with Javo in it, for celebrations ("Goal reached!") and gentle warnings.
//
//   showJavo({ pose: 'celebrate', effect: 'sparkles', title: 'You did it!', message: '…', button: 'Yay!' })
//
// Put <JavoHost /> once near the top of the app (App.js does this).
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from './ui';
import { C, GRADIENT, styles } from './styles';
import Javo from './Javo';
import { playSound } from './sounds';

let show = null;
const waiting = []; // pop-ups asked for before the host was ready

export function showJavo(popup) {
  if (show) show(popup);
  else waiting.push(popup);
}

export function JavoHost() {
  const [queue, setQueue] = useState([]);
  useEffect(() => {
    show = (p) => setQueue((q) => [...q, p]);
    if (waiting.length) setQueue((q) => [...q, ...waiting.splice(0)]);
    return () => {
      show = null;
    };
  }, []);

  const current = queue[0];

  // A sound to go with each pop-up: 🎉 for celebrations, 😬 for warnings, 💬 for the rest
  useEffect(() => {
    if (!current) return;
    playSound(current.pose === 'celebrate' ? 'chime' : current.pose === 'nervous' ? 'uhoh' : 'pop');
  }, [current]);

  if (!current) return null;
  const close = () => {
    setQueue((q) => q.slice(1));
    current.onClose?.();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={[styles.center, { backgroundColor: 'rgba(15,26,52,0.55)' }]}>
        <Pressable style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} onPress={close} />
        <View style={styles.javoCard}>
          <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.javoCardTop}>
            <Javo key={queue.length} pose={current.pose || 'wave'} effect={current.effect} size={140} />
          </LinearGradient>
          <View style={{ padding: 20, alignItems: 'center' }}>
            <Text style={[styles.guideTitle, { color: C.navy, textAlign: 'center', marginTop: 0 }]}>{current.title}</Text>
            {!!current.message && (
              <Text style={[styles.text, { color: C.muted, textAlign: 'center', marginTop: 8, lineHeight: 21 }]}>
                {current.message}
              </Text>
            )}
            <TouchableOpacity style={[styles.button, { alignSelf: 'stretch', marginTop: 18 }]} onPress={close}>
              <Text style={styles.buttonText}>{current.button || 'Okay!'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
