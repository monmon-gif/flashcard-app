import { useState } from 'react'
import words from './data/words.json'
import type { Word } from './types'
import './App.css'

type Mode = 'word' | 'description'
type Score = { correct: number; incorrect: number }
type History = Record<number, Score>

const wordList: Word[] = words
const categories = [...new Set(wordList.map(({ category }) => category))]
const legacyHistoryKey = 'flashcard-app.history'
const historyKey = 'flashcard-app.history.v2'
const zeroScore: Score = { correct: 0, incorrect: 0 }

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function loadHistory(): History {
  try {
    const current = localStorage.getItem(historyKey)
    const saved: unknown = JSON.parse(current ?? localStorage.getItem(legacyHistoryKey) ?? '{}')
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}

    const history: History = {}
    for (const { id } of wordList) {
      // The original 95 cards skipped ID 2.
      const savedId = current === null && id >= 2 && id <= 95 ? id + 1 : id
      if (current === null && id > 95) continue
      const score: unknown = (saved as Record<string, unknown>)[savedId]
      if (score && typeof score === 'object' && 'correct' in score && 'incorrect' in score
        && isCount(score.correct) && isCount(score.incorrect)) {
        history[id] = { correct: score.correct, incorrect: score.incorrect }
      }
    }
    return history
  } catch {
    return {}
  }
}

function createSession(category: string, mistakesOnly: boolean, history: History, previousId?: number) {
  const deck = wordList.filter((word) =>
    (!category || word.category === category) && (!mistakesOnly || history[word.id]?.incorrect > 0),
  )

  // 出題対象のコピーをシャッフルし、一巡するまで同じ順番で進める。
  for (let index = deck.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[deck[index], deck[swapIndex]] = [deck[swapIndex], deck[index]]
  }

  // 直前と同じ単語が先頭なら、別の単語と入れ替える。
  if (deck.length > 1 && deck[0].id === previousId) {
    const swapIndex = 1 + Math.floor(Math.random() * (deck.length - 1))
    ;[deck[0], deck[swapIndex]] = [deck[swapIndex], deck[0]]
  }

  return { deck, ...zeroScore, revealed: false }
}

function App() {
  const [history, setHistory] = useState(loadHistory)
  const [storageError, setStorageError] = useState(false)
  const [mode, setMode] = useState<Mode>('word')
  const [category, setCategory] = useState('')
  const [mistakesOnly, setMistakesOnly] = useState(false)
  const [session, setSession] = useState(() => createSession('', false, {}))
  const [lastSeenId, setLastSeenId] = useState<number>()

  const { deck, correct, incorrect, revealed } = session
  const answered = correct + incorrect
  const current = deck[answered]
  const rate = answered ? Math.round((correct / answered) * 100) : 0
  const termFirst = mode === 'word'

  function restart(nextCategory = category, nextMistakesOnly = mistakesOnly, nextHistory = history) {
    const previousId = current?.id ?? lastSeenId
    setLastSeenId(previousId)
    setSession(createSession(nextCategory, nextMistakesOnly, nextHistory, previousId))
  }

  function saveHistory(nextHistory: History) {
    setHistory(nextHistory)
    try {
      localStorage.setItem(historyKey, JSON.stringify(nextHistory))
      setStorageError(false)
    } catch {
      setStorageError(true)
    }
  }

  function grade(result: keyof Score) {
    if (!current || !revealed) return

    const score = history[current.id] ?? zeroScore
    const nextScore = { ...score, [result]: Math.min(score[result] + 1, Number.MAX_SAFE_INTEGER) }
    saveHistory({ ...history, [current.id]: nextScore })
    setLastSeenId(current.id)
    setSession({ ...session, [result]: session[result] + 1, revealed: false })
  }

  function resetHistory() {
    if (!window.confirm('すべての学習履歴をリセットしますか？')) return
    saveHistory({})
    restart(category, mistakesOnly, {})
  }

  return (
    <main className="app">
      <h1>応用情報技術者試験 単語帳</h1>

      <dl className="stats" aria-label="今回の学習成績" aria-live="polite">
        <div><dt>正解数</dt><dd className="correct-text">{correct}</dd></div>
        <div><dt>不正解数</dt><dd className="incorrect-text">{incorrect}</dd></div>
        <div><dt>正答率</dt><dd>{rate}<span>%</span></dd></div>
      </dl>

      <fieldset className="mode">
        <legend>出題モード</legend>
        <div className="mode-options">
          {([
            ['word', '用語 → 説明'],
            ['description', '説明 → 用語'],
          ] as const).map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="mode" checked={mode === value} onChange={() => {
                setMode(value)
                setSession({ ...session, revealed: false })
              }} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="filters">
        <label htmlFor="category">分野</label>
        <select id="category" value={category} onChange={(event) => {
          setCategory(event.target.value)
          restart(event.target.value)
        }}>
          <option value="">全分野</option>
          {categories.map((item) => <option key={item}>{item}</option>)}
        </select>
        <label className="mistakes">
          <input type="checkbox" checked={mistakesOnly} onChange={(event) => {
            setMistakesOnly(event.target.checked)
            restart(category, event.target.checked)
          }} />
          苦手単語のみ
        </label>
      </div>

      <div className="progress">
        <span>{current ? `第 ${answered + 1} 問 / 全 ${deck.length} 問` : `全 ${deck.length} 問`}</span>
        <span>{answered} 問回答済み</span>
        <progress aria-label="回答済みの問題数" value={answered} max={deck.length || 1} />
      </div>

      {current ? (
        <>
          <section className="card" aria-live="polite" aria-atomic="true">
            <p className="card-label">{current.category} · {termFirst ? '用語' : '説明'}</p>
            <h2 className={termFirst ? 'term' : 'description'}>
              {termFirst ? current.word : current.description}
            </h2>
            {revealed && (
              <div className="answer">
                <p className="card-label">正解</p>
                <p>{termFirst ? current.description : current.word}</p>
              </div>
            )}
          </section>
          {revealed ? (
            <div className="grade">
              <button className="correct" type="button" onClick={() => grade('correct')}>○ 正解</button>
              <button className="incorrect" type="button" onClick={() => grade('incorrect')}>× 不正解</button>
            </div>
          ) : (
            <button className="primary" type="button" onClick={() => setSession({ ...session, revealed: true })}>
              答えを見る
            </button>
          )}
        </>
      ) : deck.length > 0 ? (
        <>
          <section className="card" role="status">
            <h2>学習結果</h2>
            <p>全 {answered} 問を回答しました。</p>
            <p>正解 {correct} 問 ・ 不正解 {incorrect} 問 ・ 正答率 {rate}%</p>
          </section>
          <button className="primary" type="button" onClick={() => restart()}>もう一度学習する</button>
        </>
      ) : (
        <section className="card" role="status">
          <h2>出題できる単語がありません</h2>
          <p>{wordList.length === 0 ? '単語データは現在 0 件です。' : 'この分野で過去に間違えた単語はありません。'}</p>
        </section>
      )}

      <footer>
        {storageError && <p role="alert">学習履歴をブラウザに保存できませんでした。</p>}
        <button type="button" className="reset" onClick={resetHistory}>学習履歴をリセット</button>
      </footer>
    </main>
  )
}

export default App
