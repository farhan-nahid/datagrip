export interface AppVariables {
  requestId: string;
  sessionId?: string;
  csrfToken?: string;
}

export interface AppEnv {
  Variables: AppVariables;
}
