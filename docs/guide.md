# Using Anamne

[Search](#search) · [Capture](#capture) · [Import](#import) · [Backups](#backups) · [Obsidian](#obsidian) · [Prompts](#prompts)

## Search

Open the archive and press `/` to focus the search box. Try a word you remember from a reply, even if you’ve forgotten the title or the assistant.

![Searching for Kyoto across chats with Gemini and ChatGPT](search.png)

| Find | Type |
| --- | --- |
| Your own question containing an exact phrase | `from:me "rainy day"` |
| Replies from Gemini about Kyoto | `platform:gemini from:ai Kyoto` |
| Travel chats with images | `tag:travel has:image` |
| Python code blocks | `has:code language:python` |
| Chats from a particular month | `after:2026-01-01 before:2026-02-01` |

Click the filter icon next to the search box to choose filters. To reuse a query, open **Saved searches → Save current search**.

Hover over a message or press Tab to reach its star. Star it to keep the reply in **Saved messages**. The message menu lets you add a personal note, save a prompt or export one message.

### Search by meaning

In **Settings → Semantic search**, download the English model or choose a local fastText `.vec` or GloVe `.txt` file. Gzip files work too. Turn on **Semantic search** in the archive filters and click **Apply**.

The search worker averages word vectors and ranks results by cosine similarity. It uses up to 50,000 entries. Choose a model in the language of your chats. [Model source and network requests](capture.md#privacy)

## Capture

Pause saving in the popup. Use **Settings → Capture** to choose sites, save images, skip recognized temporary chats or check the last capture attempt.

![Capture settings with individual switches for six sites](settings.png)

To exclude one conversation, open its menu and choose **Never capture again**. Delete the existing copy separately if you want to remove it. Automatic deletion by age is off by default. If enabled, it includes old imports and starred messages.

## Import

Choose **Settings → Import and backup → Import or restore**. Select a ChatGPT or Claude ZIP or `conversations.json`. Check the preview for duplicates, skipped chats and missing images before confirming.

Anamne keeps the current ChatGPT branch under its original ID and imports alternate branches separately. Keep the original export. [Import limits](capture.md#limitations)

## Backups

Choose **Create backup** in the same panel before switching browsers or uninstalling Anamne. Store the ZIP privately. Anyone who can open it can read your chats.

![Import, restore and daily backup options](backup.png)

**Import or restore** merges conversations, captured images, folders, prompts and preferences. Existing records take priority. Reconnect folders and set up schedules and search models on the new device.

Daily backups and scheduled Obsidian sync require a running browser and folder access. Anamne keeps older backups until you remove them.

## Obsidian

Click **Connect Obsidian** at the bottom of the popup and pick a folder in your vault. Conversations land in `AI Conversations/<Platform>/`, one note per chat. Here’s an example.

```markdown
---
title: "Database schema for a billing system"
platform: claude
created: 2026-11-24
captured: 2026-11-24
source_url: https://claude.ai/chat/8f3a21c4-5b6d-4e7f-9a0b-1c2d3e4f5a6b
message_count: 2
tags: [ai, ai/claude, code]
---

## 🧑 You · 2026-11-24 15:00

Help me design a Postgres schema for a multi-tenant billing system with usage metering.

## 🤖 Claude · 2026-11-24 15:01

Start with four tables: tenants, plans, subscriptions and usage_events. ...
```

The file is named `2026-11-24 Database schema for a billing system (8f3a21c4).md`. Images go to `AI Conversations/_attachments/<conversation>/` and are embedded in the note, and ChatGPT steps appear as italic lines.

When new conversations haven't been written to the vault yet, the popup says how many and shows a **Sync** button.

In **Settings → Obsidian → Note layout**, set a folder pattern such as `{{platform}}/{{folder}}/{{year}}/{{month}}`, extra YAML fields or a Markdown template. Add personal notes below the generated comment. If you edited the generated section, move the file aside before syncing again.

Use **Export .md** for one conversation or **Export all** for a ZIP of Markdown files and images. For a copy you can restore in Anamne, use [Create backup](#backups).

## Prompts

Open **Prompts** in the popup. Save a template with fields such as `{{duration}}` and `{{neighborhood}}`. Fill them in to preview the text, then choose **Copy prompt**. Mark favorites or duplicate a prompt to try a variation. Import and export your library as JSON.

Press **Alt Shift P** on a supported chat site, search for your template and press Enter. Fill in any remaining fields before inserting the prompt.

[Back to Anamne](../README.md)
