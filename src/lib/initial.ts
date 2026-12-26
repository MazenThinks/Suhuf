/** The letter that stands for a person: their name's first, a title before it ("Dr.") not counted. */
export const initialOf = (name: string): string =>
  Array.from(name.trim().replace(/^\p{L}{1,2}\.\s*/u, ''))[0] ?? '';
