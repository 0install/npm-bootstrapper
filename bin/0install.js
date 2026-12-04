#!/usr/bin/env node
// Runs 0install from the PATH or downloads it on-demand.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const isWindows = process.platform === 'win32';
const baseUrl = 'https://get.0install.net';

// Set for child processes, so a 0install on the PATH that turns out to be this wrapper again does not loop forever
const recursionGuard = 'ZEROINSTALL_NPM_WRAPPER';

function printHelp() {
    console.log('This command runs 0install from your PATH or downloads it on-demand.');
    console.log('');
    console.log('To run 0install commands without adding 0install to your PATH:');
    if (!isWindows) console.log('npx zeroinstall --help');
    console.log('npx zeroinstall COMMAND [OPTIONS]');
    console.log('');
    if (isWindows) {
        console.log('To deploy 0install to your user profile:');
        console.log('npx zeroinstall self deploy');
        console.log('');
        console.log('To deploy 0install to your machine:');
        console.log('npx zeroinstall self deploy --machine');
    } else {
        console.log('To install to /usr/local:');
        console.log('sudo npx zeroinstall install local');
        console.log('');
        console.log('To install to your home directory:');
        console.log('npx zeroinstall install home');
    }
}

/** Searches the PATH for a 0install executable, skipping this wrapper itself. */
function findOnPath() {
    if (process.env[recursionGuard]) return null;

    // On Windows, only consider .exe files; this skips the .cmd/.ps1 shims npm generates for this wrapper
    const names = isWindows ? ['0install.exe'] : ['0install'];
    const self = realpath(process.argv[1]);

    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
        if (!dir) continue;
        for (const name of names) {
            const candidate = path.join(dir, name);
            try {
                const stat = fs.statSync(candidate);
                if (!stat.isFile()) continue;
                if (!isWindows) fs.accessSync(candidate, fs.constants.X_OK);
            } catch {
                continue;
            }
            if (realpath(candidate) === self) continue; // npm's symlink to this wrapper
            return candidate;
        }
    }
    return null;
}

function realpath(file) {
    try {
        return fs.realpathSync(file);
    } catch {
        return file;
    }
}

async function download(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(response.status === 404
            ? `0install is not available for this platform (${url} not found).`
            : `Failed to download ${url}: HTTP ${response.status} ${response.statusText}`);
    }
    return Readable.fromWeb(response.body);
}

/** Downloads 0install.exe, unless it is already cached. */
async function downloadWindows() {
    const dir = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), '0install.net', 'bootstrapper');
    const file = path.join(dir, '0install.exe');
    if (fs.existsSync(file)) return file;

    fs.mkdirSync(dir, { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    try {
        await pipeline(await download(`${baseUrl}/0install.exe`), fs.createWriteStream(temp));
        moveIntoPlace(temp, file);
    } finally {
        fs.rmSync(temp, { force: true });
    }
    return file;
}

/** Downloads and extracts a 0install release archive, unless it is already cached. */
async function downloadUnix() {
    const release = `0install-${os.type().toLowerCase()}-${os.machine()}-${process.env.ZEROINSTALL_VERSION || 'latest'}`;
    const dir = path.join(os.homedir(), '.cache', '0install.net', release);
    if (fs.existsSync(path.join(dir, 'files', '0install'))) return dir;

    console.error('Downloading 0install...');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    const temp = `${dir}.${process.pid}.tmp`;
    fs.mkdirSync(temp, { recursive: true });
    try {
        const archive = await download(`${baseUrl}/${release}.tar.bz2`);
        const tar = spawn('tar', ['xj', '--strip-components', '1', '--directory', temp], { stdio: ['pipe', 'inherit', 'inherit'] });
        const exited = new Promise((resolve, reject) => {
            tar.on('error', reject);
            tar.on('close', resolve);
        });
        await pipeline(archive, tar.stdin);
        const code = await exited;
        if (code !== 0) throw new Error(`Failed to extract ${release}.tar.bz2 (tar exited with code ${code}).`);
        moveIntoPlace(temp, dir);
    } finally {
        fs.rmSync(temp, { recursive: true, force: true });
    }
    return dir;
}

/** Renames temp to target, tolerating a concurrent process having done the same first. */
function moveIntoPlace(temp, target) {
    try {
        fs.renameSync(temp, target);
    } catch (error) {
        if (!fs.existsSync(target)) throw error;
    }
}

/** Runs a child process with the console attached and exits with its exit code. */
function run(file, args) {
    const child = spawn(file, args, {
        stdio: 'inherit',
        env: { ...process.env, [recursionGuard]: '1' },
    });

    // The child receives Ctrl+C from the terminal itself; let it decide how to handle it
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
        process.on(signal, () => child.kill(signal));
    }

    child.on('error', error => fail(error));
    child.on('exit', (code, signal) => {
        if (signal) {
            process.removeAllListeners(signal);
            process.kill(process.pid, signal);
        } else {
            process.exit(code ?? 1);
        }
    });
}

function fail(error) {
    console.error(error.message);
    process.exit(1);
}

async function main(args) {
    if (args.length === 0) {
        printHelp();
        process.exit(isWindows ? 0 : 1);
    }

    if (isWindows) {
        run(findOnPath() ?? await downloadWindows(), args);
    } else if (args[0] === 'install') {
        run(path.join(await downloadUnix(), 'install.sh'), args.slice(1));
    } else {
        run(findOnPath() ?? path.join(await downloadUnix(), 'files', '0install'), args);
    }
}

main(process.argv.slice(2)).catch(fail);
