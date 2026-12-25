import { getExecutionStats, getPoolStats } from "../database";

export interface RuntimeMemorySummary {
  registeredConnections: number;
  pgPools: number;
  mysqlPools: number;
  activeQueries: number;
  activeTransactions: number;
}

export function getRuntimeMemorySummary(): RuntimeMemorySummary {
  const poolStats = getPoolStats();
  const execStats = getExecutionStats();
  return {
    ...poolStats,
    ...execStats,
  };
}
