//! Animation d'accueil : un surfeur, vu depuis la plage, descend la vague en diagonale
//! (en haut à gauche → en bas à droite). ASCII et couleurs 256, plein écran 80×24.
//!
//! L'écran fixe est envoyé AVANT l'animation, puis l'animation se joue sur l'écran
//! alternatif du terminal : une fois finie, le terminal réaffiche l'écran fixe. Une copie
//! enregistrée sans les déplacements de curseur commence donc par l'écran lisible.

use std::{
    fmt::Write as _,
    io::{self, Read},
    thread,
    time::Duration,
};

use super::ui::{RESET, W};

const H: usize = 24;
/// Images du ride, puis du final (titre).
const RIDE: usize = 34;
const OUTRO: usize = 8;
const RIDE_DELAY: Duration = Duration::from_millis(110);
const OUTRO_DELAY: Duration = Duration::from_millis(150);
const LAST_HOLD: Duration = Duration::from_millis(600);

const ALT_ON: &str = "\x1b[?1049h\x1b[?25l\x1b[2J";
const ALT_OFF: &str = "\x1b[0m\x1b[?25h\x1b[?1049l";

/// Corps de réponse envoyé image par image. La longueur totale est connue d'avance :
/// tiny_http écrit alors sans encodage chunked (qui tamponne 8 Ko) et chaque image part aussitôt.
pub struct Stream {
    chunks: Vec<(Duration, Vec<u8>)>,
    i: usize,
    pos: usize,
}

impl Stream {
    pub fn len(&self) -> usize {
        self.chunks.iter().map(|(_, c)| c.len()).sum()
    }
}

/// Tampon d'écriture de tiny_http : une écriture plus courte attendrait la suivante.
const MIN_WRITE: usize = 1024;

impl Read for Stream {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let Some((delay, data)) = self.chunks.get(self.i) else { return Ok(0) };
        if buf.is_empty() {
            return Ok(0);
        }
        if self.pos == 0 {
            thread::sleep(*delay);
        }
        let rest = data.len() - self.pos;
        let mut n = rest.min(buf.len());
        if n < rest && rest - n < MIN_WRITE {
            n = rest.saturating_sub(MIN_WRITE).max(1);
        }
        buf[..n].copy_from_slice(&data[self.pos..self.pos + n]);
        self.pos += n;
        if self.pos == data.len() {
            self.i += 1;
            self.pos = 0;
        }
        Ok(n)
    }
}

/// L'écran fixe, puis l'animation sur l'écran alternatif.
pub fn stream(screen: String) -> Stream {
    let total = RIDE + OUTRO;
    let mut chunks = Vec::with_capacity(total + 1);
    for k in 0..total {
        let mut s = String::new();
        if k == 0 {
            s.push_str(&screen);
            s.push_str(ALT_ON);
        }
        frame(k).render(&mut s);
        let delay = match k {
            0 => Duration::ZERO,
            k if k < RIDE => RIDE_DELAY,
            _ => OUTRO_DELAY,
        };
        chunks.push((delay, s.into_bytes()));
    }
    chunks.push((LAST_HOLD, ALT_OFF.as_bytes().to_vec()));
    Stream { chunks, i: 0, pos: 0 }
}

#[derive(Clone, Copy)]
struct Cell {
    ch: u8,
    fg: u8,
    bg: u8,
    bold: bool,
}

struct Canvas {
    cells: Vec<Cell>,
}

impl Canvas {
    fn new() -> Self {
        Self { cells: vec![Cell { ch: b' ', fg: 15, bg: 0, bold: false }; W * H] }
    }

    fn at(&mut self, x: i32, y: i32) -> Option<&mut Cell> {
        let inside = (0..W as i32).contains(&x) && (0..H as i32).contains(&y);
        inside.then(|| &mut self.cells[y as usize * W + x as usize])
    }

    /// Caractère sur le fond existant.
    fn put(&mut self, x: i32, y: i32, ch: u8, fg: u8, bold: bool) {
        if let Some(c) = self.at(x, y) {
            *c = Cell { ch, fg, bg: c.bg, bold };
        }
    }

    fn fill(&mut self, x: i32, y: i32, ch: u8, fg: u8, bg: u8) {
        if let Some(c) = self.at(x, y) {
            *c = Cell { ch, fg, bg, bold: false };
        }
    }

