# Chapter

Chapter is a personal library for physical books, ebooks, and audiobooks. The [audiobook catalog](books.json) includes covers and chapter guides for *Common Goal*, *Game Changer*, and *Role Model* by Rachel Reid. Open an included book on GitHub Pages to attach the matching audio file. The private Cloudflare app can stream its hosted editions after sign-in.

## Add and open books

1. Open **Library → Add book** and search by title, optionally adding an author. Use an ISBN to find a specific edition.
2. Choose a match and review the details from Open Library. If a search fails or returns no match, adjust the query, search again, or choose **Enter manually**. Chapter uses a placeholder when a cover is unavailable.
3. Choose a book type and reading status, then select **Add to library**. Chapter uses matching spine artwork when available. Otherwise it typesets the title and author and borrows colors from the published cover when it can. Audiobooks appear on the Audiobooks shelf as well as their reading-status shelf. Attach audio while adding an audiobook or open its spine later to attach a file.
4. Open a book on **Completed** to see its front cover and save a private star rating or review. Use **Edit book details** to change the entry. Description, categories, publication date, and ISBN are optional under **Additional details**. For an existing audiobook without a reading status, open it and choose **Settings → Edit library entry**.

On the static site, Chapter saves your personal library in the browser on the device and site where you added it. You can reopen the installed static app and add books manually offline. Book lookups and cover art are supplied by [Open Library](https://openlibrary.org/).

## Use a private Chapter account

Open the private Cloudflare address and sign in with your invited email. Your books and reading statuses are saved to your account and are available when you sign in on another device. The private library requires a connection. Audio you attach, listening positions, and bookmarks are stored in the browser under your account on that device.

- **Import JSON** accepts a Chapter JSON file with a top-level `books` list. Each book needs a `title` and can include `author`, `readingStatus`, `format`, and a Goodreads book ID. Chapter also accepts its own exported format. Format can be left blank in an import when it is unknown. Existing matching books keep their details.
- **Import device books** copies the earlier device-local library on the same site into the account you are signed into. Use this on the browser where you originally added the books. Chapter also copies available audio and progress for entries with matching IDs. The earlier device library stays available as a backup.
- **Export library** downloads book data as JSON. To move from the static site, export there and then choose **Import JSON** in the signed-in app. JSON includes book details and chapter guides. Keep original audio files separately.

## Listen to an audiobook

Once an audiobook has audio, tap its spine to open the player. **Continue listening** returns to the last book you played and shows its saved chapter and timestamp. On phones, you can pause or resume from the playback bar while browsing your library or chapters.

Chapter reads embedded chapters from supported M4B, M4A, and MP3 files. When adding a book, supported title and author tags fill empty fields for you to review. Existing chapter guides take priority. If you want to replace a guide with embedded markers, choose **Settings → Use embedded chapters**, review the timestamps, and save. You can also enter timestamps manually, one per line, such as `12:30 Chapter 2`.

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

To check the library, search for *Common Goal* by Rachel Reid, choose a result, and save it. Open its spine, change the reading status, and reload to check that it moved and stayed saved. Try a title that returns no results and add it manually. Open the book to check its placeholder cover, then delete the test entry. Add an audiobook without audio, open it again to attach a test recording, and verify playback and resume after reloading.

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

## Set up account storage for the private Worker

Create a dedicated Cloudflare D1 database for Chapter. From `cloudflare/`, apply the tracked migration using `npx cf d1 migrations apply <database-id> --dir ./migrations`. Set `CHAPTER_D1_ID` to that database ID in the deployment environment. Keep the existing R2 and Cloudflare Access settings. The frontend shows a reconnect message if the account database is unavailable.

Set `CHAPTER_AUDIO_EMAILS` to the comma-separated emails already authorized for the private audio catalog before deploying with D1. The existing Cloudflare Access email allow policy controls who can sign in. The separate audio list controls who can access existing R2 streams. Then verify one account can import and edit books, a second account only sees its own books, and an account outside the audio list cannot open hosted streams.

For recovery, keep regular D1 exports and offer library JSON downloads to readers who want a portable copy. [D1 recovery and backups](https://developers.cloudflare.com/d1/reference/time-travel/)
