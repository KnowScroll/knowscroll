/** The address's query as the router hands it over: a name may be given once or several times, or not at all. */
export type Raw = Readonly<Record<string, string | string[] | undefined>>;

/** The first value of a query name, if it was given. */
export const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** The number a query value spells; null when it is missing, empty or not finite. */
export const finiteNumber = (value: string | undefined): number | null => {
  const read = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(read) ? read : null;
};
