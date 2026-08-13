import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { PotteryCanvas, TargetSilhouette } from './src/components/PotteryCanvas';
import { RealisticChrome } from './src/components/RealisticChrome';
import {
  CHALLENGES,
  Challenge,
  describeFailure,
  getChallenge,
  INITIAL_PROFILE,
  scoreShape,
  ShapeProfile,
} from './src/game';

const ROUND_SECONDS = 30;
const SESSION_SECONDS = 10 * 60;
const PASS_HOLD_SECONDS = 0.85;

type Phase = 'intro' | 'playing' | 'round-success' | 'round-failure' | 'results';
type MasterMood = 'watching' | 'pleased' | 'angry' | 'surprised';

type FiredPiece = {
  id: number;
  challenge: Challenge;
  shape: ShapeProfile;
  score: number;
};

const copyProfile = (profile: ShapeProfile): ShapeProfile => ({
  left: [...profile.left],
  right: [...profile.right],
});

function Intro({ onStart }: { onStart: () => void }) {
  return (
    <View style={styles.overlay}>
      <View style={styles.introCard}>
        <Text style={styles.kicker}>回る土を立ち上げる、三十秒の一器</Text>
        <Text style={styles.title}>土とろくろ</Text>
        <View style={styles.instructionRow}>
          <View style={styles.instructionStep}>
            <View style={styles.thumbPair}>
              <Text style={styles.thumbIcon}>◉</Text>
              <Text style={styles.arrowIcon}>→ ←</Text>
              <Text style={styles.thumbIcon}>◉</Text>
            </View>
            <Text style={styles.instructionTitle}>両側から支える</Text>
            <Text style={styles.instructionBody}>土の外側へ、両親指をそっと添える</Text>
          </View>
          <View style={styles.instructionDivider} />
          <View style={styles.instructionStep}>
            <Text style={styles.verticalArrow}>↕</Text>
            <Text style={styles.instructionTitle}>上へ引き上げる</Text>
            <Text style={styles.instructionBody}>上へ滑らせて円筒を立て、胴と口を整える</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="修業を始める"
          onPress={onStart}
          style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonPressed]}
        >
          <Text style={styles.primaryButtonText}>修業を はじめる</Text>
        </Pressable>
      </View>
    </View>
  );
}

function RoundMessage({
  success,
  score,
  message,
}: {
  success: boolean;
  score: number;
  message: string;
}) {
  return (
    <View pointerEvents="none" style={styles.roundOverlay}>
      <View style={[styles.roundStamp, success ? styles.successStamp : styles.failStamp]}>
        <Text style={styles.roundStampTop}>{success ? 'よくできました' : 'やりなおし'}</Text>
        <Text style={styles.roundStampScore}>{Math.round(score)}<Text style={styles.scoreUnit}> 点</Text></Text>
        <Text style={styles.roundMessage}>{message}</Text>
      </View>
    </View>
  );
}

function Results({ pieces, bestStreak, onRestart }: {
  pieces: FiredPiece[];
  bestStreak: number;
  onRestart: () => void;
}) {
  const total = pieces.reduce((sum, piece) => sum + Math.round(piece.score), 0);
  const review = pieces.length >= 8
    ? '土もおぬしの手を覚えたようじゃ。見事！'
    : pieces.length >= 3
      ? 'よい窯出しじゃ。次は口縁をもうひと息！'
      : 'まずは土と仲良くなるところからじゃな。';
  return (
    <View style={[styles.overlay, styles.resultsOverlay]}>
      <View style={styles.resultsCard}>
        <Text style={styles.resultsKicker}>本日の仕事</Text>
        <Text style={styles.resultsTitle}>今日の窯出し</Text>
        <View style={styles.pieceRow}>
          {pieces.length === 0 ? (
            <Text style={styles.emptyShelf}>棚はまだ静かじゃ。次こそ一器。</Text>
          ) : pieces.slice(0, 10).map((piece, index) => (
            <View key={piece.id} style={styles.resultPiece}>
              <TargetSilhouette goal={piece.shape.left} width={45} height={55} />
              <Text style={styles.resultPieceScore}>{Math.round(piece.score)}</Text>
              <Text style={styles.resultPieceName} numberOfLines={1}>{index + 1}. {piece.challenge.name}</Text>
            </View>
          ))}
        </View>
        <View style={styles.resultStats}>
          <View><Text style={styles.statLabel}>合計点</Text><Text style={styles.statValue}>{total}</Text></View>
          <View style={styles.statDivider} />
          <View><Text style={styles.statLabel}>最高連続</Text><Text style={styles.statValue}>{bestStreak}<Text style={styles.statUnit}> 個</Text></Text></View>
          <View style={styles.statDivider} />
          <View style={styles.reviewWrap}><Text style={styles.statLabel}>師匠の総評</Text><Text style={styles.review}>{review}</Text></View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="もう一度遊ぶ"
          onPress={onRestart}
          style={({ pressed }) => [styles.primaryButton, styles.restartButton, pressed && styles.buttonPressed]}
        ><Text style={styles.primaryButtonText}>もう一度 ろくろへ</Text></Pressable>
      </View>
    </View>
  );
}

