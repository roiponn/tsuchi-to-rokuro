import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  GestureResponderEvent,
  PanResponder,
  StyleSheet,
  View,
} from 'react-native';
import Svg, {
  ClipPath,
  Defs,
  Ellipse,
  G,
  Image as SvgImage,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';

import {
  advanceForming,
  deformShape,
  hasOpposedSupports,
  SEGMENT_COUNT,
  ShapeProfile,
} from '../game';

const AnimatedSvgImage = Animated.createAnimatedComponent(SvgImage);

type Point = { x: number; y: number };
type GestureSnapshot = {
  leftTouch: Point;
  rightTouch: Point;
  shape: ShapeProfile;
  formingProgress: number;
};

type PotteryCanvasProps = {
  shape: ShapeProfile;
  goal: readonly number[];
  width: number;
  height: number;
  sizeScale?: number;
  interactive?: boolean;
  score?: number;
  passScore?: number;
  /** 0 is a centred low mound; 1 reveals the full authored vessel profile. */
  formingProgress?: number;
  onFormingProgressChange?: (progress: number) => void;
  onShapeChange?: (shape: ShapeProfile, activeSegment: number) => void;
  onTouchCountChange?: (count: number) => void;
};

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

function vesselGeometry(width: number, height: number, scale: number, progress = 1) {
  const formed = clamp(progress, 0, 1);
  const bottom = height * 0.82;
  const finalTop = height * (0.21 + (1 - scale) * 0.16);
  // A new round begins as a squat, centred mound and grows continuously upward.
  const heightRatio = 0.27 + 0.73 * (formed * formed * (3 - 2 * formed));
  return {
    centerX: width / 2,
    top: bottom - (bottom - finalTop) * heightRatio,
    bottom,
    maxRadius: width * 0.38 * scale,
  };
}

function displayedRadius(value: number, index: number, count: number, progress: number) {
  const position = index / Math.max(1, count - 1);
  // The centred mound is broad through the middle and gently domed at its top.
  const mound = 0.29 + Math.sin(Math.PI * position) * 0.13 + position * 0.025;
  const shortCylinder = 0.38 + Math.sin(Math.PI * position) * 0.075;
  const rise = clamp(progress / 0.36, 0, 1);
  const shaping = clamp((progress - 0.3) / 0.7, 0, 1);
  const raisedClay = mound + (shortCylinder - mound) * rise;
  return raisedClay + (value - raisedClay) * shaping;
}

function vesselPath(
  shape: ShapeProfile,
  width: number,
  height: number,
  scale: number,
  progress = 1,
) {
  const { centerX, top, bottom, maxRadius } = vesselGeometry(width, height, scale, progress);
  const step = (bottom - top) / Math.max(1, shape.left.length - 1);
  const left: Point[] = [];
  const right: Point[] = [];

  for (let index = shape.left.length - 1; index >= 0; index -= 1) {
    const y = top + (shape.left.length - 1 - index) * step;
    const leftValue = displayedRadius(shape.left[index], index, shape.left.length, progress);
    const rightValue = displayedRadius(shape.right[index], index, shape.right.length, progress);
    const leftRadius = clamp((leftValue - 0.3) * 1.5 + 0.3, 0.14, 0.95);
    const rightRadius = clamp((rightValue - 0.3) * 1.5 + 0.3, 0.14, 0.95);
    left.push({ x: centerX - leftRadius * maxRadius, y });
    right.unshift({ x: centerX + rightRadius * maxRadius, y });
  }

  const points = [...left, ...right];
  if (!points.length) return '';
  const commands = [`M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`];
  for (let index = 1; index < points.length; index += 1) {
    const point = points[index];
    const next = points[index + 1] ?? points[0];
    commands.push(
      `Q ${point.x.toFixed(1)} ${point.y.toFixed(1)} ${((point.x + next.x) / 2).toFixed(1)} ${((point.y + next.y) / 2).toFixed(1)}`,
    );
  }
  commands.push('Z');
  return commands.join(' ');
}

const goalShape = (goal: readonly number[]): ShapeProfile => ({ left: [...goal], right: [...goal] });

const touchesFromEvent = (event: GestureResponderEvent): Point[] =>
  [...event.nativeEvent.touches]
    .map((touch) => ({ x: touch.locationX, y: touch.locationY }))
    .sort((a, b) => a.x - b.x);

export function PotteryCanvas({
  shape,
  goal,
  width,
  height,
  sizeScale = 1,
  interactive = true,
  score = 0,
  passScore = 80,
  formingProgress = 1,
  onFormingProgressChange,
  onShapeChange,
  onTouchCountChange,
}: PotteryCanvasProps) {
  const [touches, setTouches] = useState<Point[]>([]);
  const snapshot = useRef<GestureSnapshot | null>(null);
  const shapeRef = useRef(shape);
  const progressRef = useRef(clamp(formingProgress, 0, 1));
  const wheelTurn = useRef(new Animated.Value(0)).current;
  const clayTurn = useRef(new Animated.Value(0)).current;
  const clipId = `pot-clip-${useId().replace(/:/g, '')}`;
  shapeRef.current = shape;
  progressRef.current = clamp(formingProgress, 0, 1);

  useEffect(() => {
    const rotation = Animated.loop(
      Animated.timing(wheelTurn, {
        toValue: 1,
        duration: 640,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    rotation.start();
    return () => rotation.stop();
  }, [wheelTurn]);

  useEffect(() => {
    const surfaceRotation = Animated.loop(
      Animated.timing(clayTurn, {
        toValue: 1,
        duration: 520,
        easing: Easing.linear,
        useNativeDriver: false,
        isInteraction: false,
      }),
    );
    surfaceRotation.start();
    return () => surfaceRotation.stop();
  }, [clayTurn]);

  const geometry = vesselGeometry(width, height, sizeScale, progressRef.current);
  const currentPath = useMemo(
    () => vesselPath(shape, width, height, sizeScale, formingProgress),
    [formingProgress, height, shape, sizeScale, width],
  );
  const targetPath = useMemo(
    () => vesselPath(goalShape(goal), width, height, sizeScale),
    [goal, height, sizeScale, width],
  );

  const beginGesture = (points: Point[]) => {
    setTouches(points);
    onTouchCountChange?.(points.length);
    if (points.length >= 2) {
      snapshot.current = {
        leftTouch: points[0],
        rightTouch: points[points.length - 1],
        shape: { left: [...shapeRef.current.left], right: [...shapeRef.current.right] },
        formingProgress: progressRef.current,
      };
    }
  };

  const updateGesture = (points: Point[]) => {
    setTouches(points);
    onTouchCountChange?.(points.length);
    if (points.length < 2) {
      snapshot.current = null;
      return;
    }
    if (!snapshot.current) {
      beginGesture(points);
      return;
    }

    const leftTouch = points[0];
    const rightTouch = points[points.length - 1];
    const supportsBothSides = hasOpposedSupports(
      leftTouch.x,
      rightTouch.x,
      geometry.centerX,
      width * 0.06,
    );
    if (!supportsBothSides) return;
    const toSegment = (y: number) => clamp(
      Math.round((1 - clamp((y - geometry.top) / (geometry.bottom - geometry.top), 0, 1)) * (SEGMENT_COUNT - 1)),
      0,
      SEGMENT_COUNT - 1,
    );
    const leftIndex = toSegment(leftTouch.y);
    const rightIndex = toSegment(rightTouch.y);
    const averageLift = (
      snapshot.current.leftTouch.y + snapshot.current.rightTouch.y
      - leftTouch.y - rightTouch.y
    ) / 2;
    const horizontalWork = (
      Math.abs(leftTouch.x - snapshot.current.leftTouch.x)
      + Math.abs(rightTouch.x - snapshot.current.rightTouch.x)
    ) / 2;
    const progressDelta = Math.max(0, averageLift / Math.max(1, height)) * 1.8
      + horizontalWork / Math.max(1, width) * 0.075;
    const nextProgress = advanceForming(snapshot.current.formingProgress, progressDelta);
    const next = deformShape(snapshot.current.shape, {
      left: {
        height: leftIndex / (SEGMENT_COUNT - 1),
        inward: ((leftTouch.x - snapshot.current.leftTouch.x) / width) * 3.2,
      },
      right: {
        height: rightIndex / (SEGMENT_COUNT - 1),
        inward: ((snapshot.current.rightTouch.x - rightTouch.x) / width) * 3.2,
      },
    });
    shapeRef.current = next;
    progressRef.current = nextProgress;
    snapshot.current = {
      leftTouch,
      rightTouch,
      shape: next,
      formingProgress: nextProgress,
    };
    onFormingProgressChange?.(nextProgress);
    onShapeChange?.(next, Math.round((leftIndex + rightIndex) / 2));
  };

  const endGesture = () => {
    snapshot.current = null;
    setTouches([]);
    onTouchCountChange?.(0);
  };

  const panResponder = useMemo(
    () => PanResponder.create({
      onStartShouldSetPanResponder: () => interactive,
      onMoveShouldSetPanResponder: (_, state) => interactive && state.numberActiveTouches > 0,
      onPanResponderGrant: (event) => beginGesture(touchesFromEvent(event)),
      onPanResponderStart: (event) => {
        const points = touchesFromEvent(event);
        if (points.length >= 2) updateGesture(points);
        else beginGesture(points);
      },
      onPanResponderMove: (event) => updateGesture(touchesFromEvent(event)),
      onPanResponderEnd: (event) => updateGesture(touchesFromEvent(event)),
      onPanResponderRelease: endGesture,
      onPanResponderTerminate: endGesture,
      onShouldBlockNativeResponder: () => true,
    }),
    // State is read through refs so Android keeps one uninterrupted touch stream.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [interactive, height, sizeScale, width],
  );

  const passing = score >= passScore;
  const rimRadius = Math.max(
    9,
    ((shape.left.at(-1) ?? 0.45) + (shape.right.at(-1) ?? 0.45)) * geometry.maxRadius * 0.5,
  );
  const spin = wheelTurn.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const wheelSize = Math.min(width * 0.92, height * 0.34);
  const wheelTop = geometry.bottom - wheelSize * 0.42;
  const clayTextureX = clayTurn.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [width * 0.14, width * 0.2, width * 0.14],
  });

  return (
    <View
      style={[styles.container, { width, height }]}
      {...(interactive ? panResponder.panHandlers : {})}
      accessibilityLabel="ろくろの粘土。左右の親指を置いて、近づけると締まり、離すと広がります"
    >
      <View
        pointerEvents="none"
        style={[
          styles.spinningWheel,
          {
            width: wheelSize,
            height: wheelSize,
            borderRadius: wheelSize / 2,
            left: (width - wheelSize) / 2,
            top: wheelTop - wheelSize * 0.34,
          },
        ]}
      >
        <Animated.View style={[styles.wheelMotion, { transform: [{ rotate: spin }] }]}>
          <View style={styles.wheelSweep} />
          <View style={[styles.wheelSweep, styles.wheelSweepOpposite]} />
        </Animated.View>
      </View>
      <Svg width={width} height={height} pointerEvents="none">
        <Defs>
          <ClipPath id={clipId}><Path d={currentPath} /></ClipPath>
          <LinearGradient id="clayShade" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#f3c98d" stopOpacity={0.16} />
            <Stop offset="0.14" stopColor="#c89058" stopOpacity={0.05} />
            <Stop offset="0.34" stopColor="#fff0c4" stopOpacity={0.12} />
            <Stop offset="0.48" stopColor="#fff6d5" stopOpacity={0.2} />
            <Stop offset="0.7" stopColor="#704528" stopOpacity={0.16} />
            <Stop offset="1" stopColor="#160e0a" stopOpacity={0.76} />
          </LinearGradient>
          <RadialGradient id="wetGlow" cx="48%" cy="38%" rx="56%" ry="72%">
            <Stop offset="0" stopColor="#fff9dc" stopOpacity={0.18} />
            <Stop offset="0.7" stopColor="#f7d99a" stopOpacity={0.03} />
            <Stop offset="1" stopColor="#23140d" stopOpacity={0.29} />
          </RadialGradient>
        </Defs>

        <Path
          d={targetPath}
          fill="none"
          stroke={passing ? '#e9d09b' : '#f1e2c2'}
          strokeOpacity={passing ? 0.62 : 0.16}
          strokeWidth={passing ? 2.2 : 1.1}
          strokeDasharray="5 7"
        />
        <Ellipse
          cx={width / 2}
          cy={geometry.bottom + 4}
          rx={geometry.maxRadius * 0.47}
          ry={height * 0.035}
          fill="#0b0907"
          opacity={0.5}
        />
        <G clipPath={`url(#${clipId})`}>
          <AnimatedSvgImage
            href={require('../../assets/clay-wet-realistic.png')}
            x={clayTextureX}
            y={geometry.top}
            width={width * 0.72}
            height={geometry.bottom - geometry.top}
            preserveAspectRatio="xMidYMid slice"
          />
          <Path d={currentPath} fill="url(#clayShade)" />
          <Path d={currentPath} fill="#825738" opacity={0.11} />
          <Path d={currentPath} fill="url(#wetGlow)" />
          {Array.from({ length: 27 }).map((_, index) => {
            const y = geometry.top + (geometry.bottom - geometry.top) * (index / 27);
            return (
              <Line
                key={index}
                x1={width * 0.21 + (index % 4) * 3}
                x2={width * 0.79 - ((index + 1) % 4) * 3}
                y1={y}
                y2={y + (index % 2 ? 0.7 : -0.7)}
                stroke={index % 3 ? '#513925' : '#fff1c8'}
                strokeOpacity={index % 3 ? 0.08 : 0.13}
                strokeWidth={index % 3 === 0 ? 0.8 : 0.45}
              />
            );
          })}
          {Array.from({ length: 12 }).map((_, index) => {
            const y = geometry.top + (geometry.bottom - geometry.top) * ((index + 0.45) / 12);
            const sweep = index % 2 === 0 ? 1 : -1;
            return (
              <Path
                key={`wet-${index}`}
                d={`M ${width * 0.18} ${y.toFixed(1)} Q ${width * (0.47 + sweep * 0.05)} ${(y + sweep * 5).toFixed(1)} ${width * 0.82} ${(y + sweep * 1.5).toFixed(1)}`}
                fill="none"
                stroke={index % 3 === 0 ? '#fff3cf' : '#3a2418'}
                strokeOpacity={index % 3 === 0 ? 0.22 : 0.13}
                strokeWidth={index % 3 === 0 ? 1.5 : 0.8}
              />
            );
          })}
          <Path
            d={`M ${width * 0.32} ${geometry.top + (geometry.bottom - geometry.top) * 0.18} Q ${width * 0.58} ${geometry.top + (geometry.bottom - geometry.top) * 0.12} ${width * 0.69} ${geometry.top + (geometry.bottom - geometry.top) * 0.31}`}
            fill="none"
            stroke="#fff8dc"
            strokeOpacity={0.2}
            strokeWidth={Math.max(2.2, width * 0.012)}
            strokeLinecap="round"
          />
        </G>
        <Path
          d={currentPath}
          fill="none"
          stroke={passing ? '#ead09b' : '#63462e'}
          strokeOpacity={passing ? 0.75 : 0.65}
          strokeWidth={passing ? 2 : 1.2}
        />
        {formingProgress > 0.18 && (
          <>
            <Ellipse
              cx={width / 2}
              cy={geometry.top + 1.5}
              rx={rimRadius * clamp(formingProgress * 1.5, 0.34, 1)}
              ry={Math.max(2, rimRadius * 0.16)}
              fill="#322219"
              stroke="#d9b379"
              strokeOpacity={0.72}
              strokeWidth={1.3}
            />
            <Ellipse
              cx={width / 2}
              cy={geometry.top + 2}
              rx={rimRadius * clamp(formingProgress * 1.2, 0.22, 0.79)}
              ry={Math.max(1.5, rimRadius * 0.09)}
              fill="#15100d"
              opacity={0.78}
            />
          </>
        )}
      </Svg>

      {interactive && touches.length < 2 && (
        <View pointerEvents="none" style={styles.touchHintLayer}>
          <View style={[styles.idleContact, { left: width * 0.09, top: height * 0.58 }]} />
          <View style={[styles.idleContact, { right: width * 0.09, top: height * 0.58 }]} />
        </View>
      )}

      {touches.slice(0, 2).map((touch, index) => (
        <React.Fragment key={`${index}-${touch.x.toFixed(0)}`}>
          <View
            pointerEvents="none"
            style={[
              styles.supportFinger,
              index === 0 ? styles.supportFingerLeft : styles.supportFingerRight,
              { left: touch.x - 34 + (index === 0 ? -20 : 20), top: touch.y - 17 },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.touchHalo,
              { left: touch.x - 28 + (index === 0 ? -12 : 12), top: touch.y - 28 },
            ]}
          >
            <View style={styles.touchRingOuter} />
            <View style={styles.touchRingMiddle} />
            <View style={styles.touchCore} />
          </View>
        </React.Fragment>
      ))}
    </View>
  );
}

export function TargetSilhouette({
  goal,
  width = 92,
  height = 72,
}: {
  goal: readonly number[];
  width?: number;
  height?: number;
}) {
  const path = vesselPath(goalShape(goal), width, height, 0.92);
  return (
    <Svg width={width} height={height} pointerEvents="none">
      <Path d={path} fill="#2d2925" stroke="#191817" strokeWidth={1.2} />
      <Path
        d={path}
        fill="none"
        stroke="#a7533a"
        strokeWidth={1.4}
        strokeDasharray="4 4"
        transform={`scale(1.14, 1) translate(${-width * 0.061}, 0)`}
        opacity={0.72}
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  container: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  spinningWheel: {
    position: 'absolute',
  },
  wheelMotion: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
  },
  wheelSweep: {
    position: 'absolute', width: '47%', height: 2, left: '50%', top: '49%',
    backgroundColor: 'rgba(248,229,186,0.3)', borderRadius: 2,
  },
  wheelSweepOpposite: { transform: [{ rotate: '180deg' }] },
  touchHintLayer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  supportFinger: {
    position: 'absolute', width: 68, height: 34, borderRadius: 22,
    backgroundColor: 'rgba(202,130,91,0.58)', borderWidth: 1,
    borderColor: 'rgba(255,211,172,0.46)',
    shadowColor: '#130904', shadowOpacity: 0.35, shadowRadius: 5,
  },
  supportFingerLeft: { transform: [{ rotate: '-14deg' }] },
  supportFingerRight: { transform: [{ rotate: '14deg' }] },
  idleContact: {
    position: 'absolute', width: 48, height: 48, borderRadius: 24,
    borderWidth: 1, borderColor: 'rgba(238,225,195,0.34)',
    backgroundColor: 'rgba(220,235,230,0.05)',
  },
  touchHintText: {
    position: 'absolute', bottom: '2%', color: 'rgba(242,229,204,0.78)',
    fontSize: 9, fontWeight: '500', letterSpacing: 2,
    textShadowColor: '#090604', textShadowRadius: 5,
  },
  touchHalo: {
    position: 'absolute', width: 56, height: 56, borderRadius: 28,
    borderWidth: 1, borderColor: 'rgba(240,230,205,0.62)',
    backgroundColor: 'rgba(205,229,224,0.08)', alignItems: 'center', justifyContent: 'center',
  },
  touchCore: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(248,238,212,0.78)' },
  touchRingOuter: {
    position: 'absolute', width: 68, height: 68, borderRadius: 34,
    borderWidth: 1, borderColor: 'rgba(231,239,229,0.22)',
  },
  touchRingMiddle: {
    position: 'absolute', width: 38, height: 38, borderRadius: 19,
    borderWidth: 1, borderColor: 'rgba(255,243,218,0.48)',
  },
});
