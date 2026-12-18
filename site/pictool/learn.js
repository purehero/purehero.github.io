// Editorial content only. The service links open blank chats, without a prompt or image.
const services = {
  ChatGPT: {
    url: 'https://chatgpt.com/',
    help: code => 'https://help.openai.com/' + (code === 'ko' ? 'ko-kr' : 'en') + '/articles/11084440-images-in-chatgpt'
  },
  Gemini: {
    url: 'https://gemini.google.com/app',
    help: code => 'https://support.google.com/gemini/answer/14286560?hl=' + code
  }
}

const lessons = [
  {
    id: 'product', provider: 'ChatGPT', tool: 'resize',
    ko: {
      topic: '상품 사진',
      title: '제품은 그대로 두고 배경만 바꾸기',
      intro: 'ChatGPT에 직접 찍은 상품 사진 한 장을 첨부하세요. 아래 문구에서 배경색과 빛의 방향을 원하는 대로 바꿔 보세요.',
      prompt: '사진 속 제품의 색, 형태, 로고와 글자는 그대로 유지해 줘. 배경만 연보라색 스튜디오 벽과 바닥으로 바꾸고, 왼쪽 위에서 들어오는 부드러운 빛에 맞춰 오른쪽 아래에 짧은 그림자를 넣어 줘. 소품은 추가하지 마.',
      finish: '원본과 비교해 로고와 글자가 맞는지 확인하세요. 결과를 저장한 뒤 픽툴에서 비율을 유지하고 판매 페이지 너비에 맞추세요.'
    },
    en: {
      topic: 'Product photo',
      title: 'Change the background, keep the product',
      intro: 'Attach your own product photo in ChatGPT. Adjust the background color and light direction in the prompt below.',
      prompt: 'Keep the original product shape, colors, logo and lettering intact. Replace only the background with a pale lavender studio wall and floor. Use soft light from the upper left and a short shadow to the lower right. Leave out extra props.',
      finish: 'Compare the logo and lettering with the original. Save the result, then use PicTool to match the width of your product page with Keep aspect ratio on.'
    }
  },
  {
    id: 'sticker', provider: 'Gemini', tool: 'convert',
    ko: {
      topic: '스티커',
      title: '배경이 투명한 스티커 만들기',
      intro: 'Gemini에서 이미지 생성을 선택하세요. 귤 대신 좋아하는 과일이나 꽃을 넣고 테두리 색도 바꿔 보세요.',
      prompt: '잎 하나가 달린 웃는 귤을 정사각형 스티커로 그려 줘. 둥글고 단순한 형태에 주황색과 짙은 초록색을 사용해 줘. 귤 외곽에 두꺼운 흰색 테두리를 두르고, 그 바깥은 완전히 투명하게 해 줘. 체크무늬나 그림자는 그리지 마.',
      finish: '픽툴에서 PNG를 선택하고 어두운 배경으로 보기를 누르세요. 모서리가 그대로 흰색이나 체크무늬라면 배경이 그림에 포함된 겁니다. 파일이 없으면 투명 스티커 예시로 비교해 보세요.'
    },
    en: {
      topic: 'Sticker',
      title: 'Make a sticker with a transparent background',
      intro: 'Choose image generation in Gemini. Try replacing the orange with your favorite fruit or flower and changing the outline color.',
      prompt: 'Draw a smiling orange with one leaf as a square sticker. Use simple round shapes, bright orange and deep green. Add a thick white border around the fruit and make everything outside it fully transparent. Do not draw a checkerboard or a shadow.',
      finish: 'Choose PNG in PicTool, then select Preview on dark background. If the corners stay white or checkered, the background is part of the image. Try the transparent sticker sample to see the difference.'
    }
  },
  {
    id: 'thumbnail', provider: 'ChatGPT', tool: 'crop',
    ko: {
      topic: '썸네일',
      title: '제목을 넣을 자리가 있는 썸네일 만들기',
      intro: 'ChatGPT에 아래 문구를 붙여 넣으세요. 주제를 바꿀 때도 피사체와 제목이 들어갈 위치를 따로 지정하면 구도를 잡기 쉽습니다.',
      prompt: '여행 영상에 쓸 16:9 가로 썸네일을 만들어 줘. 오른쪽에 저녁 햇빛을 받는 산과 호수를 배치해 줘. 왼쪽 40%는 짙은 보라색 저녁 하늘과 옅은 안개만 남겨 제목을 넣기 쉽게 해 줘. 글자, 로고, 테두리는 넣지 마.',
      finish: '이미지를 저장한 뒤 픽툴에서 16:9를 선택하세요. 제목 자리와 산봉우리가 모두 남도록 위치를 조절하고, 이어서 편집에서 워터마크로 왼쪽 위에 짧은 제목을 추가해 보세요.'
    },
    en: {
      topic: 'Thumbnail',
      title: 'Leave room for a thumbnail title',
      intro: 'Paste the prompt into ChatGPT. As you change the subject, specify where the subject and the title should each go.',
      prompt: 'Create a 16:9 landscape thumbnail for a travel video. Place a mountain and a lake in evening light on the right. Leave the left 40% clear for a title, with only a deep violet sky and light mist. Do not include text, logos or borders.',
      finish: 'Save the image and choose 16:9 in PicTool. Position the crop to keep both the title space and the peak. Use Continue editing to add a short title at the top left with Watermark.'
    }
  }
]

