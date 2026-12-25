export interface TransactionCommitResponse {
  ok: true;
  status: "committed";
}

export interface TransactionRollbackResponse {
  ok: true;
  status: "rolled_back";
}
