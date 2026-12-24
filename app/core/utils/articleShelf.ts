import type { BaseState } from '../stores/base'
import type { Dict, DictResource } from '../types/types'
import { DICT_LIST } from '../config/env'
import { withAppBaseURL } from './base-url'

const sampleId = '9260010'
const bookId = '246'
const sampleLessons = [1, 5, 71, 143]

export function currentArticleBookId(id: string) {
  return id === sampleId ? bookId : id
}

// 旧版样板的章节序号与合并后的目录不同，按教材课号恢复位置。
export async function refreshArticleShelf(shelf: BaseState['article']) {
  const builtIn = shelf.bookList.filter(book => !book.custom && !book.system)
  for (const book of shelf.bookList) {
    if (book.custom || book.system) book.length = book.articles.length
  }
  if (!builtIn.length) return
  const response = await fetch(withAppBaseURL(DICT_LIST.ARTICLE.ALL), { cache: 'no-store' })
  if (!response.ok) return
  const catalog: DictResource[] = await response.json()
  const sample = builtIn.find(book => String(book.id) === sampleId)
  const main = builtIn.find(book => String(book.id) === bookId)
  const active = shelf.bookList[shelf.studyIndex]
  const source = catalog.find(book => String(book.id) === bookId)
  if (sample && source) {
    const url = withAppBaseURL(`/dicts/${source.language}/article/${source.url}`)
    const result = await fetch(url, { cache: 'no-store' })
    if (!result.ok) return
    const lessons: Dict['articles'] = await result.json()
    if (!Array.isArray(lessons) || !lessons.length) return
    const target = main ?? sample
    const selected = lessons.findIndex(item => item.lessonNumber === sampleLessons[sample.lastLearnIndex])
    if (!main || active === sample) target.lastLearnIndex = Math.max(0, selected)
    if (main) {
      main.statistics.push(...sample.statistics)
      shelf.bookList.splice(shelf.bookList.indexOf(sample), 1)
    }
    Object.assign(target, source, { articles: lessons, length: lessons.length, complete: false })
    shelf.studyIndex = shelf.bookList.indexOf(active === sample ? target : active)
  }

  for (const book of shelf.bookList) {
    if (book.custom || book.system) continue
    const entry = catalog.find(item => String(item.id) === String(book.id) || item.enName && item.enName === book.enName)
    if (!entry) continue
    if (book.length !== entry.length) book.complete = false
    if (book.articles.length !== entry.length) book.articles = []
    if (book.lastLearnIndex >= entry.length) book.lastLearnIndex = 0
    Object.assign(book, entry)
  }
}

// 样板与原书第 1、5 课复用原书标识，其余两课保留样板标识。
export function matchesLesson(saved: string | undefined, current: string, lessonNumber?: number) {
  if (!saved || saved === current) return true
  if (!lessonNumber || !current.startsWith(`[${bookId},`)) return false
  const index = sampleLessons.indexOf(lessonNumber)
  return index >= 0 && saved === JSON.stringify([Number(sampleId), 926000 + lessonNumber, index])
}
