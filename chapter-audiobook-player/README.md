# Chapter

Chapter is a browser-based audiobook player for one local audio file at a time. It comes with 23 chapters and the epilogue of *Common Goal* by Rachel Reid, with a suggested starting point of 2:50:04. Bring a copy of the audio file to start listening.

## Start listening

1. Open Chapter and choose the audiobook file that matches your chapter timestamps.
2. Use **Listen** to play, seek, change speed, or set a sleep timer. Tap **Chapters** to jump to a section or find your current spot.
3. Save a bookmark to return to a specific passage. Chapter also saves your latest listening position automatically.

Chapter uses browser storage for the audio, book details, and listening position. Your audio stays on your device. Keep your source file so you can import it again after clearing browser storage or switching browsers or devices.

## Listen offline on iPhone

Open the published player in Safari. Choose **Share → Add to Home Screen**, turn on **Open as Web App**, then tap **Add**. Launch Chapter from its Home Screen icon while online. Import your audio from inside the app and wait for the saved-on-device confirmation before going offline. An existing installation can reopen online to pick up updates. iOS can suspend web apps in the background, which can affect sleep timers and lock-screen controls. [Apple’s Home Screen setup guide](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26)

## Use another book

Open **Settings** and enter the title, author, total duration, and chapter timestamps. Use one line per chapter with a timestamp and a name, such as `12:30 Chapter 2`. Chapter times must be in increasing order and earlier than the full duration. Save the details and import the matching audio file.

## Preview locally

From the repository root, run:

```sh
python3 -m http.server 8000
```

Open [Chapter on localhost](http://localhost:8000/chapter-audiobook-player/). Use localhost for development and HTTPS for public hosting so the browser can install the service worker. Increase the cache version in `sw.js` when changing the files in the offline app shell.
