const WIDTH = 80;
const INNER = WIDTH - 2;
const { createSurf } = require("./surf");

const ESC = "\x1b[";
const CLEAR = `${ESC}2J${ESC}H`;
const HIDE_CURSOR = `${ESC}?25l`;
// Alternate screen buffer: full-screen takeover like sl/vim, original screen restored on exit.
const ALT_SCREEN_ON = `${ESC}?1049h`;
const ALT_SCREEN_OFF = `${ESC}?1049l`;
const SHOW_CURSOR = `${ESC}?25h`;
const ERASE_EOL = `${ESC}K`;
const up = (n) => `${ESC}${n}A`;

const SPINNER = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
const RAINBOW = [196, 202, 208, 214, 220, 226, 190, 118, 46, 48, 51, 45, 39, 33, 63, 93, 129, 165, 201, 199];
const GRADIENT_STEP = 4;

// "ANSI Shadow" style glyphs, 6 rows each.
const FONT = {
  " ": ["   ", "   ", "   ", "   ", "   ", "   "],
  N: ["███╗   ██╗", "████╗  ██║", "██╔██╗ ██║", "██║╚██╗██║", "██║ ╚████║", "╚═╝  ╚═══╝"],
  D: ["██████╗ ", "██╔══██╗", "██║  ██║", "██║  ██║", "██████╔╝", "╚═════╝ "],
  L: ["██╗     ", "██║     ", "██║     ", "██║     ", "███████╗", "╚══════╝"],
  I: ["██╗", "██║", "██║", "██║", "██║", "╚═╝"],
  0: [" ██████╗ ", "██╔═████╗", "██║██╔██║", "████╔╝██║", "╚██████╔╝", " ╚═════╝ "],
  2: ["██████╗ ", "╚════██╗", " █████╔╝", "██╔═══╝ ", "███████╗", "╚══════╝"],
  6: [" ██████╗ ", "██╔════╝ ", "███████╗ ", "██╔═══██╗", "╚██████╔╝", " ╚═════╝ "],
};

class Aborted extends Error {}

const visibleLength = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").length;

function center(s, width = WIDTH) {
  return " ".repeat(Math.max(0, Math.floor((width - visibleLength(s)) / 2))) + s;
}

function wrap(text, width) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function bannerLines(title) {
  const chars = [...title.toUpperCase()];
  if (!chars.every((ch) => FONT[ch])) return null;
  const lines = FONT.N.map((_, row) => chars.map((ch) => FONT[ch][row]).join(""));
  return lines[0].length <= INNER ? lines : null;
}

function makeStyle(enabled) {
  const sgr = (code) => (s) => (enabled ? `${ESC}${code}m${s}${ESC}0m` : s);
  return {
    bold: sgr("1"),
    dim: sgr("2"),
    border: sgr("38;5;39"),
    accent: sgr("1;38;5;201"),
    ok: sgr("1;38;5;46"),
    value: sgr("1;38;5;226"),
    button: sgr("1;97;48;5;27"),
    gradient(str, offset = 0) {
      if (!enabled) return str;
      let out = "";
      let last = -1;
      for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (ch !== " ") {
          const color = RAINBOW[Math.floor((i + offset) / GRADIENT_STEP) % RAINBOW.length];
          if (color !== last) {
            out += `${ESC}38;5;${color}m`;
            last = color;
          }
        }
        out += ch;
      }
      return last === -1 ? out : out + `${ESC}0m`;
    },
  };
}

