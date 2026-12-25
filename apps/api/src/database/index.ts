/* biome-ignore lint/performance/noBarrelFile: database engine module entry point */
export {
  type BackendQueryResult,
  type CreateObjectInput,
  type DatabaseAdapter,
  type DatabaseInfo,
  type DatabaseObjectRef,
  type DropObjectInput,
  type ObjectProperties,
  quoteMysqlIdent,
  quotePgIdent,
  type RenameObjectInput,
  type SchemaInfo,
  type SchemaObjectsInfo,
  type ServerConnectionConfig,
  type TableInfo,
} from "./adapters/database-adapter";
export { MysqlAdapter } from "./adapters/mysql/mysql-adapter";
export { PostgresAdapter } from "./adapters/postgres/postgres-adapter";
export { rowToRecord, toCellValue } from "./adapters/row-mapping";
export {
  closeAllPools,
  closePoolsForConnection,
  closePoolsForDatabase,
  getAdapterForConfig,
  getConnectionConfig,
  getMysqlPool,
  getPgPool,
  getPoolConfigDefaults,
  getPoolStats,
  listConnectionsForSession,
  type PoolConfigDefaults,
  prepareValidatedConnectionConfig,
  registerConnectionConfig,
  removeConnectionConfig,
  removeConnectionsForSessionInternal,
} from "./connection-manager";
export {
  beginManagedTransaction,
  cancelActiveQuery,
  cleanupAllManagedState,
  commitManagedTransaction,
  DEFAULT_QUERY_TIMEOUT_MS,
  executeManagedQuery,
  getExecutionStats,
  getManagedTransactionStatus,
  type ManagedTransaction,
  resolveQueryTimeoutMs,
  rollbackManagedTransaction,
  rollbackTransactionsForConnection,
  rollbackTransactionsForSessionInternal,
  SERVERLESS_MAX_QUERY_TIMEOUT_MS,
  TRANSACTION_MAX_IDLE_MS,
} from "./execution-manager";
export {
  classifyIpAddress,
  type IpClassification,
  isMetadataHostname,
  type ResolvedHost,
  type ResolvedHostAddress,
  resolveAndValidateHost,
  validateHostPolicy,
  validatePort,
} from "./host-policy";
export {
  applyResultPagination,
  DEFAULT_QUERY_RESULT_LIMIT,
  DEFAULT_QUERY_RESULT_LIMIT_MAX,
  type PreparedPaginatedSql,
  type ResolvedQueryPage,
  resolveQueryPage,
  wrapSqlForPagination,
} from "./query-pagination";
