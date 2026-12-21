// Counts today's local, unpushed commits (spec.md R6). Uses only Gio, so it
// runs in plain gjs for tests as well as inside GNOME Shell.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');
Gio._promisify(Gio.File.prototype, 'query_info_async');
Gio._promisify(Gio.File.prototype, 'enumerate_children_async');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async');

export const MAX_REPOS = 50;

// Stops a repo's own config from making git run a program during the scan.
const SAFE_CONFIG = ['-c', 'core.fsmonitor=false'];

export function buildEmailArgv(repo) {
    return ['git', '-C', repo, ...SAFE_CONFIG, 'config', 'user.email'];
}

export function buildCountArgv(repo, email, today) {
    return [
        'git', '-C', repo, ...SAFE_CONFIG,
        'rev-list', '--count', '--branches', '--not', '--remotes',
        `--since=${today}T00:00:00`, '--fixed-strings', `--author=<${email}>`, '--',
    ];
}

// Missing or unreadable paths are expected (folders get moved or deleted);
// anything else, such as cancellation, propagates.
function isSkippable(error) {
    return error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND) ||
        error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.PERMISSION_DENIED) ||
        error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_DIRECTORY);
}

async function exists(file, cancellable) {
    try {
        await file.query_info_async('standard::type', Gio.FileQueryInfoFlags.NONE,
            GLib.PRIORITY_DEFAULT, cancellable);
        return true;
    } catch (error) {
        if (isSkippable(error))
            return false;
        throw error;
    }
}

async function listSubfolders(dir, cancellable) {
    let enumerator;
    try {
        enumerator = await dir.enumerate_children_async('standard::name,standard::type',
            Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, cancellable);
    } catch (error) {
        if (isSkippable(error))
            return [];
        throw error;
    }

    const names = [];
    try {
        for (;;) {
            const infos = await enumerator.next_files_async(64, GLib.PRIORITY_DEFAULT, cancellable);
            if (infos.length === 0)
                break;
            for (const info of infos) {
                if (info.get_file_type() === Gio.FileType.DIRECTORY)
                    names.push(info.get_name());
            }
        }
    } finally {
        enumerator.close(null);
    }
    return names.sort().map(name => dir.get_child(name));
}

async function findRepos(folders, cancellable) {
    const repos = [];
    const add = file => {
        const repoPath = file.get_path();
        if (repos.length < MAX_REPOS && !repos.includes(repoPath))
            repos.push(repoPath);
    };

    for (const folder of folders) {
        const dir = Gio.File.new_for_path(folder);
        if (!await exists(dir, cancellable))
            continue;

        if (await exists(dir.get_child('.git'), cancellable)) {
            add(dir);
            continue;
        }

        for (const sub of await listSubfolders(dir, cancellable)) {
            if (repos.length >= MAX_REPOS)
                break;
            if (await exists(sub.get_child('.git'), cancellable))
                add(sub);
        }
    }
    return repos;
}

async function runGit(argv, cancellable) {
    const launcher = new Gio.SubprocessLauncher({
        flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE,
    });
    launcher.setenv('GIT_TERMINAL_PROMPT', '0', true);
    launcher.setenv('GIT_OPTIONAL_LOCKS', '0', true);

    const proc = launcher.spawnv(argv);
    const [stdout] = await proc.communicate_utf8_async(null, cancellable);
    return {ok: proc.get_successful(), stdout: (stdout ?? '').trim()};
}

// Repos run one after another so a scan never starts dozens of processes.
export async function countLocalCommits(folders, today, cancellable = null) {
    const repos = await findRepos(folders, cancellable);
    let count = 0;

    for (const repo of repos) {
        const email = await runGit(buildEmailArgv(repo), cancellable);
        if (!email.ok || email.stdout === '')
            continue;

        const result = await runGit(buildCountArgv(repo, email.stdout, today), cancellable);
        if (!result.ok)
            continue;

        const repoCount = Number.parseInt(result.stdout, 10);
        if (Number.isNaN(repoCount))
            throw new Error(`git rev-list printed an unexpected count in ${repo}`);
        count += repoCount;
    }

    return {count, repos: repos.length};
}