    /// Dessin ASCII, les espaces sont transparents. `color` choisit la couleur par caractère.
    fn sprite(&mut self, x: i32, y: i32, rows: &[&str], color: impl Fn(usize, u8) -> (u8, bool)) {
        for (dy, row) in rows.iter().enumerate() {
            for (dx, ch) in row.bytes().enumerate() {
                if ch != b' ' {
                    let (fg, bold) = color(dy, ch);
                    self.put(x + dx as i32, y + dy as i32, ch, fg, bold);
                }
            }
        }
    }

    /// Chaque ligne est positionnée explicitement (robuste quel que soit le retour à la ligne
    /// du terminal), et suivie d'un saut de ligne pour rester lisible une fois enregistrée.
    fn render(&self, out: &mut String) {
        for y in 0..H {
            let _ = write!(out, "\x1b[{};1H", y + 1);
            let mut cur: Option<(u8, u8, bool)> = None;
            for cell in &self.cells[y * W..(y + 1) * W] {
                // Un espace ne dépend que du fond : inutile de changer la couleur du texte.
                let key = match (cell.ch, cur) {
                    (b' ', Some((fg, _, bold))) => (fg, cell.bg, bold),
                    _ => (cell.fg, cell.bg, cell.bold),
                };
                if cur != Some(key) {
                    let weight = if key.2 { "0;1" } else { "0" };
                    let _ = write!(out, "\x1b[{weight};38;5;{};48;5;{}m", key.0, key.1);
                    cur = Some(key);
                }
                out.push(cell.ch as char);
            }
            out.push_str(RESET);
            if y + 1 < H {
                out.push('\n');
            }
        }
    }
}

/// Bruit déterministe : écume et reflets changent d'une image à l'autre sans aléatoire.
fn noise(x: i32, y: i32, k: i32) -> u32 {
    let mut h = (x as u32).wrapping_mul(374_761_393)
        ^ (y as u32).wrapping_mul(668_265_263)
        ^ (k as u32).wrapping_mul(2_246_822_519);
    h = (h ^ (h >> 13)).wrapping_mul(1_274_126_177);
    h ^ (h >> 16)
}

const SKY_BG: [u8; 5] = [75, 75, 111, 117, 153];
/// Mer, de l'horizon (ligne 5) au bord (ligne 18) : plus claire en approchant de la plage.
const SEA_BG: [u8; 14] = [24, 24, 25, 25, 25, 31, 31, 31, 38, 38, 38, 44, 44, 44];
const SHORE: i32 = 19;
const SAND_BG: [u8; 4] = [223, 223, 222, 222];

/// La vague à l'instant `t` (0 → 1) : elle approche de la plage et grossit,
/// le surfeur (`sx`) file vers la droite.
struct Wave {
    sx: i32,
    crest: i32,
    h: i32,
}

impl Wave {
    fn at(t: f64) -> Self {
        Self {
            sx: 4 + (t * 60.0).round() as i32,
            crest: 6 + (t * 5.0).round() as i32,
            h: 3 + (t * 3.0).round() as i32,
        }
    }
    fn bottom(&self) -> i32 {
        self.crest + self.h
    }
}

fn frame(k: usize) -> Canvas {
    let mut cv = Canvas::new();
    let ki = k as i32;
    let t = k.min(RIDE - 1) as f64 / (RIDE - 1) as f64;
    let wave = Wave::at(t);
    sky(&mut cv, ki);
    sea(&mut cv, ki);
    beach(&mut cv, ki, k + 6 >= RIDE);
    breaker(&mut cv, &wave, ki);
    surfer(&mut cv, &wave, ki, k >= RIDE);
    if k >= RIDE {
        title(&mut cv, k - RIDE);
    }
    cv
}

fn sky(cv: &mut Canvas, k: i32) {
    for (y, bg) in SKY_BG.iter().enumerate() {
        for x in 0..W as i32 {
            cv.fill(x, y as i32, b' ', 15, *bg);
        }
    }
    let rays = if (k / 3) % 2 == 0 { 226 } else { 220 };
    cv.sprite(68, 0, &[" \\ | / ", "-- O --", " / | \\ "], |_, ch| if ch == b'O' { (226, true) } else { (rays, false) });
    cv.sprite(6 + k / 3, 0, &["  .-~~~-.  ", " (        )", "  `-.__.-' "], |_, _| (231, false));
    cv.sprite(46 - k / 4, 2, &[" .-~-. ", "(_____)"], |_, _| (231, false));
    let gull: &[&str] = if k % 2 == 0 { &["~v~"] } else { &["^v^"] };
    cv.sprite(18 + 2 * k, 1, gull, |_, _| (238, false));
    cv.sprite(28 + 2 * k, 3, gull, |_, _| (238, false));
    // Voilier à l'horizon.
    cv.sprite(32 + k / 3, 3, &[" |\\", " |_\\", "\\__/"], |dy, _| if dy == 2 { (130, true) } else { (231, false) });
}

