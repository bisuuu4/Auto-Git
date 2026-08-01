# AutoGit CLI Helper

An interactive CLI tool that wraps Git and GitHub operations into a smooth, guided developer experience.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org/)
[![Git](https://img.shields.io/badge/git-%3E%3D2.0.0-orange.svg)](https://git-scm.com/)

AutoGit eliminates the friction of everyday Git commands. Run a single command to launch a streamlined interactive wizard that guides you through staging files, building Conventional Commits, syncing `package.json` versions, creating SemVer Git tags, and pushing targeted commits/tags to remote origins.

---

## Quick One-Liner Installation (Per Project)

Run this single command inside **any project directory** to set up AutoGit locally for that specific project:

### Windows (PowerShell)
```powershell
iwr -useb https://raw.githubusercontent.com/bisuuu4/AutoGit/master/install.ps1 | iex
```

### macOS / Linux / Git Bash
```bash
curl -fsSL https://raw.githubusercontent.com/bisuuu4/AutoGit/master/install.sh | bash
```

---

## Usage Options

Once installed in your project directory:

```powershell
# Windows PowerShell:
.\autogit
```

```bash
# Linux / macOS / Git Bash:
./autogit
```

```bash
# Via npm (if project has package.json):
npm run autogit
```

### Command Flags:
```bash
.\autogit --help       # Show command line options
.\autogit --version    # Show current AutoGit version
.\autogit --no-verify  # Bypass pre-commit and pre-push hooks
```

---

## Features at a Glance

- **Fast Commit Builder**: 2-step prompt flow focusing on the top 5 widely-used commit types (`feat`, `fix`, `docs`, `refactor`, `chore`).
- **Automatic `package.json` Sync**: Detects `package.json` in repository root and updates the version field before committing and tagging.
- **SemVer Tagging**: Calculates patch (`1.0.1`), minor (`1.1.0`), or major (`2.0.0`) version bumps.
- **Targeted Tag Pushing**: Safely pushes only the newly generated tag (`git push origin <new_tag_name>`).
- **Graceful Ctrl+C (SIGINT)**: Interrupting prompts with Ctrl+C exits cleanly without stack traces.
- **Git Hook Bypass**: `--no-verify` flag support to bypass Husky/ESLint pre-commit or pre-push checks.
- **Auto Upstream**: Automatically sets upstream tracking (`--set-upstream origin <branch>`) when pushing new branches.

---

## License
[MIT License](LICENSE)
