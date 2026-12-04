//! Mise en page terminal : lignes de 80 colonnes exactement, UTF-8, couleurs ANSI 256.

use std::f64::consts::PI;

pub const W: usize = 80;
/// Largeur du contenu dans le cadre : "│ " + contenu + " │".
pub const IN: usize = W - 4;

pub const RESET: &str = "\x1b[0m";

// Palette lisible sur fond sombre comme sur fond clair.
pub const SEA: u8 = 39;
pub const FOAM: u8 = 117;
pub const WARM: u8 = 209;
pub const GOOD: u8 = 78;
pub const BAD: u8 = 203;
pub const MUTED: u8 = 245;
pub const FRAME: u8 = 31;

pub fn col(color: u8, s: &str) -> String {
    format!("\x1b[38;5;{color}m{s}{RESET}")
}

pub fn b(color: u8, s: &str) -> String {
    format!("\x1b[1;38;5;{color}m{s}{RESET}")
}

pub fn strong(s: &str) -> String {
    format!("\x1b[1m{s}{RESET}")
}

pub fn italic(s: &str) -> String {
    format!("\x1b[3m{s}{RESET}")
}

pub fn dim(s: &str) -> String {
    col(MUTED, s)
}

/// Colonnes occupées à l'écran, séquences ANSI ignorées. Un caractère = une colonne :
/// vrai pour nos textes, et les textes saisis passent par `clean`.
pub fn width(s: &str) -> usize {
    let mut n = 0;
    let mut chars = s.chars();
    while let Some(ch) = chars.next() {
        if ch == '\x1b' {
            skip_escape(&mut chars, &mut String::new());
        } else {
            n += 1;
        }
    }
    n
}

/// Recopie la fin d'une séquence d'échappement (après ESC) dans `out`.
fn skip_escape(chars: &mut std::str::Chars, out: &mut String) {
    match chars.next() {
        Some('[') => {
            out.push('[');
            for c in chars.by_ref() {
                out.push(c);
                if ('@'..='~').contains(&c) {
                    break;
                }
            }
        }
        Some(c) => out.push(c),
        None => {}
    }
}

/// Coupe à `w` colonnes en gardant les séquences ANSI.
pub fn clip(s: &str, w: usize) -> String {
    let mut out = String::with_capacity(s.len());
    let mut n = 0;
    let mut chars = s.chars();
    while let Some(ch) = chars.next() {
        if ch == '\x1b' {
            out.push(ch);
            skip_escape(&mut chars, &mut out);
        } else if n < w {
            out.push(ch);
            n += 1;
        }
    }
    out.push_str(RESET);
    out
}

/// Complète (ou coupe) à exactement `w` colonnes.
pub fn pad(s: &str, w: usize) -> String {
    let n = width(s);
    if n > w {
        clip(s, w)
    } else {
        format!("{s}{}", " ".repeat(w - n))
    }
}

/// Aligné à droite sur `w` colonnes.
pub fn pad_left(s: &str, w: usize) -> String {
    let n = width(s);
    if n > w {
        clip(s, w)
    } else {
        format!("{}{s}", " ".repeat(w - n))
    }
}

pub fn center(s: &str, w: usize) -> String {
    let n = width(s).min(w);
    pad(&format!("{}{s}", " ".repeat((w - n) / 2)), w)
}

/// `left` à gauche, `right` à droite, sur `w` colonnes.
pub fn spread(left: &str, right: &str, w: usize) -> String {
    let (l, r) = (width(left), width(right));
    if l + r + 1 > w {
        return pad(left, w);
    }
    format!("{left}{}{right}", " ".repeat(w - l - r))
}

/// Texte saisi par un utilisateur, rendu sûr pour un terminal : sans caractères de contrôle
/// (donc sans séquence d'échappement injectée), sans caractères larges ni invisibles,
/// espaces et retours à la ligne fusionnés.
pub fn clean(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        if ch.is_whitespace() {
            if !out.is_empty() && !out.ends_with(' ') {
                out.push(' ');
            }
            continue;
        }
        let u = ch as u32;
        let printable = !ch.is_control()
            && u != 0xAD
            && (u < 0x300
                || (0x370..0x530).contains(&u)
                || (0x2010..=0x2027).contains(&u)
                || (0x2030..=0x205E).contains(&u)
                || u == 0x20AC);
        if printable {
            out.push(ch);
        }
    }
    if out.ends_with(' ') {
        out.pop();
    }
    out
}

/// Tronque un texte (sans couleurs) à `w` colonnes avec "…".
pub fn ellipsize(s: &str, w: usize) -> String {
    if s.chars().count() <= w {
        s.to_owned()
    } else {
        s.chars().take(w.saturating_sub(1)).chain(['…']).collect()
    }
}

