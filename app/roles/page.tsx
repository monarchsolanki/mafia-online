import type { Metadata } from "next";
import { readdirSync } from "fs";
import path from "path";
import { ClientOnly } from "@/components/ClientOnly";

export const metadata: Metadata = {
  title: "Omertà — role cards",
  description: "The roles that might be in tonight’s game. Tap a card to turn it over: what it does, how it wins, how to play it.",
  openGraph: { title: "Possible roles — Omertà", description: "Tap a card to turn it over: what the role does, how it wins and how to play it." },
};

// Pictures a Game Master added for roles: public/role-art/<role id>.<ext>. A short video beats a still when both are there.
// Read when the site is built, so adding one is a matter of putting the file in that folder and deploying (docs/role-art.md).
const KINDS = ["webm", "mp4", "webp", "avif", "jpg", "jpeg", "png"];
function rolePictures(): Record<string, string> {
  const out: Record<string, string> = {}; const rank: Record<string, number> = {}; // plain objects: a client component can only be handed those
  try {
    for (const f of readdirSync(path.join(process.cwd(), "public", "role-art"))) {
      const m = /^([a-z0-9-]{1,48})\.([a-z0-9]+)$/i.exec(f); if (!m) continue; // role ids are letters and digits; no underscores, so no __proto__
      const id = m[1].toLowerCase(); const k = KINDS.indexOf(m[2].toLowerCase()); if (k < 0) continue;
      if (!Object.prototype.hasOwnProperty.call(rank, id) || k < rank[id]) { rank[id] = k; out[id] = `/role-art/${encodeURIComponent(f)}`; }
    }
  } catch { /* no folder yet: every role uses its drawn picture */ }
  return out;
}

export default function RolesPage() {
  return <ClientOnly app="roles" photos={rolePictures()} />;
}
