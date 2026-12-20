"use client";
// The night of the game: after the game the engine picks the night to play back, and the Game Master can pick another.
// Phones and the TV play the Game Master's choice.
import { WatchNight } from "@/components/night/NightCanvas";
import E from "@/lib/engine/engine";
import type { Game, GameStory } from "@/lib/engine/engine";
import { sceneNightOf } from "@/lib/client/online";
import { chooseSceneNight } from "@/lib/client/actions";

export function SceneNight({ s, story }: { s: Game; story: GameStory | null }) {
  const now = sceneNightOf(s); if (!now) return null;
  const nights = E.sceneNights(s); const best = E.bestNight(s);
  return (
    <div className="well tight scene-night">
      <h3 className="subtitle">Night of the game: Night {now}</h3>
      <p className="small muted" style={{ marginTop: 4 }}>{now === best ? "The night with the most going on." : "Your choice. Phones and the TV play this night."}</p>
      {nights.length > 1 && (
        <div style={{ marginTop: 12 }}>
          <p className="small strong" id="scene-night-label">Choose another night</p>
          <div className="seg" role="group" aria-labelledby="scene-night-label" style={{ marginTop: 6 }}>
            {nights.map(n => <button key={n} aria-pressed={n === now} onClick={() => chooseSceneNight(n)}>Night {n}</button>)}
          </div>
        </div>
      )}
      <WatchNight scene={E.nightScene(s, now)} story={story} />
    </div>
  );
}
