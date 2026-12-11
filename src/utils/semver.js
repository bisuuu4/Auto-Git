import fs from 'node:fs';
import path from 'node:path';

const SEMVER_TAG_REGEX = /^(v?)(\d+)\.(\d+)\.(\d+)$/;

/**
 * Parse the highest numeric SemVer tag from a list of tag names.
 * Preserves the repository's existing 'v' or bare prefix.
 * @param {string[]} tags
 * @returns {{ tag: string, prefix: string, major: number, minor: number, patch: number } | null}
 */
export function parseLatestSemVer(tags) {
  if (!Array.isArray(tags) || tags.length === 0) return null;

  const parsed = [];
  for (const raw of tags) {
    const tag = raw.trim();
    const match = tag.match(SEMVER_TAG_REGEX);
    if (match) {
      parsed.push({
        tag,
        prefix: match[1],
        major: Number.parseInt(match[2], 10),
        minor: Number.parseInt(match[3], 10),
        patch: Number.parseInt(match[4], 10)
      });
    }
  }

  if (parsed.length === 0) return null;

  parsed.sort((a, b) => {
    if (b.major !== a.major) return b.major - a.major;
    if (b.minor !== a.minor) return b.minor - a.minor;
    return b.patch - a.patch;
  });

  return parsed[0];
}

/**
 * Compute Patch, Minor, and Major next version strings preserving prefix.
 * @param {{ tag: string, prefix: string, major: number, minor: number, patch: number }} latestInfo
 */
export function getBumpCandidates(latestInfo) {
  const { tag, prefix, major, minor, patch } = latestInfo;
  return {
    current: tag,
    prefix,
    patch: `${prefix}${major}.${minor}.${patch + 1}`,
    minor: `${prefix}${major}.${minor + 1}.0`,
    major: `${prefix}${major + 1}.0.0`
  };
}

/**
 * Read package.json version from repository root if present.
 * @param {string} rootDir
 * @returns {string|null}
 */
export function getPackageJsonVersion(rootDir = process.cwd()) {
  const pkgPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(pkgPath)) return null;

  try {
    const content = fs.readFileSync(pkgPath, 'utf8');
    const pkg = JSON.parse(content);
    return pkg.version || null;
  } catch {
    return null;
  }
}

/**
 * Update version field in package.json preserving formatting.
 * @param {string} newVersionTag
 * @param {string} rootDir
 * @returns {boolean}
 */
export function updatePackageJsonVersion(newVersionTag, rootDir = process.cwd()) {
  const pkgPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(pkgPath)) return false;

  try {
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const indentMatch = raw.match(/^[\r\n]*([ \t]+)"/m);
    const indent = indentMatch ? indentMatch[1] : 2;

    const cleanVersion = newVersionTag.replace(/^v/i, '');
    const pkg = JSON.parse(raw);
    pkg.version = cleanVersion;

    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, indent) + '\n', 'utf8');
    return true;
  } catch {
    return false;
  }
}
