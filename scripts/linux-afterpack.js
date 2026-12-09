'use strict';
// electron-builder "afterPack" hook. Does nothing for Windows builds.
//
// Linux only: replaces the app executable with a tiny launcher script. Chromium's security sandbox needs
// either a root-owned SUID helper (the .deb installs one) or "unprivileged user namespaces" (blocked by
// default on Ubuntu 24.04+ and some Debian setups; an AppImage cannot carry a SUID helper). On such
// systems a plain Electron app refuses to start at all, so the launcher adds --no-sandbox ONLY there
// (or when running as root, where Chromium requires it). Everywhere else the sandbox stays on.
const fs = require('fs');
const path = require('path');

const LAUNCHER = `#!/bin/bash
# DocuView launcher (generated at build time by scripts/linux-afterpack.js)
HERE="$(dirname "$(readlink -f "$0")")"
EXTRA=()
if [ "$(id -u)" = "0" ]; then
  EXTRA+=(--no-sandbox)                      # Chromium refuses to sandbox as root
elif [ ! -u "$HERE/chrome-sandbox" ]; then   # no SUID helper (AppImage, or a manual install)
  if [ "$(cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null)" = "0" ] \\
    || [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" = "1" ] \\
    || { command -v unshare >/dev/null 2>&1 && ! unshare -Ur true >/dev/null 2>&1; }; then
    EXTRA+=(--no-sandbox)                    # the sandbox cannot start here: run without instead of not at all
  fi
fi
exec -a "$0" "$HERE/@BIN@" "\${EXTRA[@]}" "$@"
`;

exports.LAUNCHER = LAUNCHER;

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'linux') return;
  const linuxCfg = (context.packager && context.packager.config && context.packager.config.linux) || {};
  const name = linuxCfg.executableName || 'docuview';
  const exe = path.join(context.appOutDir, name);
  const real = exe + '.bin';
  if (!fs.existsSync(exe)) throw new Error('afterPack: executable not found: ' + exe);
  fs.renameSync(exe, real);
  fs.writeFileSync(exe, LAUNCHER.replace('@BIN@', path.basename(real)), { mode: 0o755 });
  fs.chmodSync(exe, 0o755);
};
