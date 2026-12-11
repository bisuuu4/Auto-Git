import fs from 'node:fs';
import path from 'node:path';
import { select, checkbox, input, confirm } from '@inquirer/prompts';
import ora from 'ora';
import pc from 'picocolors';
import {
  getRepoRoot,
  getGitStatus,
  stageFiles,
  stageAll,
  commit,
  getBranchInfo,
  hasOriginRemote,
  hasUpstream,
  push,
  getSemVerTags,
  createTag,
  deleteLocalTag,
  pushTag,
  getLastCommitInfo,
  softResetHead
} from './git.js';
import {
  parseLatestSemVer,
  getBumpCandidates,
  getPackageJsonVersion,
  updatePackageJsonVersion
} from './utils/semver.js';
import { logger } from './utils/logger.js';

/**
 * Wraps @inquirer/prompts calls to handle Ctrl+C (SIGINT) cleanly.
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

const COMMIT_TYPES = [
  { name: 'feat     - New feature or capability', value: 'feat' },
  { name: 'fix      - Bug fix or patch', value: 'fix' },
  { name: 'refactor - Code refactoring', value: 'refactor' },
  { name: 'style    - Formatting / style changes', value: 'style' },
  { name: 'docs     - Documentation update', value: 'docs' },
  { name: 'chore    - Maintenance, dependencies, or build', value: 'chore' },
  { name: 'perf     - Performance improvement', value: 'perf' },
  { name: 'test     - Adding or updating tests', value: 'test' }
];

function formatFileChoice(file) {
  let badge = pc.yellow(file.badge);
  if (file.badge === 'U') badge = pc.cyan('U');
  else if (file.badge === 'D') badge = pc.red('D');
  else if (file.badge === 'R') badge = pc.magenta('R');
  else if (file.badge === 'A') badge = pc.green('A');

  return {
    name: `${badge}  ${file.displayPath}`,
    value: file
  };
}

async function promptCommitMetadata() {
  const type = await ask(() =>
    select({
      message: 'Select commit type:',
      choices: COMMIT_TYPES,
      pageSize: 8
    })
  );

  const rawScope = await ask(() =>
    input({
      message: 'Scope (optional, Enter to skip):'
    })
  );
  const scope = rawScope.trim();

  const description = await ask(() =>
    input({
      message: 'Commit message:',
      validate: (value) => (value.trim().length > 0 ? true : 'Commit message cannot be empty.')
    })
  );

  const fullMessage = scope ? `${type}(${scope}): ${description.trim()}` : `${type}: ${description.trim()}`;
  return { type, scope, description: description.trim(), fullMessage };
}

async function performSoftUndo(repoRoot, { dryRun = false, skipUpstreamWarning = false } = {}) {
  const info = await getLastCommitInfo(repoRoot);
  if (!info.hasHead) {
    logger.error('No commits found in this repository.');
    return false;
  }
  if (!info.hasParent) {
    logger.warn('HEAD is the initial commit (no parent commit to reset to).');
    return false;
  }

  logger.info(`Last commit: ${pc.bold(info.summary)}`);
  if (!skipUpstreamWarning && info.isAlreadyPushed) {
    logger.warn('This commit appears to already be pushed to upstream!');
  }

  const confirmed = await ask(() =>
    confirm({
      message: 'Undo this commit (git reset --soft HEAD~1)?',
      default: false
    })
  );

  if (!confirmed) {
    logger.info('Undo cancelled.');
    return false;
  }

  const res = await softResetHead({ cwd: repoRoot, dryRun });
  if (res.success) {
    logger.success('Soft reset complete. File edits remain staged.');
    return true;
  }

  logger.error(`Undo failed: ${res.stderr}`);
  return false;
}

export async function runWizard(options = {}) {
  const dryRun = Boolean(options.dryRun);
  const noVerify = options.verify === false;
  const noPush = options.push === false;

  logger.banner();
  if (dryRun) {
    logger.warn('[DRY-RUN MODE] No repository or remote changes will be made.');
  }

  // 1. Resolve repository root from caller's current working directory
  const repoRoot = await getRepoRoot(process.cwd());
  if (!repoRoot) {
    logger.error(`Current directory (${process.cwd()}) is not inside a Git repository.`);
    process.exit(1);
  }
  logger.info(`Repository: ${pc.dim(repoRoot)}`);

  // Graceful backward compatibility check for legacy .autogit/ folder
  if (fs.existsSync(path.join(repoRoot, '.autogit'))) {
    logger.warn(
      'Legacy .autogit/ folder detected. Global AutoGit no longer needs it (you can remove it or add .autogit/ to global .gitignore).'
    );
  }

  // Handle --undo flag directly
  if (options.undo) {
    logger.step('Undo Last Commit');
    const ok = await performSoftUndo(repoRoot, { dryRun });
    process.exit(ok ? 0 : 1);
  }

  // 2. Check working tree status
  const status = await getGitStatus(repoRoot);
  if (status.isClean) {
    logger.info('Working tree is clean. Nothing to commit.');
    process.exit(0);
  }

  // 3. Check branch / detached HEAD & origin remote
  const { isDetached, branch: currentBranch } = await getBranchInfo(repoRoot);
  if (isDetached) {
    logger.warn('Detached HEAD state detected. Commits and tags will be local; pushing to a branch is disabled.');
  } else {
    logger.info(`Branch: ${pc.cyan(currentBranch)}`);
  }

  const hasOrigin = await hasOriginRemote(repoRoot);
  if (!hasOrigin) {
    logger.warn("Remote 'origin' is not configured. Push will be skipped.");
  }

  const sessionCommits = [];

  // 4. Quick Mode (-q / --quick)
  if (options.quick) {
    logger.step(`Quick Commit (${status.files.length} file(s))`);
    for (const f of status.files) {
      logger.substep(`${f.badge}  ${f.displayPath}`);
    }

    const meta = await promptCommitMetadata();
    const stageRes = await stageAll({ cwd: repoRoot, dryRun });
    if (!stageRes.success) {
      logger.error(`Failed to stage files: ${stageRes.stderr}`);
      process.exit(1);
    }

    const spinner = dryRun ? null : ora('Creating commit...').start();
    const commitRes = await commit(meta.fullMessage, { cwd: repoRoot, noVerify, dryRun });
    if (commitRes.success) {
      if (spinner) spinner.succeed(`Committed: ${pc.green(meta.fullMessage)}`);
      else logger.success(`Committed: ${pc.green(meta.fullMessage)}`);
      sessionCommits.push(meta);
    } else {
      if (spinner) spinner.fail(`Commit failed: ${commitRes.stderr}`);
      else logger.error(`Commit failed: ${commitRes.stderr}`);
      process.exit(1);
    }

    if (!noPush && hasOrigin && !isDetached) {
      logger.step(`Pushing to origin/${currentBranch}`);
      const upstreamExists = await hasUpstream(repoRoot);
      if (!upstreamExists) {
        logger.info(`First-time branch push: setting upstream origin/${currentBranch}`);
      }
      const pushSpinner = dryRun ? null : ora(`Pushing ${currentBranch}...`).start();
      const pushRes = await push(currentBranch, {
        cwd: repoRoot,
        setUpstream: !upstreamExists,
        noVerify,
        dryRun
      });
      if (pushRes.success) {
        if (pushSpinner) pushSpinner.succeed(`Pushed ${pc.bold(currentBranch)} to origin.`);
        else logger.success(`Pushed ${pc.bold(currentBranch)} to origin.`);
      } else {
        if (pushSpinner) pushSpinner.fail(`Push failed: ${pushRes.stderr}`);
        else logger.error(`Push failed: ${pushRes.stderr}`);
        process.exit(1);
      }
    } else if (noPush) {
      logger.info('--no-push specified. Commit kept locally.');
    }

    return;
  }

  // 5. Interactive Arrow-Key Split-Commit Loop
  logger.step('Changed Files & Split-Commit');
  let remainingFiles = [...status.files];

  while (remainingFiles.length > 0) {
    const selectedFiles = await ask(() =>
      checkbox({
        message: `Select files to commit (${remainingFiles.length} remaining):`,
        choices: remainingFiles.map(formatFileChoice),
        pageSize: 15
      })
    );

    if (selectedFiles.length === 0) {
      const finishEarly = await ask(() =>
        confirm({
          message: 'No files selected. Finish committing and move on?',
          default: true
        })
      );
      if (finishEarly) {
        logger.info(`Leaving ${remainingFiles.length} file(s) uncommitted.`);
        break;
      }
      continue;
    }

    const pathsToStage = [];
    for (const f of selectedFiles) {
      for (const p of f.pathsToStage) {
        if (!pathsToStage.includes(p)) pathsToStage.push(p);
      }
    }

    const meta = await promptCommitMetadata();

    const stageRes = await stageFiles(pathsToStage, { cwd: repoRoot, dryRun });
    if (!stageRes.success) {
      logger.error(`Failed to stage selected files: ${stageRes.stderr}`);
      process.exit(1);
    }

    const spinner = dryRun ? null : ora('Creating commit...').start();
    const commitRes = await commit(meta.fullMessage, { cwd: repoRoot, noVerify, dryRun });

    if (commitRes.success) {
      if (spinner) spinner.succeed(`Committed: ${pc.green(meta.fullMessage)}`);
      else logger.success(`Committed: ${pc.green(meta.fullMessage)}`);
      sessionCommits.push(meta);
    } else {
      if (spinner) spinner.fail(`Commit failed: ${commitRes.stderr}`);
      else logger.error(`Commit failed: ${commitRes.stderr}`);
      process.exit(1);
    }

    if (dryRun) {
      remainingFiles = remainingFiles.filter((f) => !selectedFiles.includes(f));
    } else {
      const updated = await getGitStatus(repoRoot);
      remainingFiles = updated.files;
    }

    if (remainingFiles.length > 0) {
      logger.info(`${pc.yellow(remainingFiles.length)} uncommitted file(s) remaining.`);
    }
  }

  if (sessionCommits.length === 0) {
    logger.info('No commits were created in this session.');
    return;
  }

  // 6. Semantic Versioning & Tagging (Arrow-Key Menu)
  logger.step('Semantic Versioning & Tagging');
  const allTags = await getSemVerTags(repoRoot);
  const latestInfo = parseLatestSemVer(allTags);
  const hasFeat = sessionCommits.some((c) => c.type === 'feat');
  const recommendedBump = hasFeat ? 'minor' : 'patch';

  let targetTag = null;

  if (!latestInfo) {
    logger.info('No existing SemVer tags found.');
    if (options.patch || options.minor) {
      targetTag = '0.1.0';
    } else if (options.major) {
      targetTag = '1.0.0';
    } else {
      const tagChoice = await ask(() =>
        select({
          message: 'Create an initial SemVer tag?',
          choices: [
            { name: `0.1.0  ${pc.dim('- Initial development')}`, value: '0.1.0' },
            { name: `1.0.0  ${pc.dim('- First major release')}`, value: '1.0.0' },
            { name: `Custom ${pc.dim('- Enter a custom tag name')}`, value: 'custom' },
            { name: `Skip   ${pc.dim('- Do not create a tag')}`, value: 'skip' }
          ],
          default: 'skip'
        })
      );

      if (tagChoice === 'custom') {
        const custom = await ask(() =>
          input({
            message: 'Enter custom tag (e.g. v0.1.0 or 1.0.0):',
            validate: (v) => (v.trim().length > 0 ? true : 'Tag cannot be empty.')
          })
        );
        targetTag = custom.trim();
      } else if (tagChoice !== 'skip') {
        targetTag = tagChoice;
      }
    }
  } else {
    const bumps = getBumpCandidates(latestInfo);
    logger.info(`Latest SemVer tag: ${pc.cyan(pc.bold(bumps.current))}`);

    if (options.patch) targetTag = bumps.patch;
    else if (options.minor) targetTag = bumps.minor;
    else if (options.major) targetTag = bumps.major;
    else {
      const recBadge = pc.green(' [Recommended]');
      const bumpChoice = await ask(() =>
        select({
          message: 'Bump version & create Git Tag?',
          choices: [
            {
              name: `Patch (${pc.bold(bumps.patch)})${recommendedBump === 'patch' ? recBadge : ''}`,
              value: 'patch'
            },
            {
              name: `Minor (${pc.bold(bumps.minor)})${recommendedBump === 'minor' ? recBadge : ''}`,
              value: 'minor'
            },
            {
              name: `Major (${pc.bold(bumps.major)})`,
              value: 'major'
            },
            {
              name: `Custom ${pc.dim('- Enter a custom tag')}`,
              value: 'custom'
            },
            {
              name: `Skip tag ${pc.dim('- Keep current version')}`,
              value: 'skip'
            }
          ],
          default: recommendedBump
        })
      );

      if (bumpChoice === 'patch') targetTag = bumps.patch;
      else if (bumpChoice === 'minor') targetTag = bumps.minor;
      else if (bumpChoice === 'major') targetTag = bumps.major;
      else if (bumpChoice === 'custom') {
        const custom = await ask(() =>
          input({
            message: 'Enter custom tag:',
            validate: (v) => (v.trim().length > 0 ? true : 'Tag cannot be empty.')
          })
        );
        targetTag = custom.trim();
      }
    }
  }

  let createdTag = null;
  if (targetTag) {
    // Sync package.json version if present
    const pkgVer = getPackageJsonVersion(repoRoot);
    if (pkgVer && !dryRun) {
      const updated = updatePackageJsonVersion(targetTag, repoRoot);
      if (updated) {
        logger.success(`Updated package.json to ${targetTag.replace(/^v/i, '')}`);
        const pkgStatus = await getGitStatus(repoRoot);
        if (!pkgStatus.isClean) {
          await stageFiles(['package.json'], { cwd: repoRoot, dryRun });
          await commit(`chore(release): bump version to ${targetTag}`, {
            cwd: repoRoot,
            noVerify,
            dryRun
          });
        }
      }
    }

    const tagSpinner = dryRun ? null : ora(`Creating tag ${targetTag}...`).start();
    const tagRes = await createTag(targetTag, `Release ${targetTag}`, { cwd: repoRoot, dryRun });
    if (tagRes.success) {
      if (tagSpinner) tagSpinner.succeed(`Created tag: ${pc.magenta(pc.bold(targetTag))}`);
      else logger.success(`Created tag: ${pc.magenta(pc.bold(targetTag))}`);
      createdTag = targetTag;
    } else {
      if (tagSpinner) tagSpinner.fail(`Failed to create tag: ${tagRes.stderr}`);
      else logger.error(`Failed to create tag: ${tagRes.stderr}`);
    }
  } else {
    logger.info('Skipped tagging.');
  }

  // 7. Session Summary & Arrow-Key Pre-Push Menu
  while (sessionCommits.length > 0) {
    logger.step('Session Summary');
    console.log(`  Commits created (${sessionCommits.length}):`);
    for (const c of sessionCommits) {
      console.log(`    ${pc.green('*')} ${c.fullMessage}`);
    }
    console.log(`  Tag:    ${createdTag ? pc.magenta(createdTag) : pc.dim('(none)')}`);
    const targetDisplay = isDetached
      ? pc.yellow('(detached HEAD - push disabled)')
      : !hasOrigin
        ? pc.yellow("(no remote 'origin' - push disabled)")
        : pc.cyan(`origin/${currentBranch}`);
    console.log(`  Target: ${targetDisplay}\n`);

    if (noPush) {
      logger.info('--no-push specified. Commits and tags kept locally.');
      break;
    }
    if (isDetached || !hasOrigin) {
      logger.info('Skipping remote push. Local commits/tags are saved.');
      break;
    }

    const action = await ask(() =>
      select({
        message: 'Next action:',
        choices: [
          { name: `Push to remote (${pc.cyan(`origin/${currentBranch}`)})`, value: 'push' },
          { name: 'Undo last commit (git reset --soft HEAD~1)', value: 'undo' },
          { name: 'Quit without pushing', value: 'quit' }
        ],
        default: 'push'
      })
    );

    if (action === 'push') {
      const upstreamExists = await hasUpstream(repoRoot);
      if (!upstreamExists) {
        logger.info(`First-time branch push: setting upstream origin/${currentBranch}`);
      }
      const pushSpinner = dryRun ? null : ora(`Pushing ${currentBranch} to origin...`).start();
      const pushRes = await push(currentBranch, {
        cwd: repoRoot,
        setUpstream: !upstreamExists,
        noVerify,
        dryRun
      });

      if (pushRes.success) {
        if (pushSpinner) pushSpinner.succeed(`Pushed branch '${pc.bold(currentBranch)}' to origin.`);
        else logger.success(`Pushed branch '${pc.bold(currentBranch)}' to origin.`);
      } else {
        if (pushSpinner) pushSpinner.fail(`Failed to push branch: ${pushRes.stderr}`);
        else logger.error(`Failed to push branch: ${pushRes.stderr}`);
        process.exit(1);
      }

      if (createdTag) {
        const tagPushSpinner = dryRun ? null : ora(`Pushing tag ${createdTag} to origin...`).start();
        const tagPushRes = await pushTag(createdTag, { cwd: repoRoot, noVerify, dryRun });
        if (tagPushRes.success) {
          if (tagPushSpinner) tagPushSpinner.succeed(`Pushed tag '${pc.bold(createdTag)}' to origin.`);
          else logger.success(`Pushed tag '${pc.bold(createdTag)}' to origin.`);
        } else {
          if (tagPushSpinner) tagPushSpinner.fail(`Failed to push tag: ${tagPushRes.stderr}`);
          else logger.error(`Failed to push tag: ${tagPushRes.stderr}`);
          process.exit(1);
        }
      }
      break;
    } else if (action === 'undo') {
      if (createdTag) {
        const delRes = await deleteLocalTag(createdTag, { cwd: repoRoot, dryRun });
        if (delRes.success) {
          logger.info(`Removed local tag '${createdTag}' before undoing commit.`);
        }
        createdTag = null;
      }
      const undone = await performSoftUndo(repoRoot, { dryRun, skipUpstreamWarning: true });
      if (undone) {
        sessionCommits.pop();
        if (sessionCommits.length === 0) {
          logger.info('All session commits undone.');
          break;
        }
      }
    } else {
      logger.info('Quit without pushing. Local commits/tags remain in your repository.');
      break;
    }
  }

  console.log('');
  logger.success('Done!');
}
