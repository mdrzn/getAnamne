<p align="center"><img src="icons/icon512.png" width="72" alt="Logo di Anamne"></p>
<h1 align="center"><a href="https://github.com/mdrzn/getAnamne/releases"><img align="right" height="20" src="https://img.shields.io/github/downloads/mdrzn/getAnamne/total?color=2ea44f" alt="Download delle release"></a> <a href="README.it.md" title="Italiano"><img align="right" width="22" height="22" src="https://github.githubassets.com/images/icons/emoji/unicode/1f1ee-1f1f9.png?v8" alt="IT"></a><a href="README.md" title="English"><img align="right" width="22" height="22" src="https://github.githubassets.com/images/icons/emoji/unicode/1f1ec-1f1e7.png?v8" alt="EN"></a>&nbsp; Anamne</h1>

<p align="center">Cerca le tue chat AI in un unico posto. Anamne salva le conversazioni su Chrome mentre le apri.<br>
Funziona con ChatGPT, Claude, Gemini, Perplexity, Grok e DeepSeek.</p>

<p align="center"><strong><a href="https://chromewebstore.google.com/detail/famgjpiggdaenmgnemmcjobbogdmghlj">Aggiungi a Chrome</a></strong> · <a href="https://getanamne.com/#ax">Prova la demo</a> · <a href="docs/guide.md">Guida all’uso</a></p>

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/archive-dark.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/archive.png">
  <source media="(prefers-color-scheme: dark)" srcset="docs/tour-dark.webp">
  <img src="docs/tour.webp" width="100%" alt="La ricerca di Kyoto trova chat con Gemini e ChatGPT. I messaggi salvati includono la risposta su Kennin-ji.">
</picture>

## Funzionalità

<table>
<tr>
<td width="46%"><img src="docs/popup.png" width="400" alt="Pannello con le chat recenti e la scheda Saved"></td>
<td><strong>Conversazioni recenti</strong><br><br>Apri il popup per riprendere una conversazione o sospendere il salvataggio. Segna con una stella una risposta nell'archivio per trovarla sotto <strong>Salvate</strong>.</td>
</tr>
<tr>
<td><img src="docs/filters.png" width="340" alt="Ricerca limitata ai propri messaggi in Gemini"></td>
<td><strong>Cerca tra gli assistenti</strong><br><br>Ricordi di aver chiesto cosa fare a Kyoto in un giorno di pioggia? Prova <code>from:me "rainy day"</code>. Filtra i risultati per sito o per data, poi salva la ricerca.<br><br><a href="docs/guide.md#search">Esempi di ricerca</a></td>
</tr>
<tr>
<td><img src="docs/prompts.png" width="420" alt="Prompt per una passeggiata di due ore a Gion, Kyoto"></td>
<td><strong>Prompt riutilizzabili</strong><br><br>Scrivi un modello con campi come <code>{{neighborhood}}</code>. Visualizza l’anteprima qui o premi <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>P</kbd> in una chat per compilarlo.</td>
</tr>
<tr>
<td><img src="docs/commands.png" width="420" alt="Comando per importare o salvare una copia delle chat"></td>
<td><strong>Comandi di archivio</strong><br><br>Premi <kbd>Ctrl</kbd> <kbd>K</kbd> o <kbd>⌘</kbd> <kbd>K</kbd> per trovare una chat, passare alla modalità lettura o sincronizzare una nota con <a href="docs/guide.md#obsidian">Obsidian</a>.</td>
</tr>
</table>

## Inizia

[Installa Anamne](https://chromewebstore.google.com/detail/famgjpiggdaenmgnemmcjobbogdmghlj) e apri una conversazione. Clicca sull'icona dell'estensione per vederla in **Recent**.

Hai già un'esportazione ChatGPT o Claude? [Importa la tua cronologia](docs/guide.md#import) da file ZIP o JSON.

| [Chiaro](docs/archive.png) | [Scuro](docs/archive-dark.png) |
| --- | --- |
| ![Archivio con tema chiaro](docs/archive.png) | ![Archivio con tema scuro](docs/archive-dark.png) |

## Privacy

Anamne è gratuito e open source. Le tue conversazioni rimangono nel tuo profilo browser. Puoi [sincronizzare le note Markdown con Obsidian](docs/guide.md#obsidian) o [creare un backup](docs/guide.md#backups) prima di cambiare computer o disinstallare l'estensione.

[Cattura e privacy](docs/capture.md) · [Limitazioni note](docs/capture.md#limitations) · [Carica da sorgente](CONTRIBUTING.md#load-from-source) · [Contribuisci](CONTRIBUTING.md)

Per assistenza apri **Settings → About & support → Report a problem**.

Creato da [mdrzn](https://github.com/mdrzn) · [GPL-3.0-or-later](LICENSE)
