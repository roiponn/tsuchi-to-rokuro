// @ts-nocheck -- Run directly with Node's TypeScript type stripping; no Node typings required by Expo.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CHALLENGES,
  INITIAL_PROFILE,
  MAX_RADIUS,
  MIN_RADIUS,
  SEGMENT_COUNT,
  deformShape,
  describeFailure,
  getChallenge,
  scoreShape,
} from './game.ts';

const flatProfile = (left: number, right = left) => ({
  left: Array(SEGMENT_COUNT).fill(left),
  right: Array(SEGMENT_COUNT).fill(right),
});

test('profiles are bottom-to-top arrays with six authored challenges', () => {
  assert.equal(INITIAL_PROFILE.left.length, SEGMENT_COUNT);
  assert.equal(INITIAL_PROFILE.right.length, SEGMENT_COUNT);
  assert.equal(CHALLENGES.length, 6);
  for (const challenge of CHALLENGES) {
    assert.equal(challenge.profile.left.length, SEGMENT_COUNT);
    assert.equal(challenge.profile.right.length, SEGMENT_COUNT);
    assert.equal(challenge.timeLimitSeconds, 30);
  }
  assert.ok(CHALLENGES[0].profile.left[0] < CHALLENGES[0].profile.left.at(-1));
});

test('left and right thumbs deform their own local walls independently', () => {
  const original = flatProfile(0.5);
  const result = deformShape(original, {
    left: { height: 0.5, inward: 0.12, radius: 0.18 },
    right: { height: 0.8, inward: -0.1, radius: 0.12 },
    smoothing: 0,
  });

  assert.ok(result.left[12] < original.left[12], 'left thumb pinches the middle inward');
  assert.equal(result.right[12], original.right[12], 'right upper touch does not change middle');
  assert.ok(result.right[18] > original.right[18], 'right thumb expands the upper wall');
  assert.equal(result.left[0], original.left[0], 'remote foot stays unchanged');
  assert.deepEqual(original, flatProfile(0.5), 'input is immutable');
});

test('canvas segment-index input maps to the same bottom-to-top direction', () => {
  const original = flatProfile(0.5);
  const result = deformShape(original, {
    leftIndex: SEGMENT_COUNT - 1,
    rightIndex: 0,
    leftInward: 0.1,
    rightInward: -0.1,
    smoothing: 0,
  });

  assert.ok(result.left.at(-1) < 0.5, 'highest index pinches the rim');
  assert.equal(result.left[0], 0.5);
  assert.ok(result.right[0] > 0.5, 'index zero expands the foot');
  assert.equal(result.right.at(-1), 0.5);
});

test('deformation clamps extreme input and smooths neighbouring rows', () => {
  let profile = flatProfile(0.5);
  for (let index = 0; index < 20; index += 1) {
    profile = deformShape(profile, {
      left: { height: 0.5, inward: 99, radius: 0.08 },
      right: { height: 0.5, inward: -99, radius: 0.08 },
    });
  }

  assert.ok(Math.min(...profile.left) >= MIN_RADIUS);
  assert.ok(Math.max(...profile.right) <= MAX_RADIUS);
  assert.ok(profile.left[11] < profile.left[10], 'local smoothing creates a gradual shoulder');
  assert.ok(profile.right[11] > profile.right[10], 'expanded wall also has a gradual shoulder');
});

test('scoring is 75% silhouette and 25% symmetry on a 0-100 scale', () => {
  const target = flatProfile(0.5);
  assert.deepEqual(scoreShape(target, target), {
    total: 100,
    silhouette: 100,
    symmetry: 100,
    meanError: 0,
  });

  const asymmetric = flatProfile(0.5, 0.85);
  const result = scoreShape(asymmetric, target);
  assert.equal(result.silhouette, 32.7);
  assert.equal(result.symmetry, 0);
  assert.equal(result.total, 24.5);
  assert.ok(result.total >= 0 && result.total <= 100);
});

test('streak progression selects smaller, stricter challenges', () => {
  const opening = getChallenge(0);
  const middle = getChallenge(6);
  const expert = getChallenge(14);

  assert.equal(opening.id, 'oyako-bachi');
  assert.equal(middle.id, 'tsubo');
  assert.equal(expert.id, 'guinomi');
  assert.ok(opening.displayScale > middle.displayScale);
  assert.ok(middle.displayScale > expert.displayScale);
  assert.ok(opening.passScore < middle.passScore);
  assert.ok(middle.passScore < expert.passScore);
  assert.equal(getChallenge(Number.NaN).id, opening.id);
  assert.ok(getChallenge(1).displayScale < opening.displayScale);
});

test('untouched clay never satisfies any authored challenge', () => {
  for (const challenge of CHALLENGES) {
    assert.ok(
      scoreShape(INITIAL_PROFILE, challenge).total < challenge.passScore,
      `${challenge.name} must require deliberate shaping`,
    );
  }
});

test('master diagnoses shape-specific failure before generic timeout', () => {
  const target = flatProfile(0.5);
  assert.equal(describeFailure(flatProfile(0.72), target).cause, 'too-wide');
  assert.equal(describeFailure(flatProfile(0.3), target).cause, 'too-narrow');
  assert.equal(describeFailure(flatProfile(0.3, 0.7), target).cause, 'asymmetric');
  assert.equal(describeFailure(target, target, { timedOut: true }).cause, 'timeout');
});

test('invalid profiles fail early instead of producing NaN scores', () => {
  const malformed = { left: [0.5], right: [0.5] };
  assert.throws(() => deformShape(malformed, {}), RangeError);
  assert.throws(() => scoreShape(malformed, INITIAL_PROFILE), RangeError);
});
