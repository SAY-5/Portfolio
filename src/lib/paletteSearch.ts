// Ranking for the command palette. No runtime imports, so tests can load it alone.

export type PaletteProject = {
  name: string;
  title: string;
  tagline: string;
  category: string;
  language: string;
  stack: readonly string[];
};

// Lower is better; -1 means no match. Title matches beat repository-name
// matches, which beat matches in the tagline, language, category or stack.
export function paletteScore(project: PaletteProject, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 0;
  const title = project.title.toLowerCase();
  const name = project.name.toLowerCase();
  if (title === q || name === q) return 0;
  if (title.startsWith(q)) return 1;
  if (title.split(/\s+/).some((word) => word.startsWith(q))) return 2;
  if (name.startsWith(q)) return 3;
  if (title.includes(q)) return 4;
  if (name.includes(q)) return 5;
  const rest = [project.tagline, project.language, project.category, ...project.stack]
    .join(' ')
    .toLowerCase();
  return rest.includes(q) ? 6 : -1;
}

export function searchPalette<T extends PaletteProject>(
  list: readonly T[],
  query: string,
  limit = 40,
): T[] {
  const scored: Array<{ item: T; score: number; order: number }> = [];
  list.forEach((item, order) => {
    const score = paletteScore(item, query);
    if (score >= 0) scored.push({ item, score, order });
  });
  scored.sort((a, b) => a.score - b.score || a.order - b.order);
  return scored.slice(0, Math.max(0, limit)).map((s) => s.item);
}
