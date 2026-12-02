import { createContext, useContext } from 'react'
import { categoryCatalog, defaultCategories } from './ledger'

export const CategoryContext = createContext(categoryCatalog(defaultCategories))
export const useCategories = () => useContext(CategoryContext)