// Keep the announcement dates and links together. Change the review date after checking the sources.
const reviewedOn = '2026-12-19'
const updates = [
  {
    date: '2026-12-16', provider: 'Adobe',
    url: 'https://blog.adobe.com/en/publish/2026/12/16/expanding-choice-control-transparency-over-generative-ai-across-creative-cloud',
    ko: {
      title: 'Photoshop과 Lightroom에서 생성형 AI 끄기',
      summary: '원본을 충실히 보존해야 하는 작업이라면 환경 설정에서 생성형 AI 기능을 끌 수 있습니다. Photoshop의 피사체 선택처럼 이미지를 생성하지 않는 기능은 계속 쓸 수 있습니다.'
    },
    en: {
      title: 'Switch off generative AI in Photoshop and Lightroom',
      summary: 'For projects that require edits without generated content, you can now disable generative AI in Preferences. Other tools such as Select Subject in Photoshop remain available.'
    }
  },
  {
    date: '2026-12-08', provider: 'Google', lesson: 'sticker',
    url: 'https://blog.google/innovation-and-ai/products/gemini-app/nano-banana-3-gemini-app/',
    ko: {
      title: 'Gemini에서 물체를 골라 편집하고 투명 배경 만들기',
      summary: 'Nano Banana 3로 이미지 속 특정 물체만 선택해 바꾸거나 투명 배경으로 이미지를 만들 수 있습니다. 스티커를 만들 때 배경을 따로 지우는 단계를 줄일 수 있습니다.'
    },
    en: {
      title: 'Edit individual objects and create transparent backgrounds in Gemini',
      summary: 'Nano Banana 3 lets you select a single object to change or generate a new image on a transparent background. For stickers, that can save a separate background removal step.'
    }
  },
  {
    date: '2026-11-04', provider: 'OpenAI', lesson: 'product',
    url: 'https://openai.com/index/introducing-images-2-6/',
    ko: {
      title: 'ChatGPT에서 여러 번 편집해도 제품 특징 유지하기',
      summary: 'OpenAI는 Images 2.6에서 반복 편집 중 제품의 세부 묘사를 더 잘 유지하도록 개선했다고 밝혔습니다. 배경을 여러 가지로 바꿔 볼 때도 작은 글자와 로고는 원본과 비교하세요.'
    },
    en: {
      title: 'Keep product details consistent across ChatGPT edits',
      summary: 'OpenAI reports that Images 2.6 preserves product details more reliably over multiple edits. When trying different backgrounds, still check small print and logos against the original.'
    }
  }
]

