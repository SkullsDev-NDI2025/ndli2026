/** Les réponses techniques du serveur ne sont jamais affichées telles quelles. */
export function apiErrorMessage(status: number, detail: unknown): string {
  const code = typeof detail === 'string' ? detail : '';
  const messages: Record<string, string> = {
    'email already registered': 'Cet e-mail a déjà un compte. Connecte-toi pour le retrouver.',
    'invalid credentials': 'E-mail ou mot de passe incorrect.',
    'invalid email': 'Vérifie ton adresse e-mail.',
    'session not found': 'Cette session n’est plus disponible.',
    'spot not found': 'Ce spot n’est plus disponible. Choisis-en un autre.',
    'invalid photo': 'Cette photo ne peut pas être utilisée. Choisis une autre image.',
    'too many photos': 'Tu peux ajouter jusqu’à 4 photos par session.',
    'photo too large': 'Cette photo reste trop lourde. Choisis une autre image.',
    'photo storage unavailable': 'Impossible d’envoyer les photos pour le moment. Réessaie dans un instant.',
    'favorite spot required to complete onboarding': 'Choisis ton spot favori avant de continuer.',
  };
  if (messages[code]) return messages[code];
  if (code.includes('health data consent required')) return 'Active le suivi santé pour envoyer ton signalement.';
  if (code.includes('password must be')) return 'Choisis un mot de passe d’au moins 8 caractères.';
  if (code.includes('unknown field') || code.includes('invalid body')) return 'Impossible d’enregistrer pour le moment. Réessaie dans un instant.';
  if (status === 0) return 'Impossible de se connecter. Vérifie ta connexion et réessaie.';
  if (status === 401) return 'Ta session a expiré. Reconnecte-toi pour continuer.';
  if (status === 403) return 'Cette action n’est pas disponible pour ton compte.';
  if (status === 404) return 'Ce contenu n’est plus disponible.';
  if (status === 409) return 'Ces informations sont déjà enregistrées. Vérifie-les avant de réessayer.';
  if (status === 429) return 'Patiente un instant avant de réessayer.';
  if (status === 413) return 'Cette photo est trop lourde. Choisis une autre image.';
  if (status >= 500) return 'Le service est momentanément indisponible. Réessaie dans un instant.';
  if (status === 400 || status === 422) return 'Vérifie les informations saisies puis réessaie.';
  return 'Impossible de terminer cette action. Réessaie dans un instant.';
}
