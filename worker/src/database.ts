/** The part of Cloudflare's D1 used here: a database reached with SQL. */
export type Statement = {
  bind(...values: (string | number | null)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
};
export type Database = {
  prepare(sql: string): Statement;
  /** All of them or none; one query of the 50 a free run may make. */
  batch(statements: Statement[]): Promise<unknown>;
};
