# Contributing to Anamne

Use Node 24 and Python 3 for the ZIP interoperability tests. Run `node --test test/*.test.mjs`, then `bash tools/package.sh`. To run the browser checks, install Playwright 1.57 and Chromium as shown in the workflow, unpack the ZIP in an empty directory and run `node integration/browser.cjs /path/to/unpacked`. The test uses an isolated profile.

Keep chat fixtures synthetic. Remove conversation content, account IDs, cookies, headers and private URLs from bug reports. Include a regression test when changing a parser or storage behavior. Describe any new permission or network request in the pull request.

For a release, update the manifest and RELEASE.md, verify the built ZIP and tag the tested commit with v followed by the manifest version. The workflow publishes the tested package on GitHub. Chrome Web Store review is separate.
