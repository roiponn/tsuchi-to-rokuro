/**
 * Pure pottery game rules. All profile arrays run from the foot (index 0) to
 * the rim (index SEGMENT_COUNT - 1), and store positive distances from the
 * wheel's centre line. Keeping this module free of React Native APIs makes it
 * deterministic and cheap to exercise while tuning touch input.
 */

export const SEGMENT_COUNT = 24;

export const MIN_RADIUS = 0.14;
export const MAX_RADIUS = 0.9;

/** The four visually distinct steps of throwing one piece on the wheel. */
export type FormingStage = 'lump' | 'cylinder' | 'body' | 'rim';

/**
 * Progress at which the clay has enough height for each later operation.
 * Keeping these values here lets the renderer and instructions use the same
 * language without coupling the game rules to React Native.
 */
export const FORMING_STAGE_START = Object.freeze({
  cylinder: 0.24,
  body: 0.5,
  rim: 0.82,
} as const);

export interface ShapeProfile {
  /** Distance from centre to the left wall, bottom-to-top. */
  readonly left: readonly number[];
  /** Distance from centre to the right wall, bottom-to-top. */
  readonly right: readonly number[];
}

export interface Challenge {
  readonly id: string;
  readonly name: string;
  readonly hint: string;
  readonly profile: ShapeProfile;
  /** Relative size used by the renderer; later challenges are physically smaller. */
  readonly displayScale: number;
  /** Minimum total score required to put the pot on the shelf. */
  readonly passScore: number;
  readonly unlockStreak: number;
  readonly timeLimitSeconds: 30;
}

export interface ThumbContact {
  /** Normalised height: 0 is the foot and 1 is the rim. */
  readonly height: number;
  /** Positive pinches inward, negative pushes outward. One update is clamped. */
  readonly inward: number;
  /** Normalised vertical area affected by this thumb. */
  readonly radius?: number;
  /** Optional 0..1 multiplier for platforms that expose pressure. */
  readonly pressure?: number;
}

export interface DeformationInput {
  readonly left?: ThumbContact | null;
  readonly right?: ThumbContact | null;
  /** Segment-index form used by the canvas gesture adapter. */
  readonly leftIndex?: number;
  readonly rightIndex?: number;
  readonly leftInward?: number;
  readonly rightInward?: number;
  /** 0 leaves the input crisp; 1 gives the strongest clay-like relaxation. */
  readonly smoothing?: number;
}

export interface ShapeScore {
  readonly total: number;
  readonly silhouette: number;
  readonly symmetry: number;
  /** Mean absolute wall error, in the profile's normalised units. */
  readonly meanError: number;
}

export type FailureCause =
  | 'timeout'
  | 'too-wide'
  | 'too-narrow'
  | 'asymmetric'
  | 'rim'
  | 'foot'
  | 'rough';

export interface FailureFeedback {
  readonly cause: FailureCause;
  readonly message: string;
}

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

const round1 = (value: number): number => Math.round(value * 10) / 10;
const round3 = (value: number): number => Math.round(value * 1_000) / 1_000;

const symmetric = (radii: readonly number[]): ShapeProfile => {
  if (radii.length !== SEGMENT_COUNT) {
    throw new RangeError(`A profile must contain ${SEGMENT_COUNT} segments.`);
  }
  return { left: [...radii], right: [...radii] };
};

const freezeProfile = (profile: ShapeProfile): ShapeProfile =>
  Object.freeze({
    left: Object.freeze([...profile.left]),
    right: Object.freeze([...profile.right]),
  });

/**
 * A centred, squat mound of wet clay from which every challenge begins.
 * The renderer compresses it vertically while forming progress is near zero;
 * the taper here supplies the rounded mound silhouette instead of resembling
 * an already-thrown vessel.
 */
export const INITIAL_PROFILE: ShapeProfile = freezeProfile(
  symmetric([
    0.36, 0.42, 0.5, 0.58, 0.65, 0.7,
    0.73, 0.74, 0.74, 0.72, 0.69, 0.65,
    0.6, 0.55, 0.5, 0.46, 0.43, 0.4,
    0.38, 0.36, 0.35, 0.34, 0.34, 0.35,
  ]),
);

