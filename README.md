# AutoGit

A fast, zero-clutter, daily-driver Git CLI for Windows PowerShell, Windows Terminal, CMD, and VS Code / Antigravity terminals.

AutoGit lets you stage selected files into multiple Conventional Commits in a single session and push branches and tags safely—without copying any files into your project repositories.

---

## Key Features

- **Global & Zero Repo Clutter**: Install once; run `autogit` from any Git repository directory (`git rev-parse --show-toplevel`). No `.autogit/` or launcher scripts needed in your projects.
- **Full Arrow-Key Navigation**: Powered by `@inquirer/prompts` (`Up`/`Down` arrows, `Space` to toggle files, `A` to toggle all, `Enter` to confirm) with blue-highlighted active selections.
- **Flexible Split-Commit Loop**: Multi-select files for one commit (e.g., `fix`), then loop back with the remaining uncommitted files for the next commit (e.g., `feat`).
- **Accurate SemVer Tagging**: Uses `git tag --sort=-v:refname` with numeric SemVer sorting (`^(v?)(\d+)\.(\d+)\.(\d+)$`), preserving `v` or bare prefixes (`3.5.0` -> `3.5.1` / `3.6.0` / `4.0.0`, `v3.5.0` -> `v3.5.1`).
- **Smart Bump Recommendations**: Recommends `Minor` if any `feat` commit was created in the session, or `Patch` if only `fix`/other commits were made.
- **Daily Power Flags**: `-Quick` (`-q`), `-NoPush`, `-Patch`, `-Minor`, `-Major`, `-DryRun`, `-Undo`, and `-Help` (`-h`).
- **Defensive Git Checks**: Safely handles non-Git directories, clean working trees, detached `HEAD`, missing `origin` remote, and first-time branch pushes (`git push -u origin <branch>`).

---

## Global Installation (Windows)

**Prerequisites**: Git (`>= 2.0`) and Node.js (`>= 18.0`).

Clone or download this repository once, then run the installer from the AutoGit directory:

```powershell
.\install.ps1
```

What `install.ps1` does:
1. Verifies Node.js and Git, and installs AutoGit's dependencies once inside the AutoGit directory.
2. Creates an `autogit.cmd` shim in the AutoGit directory (`powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0autogit.ps1" %*`).
3. Permanently adds the AutoGit directory to your Windows **User `PATH`** (preserving existing entries and avoiding duplicates).
4. Adds AutoGit to your current terminal session so you can verify immediately.

### Verify Installation

```powershell
autogit -Help
```

Open any new PowerShell, CMD, Windows Terminal, or VS Code terminal inside any Git repository and run `autogit`.

### Updating AutoGit

Because `PATH` points directly to this directory, updating AutoGit globally is a single command inside the AutoGit folder:

```powershell
git pull
```

---

## Daily Usage Guide

Run `autogit` inside any Git repository with uncommitted changes:

```powershell
autogit
```

### Example: Splitting a `fix` and a `feat` Commit in One Session

Suppose you modified `src/parser.js`, `src/cli.js`, and added `tests/cli.test.js`:

1. **Multi-select files for the first commit**:
   Use `Up`/`Down` arrows, press `Space` to check `src/parser.js`, and press `Enter`:
   - Navigate with `Up`/`Down` arrows to `fix` and press `Enter`, add optional scope `parser`, and enter message `handle quoted paths in status output`.
   - AutoGit stages only `src/parser.js` and commits `fix(parser): handle quoted paths in status output`.

2. **Commit the remaining files**:
   AutoGit loops back with the remaining 2 files. Press `A` to select all remaining files and press `Enter`:
   - Select `feat`, skip scope (`Enter`), and enter message `add split-commit file loop`.
   - AutoGit commits `feat: add split-commit file loop`.

3. **Tag & Push**:
   - Because a `feat` commit was made, AutoGit pre-highlights **Minor** (`[Recommended]`, e.g., `3.5.0` -> `3.6.0`). Use `Up`/`Down` arrows to pick a bump or `Skip tag`, and press `Enter`.
   - Review the session summary and use `Up`/`Down` arrows to select `Push to remote`, `Undo last commit`, or `Quit without pushing`.

---

## Semantic Versioning Rules & Prefix Detection

AutoGit inspects repository tags using `git tag --sort=-v:refname` and matches `^(v?)(\d+)\.(\d+)\.(\d+)$` (sorted numerically by Major, Minor, Patch):

| Current Tag | Patch (`fix`) | Minor (`feat`) | Major (`breaking`) | Prefix Preserved |
| :--- | :--- | :--- | :--- | :--- |
| `3.5.0` | `3.5.1` | `3.6.0` | `4.0.0` | None (`3.x.x`) |
| `v3.5.0` | `v3.5.1` | `v3.6.0` | `v4.0.0` | `v` (`v3.x.x`) |
| *(none)* | Offers `0.1.0`, `1.0.0`, or custom | — | — | User choice |

---

## CLI Flags & Shortcuts

| Flag | Alias | Description |
| :--- | :--- | :--- |
| `-Quick` | `-q` | Fast single-commit mode across all changes and push immediately (skips tag prompt) |
| `-NoPush` | — | Create commits and optional tags locally without pushing to `origin` |
| `-Patch` | — | Pre-select Patch version bump without prompting |
| `-Minor` | — | Pre-select Minor version bump without prompting |
| `-Major` | — | Pre-select Major version bump without prompting |
| `-DryRun` | — | Print every `git` command that would run without modifying the repository or remote |
| `-Undo` | — | Safely run `git reset --soft HEAD~1` (with confirmation), keeping edits staged |
| `-Help` | `-h` | Display the formatted usage and flag reference guide |

### Common Combinations

```powershell
autogit -q               # Stage all, single commit, push immediately
autogit -NoPush -Patch   # Commit(s), create patch tag, keep local
autogit -DryRun          # Preview every git command safely
autogit -Undo            # Soft-reset the last commit
```

---

## Troubleshooting

### PowerShell ExecutionPolicy blocks `autogit.ps1`
If PowerShell reports that running scripts is disabled on your system:
- Either run `autogit.cmd` directly, or allow local scripts for your user account:
  ```powershell
  Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
  ```

### `autogit` is not recognized after running `install.ps1`
- Open a **new** terminal window so Windows picks up the updated User `PATH`.
- Confirm the AutoGit directory is listed in `[Environment]::GetEnvironmentVariable("Path", "User")`.

### Missing remote `origin`
- AutoGit will warn that `origin` is not configured and skip the push step while keeping your commits and tags local. Add a remote with:
  ```powershell
  git remote add origin <your-repo-url>
  ```

### Undoing a commit
- Run `autogit -Undo` (or press `U` at the session summary prompt) to run `git reset --soft HEAD~1` after confirmation. Your file changes stay staged in the index.

### Cleaning up legacy `.autogit/` folders
- Older versions of AutoGit copied `.autogit/` and `autogit.ps1` into each project. Global AutoGit no longer needs them—you can delete `.autogit/` from your repos or ignore it globally:
  ```powershell
  git config --global core.excludesfile ~/.gitignore_global
  Add-Content ~/.gitignore_global "`n.autogit/"
  ```

---

## License

[MIT License](LICENSE)
