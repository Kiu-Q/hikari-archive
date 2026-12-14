# Build and install Hikari on macOS

From a cloned repository, switch to the branch you want, then run:

```sh
bash tools/build.sh
```

Run this in a normal Terminal window, not with `sudo` and not under Rosetta. On a fresh Mac, approve the Apple Command Line Tools and Homebrew prompts if they appear. The script installs missing Node, Python 3.11 and FFmpeg via Homebrew and restores the checkout's locked npm dependencies with `npm ci`. Internet access is required for a first build.

The installer reads tracked files from the current working tree, including edits to those files. It does **not** pull another branch. Stage newly added source files with `git add` before building. Build files, npm downloads and intermediate helpers are isolated from the checkout. No DMG is made.

After validating the packaged bundle, the script asks the running Hikari to quit and replaces only `/Applications/Hikari.app`. A failed validation restores the previous app. Success removes the temporary build files and staging backup. Open Hikari again from Applications when done. An administrator may need to approve the install if Applications is not writable. Existing settings and model files are not removed.

Provider credentials and custom voice or language models are separate runtime setup; they are not bundled or logged in automatically. An ad-hoc rebuild may cause macOS to request Screen Recording or Accessibility permission again.

If Electron's native rebuild previously failed in `CLTVersion()` with a
`groupdict` error, use the latest installer. It reads the Apple toolchain
version from structured receipts or the modern active SDK, and adjusts only
the temporary npm copy of Electron's version probe. It does not change your
selected Xcode or update system tools.

## Telegram and macOS Keychain

Launching the desktop no longer decrypts saved Telegram credentials on macOS.
Open **Connection → Telegram 私聊 → 解鎖並啟動 Telegram** to unlock them for this
session and resume replies if enabled. macOS may ask for Keychain authorization
at that point, especially after an ad-hoc rebuild. Cancelling leaves the desktop
usable and the encrypted file unchanged. No bot token is sent to the renderer.
An explicitly configured environment-based Telegram service still starts automatically.
