/**
 * @name DiscordAutoUpdate
 * @author Havkz
 * @version 1.0.0
 * @description Checks for Discord updates at startup and exits after a pending update finishes when you close to tray.
 * @website https://github.com/Havkz/discord-auto-update
 * @source https://github.com/Havkz/discord-auto-update/blob/main/DiscordAutoUpdate.plugin.js
 */

const ID = 'DiscordAutoUpdate';
const RESTORE = 'restoreTrayOnStartup';
const BRIDGE = Symbol.for('Havkz.DiscordAutoUpdate.nativeEvents');
const EVENTS = ['CHECKING_FOR_UPDATES', 'UPDATE_AVAILABLE', 'UPDATE_DOWNLOADED',
    'UPDATE_NOT_AVAILABLE', 'UPDATE_ERROR', 'UPDATE_MANUALLY', 'MAIN_WINDOW_HIDDEN', 'MAIN_WINDOW_FOCUS'];

module.exports = class DiscordAutoUpdate {
    start() {
        const native = globalThis.DiscordNative;
        if (native?.process?.platform !== 'win32' || typeof native.ipc?.on !== 'function' ||
            typeof native.ipc?.send !== 'function' || typeof native.window?.close !== 'function' ||
            typeof native.settings?.get !== 'function') return;

        // The native bridge provides no off(); keep one listener per event across hot reloads.
        const bridge = globalThis[BRIDGE] ??= {registered: new Set(), handle: null};
        this.bridge = bridge;
        this.native = native;
        this.ready = false;
        this.hidden = false;
        this.closing = false;
        bridge.handle = this.onEvent;
        try {
            for (const event of EVENTS) {
                if (bridge.registered.has(event)) continue;
                native.ipc.on(event, () => bridge.handle?.(event));
                bridge.registered.add(event);
            }
            this.restoreTray();
            native.ipc.send('CHECK_FOR_UPDATES', {allowMultipleUpdates: false});
        } catch (error) {
            this.stop();
            console.warn(`[${ID}] Native updater is unavailable.`, error);
        }
    }

    stop() {
        if (this.bridge?.handle === this.onEvent) this.bridge.handle = null;
        this.hidden = false;
        this.ready = false;
    }

    onEvent = (event) => {
        if (event === 'MAIN_WINDOW_HIDDEN') this.hidden = true;
        else if (event === 'MAIN_WINDOW_FOCUS') this.hidden = false;
        else this.ready = event === 'UPDATE_DOWNLOADED';
        if (this.hidden && this.ready && !this.closing) void this.finishClose();
    };

    restoreTray() {
        if (BdApi.Data.load(ID, RESTORE) !== true) return;
        this.native.ipc.send('TOGGLE_MINIMIZE_TO_TRAY', true);
        BdApi.Data.delete(ID, RESTORE);
    }

    async finishClose() {
        this.closing = true;
        try {
            const trayEnabled = await this.native.settings.get('MINIMIZE_TO_TRAY', true);
            if (!this.hidden || !this.ready || this.bridge.handle !== this.onEvent) return;
            if (trayEnabled === true) {
                // The native X action would otherwise hide the window again instead of quitting.
                BdApi.Data.save(ID, RESTORE, true);
                this.native.ipc.send('TOGGLE_MINIMIZE_TO_TRAY', false);
                if (await this.native.settings.get('MINIMIZE_TO_TRAY', true) !== false) {
                    throw new Error('Discord did not accept the temporary tray setting');
                }
                if (!this.hidden || !this.ready || this.bridge.handle !== this.onEvent) {
                    this.restoreTray();
                    return;
                }
            }
            await this.native.window.close();
        } catch (error) {
            try { this.restoreTray(); } catch { /* Retry restoration on the next launch. */ }
            console.warn(`[${ID}] Could not quit after the update.`, error);
        } finally {
            this.closing = false;
        }
    }
};
