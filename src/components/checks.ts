import { ApiError } from '../api';
import { EMAIL_RE, isPhoneNumber } from '../engine/validate';

/*
 * Checks the console runs before it calls the API, with the server's own wording (the server checks the same again).
 * A failed check is thrown as a 422 of the fields concerned, so the page shows it exactly like a server answer: below each
 * field, once.
 */
export function check(problems: Record<string, string | null | undefined | false>): void {
  const details = Object.entries(problems)
    .filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].length > 0)
    .map(([field, message]) => ({ field: `body.${field}`, message }));
  if (details.length) throw new ApiError('Validation failed', 422, 'VALIDATION_ERROR', details);
}

/* A person's name: letters of any script with their marks, spaces and . ' ’ - (as the server's personName). */
const NAME_RE = /^(?:[\p{L}\p{M} .'’-]|\u200c|\u200d)+$/u;
export function nameProblem(value: string, label = 'Name', max = 150): string | null {
  const v = value.trim().normalize('NFC');
  if (!v) return `${label} is required`;
  if (v.length > max) return `${label} must be at most ${max} characters`;
  if (!/\p{L}/u.test(v)) return `${label} must contain at least one letter`;
  if (!NAME_RE.test(v)) return `${label} can contain only letters, spaces and the characters . ' -`;
  return null;
}

/* A required e-mail: "required" when empty, "not valid" only for a malformed value (the server checks it more strictly). */
export function emailProblem(value: string): string | null {
  const v = value.trim();
  if (!v) return 'Email is required';
  return EMAIL_RE.test(v) ? null : 'Enter a valid email address';
}

/* A new password: 10–72 characters with a letter and a digit (as the server's passwordSchema). */
export function passwordProblem(value: string): string | null {
  if (value.length < 10) return 'Password must be at least 10 characters';
  if (value.length > 72) return 'Password must be at most 72 characters';
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return 'Password must contain a letter and a digit';
  return null;
}

/* An optional phone number in the format of phone fields: an optional + with the country code, 7–15 digits. */
export const phoneProblem = (value: string, message: string) => (value.trim() && (value.trim().length > 30 || !isPhoneNumber(value.trim())) ? message : null);

/* Now as wall-clock time YYYY-MM-DDTHH:MM in a time zone (the value format of datetime-local inputs). */
export function nowIn(timeZone: string): string {
  const parts = (tz: string | undefined) =>
    Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date())
        .map((x) => [x.type, x.value]),
    );
  let p: Record<string, string>;
  try {
    p = parts(timeZone);
  } catch {
    p = parts(undefined);
  }
  return `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
}

export const FUTURE_EXPIRY = 'Choose a future expiry date and time';
/* A wall-clock time that is not after the current minute of the time zone: in the past. */
export const futureProblem = (local: string, timeZone: string, message = FUTURE_EXPIRY) => (local && local <= nowIn(timeZone) ? message : null);
