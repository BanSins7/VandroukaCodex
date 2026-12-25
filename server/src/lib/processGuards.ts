/**
 * A stray rejected promise must not take the site down. After an uncaught
 * exception the state is unknown, so the process closes and PM2 restarts it.
 */
export function installProcessGuards(label: string, shutdown: () => Promise<void> | void): void {
  let closing = false;
  const close = (exitCode: number) => {
    if (closing) return;
    closing = true;
    const force = setTimeout(() => process.exit(exitCode), 10_000);
    force.unref();
    void Promise.resolve()
      .then(shutdown)
      .catch((err) => console.error(`[${label}] shutdown failed`, err))
      .finally(() => process.exit(exitCode));
  };

  process.on("unhandledRejection", (reason) => {
    console.error(`[${label}] unhandled rejection`, reason);
  });
  process.on("uncaughtException", (err) => {
    console.error(`[${label}] uncaught exception`, err);
    close(1);
  });
  process.on("SIGTERM", () => close(0));
  process.on("SIGINT", () => close(0));
}
