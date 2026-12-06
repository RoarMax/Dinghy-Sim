/**
 * @file tacticalCompass.test.ts
 * @author Dónal Ruaidhrí Maxwell
 *
 * First coding project note:
 * Testing 0°/360° compass wraparound saved me from weird jumps when sailing due North!
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTacticalCompassData,
  headingToCardinal,
  signedAngleDiffDeg,
} from './tacticalCompass';

test('signedAngleDiffDeg wraps cleanly across 0/360 north boundary', () => {
  assert.equal(signedAngleDiffDeg(5, 355), 10);
  assert.equal(signedAngleDiffDeg(355, 5), -10);
  assert.equal(signedAngleDiffDeg(0, 0), 0);
  assert.equal(headingToCardinal(358), 'N');
  assert.equal(headingToCardinal(315), 'NW');
  assert.equal(headingToCardinal(135), 'SE');
});

test('upwind starboard tack reads right shift as LIFT and left shift as HEADER with TACK callout', () => {
  const lifted = computeTacticalCompassData(
    {
      heading: (322 * Math.PI) / 180,
      trueWindDirDeg: 8,
      twaDeg: 46,
      awaDeg: 32,
      bearingToMarkDeg: 0,
    },
    0,
  );
  assert.equal(lifted.tack, 'STBD');
  assert.equal(lifted.isDownwind, false);
  assert.equal(lifted.shiftStatus, 'LIFT');
  assert.equal(lifted.liftHeaderDeg, 8);
  assert.equal(lifted.advice, 'HOLD');

  const headed = computeTacticalCompassData(
    {
      heading: (306 * Math.PI) / 180,
      trueWindDirDeg: 352,
      twaDeg: 46,
      awaDeg: 32,
      bearingToMarkDeg: 0,
    },
    0,
  );
  assert.equal(headed.shiftStatus, 'HEADER');
  assert.equal(headed.liftHeaderDeg, -8);
  assert.equal(headed.advice, 'TACK');
  assert.equal(Math.round(headed.oppositeTackHeadingDeg), 38);
});

test('upwind port tack reads left shift as LIFT and right shift as HEADER', () => {
  const lifted = computeTacticalCompassData(
    {
      heading: (38 * Math.PI) / 180,
      trueWindDirDeg: 353,
      twaDeg: -46,
      awaDeg: -31,
      bearingToMarkDeg: 0,
    },
    0,
  );
  assert.equal(lifted.tack, 'PORT');
  assert.equal(lifted.shiftStatus, 'LIFT');
  assert.equal(lifted.liftHeaderDeg, 7);
  assert.equal(lifted.advice, 'HOLD');

  const headed = computeTacticalCompassData(
    {
      heading: (54 * Math.PI) / 180,
      trueWindDirDeg: 7,
      twaDeg: -46,
      awaDeg: -31,
      bearingToMarkDeg: 0,
    },
    0,
  );
  assert.equal(headed.shiftStatus, 'HEADER');
  assert.equal(headed.liftHeaderDeg, -7);
  assert.equal(headed.advice, 'TACK');
});

test('downwind gybes invert header/lift sign relative to upwind and call GYBE on big headers', () => {
  const stbdGybeLift = computeTacticalCompassData(
    {
      heading: (208 * Math.PI) / 180,
      trueWindDirDeg: 353,
      twaDeg: 145,
      awaDeg: 120,
      bearingToMarkDeg: 180,
    },
    0,
  );
  assert.equal(stbdGybeLift.isDownwind, true);
  assert.equal(stbdGybeLift.shiftStatus, 'LIFT');
  assert.equal(stbdGybeLift.liftHeaderDeg, 7);

  const stbdGybeHeader = computeTacticalCompassData(
    {
      heading: (222 * Math.PI) / 180,
      trueWindDirDeg: 7,
      twaDeg: 145,
      awaDeg: 120,
      bearingToMarkDeg: 180,
    },
    0,
  );
  assert.equal(stbdGybeHeader.shiftStatus, 'HEADER');
  assert.equal(stbdGybeHeader.liftHeaderDeg, -7);
  assert.equal(stbdGybeHeader.advice, 'GYBE');

  const portGybeLift = computeTacticalCompassData(
    {
      heading: (151 * Math.PI) / 180,
      trueWindDirDeg: 6,
      twaDeg: -145,
      awaDeg: -120,
      bearingToMarkDeg: 180,
    },
    0,
  );
  assert.equal(portGybeLift.shiftStatus, 'LIFT');
  assert.equal(portGybeLift.liftHeaderDeg, 6);
});
