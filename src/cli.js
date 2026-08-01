import { Command } from 'commander';
import { runWizard } from './wizard.js';
import { logger } from './utils/logger.js';

export async function runCli(argv = process.argv) {
  const program = new Command();

  program
    .name('autogit')
    .description('Interactive CLI tool wrapping Git & GitHub operations into a guided developer experience.')
    .version('1.0.0', '-v, --version', 'Output current AutoGit CLI version')
    .option('--no-verify', 'Bypass git pre-commit and pre-push hooks');

  program.action(async (options) => {
    try {
      await runWizard(options);
    } catch (err) {
      logger.error(`Unexpected error: ${err.message || err}`);
      process.exit(1);
    }
  });

  // Gracefully handle SIGINT (Ctrl+C) globally
  process.on('SIGINT', () => {
    logger.cancel();
    process.exit(0);
  });

  await program.parseAsync(argv);
}
