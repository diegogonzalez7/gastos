import { categories, validFavorite, type Category, type Favorite } from './ledger'

export type { Favorite } from './ledger'
const favoritesKey = 'mi-dinero:favorites'

export const favoriteName = (favorite: Favorite, catalog: Record<string, Category>) => favorite.concept || catalog[favorite.category].name

export function readFavorites(): Favorite[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(favoritesKey) ?? '[]')
    return Array.isArray(data) ? data.filter(item => validFavorite(item, categories)) : []
  } catch { return [] }
}
