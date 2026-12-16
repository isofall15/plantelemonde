/**
 * Exécute `task`, mais ne rend sa réponse ou son erreur qu'après `ms` au moins. Pour les réponses
 * dont la durée dirait si une adresse a un compte.
 */
export async function atLeast<T>(ms: number, task: () => Promise<T>): Promise<T> {
  const floor = new Promise<void>((done) => setTimeout(done, ms));
  try {
    return await task();
  } finally {
    await floor;
  }
}
