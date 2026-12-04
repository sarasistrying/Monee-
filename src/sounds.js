// Monee's sound effects 🔊 (made from scratch, see assets/sounds)
//
//   playSound('coin')   🪙 saving an entry, putting money into a goal
//   playSound('chime')  🎉 Javo celebrates (goal reached, streak, all set up)
//   playSound('uhoh')   😬 over today's budget, or something went wrong
//   playSound('pop')    💬 a Javo pop-up or tip
//
// People can turn them off in Settings. Phones on silent stay silent.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

const FILES = {
  coin: require('../assets/sounds/coin.wav'),
  chime: require('../assets/sounds/chime.wav'),
  uhoh: require('../assets/sounds/uhoh.wav'),
  pop: require('../assets/sounds/pop.wav'),
};
const VOLUME = { coin: 0.6, chime: 0.55, uhoh: 0.6, pop: 0.45 };
const KEY = 'monee-sound-on';

let on = true;
let ready = false;
const players = {};

// Loads the setting and gets the sounds ready (called once when Monee opens)
export async function initSounds() {
  try {
    on = (await AsyncStorage.getItem(KEY)) !== '0';
  } catch (e) {
    // keep the default (on)
  }
  try {
    // Play alongside music, and stay quiet when the phone is on silent
    await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
  } catch (e) {
    // not important
  }
  ready = true;
}

export const soundsOn = () => on;

export async function setSoundsOn(value) {
  on = !!value;
  try {
    await AsyncStorage.setItem(KEY, on ? '1' : '0');
  } catch (e) {
    // not important
  }
  if (on) playSound('pop');
}

export function playSound(name) {
  if (!on || !FILES[name]) return;
  try {
    if (!players[name]) {
      players[name] = createAudioPlayer(FILES[name]);
      players[name].volume = VOLUME[name] ?? 0.5;
    }
    const p = players[name];
    // Start from the beginning, even if it played a moment ago
    Promise.resolve(p.seekTo(0))
      .catch(() => {})
      .then(() => p.play());
  } catch (e) {
    // a sound effect should never break the app
  }
  if (!ready) initSounds();
}
