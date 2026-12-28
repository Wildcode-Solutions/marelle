interface DrawableQuestion {
  id: string;
  kind: string;
  difficulty: number;
  subject: { id: string };
  theme: { id: string };
}

interface DrawOptions {
  count: number;
  /** Dernière date (AAAA-MM-JJ) à laquelle chaque question a servi dans une Marelle. */
  lastUsed: ReadonlyMap<string, string>;
  /** Questions du tirage précédent, à éviter pour qu’un nouveau tirage change vraiment. */
  previous?: ReadonlySet<string>;
  random?: () => number;
}

// Plus le coût est bas, plus la question est intéressante à ajouter au tirage.
const COST_ALREADY_USED = 1_000;
const COST_PREVIOUS_DRAW = 20;
const COST_RECENT_USE = 10;
const COST_SAME_SUBJECT = 4;
const COST_SAME_KIND = 3;
const COST_SAME_THEME = 2;

function shuffled<T>(values: readonly T[], random: () => number): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [result[index], result[target]] = [result[target]!, result[index]!];
  }
  return result;
}

/**
 * Tire une Marelle au sort : d’abord des questions jamais jouées, puis les plus anciennes,
 * en variant les matières et les types d’exercice. Le résultat va du plus facile au plus difficile.
 */
export function drawQuestions<Question extends DrawableQuestion>(
  pool: readonly Question[],
  { count, lastUsed, previous = new Set(), random = Math.random }: DrawOptions,
): Question[] {
  const dates = [...new Set(lastUsed.values())].sort();
  const baseCost = (question: Question): number => {
    const usedOn = lastUsed.get(question.id);
    return (
      (usedOn ? COST_ALREADY_USED + (COST_RECENT_USE * dates.indexOf(usedOn)) / dates.length : 0) +
      (previous.has(question.id) ? COST_PREVIOUS_DRAW : 0)
    );
  };

  const candidates = shuffled(pool, random).map((question) => ({ question, base: baseCost(question) }));
  const drawn: Question[] = [];
  while (drawn.length < count && candidates.length > 0) {
    const costs = candidates.map(({ question, base }) =>
      drawn.reduce(
        (cost, other) =>
          cost +
          (other.subject.id === question.subject.id ? COST_SAME_SUBJECT : 0) +
          (other.kind === question.kind ? COST_SAME_KIND : 0) +
          (other.theme.id === question.theme.id ? COST_SAME_THEME : 0),
        base,
      ),
    );
    const [picked] = candidates.splice(costs.indexOf(Math.min(...costs)), 1);
    drawn.push(picked!.question);
  }
  return drawn.sort((left, right) => left.difficulty - right.difficulty);
}
