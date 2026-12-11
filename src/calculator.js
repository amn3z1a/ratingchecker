(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RatingCalculator = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ADMISSION_THRESHOLD = 50;
  var GRADE_THRESHOLDS = [
    { grade: 3, min: 50, max: 69, rangeLabel: '50–69', label: 'Удовлетворительно' },
    { grade: 4, min: 70, max: 89, rangeLabel: '70–89', label: 'Хорошо' },
    { grade: 5, min: 90, max: 100, rangeLabel: '90–100', label: 'Отлично' }
  ];

  function fixFloat(value) {
    return Math.round(value * 1e9) / 1e9;
  }

  function roundTo(value, decimals) {
    if (decimals === undefined) decimals = 2;
    var factor = Math.pow(10, decimals);
    return Math.round(fixFloat(value) * factor) / factor;
  }

  function formatScore(value, decimals) {
    if (value === null || value === undefined || Number.isNaN(value)) {
      return '—';
    }
    if (decimals === undefined) decimals = 1;
    var rounded = roundTo(value, decimals);
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(decimals).replace(/\.?0+$/, '');
  }

  /**
   * Parses and validates a score input (supports comma or dot decimal separator).
   */
  function parseScoreInput(raw) {
    if (raw === null || raw === undefined) {
      return { valid: false, empty: true, value: null, error: 'Введите значение от 0 до 100' };
    }
    var str = String(raw).trim().replace(',', '.');
    if (str === '') {
      return { valid: false, empty: true, value: null, error: 'Введите значение от 0 до 100' };
    }
    var num = Number(str);
    if (!Number.isFinite(num)) {
      return { valid: false, empty: false, value: null, error: 'Введите корректное число' };
    }
    if (num < 0 || num > 100) {
      return { valid: false, empty: false, value: num, error: 'Балл должен быть от 0 до 100' };
    }
    return { valid: true, empty: false, value: fixFloat(num), error: null };
  }

  /**
   * Formula 1: (((rk1 + rk2) / 2) * 0.4) + (currentAvg * 0.6)
   */
  function calculateRating(params) {
    var rk1 = fixFloat(Number(params.rk1));
    var rk2 = fixFloat(Number(params.rk2));
    var currentAvg = fixFloat(Number(params.currentAvg));

    var midtermAvg = fixFloat((rk1 + rk2) / 2);
    var midtermPart = fixFloat(midtermAvg * 0.4);
    var currentPart = fixFloat(currentAvg * 0.6);
    var rating = fixFloat(midtermPart + currentPart);
    var admitted = rating >= ADMISSION_THRESHOLD;
    var pointsToAdmission = admitted ? 0 : fixFloat(ADMISSION_THRESHOLD - rating);

    var boostHints = null;
    if (!admitted) {
      var neededRk2 = fixFloat((ADMISSION_THRESHOLD - (rk1 * 0.2 + currentAvg * 0.6)) / 0.2);
      var neededRk1 = fixFloat((ADMISSION_THRESHOLD - (rk2 * 0.2 + currentAvg * 0.6)) / 0.2);
      var neededCurrent = fixFloat((ADMISSION_THRESHOLD - midtermPart) / 0.6);

      boostHints = {
        pointsMissing: pointsToAdmission,
        neededRk1: neededRk1 <= 100 ? Math.max(0, neededRk1) : null,
        neededRk2: neededRk2 <= 100 ? Math.max(0, neededRk2) : null,
        neededCurrent: neededCurrent <= 100 ? Math.max(0, neededCurrent) : null
      };
    }

    return {
      rk1: rk1,
      rk2: rk2,
      currentAvg: currentAvg,
      midtermAvg: midtermAvg,
      midtermPart: midtermPart,
      currentPart: currentPart,
      rating: rating,
      admitted: admitted,
      pointsToAdmission: pointsToAdmission,
      boostHints: boostHints
    };
  }

  /**
   * Wraps a direct rating value with admission metadata.
   */
  function evaluateDirectRating(ratingInput) {
    var rating = fixFloat(Number(ratingInput));
    var admitted = rating >= ADMISSION_THRESHOLD;
    var pointsToAdmission = admitted ? 0 : fixFloat(ADMISSION_THRESHOLD - rating);

    return {
      rk1: null,
      rk2: null,
      currentAvg: null,
      midtermAvg: null,
      midtermPart: null,
      currentPart: null,
      rating: rating,
      admitted: admitted,
      pointsToAdmission: pointsToAdmission,
      boostHints: admitted ? null : { pointsMissing: pointsToAdmission }
    };
  }

  /**
   * Maps final score & admission flag to university grade (3 / 4 / 5) or fail / not admitted.
   */
  function getGradeInfo(finalScore, admitted) {
    var score = fixFloat(finalScore);
    if (!admitted) {
      return {
        grade: null,
        shortLabel: 'Недопуск',
        label: 'Недопуск к экзамену',
        rangeLabel: 'рейтинг < 50',
        status: 'not_admitted',
        description: 'Рейтинг ниже 50 баллов — студент не допускается к сдаче экзамена.'
      };
    }

    if (score < 50) {
      return {
        grade: 2,
        shortLabel: '2',
        label: 'Неудовлетворительно (2)',
        rangeLabel: '< 50',
        status: 'fail',
        description: 'Итоговый балл ниже 50 — дисциплина не сдана.'
      };
    }

    if (score < 70) {
      return {
        grade: 3,
        shortLabel: '3',
        label: 'Удовлетворительно (3)',
        rangeLabel: '50–69',
        status: 'satisfactory',
        description: 'Положительная оценка, базовый уровень усвоения.'
      };
    }

    if (score < 90) {
      return {
        grade: 4,
        shortLabel: '4',
        label: 'Хорошо (4)',
        rangeLabel: '70–89',
        status: 'good',
        description: 'Хороший итоговый результат.'
      };
    }

    return {
      grade: 5,
      shortLabel: '5',
      label: 'Отлично (5)',
      rangeLabel: '90–100',
      status: 'excellent',
      description: 'Высокий итоговый результат.'
    };
  }

  /**
   * Formula 2: (rating * 0.6) + (exam * 0.4)
   */
  function calculateFinal(params) {
    var rating = fixFloat(Number(params.rating));
    var exam = fixFloat(Number(params.exam));
    var admitted = rating >= ADMISSION_THRESHOLD;

    var ratingPart = fixFloat(rating * 0.6);
    var examPart = fixFloat(exam * 0.4);
    var finalScore = fixFloat(ratingPart + examPart);
    var minPossibleFinal = ratingPart;
    var maxPossibleFinal = fixFloat(ratingPart + 100 * 0.4);
    var gradeInfo = getGradeInfo(finalScore, admitted);

    return {
      rating: rating,
      exam: exam,
      admitted: admitted,
      ratingPart: ratingPart,
      examPart: examPart,
      finalScore: finalScore,
      minPossibleFinal: minPossibleFinal,
      maxPossibleFinal: maxPossibleFinal,
      gradeInfo: gradeInfo
    };
  }

  /**
   * Inverse formula: exam = (targetScore - rating * 0.6) / 0.4
   */
  function calculateRequiredExam(params) {
    var rating = fixFloat(Number(params.rating));
    var targetScore = fixFloat(Number(params.targetScore));
    var admitted = rating >= ADMISSION_THRESHOLD;

    var ratingPart = fixFloat(rating * 0.6);
    var minPossibleFinal = ratingPart;
    var maxPossibleFinal = fixFloat(ratingPart + 40);
    var rawRequiredExam = fixFloat((targetScore - ratingPart) / 0.4);

    if (!admitted) {
      return {
        rating: rating,
        targetScore: targetScore,
        admitted: false,
        achievable: false,
        status: 'not_admitted',
        difficulty: null,
        rawRequiredExam: rawRequiredExam,
        requiredExam: null,
        minPossibleFinal: minPossibleFinal,
        maxPossibleFinal: maxPossibleFinal,
        resultingFinal: null,
        targetGradeInfo: getGradeInfo(targetScore, true)
      };
    }

    if (rawRequiredExam <= 0) {
      return {
        rating: rating,
        targetScore: targetScore,
        admitted: true,
        achievable: true,
        status: 'guaranteed',
        difficulty: 'guaranteed',
        rawRequiredExam: rawRequiredExam,
        requiredExam: 0,
        minPossibleFinal: minPossibleFinal,
        maxPossibleFinal: maxPossibleFinal,
        resultingFinal: minPossibleFinal,
        targetGradeInfo: getGradeInfo(targetScore, true)
      };
    }

    if (rawRequiredExam <= 100) {
      var difficulty = 'easy';
      if (rawRequiredExam > 80) difficulty = 'hard';
      else if (rawRequiredExam > 55) difficulty = 'medium';

      return {
        rating: rating,
        targetScore: targetScore,
        admitted: true,
        achievable: true,
        status: 'achievable',
        difficulty: difficulty,
        rawRequiredExam: rawRequiredExam,
        requiredExam: rawRequiredExam,
        minPossibleFinal: minPossibleFinal,
        maxPossibleFinal: maxPossibleFinal,
        resultingFinal: fixFloat(ratingPart + rawRequiredExam * 0.4),
        targetGradeInfo: getGradeInfo(targetScore, true)
      };
    }

    return {
      rating: rating,
      targetScore: targetScore,
      admitted: true,
      achievable: false,
      status: 'impossible',
      difficulty: 'impossible',
      rawRequiredExam: rawRequiredExam,
      requiredExam: null,
      minPossibleFinal: minPossibleFinal,
      maxPossibleFinal: maxPossibleFinal,
      resultingFinal: null,
      targetGradeInfo: getGradeInfo(targetScore, true)
    };
  }

  /**
   * Computes required exam scores for grades 3 (50), 4 (70), and 5 (90).
   */
  function calculateGradeTargets(rating) {
    return GRADE_THRESHOLDS.map(function (item) {
      var calc = calculateRequiredExam({
        rating: rating,
        targetScore: item.min
      });
      return {
        grade: item.grade,
        targetScore: item.min,
        rangeLabel: item.rangeLabel,
        gradeLabel: item.label,
        calc: calc
      };
    });
  }

  return {
    ADMISSION_THRESHOLD: ADMISSION_THRESHOLD,
    GRADE_THRESHOLDS: GRADE_THRESHOLDS,
    fixFloat: fixFloat,
    roundTo: roundTo,
    formatScore: formatScore,
    parseScoreInput: parseScoreInput,
    calculateRating: calculateRating,
    evaluateDirectRating: evaluateDirectRating,
    getGradeInfo: getGradeInfo,
    calculateFinal: calculateFinal,
    calculateRequiredExam: calculateRequiredExam,
    calculateGradeTargets: calculateGradeTargets
  };
});
