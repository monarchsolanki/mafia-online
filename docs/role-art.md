# Role pictures

Every role card on `/roles` already has its own animated picture, drawn in code (`components/roles/RoleArt.tsx`). The drawings are vector art, so they stay sharp on a phone, a laptop and a 4K TV. You don't have to do anything.

If you'd rather use your own pictures or short videos for some roles, make them with an AI image tool. Then drop them in `public/role-art/`. A file there replaces the drawn picture for that one role, on the cards page and on the TV screen (`/tv`). Every other role keeps its drawing.

## 1. Make the picture

Paste the master prompt into the image tool. Replace **[SUBJECT]** with the role's line from the table below. Replace **[COLOUR]** with the role's team colour.

**Master prompt**

> Moody 1940s film-noir character portrait, head and shoulders, centred, facing the viewer, of [SUBJECT]. Deep midnight-navy night scene (#101b4a fading to near-black #050817), one dramatic key light, a glowing [COLOUR] neon rim light around the figure's edge, light rain and haze, soft film grain. Stylised, semi-realistic digital painting, high contrast, the face partly in shadow, mysterious but not gory. Square 1:1, plain background with no text, letters, logo, watermark, border or frame.

**Avoid (negative prompt, if the tool has one)**

> text, letters, words, logo, watermark, signature, border, frame, collage, extra fingers, gore, blood, daylight, bright colours, cartoon, anime

**Team colours**

| Team | [COLOUR] |
| --- | --- |
| Town | mint green (#7fd4a8) |
| Mafia | coral red (#ff8a92) |
| Neutral and Solo killer | amber gold (#f2c46b) |
| Cult and Vampires | violet (#c9a6ff) |

### Animated version (optional)

Put the finished still into any image-to-video tool. Use this motion prompt:

> Subtle seamless loop, camera completely still: rain falling, smoke or haze drifting, the neon rim light flickering softly, the figure breathing slightly. 4 seconds, no sound.

Export it as **.mp4 (H.264)** or **.webm**, muted.

## 2. Size and format

- **Stills:** square, 2048 × 2048, so they stay sharp on a 4K TV. Save as `.webp` (quality about 80) or `.jpg`, under 600 KB if you can. 1024 × 1024 is fine if you only use phones and laptops.
- **Videos:** square, 1080 × 1080, 3–5 seconds, under 2 MB. Every video is stored in the repo, so keep them small.
- Keep the head in the upper middle and leave some space above the hat.
  - Cards trim a little off the top and bottom.
  - The open card shows a slightly wider crop.
- A video only plays while it is on screen. It is always muted.

## 3. Name the file

Name the file after the role id in the table, for example:

- `godfather.webp`
- `serialkiller.mp4`

The page accepts webm, mp4, webp, avif, jpg, jpeg and png. If a role has both a video and a still, the video wins.

Custom roles always keep the drawn picture, even if a file name matches their id.

## 4. Upload

1. On GitHub, open the repo, then the folder `public/role-art`.
2. Click **Add file → Upload files** and drag the files in.
3. Commit to `main`.

Vercel rebuilds the site, and the pictures are live on `/roles` within a couple of minutes.

Or send the files to Claude in a session and ask for them to be added.

## Roles

### Town — mint green

| id | Role | [SUBJECT] |
| --- | --- | --- |
| villager | Villager | an ordinary townsperson in a flat cap holding a steaming mug under a streetlamp on a wet street |
| doctor | Doctor | a calm doctor with a stethoscope round the neck under a hanging surgery lamp |
| police | Police | a police officer in a peaked cap with a star badge on a rainy street |
| investigator | Investigator | a detective in a fedora looking through a magnifying glass, striped light through window blinds |
| vigilante | Vigilante | a lone gunslinger in a cowboy hat with a bandana over the face, full moon behind |
| bodyguard | Bodyguard | a broad-shouldered bodyguard in dark glasses with an earpiece |
| mayor | Mayor | a dignified mayor in a top hat, bow tie and sash on a stage with curtains |
| jailkeeper | Jailkeeper | a stern jail warden holding a ring of keys, prison-bar shadows |
| tracker | Tracker | a tracker in a deerstalker cap with a magnifying glass, following footprints into fog |
| lookout | Lookout | a watchful neighbour holding binoculars on a rooftop |
| watcher | Watcher | a stargazer with a brass telescope under a full moon |
| escort | Escort | a lounge singer with pearls and a rose, striped light through blinds |
| veteran | Veteran | a grizzled war veteran in an army cap with a medal, holding a rifle |
| medium | Medium | a mystic in a headscarf with a faint ghost drifting beside them, candlelight |
| psychic | Psychic | a fortune teller gazing into a glowing crystal ball, candlelight |
| gunsmith | Gunsmith | a gunsmith in a flat cap inspecting a pistol in front of a glowing forge |
| oracle | Oracle | a hooded seer holding a glowing orb among candles |
| goodguesser | Good Guesser | a gambler in a bowler hat rolling dice on a street corner |
| transporter | Transporter | a cab driver in a flat cap with swirling arrows of light around them |
| spy | Spy | a spy in a fedora with an earpiece and binoculars, striped light through blinds |
| priest | Priest | a priest in a clerical collar with candles behind |
| hunter | Hunter | a hunter in a knit beanie holding a longbow under a full moon |
| cupid | Cupid | a winged figure holding a glowing heart among moonlit clouds |
| twin | Twin | two identical young people side by side in matching flat caps |
| prince | Prince | a young royal in a small crown and sash on a stage |
| marshal | Marshal | a frontier marshal in a cowboy hat with a star badge |
| neighbour | Nosy Neighbour | a nosy neighbour holding a mug, peeking out from behind a curtain |
| mortician | Mortician | an undertaker in a top hat beside a coffin in the fog |
| blacksheep | Black Sheep | a lone black sheep under the moon |
| tipster | Tipster | an informant in a flat cap slipping a folded note out of a coat |
| accuser | Accuser | a person in a bowler hat raising a judge's gavel |
| saint | Saint | a gentle figure with a soft golden halo, candlelight |
| drunk | Drunk | a sleepy man in a flat cap leaning on a lamppost, eyes closed |

### Mafia — coral red

| id | Role | [SUBJECT] |
| --- | --- | --- |
| mafia | Mafia | a mobster in a fedora and tie, eyes glinting in the shadow of the brim |
| godfather | Godfather | an imposing crime boss in a fedora with a cigar and a rose on the lapel, striped light through blinds |
| mafioso | Mafioso | a young hitman in a fedora holding a pistol |
| strongman | Strongman | a huge bald enforcer cracking his knuckles |
| silencer | Silencer | a mobster in a fedora holding a finger to the lips |
| silentmafia | Silent Mafia | a hooded figure in the fog, only the eyes visible |
| blackmailer | Blackmailer | a sly man in a bowler hat holding up a sealed envelope |
| consort | Mafia Roleblocker | a femme fatale with pearls and a rose, eyes catching the light |
| consigliere | Consigliere | an adviser with a monocle and an open ledger, candlelight |
| mafiainv | Mafia Investigator | a crooked detective in a fedora with a magnifying glass |
| framer | Framer | a painter in a beret holding up an empty picture frame |
| disguiser | Disguiser | a figure holding a theatre mask in front of their face |
| janitor | Janitor | a cleaner in a flat cap with a broom in the fog |
| hypnotist | Hypnotist | a stage hypnotist in a top hat swinging a pocket watch |
| ambusher | Ambusher | a hooded figure with a bandana over the face, waiting in the fog |
| poisoner | Poisoner | an elegant figure holding a small glowing vial |
| sleeper | Sleeper | a man in a fedora dozing in an armchair |
| sawbones | Sawbones | a back-alley medic with rolled-up sleeves, a bandage roll and a stethoscope |
| evilguesser | Evil Guesser | a cardsharp in a bowler hat with loaded dice and a cold stare |

### Neutral — amber gold

| id | Role | [SUBJECT] |
| --- | --- | --- |
| jester | Jester | a grinning jester in a belled cap on a stage |
| executioner | Executioner | a hooded executioner holding an axe |
| survivor | Survivor | a weary survivor in a beanie holding a lantern in the fog |
| guardian | Guardian Angel | a guardian angel with wings and a halo |
| amnesiac | Amnesiac | a confused figure with a bandaged head and floating question marks |
| politician | Politician | a politician in a top hat behind a podium |
| witch | Witch | a witch in a pointed hat stirring a bubbling cauldron |
| pirate | Pirate | a pirate captain in a tricorn hat with an eyepatch, moonlit sea |

### Solo killer — amber gold

| id | Role | [SUBJECT] |
| --- | --- | --- |
| serialkiller | Serial Killer | a hooded killer in a blank white mask |
| arsonist | Arsonist | a figure in a beanie holding a lit match, flames behind |
| werewolf | Werewolf | a werewolf howling under a full moon |

### Cult — violet

| id | Role | [SUBJECT] |
| --- | --- | --- |
| cultleader | Cult Leader | a robed cult leader with a glowing third eye on the forehead |
| cultist | Cultist | a hooded cult follower with glowing eyes among candles |

### Vampires — violet

| id | Role | [SUBJECT] |
| --- | --- | --- |
| vampire | Vampire | a vampire in a high collar showing fangs, bats against the moon |
