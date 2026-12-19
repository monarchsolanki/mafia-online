import { SECONDS } from "./clip";

// Synthetic footage for the device check. No connection to a room or saved game.
export function painter(ctx: CanvasRenderingContext2D, reduced: boolean) {
  const family = getComputedStyle(document.body).fontFamily;
  const circle = (x: number, y: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  };
  const roof = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w / 2, y - h); ctx.lineTo(x + w, y); ctx.fill();
  };
  const captions = ["Night falls.", "The town sleeps.", "One light stays on.", "Dawn breaks.", "Everyone survived."];

  return (seconds: number) => {
    const t = reduced ? Math.floor(seconds) : seconds;
    const dawn = Math.min(1, Math.max(0, (t - 10) / 8));
    const sky = ctx.createLinearGradient(0, 0, 0, 680);
    sky.addColorStop(0, "#0b1035"); sky.addColorStop(0.5, "#373675"); sky.addColorStop(1, "#f098a8");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, 720, 900);
    ctx.globalAlpha = dawn;
    const sun = ctx.createLinearGradient(0, 0, 0, 590);
    sun.addColorStop(0, "#422758"); sun.addColorStop(0.6, "#ff957c"); sun.addColorStop(1, "#ffda92");
    ctx.fillStyle = sun; ctx.fillRect(0, 0, 720, 900);
    for (let i = 1; i <= 90; i++) {
      ctx.globalAlpha = (1 - dawn) * (0.6 + 0.35 * Math.sin(i + t * 2));
      circle(i * 337 % 720, 80 + i * i * 59 % 395, i % 5 ? 1.5 : 3, "#f9dbd4");
    }
    ctx.globalAlpha = 1;
    const x = 154 + 12 * t, y = 310 - 95 * Math.sin(t / SECONDS * Math.PI);
    const halo = ctx.createRadialGradient(x, y, 104, x, y, 265);
    halo.addColorStop(0, "#ffbb865e"); halo.addColorStop(1, "#ffbb8600");
    ctx.fillStyle = halo; ctx.fillRect(0, 0, 720, 640);
    circle(x, y, 108, "#ffe4aa");

    // The far rooftops drift more slowly than the foreground.
    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < 12; i++) {
        const left = i * 96 - 80 - t * (1 + 2 * layer);
        const top = 440 + layer * 105 + Math.sin(i * 13.9 + layer * 9) * 52;
        const wall = ["#594070", "#312651", "#141532"][layer];
        ctx.fillStyle = wall;
        ctx.fillRect(left, top, 97, 900 - top);
        ctx.fillRect(left + 12, top - 35, 10, 38);
        roof(left - 6, top + 1, 108, 42 + (i % 3) * 12, wall);
        ctx.fillStyle = "#ffca87";
        for (let j = 0; j < 3; j++) {
          if ((i * 7 + j * 5 + layer) % 10 > t) ctx.fillRect(left + 13 + 26 * j, top + 18, 11, 22);
        }
      }
      if (layer === 1) {
        ctx.fillStyle = "#191736"; ctx.fillRect(481, 310, 122, 440); ctx.fillRect(539, 104, 6, 90);
        roof(463, 311, 158, 172, "#191736");
        circle(542, 106, 7, "#ffd69b"); circle(542, 380, 43, "#ffce82");
        ctx.save(); ctx.translate(542, 380); ctx.strokeStyle = "#191736"; ctx.lineWidth = 6;
        for (const speed of [1, 12]) {
          const angle = speed * t * Math.PI / SECONDS, length = speed === 1 ? 22 : 34;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(length * Math.sin(angle), -length * Math.cos(angle)); ctx.stroke();
        }
        ctx.restore();
        ctx.fillStyle = "#ffce82"; ctx.fillRect(532, 468, 20, 46);
      }
    }
    ctx.fillStyle = "#141532"; ctx.fillRect(0, 710, 720, 190);
    ctx.fillStyle = "#fff3e8"; ctx.font = "700 34px " + family; ctx.fillText("Omertà", 44, 66);
    ctx.textAlign = "right"; ctx.font = "550 30px " + family;
    ctx.fillText("0:" + String(Math.floor(t)).padStart(2, "0"), 676, 66);
    ctx.textAlign = "left"; ctx.font = "750 65px " + family;
    ctx.fillText(captions[Math.min(4, Math.floor(t / 4))], 44, 789, 632);
    ctx.fillStyle = "#524664"; ctx.fillRect(44, 842, 632, 6);
    ctx.fillStyle = "#ffd69b"; ctx.fillRect(44, 842, 632 * t / SECONDS, 6);
  };
}
