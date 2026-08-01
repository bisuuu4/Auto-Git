import pc from 'picocolors';

export const logger = {
  banner() {
    console.log('');
    console.log(pc.bold(pc.cyan('  ┌─────────────────────────────────────────┐')));
    console.log(pc.bold(pc.cyan('  │           AutoGit CLI Helper            │')));
    console.log(pc.bold(pc.cyan('  └─────────────────────────────────────────┘')));
    console.log(pc.dim('     Guided Git & GitHub Developer Workflow'));
    console.log('');
  },
  
  info(msg) {
    console.log(`${pc.blue('[info]')} ${msg}`);
  },

  success(msg) {
    console.log(`${pc.green('[ok]')} ${pc.bold(msg)}`);
  },

  warn(msg) {
    console.log(`${pc.yellow('[warn]')} ${msg}`);
  },

  error(msg) {
    console.log(`${pc.red('[error]')} ${msg}`);
  },

  step(title) {
    console.log(`\n${pc.bold(pc.cyan('>'))} ${pc.bold(title)}`);
  },

  substep(msg) {
    console.log(`  ${pc.dim('└─')} ${msg}`);
  },

  cancel(msg = 'Operation cancelled by user.') {
    console.log(`\n${pc.yellow('[!]')} ${pc.dim(msg)}\n`);
  }
};
