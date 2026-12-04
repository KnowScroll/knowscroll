/** The address's query as the router hands it over: a name may be given once or several times, or not at all. */
export type Raw = Readonly<Record<string, string | string[] | undefined>>;

/** The first value of a query name, if it was given. */
export const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;
