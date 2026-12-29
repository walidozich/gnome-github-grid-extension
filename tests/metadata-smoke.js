// Tests metadata.json against what GNOME Shell and extensions.gnome.org read
// (spec.md Project Facts: GNOME Shell 46 to 51). extensions.gnome.org numbers
// every upload itself, so metadata.json must not carry its own version label.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import System from 'system';

const dir = GLib.build_filenamev([GLib.get_current_dir(), 'github-grid@walidozich']);
const [, bytes] = Gio.File.new_for_path(GLib.build_filenamev([dir, 'metadata.json'])).load_contents(null);
const metadata = JSON.parse(new TextDecoder().decode(bytes));
const schemaXml = new TextDecoder().decode(Gio.File.new_for_path(
    GLib.build_filenamev([dir, 'schemas', 'org.gnome.shell.extensions.github-grid.gschema.xml'])).load_contents(null)[1]);

let failures = 0;
function check(name, actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a === e)
        return;
    failures += 1;
    print(`FAIL ${name}: expected ${e}, got ${a}`);
}

check('uuid matches the folder name', metadata.uuid, 'github-grid@walidozich');
check('no version-name', 'version-name' in metadata, false);
check('shell-version', metadata['shell-version'], ['46', '47', '48', '49', '50', '51']);
check('settings-schema is defined in the schema file',
    schemaXml.includes(`id="${metadata['settings-schema']}"`), true);

if (failures > 0) {
    print(`${failures} metadata test(s) failed.`);
    System.exit(1);
}
print('Metadata tests passed.');