/** Returns the instruction/rendering phase for normalised 0..1 progress. */
export function formingStage(progress: number): FormingStage {
  const safeProgress = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  if (safeProgress < FORMING_STAGE_START.cylinder) return 'lump';
  if (safeProgress < FORMING_STAGE_START.body) return 'cylinder';
  if (safeProgress < FORMING_STAGE_START.rim) return 'body';
  return 'rim';
}

/**
 * Advances throwing progress from a simultaneous upward two-thumb pull.
 * `pullDelta` is a normalised upward distance (positive is up). Downward or
 * invalid motion never undoes work, and one frame is capped to avoid a touch
 * discontinuity instantly completing the piece.
 */
export function advanceForming(progress: number, pullDelta: number): number {
  const safeProgress = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  const upwardPull = clamp(Number.isFinite(pullDelta) ? pullDelta : 0, 0, 0.2);
  return round3(clamp(safeProgress + upwardPull, 0, 1));
}

/** True only when two contacts brace opposite sides of the wheel centre. */
export function hasOpposedSupports(
  leftX: number,
  rightX: number,
  centreX: number,
  minimumClearance: number,
): boolean {
  if (![leftX, rightX, centreX, minimumClearance].every(Number.isFinite)) return false;
  const clearance = Math.max(0, minimumClearance);
  return leftX < centreX - clearance && rightX > centreX + clearance;
}

const BASE_CHALLENGES: readonly Challenge[] = [
  {
    id: 'oyako-bachi',
    name: 'おおらか鉢',
    hint: '上へ向かって、のびのび広げよう',
    profile: freezeProfile(symmetric([
      0.3, 0.34, 0.39, 0.45, 0.51, 0.56,
      0.6, 0.63, 0.65, 0.67, 0.68, 0.69,
      0.69, 0.69, 0.68, 0.67, 0.66, 0.65,
      0.64, 0.63, 0.63, 0.64, 0.66, 0.68,
    ])),
    displayScale: 1.08,
    passScore: 72,
    unlockStreak: 0,
    timeLimitSeconds: 30,
  },
  {
    id: 'fukabachi',
    name: '深鉢',
    hint: '胴を丸く、口を少し締めよう',
    profile: freezeProfile(symmetric([
      0.29, 0.33, 0.39, 0.47, 0.54, 0.59,
      0.62, 0.64, 0.65, 0.65, 0.64, 0.63,
      0.61, 0.59, 0.57, 0.56, 0.55, 0.55,
      0.54, 0.53, 0.52, 0.51, 0.51, 0.52,
    ])),
    displayScale: 1,
    passScore: 82,
    unlockStreak: 2,
    timeLimitSeconds: 30,
  },
  {
    id: 'yunomi',
    name: '湯のみ',
    hint: 'まっすぐ薄く、口縁を整えよう',
    profile: freezeProfile(symmetric([
      0.28, 0.3, 0.34, 0.38, 0.41, 0.43,
      0.44, 0.45, 0.45, 0.45, 0.45, 0.45,
      0.45, 0.45, 0.45, 0.45, 0.45, 0.45,
      0.45, 0.45, 0.45, 0.45, 0.46, 0.47,
    ])),
    displayScale: 0.93,
    passScore: 92,
    unlockStreak: 4,
    timeLimitSeconds: 30,
  },
  {
    id: 'tsubo',
    name: '丸壺',
    hint: '胴をふくらませ、首をきゅっと',
    profile: freezeProfile(symmetric([
      0.27, 0.31, 0.38, 0.47, 0.56, 0.63,
      0.68, 0.71, 0.72, 0.71, 0.69, 0.65,
      0.6, 0.54, 0.47, 0.4, 0.34, 0.3,
      0.28, 0.28, 0.29, 0.3, 0.31, 0.32,
    ])),
    displayScale: 0.86,
    passScore: 89,
    unlockStreak: 6,
    timeLimitSeconds: 30,
  },
  {
    id: 'ichirin-zashi',
    name: '一輪挿し',
    hint: '小さな肩と細い首をつくろう',
    profile: freezeProfile(symmetric([
      0.25, 0.28, 0.34, 0.43, 0.51, 0.56,
      0.58, 0.57, 0.53, 0.47, 0.4, 0.34,
      0.29, 0.26, 0.24, 0.23, 0.23, 0.23,
      0.23, 0.23, 0.23, 0.24, 0.25, 0.26,
    ])),
    displayScale: 0.78,
    passScore: 91,
    unlockStreak: 8,
    timeLimitSeconds: 30,
  },
  {
    id: 'guinomi',
    name: 'ぐい呑み',
    hint: '小さな輪郭を左右ぴたりと',
    profile: freezeProfile(symmetric([
      0.24, 0.27, 0.31, 0.35, 0.38, 0.4,
      0.41, 0.41, 0.41, 0.41, 0.41, 0.41,
      0.41, 0.41, 0.41, 0.4, 0.4, 0.4,
      0.4, 0.4, 0.41, 0.42, 0.43, 0.45,
    ])),
    displayScale: 0.7,
    passScore: 93,
    unlockStreak: 10,
    timeLimitSeconds: 30,
  },
] as const;

