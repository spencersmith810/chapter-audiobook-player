# Chapter

Chapter is a personal audiobook bookshelf for your phone. It includes the cover and chapter guide for *Common Goal* by Rachel Reid. Open the book to add a matching audio file if one is needed. An existing installation keeps its saved audio and listening spot.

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
