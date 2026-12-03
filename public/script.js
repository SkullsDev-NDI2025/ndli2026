let clics = 0;

document.getElementById("btn").addEventListener("click", () => {
  clics++;
  const compteur = document.getElementById("compteur");
  compteur.textContent = `${compteur.dataset.label} : ${clics}`;
});