/** Six authored targets in increasing precision order. */
export const CHALLENGES: readonly Challenge[] = Object.freeze(BASE_CHALLENGES);

/**
 * Selects the current challenge and continues tightening it after the sixth.
 * A fresh object is returned so callers can safely show the derived values.
 */
export function getChallenge(streak: number): Challenge {
  const safeStreak = Math.max(0, Math.floor(Number.isFinite(streak) ? streak : 0));
  let selected = CHALLENGES[0];

  for (const candidate of CHALLENGES) {
    if (candidate.unlockStreak <= safeStreak) selected = candidate;
  }

  const extraWins = Math.max(0, safeStreak - selected.unlockStreak);
  return {
    ...selected,
    displayScale: round3(selected.displayScale * Math.max(0.84, 1 - extraWins * 0.015)),
    passScore: Math.min(97, selected.passScore + Math.floor(extraWins / 2)),
  };
}

function assertProfile(profile: ShapeProfile): void {
  if (profile.left.length !== SEGMENT_COUNT || profile.right.length !== SEGMENT_COUNT) {
    throw new RangeError(`Both profile walls must contain ${SEGMENT_COUNT} segments.`);
  }
}

function relaxLocal(
  values: number[],
  influence: readonly number[],
  amount: number,
): number[] {
  if (amount <= 0) return values;
  let result = values;

  // Two restrained passes soften finger-shaped dents without moving distant clay.
  for (let pass = 0; pass < 2; pass += 1) {
    const previous = result;
    result = previous.map((value, index) => {
      if (influence[index] < 0.015 || index === 0 || index === SEGMENT_COUNT - 1) {
        return value;
      }
      const neighbourMean = (previous[index - 1] + previous[index + 1]) / 2;
      const blend = amount * 0.18 * Math.min(1, influence[index] * 2);
      return clamp(value + (neighbourMean - value) * blend, MIN_RADIUS, MAX_RADIUS);
    });
  }

  return result;
}

function deformWall(
  wall: readonly number[],
  contact: ThumbContact | null | undefined,
  smoothing: number,
): number[] {
  if (!contact) return [...wall];

  const centre = clamp(contact.height, 0, 1) * (SEGMENT_COUNT - 1);
  const radius = clamp(contact.radius ?? 0.16, 0.06, 0.32) * (SEGMENT_COUNT - 1);
  const pressure = clamp(contact.pressure ?? 1, 0, 1);
  const delta = clamp(contact.inward, -0.18, 0.18) * pressure;
  const influence = wall.map((_, index) => {
    const distance = Math.abs(index - centre) / radius;
    if (distance >= 1) return 0;
    // Raised cosine has a finite footprint, so one thumb never changes remote rows.
    return (1 + Math.cos(Math.PI * distance)) / 2;
  });

  const deformed = wall.map((value, index) =>
    clamp(value - delta * influence[index], MIN_RADIUS, MAX_RADIUS),
  );
  return relaxLocal(deformed, influence, smoothing);
}

/**
 * Applies one frame of independent left/right thumb input. The input profile is
 * never mutated, which keeps React state updates and replay tests predictable.
 */
