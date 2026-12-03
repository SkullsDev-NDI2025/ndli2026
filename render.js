function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderHtml(c) {
  const paragraphs = c.paragraphs.map((p) => `    <p>${escapeHtml(p)}</p>`).join("\n");
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(c.title)}</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <h1>${escapeHtml(c.title)}</h1>
  </header>

  <main>
${paragraphs}
    <button id="btn">${escapeHtml(c.button)}</button>
    <p id="compteur" data-label="${escapeHtml(c.counterLabel)}">${escapeHtml(c.counterLabel)} : 0</p>
  </main>

  <footer>
    <p>${escapeHtml(c.footer)}</p>
  </footer>

  <script src="script.js"></script>
</body>
</html>
`;
}

module.exports = { renderHtml };
