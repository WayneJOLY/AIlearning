const synonyms = {
  revision: ["reviser", "memoriser"],
  reviser: ["revision", "memoriser"],
  creer: ["creation", "concevoir"],
};

export function normalizeSearch(value) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function oneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  return (
    a.slice(i + Number(a.length >= b.length)) ===
    b.slice(i + Number(b.length >= a.length))
  );
}

function matchTerms(terms, words) {
  return terms.every((term) => {
    if (words.some((word) => word.startsWith(term))) return true;
    if (
      Object.hasOwn(synonyms, term) &&
      synonyms[term].some((synonym) => words.includes(synonym))
    )
      return true;
    return term.length >= 5 && words.some((word) => oneEdit(term, word));
  });
}

export function searchCatalog(items, index) {
  const textById = new Map(
    index.map(({ id, text }) => [id, normalizeSearch(text)]),
  );
  const records = items.map((item) => ({
    item,
    title: normalizeSearch(item.title),
    words: (textById.get(item.id) ?? "").split(" "),
  }));
  const collator = new Intl.Collator("fr", { sensitivity: "base" });
  return function search(value) {
    const query = normalizeSearch(value);
    if (!query) return items;
    const terms = query.split(" ");
    return records
      .map(({ item, title, words }) => {
        let score = 0;
        if (title === query) score = 4;
        else if (title.startsWith(query)) score = 3;
        else if (matchTerms(terms, title.split(" "))) score = 2;
        else if (matchTerms(terms, words)) score = 1;
        return { item, score };
      })
      .filter(({ score }) => score > 0)
      .sort(
        (a, b) =>
          b.score - a.score || collator.compare(a.item.title, b.item.title),
      )
      .map(({ item }) => item);
  };
}
