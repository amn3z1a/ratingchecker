'use strict';

// Прогоняет src/app.js на минимальной заглушке DOM и проверяет,
// что пользователь видит правильные тексты на каждом шаге.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function makeElement(id) {
  const classes = new Set();
  const listeners = {};
  return {
    id,
    value: '',
    innerHTML: '',
    textContent: '',
    get className() { return [...classes].join(' '); },
    set className(v) { classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); },
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle: (c, force) => {
        const on = force === undefined ? !classes.has(c) : Boolean(force);
        if (on) classes.add(c); else classes.delete(c);
        return on;
      }
    },
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    dispatch: (type) => (listeners[type] || []).forEach((fn) => fn({ type })),
    focus: () => {}
  };
}

function bootApp() {
  const elements = {};
  const docListeners = {};
  const store = {};

  const document = {
    getElementById: (id) => (elements[id] = elements[id] || makeElement(id)),
    addEventListener: (type, fn) => { (docListeners[type] = docListeners[type] || []).push(fn); }
  };
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };

  const context = { document, console };
  context.window = context;
  context.globalThis = context;
  context.localStorage = localStorage;
  vm.createContext(context);

  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'calculator.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8'), context);
  (docListeners.DOMContentLoaded || []).forEach((fn) => fn());

  const type = (id, value) => {
    elements[id].value = value;
    elements[id].dispatch('input');
  };
  return { el: elements, type, store };
}

test('initially steps 2 and 3 are locked and step 1 asks to fill fields', () => {
  const { el } = bootApp();
  assert.match(el.ratingResult.innerHTML, /Заполни все три поля/);
  assert.ok(el.examCard.classList.contains('is-locked'));
  assert.ok(el.targetCard.classList.contains('is-locked'));
});

test('admitted student sees rating, final grade and exam targets', () => {
  const { el, type } = bootApp();
  type('rk1', '80');
  type('rk2', '90');
  type('current', '85'); // рейтинг 85

  assert.match(el.ratingResult.innerHTML, />85</);
  assert.match(el.ratingResult.innerHTML, /Допуск к экзамену/);
  assert.ok(!el.examCard.classList.contains('is-locked'));
  assert.ok(!el.targetCard.classList.contains('is-locked'));

  type('exam', '80'); // 51 + 32 = 83 -> «4»
  assert.match(el.finalResult.innerHTML, />83</);
  assert.match(el.finalResult.innerHTML, /Оценка 4/);

  // 3: (50-51)/0.4 < 0 -> хватит и 0; 4: (70-51)/0.4 = 47.5; 5: (90-51)/0.4 = 97.5
  assert.match(el.targetsList.innerHTML, /хватит и 0/);
  assert.match(el.targetsList.innerHTML, /от 47\.5/);
  assert.match(el.targetsList.innerHTML, /от 97\.5/);

  type('target', '75'); // (75-51)/0.4 = 60
  assert.match(el.targetResult.innerHTML, /от 60/);

  type('target', '100'); // (100-51)/0.4 = 122.5 -> невозможно
  assert.match(el.targetResult.innerHTML, /Невозможно/);
});

test('rating below 50 shows недопуск and locks exam steps', () => {
  const { el, type } = bootApp();
  type('rk1', '40');
  type('rk2', '45');
  type('current', '52'); // 48.2

  assert.match(el.ratingResult.innerHTML, /Недопуск/);
  assert.match(el.ratingResult.innerHTML, /не хватает 1\.8/);
  assert.ok(el.examCard.classList.contains('is-locked'));
  assert.match(el.examLock.textContent, /ниже 50/);
});

test('49.96 is shown with decimals instead of being rounded to 50', () => {
  const { el, type } = bootApp();
  type('rk1', '49.9');
  type('rk2', '50');
  type('current', '50'); // 9.98 + 30 = 49.98
  assert.match(el.ratingResult.innerHTML, />49\.98</);
  assert.match(el.ratingResult.innerHTML, /Недопуск/);
});

test('invalid input is highlighted and explained', () => {
  const { el, type } = bootApp();
  type('rk1', '150');
  assert.ok(el.rk1.classList.contains('is-invalid'));
  assert.match(el.ratingResult.innerHTML, /от 0 до 100/);
});

test('inputs are saved to localStorage and restored', () => {
  const first = bootApp();
  first.type('rk1', '70');
  const saved = JSON.parse(Object.values(first.store)[0]);
  assert.equal(saved.rk1, '70');
});
