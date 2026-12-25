/**
 * Un client Supabase factice pour les services des paiements et des boutiques : chaque requête sur
 * une table, ou chaque appel de fonction, consomme la réponse suivante de sa file, et ce qui a été
 * demandé est noté.
 */
type Answer = { data: unknown; error: unknown };

export function createFakeDb() {
  const queues = new Map<string, Answer[]>();
  const calls: { table: string; method: string; args: unknown[] }[] = [];

  const from = (table: string) => {
    const query: Record<string, unknown> = {
      then: (resolve: (value: Answer) => unknown) => resolve(queues.get(table)?.shift() ?? { data: null, error: null }),
    };
    for (const method of [
      "select", "insert", "update", "upsert", "delete", "eq", "neq", "in", "not", "gt", "gte", "lt", "lte", "ilike",
      "order", "limit", "or", "is", "range", "single", "maybeSingle", "abortSignal",
    ]) {
      query[method] = (...args: unknown[]) => {
        calls.push({ table, method, args });
        return query;
      };
    }
    return query;
  };

  /** La réponse d'une fonction se range sous « rpc:son_nom ». */
  const rpc = async (name: string, args?: unknown) => {
    calls.push({ table: `rpc:${name}`, method: "rpc", args: [args] });
    return queues.get(`rpc:${name}`)?.shift() ?? { data: null, error: null };
  };

  return {
    from,
    rpc,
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