const drafts = new Map()
function renderLearning(code) {
  const copy = locales[code]
  const dateFormat = new Intl.DateTimeFormat(code, {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'
  })
  const formatDate = date => dateFormat.format(new Date(date))
  const topics = document.getElementById('topics')
  const active = topics.querySelector('[aria-pressed="true"]')?.dataset.topic
  const prompt = document.getElementById('promptText')
  const status = document.getElementById('copyStatus')
  const copyButton = document.getElementById('copyPrompt')
  const restore = document.getElementById('restorePrompt')

  function showLesson(lesson) {
    const text = lesson[code]
    for (const button of topics.children) {
      button.setAttribute('aria-pressed', String(button.dataset.topic === lesson.id))
    }
    document.getElementById('lessonArt').setAttribute('href', './pictool/lessons.svg#' + lesson.id)
    document.getElementById('practice').dataset.lesson = lesson.id
    document.getElementById('lessonTitle').textContent = text.title
    document.getElementById('lessonIntro').textContent = text.intro
    document.getElementById('lessonFinish').textContent = text.finish
    const service = document.getElementById('aiService')
    service.href = services[lesson.provider].url
    service.textContent = copy.openAIService(lesson.provider)
    document.getElementById('aiHelp').href = services[lesson.provider].help(code)
    const finish = document.getElementById('finishTool')
    finish.href = '#' + lesson.tool
    finish.textContent = copy.finishWith(copy[lesson.tool])

    // Keep edits in memory only, separately for each prompt and language.
    const key = code + '-' + lesson.id
    function refresh() {
      status.textContent = ''
      restore.disabled = prompt.value === text.prompt
      copyButton.disabled = !prompt.value.trim()
    }
    prompt.value = drafts.get(key) ?? text.prompt
    prompt.oninput = () => {
      drafts.set(key, prompt.value)
      refresh()
    }
    restore.onclick = () => {
      drafts.delete(key)
      prompt.value = text.prompt
      refresh()
      prompt.focus()
    }
    refresh()
  }

  topics.replaceChildren()
  for (const lesson of lessons) {
    const button = document.createElement('button')
    button.textContent = lesson[code].topic
    button.id = 'ai-' + lesson.id
    button.dataset.topic = lesson.id
    button.setAttribute('aria-controls', 'practice')
    button.onclick = () => {
      showLesson(lesson)
      history.replaceState(null, '', '#' + button.id)
    }
    topics.append(button)
  }
  const linked = lessons.find(item => location.hash === '#ai-' + item.id)
  showLesson(linked || lessons.find(item => item.id === active) || lessons[0])
  copyButton.onclick = async () => {
    const value = prompt.value
    try {
      await navigator.clipboard.writeText(value)
      if (value === prompt.value) status.textContent = copy.copied
    } catch {
      if (value !== prompt.value) return
      prompt.focus()
      prompt.select()
      status.textContent = copy.copyManually
    }
  }

  document.getElementById('reviewed').textContent = copy.reviewed(formatDate(reviewedOn))
  document.getElementById('news').innerHTML = updates.map(item => {
    const lesson = lessons.find(entry => entry.id === item.lesson)
    const practiceLink = lesson ? `<a href="#ai-${lesson.id}">${copy.related(lesson[code].topic)}</a>` : ''
    return `
    <article>
      <div class="publisher">${item.provider}<time datetime="${item.date}">${formatDate(item.date)}</time></div>
      <div><h3>${item[code].title}</h3><p>${item[code].summary}</p></div>
      <div class="references">
        <a href="${item.url}" target="_blank" rel="noopener noreferrer" aria-label="${item.provider} ${copy.source}">${copy.source}</a>
        ${practiceLink}
      </div>
    </article>`
  }).join('')
}

window.addEventListener('hashchange', () => {
  const target = document.getElementById(location.hash.slice(1))
  if (target?.dataset.topic) target.click()
})
