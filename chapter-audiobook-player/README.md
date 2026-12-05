# Chapter — personal audiobook player

A single-book, local-first audiobook player. Common Goal by Rachel Reid is preconfigured with all 23 chapters and the epilogue from the supplied screenshot. The suggested starting position is 2:50:04 (Chapter 9). No audio or copyrighted cover art is included.

## Install on iPhone
1. Extract this ZIP and publish the files in its root directory to an HTTPS static host (for example, GitHub Pages). No backend or dependencies are needed. Keep the HTML, manifest, service worker and icons together.
2. Open the published URL in Safari. Tap Share, then Add to Home Screen, and confirm. Open the installed app while online at least once.
3. Tap Import your MP3 and choose your downloaded audio from Files. Wait for the saved-on-device confirmation. Tap Play. Chapter markers assume the same edition/audio timing as the screenshot.

The app shell is cached by the service worker and the audio is stored in IndexedDB on the device. Progress is stored in localStorage. The first MP3 import and app installation should be done in the installed app's own storage context. Browser/OS storage quotas, eviction, private browsing, and iOS background suspension can affect persistence, lock-screen controls, and sleep timers. Keep the original MP3 in Files. Audio is never sent to a server by this app. A static website host serves the app files only.

## Use another book
Expand Edit book or chapter timestamps, enter a title, author, duration, and one timestamp and chapter name per line. Save the book details, then replace the MP3. This version stores one book at a time. There is no cross-device sync. For a local preview, open index.html in a desktop browser; installation and reliable offline caching require HTTPS.
