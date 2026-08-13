import React, { useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, PanResponder, StyleSheet, Text, View } from 'react-native';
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

import { deformShape, SEGMENT_COUNT, ShapeProfile } from '../game';

type Point = { x: number; y: number };
type GestureSnapshot = { leftTouch: Point; rightTouch: Point; shape: ShapeProfile };

type PotteryCanvasProps = {
  shape: ShapeProfile;
  goal: readonly number[];
  width: number;
  height: number;
  sizeScale?: number;
  interactive?: boolean;
  score?: number;
  passScore?: number;
  onShapeChange?: (shape: ShapeProfile, activeSegment: number) => void;
  onTouchCountChange?: (count: number) => void;
};

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

function vesselGeometry(width: number, height: number, scale: number) {
  return {
    centerX: width / 2,
    top: height * (0.21 + (1 - scale) * 0.16),
    bottom: height * 0.82,
    maxRadius: width * 0.38 * scale,
  };
}

function vesselPath(shape: ShapeProfile, width: number, height: number, scale: number) {
  const { centerX, top, bottom, maxRadius } = vesselGeometry(width, height, scale);
  const step = (bottom - top) / Math.max(1, shape.left.length - 1);
  const left: Point[] = [];
  const right: Point[] = [];

  for (let index = shape.left.length - 1; index >= 0; index -= 1) {
    const y = top + (shape.left.length - 1 - index) * step;
    const leftRadius = clamp((shape.left[index] - 0.3) * 1.5 + 0.3, 0.14, 0.95);
    const rightRadius = clamp((shape.right[index] - 0.3) * 1.5 + 0.3, 0.14, 0.95);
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
  onShapeChange,
  onTouchCountChange,
}: PotteryCanvasProps) {
  const [touches, setTouches] = useState<Point[]>([]);
  const snapshot = useRef<GestureSnapshot | null>(null);
  const shapeRef = useRef(shape);
  shapeRef.current = shape;

  const geometry = vesselGeometry(width, height, sizeScale);
  const currentPath = useMemo(
    () => vesselPath(shape, width, height, sizeScale),
    [height, shape, sizeScale, width],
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
    const toSegment = (y: number) => clamp(
      Math.round((1 - clamp((y - geometry.top) / (geometry.bottom - geometry.top), 0, 1)) * (SEGMENT_COUNT - 1)),
      0,
      SEGMENT_COUNT - 1,
    );
    const leftIndex = toSegment(leftTouch.y);
    const rightIndex = toSegment(rightTouch.y);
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
    snapshot.current = { leftTouch, rightTouch, shape: next };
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

  return (
    <View
      style={[styles.container, { width, height }]}
      {...(interactive ? panResponder.panHandlers : {})}
      accessibilityLabel="ろくろの粘土。左右の親指を置いて、近づけると締まり、離すと広がります"
    >
      <Svg width={width} height={height} pointerEvents="none">
        <Defs>
          <ClipPath id="potClip"><Path d={currentPath} /></ClipPath>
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
        <G clipPath="url(#potClip)">
          <SvgImage
            href={require('../../assets/clay-wet-realistic.png')}
            x={width * 0.18}
            y={geometry.top}
            width={width * 0.64}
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
        </G>
        <Path
          d={currentPath}
          fill="none"
          stroke={passing ? '#ead09b' : '#63462e'}
          strokeOpacity={passing ? 0.75 : 0.65}
          strokeWidth={passing ? 2 : 1.2}
        />
        <Ellipse
          cx={width / 2}
          cy={geometry.top + 1.5}
          rx={rimRadius}
          ry={Math.max(3, rimRadius * 0.16)}
          fill="#322219"
          stroke="#d9b379"
          strokeOpacity={0.72}
          strokeWidth={1.3}
        />
        <Ellipse
          cx={width / 2}
          cy={geometry.top + 2}
          rx={rimRadius * 0.79}
          ry={Math.max(2, rimRadius * 0.09)}
          fill="#15100d"
          opacity={0.78}
        />
      </Svg>

      {interactive && touches.length < 2 && (
        <View pointerEvents="none" style={styles.touchHintLayer}>
          <View style={[styles.idleContact, { left: width * 0.19, top: height * 0.56 }]} />
          <View style={[styles.idleContact, { right: width * 0.19, top: height * 0.56 }]} />
        </View>
      )}

      {touches.slice(0, 2).map((touch, index) => (
        <View
          key={`${index}-${touch.x.toFixed(0)}`}
          pointerEvents="none"
          style={[styles.touchHalo, { left: touch.x - 28, top: touch.y - 28 }]}
        >
          <View style={styles.touchRingOuter} />
          <View style={styles.touchRingMiddle} />
          <View style={styles.touchCore} />
        </View>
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
  touchHintLayer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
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
