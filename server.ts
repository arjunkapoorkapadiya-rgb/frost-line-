import { createFrostlineApp } from './server/app.ts';
import { logStructured } from './server/security.ts';

async function startServer(): Promise<void> {
  const port = Number(process.env.PORT) || 3000;
  const runtime = await createFrostlineApp();

  runtime.httpServer.listen(port, '0.0.0.0', () => {
    logStructured('INFO', 'server_started', {
      port,
      dataDir: runtime.repository.dataDir,
      nodeVersion: process.version,
    });
  });

  const gracefulShutdown = async (signal: string): Promise<void> => {
    logStructured('INFO', 'server_shutdown_initiated', { signal });
    try {
      await runtime.close();
      process.exit(0);
    } catch (err) {
      logStructured('ERROR', 'server_shutdown_error', {
        reason: err instanceof Error ? err.message : 'unknown_error',
      });
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => {
    void gracefulShutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void gracefulShutdown('SIGINT');
  });
}

startServer().catch((err) => {
  console.error('Fatal Frostline server startup error:', err);
  process.exit(1);
});