export function deformShape(profile: ShapeProfile, input: DeformationInput): ShapeProfile {
  assertProfile(profile);
  const smoothing = clamp(input.smoothing ?? 0.65, 0, 1);
  const indexedLeft = input.leftIndex === undefined ? undefined : {
    height: input.leftIndex / (SEGMENT_COUNT - 1),
    inward: input.leftInward ?? 0,
  };
  const indexedRight = input.rightIndex === undefined ? undefined : {
    height: input.rightIndex / (SEGMENT_COUNT - 1),
    inward: input.rightInward ?? 0,
  };
  return {
    left: deformWall(profile.left, input.left ?? indexedLeft, smoothing),
    right: deformWall(profile.right, input.right ?? indexedRight, smoothing),
  };
}

function targetProfile(target: ShapeProfile | Challenge): ShapeProfile {
  return 'profile' in target ? target.profile : target;
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** 75% silhouette proximity plus 25% bilateral symmetry, returned on 0..100. */
export function scoreShape(
  profile: ShapeProfile,
  target: ShapeProfile | Challenge,
): ShapeScore {
  const expected = targetProfile(target);
  assertProfile(profile);
  assertProfile(expected);

  const errors = profile.left.map((value, index) => Math.abs(value - expected.left[index]));
  errors.push(...profile.right.map((value, index) => Math.abs(value - expected.right[index])));
  const meanError = mean(errors);
  const asymmetry = mean(profile.left.map((value, index) => Math.abs(value - profile.right[index])));

  // 0.26 keeps the opening clay visibly below the pass line while remaining
  // forgiving enough for broad thumb input. Later pass scores add precision.
  const silhouette = clamp((1 - meanError / 0.26) * 100, 0, 100);
  const symmetry = clamp((1 - asymmetry / 0.35) * 100, 0, 100);
  const total = silhouette * 0.75 + symmetry * 0.25;

  return {
    total: round1(total),
    silhouette: round1(silhouette),
    symmetry: round1(symmetry),
    meanError: Math.round(meanError * 10_000) / 10_000,
  };
}

export interface FailureOptions {
  readonly timedOut?: boolean;
}

/** Picks one short, playful master's reaction from the pot's dominant error. */
export function describeFailure(
  profile: ShapeProfile,
  target: ShapeProfile | Challenge,
  options: FailureOptions = {},
): FailureFeedback {
  const expected = targetProfile(target);
  assertProfile(profile);
  assertProfile(expected);

  const signedWidthErrors = profile.left.map((left, index) =>
    (left + profile.right[index]) - (expected.left[index] + expected.right[index]),
  );
  const widthError = mean(signedWidthErrors);
  const asymmetry = mean(profile.left.map((left, index) => Math.abs(left - profile.right[index])));
  const rimError = mean(signedWidthErrors.slice(-3));
  const footError = mean(signedWidthErrors.slice(0, 4));
  const localRimError = rimError - widthError;
  const localFootError = footError - widthError;
  const roughness = mean(profile.left.slice(1, -1).map((value, index) => {
    const row = index + 1;
    return Math.abs(value - (profile.left[row - 1] + profile.left[row + 1]) / 2)
      + Math.abs(profile.right[row] - (profile.right[row - 1] + profile.right[row + 1]) / 2);
  }));

  if (asymmetry > 0.11) {
    return { cause: 'asymmetric', message: 'こらこら、器まで盆踊りを始めておるぞ！' };
  }
  if (localRimError > 0.13) {
    return { cause: 'rim', message: '口が大あくびじゃ！ 茶まで逃げ出すぞい！' };
  }
  if (localRimError < -0.13) {
    return { cause: 'rim', message: '口を締めすぎじゃ！ 小豆も入らんぞ！' };
  }
  if (localFootError < -0.13) {
    return { cause: 'foot', message: '足もとが頼りない！ わしより先に腰を抜かすでない！' };
  }
  if (widthError > 0.11) {
    return { cause: 'too-wide', message: '広げすぎじゃ！ それでは器でなく土の座布団じゃ！' };
  }
  if (widthError < -0.11) {
    return { cause: 'too-narrow', message: '締めすぎじゃ！ 器が糸のようになっておる！' };
  }
  if (roughness > 0.055) {
    return { cause: 'rough', message: 'でこぼこじゃ！ 粘土に山脈を作るでない！' };
  }
  if (options.timedOut) {
    return { cause: 'timeout', message: '時間じゃ！ 粘土だけがのんびりしておったな！' };
  }
  return { cause: 'rough', message: '惜しい！ ろくろと息を合わせて、もう一丁じゃ！' };
}
