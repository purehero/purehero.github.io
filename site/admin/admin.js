const byId = id => document.getElementById(id)
const dialog = document.querySelector('dialog')
const list = byId('policies')
const query = byId('query')
const notice = byId('notice')
const count = byId('count')
const languages = { ko: '한국어', en: 'English' }
let rows = []
let revision = 0
let toastTimer
let session
let privateCollection

function closePolicy() {
  dialog.close()
  byId('viewer-title').textContent = ''
  byId('content').replaceChildren()
  byId('open').removeAttribute('href')
}

function reset() {
  // 계정 변경이나 로그아웃 전의 요청이 뒤늦게 도착해도 다시 표시하지 않는다.
  revision++
  rows = []
  closePolicy()
  list.replaceChildren()
  count.textContent = ''
  query.value = ''
  byId('toast').textContent = ''
  byId('retry').hidden = true
}

function view(policy) {
  const content = byId('content')
  const open = byId('open')
  byId('viewer-title').textContent = policy.name
  open.hidden = !policy.url
  if (policy.url) {
    open.href = policy.url
    const frame = document.createElement('iframe')
    frame.title = policy.name + ' 개인정보처리방침'
    frame.sandbox = 'allow-scripts'
    frame.src = policy.url
    content.append(frame)
  } else {
    // 비공개 원문은 스크립트나 링크가 실행되지 않는 일반 텍스트로만 표시한다.
    for (const lang of policy.languages) {
      const article = document.createElement('article')
      article.lang = lang
      article.textContent = policy[lang]
      content.append(article)
    }
  }
  content.scrollTop = 0
  dialog.showModal()
}

async function copyAddress(url) {
  const address = new URL(url.pathname, 'https://purehero.github.io').href
  try {
    await navigator.clipboard.writeText(address)
    byId('toast').textContent = '공개 주소를 복사했습니다.'
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { byId('toast').textContent = '' }, 2000)
  } catch {
    window.prompt('공개 주소를 복사하세요.', address)
  }
}

function render() {
  const normalize = text => text.toLowerCase().replace(/\s+/g, '')
  const term = normalize(query.value)
  const matches = rows.filter(row => normalize(row.name).includes(term) || normalize(row.package).includes(term))
  list.replaceChildren()
  if (!matches.length) {
    count.textContent = term ? '검색 결과가 없습니다.' : '등록된 방침이 없습니다.'
    return
  }
  count.textContent = term ? '검색 결과 ' + matches.length + '개' : '총 ' + rows.length + '개'
  for (const policy of matches) {
    const item = byId('row').content.cloneNode(true)
    item.querySelector('strong').textContent = policy.name
    item.querySelector('small').textContent = policy.package
    item.querySelector('.languages').textContent = policy.languages.map(lang => languages[lang]).join(' · ')
    item.querySelector('.view').onclick = () => view(policy)
    const copy = item.querySelector('.copy')
    if (policy.url) {
      copy.setAttribute('aria-label', policy.name + ' 공개 주소 복사')
      copy.onclick = () => copyAddress(policy.url)
    } else {
      item.querySelector('.file use').setAttribute('href', '#lock')
      copy.remove()
    }
    list.append(item)
  }
}

async function publicPolicies() {
  const response = await fetch('./public-policies.json', { cache: 'no-cache' })
  if (!response.ok) throw new Error('목록 요청 실패')
  const policies = await response.json()
  return policies.map(policy => {
    if (!/^[A-Za-z]\w*(?:\.[A-Za-z]\w*)+$/.test(policy.package)) throw new Error('패키지명 오류')
    return { ...policy, url: new URL('../../doc/privacy/' + policy.package + '/', location.href) }
  })
}

