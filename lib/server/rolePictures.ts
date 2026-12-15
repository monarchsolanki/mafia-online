// Pictures a Game Master added for roles: public/role-art/<role id>.<ext>. A short video beats a still when both are there.
// Read when the site is built, so adding one is a matter of putting the file in that folder and deploying (docs/role-art.md).
// Used by the role cards (/roles) and the TV screen (/stage, /tv).
import { readdirSync } from "fs";
import path from "path";

const KINDS = ["webm", "mp4", "webp", "avif", "jpg", "jpeg", "png"];
export function rolePictures(): Record<string, string> {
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

