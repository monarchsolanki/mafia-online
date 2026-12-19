# Ideas for a later version

Agreed with the owner, but not part of the current version. Each needs its own plan before anyone builds it.

## Night of the game
Now planned for version 2.2: see `v2.2.md`, which supersedes the proposal below.

After a game, the engine picks its most dramatic night and plays it out as an animation. Players can save it as a
video to share. It builds on the 2.1 replay, which records every night's actions (`rep.acts`).

**What the owner decided (2026-12-18):**
- It is for both the room and the players:
  - it plays on the TV;
  - phones can watch it too;
  - players can share it afterwards.
- Players share it as a video file that plays inside WhatsApp, not as a link.

**Claude's proposal so far:**
- **Choosing the night:** the engine scores each night:
  - a save from a kill counts most;
  - then conversions, kills, redirects and blocks;
  - finding a Mafia member counts a little.

  The highest score wins, and a tie goes to the later night. A night where nothing happened is never picked.
- **The scene:**
  - The players sit in a circle with their names and role pictures, since every role is public by then.
  - The screen darkens. The night's actions play in the order the engine resolved them: a glowing path runs from
    each player to their target, carrying the action's icon, with the matching replay sentence as a caption.
  - A blocked action stops halfway and fades out. A save flashes a shield as the attack lands. A death turns that
    player's card grey.
  - At dawn, the outcome appears.
  - It lasts 20 to 40 seconds.
- **Where it plays:**
  - On the TV, between the awards and the step-by-step replay. The host's TV controls (pause, skip) work on it too.
  - On phones, a "Watch the night of the game" button in the replay section.
  - After watching, a "Save as a video" button.
- **How:**
  - The night is drawn once, on a canvas, like the story card (`lib/client/storycard.ts`). The TV, phones and the
    video all use the same drawing.
  - The player's phone records the drawing as an MP4 (H.264) under 16 MB while it plays. Then it opens the share
    sheet, as the story card does.
  - If a browser can't record MP4, players share the story card picture instead.
  - With reduced motion on, the scene shows still frames.
- **First step:** a throwaway test page on a preview link. The owner checks on an Android phone and an iPhone that
  a 20-second test clip records and sends on WhatsApp. Recording on Android has had bugs with large drawings, and
  whether an iPhone can share a recorded video from the browser is unconfirmed.