fn sea(cv: &mut Canvas, k: i32) {
    for (i, bg) in SEA_BG.iter().enumerate() {
        let y = 5 + i as i32;
        let drift = if y % 2 == 0 { k / 2 } else { -k / 2 };
        for x in 0..W as i32 {
            let n = noise(x + drift, y, 0);
            let (ch, fg) = match n % 23 {
                0 | 1 => (b'~', 81),
                2 => (b'-', 75),
                3 if y > 12 => (b'.', 159),
                _ => (b' ', 15),
            };
            cv.fill(x, y, ch, fg, *bg);
        }
    }
}

fn beach(cv: &mut Canvas, k: i32, cheering: bool) {
    // Le bord : l'écume va et vient sur le sable mouillé.
    for x in 0..W as i32 {
        let band = (x + k + ((x as f64 / 7.0 + k as f64 / 3.0).sin() * 3.0) as i32).rem_euclid(9);
        match band {
            0..=2 => cv.fill(x, SHORE, b'~', 231, 195),
            3 => cv.fill(x, SHORE, b'.', 231, 152),
            _ => cv.fill(x, SHORE, if noise(x, SHORE, 3) % 7 == 0 { b'.' } else { b' ' }, 144, 187),
        }
    }
    for (i, bg) in SAND_BG.iter().enumerate() {
        let y = SHORE + 1 + i as i32;
        for x in 0..W as i32 {
            let ch = match noise(x, y, 7) % 41 {
                0..=2 => b'.',
                3 => b',',
                4 => b'\'',
                _ => b' ',
            };
            cv.fill(x, y, ch, 180, *bg);
        }
    }
    // Parasol rayé et serviette.
    cv.sprite(4, 20, &[" .-'''-. ", "'---|---'", "    |    ", "    |    "], |dy, ch| match (dy, ch) {
        (_, b'|') => (94, true),
        (0 | 1, _) => (if ch == b'-' || ch == b'\'' { 196 } else { 231 }, true),
        _ => (94, false),
    });
    cv.sprite(11, 23, &["[=#=#=#=]"], |_, ch| if ch == b'#' { (231, true) } else { (33, true) });
    // Les copains sur la plage, qui applaudissent à la fin.
    let crowd: &[&str] = if cheering && k % 2 == 0 {
        &["\\o/ \\o/", " |   | ", "/ \\ / \\"]
    } else {
        &[" o   o ", "/|\\ /|\\", "/ \\ / \\"]
    };
    cv.sprite(54, 21, crowd, |dy, ch| match (dy, ch) {
        (0, b'o') => (130, true),
        (0 | 1, _) => (25, true),
        _ => (94, true),
    });
    // Panneau.
    cv.sprite(68, 20, &[".------.", "| LAUT |", "'------'", "   ||   "], |dy, ch| {
        if dy == 1 && ch.is_ascii_uppercase() { (25, true) } else { (94, true) }
    });
}

const FOAM_CH: &[u8] = b"@%#&*o8O";
const FOAM_BG: [u8; 3] = [195, 159, 152];
/// Face de la vague, de la lèvre (claire, translucide) au creux (sombre).
const FACE_BG: [u8; 6] = [37, 31, 30, 24, 23, 23];
const SPRAY: &[u8] = b"'.,`";

