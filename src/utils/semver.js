import fs from 'node:fs';
import path from 'node:path';
import semver from 'semver';

/**
 * Read package.json version from repository root if present.
 * @param {string} rootDir 
 * @returns {string|null}
 */
export function getPackageJsonVersion(rootDir = process.cwd()) {
  const pkgPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const content = fs.readFileSync(pkgPath, 'utf8');
      const pkg = JSON.parse(content);
      return pkg.version || null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Update version field in package.json preserving formatting.
 * @param {string} newVersion 
 * @param {string} rootDir 
 * @returns {boolean}
 */
export function updatePackageJsonVersion(newVersion, rootDir = process.cwd()) {
  const pkgPath = path.join(rootDir, 'package.json');
  if (!fs.existsSync(pkgPath)) return false;

  try {
    const raw = fs.readFileSync(pkgPath, 'utf8');
    // Detect indentation
    const indentMatch = raw.match(/^[\r\n]*([ \t]+)"/m);
    const indent = indentMatch ? indentMatch[1] : 2;

    const pkg = JSON.parse(raw);
    pkg.version = newVersion;
    
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, indent) + '\n', 'utf8');
    return true;
  } catch {
    return false;
  }
}

/**
 * Calculate the next semantic version string.
 * @param {string} currentVersion 
 * @param {'patch' | 'minor' | 'major' | string} releaseType 
 * @returns {string|null}
 */
export function bumpVersion(currentVersion, releaseType) {
  const cleanCurrent = semver.clean(currentVersion) || '0.0.0';
  
  if (['patch', 'minor', 'major'].includes(releaseType)) {
    return semver.inc(cleanCurrent, releaseType);
  }
  
  // Custom version provided directly
  if (semver.valid(releaseType)) {
    return semver.clean(releaseType);
  }

  return null;
}
