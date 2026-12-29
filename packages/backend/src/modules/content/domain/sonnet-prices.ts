/** A dated price table. Prices are what the `claude-api` reference lists for the model; read them again on the provider's page before a real run. */
export interface PriceTable {
  readonly model: string;
  /** The date the prices were read, so a stale table is visible in the output. */
  readonly asOf: string;
  readonly inputUsdPerMTok: number;
  readonly outputUsdPerMTok: number;
}

/** Claude Sonnet 5.5, as listed in the `claude-api` skill's model table read on 2026-12-11 (the table's own cache date is 2026-11-03). */
export const SONNET_PRICES: PriceTable = {
  model: 'claude-sonnet-5-5',
  asOf: '2026-11-03',
  inputUsdPerMTok: 2,
  outputUsdPerMTok: 10,
};
