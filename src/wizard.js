import { select, input, confirm } from '@inquirer/prompts';
import ora from 'ora';
import pc from 'picocolors';
import {
  isGitRepository,
  initRepository,
  getGitStatus,
  stageAll,
  commit,
  getCurrentBranch,
  hasRemote,
  push,
  getLatestTag,
  createTag,
  pushTag
} from './git.js';
import {
  getPackageJsonVersion,
  updatePackageJsonVersion,
  bumpVersion
} from './utils/semver.js';
import { logger } from './utils/logger.js';

/**
 * Wraps inquirer prompts to gracefully catch Ctrl+C (SIGINT).
 * @template T
 * @param {() => Promise<T>} promptFn 
 * @returns {Promise<T>}
 */
async function ask(promptFn) {
  try {
    return await promptFn();
  } catch (error) {
    if (
      error &&
      (error.name === 'ExitPromptError' ||
        error.message?.includes('User force closed') ||
        error.message?.includes('canceled'))
    ) {
      logger.cancel();
      process.exit(0);
    }
    throw error;
  }
}

/**
 * Clean Conventional Commit Types without Emojis
 */
const COMMIT_TYPES = [
  { name: 'feat     - New feature or capability', value: 'feat' },
  { name: 'fix      - Bug fix or patch', value: 'fix' },
  { name: 'docs     - Documentation update', value: 'docs' },
  { name: 'refactor - Code refactoring', value: 'refactor' },
  { name: 'chore    - Maintenance, dependencies, or build tasks', value: 'chore' }
];

