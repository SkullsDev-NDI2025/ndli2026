// Beach-view surf scene: a wave peeling left to right along a diagonal swell
// line (far offshore top-left, close to the beach bottom-right) with a surfer carving its face.
const ESC = "\x1b[";

const START = -8;
const FACE_BG = [45, 39, 38, 33, 32, 27, 26, 25, 19];
const FAR_SEA = 24;
const FOAM_CHARS = "  ..oO@%";
const FOAM_FG = [250, 252, 255, 231];

const hash = (a, b = 0, c = 0) => {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return (h ^ (h >>> 16)) >>> 0;
};

const cell = (ch, fg, bg, bold = false) => ({ ch, fg, bg, bold });

function renderRow(cells, color) {
  if (!color) return cells.map((c) => c.ch).join("").trimEnd();
  let out = "";
  let fg = null;
  let bg;
  let bold = false;
  for (const c of cells) {
    const visible = c.ch !== " ";
    if (c.bg !== bg || (visible && (c.fg !== fg || c.bold !== bold))) {
      out += `${ESC}0${c.bold ? ";1" : ""}${c.fg != null ? `;38;5;${c.fg}` : ""}${c.bg != null ? `;48;5;${c.bg}` : ""}m`;
      fg = c.fg;
      bg = c.bg;
      bold = c.bold;
    }
    out += c.ch;
  }
  return out + `${ESC}0m`;
}

