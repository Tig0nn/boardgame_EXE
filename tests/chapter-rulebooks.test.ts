import test from 'node:test'
import assert from 'node:assert/strict'
import { CHAPTERS } from '../src/data/chapters.ts'
import { CHAPTER_RULEBOOKS, getChapterRulebook } from '../src/data/chapter-rulebooks.ts'

test('every registered chapter has its own non-empty rulebook without exposing seed terminology', () => {
  assert.equal(CHAPTER_RULEBOOKS.length, CHAPTERS.length)
  for (const chapter of CHAPTERS) {
    const book = getChapterRulebook(chapter.id)
    assert.equal(book.chapterId, chapter.id)
    assert.equal(book.chapterNumber, chapter.number)
    assert.ok(book.pages.length >= 4, `${chapter.id} should have at least 4 rulebook pages`)
    for (const page of book.pages) {
      assert.ok(page.title.trim().length > 0)
      assert.ok(page.summary.trim().length > 0)
      assert.ok(page.bullets.length >= 3)
      assert.ok(page.tip.trim().length > 0)
    }
    const serialized = JSON.stringify(book)
    assert.doesNotMatch(serialized.toLowerCase(), /\bseed\b/, `${chapter.id} rulebook must not mention seed`)
  }
})
