# Purehero 홈 리소스

[첫 화면](../../index.html)은 이 폴더의 스타일, 스크립트, 그림과 글꼴을 사용한다. 다른 서비스의 경로를 바꾸지 않고 이 페이지가 게임, 도구와 블로그로 연결한다.

## 현재 홈에 쓰는 그림

- [책상](desk.svg)은 Purehero 로봇과 블록 퍼즐, 코드 편집기를 그린 SVG다. [공유 이미지](share.png)는 이 그림 위에 홈 로고와 제목을 배치해 브라우저에서 1200×630 크기로 캡처했다.
- 스택 배틀은 [게임 로고](../../apps/stack-battle/assets/logo.svg)를 쓴다.
- 픽툴은 [편집용 풍경](../pictool/landscape.svg)과 [실습용 스티커](../pictool/lessons.svg)의 `sticker` 심볼을 쓴다. API Tester와 DEX Inspector는 HTML로 응답 예시와 클래스 구조를 표시한다.
- [로고와 파비콘](mark.svg)은 홈에서 공통으로 쓴다.

## 이전 홈의 그림과 생성 기록

두 그림은 내장 `image_gen.imagegen` 도구로 투명한 배경을 지정해 생성했다. 아래에 생성할 때 쓴 원문을 남긴다. 파일은 원래 해상도인 1536×1024를 유지하고 `cwebp -m 6 -q 88 -alpha_q 95`로 변환했다.

### [메인 일러스트](purehero.webp)

```text
Use case: stylized-concept. Produce a hero artwork asset as a wide 3:2 landscape transparent PNG cutout for a beautifully designed indie web games and creative tools homepage. Artwork only. One cohesive, delightful high-end 3D designer toy render, a distinctive original little retro game robot leaping weightlessly in mid-air, slightly tilted, facing a little towards camera LEFT, with a short vivid violet superhero cape billowing behind it towards the upper right. Large rounded ivory-white retro CRT monitor-shaped head, dark midnight navy highly polished inset curved glass display with two luminous little blue vertical rounded pixel eyes and a simple friendly small blue curved smile. Chunky violet round side ear pods. Compact ivory robot body with violet joints, little white rounded mittens, tiny legs in playful flying pose and rounded violet boots, both feet visible. It is happily holding a lavender-violet video game controller with a clearly modeled black D-pad on one side and four colorful buttons on the other, in front of it at waist level. Frame the robot with three smaller floating objects, spaced apart, like satellites: at upper left a chunky glossy periwinkle blue keyboard keycap embossed with white code angle brackets and slash, at lower right an ivory rounded instant photo print depicting simple 3D mint green mountains and golden sun on blue sky, at lower left a small warm orange-yellow four point star. Add two tiny gold sparkles around. Confident grown-up playful design, balanced and fun, not busy. Smooth tactile satin soft vinyl and shiny porcelain, bright airy studio lighting from the top left, beautiful lavender ambient occlusion in the seams, soft specular edge highlights, Cinema4D Octane product quality. Strong graphic silhouettes, clean substantial forms. Hero and controller fill most of frame with satellite objects extending horizontally. Keep every element entirely within frame with 6 percent transparent padding on every side. Isolated floating objects, fully transparent background. No backdrop, no floor, no scenery, no typography or watermarks, no branding, no lettering except code symbol on keycap, no humans.
```

### [프로젝트 그림 여섯 개](projects.webp)

이전 홈에서 한 장을 3열 2행으로 나눠 카드에 표시했다.

```text
Use case: stylized-concept. One perfectly aligned digital product icon sprite sheet on a TRANSPARENT canvas, wide landscape 3:2 ratio, 1536 x 1024 pixels. The sheet comprises exactly 6 isolated premium 3D object clusters arranged as a precise rectangular grid of 3 equal square columns x 2 equal square rows, no grid lines or cell outlines. The six centers must be exactly at (16.67%,25%), (50%,25%), (83.33%,25%), (16.67%,75%), (50%,75%), (83.33%,75%) respectively. Keep each object INSIDE its own invisible square with comfortable equal clear margins on all sides, each cluster occupying roughly 75 percent of its square. Transparent space between every cluster. No solid backdrop, no platforms behind the icons, no shadows outside the objects.
All six are polished tactile physical vinyl models seen from playful three-quarter perspectives, slight rotations and diagonals for energy. Rounded thick bevels and glossy highlights, rich saturated candy colours, white upper-left studio lighting and soft occlusion in seams, like cheerful high-end designer toy product renders, beautifully detailed with simple bold silhouettes. The 6 objects in reading order:
TOP LEFT. Stack of interlocking, colorful 3D falling block puzzle pieces formed of slightly rounded fused cubes in bright cyan, yellow, mint, hot coral, and a lavender T-block hovering above the stack about to slot into place. A playful pile seen in perspective.
TOP CENTER. A small overlapping fan of two white instant photo frames tilted in opposite directions showing simple colorful sculpted mint-green mountains, golden sun and blue sky, and a bright purple crop tool hugging the front photo's bottom right.
TOP RIGHT. A cute 3D dark midnight navy code editor window with a mint green top bar, three tiny buttons, large contrasting chunky angle-bracket code symbol in front in icy white, and a bright orange folded paper airplane swooshing forward out from the screen.
BOTTOM LEFT. A miniature three kingdoms period Chinese walled fortress guarding a gate, beautiful layered teal tiled roof, red banner flags on two poles, stone base, little greenery, no people. Little diorama.
BOTTOM CENTER. A small open cobalt blue cardboard software package box containing a mint green cube with a large silver-framed magnifying glass with blue glass lens and navy handle in front.
BOTTOM RIGHT. A tilted violet magic wand with gold tip pointing diagonally up to a large luminous lavender iridescent 4-point sparkle with two small gold glints. Make this an iconic composition.
Strict: three objects across the top row, three across bottom row. No badges, lettering, branding, alphabet or numbers anywhere, no labels. No duplicated items, no overlaps between clusters, 6 separate items, transparent PNG sprite sheet.
```

## 글꼴

- [Outfit](fonts/outfit.woff2)은 `@fontsource-variable/outfit@5.3.1`에 포함된 라틴 문자용 가변 글꼴이다. [원본 라이선스](https://raw.githubusercontent.com/google/fonts/main/ofl/outfit/OFL.txt)와 [배포본 고지](fonts/outfit-OFL.txt)를 참고한다.
- [Purehero KR](fonts/purehero-kr.woff2)은 [Pretendard](https://github.com/orioncactus/pretendard) 1.3.9의 가변 글꼴에서 현재 홈과 블로그 제목에 쓰이는 한글을 추려 별도 이름을 붙인 파일이다. [저작권 및 라이선스 고지](fonts/pretendard-OFL.txt)를 함께 배포한다. 새 글자는 운영체제의 기본 한글 글꼴로 표시된다.
