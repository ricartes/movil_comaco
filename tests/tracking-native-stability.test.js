const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const NATIVE = 'plugins-local/cordova-plugin-comaco-tracking/src/android';
const read = (name) => fs.readFileSync(path.join(root, NATIVE, name), 'utf8');
const javaFiles = () => fs.readdirSync(path.join(root, NATIVE)).filter((name) => name.endsWith('.java'));

function methodBody(source, signature) {
    const start = source.indexOf(signature);
    assert.ok(start >= 0, `missing ${signature}`);
    let depth = 0;
    for (let i = source.indexOf('{', start); i < source.length; i++) {
        if (source[i] === '{') depth++;
        if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
    }
    throw new Error(`unterminated ${signature}`);
}

// Crashlytics 2026-12-04: SQLiteDatabaseLockedException in recordLocationCallback killed the
// app right after the camera returned. Every component opened its own SQLiteOpenHelper on the
// same file, so two connections wrote at once and SQLite answered SQLITE_BUSY.
for (const store of ['TrackingStore', 'DeviceAuditStore']) {
    test(`1 ${store} is shared by the whole process instead of one connection per component`, () => {
        const source = read(`${store}.java`);
        assert.match(source, new RegExp(`static ${store} get\\(Context context\\)`));
        assert.match(source, new RegExp(`private ${store}\\(Context context\\)`));
        assert.equal((source.match(new RegExp(`new ${store}\\(`, 'g')) || []).length, 1, 'only get() creates it');
        for (const name of javaFiles().filter((file) => file !== `${store}.java`)) {
            assert.doesNotMatch(read(name), new RegExp(`new ${store}\\(`), `${name} opens its own ${store}`);
        }
    });

    test(`2 closing ${store} from one component does not close the shared connection`, () => {
        const close = methodBody(read(`${store}.java`), 'public synchronized void close()');
        assert.doesNotMatch(close, /super\.close\(\)/);
    });
}

test('3 a failed location heartbeat write is logged instead of killing the app', () => {
    const body = methodBody(read('TrackingForegroundService.java'), 'public void onLocationChanged(');
    const heartbeat = body.indexOf('store.recordLocationCallback(');
    assert.ok(heartbeat > 0);
    assert.ok(body.lastIndexOf('try {', heartbeat) >= 0, 'recordLocationCallback is not inside a try block');
    assert.match(body, /catch \(RuntimeException [a-z]+\)/);
});

// Crashlytics 2026-12-03/04: NoSuchMethodError isExemptFromLowPowerStandby on a Samsung A32
// with Android 13. The method exists since API 34, but the guard only required API 33.
test('4 low power standby exemption is read only on Android 14+ and never crashes the inspector', () => {
    const body = methodBody(read('PowerPolicyInspector.java'), 'private JSONObject lowPowerStandby(');
    const exempt = body.indexOf('power.isExemptFromLowPowerStandby()');
    assert.ok(exempt > 0);
    assert.match(body.slice(0, exempt), /Build\.VERSION\.SDK_INT >= 34/);
    assert.match(body, /catch \(Throwable [a-z]+\)/);
});
