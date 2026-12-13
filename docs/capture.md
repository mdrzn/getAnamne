# Capture and privacy

[Back to Anamne](../README.md) · [Privacy policy](https://getanamne.com/privacy.html)

## How capture works

Anamne reads conversation data from the JSON responses that the chat sites load.

1. `inject.js` runs in the page's own context and wraps `fetch` and `XMLHttpRequest`. It copies the response bodies of conversation endpoints and never changes the originals. Most sites send a whole conversation only when you open it, so when a reply finishes streaming `inject.js` asks for the conversation once more, the way the page does on load, with the page's own login headers. ChatGPT and Gemini answer with the last 10 turns, which are merged into the saved conversation by message id; the other sites send the whole conversation. The rules for each site are in `platforms.js`.
2. `platforms.js` decides which endpoints are conversations, one entry per site.
3. `bridge.js` forwards those payloads to the service worker. Claude now loads conversations in a binary format, so on claude.ai `bridge.js` requests the same conversation as JSON (`claude-rest.js` builds the URL), when you open it and after each reply.
4. `background.js` turns them into one common shape with `parsers.js` and stores them in IndexedDB through `db.js`.
5. The popup reads lightweight summaries. Search runs in a worker. Folder access begins in a visible extension page. Daily jobs reuse existing grants and report permission failures in Settings.

If a platform changes its response format, check Settings for capture status. Some changes can prevent a request from being recognized at all.

## Privacy

Anamne has no account and no analytics, and your conversations are never sent to Anamne. They're stored in your browser's IndexedDB and leave it only when you sync or export them to a folder you chose.

The table lists the requests the extension makes.

| What | Where | When |
|---|---|---|
| ChatGPT images | `chatgpt.com`, with your existing session | when a captured ChatGPT conversation has images |
| Gemini images | `lh3.googleusercontent.com` | when a captured Gemini conversation has images |
| Claude conversations | `claude.ai`, with your existing session | when you open a Claude conversation, and shortly after each reply |
| Gemini, ChatGPT, DeepSeek and Grok conversations | the same site, with your existing session | shortly after each reply |
| Perplexity threads | `perplexity.ai`, with your existing session | shortly after each reply in a thread the page has loaded |
| Optional English model | `getanamne.com/assets/english-vectors.dat` | only when you click Download English model. The extension verifies its SHA-256 before saving. |
| Problem report | `getanamne.com/report.php`, forwarded to the developer on Telegram | only when you fill in **Report a problem** and click Send |

Everything else it reads is traffic the chat site's own page already made. These requests ask the site for the same conversation data its own page requests when you open a chat, using the login the page already has. The extension does not send archive contents to the developer.

The English download contains 50,000 entries from the [Stanford GloVe](https://github.com/stanfordnlp/GloVe) Wikipedia and Gigaword 50-dimensional dataset (PDDL), distributed through [gensim-data](https://github.com/piskvorky/gensim-data). Queries run in a local worker.

## Limitations

- On Perplexity the address bar has no thread id, so a thread you start in the tab is saved when you open it again; replies in a thread you opened are saved as they finish.
- Clearing extension data or uninstalling Anamne deletes the local archive. Create a [restorable backup](guide.md#backups) first.
- Each site's API is undocumented and changes without notice. When one changes, capture for that site stops until the parser is updated.
- ChatGPT and Gemini can return partial history. Messages with stable IDs are merged. Claude imports cover text. DeepSeek and Grok rely on the current thread endpoints. Temporary chat detection depends on recognizable flags.
- ZIP support covers stored and deflated entries, up to 512 MiB per imported file and classic ZIP bounds (under 4 GiB, fewer than 65,535 entries). Imported attachments require matching file IDs. Save original exports separately.
- Search builds an in-memory index on demand. Large archives and local models can use substantial memory.

Anamne is an independent project with no affiliation to OpenAI, Anthropic, Google, Perplexity, xAI, DeepSeek or Obsidian.
