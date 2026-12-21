/** For QQ's guest number; it has to differ, not to be a secret. */
export const randomInt = (from, to) =>
  from + Math.floor(Math.random() * (to - from))
