import { nanoid } from 'nanoid'
import { getDefaultArticle, getDefaultDict } from '../types/func'
import { DictType } from '../types/enum'
import type { Article } from '../types/types'

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}

function fields(value: unknown, keys: string[], where: string): asserts value is Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value), where + ' 应为 JSON 对象')
  for (const key of Object.keys(value)) check(keys.includes(key), where + ' 有未知字段 ' + key)
}

function line(value: unknown, where: string, limit = 2000) {
  check(typeof value === 'string' && value.trim() && !/[\r\n\0]/.test(value) && value.trim().length <= limit,
    where + ' 必须为非空单行文本，最多 ' + limit + ' 个字符')
  return value.trim()
}

async function duration(file: File) {
  const header = new Uint8Array(await file.slice(0, 3).arrayBuffer())
  const error = file.name + ' 无法识别为可播放的 MP3'
  check((header[0] === 255 && (header[1] & 224) === 224) ||
    (header[0] === 73 && header[1] === 68 && header[2] === 51), error)
  const url = URL.createObjectURL(file)
  const audio = new Audio()
  try {
    return await new Promise<number>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(file.name + ' 读取超时')), 15000)
      audio.onloadedmetadata = () => {
        clearTimeout(timeout)
        if (Number.isFinite(audio.duration) && audio.duration > 0) resolve(audio.duration)
        else reject(new Error(error))
      }
      audio.onerror = () => {
        clearTimeout(timeout)
        reject(new Error(error))
      }
      audio.preload = 'metadata'
      audio.src = url
    })
  } finally {
    audio.removeAttribute('src')
    audio.load()
    URL.revokeObjectURL(url)
  }
}

// 只读取选中的本地文件，教材内容不允许指定远程地址或内部存储标识。
export async function validateArticleBook(files: File[]) {
  const audio = new Map<string, File>()
  const manifests = files.filter(file => file.name === 'book.json')
  check(manifests.length === 1, '请选择一本教材，文件夹中应有一个 book.json')
  const manifest = manifests[0]
  check(manifest.size <= 16 * 1024 * 1024, 'book.json 不能超过 16 MB')
  for (const file of files) {
    if (!/\.mp3$/i.test(file.name)) continue
    check(!audio.has(file.name), '录音文件重名：' + file.name)
    audio.set(file.name, file)
  }
  let data: unknown
  try {
    data = JSON.parse(await manifest.text())
  } catch {
    throw new Error('book.json 解析失败，请检查 UTF-8 编码、引号和逗号')
  }
  fields(data, ['version', 'name', 'lessons'], '教材')
  check(data.version === 1, '仅支持 version 为数字 1 的教材')
  const name = line(data.name, '书名 name', 20)
  check(Array.isArray(data.lessons) && data.lessons.length, 'lessons 至少需要一课')
  const ids = new Set<number>()
  const articles: Article[] = []
  const recordings: { id: string; file: Blob }[] = []
  let sentenceCount = 0
  for (const [index, lesson] of data.lessons.entries()) {
    fields(lesson, ['number', 'title', 'titleZh', 'us', 'uk', 'sentences'], '目录第 ' + (index + 1) + ' 项')
    const num = lesson.number
    check(typeof num === 'number' && Number.isSafeInteger(num) && num > 0, '目录第 ' + (index + 1) + ' 项课号应为正整数')
    const label = '第 ' + num + ' 课'
    check(!ids.has(num), label + ' 课号重复')
    ids.add(num)
    const title = line(lesson.title, label + ' title', 200)
    const titleTranslate = lesson.titleZh === undefined ? '' : line(lesson.titleZh, label + ' titleZh', 200)
    check(Array.isArray(lesson.sentences) && lesson.sentences.length, label + ' 缺少 sentences')
    const en: string[] = []
    const zh: string[] = []
    const times: Record<'us' | 'uk', number[][]> = { us: [], uk: [] }
    for (const [i, item] of lesson.sentences.entries()) {
      const at = label + ' 第 ' + (i + 1) + ' 句'
      fields(item, ['en', 'zh', 'us', 'uk'], at)
      en.push(line(item.en, at + ' en'))
      zh.push(line(item.zh, at + ' zh'))
      check(/[a-zA-Z0-9]/.test(en[i]), at + ' 缺少可练习的英文或数字')
      for (const accent of ['us', 'uk'] as const) {
        const range = item[accent]
        if (lesson[accent] === undefined && range === undefined) continue
        const message = at + ' ' + accent
        check(lesson[accent] !== undefined, message + ' 有时间轴但缺少录音文件名')
        check(Array.isArray(range) && range.length === 2 && range.every(Number.isFinite) &&
          range[0] >= 0 && range[1] > range[0], message + ' 需要 [开始秒, 结束秒]，结束须晚于开始')
        check(!i || range[0] >= times[accent][i - 1][1], message + ' 与上一句重叠或顺序错误')
        times[accent].push(range)
      }
    }
    const article = getDefaultArticle({
      lessonNumber: num, title, titleTranslate, text: en.join('\n\n'), textTranslate: zh.join('\n\n'),
    })
    for (const accent of ['us', 'uk'] as const) {
      if (!times[accent].length) continue
      const filename = line(lesson[accent], label + ' ' + accent, 255)
      const file = audio.get(filename)
      check(file, label + ' 缺少录音或重复引用：' + filename)
      audio.delete(filename)
      const seconds = await duration(file)
      const end = times[accent].at(-1)![1]
      check(end <= seconds + 0.05, label + ' ' + filename + ' 时间轴结束于 ' + end + ' 秒，超过音频时长 ' + seconds.toFixed(2) + ' 秒')
      const id = nanoid()
      recordings.push({ id, file })
      const track = { audioSrc: '', audioFileId: id, lrcPosition: times[accent] }
      if (article.audioFileId) article.ukAudio = track
      else Object.assign(article, track)
    }
    articles.push(article)
    sentenceCount += en.length
  }
  check(!audio.size, '存在未引用的 MP3：' + [...audio.keys()].slice(0, 3).join('、'))
  articles.sort((a, b) => a.lessonNumber! - b.lessonNumber!)
  const book = getDefaultDict({
    id: 'custom-dict-' + nanoid(), name, custom: true, type: DictType.article,
    translateLanguage: 'zh-CN', articles, length: articles.length,
  })
  return { book, recordings, sentenceCount }
}
