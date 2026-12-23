const assert = require('node:assert/strict');
const {test} = require('node:test');
const Plugin = require('./DiscordAutoUpdate.plugin.js');
const bridge = Symbol.for('Havkz.DiscordAutoUpdate.nativeEvents');

function setup({tray = true, platform = 'win32', readTray, close} = {}) {
    delete globalThis[bridge];
    const events = new Map(), calls = [], data = new Map();
    global.BdApi = {Data: {
        load: (_id, key) => data.get(key), save: (_id, key, value) => data.set(key, value),
        delete: (_id, key) => data.delete(key)
    }};
    global.DiscordNative = {
        process: {platform}, settings: {get: readTray ?? (async () => tray)},
        ipc: {on(event, fn) { assert.ok(!events.has(event)); events.set(event, fn); }, send(...args) {
            calls.push(args);
            if (args[0] === 'TOGGLE_MINIMIZE_TO_TRAY') tray = args[1];
        }},
        window: {async close() { calls.push(['close']); await close?.(); }}
    };
    const plugin = new Plugin();
    plugin.start();
    return {plugin, calls, data, emit: event => events.get(event)?.()};
}

const tick = () => new Promise(resolve => setImmediate(resolve));
const check = ['CHECK_FOR_UPDATES', {allowMultipleUpdates: false}];

test('asks Discord to check at startup, does not exit while visible', async () => {
    const {calls, emit} = setup();
    emit('UPDATE_AVAILABLE');
    emit('UPDATE_DOWNLOADED');
    await tick();
    assert.deepEqual(calls, [check]);
    emit('MAIN_WINDOW_HIDDEN');
    await tick();
    assert.deepEqual(calls, [check, ['TOGGLE_MINIMIZE_TO_TRAY', false], ['close']]);
});

test('waits for native completion after close and restores the tray setting on next start', async () => {
    const {calls, data, emit, plugin} = setup();
    emit('MAIN_WINDOW_HIDDEN');
    emit('UPDATE_AVAILABLE');
    await tick();
    assert.deepEqual(calls, [check]);
    emit('UPDATE_DOWNLOADED');
    emit('UPDATE_DOWNLOADED');
    await tick();
    assert.deepEqual(calls, [check, ['TOGGLE_MINIMIZE_TO_TRAY', false], ['close']]);
    assert.equal(data.size, 1);
    plugin.stop();
    new Plugin().start();
    assert.deepEqual(calls.slice(-2), [['TOGGLE_MINIMIZE_TO_TRAY', true], check]);
    assert.equal(data.size, 0);
});

test('ignores manual updates and does not close after Discord is reopened or disabled', async () => {
    let resolve;
    const {calls, emit, plugin} = setup({readTray: () => new Promise(r => { resolve = r; })});
    emit('MAIN_WINDOW_HIDDEN');
    emit('UPDATE_MANUALLY');
    await tick();
    assert.deepEqual(calls, [check]);
    emit('UPDATE_DOWNLOADED');
    emit('MAIN_WINDOW_FOCUS');
    resolve(true);
    await tick();
    assert.deepEqual(calls, [check]);
    emit('MAIN_WINDOW_HIDDEN');
    plugin.stop();
    resolve(true);
    await tick();
    assert.deepEqual(calls, [check]);
});

test('does not alter an already disabled tray setting or run on another platform', async () => {
    const unsupported = setup({platform: 'linux'});
    assert.deepEqual(unsupported.calls, []);
    const {calls, emit, data} = setup({tray: false});
    emit('UPDATE_DOWNLOADED');
    emit('MAIN_WINDOW_HIDDEN');
    await tick();
    assert.deepEqual(calls, [check, ['close']]);
    assert.equal(data.size, 0);
});

test('only skips rendering a native ready button, and restores rendering on stop', () => {
    const {plugin, emit} = setup();
    class UpdateButton {
        props = {mode: 'UPDATE_DOWNLOADED'};
        doUpdate = () => 'AUTO_UPDATER_QUIT_AND_INSTALL';
        render() { return this.props.mode === 'UPDATE_MANUALLY' ? 'manual' : 'native'; }
        forceUpdate() { this.output = this.render(); }
    }
    const instance = new UpdateButton();
    const chrome = {};
    global.document = {querySelector: () => chrome};
    BdApi.ReactUtils = {getInternalInstance: () => ({child: {type: UpdateButton, stateNode: instance}})};
    BdApi.Patcher = {instead(_id, obj, key, callback) {
        const original = obj[key];
        obj[key] = function (...args) { return callback(this, args, original.bind(this)); };
        return () => { obj[key] = original; };
    }};
    try {
        emit('UPDATE_AVAILABLE');
        assert.equal(instance.render(), 'native');
        emit('UPDATE_DOWNLOADED');
        assert.equal(instance.output, null);
        instance.props.mode = 'UPDATE_MANUALLY';
        assert.equal(instance.render(), 'manual');
        instance.props.mode = 'UPDATE_DOWNLOADED';
        emit('UPDATE_ERROR');
        assert.equal(instance.output, 'native');
        emit('UPDATE_DOWNLOADED');
        plugin.stop();
        assert.equal(instance.output, 'native');
        assert.equal(instance.render(), 'native');
    } finally { delete global.document; }
});
