// Javo, Monee's mascot 🐵
//
//   <Javo pose="wave" effect="sparkles" message="Hi! I'm Javo" />
//
// pose    = which sticker: money, wave, thumbsup, idea, confused, celebrate, tada, nervous, banana
// effect  = a little animation next to his head: 'sparkles' | 'bulb' | 'exclaim' | 'hearts' | null
// message = (optional) a chat bubble that pops up beside him
//
// He gently floats up and down, pops in when he first appears, and pops again when the message changes.
// Everything uses React Native's built-in Animated, so it works on phones and on the website.
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Platform, Pressable, View } from 'react-native';
import { Text } from './ui';
import { C } from './styles';
import { FONTS } from './ui';
import { Heart, Lightbulb, Sparkle } from './icons';

export const JAVO = {
  money: require('../assets/javo/javo-money.png'),
  wave: require('../assets/javo/javo-wave.png'),
  thumbsup: require('../assets/javo/javo-thumbsup.png'),
  idea: require('../assets/javo/javo-idea.png'),
  confused: require('../assets/javo/javo-confused.png'),
  celebrate: require('../assets/javo/javo-celebrate.png'),
  tada: require('../assets/javo/javo-tada.png'),
  nervous: require('../assets/javo/javo-nervous.png'),
  banana: require('../assets/javo/javo-banana.png'),
};
// width ÷ height of each sticker, so they never look squished
const RATIO = {
  money: 0.76,
  wave: 0.94,
  thumbsup: 0.93,
  idea: 0.88,
  confused: 0.78,
  celebrate: 0.89,
  tada: 0.98,
  nervous: 0.83,
  banana: 0.81,
};

// The website can't use the "native driver" for animations, phones can (it's smoother there)
const native = Platform.OS !== 'web';

// A value that loops between 0 and 1 forever (for floating, twinkling, glowing…)
function useLoop(duration, delay = 0) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: duration / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(v, { toValue: 0, duration: duration / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [v, duration, delay]);
  return v;
}

// A value that springs from 0 to 1 when `trigger` changes (for popping in)
function usePop(trigger, delay = 0) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    const a = Animated.sequence([
      Animated.delay(delay),
      Animated.spring(v, { toValue: 1, friction: 5, tension: 120, useNativeDriver: native }),
    ]);
    a.start();
    return () => a.stop();
  }, [v, trigger, delay]);
  return v;
}

/* ---------- The effects ---------- */

function Twinkle({ style, size, delay, color = C.yellow }) {
  const t = useLoop(1400, delay);
  return (
    <Animated.View
      style={[
        { position: 'absolute' },
        style,
        {
          opacity: t,
          transform: [
            { scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1.15] }) },
            { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] }) },
          ],
        },
      ]}
    >
      <Sparkle size={size} color={color} weight="fill" />
    </Animated.View>
  );
}

function Sparkles({ size }) {
  const s = Math.max(12, size * 0.16);
  return (
    <>
      <Twinkle size={s} delay={0} style={{ top: -s * 0.4, right: size * 0.02 }} />
      <Twinkle size={s * 0.7} delay={450} style={{ top: size * 0.22, right: -s * 0.6 }} />
      <Twinkle size={s * 0.8} delay={900} style={{ top: size * 0.05, left: -s * 0.3 }} color="#fff" />
    </>
  );
}

function Bulb({ size, trigger }) {
  const pop = usePop(trigger, 250);
  const glow = useLoop(1600);
  const s = Math.max(18, size * 0.24);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        top: -s * 0.55,
        right: -s * 0.15,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [
          { scale: pop },
          { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
        ],
      }}
    >
      <Animated.View
        style={{
          position: 'absolute',
          width: s * 1.5,
          height: s * 1.5,
          borderRadius: s,
          backgroundColor: C.yellow,
          opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.55] }),
          transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.15] }) }],
        }}
      />
      <Lightbulb size={s} color="#E6A700" weight="fill" />
    </Animated.View>
  );
}

