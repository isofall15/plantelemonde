/**
 * Un client Supabase factice pour les services des dons : chaque requête sur une table consomme la
 * réponse suivante de sa file, et ce qui a été demandé est noté.
 */
type Answer = { data: unknown; error: unknown };

export function createFakeDb() {
  const queues = new Map<string, Answer[]>();
  const calls: { table: string; method: string; args: unknown[] }[] = [];

  const from = (table: string) => {
    const query: Record<string, unknown> = {
      then: (resolve: (value: Answer) => unknown) => resolve(queues.get(table)?.shift() ?? { data: null, error: null }),
    };
    for (const method of ["select", "insert", "update", "eq", "not", "gt", "order", "limit", "or", "is", "range", "single", "maybeSingle"]) {
      query[method] = (...args: unknown[]) => {
        calls.push({ table, method, args });
        return query;
      };
    }
    return query;
  };

  return {
    from,
    calls,
    /** Ajoute, dans l'ordre, les réponses d'une table. */
    answer(table: string, ...answers: Partial<Answer>[]) {
      const queue = queues.get(table) ?? [];
      queue.push(...answers.map((each) => ({ data: null, error: null, ...each })));
      queues.set(table, queue);
    },
    /** Ce qui a été passé à une méthode sur une table, appel par appel. */
    args: (table: string, method: string) =>
      calls.filter((call) => call.table === table && call.method === method).map((call) => call.args),
    reset() {
      queues.clear();
      calls.length = 0;
    },
  };
}