// Scene geometry scales with the requested size (reference: 80x20).
function createSurf(width = 80, rows = 20) {
  const scale = width / 80;
  const sky = Math.max(2, Math.round(rows / 10));
  const shore = rows - 2;
  const speed = Math.max(1, scale);
  const frames = Math.ceil((width + 14 - START) / speed);

  // Swell line comes down toward the beach on the right and grows as it gets closer.
  const b0 = Math.round(rows * 0.4);
  const b1 = rows - 5;
  const baseLine = (c) => b0 + ((b1 - b0) * c) / (width - 1);
  const baseAt = (c) => Math.round(baseLine(c));
  const heightAt = (c) => rows * (0.25 + (0.1 * c) / (width - 1));
  const breakAt = (frame) => START + frame * speed;

  function faceTop(c, k) {
    // Tallest at the curl, easing smoothly into a lower shoulder ahead of it.
    const h = heightAt(c) * (0.65 + 0.35 * Math.exp(-k / (18 * scale)));
    return Math.round(baseLine(c) - h + 1);
  }

  function farSea(r, c, frame) {
    const ch = hash(c + (frame >> 2), r) % 13 === 0 ? "-" : " ";
    return cell(ch, 31, r === sky ? 23 : FAR_SEA);
  }

  function background(r, c, frame, broken) {
    if (r < sky) return cell(" ", null, r === sky - 1 ? 153 : 117);
    if (r === shore) return cell(hash(c, r) % 6 === 0 ? "." : " ", 137, 180);
    if (r > shore) return cell(hash(c, r) % 5 === 0 ? "." : " ", 180, 223);
    const base = baseAt(c);
    if (r <= base) return farSea(r, c, frame);
    if (r === shore - 1) return cell(hash(c - frame, r) % 3 ? "~" : " ", 231, 116);
    if (broken && r === base + 1) return cell("~", 255, 30);
    return cell(hash(c - (frame >> 1), r) % 7 === 0 ? "~" : " ", 37, 30);
  }

  function waveCell(r, c, B, frame) {
    const base = baseAt(c);
    const k = c - Math.floor(B);

    if (k >= 0) {
      const top = faceTop(c, k);
      if (r < top || r > base) return null;
      const span = base - top + 1;
      // Falling lip curtain, then the hollow tube under the throwing lip.
      if (k === 0 && r < base) return cell(")", 231, 117, true);
      if (r === top) return k <= 3 ? cell("~", 231, 159, true) : cell(c % 3 ? "~" : " ", 195, 80);
      const tubeDepth = [0, 0.6, 0.5, 0.3][k];
      if (tubeDepth && r - top <= Math.round(span * tubeDepth)) return cell(" ", null, 17);
      // Color bands follow the lip so the face shades darker toward the trough.
      const band = Math.floor(((r - top - 1) * FACE_BG.length) / Math.max(FACE_BG.length, span));
      return cell(hash(c, r) % 11 === 0 ? "-" : " ", 39, FACE_BG[Math.min(FACE_BG.length - 1, band)]);
    }

    // Whitewater: tall explosion near the break, decaying into soup behind it.
    const dist = -k;
    const churn = frame * 0.3;
    const h0 = heightAt(c);
    const swell = Math.sin(c * 0.7 + churn) * 0.8 + Math.sin(c * 1.9 - churn) * 0.4;
    const decay = Math.min(dist, 40 * scale) / (80 * scale);
    const hw = dist < 3 ? h0 + 1 : Math.max(1.5, h0 * (0.85 - decay)) + swell;
    const top = Math.round(baseLine(c) - hw + 1);
    if (r > base) return null;
    if (r < top) {
      if (dist < 8 && r >= top - 2 && r >= sky && hash(c, r, frame) % 3 === 0) {
        return cell(hash(c, r, frame + 1) % 2 ? "'" : ".", 231, FAR_SEA);
      }
      return null;
    }
    const n = hash(c, r, frame >> 1);
    // Soft fringe on the foam crest instead of a hard white edge.
    if (r === top && dist >= 3) return cell(n % 2 ? "o" : ".", 255, FAR_SEA);
    const bg = r === base ? 152 : n % 4 === 0 ? 252 : 255;
    return cell(FOAM_CHARS[n % FOAM_CHARS.length], FOAM_FG[(n >> 3) % FOAM_FG.length], bg);
  }

  function surferAt(frame) {
    const B = breakAt(frame);
    const sx = Math.floor(B) + 6 + Math.round(2 * Math.sin(frame * 0.12));
    const k = sx - Math.floor(B);
    const cx = Math.min(width - 1, Math.max(0, sx));
    const top = faceTop(cx, k);
    const base = baseAt(cx);
    const phase = frame * 0.22;
    const y = top + 1 + Math.round((base - top - 1) * (0.5 + 0.5 * Math.sin(phase)));
    return { sx, y, slope: Math.cos(phase) };
  }

  function render(frame, color = true) {
    const B = breakAt(frame);
    const grid = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < width; c++) {
        row.push(waveCell(r, c, B, frame) || background(r, c, frame, c < Math.floor(B) - 4));
      }
      grid.push(row);
    }

    const paint = (x, y, ch, fg, bold = true) => {
      if (x >= 0 && x < width && y >= 0 && y < shore) grid[y][x] = cell(ch, fg, grid[y][x].bg, bold);
    };

    const { sx, y, slope } = surferAt(frame);
    // Wake along the surfer's recent diagonal path.
    for (let i = 4; i >= 1; i--) {
      if (frame - i < 0) continue;
      const p = surferAt(frame - i);
      if (p.sx + 1 < sx) paint(p.sx + 1, p.y, i <= 2 ? "~" : ".", 231, false);
    }
    // Board extends forward (to the right) past the rider's feet.
    const board = slope < -0.3 ? "_.-''''>" : slope > 0.3 ? "'-.____>" : "=======>";
    [...board].forEach((ch, i) => paint(sx + i, y, ch, 196));
    [..."/ \\"].forEach((ch, i) => ch !== " " && paint(sx + 1 + i, y - 1, ch, 220));
    [..."/|\\"].forEach((ch, i) => paint(sx + 1 + i, y - 2, ch, 226));
    paint(sx + 2, y - 3, "o", 223);
    if (slope < -0.6) {
      paint(sx - 1, y - 1, "'", 231);
      paint(sx - 2, y - 2, ".", 231);
    }

    return grid.map((cells) => renderRow(cells, color));
  }

  return { width, rows, frames, render };
}

module.exports = { createSurf };