function Exclaim({ size, trigger }) {
  const pop = usePop(trigger, 200);
  const jiggle = useLoop(900);
  const s = Math.max(20, size * 0.26);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        top: -s * 0.5,
        right: -s * 0.1,
        width: s,
        height: s,
        borderRadius: s / 2,
        backgroundColor: C.out,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 2,
        borderColor: '#fff',
        transform: [
          { scale: pop },
          { rotate: jiggle.interpolate({ inputRange: [0, 1], outputRange: ['-12deg', '12deg'] }) },
        ],
      }}
    >
      <Text style={{ color: '#fff', fontFamily: FONTS.display, fontSize: s * 0.75, lineHeight: s * 0.95 }}>!</Text>
    </Animated.View>
  );
}

function FloatingHeart({ size, delay, left }) {
  const t = useLoop(2400, delay);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        top: size * 0.05,
        left,
        opacity: t.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }),
        transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [10, -size * 0.3] }) }],
      }}
    >
      <Heart size={Math.max(12, size * 0.14)} color="#E27D72" weight="fill" />
    </Animated.View>
  );
}

function Hearts({ size }) {
  return (
    <>
      <FloatingHeart size={size} delay={0} left={size * 0.85} />
      <FloatingHeart size={size} delay={800} left={-size * 0.05} />
    </>
  );
}

/* ---------- Javo himself ---------- */

export default function Javo({ pose = 'wave', size = 110, effect = null, message, bubbleSide = 'right', onPress, bubbleStyle, textStyle, style }) {
  const ratio = RATIO[pose] || 0.9;
  const width = size * ratio;

  const enter = usePop(pose); // pops when he first appears or changes pose
  const float = useLoop(2600);
  const bubble = usePop(message, 300); // the bubble pops after him, and again when the message changes

  const body = (
    <Animated.View
      style={{
        width,
        height: size,
        opacity: enter,
        transform: [
          { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
          { translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.05] }) },
          { rotate: float.interpolate({ inputRange: [0, 1], outputRange: ['-1.5deg', '1.5deg'] }) },
        ],
      }}
    >
      <Image source={JAVO[pose] || JAVO.wave} style={{ width, height: size }} resizeMode="contain" accessibilityLabel="Javo" />
      {effect === 'sparkles' && <Sparkles size={size} />}
      {effect === 'bulb' && <Bulb size={size} trigger={`${pose}${message}`} />}
      {effect === 'exclaim' && <Exclaim size={size} trigger={`${pose}${message}`} />}
      {effect === 'hearts' && <Hearts size={size} />}
    </Animated.View>
  );

  const left = bubbleSide === 'left';
  return (
    <View style={[{ flexDirection: left ? 'row-reverse' : 'row', alignItems: 'center', gap: 10 }, style]}>
      {onPress ? (
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Javo">
          {body}
        </Pressable>
      ) : (
        body
      )}
      {!!message && (
        <Animated.View
          style={{
            flex: 1,
            opacity: bubble,
            transform: [
              { scale: bubble.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) },
              { translateX: bubble.interpolate({ inputRange: [0, 1], outputRange: [left ? 12 : -12, 0] }) },
            ],
          }}
        >
          {/* the little tail pointing at Javo */}
          <View
            style={{
              position: 'absolute',
              top: '50%',
              marginTop: -7,
              [left ? 'right' : 'left']: -6,
              width: 14,
              height: 14,
              backgroundColor: bubbleStyle?.backgroundColor || '#fff',
              transform: [{ rotate: '45deg' }],
              borderRadius: 2,
            }}
          />
          <View
            style={[
              {
                backgroundColor: '#fff',
                borderRadius: 18,
                paddingVertical: 10,
                paddingHorizontal: 14,
                shadowColor: C.navy,
                shadowOpacity: 0.1,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 3 },
                elevation: 2,
              },
              bubbleStyle,
            ]}
          >
            <Text style={[{ color: C.text, fontSize: 14, lineHeight: 20 }, textStyle]}>{message}</Text>
          </View>
        </Animated.View>
      )}
    </View>
  );
}
