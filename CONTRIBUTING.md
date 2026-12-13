# Contributing to Anamne

Use Node 24 and Python 3 for the ZIP interoperability tests. Run `node --test test/*.test.mjs`, then `bash tools/package.sh`. To run the browser checks, install Playwright 1.57 and Chromium as shown in the workflow, unpack the ZIP in an empty directory and run `node integration/browser.cjs /path/to/unpacked`. The test uses an isolated profile.

Keep chat fixtures synthetic. Remove conversation content, account IDs, cookies, headers and private URLs from bug reports. Include a regression test when changing a parser or storage behavior. Describe any new permission or network request in the pull request.

For a release, update the manifest and RELEASE.md, verify the built ZIP and tag the tested commit with v followed by the manifest version. The workflow publishes the tested package on GitHub. Chrome Web Store review is separate.

## Load from source

You can load the repository directly in Chrome.

```sh
git clone https://github.com/mdrzn/getAnamne.git
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the `getAnamne` folder.
3. Open a conversation on a supported site. It appears in the popup.

Built and tested on Chrome. Other Chromium browsers should work but are untested. Obsidian sync needs the File System Access API, which Firefox and Safari don't have.

The Store and unpacked installations have separate databases. [Back up your archive](docs/guide.md#backups) before switching. After replacing the files, reload the unpacked extension in Chrome. Check the installed version in **Settings → About & support**.

## Development

Run the tests with Node 24 and Python 3.

```sh
node --test test/*.test.mjs
```

They cover the parsers (with recorded, anonymized payloads from each site), ChatGPT's UI markup, the endpoint rules, image extraction, the Markdown renderer, archive search, prompt templating and the zip writer.

`tools/package.sh` writes `dist/anamne-v<version>.zip` with only the runtime files, ready for the Chrome Web Store.

### Adding a site

1. Add an entry to `PLATFORMS` and `HOST_PATTERNS` in `platforms.js`.
2. Add a `parse<Site>` function in `parsers.js` and register it in the `PARSERS` map in `background.js`.
3. Add the host to `host_permissions` and the three `content_scripts` match lists in `manifest.json`.
4. Add a test in `test/parsers.test.mjs` with a real payload, with personal content replaced.
