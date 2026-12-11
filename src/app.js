(function () {
  'use strict';

  var calc = window.RatingCalculator;
  var STORAGE_KEY = 'uni_rating_simple_v1';
  var INPUT_IDS = ['rk1', 'rk2', 'current', 'exam', 'target'];
  var el = {};

  function cacheDom() {
    el.rk1 = document.getElementById('rk1');
    el.rk2 = document.getElementById('rk2');
    el.current = document.getElementById('current');
    el.exam = document.getElementById('exam');
    el.target = document.getElementById('target');
    el.ratingResult = document.getElementById('ratingResult');
    el.finalResult = document.getElementById('finalResult');
    el.targetsList = document.getElementById('targetsList');
    el.targetResult = document.getElementById('targetResult');
    el.examCard = document.getElementById('examCard');
    el.examLock = document.getElementById('examLock');
    el.targetCard = document.getElementById('targetCard');
    el.targetLock = document.getElementById('targetLock');
    el.clearBtn = document.getElementById('clearBtn');
  }

  // Показываем до 2 знаков, чтобы 49.96 не превращалось в «50»
  function fmt(value) {
    return calc.formatScore(value, 2);
  }

  // Округление вверх до десятых — «нужно от» не должно занижать требование
  function ceil1(value) {
    return Math.ceil(calc.fixFloat(value) * 10 - 1e-9) / 10;
  }

  function read(input) {
    var parsed = calc.parseScoreInput(input.value);
    input.classList.toggle('is-invalid', !parsed.valid && !parsed.empty);
    return parsed;
  }

  function show(node, tone, html) {
    node.className = 'result' + (tone ? ' is-' + tone : '');
    node.innerHTML = html;
  }

  function hint(text) {
    return '<p class="result-hint">' + text + '</p>';
  }

  function note(text) {
    return '<p class="result-note">' + text + '</p>';
  }

  function main(label, value, badge, badgeTone) {
    return (
      '<div class="result-main">' +
      '<div><div class="result-label">' + label + '</div>' +
      '<div class="result-value">' + value + '</div></div>' +
      (badge ? '<span class="badge badge-' + badgeTone + '">' + badge + '</span>' : '') +
      '</div>'
    );
  }

  function gradeTone(info) {
    if (info.grade === 5) return 'g5';
    if (info.grade === 4) return 'g4';
    if (info.grade === 3) return 'g3';
    return 'bad';
  }

  function setLocked(card, lockNote, text) {
    card.classList.toggle('is-locked', Boolean(text));
    if (text) lockNote.textContent = text;
  }

  function renderRating(rk1, rk2, cur) {
    var parts = [rk1, rk2, cur];
    var hasError = parts.some(function (p) { return !p.valid && !p.empty; });
    var complete = parts.every(function (p) { return p.valid; });

    if (hasError) {
      show(el.ratingResult, 'error', hint('Баллы должны быть числами от 0 до 100'));
      return null;
    }
    if (!complete) {
      show(el.ratingResult, '', hint('Заполни все три поля — рейтинг посчитается сам'));
      return null;
    }

    var r = calc.calculateRating({ rk1: rk1.value, rk2: rk2.value, currentAvg: cur.value });

    if (r.admitted) {
      show(el.ratingResult, 'ok', main('Твой рейтинг', fmt(r.rating), 'Допуск к экзамену', 'ok'));
    } else {
      var advice = '';
      if (r.boostHints && r.boostHints.neededCurrent !== null) {
        advice = ' Например, можно поднять Ср. текущую до ' + fmt(ceil1(r.boostHints.neededCurrent)) + '.';
      }
      show(
        el.ratingResult,
        'bad',
        main('Твой рейтинг', fmt(r.rating), 'Недопуск', 'bad') +
          note('Для допуска нужно минимум 50 — не хватает ' + fmt(ceil1(r.pointsToAdmission)) + ' б.' + advice)
      );
    }
    return r;
  }

  function renderExam(rating, exam) {
    if (exam.empty) {
      show(el.finalResult, '', hint('Введи балл за экзамен (или сколько планируешь получить)'));
      return;
    }
    if (!exam.valid) {
      show(el.finalResult, 'error', hint(exam.error));
      return;
    }

    var f = calc.calculateFinal({ rating: rating, exam: exam.value });
    var info = f.gradeInfo;
    var tone = gradeTone(info);

    if (info.grade === 2) {
      show(el.finalResult, tone, main('Итоговый балл', fmt(f.finalScore), 'Не сдано', tone) + note('Итог ниже 50 — предмет не сдан.'));
      return;
    }

    var name = info.label.replace(/\s*\(\d\)$/, '');
    show(
      el.finalResult,
      tone,
      main('Итоговый балл', fmt(f.finalScore), 'Оценка ' + info.grade, tone) + note(name + ' — диапазон ' + info.rangeLabel)
    );
  }

  function renderTargets(rating, target) {
    el.targetsList.innerHTML = calc.GRADE_THRESHOLDS.map(function (g) {
      var res = calc.calculateRequiredExam({ rating: rating, targetScore: g.min });
      var value;
      var cls = '';

      if (res.status === 'guaranteed') {
        value = 'хватит и 0';
        cls = 'is-done';
      } else if (res.status === 'achievable') {
        value = 'от ' + fmt(ceil1(res.requiredExam));
      } else {
        value = 'недостижимо';
        cls = 'is-off';
      }

      return (
        '<li class="' + cls + '">' +
        '<span class="grade-chip g' + g.grade + '">' + g.grade + '</span>' +
        '<span class="target-name">' + g.label + '<small>итог ' + g.rangeLabel + '</small></span>' +
        '<span class="target-value">' + value + '</span>' +
        '</li>'
      );
    }).join('');

    if (target.empty) {
      show(el.targetResult, '', hint('Например, 75 — и увидишь, сколько нужно набрать'));
      return;
    }
    if (!target.valid) {
      show(el.targetResult, 'error', hint(target.error));
      return;
    }

    var res = calc.calculateRequiredExam({ rating: rating, targetScore: target.value });

    if (res.status === 'guaranteed') {
      show(el.targetResult, 'ok', main('Нужно на экзамене', '0', 'Уже есть', 'ok') +
        note('Итог ' + fmt(target.value) + ' будет даже при 0 за экзамен.'));
    } else if (res.status === 'achievable') {
      show(el.targetResult, 'accent', main('Нужно на экзамене', 'от ' + fmt(ceil1(res.requiredExam)), '', '') +
        note('Тогда итог будет не ниже ' + fmt(target.value) + '.'));
    } else {
      show(el.targetResult, 'bad', main('Нужно на экзамене', fmt(ceil1(res.rawRequiredExam)), 'Невозможно', 'bad') +
        note('Даже со 100 за экзамен итог будет ' + fmt(res.maxPossibleFinal) + '.'));
    }
  }

  function render() {
    var rk1 = read(el.rk1);
    var rk2 = read(el.rk2);
    var cur = read(el.current);
    var exam = read(el.exam);
    var target = read(el.target);

    var rating = renderRating(rk1, rk2, cur);

    if (!rating) {
      setLocked(el.examCard, el.examLock, 'Сначала заполни шаг 1');
      setLocked(el.targetCard, el.targetLock, 'Сначала заполни шаг 1');
    } else if (!rating.admitted) {
      var text = 'Рейтинг ниже 50 — к экзамену не допускают';
      setLocked(el.examCard, el.examLock, text);
      setLocked(el.targetCard, el.targetLock, text);
    } else {
      setLocked(el.examCard, el.examLock, '');
      setLocked(el.targetCard, el.targetLock, '');
      renderExam(rating.rating, exam);
      renderTargets(rating.rating, target);
    }

    save();
  }

  function save() {
    try {
      var data = {};
      INPUT_IDS.forEach(function (id) { data[id] = el[id].value; });
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (_err) {
      // localStorage недоступен — просто не сохраняем
    }
  }

  function restore() {
    try {
      var data = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
      INPUT_IDS.forEach(function (id) {
        if (typeof data[id] === 'string') el[id].value = data[id];
      });
    } catch (_err) {
      // игнорируем повреждённые данные
    }
  }

  function init() {
    cacheDom();
    restore();

    INPUT_IDS.forEach(function (id) {
      el[id].addEventListener('input', render);
    });

    el.clearBtn.addEventListener('click', function () {
      INPUT_IDS.forEach(function (id) { el[id].value = ''; });
      render();
      el.rk1.focus();
    });

    render();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
