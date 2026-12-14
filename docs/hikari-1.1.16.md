# Hikari 1.1.16 main integration

The GitHub source implements Hermes migration, local oMLX and ChatGPT-backed desktop modes, plus an optional Telegram channel. This is a port onto the public repository, not a reproducible copy of an earlier local build. No patch step is needed.

From the repository root:

```sh
npm ci
node --test test/*.test.js
npm run build
```

Telegram remains disabled until explicitly configured. It needs a dedicated bot, one authorized private user, a signed-in Codex CLI, a local speech model, and FFmpeg with Opus support. The app warns about the information sent to ChatGPT before enabling the integration. See Connection settings.
