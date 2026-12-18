// validate.js: the rules of the form, as plain functions with no page in them. Each check takes what the
// visitor typed and gives back the message to show, or '' (empty text) when the value is fine. check.mjs
// tests each function on its own; main.js shows the messages on the page.

export const NAME_MIN = 2;
export const NAME_MAX = 80;
export const MESSAGE_MIN = 20;
export const MESSAGE_MAX = 1000;
export const SUBJECTS = ['repair', 'booking', 'shop', 'other'];
export const FIELDS = ['name', 'email', 'subject', 'message'];       // the order of the fields on the page

// A message should say what to do, in the visitor's words: "Enter your email address", not "Invalid input".
// Every check first takes the spaces off both ends of the value: a name of three spaces is no name.

// Name: after the trim, 2 to 80 characters.
export function checkName(value) {
  const name = value.trim();
  if (name.length === 0) return 'Enter your name';
  if (name.length < NAME_MIN) return `Your name needs at least ${NAME_MIN} characters`;
  if (name.length > NAME_MAX) return `Your name can have at most ${NAME_MAX} characters`;
  return '';
}

// Email: only the shape is checked; sending an email is the only proof an address is real.
export function checkEmail(value) {
  const email = value.trim();
  if (email === '') return 'Enter your email address';
  if (!/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email)) return 'Enter an email address like name@example.com';
  return '';
}

export function checkSubject(value) {
  return SUBJECTS.includes(value) ? '' : 'Choose what your message is about';
}

export function checkMessage(value) {
  const n = value.trim().length;
  if (n === 0) return 'Write your message';
  if (n < MESSAGE_MIN) return `Write at least ${MESSAGE_MIN} characters (you have ${n})`;
  if (n > MESSAGE_MAX) return `Make it ${MESSAGE_MAX} characters or fewer (you have ${n})`;
  return '';
}

// The check for each field, by its name: CHECKS.email('kavya@') gives the message for that value. Written
// for you; main.js uses it to check one field when the visitor leaves it.
export const CHECKS = { name: checkName, email: checkEmail, subject: checkSubject, message: checkMessage };

// One entry for each field with a problem, in the order of FIELDS.
export function checkForm(values) {
  const errors = {};
  for (const field of FIELDS) {
    const message = CHECKS[field](values[field] ?? '');
    if (message) errors[field] = message;
  }
  return errors;
}

export function summaryText(errors) {
  const n = Object.keys(errors).length;
  if (n === 0) return '';
  return n === 1 ? 'There is 1 problem with the form' : `There are ${n} problems with the form`;
}

export function charactersLeft(text, max) {
  const left = max - text.trim().length;
  if (left >= 0) return `${left} ${left === 1 ? 'character' : 'characters'} left`;
  const over = -left;
  return `${over} ${over === 1 ? 'character' : 'characters'} too many`;
}