/// La vague : cassée (écume) à gauche du surfeur, le tube juste derrière lui,
/// la face lisse devant, qui s'efface vers l'épaule à droite.
fn breaker(cv: &mut Canvas, w: &Wave, k: i32) {
    let bottom = w.bottom();
    for x in 0..W as i32 {
        let dx = x - w.sx;
        if dx < -3 {
            for y in w.crest..=bottom {
                let n = noise(x, y, k);
                let ch = FOAM_CH[n as usize % FOAM_CH.len()];
                cv.fill(x, y, ch, 231, FOAM_BG[((y - w.crest) as usize).min(2)]);
            }
            let n = noise(x, w.crest - 1, k + 99);
            if n % 3 == 0 {
                cv.put(x, w.crest - 1, SPRAY[(n >> 4) as usize % SPRAY.len()], 231, true);
            }
            // La mousse file vers la plage devant la vague cassée.
            for (dy, every) in [(1, 2), (2, 4)] {
                if noise(x, bottom + dy, k) % every == 0 {
                    cv.put(x, bottom + dy, if (x + k) % 3 == 0 { b'.' } else { b'~' }, 195, false);
                }
            }
        } else if dx == -3 {
            // Le rideau qui retombe…
            for y in w.crest..=bottom {
                cv.fill(x, y, b'(', 231, 152);
            }
        } else if dx == -2 {
            // …et l'intérieur du tube.
            for y in w.crest + 1..=bottom {
                cv.fill(x, y, b' ', 15, 17);
            }
            cv.fill(x, w.crest, b'_', 231, 31);
        } else {
            let fade = ((dx as f64 - 6.0) / 34.0).clamp(0.0, 1.0);
            let hl = (w.h as f64 * (1.0 - fade)).round() as i32;
            if hl <= 0 {
                if noise(x, bottom, k / 2) % 3 != 0 {
                    cv.put(x, bottom, b'-', 81, false);
                }
                continue;
            }
            let top = bottom - hl;
            let (lip, fg) = match dx {
                ..=3 => (b'~', 231),
                4..=13 => (b'~', 159),
                _ => (b'-', 81),
            };
            cv.fill(x, top, lip, fg, 37);
            for y in top + 1..=bottom {
                let ch = match noise(x, y, k / 2) % 9 {
                    0 => b'|',
                    1 => b'\'',
                    _ => b' ',
                };
                let shade = FACE_BG[((y - top) as usize).min(FACE_BG.len() - 1)];
                cv.fill(x, y, ch, 44, shade);
            }
        }
    }
    // La lèvre qui se jette au-dessus du tube.
    cv.sprite(w.sx - 4, w.crest - 1, &["._~"], |_, _| (231, true));
}

fn surfer(cv: &mut Canvas, w: &Wave, k: i32, done: bool) {
    let board = w.bottom() - 1;
    let pose: [&str; 5] = if done {
        ["  \\ O /  ", "   \\|/   ", "    |    ", "   / \\   ", "(=======>"]
    } else if (k / 3) % 2 == 0 {
        ["    O    ", " __/|\\__ ", "    |    ", "   / \\   ", "(=======>"]
    } else {
        ["    O    ", "  _/|\\_  ", "    |    ", "   /  \\  ", "(=======>"]
    };
    // Gerbe d'eau derrière la planche.
    for i in 1..=5 {
        let n = noise(w.sx - 4 - i, board, k);
        let y = board - (n % 3) as i32;
        cv.put(w.sx - 4 - i, y, SPRAY[(n >> 4) as usize % SPRAY.len()], 231, true);
    }
    cv.sprite(w.sx - 4, board - 4, &pose, |dy, ch| match (dy, ch) {
        (0, b'O') => (223, true),
        (4, b'=') => (208, true),
        (4, _) => (231, true),
        (1 | 2, b'|') => (196, true),
        _ => (223, true),
    });
}

const TITLE: [&str; 5] = [
    " _        _    _   _ _____ ",
    "| |      / \\  | | | |_   _|",
    "| |     / _ \\ | | | | | |  ",
    "| |___ / ___ \\| |_| | | |  ",
    "|_____/_/   \\_\\\\___/  |_|  ",
];

/// Le titre se dévoile dans le ciel.
fn title(cv: &mut Canvas, j: usize) {
    let shown = ((j + 1) * TITLE[0].len() / 5) as i32;
    for (y, row) in TITLE.iter().enumerate() {
        for (x, ch) in row.bytes().enumerate() {
            let x = x as i32;
            if x < shown {
                // Efface nuages et mouettes sous le titre.
                cv.fill(26 + x, y as i32, ch, 17, SKY_BG[y]);
                if let Some(c) = cv.at(26 + x, y as i32) {
                    c.bold = true;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::api::term::ui::width;

    #[test]
    fn every_frame_is_80_by_24_and_pure_ascii() {
        for k in 0..RIDE + OUTRO {
            let mut s = String::new();
            frame(k).render(&mut s);
            let lines: Vec<&str> = s.split('\n').collect();
            assert_eq!(lines.len(), H);
            for l in lines {
                assert_eq!(width(l), W, "frame {k}");
                assert!(l.is_ascii());
            }
        }
    }

    #[test]
    fn stream_length_matches_bytes_read() {
        let mut st = stream("écran\n".into());
        st.chunks.iter_mut().for_each(|c| c.0 = Duration::ZERO);
        let len = st.len();
        let mut out = Vec::new();
        st.read_to_end(&mut out).unwrap();
        assert_eq!(out.len(), len);
    }
}
