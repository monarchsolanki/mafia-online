"use client";
// The apps live entirely on the device (localStorage, audio, vibration), so they render only in the browser.
import dynamic from "next/dynamic";

const GameMaster = dynamic(() => import("./gm/GameMaster"), { ssr: false, loading: () => <main className="shell" aria-busy="true" /> });
const PlayerApp = dynamic(() => import("./player/PlayerApp"), { ssr: false, loading: () => <main className="shell" aria-busy="true" /> });
const StageApp = dynamic(() => import("./stage/StageApp"), { ssr: false, loading: () => <main className="shell" aria-busy="true" /> });
const TvJoin = dynamic(() => import("./stage/TvJoin"), { ssr: false, loading: () => <main className="shell" aria-busy="true" /> });
const RolesApp = dynamic(() => import("./roles/RolesApp"), { ssr: false, loading: () => <main className="shell" aria-busy="true" /> });

export function ClientOnly({ app, photos }: { app: "gm" | "player" | "stage" | "tv" | "roles"; photos?: Record<string, string> }) {
  return app === "gm" ? <GameMaster /> : app === "stage" ? <StageApp photos={photos} /> : app === "tv" ? <TvJoin photos={photos} /> : app === "roles" ? <RolesApp photos={photos} /> : <PlayerApp />;
}
