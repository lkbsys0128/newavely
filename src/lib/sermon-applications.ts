export type Application = { question: string; en?: string; answer: string };

const marker = /^(?:Q\s*\d+\s*[.:)．]?|\d+\s*[.)．]|[-•])\s*/i;

function prompts(body: string) {
  const lines = body.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length > 100) return [body.trim()];
  if (!lines.some(line => marker.test(line))) return lines;
  const result: string[] = [];
  for (const line of lines) {
    if (marker.test(line) || !result.length) result.push(line.replace(marker, ""));
    else result[result.length - 1] += " " + line;
  }
  return result.filter(Boolean);
}

export function applicationQuestions(body: string, english?: string): Application[] {
  const ko = prompts(body);
  const en = english && english !== body ? prompts(english) : [];
  return ko.map((question, i) => ({
    question, answer: "", ...(ko.length === en.length ? { en: en[i] } : {}),
  }));
}

// Never attach an old answer to a new question just because the positions match.
export function reconcileApplications(current: Application[] | undefined, saved: Application[] = []) {
  if (!current?.length) return saved;
  const remaining = [...saved];
  const matched = current.map(item => {
    const index = remaining.findIndex(old => old.question === item.question);
    if (index < 0) return item;
    const [old] = remaining.splice(index, 1);
    return { ...item, answer: old.answer };
  });
  return [...matched, ...remaining.filter(item => item.answer.trim())];
}