export async function runWizard(options = {}) {
  logger.banner();

  // 1. Check Git Repository Status
  const isRepo = await isGitRepository();
  if (!isRepo) {
    logger.warn('Current directory is not a Git repository.');
    const shouldInit = await ask(() =>
      confirm({
        message: 'Would you like to initialize a new Git repository (`git init`)? ',
        default: true
      })
    );

    if (shouldInit) {
      const spinner = ora('Initializing Git repository...').start();
      const res = await initRepository();
      if (res.success) {
        spinner.succeed('Initialized Git repository.');
      } else {
        spinner.fail(`Failed to initialize repository: ${res.stderr}`);
        process.exit(1);
      }
    } else {
      logger.cancel('AutoGit requires a Git repository to function.');
      process.exit(0);
    }
  }

  // 2. Check File Staging Status
  const status = await getGitStatus();

  if (status.unaddedCount > 0) {
    logger.step('File Staging');
    logger.info(`Detected ${pc.yellow(status.unaddedCount)} unadded/modified file(s).`);

    const shouldStage = await ask(() =>
      confirm({
        message: 'Stage all changes (`git add .`)? ',
        default: true
      })
    );

    if (shouldStage) {
      const spinner = ora('Staging files (`git add .`)...').start();
      const res = await stageAll();
      if (res.success) {
        spinner.succeed('Staged all changes.');
      } else {
        spinner.fail(`Failed to stage files: ${res.stderr}`);
      }
    }
  }

  // 3. Fast Conventional Commit Builder
  const updatedStatus = await getGitStatus();
  if (updatedStatus.isClean && status.unaddedCount === 0) {
    logger.info('Working directory is clean. No changes to commit.');
  }

  const wantCommit = !updatedStatus.isClean || (await ask(() => confirm({ message: 'Create a commit now? ', default: true })));

  if (wantCommit) {
    logger.step('Commit Setup');

    const commitType = await ask(() =>
      select({
        message: 'Select commit type: ',
        choices: COMMIT_TYPES
      })
    );

    const description = await ask(() =>
      input({
        message: 'Enter commit message: ',
        validate: value => (value.trim().length > 0 ? true : 'Commit message cannot be empty.')
      })
    );

    const fullCommitMessage = `${commitType}: ${description.trim()}`;
    logger.info(`Commit: ${pc.bold(pc.green(fullCommitMessage))}`);

    const spinner = ora('Creating commit...').start();
    const res = await commit(fullCommitMessage, { noVerify: options.noVerify });

    if (res.success) {
      spinner.succeed('Commit created successfully!');
    } else {
      spinner.fail(`Commit failed: ${res.stderr}`);
      if (res.stderr.includes('nothing to commit')) {
        logger.warn('Tip: Stage your files with `git add .` before committing.');
      }
    }
  }

  // 4. Version Bumping & SemVer Tagging
  logger.step('Version Bumping & Tagging');

  const pkgVersion = getPackageJsonVersion();
  const latestGitTag = await getLatestTag();
  const baseVersion = pkgVersion || latestGitTag || '0.0.0';

  logger.info(`Current version: ${pc.bold(pc.cyan(baseVersion))}`);

  const bumpType = await ask(() =>
    select({
      message: 'Bump version & create Git Tag? ',
      choices: [
        { name: `Patch  (${pc.dim('v' + (bumpVersion(baseVersion, 'patch') || 'x.x.x'))}) - Small bug fix`, value: 'patch' },
        { name: `Minor  (${pc.dim('v' + (bumpVersion(baseVersion, 'minor') || 'x.x.x'))}) - New feature`, value: 'minor' },
        { name: `Major  (${pc.dim('v' + (bumpVersion(baseVersion, 'major') || 'x.x.x'))}) - Breaking change`, value: 'major' },
        { name: 'Skip   - Keep current version', value: 'none' }
      ]
    })
  );

  let createdTagName = null;

  if (bumpType !== 'none') {
    const newVersion = bumpVersion(baseVersion, bumpType);
    if (newVersion) {
      const formattedTag = newVersion.startsWith('v') ? newVersion : `v${newVersion}`;
      logger.info(`Target version: ${pc.bold(pc.magenta(formattedTag))}`);

      // Sync package.json if present
      if (pkgVersion) {
        const updated = updatePackageJsonVersion(newVersion);
        if (updated) {
          logger.success(`Updated package.json to ${newVersion}`);
          
          const statusPkg = await getGitStatus();
          if (!statusPkg.isClean) {
            await stageAll();
            await commit(`chore(release): bump version to ${formattedTag}`, { noVerify: options.noVerify });
          }
        }
      }

      // Create Git Tag
      const tagSpinner = ora(`Creating Git Tag ${formattedTag}...`).start();
      const tagRes = await createTag(formattedTag, `Release ${formattedTag}`);

      if (tagRes.success) {
        tagSpinner.succeed(`Created Git Tag: ${pc.bold(formattedTag)}`);
        createdTagName = formattedTag;
      } else {
        tagSpinner.fail(`Failed to create Git Tag: ${tagRes.stderr}`);
      }
    }
  }

  // 5. Remote Branch & Tag Push
  logger.step('Remote Push Options');

  const remoteExists = await hasRemote();

  if (!remoteExists) {
    logger.warn('No git remote origin configured. Skipping push step.');
  } else {
    const currentBranch = await getCurrentBranch();
    
    const shouldPushBranch = await ask(() =>
      confirm({
        message: `Push current branch (${pc.cyan(currentBranch)}) to origin? `,
        default: true
      })
    );

    if (shouldPushBranch) {
      const pushSpinner = ora(`Pushing branch ${currentBranch} to origin...`).start();
      let pushRes = await push(currentBranch, { noVerify: options.noVerify });

      // If upstream is missing, auto-retry with --set-upstream
      if (!pushRes.success && (pushRes.stderr.includes('has no upstream branch') || pushRes.stderr.includes('--set-upstream'))) {
        pushSpinner.text = `Setting upstream and pushing ${currentBranch}...`;
        pushRes = await push(currentBranch, { setUpstream: true, noVerify: options.noVerify });
      }

      if (pushRes.success) {
        pushSpinner.succeed(`Pushed branch ${pc.bold(currentBranch)} to remote origin.`);
      } else {
        pushSpinner.fail(`Failed to push branch: ${pushRes.stderr}`);
      }
    }

    // Push specific tag if created
    if (createdTagName) {
      const shouldPushTag = await ask(() =>
        confirm({
          message: `Push specific tag (${pc.magenta(createdTagName)}) to origin? `,
          default: true
        })
      );

      if (shouldPushTag) {
        const tagPushSpinner = ora(`Pushing tag ${createdTagName} to origin...`).start();
        const tagPushRes = await pushTag(createdTagName, { noVerify: options.noVerify });

        if (tagPushRes.success) {
          tagPushSpinner.succeed(`Pushed tag ${pc.bold(createdTagName)} to origin.`);
        } else {
          tagPushSpinner.fail(`Failed to push tag ${createdTagName}: ${tagPushRes.stderr}`);
        }
      }
    }
  }

  logger.banner();
  logger.success('All tasks finished successfully!');
}
