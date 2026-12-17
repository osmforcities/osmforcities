// Most Chinese place names are two characters long (北京, 上海)
export function minSearchChars(term: string): number {
  return /\p{Script=Han}/u.test(term) ? 2 : 3;
}

export function isSearchableTerm(term: string): boolean {
  return term.length >= minSearchChars(term);
}
