# The party emoji

Small looping pictures for emoji that have no character of their own (D-515). Each has a still one beside it (`.png`), shown
under reduced motion and with "Moving emoji" off. The codes and names are in `packages/client-core/src/emoji/party-emoji.ts`.

| Files | From | Licence |
|---|---|---|
| `blob-*.gif`, `party-blob.gif`, `happy-cat.gif` | [Blob Emoji](https://blobs.gg), the official servers only | [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0). Copyright 2017 - 2021 Blob Emoji |
| `green-parrot.gif` | `parrots/hd/originalparrot.gif` of [Cult of the Party Parrot](https://github.com/jmhobbs/cultofthepartyparrot.com) | Its maker, Geiger Powell, "has given permission for unlimited use and adaptation of the gif" ([LICENSE](https://github.com/jmhobbs/cultofthepartyparrot.com/blob/main/LICENSE)) |
| `party-parrot.gif`, `fast-parrot.gif`, `parrot-left.gif` | Coloured by us from `green-parrot.gif`: nobody knows who made the well-known coloured one | as above |
| `emoji-space.ttf` | Made by us: one blank letter, 1.5 em wide, for U+E000 to U+E0FF. It keeps the room for a picture in the message box | ours |

**Changed by us:** in pictures with more than 60 steps some steps were left out, to halve the file.

**Before adding one:** only blobs of the official servers are free to use. None that shows a known character, or the figure of
a real person. A code never changes once people have used it, and none may be one of Slack's (a test checks that).
