// Usernames are a second sign-in name next to the phone number. They start with a letter, so
// one can never be mistaken for a phone number at sign-in.
export const USERNAME_PATTERN = /^[a-z][a-z0-9._-]{1,28}[a-z0-9]$/;

export const USERNAME_RULE =
  'Use 3 to 30 lowercase letters, digits, dots, dashes or underscores, starting with a letter';

export const normalizeUsername = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
