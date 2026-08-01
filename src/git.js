import { execa } from 'execa';

/**
 * Helper to run git commands safely.
 * @param {string[]} args 
 * @param {import('execa').Options} [options]
 */
async function runGit(args, options = {}) {
  try {
    const result = await execa('git', args, {
      cwd: process.cwd(),
      ...options
    });
    return { success: true, stdout: result.stdout.trim(), stderr: result.stderr.trim() };
  } catch (error) {
    return {
      success: false,
      stdout: error.stdout?.trim() || '',
      stderr: error.stderr?.trim() || error.message || 'Git command failed'
    };
  }
}

export async function isGitRepository() {
  const { success, stdout } = await runGit(['rev-parse', '--is-inside-work-tree']);
  return success && stdout === 'true';
}

export async function initRepository() {
  return await runGit(['init']);
}

export async function getGitStatus() {
  const { success, stdout } = await runGit(['status', '--porcelain']);
  if (!success) {
    return { isClean: true, files: [], unaddedCount: 0 };
  }

  if (!stdout) {
    return { isClean: true, files: [], unaddedCount: 0 };
  }

  const lines = stdout.split('\n').filter(Boolean);
  const files = lines.map(line => {
    const status = line.slice(0, 2);
    const filePath = line.slice(3);
    const isUnadded = status.includes('?') || status.endsWith('M') || status.endsWith('D');
    return { status, filePath, isUnadded };
  });

  const unaddedCount = files.filter(f => f.isUnadded).length;

  return {
    isClean: false,
    files,
    unaddedCount
  };
}

export async function stageAll() {
  return await runGit(['add', '.']);
}

export async function commit(message, { noVerify = false } = {}) {
  const args = ['commit', '-m', message];
  if (noVerify) {
    args.push('--no-verify');
  }
  return await runGit(args);
}

export async function getCurrentBranch() {
  const { success, stdout } = await runGit(['branch', '--show-current']);
  return success ? stdout : 'main';
}

export async function hasRemote() {
  const { success, stdout } = await runGit(['remote']);
  return success && stdout.length > 0;
}

export async function push(branch, { setUpstream = false, noVerify = false } = {}) {
  const args = ['push'];
  if (setUpstream) {
    args.push('--set-upstream', 'origin', branch);
  } else {
    args.push('origin', branch);
  }

  if (noVerify) {
    args.push('--no-verify');
  }

  return await runGit(args);
}

export async function getLatestTag() {
  // Attempt 1: get exact describe tag
  const describe = await runGit(['describe', '--tags', '--abbrev=0']);
  if (describe.success && describe.stdout) {
    return describe.stdout;
  }

  // Attempt 2: get latest ref tag
  const tagList = await runGit(['tag', '-l', '--sort=-v:refname']);
  if (tagList.success && tagList.stdout) {
    const tags = tagList.stdout.split('\n').filter(Boolean);
    return tags[0] || null;
  }

  return null;
}

export async function createTag(tagName, message) {
  return await runGit(['tag', '-a', tagName, '-m', message || `Release ${tagName}`]);
}

export async function pushTag(tagName, { noVerify = false } = {}) {
  const args = ['push', 'origin', tagName];
  if (noVerify) {
    args.push('--no-verify');
  }
  return await runGit(args);
}
