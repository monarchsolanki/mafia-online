import type { Metadata } from "next";
import { ClientOnly } from "@/components/ClientOnly";
import { rolePictures } from "@/lib/server/rolePictures";

export const metadata: Metadata = { title: "Omertà — big screen", description: "Open the game on a TV: type the room code from the Game Master’s phone.", robots: { index: false, follow: false } };

/** For a TV's own browser: type the room code with the remote and the big screen opens. */
export default function TvPage() {
  return <ClientOnly app="tv" photos={rolePictures()} />;
}
