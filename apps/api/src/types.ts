export interface AppBindings {
  remoteAddress?: string;
}

export interface AppVariables {
  requestId: string;
  sessionId?: string;
  csrfToken?: string;
}

export interface AppEnv {
  Bindings: AppBindings;
  Variables: AppVariables;
}
