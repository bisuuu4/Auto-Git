import { execa } from 'execa';
import pc from 'picocolors';

function formatGitArg(arg) {
  if (/[\s"`$]/.test(arg)) {
    return `"${arg.replace(/"/g, '\\"')}"`;
  }
  return arg;
}

/**
 * Helper to run git commands safely, with DryRun support.
 * @param {string[]} args
 * @param {{ cwd?: string, mutating?: boolean, dryRun?: boolean }} [options]
 */
export async function runGit(args, { cwd = process.cwd(), mutating = false, dryRun = false } = {}) {
  if (mutating && dryRun) {
    const cmd = args.map(formatGitArg).join(' ');
    console.log(pc.yellow(`  [DRY-RUN] git ${cmd}`));
    return { success: true, stdout: '', stderr: '' };
  }

  try {
    const result = await execa('git', args, { cwd });
    return {
      success: true,
      stdout: result.stdout.trimEnd(),
      stderr: result.stderr.trim()
    };
  } catch (error) {
    return {
      success: false,
      stdout: error.stdout?.trim() || '',
      stderr: error.stderr?.trim() || error.message || 'Git command failed'
    };
  }
}

export async function getRepoRoot(cwd = process.cwd()) {
  const { success, stdout } = await runGit(['rev-parse', '--show-toplevel'], { cwd });
  return success && stdout ? stdout : null;
}

export async function getGitStatus(cwd) {
  const { success, stdout } = await runGit(
    ['-c', 'core.quotePath=false', 'status', '--porcelain', '-uall'],
    { cwd }
  );

  if (!success || !stdout) {
    return { isClean: true, files: [] };
  }

  const lines = stdout.split(/\r?\n/).filter(Boolean);
  const files = [];

  for (const line of lines) {
    if (line.length < 4) continue;
    const xy = line.slice(0, 2);
    const rawPath = line.slice(3).trim();

    let displayPath = rawPath;
    let pathsToStage = [];

    if (xy.includes('R') && rawPath.includes(' -> ')) {
      const [oldP, newP] = rawPath.split(' -> ').map((p) => p.replace(/^"|"$/g, ''));
      displayPath = `${oldP} -> ${newP}`;
      pathsToStage = [oldP, newP];
    } else {
      const cleanPath = rawPath.replace(/^"|"$/g, '');
      displayPath = cleanPath;
      pathsToStage = [cleanPath];
    }

    let badge = 'M';
    if (xy === '??') badge = 'U';
    else if (xy.includes('D')) badge = 'D';
    else if (xy.includes('R')) badge = 'R';
    else if (xy.includes('A')) badge = 'A';

    files.push({
      status: xy,
      badge,
      displayPath,
      pathsToStage
    });
  }

  return {
    isClean: files.length === 0,
    files
  };
}

export async function stageFiles(paths, { cwd, dryRun = false } = {}) {
  return await runGit(['add', '-A', '--', ...paths], { cwd, mutating: true, dryRun });
}

export async function stageAll({ cwd, dryRun = false } = {}) {
  return await runGit(['add', '-A'], { cwd, mutating: true, dryRun });
}

export async function commit(message, { cwd, noVerify = false, dryRun = false } = {}) {
  const args = ['commit', '-m', message];
  if (noVerify) args.push('--no-verify');
  return await runGit(args, { cwd, mutating: true, dryRun });
}

export async function getBranchInfo(cwd) {
  const { success, stdout } = await runGit(['symbolic-ref', '--short', '-q', 'HEAD'], { cwd });
  const isDetached = !success || !stdout;
  return {
    isDetached,
    branch: isDetached ? null : stdout
  };
}

export async function hasOriginRemote(cwd) {
  const { success, stdout } = await runGit(['remote', 'get-url', 'origin'], { cwd });
  return success && stdout.length > 0;
}

export async function hasUpstream(cwd) {
  const { success } = await runGit(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], { cwd });
  return success;
}

export async function push(branch, { cwd, setUpstream = false, noVerify = false, dryRun = false } = {}) {
  const args = ['push'];
  if (setUpstream) {
    args.push('-u', 'origin', branch);
  } else {
    args.push('origin', branch);
  }
  if (noVerify) args.push('--no-verify');
  return await runGit(args, { cwd, mutating: true, dryRun });
}

export async function getSemVerTags(cwd) {
  const { success, stdout } = await runGit(['tag', '--sort=-v:refname'], { cwd });
  if (!success || !stdout) return [];
  return stdout.split(/\r?\n/).filter(Boolean);
}

export async function createTag(tagName, message, { cwd, dryRun = false } = {}) {
  return await runGit(['tag', '-a', tagName, '-m', message || `Release ${tagName}`], {
    cwd,
    mutating: true,
    dryRun
  });
}

export async function deleteLocalTag(tagName, { cwd, dryRun = false } = {}) {
  return await runGit(['tag', '-d', tagName], { cwd, mutating: true, dryRun });
}

export async function pushTag(tagName, { cwd, noVerify = false, dryRun = false } = {}) {
  const args = ['push', 'origin', tagName];
  if (noVerify) args.push('--no-verify');
  return await runGit(args, { cwd, mutating: true, dryRun });
}

export async function getLastCommitInfo(cwd) {
  const headCheck = await runGit(['rev-parse', '--verify', 'HEAD'], { cwd });
  if (!headCheck.success) return { hasHead: false, hasParent: false, summary: '', isAlreadyPushed: false };

  const parentCheck = await runGit(['rev-parse', '--verify', 'HEAD~1'], { cwd });
  const logRes = await runGit(['log', '-1', '--oneline'], { cwd });

  let isAlreadyPushed = false;
  const upstreamCheck = await runGit(['log', '@{u}..HEAD', '--oneline'], { cwd });
  if (upstreamCheck.success && !upstreamCheck.stdout) {
    isAlreadyPushed = true;
  }

  return {
    hasHead: true,
    hasParent: parentCheck.success,
    summary: logRes.stdout,
    isAlreadyPushed
  };
}

export async function softResetHead({ cwd, dryRun = false } = {}) {
  return await runGit(['reset', '--soft', 'HEAD~1'], { cwd, mutating: true, dryRun });
}
