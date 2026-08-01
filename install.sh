#!/usr/bin/env bash
# AutoGit Project-Local Installer for Linux/macOS/Git Bash
# Usage: Run inside your target project directory:
#   curl -fsSL https://raw.githubusercontent.com/bisuuu4/AutoGit/master/install.sh | bash

set -e

echo ""
echo -e "\033[1;36m==========================================\033[0m"
echo -e "\033[1;36m       AutoGit Project Installer          \033[0m"
echo -e "\033[1;36m==========================================\033[0m"
echo -e "\033[0;90m Setting up AutoGit locally in: $(pwd)\033[0m"
echo ""

# 1. Check Node.js requirement
if command -v node >/dev/null 2>&1; then
    NODE_VER=$(node -v)
    echo -e "\033[0;32m[+] Found Node.js ($NODE_VER)\033[0m"
else
    echo -e "\033[0;31m[x] Node.js is required but not installed or not in PATH.\033[0m"
    echo -e "\033[0;33m    Please install Node.js (v18+) from https://nodejs.org/\033[0m"
    exit 1
fi

# 2. Check Git requirement
if command -v git >/dev/null 2>&1; then
    GIT_VER=$(git --version)
    echo -e "\033[0;32m[+] Found Git ($GIT_VER)\033[0m"
else
    echo -e "\033[0;31m[x] Git is required but not installed or not in PATH.\033[0m"
    echo -e "\033[0;33m    Please install Git from https://git-scm.com/\033[0m"
    exit 1
fi

REPO_URL="https://github.com/bisuuu4/AutoGit.git"
TARGET_DIR="./.autogit"

# 3. Clone or copy AutoGit inside ./.autogit
echo -e "\n\033[1;36m[*] Setting up isolated AutoGit directory (.autogit)...\033[0m"

if [ -d "$TARGET_DIR" ]; then
    echo -e "\033[0;33m    .autogit directory exists. Updating code...\033[0m"
    (cd "$TARGET_DIR" && git pull origin master --quiet || true)
else
    echo -e "\033[0;90m    Cloning AutoGit into ./.autogit...\033[0m"
    if ! git clone --depth 1 "$REPO_URL" "$TARGET_DIR" --quiet 2>/dev/null; then
        echo -e "\033[0;33m    Remote repo unreachable, performing local fallback copy...\033[0m"
        mkdir -p "$TARGET_DIR"
        cp -f ./package.json "$TARGET_DIR/" 2>/dev/null || true
        cp -r ./bin "$TARGET_DIR/" 2>/dev/null || true
        cp -r ./src "$TARGET_DIR/" 2>/dev/null || true
        cp -f ./README.md "$TARGET_DIR/" 2>/dev/null || true
    fi
fi

# 4. Install standalone dependencies inside ./.autogit
echo -e "\n\033[1;36m[*] Installing standalone Node dependencies inside ./.autogit...\033[0m"
(
    cd "$TARGET_DIR"
    npm install --omit=dev --no-fund --no-audit --quiet
)
echo -e "\033[0;32m[+] Node dependencies installed locally.\033[0m"

# 5. Create local Bash launcher script (./autogit)
cat << 'EOF' > autogit
#!/usr/bin/env bash
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" >/dev/null 2>&1 && pwd )"
node "$DIR/.autogit/bin/autogit.js" "$@"
EOF
chmod +x autogit
echo -e "\033[0;32m[+] Created project launcher script: ./autogit\033[0m"

# 6. Protect project gitignore
GITIGNORE_PATH="./.gitignore"
IGNORE_ENTRIES=(".autogit/" "autogit.ps1" "autogit")

if [ -f "$GITIGNORE_PATH" ]; then
    for entry in "${IGNORE_ENTRIES[@]}"; do
        if ! grep -qF "$entry" "$GITIGNORE_PATH"; then
            echo "$entry" >> "$GITIGNORE_PATH"
        fi
    done
    echo -e "\033[0;32m[+] Added .autogit items to project .gitignore\033[0m"
else
    printf "# AutoGit Local Tools\n.autogit/\nautogit.ps1\nautogit\n" > "$GITIGNORE_PATH"
    echo -e "\033[0;32m[+] Created .gitignore with AutoGit entries.\033[0m"
fi

echo ""
echo -e "\033[1;32m==========================================\033[0m"
echo -e "\033[1;32m       AutoGit Setup Complete!            \033[0m"
echo -e "\033[1;32m==========================================\033[0m"
echo -e "\033[1;37m Run the tool anytime inside this project:\033[0m"
echo -e "\033[1;36m   ./autogit\033[0m"
echo ""
