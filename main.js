// main.js: the page. It checks a field when the visitor leaves it, keeps the counter under the message box,
// and handles Send: a summary of the problems, or the thank-you panel. TODOs 5 to 7 are here; everything
// else is written for you. The rules themselves are in validate.js.
import { FIELDS, CHECKS, MESSAGE_MAX, checkForm, summaryText, charactersLeft } from './validate.js';

const $ = (selector) => document.querySelector(selector);

// The fields the visitor has typed in. A field is checked on leaving it only once it was changed, so
// someone who moves through the form with Tab is not told off for fields they have not reached yet.
const changed = new Set();

// ---------------------------------------------------------------- written for you

// The words of a field's label, for messages: labelOf('email') gives 'Email address'.
function labelOf(field) {
  return $(`label[for="${field}"]`).textContent.trim();
}

// What the visitor typed, field by field: { name, email, subject, message }. FormData reads each control by
// its name attribute.
function readValues() {
  const data = new FormData($('#contact'));
  return Object.fromEntries(FIELDS.map((field) => [field, String(data.get(field) ?? '')]));
}

// A sentence for screen readers only. #announce is hidden from the eye and has aria-live="polite", so a
// screen reader reads out what is put in it as soon as it has finished the sentence it is reading. It is
// emptied first, so the same message twice in a row is read twice.
function announce(message) {
  const box = $('#announce');
  box.textContent = '';
  setTimeout(() => {
    box.textContent = message;
  }, 100);
}

// A link in the summary takes the visitor to its field: the focus goes into the control, and the page
// scrolls so that the label and the message above the control show too.
function setupSummaryLinks() {
  $('#error-list').addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (!link) return;
    event.preventDefault();
    const control = $(link.hash);
    control.closest('.field').scrollIntoView({ block: 'center' });
    control.focus({ preventScroll: true });
  });
}

// "Write another message": back to an empty form, with the focus in the first field.
function setupWriteAgain() {
  $('#write-again').addEventListener('click', () => {
    $('#sent').hidden = true;
    $('#contact').hidden = false;
    $('#name').focus();
  });
}

// ---------------------------------------------------------------- TODO 5: one field's message

// TODO 5: markField(field, message) shows the result of one check. field is 'name', 'email', 'subject' or
// 'message'; the control has that id, and its message paragraph the id `${field}-error`.
//   - a message: put it in the paragraph with textContent, and set aria-invalid="true" on the control
//     (screen readers then say "invalid", and style.css draws the red border from it);
//   - '' (no problem): empty the paragraph and remove aria-invalid from the control.
function markField(field, message) {
  const control = $(`#${field}`);
  $(`#${field}-error`).textContent = message;
  if (message) control.setAttribute('aria-invalid', 'true');
  else control.removeAttribute('aria-invalid');
}

// ---------------------------------------------------------------- TODO 6: checking as the visitor goes

// TODO 6: listeners on each of the four controls ($(`#${field}`) for each field of FIELDS).
//   - input: add the field to `changed`. If the control already shows a problem (aria-invalid is "true"),
//     check it again with CHECKS[field](control.value) and markField the result, so the message goes away
//     as soon as the value is right.
//   - blur (the visitor leaves the field): only for a field in `changed`. Check it and markField the
//     result. When the message is new (not the text already in the paragraph), announce it with the
//     label first: announce(`${labelOf(field)}: ${message}`). The focus is in the next field by then, so
//     a screen reader would not read the message out otherwise.
//   - and updateCount() below, called on the message box's input event: the counter gets
//     charactersLeft(value, MESSAGE_MAX), and data-over="true" when the text is too long (style.css
//     shows it in red), else data-over="false".
function setupLiveChecks() {
  for (const field of FIELDS) {
    const control = $(`#${field}`);

    control.addEventListener('input', () => {
      changed.add(field);
      if (control.getAttribute('aria-invalid') === 'true') {
        markField(field, CHECKS[field](control.value));
      }
    });

    control.addEventListener('blur', () => {
      if (!changed.has(field)) return;
      const message = CHECKS[field](control.value);
      const isNew = message !== $(`#${field}-error`).textContent;
      markField(field, message);
      if (message && isNew) announce(`${labelOf(field)}: ${message}`);
    });
  }
  $('#message').addEventListener('input', updateCount);
}