export default function App() {
  const window = useWindowDimensions();
  const qaState = typeof globalThis.location === 'object'
    ? new URLSearchParams(globalThis.location.search).get('qa')
    : null;
  const qaProgress = qaState === 'start' ? 0 : qaState === 'mid' ? 0.52 : qaState === 'finish' ? 1 : null;
  const [phase, setPhase] = useState<Phase>(qaProgress === null ? 'intro' : 'playing');
  const [shape, setShape] = useState<ShapeProfile>(() =>
    qaState === 'finish' ? copyProfile(CHALLENGES[0].profile) : copyProfile(INITIAL_PROFILE));
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [pieces, setPieces] = useState<FiredPiece[]>([]);
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [sessionLeft, setSessionLeft] = useState(SESSION_SECONDS);
  const [touchCount, setTouchCount] = useState(0);
  const [formingProgress, setFormingProgress] = useState(qaProgress ?? 0);
  const [hasShaped, setHasShaped] = useState(false);
  const [masterMood, setMasterMood] = useState<MasterMood>('watching');
  const [masterMessage, setMasterMessage] = useState('両側から支え\nまず上へ引くのじゃ');
  const [playArea, setPlayArea] = useState({ width: window.width, height: window.height });
  const passStartedAt = useRef<number | null>(null);
  const lastTick = useRef(Date.now());
  const transitionLocked = useRef(false);

  const challenge = useMemo(() => getChallenge(streak), [streak]);
  const scoring = useMemo(() => scoreShape(shape, challenge), [challenge, shape]);
  const active = phase === 'playing';

  const finishSession = useCallback(() => {
    transitionLocked.current = true;
    setPhase('results');
    setMasterMood('pleased');
    setMasterMessage('さて、今日の\n窯出しを見るぞい');
  }, []);

  const startRound = useCallback((nextStreak: number) => {
    transitionLocked.current = false;
    passStartedAt.current = null;
    setShape(copyProfile(INITIAL_PROFILE));
    setFormingProgress(0);
    setHasShaped(false);
    setTimeLeft(ROUND_SECONDS);
    setStreak(nextStreak);
    setMasterMood('watching');
    setMasterMessage('両側から支え\nまず上へ引くのじゃ');
    setPhase('playing');
    lastTick.current = Date.now();
  }, []);

  const handleSuccess = useCallback(() => {
    if (transitionLocked.current) return;
    transitionLocked.current = true;
    const nextStreak = streak + 1;
    setPieces((current) => [
      ...current,
      { id: Date.now(), challenge, shape: copyProfile(shape), score: scoring.total },
    ]);
    setBestStreak((current) => Math.max(current, nextStreak));
    setMasterMood('pleased');
    setMasterMessage('うむ！\n土が笑っておる！');
    setPhase('round-success');
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTimeout(() => {
      if (sessionLeft <= 0) finishSession();
      else startRound(nextStreak);
    }, 1400);
  }, [challenge, finishSession, scoring.total, sessionLeft, shape, startRound, streak]);

  const handleFailure = useCallback(() => {
    if (transitionLocked.current) return;
    transitionLocked.current = true;
    const feedback = describeFailure(shape, challenge, { timedOut: true });
    setStreak(0);
    setMasterMood('angry');
    setMasterMessage(feedback.message);
    setPhase('round-failure');
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    setTimeout(finishSession, 2200);
  }, [challenge, finishSession, shape]);

  useEffect(() => {
    if (!active) return;
    lastTick.current = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const delta = Math.min(0.25, (now - lastTick.current) / 1000);
      lastTick.current = now;
      setTimeLeft((current) => Math.max(0, current - delta));
      setSessionLeft((current) => Math.max(0, current - delta));
    }, 100);
    return () => clearInterval(timer);
  }, [active]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') lastTick.current = Date.now();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!active || transitionLocked.current) return;
    if (timeLeft <= 0) {
      handleFailure();
      return;
    }
    if (sessionLeft <= 0) {
      finishSession();
      return;
    }
    if (hasShaped && formingProgress >= 0.86 && scoring.total >= challenge.passScore) {
      if (passStartedAt.current === null) passStartedAt.current = Date.now();
      if ((Date.now() - passStartedAt.current) / 1000 >= PASS_HOLD_SECONDS) handleSuccess();
    } else {
      passStartedAt.current = null;
    }
  }, [active, challenge.passScore, finishSession, formingProgress, handleFailure, handleSuccess, hasShaped, scoring.total, sessionLeft, timeLeft]);

  const beginGame = () => {
    setPieces([]);
    setBestStreak(0);
    setSessionLeft(SESSION_SECONDS);
    startRound(0);
  };

  const resetClay = () => {
    if (!active) return;
    setShape(copyProfile(INITIAL_PROFILE));
    setFormingProgress(0);
    setHasShaped(false);
    passStartedAt.current = null;
    setMasterMood('surprised');
    setMasterMessage('潔い！\n時は待たぬぞ');
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setTimeout(() => {
      if (!transitionLocked.current) {
        setMasterMood('watching');
        setMasterMessage('今度は土を\n驚かせるでない');
      }
    }, 900);
  };

  const onPlayLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setPlayArea({ width, height });
  };

  const canvasWidth = Math.min(playArea.width * 0.5, playArea.height * 1.22);
  const canvasHeight = playArea.height * 0.82;

  return (
    <View style={styles.root} onLayout={onPlayLayout}>
      <StatusBar hidden />
      <RealisticChrome
        challenge={challenge}
        score={scoring.total}
        timeLeft={timeLeft}
        streak={streak}
        completed={pieces.length}
        masterMessage={masterMood === 'watching' ? undefined : masterMessage}
        onReset={resetClay}
        active={active}
      >
        <View style={styles.centerPlay}>
          <PotteryCanvas
            shape={shape}
            goal={challenge.profile.left}
            width={canvasWidth}
            height={canvasHeight}
            sizeScale={challenge.displayScale}
            interactive={active}
            score={scoring.total}
            passScore={challenge.passScore}
            formingProgress={formingProgress}
            onFormingProgressChange={(progress: number) => {
              setFormingProgress(progress);
              if (progress > 0.03) setHasShaped(true);
            }}
            onShapeChange={(next) => {
              setShape(next);
              const movement = next.left.reduce(
                (sum, value, index) =>
                  sum + Math.abs(value - INITIAL_PROFILE.left[index])
                    + Math.abs(next.right[index] - INITIAL_PROFILE.right[index]),
                0,
              );
              if (movement > 0.015) setHasShaped(true);
            }}
            onTouchCountChange={(count) => {
              setTouchCount(count);
              if (count >= 2 && active) {
                setMasterMood('watching');
                setMasterMessage(
                  formingProgress < 0.34
                    ? '両側で支えて\n上へ、上へじゃ'
                    : formingProgress < 0.76
                      ? '円筒が立ったぞ\n次は胴を整えい'
                      : scoring.total >= challenge.passScore - 8
                        ? '口縁まで来たぞ\nそのまま息を合わせい'
                        : '形を見ながら\n締めて、広げるのじゃ',
                );
              }
            }}
          />
        </View>
      </RealisticChrome>

      {active && touchCount === 1 && (
        <View pointerEvents="none" style={styles.oneMoreHint}>
          <Text style={styles.oneMoreText}>もう片方の親指も 土へ</Text>
        </View>
      )}
      {phase === 'intro' && <Intro onStart={beginGame} />}
      {phase === 'round-success' && <RoundMessage success score={scoring.total} message="棚へ、ひとつ。次はもっと精密に。" />}
      {phase === 'round-failure' && <RoundMessage success={false} score={scoring.total} message={masterMessage.replace('\n', '')} />}
      {phase === 'results' && <Results pieces={pieces} bestStreak={bestStreak} onRestart={beginGame} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#21150f' },
  centerPlay: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 11 },
  overlay: { ...StyleSheet.absoluteFill, zIndex: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(8,8,7,0.58)' },
  introCard: { position: 'relative', width: '56%', minWidth: 490, maxWidth: 650, height: '78%', minHeight: 300, padding: 22, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(196,176,139,0.48)', backgroundColor: 'rgba(232,218,189,0.93)', shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } },
  kicker: { color: '#9b563b', fontSize: 11, fontWeight: '900', letterSpacing: 3, textAlign: 'center', marginTop: 2 },
  title: { color: '#193446', fontSize: 32, lineHeight: 40, fontWeight: '700', letterSpacing: 8, textAlign: 'center' },
  instructionRow: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  instructionStep: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  instructionDivider: { width: 1, height: '66%', backgroundColor: '#b89468' },
  thumbPair: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 38 },
  thumbIcon: { color: '#bd6a48', fontSize: 23 },
  arrowIcon: { color: '#193446', fontSize: 18, fontWeight: '600' },
  verticalArrow: { color: '#bd6a48', fontSize: 31, lineHeight: 38 },
  instructionTitle: { color: '#193446', fontSize: 14, fontWeight: '700', marginTop: 4 },
  instructionBody: { color: '#72543c', fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 4 },
  primaryButton: { alignSelf: 'center', minWidth: 220, minHeight: 46, marginBottom: 5, paddingHorizontal: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 5, borderWidth: 1, borderColor: 'rgba(202,179,136,0.55)', backgroundColor: '#193446', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, elevation: 4 },
  primaryButtonText: { color: '#fff0cc', fontSize: 15, fontWeight: '900', letterSpacing: 2 },
  buttonPressed: { transform: [{ scale: 0.96 }], opacity: 0.88 },
  oneMoreHint: { position: 'absolute', zIndex: 19, left: '36%', right: '36%', bottom: 78, alignItems: 'center', paddingVertical: 7, borderRadius: 18, backgroundColor: 'rgba(25,45,56,0.86)' },
  oneMoreText: { color: '#ffe3aa', fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  roundOverlay: { ...StyleSheet.absoluteFill, zIndex: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(21,12,8,0.26)' },
  roundStamp: { minWidth: 285, alignItems: 'center', paddingHorizontal: 32, paddingVertical: 15, borderRadius: 6, borderWidth: 1, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 12, elevation: 8 },
  successStamp: { backgroundColor: 'rgba(232,217,186,0.9)', borderColor: 'rgba(202,169,108,0.7)' },
  failStamp: { backgroundColor: 'rgba(226,210,182,0.91)', borderColor: 'rgba(67,82,90,0.72)' },
  roundStampTop: { color: '#784a37', fontSize: 12, fontWeight: '700', letterSpacing: 3 },
  roundStampScore: { color: '#193446', fontSize: 36, lineHeight: 42, fontWeight: '500' },
  scoreUnit: { fontSize: 12 },
  roundMessage: { color: '#50392d', fontSize: 11, fontWeight: '800' },
  resultsOverlay: { backgroundColor: 'rgba(19,13,9,0.82)' },
  resultsCard: { position: 'relative', width: '84%', height: '86%', padding: 18, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(196,176,139,0.48)', backgroundColor: 'rgba(232,218,189,0.94)', shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 20 },
  resultsKicker: { color: '#9b563b', fontSize: 10, fontWeight: '900', letterSpacing: 4, textAlign: 'center' },
  resultsTitle: { color: '#193446', fontSize: 27, fontWeight: '700', letterSpacing: 7, textAlign: 'center' },
  pieceRow: { height: 88, marginTop: 4, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 7, borderBottomWidth: 7, borderBottomColor: '#784629' },
  resultPiece: { width: 57, alignItems: 'center' },
  resultPieceScore: { position: 'absolute', top: 1, right: 0, minWidth: 23, paddingHorizontal: 2, borderRadius: 8, backgroundColor: '#b84f32', color: '#fff1cc', fontSize: 8, fontWeight: '900', textAlign: 'center' },
  resultPieceName: { width: 57, color: '#573c2d', fontSize: 7, textAlign: 'center' },
  emptyShelf: { alignSelf: 'center', color: '#72543c', fontSize: 13, fontWeight: '800' },
  resultStats: { flex: 1, minHeight: 74, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24, paddingHorizontal: 25 },
  statLabel: { color: '#916a4a', fontSize: 9, fontWeight: '900', letterSpacing: 2, textAlign: 'center' },
  statValue: { color: '#193446', fontSize: 28, fontWeight: '600', textAlign: 'center' },
  statUnit: { fontSize: 10 },
  statDivider: { height: 47, width: 1, backgroundColor: '#b89568' },
  reviewWrap: { maxWidth: 260 },
  review: { color: '#593e2e', fontSize: 12, lineHeight: 18, fontWeight: '800', textAlign: 'center', marginTop: 4 },
  restartButton: { marginBottom: 6 },
});
