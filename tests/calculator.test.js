'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const calc = require('../src/calculator.js');

test('calculateRating computes exact formula (((rk1 + rk2) / 2) * 0.4) + (currentAvg * 0.6)', () => {
  const res = calc.calculateRating({ rk1: 80, rk2: 90, currentAvg: 85 });
  // ((80 + 90)/2)*0.4 + 85*0.6 = 85*0.4 + 51 = 34 + 51 = 85
  assert.equal(res.midtermAvg, 85);
  assert.equal(res.midtermPart, 34);
  assert.equal(res.currentPart, 51);
  assert.equal(res.rating, 85);
  assert.equal(res.admitted, true);
  assert.equal(res.pointsToAdmission, 0);
  assert.equal(res.boostHints, null);
});

test('calculateRating handles unequal decimals and admission boundary', () => {
  const exact50 = calc.calculateRating({ rk1: 50, rk2: 50, currentAvg: 50 });
  assert.equal(exact50.rating, 50);
  assert.equal(exact50.admitted, true);
  assert.equal(exact50.pointsToAdmission, 0);

  const below50 = calc.calculateRating({ rk1: 40, rk2: 45, currentAvg: 52 });
  // (42.5 * 0.4) + (52 * 0.6) = 17 + 31.2 = 48.2
  assert.equal(below50.rating, 48.2);
  assert.equal(below50.admitted, false);
  assert.equal(below50.pointsToAdmission, 1.8);
  assert.ok(below50.boostHints);
  // neededRk2 = (50 - (40*0.2 + 52*0.6)) / 0.2 = (50 - 39.2) / 0.2 = 54
  assert.equal(below50.boostHints.neededRk2, 54);
  // neededCurrent = (50 - 17) / 0.6 = 55
  assert.equal(below50.boostHints.neededCurrent, 55);
});

test('calculateFinal computes (rating * 0.6) + (exam * 0.4) and grade scale', () => {
  const grade5 = calc.calculateFinal({ rating: 90, exam: 90 });
  assert.equal(grade5.finalScore, 90);
  assert.equal(grade5.gradeInfo.grade, 5);
  assert.equal(grade5.gradeInfo.status, 'excellent');

  const grade4 = calc.calculateFinal({ rating: 75, exam: 80 });
  // 45 + 32 = 77
  assert.equal(grade4.finalScore, 77);
  assert.equal(grade4.gradeInfo.grade, 4);
  assert.equal(grade4.gradeInfo.status, 'good');

  const grade3 = calc.calculateFinal({ rating: 60, exam: 60 });
  assert.equal(grade3.finalScore, 60);
  assert.equal(grade3.gradeInfo.grade, 3);
  assert.equal(grade3.gradeInfo.status, 'satisfactory');

  const boundary69 = calc.calculateFinal({ rating: 69, exam: 70 });
  // 41.4 + 28 = 69.4 -> 3 (50-69)
  assert.equal(boundary69.finalScore, 69.4);
  assert.equal(boundary69.gradeInfo.grade, 3);

  const failFinal = calc.calculateFinal({ rating: 50, exam: 40 });
  // 30 + 16 = 46 < 50
  assert.equal(failFinal.admitted, true);
  assert.equal(failFinal.finalScore, 46);
  assert.equal(failFinal.gradeInfo.grade, 2);
  assert.equal(failFinal.gradeInfo.status, 'fail');
});

test('calculateFinal enforces недопуск к экзамену when rating < 50 even if exam is 100', () => {
  const denied = calc.calculateFinal({ rating: 49.9, exam: 100 });
  assert.equal(denied.admitted, false);
  assert.equal(denied.gradeInfo.grade, null);
  assert.equal(denied.gradeInfo.status, 'not_admitted');
});

test('calculateRequiredExam covers guaranteed, achievable, impossible, and not_admitted', () => {
  // Guaranteed: rating = 90, target = 50 -> (50 - 54)/0.4 = -10 => 0
  const guaranteed = calc.calculateRequiredExam({ rating: 90, targetScore: 50 });
  assert.equal(guaranteed.status, 'guaranteed');
  assert.equal(guaranteed.achievable, true);
  assert.equal(guaranteed.requiredExam, 0);

  // Achievable exact: rating = 85, target = 90 -> (90 - 51)/0.4 = 97.5
  const achievable = calc.calculateRequiredExam({ rating: 85, targetScore: 90 });
  assert.equal(achievable.status, 'achievable');
  assert.equal(achievable.achievable, true);
  assert.equal(achievable.requiredExam, 97.5);
  assert.equal(achievable.resultingFinal, 90);

  // Exact boundary 100: rating = 50, target = 70 -> (70 - 30)/0.4 = 100
  const exact100 = calc.calculateRequiredExam({ rating: 50, targetScore: 70 });
  assert.equal(exact100.status, 'achievable');
  assert.equal(exact100.requiredExam, 100);

  // Impossible: rating = 55, target = 90 -> (90 - 33)/0.4 = 142.5 > 100
  const impossible = calc.calculateRequiredExam({ rating: 55, targetScore: 90 });
  assert.equal(impossible.status, 'impossible');
  assert.equal(impossible.achievable, false);
  assert.equal(impossible.requiredExam, null);
  assert.equal(impossible.rawRequiredExam, 142.5);
  assert.equal(impossible.maxPossibleFinal, 73);

  // Not admitted: rating = 49, target = 50
  const notAdmitted = calc.calculateRequiredExam({ rating: 49, targetScore: 50 });
  assert.equal(notAdmitted.status, 'not_admitted');
  assert.equal(notAdmitted.achievable, false);
});

test('calculateGradeTargets returns targets for grades 3, 4, and 5', () => {
  const targets = calc.calculateGradeTargets(75);
  assert.equal(targets.length, 3);
  assert.deepEqual(
    targets.map((t) => ({ grade: t.grade, targetScore: t.targetScore, req: t.calc.requiredExam })),
    [
      { grade: 3, targetScore: 50, req: 12.5 },
      { grade: 4, targetScore: 70, req: 62.5 },
      { grade: 5, targetScore: 90, req: null } // (90 - 45)/0.4 = 112.5 > 100
    ]
  );
});

test('parseScoreInput handles commas, dots, whitespace, and invalid bounds', () => {
  assert.deepEqual(calc.parseScoreInput(' 85,5 '), {
    valid: true,
    empty: false,
    value: 85.5,
    error: null
  });
  assert.deepEqual(calc.parseScoreInput('100'), {
    valid: true,
    empty: false,
    value: 100,
    error: null
  });
  assert.equal(calc.parseScoreInput('').valid, false);
  assert.equal(calc.parseScoreInput('-1').valid, false);
  assert.equal(calc.parseScoreInput('100.1').valid, false);
  assert.equal(calc.parseScoreInput('abc').valid, false);
});
