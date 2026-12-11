import { Command } from 'commander';
import { runWizard } from './wizard.js';
import { logger } from './utils/logger.js';

export async function runCli(argv = process.argv) {
  const program = new Command();

  program
    .name('autogit')
    .description('Interactive CLI tool for split-commits, SemVer tagging, and safe Git pushes.')
    .version('2.0.0', '-v, --version', 'Output current AutoGit CLI version')
    .option('-q, --quick', 'Fast single-commit mode across all changes and push without tag prompt')
    .option('--no-push', 'Run commits and optional tags locally without pushing to remote')
    .option('--patch', 'Pre-select Patch SemVer bump (e.g., 3.5.0 -> 3.5.1)')
    .option('--minor', 'Pre-select Minor SemVer bump (e.g., 3.5.0 -> 3.6.0)')
    .option('--major', 'Pre-select Major SemVer bump (e.g., 3.5.0 -> 4.0.0)')
    .option('--dry-run', 'Print every git command that would execute without modifying repo/remote')
    .option('--undo', 'Safely undo the last commit (git reset --soft HEAD~1) keeping edits staged')
    .option('--no-verify', 'Bypass git pre-commit and pre-push hooks');

  program.action(async (options) => {
    const bumpFlags = [options.patch, options.minor, options.major].filter(Boolean);
    if (bumpFlags.length > 1) {
      logger.error('Specify at most one of --patch, --minor, or --major.');
      process.exit(1);
    }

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
