// Tests for spec.md R6 against real temporary git repositories.
import GLib from 'gi://GLib';
import System from 'system';

import {
    MAX_REPOS,
    buildCountArgv,
    buildEmailArgv,
    countLocalCommits,
} from '../github-grid@walidozich/localCommits.js';

let failures = 0;

function check(name, actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a === e)
        return;
    failures += 1;
    print(`FAIL ${name}: expected ${e}, got ${a}`);
}

// Keep the developer's own git config (global email, hooks, signing) out of the test.
GLib.setenv('GIT_CONFIG_GLOBAL', '/dev/null', true);
GLib.setenv('GIT_CONFIG_NOSYSTEM', '1', true);

const ME = 'me@example.com';
const today = GLib.DateTime.new_now_local().format('%Y-%m-%d');
const yesterday = GLib.DateTime.new_now_local().add_days(-1).format('%Y-%m-%dT12:00:00');
const root = GLib.dir_make_tmp('github-grid-local-XXXXXX');

function run(argv, cwd, extraEnv = {}) {
    let envp = GLib.get_environ();
    for (const [key, value] of Object.entries(extraEnv))
        envp = GLib.environ_setenv(envp, key, value, true);
    const [, , stderr, status] = GLib.spawn_sync(cwd, argv, envp, GLib.SpawnFlags.SEARCH_PATH, null);
    if (status !== 0)
        throw new Error(`${argv.join(' ')} failed: ${new TextDecoder().decode(stderr)}`);
}

function makeRepo(path, email = ME) {
    GLib.mkdir_with_parents(path, 0o755);
    run(['git', 'init', '-q', '-b', 'main'], path);
    if (email)
        run(['git', 'config', 'user.email', email], path);
    run(['git', 'config', 'user.name', 'Test'], path);
    return path;
}

function commit(repo, {email = null, date = null} = {}) {
    const argv = ['git'];
    if (email)
        argv.push('-c', `user.email=${email}`);
    argv.push('commit', '-q', '--allow-empty', '-m', 'work');
    run(argv, repo, date ? {GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date} : {});
}

const path = (...parts) => GLib.build_filenamev([root, ...parts]);

// --- argv builders: exact arrays, folder always its own argument ---
check('email argv', buildEmailArgv('/x/my repo'),
    ['git', '-C', '/x/my repo', '-c', 'core.fsmonitor=false', 'config', 'user.email']);
check('count argv', buildCountArgv('/x/my repo', 'a@b.c', '2026-12-21'), [
    'git', '-C', '/x/my repo', '-c', 'core.fsmonitor=false',
    'rev-list', '--count', '--branches', '--not', '--remotes',
    '--since=2026-12-21T00:00:00', '--fixed-strings', '--author=<a@b.c>', '--',
]);

// A: no remote, 2 commits today by me, 1 by someone else, 1 by me yesterday.
const repoA = makeRepo(path('projects', 'a'));
commit(repoA, {date: yesterday});
commit(repoA);
commit(repoA);
commit(repoA, {email: 'other@example.com'});

// B: has a remote; 1 commit pushed, 1 not.
const origin = path('origin.git');
run(['git', 'init', '-q', '--bare', origin], root);
const repoB = makeRepo(path('projects', 'b'));
run(['git', 'remote', 'add', 'origin', origin], repoB);
commit(repoB);
run(['git', 'push', '-q', 'origin', 'main'], repoB);
commit(repoB);

// Not a repo, and a repo without user.email.
GLib.mkdir_with_parents(path('projects', 'notes'), 0o755);
const noEmail = makeRepo(path('no-email'), null);
commit(noEmail, {email: ME});

// Folder name that would break a shell command.
const weird = makeRepo(path('weird; name $(touch PWNED)'));
commit(weird);

// Repo whose own config tries to make git run a program.
const marker = path('HOSTILE-RAN');
const hostile = makeRepo(path('hostile'));
run(['git', 'config', 'core.fsmonitor', `touch '${marker}'`], hostile);
run(['git', 'config', 'log.showSignature', 'true'], hostile);
run(['git', 'config', 'gpg.program', `sh -c "touch '${marker}'"`], hostile);
commit(hostile);
// The setup commit itself triggers core.fsmonitor; only the scan is under test.
GLib.unlink(marker);

check('no remote: only my commits from today', await countLocalCommits([repoA], today), {count: 2, repos: 1});
check('pushed commits are not counted', await countLocalCommits([repoB], today), {count: 1, repos: 1});
check('parent folder scans repos one level down', await countLocalCommits([path('projects')], today), {count: 3, repos: 2});
check('non-repo folder', await countLocalCommits([path('projects', 'notes')], today), {count: 0, repos: 0});
check('missing folder is skipped', await countLocalCommits([path('does-not-exist')], today), {count: 0, repos: 0});
check('repo without user.email counts nothing', await countLocalCommits([noEmail], today), {count: 0, repos: 1});
check('folder name with shell characters', await countLocalCommits([weird], today), {count: 1, repos: 1});
check('no shell ran', GLib.file_test(path('PWNED'), GLib.FileTest.EXISTS) ||
    GLib.file_test(GLib.build_filenamev([GLib.get_current_dir(), 'PWNED']), GLib.FileTest.EXISTS), false);
check('hostile repo still counted', await countLocalCommits([hostile], today), {count: 1, repos: 1});
check('hostile repo config ran nothing', GLib.file_test(marker, GLib.FileTest.EXISTS), false);
check('two folders add up', await countLocalCommits([repoA, repoB], today), {count: 3, repos: 2});

// Cap: a parent folder with more than MAX_REPOS repos.
for (let i = 0; i < MAX_REPOS + 2; i++)
    makeRepo(path('many', `r${i}`));
check('repo cap', (await countLocalCommits([path('many')], today)).repos, MAX_REPOS);

run(['rm', '-rf', root], '/');

if (failures > 0) {
    print(`${failures} local commit test(s) failed.`);
    System.exit(1);
}
print('Local commit tests passed.');
