export { createDatabase, type CreateDatabaseOptions, type Database, type DatabaseHandle } from './database.js';
export {
  MigrationChecksumError,
  MIGRATION_SCHEMA,
  MIGRATION_TABLE,
  migrateToLatest,
  readLatestMigration,
  type MigrationOutcome,
  type RegisteredMigration,
} from './migrator.js';
export {
  OPS_READER_ROLE,
  OPS_READER_VIEWS,
  createOpsJobViews,
  dropOpsJobViews,
  grantOpsReader,
} from './ops-job-views.js';
export { BEST_EFFORT_LOCK_WAIT_MS, bestEffort, type BestEffort } from './best-effort.js';
export { withTimeLimit, type WithinTime } from './time-limit.js';
export {
  LockOrderError,
  ScopeBusyError,
  ScopeClosedError,
  advanceScopeRevision,
  claimAccountFence,
  enterSharedRoot,
  makeAuthorityHolds,
  makeWithDryRunPersonalScope,
  makeWithPersonalScope,
  makeWithResolvedPersonalScope,
  readerOn,
  resolutionTransactionOf,
  sharedTransactionOf,
  transactionOf,
  withTransaction,
  type SharedRootLock,
  type PersonalScopeOptions,
} from './personal-scope.js';
export {
  NestedTransactionError,
  NetworkInTransactionError,
  assertOutsideTransaction,
  insideTransaction,
} from './transaction-marker.js';

export {
  makeWithProductionScope,
  makeProductionAuthorityHolds,
  productionTransactionOf,
  readProductionGeneration,
} from './production-scope.js';

export {
  makeWithPrivacyScope,
  makeWithClearMaintenance,
  privacyTransactionOf,
  clearCoreTransactionOf,
  clearAccountingTransactionOf,
  isClearCore,
  closeClearCore,
} from './privacy-scope.js';
export { fencePersonalRecording, readPersonalRecordingNow, recordingTransactionOf } from './recording-scope.js';
