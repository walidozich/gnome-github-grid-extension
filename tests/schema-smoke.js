// Tests the compiled GSettings schema itself: numeric ranges and defaults
// (spec.md Project Facts, R3, R4, R7). Values outside a range are rejected by
// GSettings, whatever writes them (preferences, gsettings, dconf-editor).
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import System from 'system';

const SCHEMA_ID = 'org.gnome.shell.extensions.github-grid';
const schemaDir = GLib.build_filenamev([GLib.get_current_dir(), 'github-grid@walidozich', 'schemas']);
const targetDir = GLib.dir_make_tmp('github-grid-schema-XXXXXX');

const [, , stderr, status] = GLib.spawn_sync(null,
    ['glib-compile-schemas', '--strict', '--targetdir', targetDir, schemaDir],
    null, GLib.SpawnFlags.SEARCH_PATH, null);
if (status !== 0)
    throw new Error(`glib-compile-schemas failed: ${new TextDecoder().decode(stderr)}`);

const source = Gio.SettingsSchemaSource.new_from_directory(targetDir, null, false);
const schema = source.lookup(SCHEMA_ID, false);

let failures = 0;
function check(name, actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a === e)
        return;
    failures += 1;
    print(`FAIL ${name}: expected ${e}, got ${a}`);
}

function rangeOf(key) {
    const [kind, value] = schema.get_key(key).get_range().deepUnpack();
    return kind === 'range' ? value.deepUnpack() : kind;
}
const accepts = (key, n) => schema.get_key(key).range_check(new GLib.Variant('i', n));

for (const [key, min, max] of [
    ['refresh-interval-minutes', 5, 1440],
    ['daily-goal', 1, 50],
    ['reminder-hour', 0, 23],
    ['reminder-minute', 0, 59],
]) {
    check(`${key} range`, rangeOf(key), [min, max]);
    check(`${key} rejects ${min - 1}`, accepts(key, min - 1), false);
    check(`${key} rejects ${max + 1}`, accepts(key, max + 1), false);
}

check('refresh default', schema.get_key('refresh-interval-minutes').get_default_value().unpack(), 60);
check('username default is empty', schema.get_key('username').get_default_value().unpack(), '');

GLib.unlink(GLib.build_filenamev([targetDir, 'gschemas.compiled']));
GLib.rmdir(targetDir);

if (failures > 0) {
    print(`${failures} schema test(s) failed.`);
    System.exit(1);
}
print('Schema tests passed.');
