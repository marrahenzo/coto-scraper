import { config } from '../config.js';
import { getJson } from './http.js';

// Returns [{ id, name, subcategories: [{ id, name }] }] for the real product categories.
export async function fetchCategories() {
  const json = await getJson(config.categoriesUrl);
  return (json.output ?? [])
    .map((entry) => entry.topLevelCategory)
    .filter((top) => top && !config.skipTopCategories.includes(top.displayName))
    .map((top) => ({
      id: top.categoryId,
      name: top.displayName.trim(),
      subcategories: (top.subCategories ?? []).map((sub) => ({
        id: sub.categoryId,
        name: sub.displayName.trim(),
      })),
    }));
}