/// Découpe un texte (sans couleurs) en lignes de `w` colonnes au plus.
pub fn wrap(s: &str, w: usize) -> Vec<String> {
    let mut lines = Vec::new();
    let mut cur = String::new();
    for word in s.split(' ').filter(|x| !x.is_empty()) {
        let mut word = word.to_owned();
        while word.chars().count() > w {
            if !cur.is_empty() {
                lines.push(std::mem::take(&mut cur));
            }
            lines.push(word.chars().take(w).collect());
            word = word.chars().skip(w).collect();
        }
        if word.is_empty() {
            continue;
        }
        if !cur.is_empty() && cur.chars().count() + 1 + word.chars().count() > w {
            lines.push(std::mem::take(&mut cur));
        }
        if !cur.is_empty() {
            cur.push(' ');
        }
        cur.push_str(&word);
    }
    if !cur.is_empty() {
        lines.push(cur);
    }
    lines
}

/// Jauge "█████░░░░░" de `w` colonnes.
pub fn meter(value: f64, max: f64, w: usize, color: u8) -> String {
    let mut filled = if max > 0.0 { ((value / max) * w as f64).round() as usize } else { 0 };
    if value > 0.0 {
        filled = filled.max(1);
    }
    let filled = filled.min(w);
    format!("\x1b[38;5;{color}m{}\x1b[38;5;238m{}{RESET}", "█".repeat(filled), "░".repeat(w - filled))
}

/// Note sur 5 : "●●●●○".
pub fn dots(n: i64, color: u8) -> String {
    let n = n.clamp(0, 5) as usize;
    format!("\x1b[38;5;{color}m{}\x1b[38;5;238m{}{RESET}", "●".repeat(n), "○".repeat(5 - n))
}

/// Houle décorative en haut de chaque écran.
fn wave_strip() -> String {
    const LEVELS: [char; 8] = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
    const BLUES: [u8; 6] = [25, 31, 32, 38, 44, 45];
    let mut s = String::new();
    let mut last = None;
    for x in 0..W {
        let f = x as f64 / W as f64;
        let y = ((f * PI * 6.0).sin() * 0.5 + 0.5) * 0.75 + ((f * PI * 17.0).sin() * 0.5 + 0.5) * 0.25;
        let color = BLUES[(f * BLUES.len() as f64) as usize];
        if last != Some(color) {
            s.push_str(&format!("\x1b[38;5;{color}m"));
            last = Some(color);
        }
        s.push(LEVELS[(y * 7.0).round() as usize]);
    }
    s + RESET
}

/// Un écran : cadre de 80 colonnes, en-tête, contenu, barre de navigation.
pub struct Page {
    out: String,
}

/// Écrans proposés dans la barre de navigation.
const NAV: [&str; 6] = ["/", "/welcome", "/feed", "/spots", "/stats", "/help"];

impl Page {
    /// `here` : chemin affiché en haut à droite.
    pub fn new(here: &str) -> Self {
        let mut p = Self { out: wave_strip() + "\n" };
        p.border('╭', '─', '╮');
        let title = format!("{}  {}", b(SEA, "LAUT"), dim("le carnet de surf qui surveille l'eau"));
        p.line(&spread(&title, &col(FOAM, &ellipsize(here, 30)), IN));
        p.border('├', '─', '┤');
        p
    }

    fn border(&mut self, l: char, mid: char, r: char) {
        let s = format!("{l}{}{r}", mid.to_string().repeat(W - 2));
        self.out.push_str(&col(FRAME, &s));
        self.out.push('\n');
    }

    pub fn line(&mut self, s: &str) {
        let bar = col(FRAME, "│");
        self.out.push_str(&format!("{bar} {} {bar}\n", pad(s, IN)));
    }

    pub fn blank(&mut self) {
        self.line("");
    }

    pub fn rule(&mut self) {
        self.border('├', '─', '┤');
    }

    /// Titre de section : "── TITRE ───────".
    pub fn section(&mut self, title: &str) {
        self.blank();
        let head = format!("{} {} ", col(FRAME, "──"), b(SEA, title));
        let rest = IN.saturating_sub(width(&head));
        self.line(&format!("{head}{}", col(FRAME, &"─".repeat(rest))));
    }

    /// Ferme le cadre avec la navigation ; `current` est mis en avant.
    pub fn finish(mut self, current: &str, host: &str) -> String {
        self.blank();
        self.rule();
        let nav: Vec<String> =
            NAV.iter().map(|p| if *p == current { b(WARM, p) } else { col(FOAM, p) }).collect();
        let nav = nav.join(&dim(" · "));
        self.line(&spread(&nav, &format!("{} {}", dim("curl -sL"), col(FOAM, host)), IN));
        self.border('╰', '─', '╯');
        self.out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn widths_ignore_escapes_and_clip_keeps_them() {
        let s = format!("ab{}", col(SEA, "cdé"));
        assert_eq!(width(&s), 5);
        assert_eq!(width(&clip(&s, 3)), 3);
        assert_eq!(width(&pad(&s, 10)), 10);
        assert_eq!(width(&spread("ab", "cd", 10)), 10);
    }

    #[test]
    fn clean_removes_escapes_controls_and_wide_chars() {
        assert_eq!(clean("Léa\x1b[31m  🌊\nRoux\u{202E}"), "Léa[31m Roux");
        assert_eq!(wrap("un deux trois", 7), vec!["un deux", "trois"]);
        assert_eq!(ellipsize("abcdef", 4), "abc…");
    }
}
