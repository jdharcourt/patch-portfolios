# Patch Cards (iPhone)

A native SwiftUI app for programming Patch NFC cards. Sign in once with the admin password, tap **Start tapping**, then hold blank cards to the top of the iPhone one after another. Each card gets the next card number and its own setup link. The app loads the next link by itself, so there's nothing to do between cards.

It uses the same design as joinpatch.org and the portfolio site: blueprint panels, Georgia headings with a coloured full stop, Courier labels and yellow buttons.

## How it works

1. **Sign in** with the admin site's address (the Vercel deployment, such as `patch-portfolios.vercel.app`) and `ADMIN_PASSWORD`. The app gets a 12-hour device token that can only fetch and confirm card links. It's kept in the Keychain.
2. **Start tapping.** The NFC sheet stays open and shows the next card number. Each blank card tapped gets that card's link as an NDEF URI record, then the sheet moves to the next number.
   - Cards that already hold a Patch card link are never overwritten. If you leave a card on the phone, the app tells you to take it away.
   - Factory test data on new cards is overwritten.
   - iOS closes the NFC sheet after 60 seconds. If you wrote a card during that minute, the app reopens it automatically; otherwise it pauses.
3. **Each write is confirmed** to the admin site, and the card shows **Written** in `/admin`. If the connection drops, the write is kept on the phone and confirmed later (**Retry saving**, or automatically after the next sign-in).
4. **Stop or sign out** to return links you didn't use, so the next cards keep their numbers in order.

The admin API is described in [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md#programming-cards-with-the-iphone-app).

## Run it on an iPhone

NFC writing needs a real iPhone (iPhone 7 or later, iOS 17+). The simulator has no NFC; in simulator builds, **Try the demo** shows the flow with made-up links.

Signing needs a team in the paid Apple Developer Program. Apple doesn't let free (Personal Team) Apple IDs use NFC Tag Reading, so Xcode can't sign the app with one.

1. Open `ios/PatchCards.xcodeproj` in Xcode.
2. Select the **PatchCards** target → **Signing & Capabilities**, choose your team, and change the bundle identifier (`org.joinpatch.cards`) to one your team owns. Xcode registers the **NFC Tag Reading** capability for it.
3. Choose your iPhone and run.

Cards should be NTAG213/215/216 (or any NFC Forum tag type 2–5) with room for about 60 bytes.

The programmer screen shows which site the links point at (the deployment's `PUBLIC_ORIGIN`, `www.joinpatch.org` by default). Each card keeps the link it was written with, so before programming a batch, write one card and tap it with a phone to check it opens **Make this card yours**. If it doesn't, set up the joinpatch.org forwarding or `PUBLIC_ORIGIN` first (see [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md)).

## Develop

`project.yml` is the source of truth for the Xcode project. After changing it, regenerate with [XcodeGen](https://github.com/yonaskolb/XcodeGen):

```sh
cd ios && xcodegen generate
```

The card logic (admin client, link parsing, the queue of upcoming links and write confirmations) is the `PatchCardsKit` Swift package, tested on a Mac without a simulator:

```sh
cd ios/PatchCardsKit && swift test
```

The entitlement lists only `TAG`, which App Store Connect requires. It covers writing NDEF links.