function updateCount() {
  const value = $('#message').value;
  const count = $('#message-count');
  count.textContent = charactersLeft(value, MESSAGE_MAX);
  count.dataset.over = String(value.trim().length > MESSAGE_MAX);
}

// ---------------------------------------------------------------- TODO 7: Send

// TODO 7: the form's submit event. event.preventDefault() first: this practice form sends nothing anywhere.
// Then errors = checkForm(readValues()), and markField every field of FIELDS (errors[field] or '').
//   - Problems: fill the summary. Empty #error-list, then for each problem add an li holding an a with
//     href `#${field}` and the message as its textContent. Set #error-summary-title to summaryText(errors),
//     show #error-summary (hidden = false) and give it the focus with .focus(): a screen reader reads it
//     out, and the next Tab reaches the first link.
//   - No problems: hide #error-summary and the form, set #sent-text to
//       `Your message is ready, ${name}. This is a practice form, so nothing was sent: on a real site
//        the answer would go to ${email}.`
//     (name and email with the spaces at the ends taken off), show #sent and give it the focus. Then empty
//     the form for next time: form.reset(), changed.clear() and updateCount().
function setupSubmit() {
  const form = $('#contact');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = readValues();
    const errors = checkForm(values);
    for (const field of FIELDS) markField(field, errors[field] || '');

    const summary = $('#error-summary');
    if (Object.keys(errors).length > 0) {
      const list = $('#error-list');
      list.textContent = '';
      for (const [field, message] of Object.entries(errors)) {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.href = `#${field}`;
        link.textContent = message;
        item.append(link);
        list.append(item);
      }
      $('#error-summary-title').textContent = summaryText(errors);
      summary.hidden = false;
      summary.focus();
      return;
    }

    summary.hidden = true;
    form.hidden = true;
    $('#sent-text').textContent = `Your message is ready, ${values.name.trim()}. This is a practice form, so nothing was sent: on a real site the answer would go to ${values.email.trim()}.`;
    $('#sent').hidden = false;
    $('#sent').focus();
    form.reset();
    changed.clear();
    updateCount();
  });
}

// ---------------------------------------------------------------- starting up (written for you)

// A TODO that is not written yet: say so at the bottom of the page. The note keeps the earliest TODO.
let shownTodo = Infinity;
function showProblem(err) {
  const box = $('#todo-note');
  const todo = /^TODO (\d+)/.exec(err.message);
  if (todo && Number(todo[1]) > shownTodo) return;
  if (todo) shownTodo = Number(todo[1]);
  box.textContent = todo
    ? `${err.message}. Write it, save, and reload the page. node check.mjs shows what it must do.`
    : `Something went wrong: ${err.message}. Press F12 and open the Console to see where.`;
  box.hidden = false;
}

// Errors inside the listeners happen later, outside start(): show those in the note as well.
window.addEventListener('error', (event) => showProblem(event.error || new Error(event.message)));

function start() {
  if (!$('#contact')) throw new Error('TODO 1: the form is not in index.html yet');
  for (const field of FIELDS) {
    if (!$(`#${field}`) || !$(`#${field}-error`)) {
      throw new Error(`TODO 1: #${field} or #${field}-error is not in index.html yet`);
    }
  }
  if (!$('#message-count')) throw new Error('TODO 1: #message-count is not in index.html yet');
  setupSummaryLinks();
  setupWriteAgain();
  setupLiveChecks();
  setupSubmit();
  // Each part once, so that the note at the bottom names the first TODO that is not written yet. The
  // counter is drawn too: after a reload some browsers keep what was typed in the message box.
  const parts = [() => FIELDS.forEach((field) => CHECKS[field]('')), () => summaryText(checkForm({})),
    () => markField('name', ''), updateCount];
  for (const part of parts) {
    try {
      part();
    } catch (err) {
      showProblem(err);
    }
  }
}

try {
  start();
} catch (err) {
  showProblem(err);
}
