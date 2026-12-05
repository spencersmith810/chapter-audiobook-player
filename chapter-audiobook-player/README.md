# Chapter

Chapter is a personal audiobook bookshelf for your phone. The [book catalog](books.json) includes covers and chapter guides for *Common Goal*, *Game Changer*, and *Role Model* by Rachel Reid. Open a book on GitHub Pages to attach the matching audio file. The private Cloudflare app can stream these editions after sign-in.

## Add and open books

1. Open **Library → Add book** and choose an audiobook file from the Files picker. You can also enter a title and author or choose a cover image.
2. After Chapter confirms the book is saved, tap its spine to open it. Each audiobook has its own listening position, playback speed, chapter list, and bookmark.
3. Use **Settings** to add chapter timestamps or edit book details. Put one timestamp and name on each line, such as `12:30 Chapter 2`, with increasing timestamps before the total duration.

## Keep your audio files

Keep the originals in a folder such as **Files → iCloud Drive → Audiobooks** or **Files → On My iPhone → Audiobooks**. Chapter copies the audio into the installed app’s local storage for offline playback. Keep your originals so you can add them again if you clear the app’s data or switch phones. Removing a book from Chapter removes its app copy and listening progress. GitHub Pages hosts the app code. [Apple’s Files guide](https://support.apple.com/en-au/102570)

## Install on iPhone

Open the published player in Safari. Choose **Share → Add to Home Screen**, turn on **Open as Web App**, then tap **Add**. Open Chapter from that Home Screen icon while online and add your books from inside it. An existing installation can reopen online to pick up updates. iOS can suspend web apps in the background, which can affect sleep timers and lock-screen controls. [Apple’s Home Screen setup guide](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26)

## Preview locally

From the repository root, run the local server.

```sh
python3 -m http.server 8000
```

Open [Chapter on localhost](http://localhost:8000/chapter-audiobook-player/). Use localhost for development and HTTPS for hosting so the browser can install the service worker. Increase the cache version in `sw.js` when changing the files in the offline app shell.

## Private hosted books on Cloudflare

The original GitHub Pages address remains available for local books. A separate Cloudflare Worker address can show R2 books and stream them after sign-in. The hosted player keeps listening progress on the current device. Hosted audio requires a connection.

1. In Cloudflare, keep the existing R2 bucket on **Standard** storage with the public development URL and public custom domains disabled. Upload audio you intend to share under the `audio/` prefix. Use a small test file first. Keep the account's total Standard storage below the free allowance. A 9 GB working budget leaves space for other objects. Chapter's hosted API is read-only, so uploads and storage totals are managed in the R2 dashboard.
2. From the repository’s `cloudflare/` directory, run `npm ci` with a Node.js version supported by the installed Cloudflare CLI. Set `CHAPTER_R2_BUCKET` to the existing bucket name. With an authenticated Cloudflare CLI session, run `npx cf deploy` to create the Worker. Without the Access settings, the API rejects all audio and catalog requests.
3. Set up Cloudflare Zero Trust on its free plan. Protect the `chapter-audiobook` Worker with **Access → All traffic** and an Allow policy for specific email addresses. Enable the one-time PIN sign-in option. Set `CHAPTER_ACCESS_TEAM` to the Zero Trust team name and `CHAPTER_ACCESS_AUD` to the application's audience tag, then deploy again with the same bucket name. These values are identifiers.
4. Open the Worker URL in a signed-out browser and confirm it asks you to sign in. Sign in with an approved email and test the sample book, including seeking. A direct request to `/api/books` or an audio URL without a valid Access token must never return private data. Do this before uploading real audiobooks.

When adding a hosted book, put its cover in `covers/` and add its title, author, duration in seconds, and chapter start times to [books.json](books.json). Give the book a unique, stable lowercase ID. Copy the same metadata into `catalog.json` at the root of the private R2 bucket and add the `audio` object key there. Keep audiobook files and their object keys in R2. Chapter offsets are specific to the recordings used here. In this copy of *Role Model*, Chapter 25 comes after Chapter 26 and the closing credits. The timestamps follow the file's playback order.

```json
[
  {
    "id": "sample",
    "title": "Sample audiobook",
    "author": "",
    "duration": 120,
    "cover": "covers/sample.webp",
    "audio": "audio/sample.mp3",
    "chapters": [{ "at": 0, "name": "Full audiobook" }]
  }
]
```

[Cloudflare Access setup](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
