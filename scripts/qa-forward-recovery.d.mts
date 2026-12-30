type Environment = Record<string, unknown>;
type Handler = (request: Request, env: Environment, context: unknown) => Response | Promise<Response>;

export function createQaForwardRecovery(
  application: { fetch: Handler },
  withBindings: (env: Environment, run: () => ReturnType<Handler>) => ReturnType<Handler>,
): {
  fetch: Handler;
  scheduled(): void;
  queue(batch: { retryAll(options: { delaySeconds: number }): void }): void;
};
