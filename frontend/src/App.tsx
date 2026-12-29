import { requestIdForMemory } from './requestId'
import { LanguageProvider, LanguageSwitch, useLanguage } from './Language'
import {
  Check,
  Clock3,
  Heart,
  Leaf,
  Loader2,
  MapPinHouse,
  MoonStar,
  RefreshCw,
  Sparkles,
  Wand2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'

import { request, createRecord, listRecords, recommendActivity, helpWriteNote, updateMemory, createManualMemory, deleteMemory } from './api'
import type { ActivityCard, ActivityContext, ActivityRecord } from './types'

type Locale = 'zh' | 'en'
type Stage = 'home' | 'activity' | 'doing' | 'reflect' | 'memory'
type DurationKey = '5' | '10' | '15'
type LocationKey = 'home' | 'go' | 'outdoors'
type MaterialsKey = 'none' | 'paper' | 'nearby'
type ChildStateKey = 'calm' | 'energy' | 'quiet' | 'moody'
type MoodKey = 'amazing' | 'happy' | 'calm' | 'silly' | 'tiring'

type UiContext = {
  duration: DurationKey
  location: LocationKey
  materials: MaterialsKey
  childState: ChildStateKey
}

const DEFAULT_CONTEXT: UiContext = {
  duration: '5',
  location: 'home',
  materials: 'none',
  childState: 'calm',
}

const durationLabels: Record<Locale, Record<DurationKey, string>> = {
  zh: { '5': '5 分钟', '10': '10 分钟', '15': '15 分钟' },
  en: { '5': '5 min', '10': '10 min', '15': '15 min' },
}

const locationLabels: Record<Locale, Record<LocationKey, string>> = {
  zh: { home: '家里', go: '路上', outdoors: '户外' },
  en: { home: 'At home', go: 'On the go', outdoors: 'Outdoors' },
}

const materialLabels: Record<Locale, Record<MaterialsKey, string>> = {
  zh: { none: '不用材料', paper: '纸笔即可', nearby: '手边材料' },
  en: { none: 'No materials', paper: 'Paper + pen', nearby: 'Anything nearby' },
}

const childStateLabels: Record<Locale, Record<ChildStateKey, string>> = {
  zh: { calm: '随便推荐', energy: '精力旺盛', quiet: '想安静些', moody: '情绪一般' },
  en: { calm: 'Calm mode', energy: 'Full energy', quiet: 'Need quiet', moody: 'Moody' },
}

const moodLabels: Record<Locale, Record<MoodKey, string>> = {
  zh: { amazing: '超棒', happy: '开心', calm: '平静', silly: '好笑', tiring: '有点累' },
  en: { amazing: 'Amazing', happy: 'Happy', calm: 'Calm', silly: 'Silly', tiring: 'Tiring' },
}

const moodKeys: MoodKey[] = ['amazing', 'happy', 'calm', 'silly', 'tiring']
const durationKeys: DurationKey[] = ['5', '10', '15']
const locationKeys: LocationKey[] = ['home', 'go', 'outdoors']
const materialKeys: MaterialsKey[] = ['none', 'paper', 'nearby']
const childStateKeys: ChildStateKey[] = ['calm', 'energy', 'quiet', 'moody']

const sampleActivities: Record<Locale, ActivityCard> = {
  zh: {
    title: '影子模仿',
    tags: ['5 分钟', '家里', '不用材料'],
    intro: '关一盏灯也能开玩。一个人做动作，另一个人马上学，笑声会来得很快。',
    steps: ['打开一盏灯，找一面空白的墙。', '一个人先做影子动作，另一个人跟着模仿。', '交换角色，看谁做出的影子最有趣。'],
    question: '今天你们模仿出来的影子，最像哪种小动物？',
    record_prompt: '刚才哪一瞬间最让孩子笑出来？',
    sprite_tip: '我先帮你挑一张，简单一点，马上就能开始。',
  },
  en: {
    title: 'Shadow Mimic',
    tags: ['5 min', 'At home', 'No materials'],
    intro: 'Turn one lamp into a tiny stage. One person leads, the other copies, and the room fills with giggles.',
    steps: [
      'Turn on a lamp and face a blank wall.',
      'One person makes a shadow shape and the other copies it.',
      'Swap roles and laugh at the silliest shadow.',
    ],
    question: 'What funny creature can your family make together today?',
    record_prompt: 'What tiny moment made your child laugh the most?',
    sprite_tip: 'Here is a playful one. Easy to start, easy to enjoy.',
  },
}

const PLAY_SPRITE_SRC = '/sprites/play-sprite.png'
const REFLECT_SPRITE_SRC = '/sprites/reflect-sprite.png'
import { AccountGate } from './AccountGate'

const localeCopy = {
  zh: {
    eyebrow: '亲子活动 × 温柔记录',
    heroTitle: '先玩一会，再把这一刻记下来。',
    heroSubtitle: '万物小精灵会先帮你抽一张活动卡，再把一句话变成值得回看的亲子记忆。',
    switchZh: '中文',
    switchEn: 'English',
    statusReady: '移动端优先',
    statusFlow: '四步流程',
    statusMemory: '自动生成记忆',
    meetSprites: '认识两位精灵',
    playSprite: '玩精灵',
    playSpriteRole: '负责带你开始玩',
    reflectSprite: '忆精灵',
    reflectSpriteRole: '负责把当下记下来',
    mission: '两个精灵，一套轻巧流程：抽卡、开玩、完成、记录。',
    recentMemories: '我的回忆',
    emptyMemories: '完成一次活动后，你们的亲子小记忆会出现在这里。',
    homeTab: '抽卡',
    activityTab: '活动',
    doingTab: '进行中',
    reflectTab: '记录',
    flowTitle: '今天怎么玩？',
    flowTip: '中间是当前操作区，按顺序点下去就能完成一轮。',
    contextTitle: '现在的状态',
    drawCard: '抽一张活动卡',
    drawHelp: '根据材料、地点和状态来挑，时间可灵活调整。',
    activityTitle: '玩精灵挑好了',
    stepTitle: '三步以内，立刻开始',
    questionTitle: '一起想一想',
    start: '开始玩',
    swap: '换一张',
    doingTitle: '玩得真不错',
    doingSubtitle: '不用复杂流程，玩完就可以记录。',
    done: '去记录这一刻',
    reflectTitle: '把这次快乐留住',
    reflectTip: '一句话就够，忆精灵会帮你整理成更完整的回忆。',
    howDidItFeel: '这次感觉怎么样？',
    oneLineNote: '一句话记录',
    helpWrite: 'AI 帮写',
    save: '保存记忆',
    saved: '已保存',
    aiMemoryPreview: 'AI 记忆预览',
    saveHint: '保存后可在“我的回忆”中查看。',
    saveSuccess: '已经保存，这次的小瞬间留住了。',
    tinyActivities: '轻量活动',
    tinyActivitiesText: '不需要准备太多，也能马上开始。',
    familyTime: '陪伴时光',
    familyTimeText: '适合家里、路上或户外的短活动。',
    lastingMemories: '可回看的记忆',
    lastingMemoriesText: '一行笔记，也能变成更完整的纪念。',
    kidFriendly: '对家长友好',
    kidFriendlyText: '流程清楚，操作简单，不会打断陪伴。',
    drawError: '抽卡失败，请稍后再试。',
    saveError: '保存失败，请稍后再试。',
    fallbackMemory: (title: string, prompt: string) => `你和孩子刚一起完成了《${title}》。${prompt}`,
    spriteMission: 'Wanwu Sprites',
  },
  en: {
    eyebrow: 'Tiny Play × Gentle Memory',
    heroTitle: 'Play a little now, keep the moment for later.',
    heroSubtitle: 'Wanwu Sprites helps you draw one simple activity, then turn a one-line note into a keepsake.',
    switchZh: '中文',
    switchEn: 'English',
    statusReady: 'Mobile first',
    statusFlow: '4-step flow',
    statusMemory: 'Memory preview',
    meetSprites: 'Meet the sprites',
    playSprite: 'Play Sprite',
    playSpriteRole: 'Picks what to play next',
    reflectSprite: 'Reflect Sprite',
    reflectSpriteRole: 'Helps you keep the moment',
    mission: 'Two sprites, one light routine: draw, play, finish, remember.',
    recentMemories: 'Recent memories',
    emptyMemories: 'Finish one activity and your family keepsakes will show up here.',
    homeTab: 'Draw',
    activityTab: 'Activity',
    doingTab: 'Finish',
    reflectTab: 'Reflect',
    flowTitle: 'What should we play today?',
    flowTip: 'The middle panel is the live screen. Move step by step to finish one full round.',
    contextTitle: 'Current context',
    drawCard: 'Draw an activity',
    drawHelp: 'Choose based on time, place, and your child’s mood.',
    activityTitle: 'Play Sprite picked one',
    stepTitle: 'Three steps and you are in',
    questionTitle: 'A tiny prompt',
    start: 'Start now',
    swap: 'Swap card',
    doingTitle: 'That went well',
    doingSubtitle: 'No long flow. Once you finish playing, you can save the moment.',
    done: 'Save this moment',
    reflectTitle: 'Keep this tiny memory',
    reflectTip: 'One short line is enough. Reflect Sprite helps shape it into a fuller keepsake.',
    howDidItFeel: 'How did it feel?',
    oneLineNote: 'One-line note',
    helpWrite: 'Start for me',
    save: 'Save memory',
    saved: 'Saved',
    aiMemoryPreview: 'AI memory preview',
    saveHint: 'After saving, it appears in the recent memory list.',
    saveSuccess: 'Saved. This tiny family moment now has a place to return to.',
    tinyActivities: 'Tiny activities',
    tinyActivitiesText: 'Quick to start, light to prepare, easy to repeat.',
    familyTime: 'Family time',
    familyTimeText: 'Made for at home, on the go, or a small outdoor pause.',
    lastingMemories: 'Keepsake moments',
    lastingMemoriesText: 'A short note can still become a meaningful memory.',
    kidFriendly: 'Parent friendly',
    kidFriendlyText: 'Clear flow, simple actions, no heavy setup.',
    drawError: 'Failed to draw a card. Please try again.',
    saveError: 'Failed to save this memory.',
    fallbackMemory: (title: string, prompt: string) => `You and your child just finished "${title}". ${prompt}`,
    spriteMission: 'Wanwu Sprites',
  },
}

const stageKeys: Array<Exclude<Stage, 'memory'>> = ['home', 'activity', 'doing', 'reflect']

export default function App() {
  return <LanguageProvider><AccountGate>{(name, logout) => <Workspace name={name} logout={logout} />}</AccountGate></LanguageProvider>
}

function Workspace({ name, logout }: { name: string | null; logout: () => void }) {
  const { locale, t } = useLanguage()
  const guest = name === null
  const [quota, setQuota] = useState<{ daily: number; monthly: number } | null>(null)
  const exhausted = quota?.monthly === 0 || quota?.daily === 0
  const signIn = t('登录 / 注册', 'Sign in / Register')

  async function refreshQuota() {
    try {
      setQuota(await request<{ daily: number; monthly: number }>('/api/activity/quota'))
    } catch {
      setQuota(null)
    }
  }
  const [seenKeys, setSeenKeys] = useState<string[]>([])
  const [requestId, setRequestId] = useState(() => requestIdForMemory())
  const saving = useRef(false)
  const drawing = useRef(false)
  const helping = useRef(false)
  const draftVersion = useRef(0)
  const [helpingNote, setHelpingNote] = useState(false)
  const [noteFeedback, setNoteFeedback] = useState('')
  const [stage, setStage] = useState<Stage>('home')
  const [openPanel, setOpenPanel] = useState<'about' | 'memories' | null>(null)
  const [openUserMenu, setOpenUserMenu] = useState(false)
  const [context, setContext] = useState<UiContext>(DEFAULT_CONTEXT)
  const [activity, setActivity] = useState<ActivityCard | null>(null)
  const [records, setRecords] = useState<ActivityRecord[]>([])
  const [mood, setMood] = useState<MoodKey>('happy')
  const [note, setNote] = useState('')
  const [lastRecord, setLastRecord] = useState<ActivityRecord | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const copy = guest ? {
    ...localeCopy[locale],
    reflectTab: t('完成', 'Finish'),
    done: t('玩好啦', 'Done playing'),
    flowTip: t('成功抽卡或换卡各计 1 次。游客活动不会保存。', 'Each successful draw or swap counts once. Guest play is unsaved.'),
  } : localeCopy[locale]

  const activeActivity = activity ?? sampleActivities[locale]
  const activeStage: Exclude<Stage, 'memory'> = stage === 'memory' ? 'reflect' : stage
  const activeStageIndex = stageKeys.indexOf(activeStage) + 1
  const memoryPreview = lastRecord?.ai_memory || (note.trim() ? copy.fallbackMemory(activeActivity.title, note.trim()) : t('保存后会根据活动和所选心情留下记录，也可以补充一句话。', 'Save with the activity and mood, or add a note.'))

  useEffect(() => {
    if (!guest) {
      void refreshRecords()
      return
    }
    void refreshQuota()
    window.addEventListener('focus', refreshQuota)
    return () => window.removeEventListener('focus', refreshQuota)
  }, [guest])

  useEffect(() => {
    if (!exhausted) return
    const timer = window.setInterval(refreshQuota, 60000)
    return () => window.clearInterval(timer)
  }, [exhausted])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1040px)')

    function handleViewportChange(event: MediaQueryListEvent | MediaQueryList) {
      if (event.matches) {
        setOpenPanel(null)
      }
    }

    handleViewportChange(mediaQuery)

    const listener = (event: MediaQueryListEvent) => handleViewportChange(event)
    mediaQuery.addEventListener('change', listener)
    return () => mediaQuery.removeEventListener('change', listener)
  }, [])

  useEffect(() => {
    function handleWindowClick() {
      setOpenUserMenu(false)
    }

    window.addEventListener('click', handleWindowClick)
    return () => window.removeEventListener('click', handleWindowClick)
  }, [])

  async function refreshRecords() {
    try {
      const result = await listRecords()
      setRecords(result)
    } catch {
      setError(t('回忆加载失败，请刷新重试。', 'Could not load memories. Refresh to retry.'))
    }
  }

  function buildApiContext(currentContext: UiContext): ActivityContext {
    return {
      duration: durationLabels['zh'][currentContext.duration],
      location: locationLabels['zh'][currentContext.location],
      materials: materialLabels['zh'][currentContext.materials],
      child_state: childStateLabels['zh'][currentContext.childState],
      child_age: null,
    }
  }

  async function drawCard(nextContext = context, seen = seenKeys, creative = false) {
    if (exhausted || drawing.current || saving.current || helping.current) return
    drawing.current = true
    setLoading(true)
    setError('')
    try {
      const result = await recommendActivity({ ...buildApiContext(nextContext), seen_keys: seen }, creative)
      draftVersion.current += 1
      setNoteFeedback("")
      setActivity(result)
      setSeenKeys([...seen, result.key!])
      setNote("")
      setMood("happy")
      setLastRecord(null)
      setRequestId(requestIdForMemory())
      setStage('activity')
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.drawError)
    } finally {
      if (guest) void refreshQuota()
      drawing.current = false
      setLoading(false)
    }
  }

  function updateContext<K extends keyof UiContext>(key: K, value: UiContext[K]) {
    if (drawing.current || saving.current) return
    draftVersion.current += 1
    setNoteFeedback("")
    setSeenKeys([])
    setError("")
    setActivity(null)
    setLastRecord(null)
    setNote("")
    setContext((current) => ({ ...current, [key]: value }))
  }

  async function saveReflection() {
    if (!activity || saving.current || helping.current || lastRecord) return
    saving.current = true
    setLoading(true)
    setError('')
    try {
      const record = await createRecord({
        activity,
        request_id: requestId,
        mood: moodLabels[locale][mood],
        one_line_note: note.trim(),
      })
      setLastRecord(record)
      setNoteFeedback('')
      setStage('memory')
      await refreshRecords()
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.saveError)
    } finally {
      saving.current = false
      setLoading(false)
    }
  }

  async function removeMemory(recordId: number) {
    await deleteMemory(recordId)
    setRecords((current) => current.filter((record) => record.id !== recordId))
    if (lastRecord?.id === recordId) {
      setLastRecord(null)
      setActivity(null)
      setNote('')
      setNoteFeedback('')
      setStage('home')
    }
  }

  async function addMemory(payload: { request_id: string; title: string; memory: string }) {
    const record = await createManualMemory(payload)
    setRecords((current) => [record, ...current.filter((item) => item.id !== record.id)])
  }

  async function saveMemoryEdit(recordId: number, text: string) {
    const record = await updateMemory(recordId, text)
    setRecords((current) => current.map((item) => item.id === record.id ? record : item))
    setLastRecord((current) => current?.id === record.id ? record : current)
  }

  async function fillPrompt() {
    if (!activity || helping.current || saving.current || lastRecord) return
    if (!note.trim()) {
      setNoteFeedback(activity.record_prompt)
      document.getElementById('note')?.focus()
      document.getElementById('note')?.focus()
      return
    }
    const version = draftVersion.current
    helping.current = true
    setHelpingNote(true)
    setNoteFeedback('')
    try {
      const result = await helpWriteNote({
        activity_title: activity.title,
        record_prompt: activity.record_prompt,
        one_line_note: note.trim(),
      })
      if (draftVersion.current === version) {
        setNote(result.one_line_note)
        setNoteFeedback(t('已帮写，可以修改后再保存。', 'Your draft is ready to edit.'))
      }
    } catch (error) {
      if (draftVersion.current === version) {
        setNoteFeedback(error instanceof Error ? error.message : t('帮写失败，请稍后重试。', 'Could not draft a note. Try again.'))
      }
    } finally {
      helping.current = false
      setHelpingNote(false)
    }
  }

  return (
    <main className="app-shell">
      <div className="page-glow page-glow-left" aria-hidden="true" />
      <div className="page-glow page-glow-right" aria-hidden="true" />

      <section className="topbar-shell">
        <div className="topbar-main">
          <div className="topbar-brand">
            <div className="brand-lockup compact">
              <span className="brand-mark">Wanwu</span>
              <span className="brand-spark">Sprites</span>
            </div>
            <p className="topbar-tagline">{copy.heroTitle}</p>
          </div>

          <LanguageSwitch />
          {guest ? <button className="user-menu-trigger" onClick={logout}>{signIn}</button> :
          <div className="user-menu-wrap" onClick={(event) => event.stopPropagation()}>
            <button className="user-menu-trigger" onClick={() => setOpenUserMenu((current) => !current)}>
              <span className="user-avatar">{name.slice(0, 1).toUpperCase()}</span>
              <span className="user-name">{name}</span>
            </button>

            {openUserMenu && (
              <div className="user-menu-dropdown">
                <button className="user-menu-item danger" onClick={logout}>
                  {t('退出登录', 'Sign out')}
                </button>
              </div>
            )}
          </div>}
        </div>

        <div className="topbar-subnav">
          <button className="about-trigger" onClick={() => setOpenPanel('about')}>
            {t('先了解一下', 'About')}
          </button>
          {guest ? <small role="status">{quota
            ? t(`本网络游客剩余 · 今日 ${quota.daily} 次 · 本月 ${quota.monthly} 次`, `Guest draws left on this IP · ${quota.daily} today · ${quota.monthly} this month`)
            : t('游客试玩 · 同一网络共享额度', 'Guest · Shared IP quota')}</small> :
          <button className="memory-trigger" onClick={() => setOpenPanel('memories')}>
            <ReflectSprite size="small" />
            <span>{copy.recentMemories}</span>
          </button>}
        </div>
      </section>

      {exhausted ? <div className="error-banner" role="status">
        {quota?.monthly === 0 ? t('本月次数已用完，下月 1 日恢复。', 'Monthly limit reached. Resets next month.') :
          t('今日次数已用完，北京时间明天零点恢复。', 'Daily limit reached. Resets at midnight Beijing time.')}
        <button onClick={logout}>{signIn}</button>
      </div> : error && <div className="error-banner" role="alert">{error}
        {error.includes('都看过了') && <button onClick={() => drawCard(context, [])}>{t('重新看看', 'Review cards')}</button>}
        <button onClick={() => { setError(''); setStage('home') }}>{t('调整条件', 'Change filters')}</button>
      </div>}

      <section className="app-grid single-column">
        <div className="flow-panel">
          <div className="flow-head">
            <div>
              <h2>{copy.flowTitle}</h2>
              <p>{copy.flowTip}</p>
            </div>
            <div className="step-indicator">
              <span>{activeStageIndex}</span>
              <small>/ 4</small>
            </div>
          </div>

          <nav className="stage-tabs" aria-label="Flow steps">
            <StageTab
              active={activeStage === 'home'}
              number={1}
              label={copy.homeTab}
              onClick={() => setStage('home')}
            />
            <StageTab
              active={activeStage === 'activity'}
              number={2}
              label={copy.activityTab}
              onClick={() => setStage('activity')}
            />
            <StageTab
              active={activeStage === 'doing'}
              number={3}
              label={copy.doingTab}
              onClick={() => setStage('doing')}
            />
            <StageTab
              active={activeStage === 'reflect'}
              number={4}
              label={copy.reflectTab}
              onClick={() => setStage('reflect')}
            />
          </nav>

          <div className="stage-frame">
            {activeStage === 'home' && (
              <HomeStage
                locale={locale}
                copy={copy}
                context={context}
                loading={loading}
                exhausted={exhausted}
                onDraw={() => drawCard()}
                onCreative={() => drawCard(context, seenKeys, true)}
                onContextChange={updateContext}
              />
            )}

            {activeStage === 'activity' && (
              <ActivityStage
                activity={activeActivity}
                copy={copy}
                loading={loading}
                exhausted={exhausted}
                ready={activity !== null}
                onSwap={() => drawCard()}
                onStart={() => setStage('doing')}
              />
            )}

            {activeStage === 'doing' && (
              <DoingStage activity={activeActivity} copy={copy} onDone={() => setStage('reflect')} />
            )}

            {activeStage === 'reflect' && guest && (
              <div className="stage-content">
                <h2>{t('玩好啦！', 'All done!')}</h2>
                <p>{t('本次试玩不会保存。登录后再玩，就能用 AI 帮写并保存回忆。', 'This round is unsaved. Sign in before your next round to draft and save memories.')}</p>
                <button className="primary-button" onClick={logout}>{signIn}</button>
                <button className="secondary-button" onClick={() => setStage('home')}>{t('回到首页', 'Back home')}</button>
              </div>
            )}
            {activeStage === 'reflect' && !guest && (
              <ReflectStage
                locale={locale}
                copy={copy}
                activity={activeActivity}
                mood={mood}
                note={note}
                memoryPreview={memoryPreview}
                onSaveMemory={lastRecord ? (text) => saveMemoryEdit(lastRecord.id, text) : undefined}
                loading={loading || helpingNote}
                helpingNote={helpingNote}
                noteFeedback={noteFeedback}
                saved={lastRecord !== null}
                onMoodChange={setMood}
                onNoteChange={(value) => {
                  draftVersion.current += 1
                  setNote(value)
                  setNoteFeedback('')
                }}
                onFillPrompt={fillPrompt}
                onSave={lastRecord ? () => {
                  draftVersion.current += 1
                  setNoteFeedback('')
                  setActivity(null)
                  setLastRecord(null)
                  setNote('')
                  setMood('happy')
                  setStage('home')
                } : saveReflection}
              />
            )}
          </div>
        </div>
      </section>

      {openPanel && (
        <div className="drawer-backdrop" onClick={() => setOpenPanel(null)}>
          <div className="mobile-drawer" onClick={(event) => event.stopPropagation()}>
            <div className="drawer-handle" />
            <div className="drawer-head">
              <strong>{openPanel === 'about' ? t('关于 Wanwu Sprites', 'About Wanwu Sprites') : copy.recentMemories}</strong>
              <button className="drawer-close" onClick={() => setOpenPanel(null)}>
                {t('关闭', 'Close')}
              </button>
            </div>

            {openPanel === 'about' ? (
              <section className="about-sheet">
                <div className="about-hero">
                  <div className="about-copy">
                    <span className="eyebrow">{copy.eyebrow}</span>
                    <h2>{copy.heroTitle}</h2>
                    <p>{copy.heroSubtitle}</p>
                    <div className="hero-status">
                      <StatusPill>{copy.statusReady}</StatusPill>
                      <StatusPill>{copy.statusMemory}</StatusPill>
                    </div>
                  </div>
                  <div className="about-art" aria-hidden="true">
                    <div className="hero-burst hero-burst-warm" />
                    <div className="hero-burst hero-burst-cool" />
                    <div className="sprite-note sprite-note-play">
                      <strong>{copy.playSprite}</strong>
                      <p>{copy.playSpriteRole}</p>
                    </div>
                    <div className="sprite-note sprite-note-reflect">
                      <strong>{copy.reflectSprite}</strong>
                      <p>{copy.reflectSpriteRole}</p>
                    </div>
                    <div className="hero-sprite hero-sprite-play">
                      <PlaySprite size="hero" />
                    </div>
                    <div className="hero-sprite hero-sprite-reflect">
                      <ReflectSprite size="hero" />
                    </div>
                  </div>
                </div>

                <section className="value-strip inside-sheet">
                  <FeatureItem icon={<Wand2 size={18} />} title={copy.tinyActivities} text={copy.tinyActivitiesText} />
                  <FeatureItem icon={<Heart size={18} />} title={copy.familyTime} text={copy.familyTimeText} />
                  <FeatureItem icon={<Sparkles size={18} />} title={copy.lastingMemories} text={copy.lastingMemoriesText} />
                  <FeatureItem icon={<Check size={18} />} title={copy.kidFriendly} text={copy.kidFriendlyText} />
                </section>
              </section>
            ) : (
              <section className="info-card memory-card mobile-drawer-card">
                <div className="card-head">
                  <h3>{copy.recentMemories}</h3>
                </div>

                <ManualMemoryForm onSave={addMemory} />
                {records.length === 0 ? (
                  <p className="empty-state">{copy.emptyMemories}</p>
                ) : (
                  <div className="memory-list">
                    {records.map((record) => (
                      <article key={record.id} className="memory-item">
                        <div className="memory-item-head">
                          <strong>{record.activity_title}</strong>
                          <span>{formatRecordTime(record.created_at, locale)}</span>
                        </div>
                        {record.activity_steps.length > 0 && <details>
                          <summary>{t('查看活动与原话', 'Activity and original note')}</summary>
                          <ol>{record.activity_steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
                          <p>{record.mood} · {record.one_line_note || t('未写笔记', 'No note')}</p>
                        </details>}
                        <MemoryEditor memory={record.ai_memory} onSave={(text) => saveMemoryEdit(record.id, text)} />
                        <DeleteMemoryButton onDelete={() => removeMemory(record.id)} />
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      )}
    </main>
  )
}

function HomeStage({
  exhausted,
  locale,
  copy,
  context,
  loading,
  onDraw,
  onCreative,
  onContextChange,
}: {
  locale: Locale
  copy: (typeof localeCopy)[Locale]
  context: UiContext
  loading: boolean
  onDraw: () => void
  exhausted: boolean
  onCreative: () => void
  onContextChange: <K extends keyof UiContext>(key: K, value: UiContext[K]) => void
}) {
  const { t } = useLanguage()
  return (
    <div className="stage-content home-stage">
      <div className="stage-banner warm">
        <div className="stage-banner-copy">
          <span className="stage-kicker">{copy.homeTab}</span>
          <h3>{copy.contextTitle}</h3>
          <p>{copy.drawHelp}</p>
        </div>
        <PlaySprite size="large" />
      </div>

      <div className="filter-stack">
        <FilterGroup
          icon={<Clock3 size={15} />}
          label={locale === 'zh' ? '大约时长' : 'Approximate time'}
          value={context.duration}
          options={durationKeys.map((key) => ({ key, label: durationLabels[locale][key] }))}
          onChange={(value) => onContextChange('duration', value)}
        />
        <FilterGroup
          icon={<MapPinHouse size={15} />}
          label={locale === 'zh' ? '地点' : 'Place'}
          value={context.location}
          options={locationKeys.map((key) => ({ key, label: locationLabels[locale][key] }))}
          onChange={(value) => onContextChange('location', value)}
        />
        <FilterGroup
          icon={<Leaf size={15} />}
          label={locale === 'zh' ? '材料' : 'Materials'}
          value={context.materials}
          options={materialKeys.map((key) => ({ key, label: materialLabels[locale][key] }))}
          onChange={(value) => onContextChange('materials', value)}
        />
        <FilterGroup
          icon={<MoonStar size={15} />}
          label={locale === 'zh' ? '状态' : 'Mood'}
          value={context.childState}
          options={childStateKeys.map((key) => ({ key, label: childStateLabels[locale][key] }))}
          onChange={(value) => onContextChange('childState', value)}
        />
      </div>

      <button className="primary-button" onClick={onDraw} disabled={loading || exhausted}>
        {loading ? <Loader2 className="spin" size={18} /> : <Wand2 size={18} />}
        {copy.drawCard}
      </button>
      <button className="secondary-button" onClick={onCreative} disabled={loading || exhausted}>
        <Sparkles size={16} /> {t('试试 AI 新玩法', 'Try an AI activity')}
      </button>
    </div>
  )
}

function ActivityStage({
  exhausted,
  activity,
  copy,
  loading,
  ready,
  onSwap,
  onStart,
}: {
  activity: ActivityCard
  copy: (typeof localeCopy)[Locale]
  loading: boolean
  ready: boolean
  onSwap: () => void
  exhausted: boolean
  onStart: () => void
}) {
  return (
    <div className="stage-content">
      <div className="stage-banner warm compact">
        <div className="stage-banner-copy">
          <span className="stage-kicker">{copy.activityTab}</span>
          <h3>{copy.activityTitle}</h3>
          <p>{activity.sprite_tip}</p>
        </div>
        <PlaySprite size="medium" />
      </div>

      <section className="content-card">
        <h3>{activity.title}</h3>
        <p className="content-intro">{activity.intro}</p>

        <div className="tag-row">
          {activity.tags.slice(0, 3).map((tag) => (
            <span className="tag-pill" key={tag}>
              {tag}
            </span>
          ))}
        </div>
      </section>

      <ActivityInstructions activity={activity} title={copy.stepTitle} />

      <section className="content-card soft-card">
        <div className="question-row">
          <Sparkles size={16} />
          <div>
            <span className="stage-kicker">{copy.questionTitle}</span>
            <p>{activity.question}</p>
          </div>
        </div>
      </section>

      <div className="button-row">
        <button className="primary-button" onClick={onStart} disabled={!ready}>
          {copy.start}
        </button>
        <button className="secondary-button" onClick={onSwap} disabled={loading || exhausted}>
          {loading ? <Loader2 className="spin" size={16} /> : <RefreshCw size={16} />}
          {copy.swap}
        </button>
      </div>
    </div>
  )
}

function ActivityInstructions({ activity, title }: { activity: ActivityCard; title: string }) {
  const { t } = useLanguage()
  return (
    <section className="content-card instructions-card">
      <div className="instructions-layout">
        <div className="instructions-steps">
          <h4 className="stage-kicker">{title}</h4>
          <div className="step-list">
            {activity.steps.slice(0, 3).map((step, index) => (
              <div className="step-item" key={step}>
                <span>{index + 1}</span>
                <p>{step}</p>
              </div>
            ))}
          </div>
        </div>
        {activity.example && (
          <aside className="activity-example" aria-label={t('玩法举例', 'Example')}>
            <h4>{t('比如这样玩', 'Try this')}</h4>
            <p>{activity.example}</p>
          </aside>
        )}
      </div>
    </section>
  )
}

function DoingStage({
  activity,
  copy,
  onDone,
}: {
  activity: ActivityCard
  copy: (typeof localeCopy)[Locale]
  onDone: () => void
}) {
  return (
    <div className="stage-content">
      <div className="stage-banner celebration">
        <div className="celebration-sprites" aria-hidden="true">
          <PlaySprite size="medium" />
          <ReflectSprite size="small" />
        </div>
        <div className="stage-banner-copy">
          <span className="stage-kicker">{copy.doingTab}</span>
          <h3>{copy.doingTitle}</h3>
          <p>{copy.doingSubtitle}</p>
        </div>
      </div>

      <ActivityInstructions activity={activity} title={copy.stepTitle} />

      <button className="primary-button" onClick={onDone}>
        <Check size={18} />
        {copy.done}
      </button>
    </div>
  )
}

function ReflectStage({
  locale,
  copy,
  activity,
  mood,
  note,
  memoryPreview,
  onSaveMemory,
  loading,
  saved,
  onMoodChange,
  onNoteChange,
  onFillPrompt,
  onSave,
  helpingNote,
  noteFeedback,
}: {
  locale: Locale
  copy: (typeof localeCopy)[Locale]
  activity: ActivityCard
  mood: MoodKey
  note: string
  memoryPreview: string
  onSaveMemory?: (text: string) => Promise<void>
  loading: boolean
  saved: boolean
  onMoodChange: (mood: MoodKey) => void
  onNoteChange: (note: string) => void
  helpingNote: boolean
  noteFeedback: string
  onFillPrompt: () => void
  onSave: () => void
}) {
  const { t } = useLanguage()
  return (
    <div className="stage-content">
      <div className="stage-banner cool compact">
        <div className="stage-banner-copy">
          <span className="stage-kicker">{copy.reflectTab}</span>
          <h3>{copy.reflectTitle}</h3>
          <p>{copy.reflectTip}</p>
        </div>
        <ReflectSprite size="medium" />
      </div>

      {saved && (
        <div className="success-banner">
          <Check size={16} />
          <span>{copy.saveSuccess}</span>
        </div>
      )}

      <section className="content-card">
        <label className="form-label">{copy.howDidItFeel}</label>
        <div className="mood-row">
          {moodKeys.map((option) => (
            <button
              key={option}
              className={`mood-pill ${option === mood ? 'active' : ''}`}
              disabled={saved}
              onClick={() => onMoodChange(option)}
            >
              {moodLabels[locale][option]}
            </button>
          ))}
        </div>

        <label className="form-label" htmlFor="note">
          {copy.oneLineNote}
        </label>
        <textarea
          id="note"
          value={note}
          disabled={saved}
          maxLength={80}
          placeholder={activity.record_prompt}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onNoteChange(event.target.value)}
        />
        <div className="input-meta">
          <span>{copy.saveHint}</span>
          <strong>{note.length}/80</strong>
        </div>
      </section>

      <section className="content-card preview-card">
        <div className="preview-head">
          <Sparkles size={14} />
          <span>{saved ? t('已保存的记忆', 'Saved memory') : t('记录预览', 'Preview')}</span>
        </div>
        {onSaveMemory
          ? <MemoryEditor memory={memoryPreview} onSave={onSaveMemory} />
          : <p>{memoryPreview}</p>}
      </section>

      {noteFeedback && <p role="status">{noteFeedback}</p>}
      <div className="button-row">
        <button className="secondary-button cool" onClick={onFillPrompt} disabled={saved || loading}>
          {helpingNote ? t('正在帮写…', 'Writing…') : note.trim() ? t('AI 帮写', 'Polish with AI') : t('帮我起个头', 'Give me a prompt')}
        </button>
        <button className="primary-button cool" onClick={onSave} disabled={loading}>
          {loading ? <Loader2 className="spin" size={16} /> : <Heart size={16} />}
          {saved ? t('再玩一次', 'Play again') : copy.save}
        </button>
      </div>
    </div>
  )
}

function ManualMemoryForm({ onSave }: {
  onSave: (payload: { request_id: string; title: string; memory: string }) => Promise<void>
}) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [memory, setMemory] = useState('')
  const [requestId, setRequestId] = useState(() => requestIdForMemory())
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const submitting = useRef(false)

  async function save() {
    if (submitting.current || !title.trim() || !memory.trim()) return
    submitting.current = true
    setBusy(true)
    setFeedback('')
    try {
      await onSave({ request_id: requestId, title: title.trim(), memory: memory.trim() })
      setOpen(false)
      setTitle('')
      setMemory('')
      setRequestId(requestIdForMemory())
      setFeedback(t('回忆已添加。', 'Memory added.'))
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : t('保存失败，请重试。', 'Could not save. Try again.'))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <div className="content-card">
      {open ? (
        <>
          <label className="form-label" htmlFor="memory-title">{t('标题', 'Title')}</label>
          <input id="memory-title" value={title} maxLength={120} disabled={busy}
            onChange={(event) => setTitle(event.target.value)} />
          <label className="form-label" htmlFor="manual-memory">{t('回忆内容', 'Memory')}</label>
          <textarea id="manual-memory" value={memory} rows={4} maxLength={1000} disabled={busy}
            onChange={(event) => setMemory(event.target.value)} />
          <p>{t('时间将记录为保存时刻。', 'Dated when saved.')}</p>
          <div className="button-row">
            <button className="primary-button cool" disabled={busy || !title.trim() || !memory.trim()} onClick={save}>
              {busy ? t('正在保存…', 'Saving…') : t('添加回忆', 'Add memory')}
            </button>
            <button className="secondary-button" disabled={busy} onClick={() => { setOpen(false); setFeedback('') }}>{t('取消', 'Cancel')}</button>
          </div>
        </>
      ) : (
        <button className="secondary-button cool" onClick={() => { setOpen(true); setFeedback('') }}>{t('新增回忆', 'New memory')}</button>
      )}
      {feedback && <p role="status">{feedback}</p>}
    </div>
  )
}

function DeleteMemoryButton({ onDelete }: { onDelete: () => Promise<void> }) {
  const { t } = useLanguage()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const deleting = useRef(false)

  async function remove() {
    if (deleting.current) return
    deleting.current = true
    setBusy(true)
    setError('')
    try {
      await onDelete()
    } catch (error) {
      setError(error instanceof Error ? error.message : t('删除失败，请重试。', 'Could not delete. Try again.'))
    } finally {
      deleting.current = false
      setBusy(false)
    }
  }

  return (
    <div>
      {confirming ? (
        <>
          <p>{t('确定删除这条回忆？删除后无法恢复。', 'Delete this memory permanently?')}</p>
          <div className="button-row">
            <button className="secondary-button" disabled={busy} onClick={remove}>{busy ? t('正在删除…', 'Deleting…') : t('确认删除', 'Confirm deletion')}</button>
            <button className="secondary-button" disabled={busy} onClick={() => { setConfirming(false); setError('') }}>{t('取消', 'Cancel')}</button>
          </div>
        </>
      ) : <button className="secondary-button" onClick={() => setConfirming(true)}>{t('删除', 'Delete')}</button>}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

function MemoryEditor({ memory, onSave }: {
  memory: string
  onSave: (text: string) => Promise<void>
}) {
  const { t } = useLanguage()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(memory)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState('')
  const savingRef = useRef(false)

  async function save() {
    if (!draft.trim() || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setFeedback('')
    try {
      await onSave(draft.trim())
      setEditing(false)
      setFeedback(t('修改已保存。', 'Changes saved.'))
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : t('保存失败，请重试。', 'Could not save. Try again.'))
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <div>
      {editing ? (
        <>
          <textarea
            aria-label={t('编辑记忆', 'Edit memory')}
            value={draft}
            maxLength={1000}
            rows={4}
            disabled={saving}
            onChange={(event) => setDraft(event.target.value)}
          />
          <p>{t('修改后点击保存修改。', 'Save changes when ready.')}</p>
          <div className="button-row">
            <button className="primary-button cool" onClick={save} disabled={saving || !draft.trim()}>
              {saving ? t('正在保存…', 'Saving…') : t('保存修改', 'Save changes')}
            </button>
            <button className="secondary-button" disabled={saving} onClick={() => {
              setEditing(false)
              setFeedback('')
            }}>{t('取消', 'Cancel')}</button>
          </div>
        </>
      ) : (
        <>
          <p>{memory}</p>
          <button className="secondary-button cool" onClick={() => {
            setDraft(memory)
            setFeedback('')
            setEditing(true)
          }}>{t('编辑记忆', 'Edit memory')}</button>
        </>
      )}
      {feedback && <p role="status">{feedback}</p>}
    </div>
  )
}

function StageTab({
  active,
  number,
  label,
  onClick,
}: {
  active: boolean
  number: number
  label: string
  onClick: () => void
}) {
  return (
    <button className={`stage-tab ${active ? 'active' : ''}`} onClick={onClick}>
      <span>{number}</span>
      <strong>{label}</strong>
    </button>
  )
}

function FilterGroup<T extends string>({
  icon,
  label,
  value,
  options,
  onChange,
}: {
  icon: ReactNode
  label: string
  value: T
  options: Array<{ key: T; label: string }>
  onChange: (value: T) => void
}) {
  return (
    <section className="filter-card">
      <div className="filter-head">
        <span className="filter-icon">{icon}</span>
        <strong>{label}</strong>
      </div>
      <div className="chip-row">
        {options.map((option) => (
          <button
            key={option.key}
            className={`choice-chip ${option.key === value ? 'active' : ''}`}
            onClick={() => onChange(option.key)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </section>
  )
}

function SpriteProfile({
  tone,
  title,
  role,
  sprite,
}: {
  tone: 'warm' | 'cool'
  title: string
  role: string
  sprite: ReactNode
}) {
  return (
    <div className={`sprite-profile ${tone}`}>
      <div className="sprite-avatar">{sprite}</div>
      <div className="sprite-copy">
        <strong>{title}</strong>
        <p>{role}</p>
      </div>
    </div>
  )
}

function StatusPill({ children }: { children: ReactNode }) {
  return <span className="status-pill">{children}</span>
}

function FeatureItem({
  icon,
  title,
  text,
}: {
  icon: ReactNode
  title: string
  text: string
}) {
  return (
    <div className="feature-item">
      <div className="feature-icon">{icon}</div>
      <div>
        <strong>{title}</strong>
        <p>{text}</p>
      </div>
    </div>
  )
}

function PlaySprite({
  size = 'medium',
}: {
  size?: 'small' | 'medium' | 'large' | 'hero'
}) {
  return <img className={`sprite-raster ${size}`} src={PLAY_SPRITE_SRC} alt="Play Sprite" />
}

function ReflectSprite({
  size = 'medium',
}: {
  size?: 'small' | 'medium' | 'large' | 'hero'
}) {
  return <img className={`sprite-raster ${size}`} src={REFLECT_SPRITE_SRC} alt="Reflect Sprite" />
}

function formatRecordTime(value: string, locale: Locale): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}
