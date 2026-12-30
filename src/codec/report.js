import { VERSION } from '../version.js';

// The one report format, for the UI download and the command line.
export function buildReport(search, extra = {}) {
  const { result, ...winner } = search.best;
  return {
    generatedAt: new Date().toISOString(),
    version: VERSION,
    ...extra,
    budget: search.budget,
    reserve: search.reserve,
    effectiveBudget: search.effectiveBudget,
    winner: { ...winner, payload: result.payload },
    frontier: search.frontier
  };
}
