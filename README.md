<p align="center"><img src="icons/icon512.png" width="72" alt="Anamne logo"></p>
<h1 align="center"><a href="https://github.com/mdrzn/getAnamne/releases"><img align="right" height="20" src="https://img.shields.io/github/downloads/mdrzn/getAnamne/total?color=2ea44f" alt="Release downloads"></a> <a href="README.it.md" title="Italiano"><img align="right" width="22" height="22" src="https://github.githubassets.com/images/icons/emoji/unicode/1f1ee-1f1f9.png?v8" alt="IT"></a><a href="README.md" title="English"><img align="right" width="22" height="22" src="https://github.githubassets.com/images/icons/emoji/unicode/1f1ec-1f1e7.png?v8" alt="EN"></a>&nbsp; Anamne</h1>

<p align="center">Search your AI chats in one place. Anamne saves conversations in Chrome as you open them.<br>
Works with ChatGPT, Claude, Gemini, Perplexity, Grok and DeepSeek.</p>

<p align="center"><strong><a href="https://chromewebstore.google.com/detail/famgjpiggdaenmgnemmcjobbogdmghlj">Add to Chrome</a></strong> · <a href="https://getanamne.com/#ax">Try the demo</a> · <a href="docs/guide.md">User guide</a></p>

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/archive-dark.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/archive.png">
  <source media="(prefers-color-scheme: dark)" srcset="docs/tour-dark.webp">
  <img src="docs/tour.webp" width="100%" alt="Searching for Kyoto finds chats with Gemini and ChatGPT. Saved messages shows the starred reply about Kennin-ji.">
</picture>

## Features

<table>
<tr>
<td width="46%"><img src="docs/popup.png" width="400" alt="Popup showing recent chats and the Saved tab"></td>
<td><strong>Recent chats</strong><br><br>Open the popup to pick up a conversation or pause saving. Star a reply in the archive to find it under <strong>Saved</strong>.</td>
</tr>
<tr>
<td><img src="docs/filters.png" width="340" alt="Search filters set to your own messages in Gemini"></td>
<td><strong>Search across assistants</strong><br><br>Remember asking about a rainy day in Kyoto? Try <code>from:me "rainy day"</code>. Narrow the results by site or date, then save the search.<br><br><a href="docs/guide.md#search">Search examples</a></td>
</tr>
<tr>
<td><img src="docs/prompts.png" width="420" alt="A walking route prompt filled in with two hours and Gion, Kyoto"></td>
<td><strong>Reusable prompts</strong><br><br>Write a template with fields like <code>{{neighborhood}}</code>. Preview it here or press <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>P</kbd> in a chat to fill it in.</td>
</tr>
<tr>
<td><img src="docs/commands.png" width="420" alt="The archive command for importing or backing up chats"></td>
<td><strong>Archive commands</strong><br><br>Press <kbd>Ctrl</kbd> <kbd>K</kbd> or <kbd>⌘</kbd> <kbd>K</kbd> to find a chat, switch to reading mode or sync a note to <a href="docs/guide.md#obsidian">Obsidian</a>.</td>
</tr>
</table>

## Get started

[Install Anamne](https://chromewebstore.google.com/detail/famgjpiggdaenmgnemmcjobbogdmghlj) and open a conversation. Click the extension icon to see it in **Recent**.

Already have a ChatGPT or Claude export? [Import your history](docs/guide.md#import) from a ZIP or JSON file.

| [Light](docs/archive.png) | [Dark](docs/archive-dark.png) |
| --- | --- |
| ![Archive in light mode](docs/archive.png) | ![Archive in dark mode](docs/archive-dark.png) |

## Privacy

Anamne is free and open source. Your chats stay in your browser profile. You can [sync Markdown notes to Obsidian](docs/guide.md#obsidian) or [create a backup](docs/guide.md#backups) before changing computers or uninstalling the extension.

[Capture and privacy](docs/capture.md) · [Known limitations](docs/capture.md#limitations) · [Load from source](CONTRIBUTING.md#load-from-source) · [Contribute](CONTRIBUTING.md)

For help, open **Settings → About & support → Report a problem**.

Made by [mdrzn](https://github.com/mdrzn) · [GPL-3.0-or-later](LICENSE)