async function checkPrivateAccess(user) {
  // 실제로 열람 가능한 방침이 있을 때만 탭을 표시한다. 이때 본문은 받지 않는다.
  try {
    const { getFirestore, collection, getCount, getDocs } = await import(
      'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-lite.js'
    )
    if (session.auth.currentUser !== user) return
    const ref = collection(getFirestore(session.auth.app), 'privatePrivacyPolicies')
    const snapshot = await getCount(ref)
    if (session.auth.currentUser !== user || !snapshot.data().count) return
    privateCollection = () => getDocs(ref)
    byId('filters').hidden = false
  } catch (error) {
    // 비공개 방침을 사용하지 않는 배포에서는 기본 규칙이 읽기를 거절한다.
    if (error.code !== 'permission-denied' && session.auth.currentUser === user) {
      byId('toast').textContent = '비공개 방침은 확인하지 못했습니다. 공개 방침만 표시합니다.'
      toastTimer = setTimeout(() => { byId('toast').textContent = '' }, 4000)
    }
  }
}

async function privatePolicies() {
  const snapshot = await privateCollection()
  return snapshot.docs.map(doc => {
    const { name, ko, en } = doc.data()
    const text = { ko, en }
    const available = Object.keys(languages).filter(lang => typeof text[lang] === 'string' && text[lang].trim())
    if (!available.length) throw new Error('비공개 원문 없음')
    return { name: typeof name === 'string' && name.trim() || doc.id, package: doc.id,
      ko, en, languages: available }
  })
}

async function load(scope) {
  if (!session.isAdmin(session.auth.currentUser)) return
  reset()
  const request = revision
  for (const id of ['public', 'private']) byId(id).setAttribute('aria-pressed', String(scope === id))
  count.textContent = '방침을 불러오고 있습니다.'
  query.disabled = true
  try {
    const data = await (scope === 'public' ? publicPolicies() : privatePolicies())
    if (request !== revision) return
    rows = data.sort((a, b) => a.name.localeCompare(b.name, 'ko'))
    query.disabled = false
    render()
  } catch (error) {
    if (request !== revision) return
    count.textContent = error.code === 'permission-denied'
      ? '비공개 방침을 읽을 권한이 없습니다.'
      : '방침 목록을 불러오지 못했습니다.'
    byId('retry').hidden = false
    byId('retry').onclick = () => load(scope)
  }
}

function accountChanged(user) {
  reset()
  privateCollection = null
  byId('filters').hidden = true
  const allowed = session.isAdmin(user)
  byId('logout').hidden = !user
  byId('login').hidden = !!user
  byId('gate').hidden = allowed
  byId('library').hidden = !allowed
  if (allowed) {
    load('public')
    checkPrivateAccess(user)
  } else {
    notice.textContent = user
      ? '열람 권한이 없는 계정입니다. 로그아웃 후 관리자 계정으로 로그인하세요.'
      : '관리자 Google 계정으로 로그인하면 앱별 방침을 확인할 수 있습니다.'
  }
}

byId('login').onclick = async () => {
  byId('login').disabled = true
  try {
    await session.login()
  } catch (error) {
    notice.textContent = error.code === 'auth/popup-blocked'
      ? '로그인 팝업을 허용한 뒤 다시 시도하세요.'
      : '로그인이 완료되지 않았습니다. 다시 시도하세요.'
  } finally {
    byId('login').disabled = false
  }
}
byId('logout').onclick = async () => {
  accountChanged(null)
  try {
    await session.logout()
  } catch {
    byId('logout').hidden = false
    byId('login').hidden = true
    notice.textContent = '로그아웃하지 못했습니다. 다시 시도하세요.'
  }
}
for (const id of ['public', 'private']) byId(id).onclick = () => load(id)
query.addEventListener('input', render)
byId('close').onclick = closePolicy
dialog.oncancel = closePolicy
window.addEventListener('pagehide', reset)
window.addEventListener('pageshow', e => { if (e.persisted) location.reload() })

try {
  session = await import('../../blog/auth.js')
  session.onUser(accountChanged)
} catch {
  notice.textContent = '로그인에 연결할 수 없습니다. 네트워크를 확인하고 새로고침하세요.'
}
