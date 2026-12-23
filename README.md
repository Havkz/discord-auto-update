# Discord Auto Update

![Platform: Windows](https://img.shields.io/badge/platform-Windows-2563EB) ![Plugin: BetterDiscord](https://img.shields.io/badge/plugin-BetterDiscord-1D4ED8)

A BetterDiscord plugin that asks Discord to check for updates at launch and lets a pending update finish after you close the window to the system tray. It uses Discord’s own updater and does not reopen the window.

## Install

1. Download `DiscordAutoUpdate.plugin.js` from the [latest GitHub release](https://github.com/Havkz/discord-auto-update/releases/latest) or use the [direct download](https://github.com/Havkz/discord-auto-update/releases/latest/download/DiscordAutoUpdate.plugin.js).
2. In Discord, open **Settings → BetterDiscord → Plugins → Open Plugins Folder** and place the file there.
3. Enable **DiscordAutoUpdate**. Keep **Windows Settings → Minimize to Tray** enabled in Discord if you want downloads to continue after clicking **X**.

## How it works

- The plugin requests one native update check when it loads. Discord handles scheduled checks. Once a native update is ready and the plugin takes over, it stops rendering the update button locally. Manual updates remain visible.
- If you close to the tray, the native updater can finish in the background. Once Discord reports the update is ready, the plugin exits the client without relaunching it. Discord’s launcher applies the staged version on your next launch.
- If there is no update, closing behaves as usual. If you quit Discord outright, the plugin cannot keep an unfinished download running. Manual installer prompts and web-only updates are not automated.

The plugin is Windows-only and relies on internal Discord events. To quit after an update, it temporarily disables **Minimize to Tray** and restores your previous setting the next time it loads. If you remove the plugin before then, turn that setting back on manually.

## Development

```sh
node --test updater.test.cjs
```

Tests simulate the Discord and BetterDiscord bridges. They verify update and close handling, not a live update installation.
