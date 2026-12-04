# Zero Install npm bootstrapper

This npm package lets you run [Zero Install](https://0install.net/) (0install) commands with `npx`, without having to install 0install first:

```
npx zeroinstall --version
npx zeroinstall COMMAND [OPTIONS]
```

## Developer dependency

You can also reference 0install as a developer dependency in your `package.json`:

```
npm install zeroinstall --save-dev
```

This allows you to use the `0install` command to launch other tools as part of npm scripts.

```json
{
  "scripts": {
    "diagrams": "0install run https://apps.0install.net/utils/plantuml.xml -tsvg docs/*.puml",
    "lint-json": "0install run https://apps.0install.net/utils/jq.xml empty config/*.json"
  }
}
```

## Continuous integration

- Use `npx --yes zeroinstall ...` to skip npm's prompt to install the package.
- Cache `~/.cache/0install.net` (Linux / macOS) or `%LOCALAPPDATA%\0install.net` (Windows) between runs. It holds both the downloaded 0install and the tools it downloads.
- On GitHub Actions, you can use [0install/github-actions](https://github.com/0install/github-actions) instead.

## How it works

It does the same as the bootstrap scripts [0install.sh](https://get.0install.net/0install.sh) and [0install.ps1](https://get.0install.net/0install.ps1):

- If `0install` is on your `PATH`, it runs that.
- Otherwise it downloads 0install on-demand and caches it:
  - Windows: `0install.exe` from https://get.0install.net/, cached in `%LOCALAPPDATA%\0install.net\bootstrapper`
  - Linux / macOS: the release archive for your OS and CPU from https://get.0install.net/, cached in `~/.cache/0install.net`. Set `ZEROINSTALL_VERSION` to pick a version other than `latest`.

## Requirements

- Node.js 18.15 or newer
- Linux / macOS: `tar` with bzip2 support