async function streamTerminal(res, content, { animate = true, color = true, cols = WIDTH, rows = 22 } = {}) {
  const st = makeStyle(color);
  // Cursor control codes are only useful while animating.
  const CR = animate ? "\r" : "";
  const EOL = animate ? ERASE_EOL : "";

  let closed = false;
  res.on("close", () => {
    closed = true;
  });
  const write = (s) => {
    if (closed) throw new Aborted();
    res.write(s);
  };
  const sleep = (ms) => (animate ? new Promise((r) => setTimeout(r, ms)) : null);

  async function boot() {
    const label = `Chargement de ${content.title}`;
    const at = (row) => `${ESC}${row};1H`;
    // Label + blank line take the first two terminal rows.
    const surf = createSurf(cols, rows - 2);
    // Screen was just cleared: absolute positioning keeps every frame aligned.
    let previous = [];
    for (let frame = 0; frame < surf.frames; frame++) {
      let out = at(1) + center(`${st.accent(SPINNER[frame % SPINNER.length])} ${label}...`, cols) + ERASE_EOL;
      const lines = surf.render(frame, color);
      lines.forEach((line, i) => {
        if (line === previous[i]) return;
        // Erasing after a full-width line would wipe its last column.
        out += at(3 + i) + line + (visibleLength(line) < cols ? ERASE_EOL : "");
      });
      previous = lines;
      write(out);
      await sleep(65);
    }
    write(at(1) + center(`${st.ok("✔")} ${label}   `, cols) + ERASE_EOL + at(rows));
    await sleep(500);
  }

  async function banner() {
    write("\n");
    const lines = bannerLines(content.title);
    if (!lines) {
      write(center(st.accent(content.title)) + "\n\n");
      return;
    }

    const margin = " ".repeat(Math.floor((WIDTH - lines[0].length) / 2));
    const draw = (cols, offset) =>
      lines.map((l) => `${CR}${margin}${st.gradient(l.slice(0, cols), offset)}${EOL}`).join("\n") + "\n";

    if (animate) {
      write(draw(0, 0));
      for (let cols = 3; cols < lines[0].length; cols += 3) {
        write(up(lines.length) + draw(cols, 0));
        await sleep(35);
      }
      // One full gradient cycle so the wave ends on the resting colors.
      const cycle = RAINBOW.length * GRADIENT_STEP;
      for (let offset = 2; offset <= cycle; offset += 2) {
        write(up(lines.length) + draw(Infinity, offset));
        await sleep(45);
      }
    } else {
      write(draw(Infinity, 0));
    }
    write(margin + st.gradient("━".repeat(lines[0].length)) + "\n\n");
  }

  async function body() {
    const side = st.border("│");
    const row = (s = "") => side + s + " ".repeat(Math.max(0, INNER - visibleLength(s))) + side + "\n";

    write(st.border("╭" + "─".repeat(INNER) + "╮") + "\n");
    write(row());
    for (const p of content.paragraphs) {
      for (const line of wrap(p, INNER - 4)) {
        write(side + "  ");
        if (animate) {
          for (let i = 0; i < line.length; i += 2) {
            write(line.slice(i, i + 2));
            await sleep(35);
          }
        } else {
          write(line);
        }
        write(" ".repeat(INNER - 2 - line.length) + side + "\n");
      }
      write(row());
    }

    const label = `  ${content.button}  `;
    write(row("  " + st.border("┌" + "─".repeat(label.length) + "┐")));
    write(row("  " + side + st.button(label) + side + `   ${content.counterLabel} : ` + st.value("0")));
    write(row("  " + st.border("└" + "─".repeat(label.length) + "┘")));
    write(row());
    write(st.border("╰" + "─".repeat(INNER) + "╯") + "\n\n");

    write(center(st.dim(content.footer)) + "\n");
    write(center(st.dim("Bouton interactif dans un navigateur · options : ?anim=0 ?color=0")) + "\n");
    write(center(st.dim('Plein écran : curl "<url>/?cols=$COLUMNS&rows=$LINES"')) + "\n\n");
  }

  try {
    if (animate) {
      write(ALT_SCREEN_ON + HIDE_CURSOR + CLEAR);
      await boot();
      write(ALT_SCREEN_OFF + CLEAR);
    }
    await banner();
    await body();
    if (animate) write(SHOW_CURSOR);
    res.end();
  } catch (err) {
    if (!(err instanceof Aborted)) throw err;
  }
}

module.exports = { streamTerminal };
