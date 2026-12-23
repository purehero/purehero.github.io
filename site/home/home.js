(() => {
  'use strict'

  const root = document.documentElement
  const one = selector => document.querySelector(selector)
  const all = selector => [...document.querySelectorAll(selector)]
  const cards = all('.project-grid article')
  const filters = all('[data-filter]')
  const menu = one('#main-nav')
  const toggle = one('#toggle-menu')
  const language = one('#language')
  const field = one('#query')
  const results = one('.results')
  const suggestions = one('#suggestions')
  const labels = {
    navigation: ['주요 메뉴', 'Main navigation'],
    language: ['표시 언어', 'Display language'],
    menu: ['메뉴', 'Menu'],
    dark: ['다크 모드로 전환', 'Use dark mode'],
    light: ['라이트 모드로 전환', 'Use light mode'],
    search: ['게임, 도구, 블로그 검색', 'Search games, tools & posts'],
    clear: ['검색어 지우기', 'Clear search'],
    filters: ['프로젝트 분류', 'Project filters'],
    games: ['게임', 'Game'],
    tools: ['웹 도구', 'Tool'],
    guides: ['가이드', 'Guide'],
    blog: ['블로그', 'Blog'],
    save: ['저장', 'Save'],
    unsave: ['저장 해제', 'Remove from saved'],
    quick: ['바로가기', 'Quick links'],
    noResults: ['검색 결과가 없습니다. 다른 단어로 찾아보세요.', 'No results. Try another search.'],
    sessionOnly: ['이 창에서만 저장됩니다.', 'Saved for this session only.']
  }
  const text = (ko, en) => root.lang === 'ko' ? ko : en
  const t = key => text(...labels[key])
  const read = key => {
    try { return localStorage.getItem('purehero.' + key) } catch { return null }
  }
  function write(key, value) {
    try { localStorage.setItem('purehero.' + key, value); return true } catch { return false }
  }
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const use = document.createElementNS(svg.namespaceURI, 'use')
    svg.setAttribute('aria-hidden', 'true')
    use.setAttribute('href', '#' + name)
    svg.append(use)
    return svg
  }
  function label(el, value) {
    el.title = value
    el.setAttribute('aria-label', value)
  }
  const cardName = card => card.querySelector('h3').textContent.trim()
  const translated = all('[data-en]').map(node => [node, node.textContent, node.dataset.en])
  const pageTitle = document.title
  const description = one('meta[name=description]')
  const pageDescription = description.content
  const messages = one('#project-status')

  function applyTheme() {
    const dark = root.dataset.theme === 'dark'
    one('#theme use').setAttribute('href', dark ? '#sun' : '#moon')
    label(one('#theme'), t(dark ? 'light' : 'dark'))
    one('meta[name=theme-color]').content = dark ? '#11111b' : '#ffffff'
  }
  one('#theme').addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
    write('theme', root.dataset.theme)
    applyTheme()
  })

  function readSaved() {
    let ids
    try { ids = JSON.parse(read('saved')) } catch {}
    return new Set(cards.map(card => card.dataset.id).filter(id => Array.isArray(ids) && ids.includes(id)))
  }
  let saved = readSaved()
  let category = 'all'
  function showProjects(filter) {
    category = filter
    const current = filter === 'games' || filter === 'tools' ? '#' + filter : '#top'
    for (const link of menu.querySelectorAll('a')) {
      if (link.hash === current) link.setAttribute('aria-current', 'page')
      else link.removeAttribute('aria-current')
    }
    for (const button of filters) button.setAttribute('aria-pressed', button.dataset.filter === category)
    for (const card of cards) {
      const active = saved.has(card.dataset.id)
      card.hidden = category === 'saved' ? !active : category !== 'all' && category !== card.dataset.category
      const bookmark = card.querySelector('.save')
      bookmark.setAttribute('aria-pressed', active)
      const action = t(active ? 'unsave' : 'save')
      label(bookmark, text(cardName(card) + ' ' + action, action + ' ' + cardName(card)))
    }
    const count = one('[data-filter="saved"] small')
    count.hidden = saved.size === 0
    count.textContent = saved.size
    one('#no-saves').hidden = category !== 'saved' || saved.size > 0
  }

  for (const card of cards) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'save icon-button'
    button.append(icon('bookmark'))
    card.append(button)
    button.addEventListener('click', () => {
      const id = card.dataset.id
      const remove = saved.has(id)
      if (remove) saved.delete(id)
      else saved.add(id)
      const ok = write('saved', JSON.stringify([...saved]))
      showProjects(category)
      if (card.hidden) {
        const visible = one('article:not([hidden]) .save') || one('#no-saves button')
        visible.focus({preventScroll: true})
      }
      messages.textContent = !ok ? t('sessionOnly') : text(
        cardName(card) + (remove ? ' 저장 해제' : ' 저장 완료'),
        cardName(card) + (remove ? ' removed from saved' : ' saved')
      )
    })
  }
  window.addEventListener('storage', event => {
    if (event.key === 'purehero.saved' || event.key === null) {
      saved = readSaved()
      showProjects(category)
    }
  })

  function openMenu(open) {
    menu.classList.toggle('open', open)
    toggle.setAttribute('aria-expanded', open)
    toggle.querySelector('use').setAttribute('href', open ? '#x' : '#menu')
  }
  toggle.addEventListener('click', event => {
    const open = !menu.classList.contains('open')
    openMenu(open)
    if (open && event.detail === 0) menu.querySelector('a').focus()
  })
  for (const link of all('[data-jump]')) link.hash = link.dataset.jump
  function followHash() {
    const hash = location.hash.slice(1)
    const filter = filters.some(button => button.dataset.filter === hash) ? hash : 'all'
    showProjects(filter)
    if (filter !== 'all') one('#projects').scrollIntoView({block: 'start'})
  }
  window.addEventListener('hashchange', followHash)
  for (const link of all('nav a, .brand, .back-top, .skip, .update')) {
    link.addEventListener('click', () => {
      openMenu(false)
      if (location.hash === link.hash) followHash()
    })
  }
  function chooseCategory(filter) {
    // Changing the pills in place must not make the current page jump.
    const hash = filter === 'all' ? '#projects' : '#' + filter
    history.replaceState(null, '', hash)
    showProjects(filter)
    const shown = cards.filter(card => !card.hidden).length
    messages.textContent = text('프로젝트 ' + shown + '개 표시', shown + ' projects shown')
    if (one('#projects').getBoundingClientRect().top < -10) one('#projects').scrollIntoView()
  }
  for (const button of filters) {
    button.addEventListener('click', () => chooseCategory(button.dataset.filter))
  }
  one('#no-saves button').addEventListener('click', () => {
    chooseCategory('all')
    filters[0].focus({preventScroll: true})
  })

  // Direct links open each existing PicTool editor without duplicating the editor.
  const editors = [
    ['compress', '이미지 압축', 'Compress images', '사진 용량 줄이기 JPG PNG WebP'],
    ['resize', '이미지 크기 조절', 'Resize images', '리사이즈 해상도 픽셀'],
    ['crop', '이미지 자르기', 'Crop images', '사진 크롭 여백'],
    ['convert', '포맷 변환', 'Convert image formats', '파일 확장자 JPG PNG WebP'],
    ['rotate', '회전과 뒤집기', 'Rotate and flip', '좌우 반전 상하 사진'],
    ['mark', '워터마크 넣기', 'Add a watermark', '텍스트 글자 사진 text'],
    ['filter', '이미지 필터', 'Image filters', '밝기 대비 채도 색상'],
    ['mono', '흑백 변환', 'Grayscale', '모노 흑백 사진 black white'],
    ['updates', 'AI 기능 소식', 'AI feature updates', '새 기능 뉴스 ChatGPT Gemini']
  ]
  const postNames = {
    'ai-agent-tool-use-loop': 'Building an AI agent with tool calling and MCP',
    'new-ai-models-2026-performance': 'How to read AI model benchmarks',
    'static-blog-howto': 'Publishing a static blog with Markdown',
    'claude-code-fable-5-efficient': 'Using Claude Code efficiently',
    'gpt-5-6-sol-preview': 'GPT-5.6 preview',
    'anthropic-update-2026-07-07': 'Anthropic updates for July 7'
  }
  let articles = []
  let entries = []
  let index = -1
  function indexLinks() {
    const posts = new Map(all('[data-post]').map(link => [link.dataset.post, {
      title: link.querySelector('h3').textContent,
      tags: link.textContent,
      href: link.getAttribute('href'), group: 'blog'
    }]))
    for (const item of articles) {
      if (!item || !/^[a-z0-9][a-z0-9-]*$/i.test(item.slug) || typeof item.title !== 'string') continue
      const english = item.titleEn || postNames[item.slug] || item.title
      const tags = [item.title, english, item.slug, ...(Array.isArray(item.tags) ? item.tags : [])].join(' ')
      const existing = posts.get(item.slug)
      if (existing) existing.tags += ' ' + tags
      else posts.set(item.slug, {
        href: './blog/p/' + item.slug + '.html', group: 'blog',
        title: text(item.title, english), tags
      })
    }
    entries = [
      ...cards.map(card => ({
        href: card.querySelector('a').getAttribute('href'),
        title: cardName(card), tags: card.dataset.tags + ' ' + card.querySelector('p').textContent,
        group: card.dataset.category
      })),
      ...editors.map(([id, ko, en, tags]) => ({
        href: './site/#' + id, title: text(ko, en), tags: [ko,en,tags,'픽툴 PicTool'].join(' '),
        group: id === 'updates' ? 'guides' : 'tools'
      })),
      ...posts.values()
    ]
  }
  let blogLoaded = false
  async function loadArticles() {
    if (blogLoaded || !/^https?:$/.test(location.protocol)) return
    blogLoaded = true
    try {
      // Only read the local, generated JSON. Blog scripts and comments stay on the blog.
      const response = await fetch('./blog/index.html', {signal: AbortSignal.timeout(5000)})
      if (!response.ok) throw Error()
      const html = await response.text()
      const json = /<script\b[^>]*\bid=["']posts-data["'][^>]*>([\s\S]*?)<\/script>/i.exec(html)?.[1]
      const data = JSON.parse(json)
      if (!Array.isArray(data)) return
      articles = data
      indexLinks()
      if (!results.hidden && field.value) search()
    } catch { blogLoaded = false }
  }

  function select(indexToSelect, scroll = true) {
    const options = [...suggestions.children]
    if (!options.length) return
    index = (indexToSelect + options.length) % options.length
    options.forEach((option, i) => option.setAttribute('aria-selected', i === index))
    const active = options[index]
    field.setAttribute('aria-activedescendant', active.id)
    if (scroll) active.scrollIntoView({block: 'nearest'})
  }
  function hideSearch() {
    results.hidden = true
    field.setAttribute('aria-expanded','false')
    field.removeAttribute('aria-activedescendant')
    index = -1
  }
  function keepResultsVisible() {
    if (results.hidden || document.activeElement !== field) return
    const viewport = window.visualViewport
    const bottom = viewport ? viewport.offsetTop + viewport.height : innerHeight
    const first = results.getBoundingClientRect()
    const spaceNeeded = Math.min(first.height, 210)
    if (bottom - first.top < spaceNeeded) {
      one('.search').scrollIntoView({block: 'start', behavior: 'instant'})
    }
  }
  const normalize = value => value.normalize('NFKC').toLowerCase().replace(/[\s_.-]+/g, '')
  function search() {
    const query = field.value.trim()
    const terms = query.split(/\s+/).map(normalize)
    const matches = query ? entries.filter(item => {
      const source = normalize([item.title, item.tags, t(item.group)].join(' '))
      return terms.every(term => source.includes(term))
    }).sort((a, b) => Number(normalize(b.title).includes(normalize(query))) - Number(normalize(a.title).includes(normalize(query)))) : entries.slice(0, 6)
    one('#reset-search').hidden = !field.value
    one('#shortcut').hidden = !!field.value
    one('#result-title').textContent = !query ? t('quick') : !matches.length ? t('noResults') :
      text('검색 결과 ' + matches.length + '개', matches.length + (matches.length === 1 ? ' result' : ' results'))
    suggestions.replaceChildren()
    for (const [i, entry] of matches.entries()) {
      const link = document.createElement('a')
      link.id = 'match-' + i
      link.href = entry.href
      link.role = 'option'
      link.tabIndex = -1
      const title = document.createElement('span')
      const meta = document.createElement('small')
      title.textContent = entry.title
      meta.textContent = t(entry.group)
      link.append(icon({games:'gamepad',tools:'tool',guides:'star',blog:'notes'}[entry.group]), title, meta)
      link.addEventListener('pointermove', event => {
        if (event.pointerType === 'mouse' && index !== i) select(i, false)
      })
      suggestions.append(link)
    }
    field.setAttribute('aria-expanded','true')
    field.removeAttribute('aria-activedescendant')
    index = -1
    results.hidden = false
    suggestions.scrollTop = 0
    select(0, false)
  }
  field.addEventListener('input', search)
  field.addEventListener('focus', () => { loadArticles(); search(); keepResultsVisible() })
  window.visualViewport?.addEventListener('resize', keepResultsVisible)
  field.addEventListener('click', () => { if (results.hidden) search() })
  field.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      if (results.hidden) search()
      else select(index + (event.key === 'ArrowUp' ? -1 : 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (results.hidden) search()
      else if (index >= 0) suggestions.children[index]?.click()
    }
  })
  one('#reset-search').addEventListener('click', () => {
    field.value = ''
    field.focus()
    search()
  })
  function dismiss(target) {
    if (!target.closest('.search')) hideSearch()
    if (!target.closest('nav, #toggle-menu')) openMenu(false)
  }
  document.addEventListener('pointerdown', event => dismiss(event.target))
  document.addEventListener('focusin', event => dismiss(event.target))
  document.addEventListener('keydown', event => {
    if (event.isComposing) return
    if (event.key === 'Escape') {
      if (menu.classList.contains('open')) { openMenu(false); toggle.focus() }
      if (!results.hidden) { hideSearch(); field.blur() }
    } else if (((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') ||
      (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.target.matches('input,select,textarea'))) {
      event.preventDefault()
      field.focus()
      field.select()
      if (results.hidden) search()
    }
  })
  window.addEventListener('pagehide', () => { hideSearch(); openMenu(false) })
  if (/Mac|iPad|iPhone/.test(navigator.platform)) one('#shortcut').textContent = '⌘ K'

  function localize() {
    root.lang = language.value === 'auto' ? (navigator.language.toLowerCase().startsWith('ko') ? 'ko' : 'en') : language.value
    document.title = text(pageTitle, 'Purehero | Games & tools')
    description.content = text(pageDescription, 'Play StackBattle, Stone Bay Go and Ludo Maru, edit photos in PicTool and use developer tools in your browser.')
    for (const [node, ko, en] of translated) node.textContent = text(ko, en)
    for (const node of all('[data-label]')) node.setAttribute('aria-label', t(node.dataset.label))
    one('#language-name').textContent = text('한국어', 'English')
    field.placeholder = t('search')
    applyTheme()
    showProjects(category)
    indexLinks()
    if (!results.hidden) search()
  }
  const preference = read('language')
  language.value = ['ko', 'en'].includes(preference) ? preference : 'auto'
  language.addEventListener('change', () => {
    write('language', language.value)
    localize()
  })
  window.addEventListener('languagechange', localize)
  root.classList.add('js')
  localize()
  if (location.hash) followHash()
})()
