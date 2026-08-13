import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactNode } from 'react';

import { TargetSilhouette } from './PotteryCanvas';
import type { Challenge } from '../game';

type RealisticChromeProps = {
  children: ReactNode;
  challenge: Challenge;
  score: number;
  timeLeft: number;
  streak: number;
  completed: number;
  masterMessage?: string;
  onReset?: () => void;
  active?: boolean;
};

/**
 * A photographic background plate carries the room, master, hands, wheel and
 * material detail. The native HUD deliberately stays quiet and translucent.
 */
export function RealisticChrome({
  children,
  challenge,
  score,
  timeLeft,
  streak,
  completed,
  masterMessage,
  onReset,
  active = false,
}: RealisticChromeProps) {
  const seconds = Math.max(0, Math.ceil(timeLeft));
  const proximity = Math.max(0, Math.min(100, score));

  return (
    <View style={styles.root}>
      <Image
        source={require('../../assets/workshop-realistic-v2.png')}
        resizeMode="stretch"
        style={styles.background}
        accessibilityIgnoresInvertColors
      />
      <View pointerEvents="none" style={styles.vignetteTop} />
      <View style={styles.playLayer}>{children}</View>

      <View pointerEvents="none" style={styles.targetCard}>
        <View style={styles.targetPaper}>
          <View style={styles.targetCopy}>
            <Text style={styles.eyebrow}>本日の手本</Text>
            <Text style={styles.targetName}>{challenge.name}</Text>
            <Text style={styles.targetHint}>{challenge.hint}</Text>
          </View>
          <TargetSilhouette goal={challenge.profile.left} width={84} height={79} />
        </View>
      </View>

      <View pointerEvents="none" style={styles.scoreHud}>
        <Text style={styles.smallLabel}>かたち</Text>
        <View style={styles.scoreTrack}>
          <View style={[styles.scoreFill, { width: `${proximity}%` }]} />
          <View style={[styles.passNotch, { left: `${challenge.passScore}%` }]} />
        </View>
        <Text style={styles.scoreValue}>{Math.round(proximity)}</Text>
      </View>

      <View pointerEvents="none" style={styles.shelfHud}>
        <Text style={styles.shelfCount}>{completed}</Text>
        <Text style={styles.shelfLabel}>棚の器</Text>
        <View style={styles.separator} />
        <Text style={styles.shelfCount}>{streak}</Text>
        <Text style={styles.shelfLabel}>連続</Text>
      </View>

      <View pointerEvents="none" style={styles.timerHud}>
        <Text style={styles.timerLabel}>残り</Text>
        <Text style={[styles.timer, seconds <= 8 && styles.timerDanger]}>
          00:{String(seconds).padStart(2, '0')}
        </Text>
      </View>

      {!!masterMessage && (
        <View pointerEvents="none" style={styles.masterCaption}>
          <Text style={styles.masterCaptionText}>{masterMessage.replace('\n', ' ')}</Text>
        </View>
      )}

      {active && onReset && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="粘土をつぶして最初からやり直す。時間は減り続けます"
          onPress={onReset}
          style={({ pressed }) => [styles.reset, pressed && styles.pressed]}
        >
          <View style={styles.resetClay} />
          <View>
            <Text style={styles.resetText}>土を戻す</Text>
            <Text style={styles.resetSub}>時は止まらない</Text>
          </View>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden', backgroundColor: '#0d0c0a' },
  background: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, width: '100%', height: '100%' },
  playLayer: { ...StyleSheet.absoluteFill, zIndex: 2 },
  vignetteTop: {
    position: 'absolute', zIndex: 1, left: 0, right: 0, top: 0, height: '27%',
    backgroundColor: 'rgba(3,5,6,0.18)',
  },
  targetCard: {
    position: 'absolute', zIndex: 6, top: 7, left: '36%', width: '28%', height: 98,
    borderRadius: 7, padding: 3, backgroundColor: 'rgba(30,23,17,0.74)',
    shadowColor: '#000', shadowOpacity: 0.56, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  targetPaper: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden', borderRadius: 4, borderWidth: 1, borderColor: 'rgba(187,163,121,0.45)',
    backgroundColor: 'rgba(225,210,180,0.91)', paddingLeft: 14, paddingRight: 7,
  },
  targetCopy: { flex: 1, maxWidth: 125 },
  eyebrow: { color: '#765f47', fontSize: 7, fontWeight: '600', letterSpacing: 2, marginBottom: 3 },
  targetName: { color: '#2d3333', fontSize: 14, fontWeight: '700', letterSpacing: 2 },
  targetHint: { color: '#6d604f', fontSize: 8, lineHeight: 12, marginTop: 4 },
  scoreHud: {
    position: 'absolute', zIndex: 7, top: 18, left: 18, width: 154, height: 48,
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11, borderRadius: 5,
    borderWidth: 1, borderColor: 'rgba(194,175,138,0.31)', backgroundColor: 'rgba(16,18,18,0.64)',
  },
  smallLabel: { color: '#d7c7a9', fontSize: 8, letterSpacing: 2, marginRight: 8 },
  scoreTrack: { flex: 1, height: 3, backgroundColor: 'rgba(233,218,185,0.2)' },
  scoreFill: { height: 3, backgroundColor: '#c69d58' },
  passNotch: { position: 'absolute', top: -3, width: 1, height: 9, backgroundColor: '#eee0c2' },
  scoreValue: { width: 31, color: '#eee1c6', fontSize: 18, fontWeight: '300', textAlign: 'right' },
  shelfHud: {
    position: 'absolute', zIndex: 7, left: 18, bottom: 17, height: 40,
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11, borderRadius: 5,
    borderWidth: 1, borderColor: 'rgba(194,175,138,0.27)', backgroundColor: 'rgba(14,15,14,0.62)',
  },
  shelfCount: { color: '#e8d8b9', fontSize: 17, fontWeight: '400', marginRight: 5 },
  shelfLabel: { color: '#b8a68a', fontSize: 8, letterSpacing: 1 },
  separator: { width: 1, height: 17, backgroundColor: 'rgba(214,192,155,0.27)', marginHorizontal: 11 },
  timerHud: {
    position: 'absolute', zIndex: 8, right: 18, bottom: 17, height: 48,
    flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingHorizontal: 13, borderRadius: 5,
    borderWidth: 1, borderColor: 'rgba(198,179,143,0.33)', backgroundColor: 'rgba(11,13,13,0.68)',
  },
  timerLabel: { color: '#a9987e', fontSize: 8, letterSpacing: 2 },
  timer: { color: '#eadfc9', fontSize: 25, fontWeight: '300', fontVariant: ['tabular-nums'], letterSpacing: 1 },
  timerDanger: { color: '#d48a69' },
  masterCaption: {
    position: 'absolute', zIndex: 7, right: '5.2%', top: '8%', maxWidth: 190,
    paddingVertical: 7, paddingHorizontal: 11, borderRadius: 4,
    backgroundColor: 'rgba(13,13,12,0.52)', borderLeftWidth: 1, borderLeftColor: '#b79a68',
  },
  masterCaptionText: { color: '#e8dcc5', fontSize: 10, lineHeight: 14, fontWeight: '500' },
  reset: {
    position: 'absolute', zIndex: 9, left: 151, bottom: 17, height: 42,
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 5,
    borderWidth: 1, borderColor: 'rgba(190,164,126,0.31)', backgroundColor: 'rgba(12,13,12,0.64)',
  },
  resetClay: { width: 15, height: 15, borderRadius: 8, backgroundColor: '#9f6a49', opacity: 0.82 },
  resetText: { color: '#ddd0b8', fontSize: 10, fontWeight: '600', letterSpacing: 1 },
  resetSub: { color: '#9f907a', fontSize: 6, marginTop: 1 },
  pressed: { opacity: 0.72, transform: [{ scale: 0.98 }] },
});
