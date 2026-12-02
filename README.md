# 🏰 Ballwark: Pinball Siege

![인게임 미리보기](docs/preview.png)
![전투 이펙트 미리보기](docs/preview-effects.png)

핀볼 × 뱀서라이크 × 타워 디펜스. 공 하나로 성문을 지키는 세로형 아케이드 웹 게임입니다.
순수 TypeScript + HTML5 Canvas로 만들었고(런타임 의존성 0), 효과음은 Web Audio API로 실시간 합성합니다.
모든 그래픽은 외부 이미지 없이 **문자열 도트 맵으로 그리는 프로시저럴 픽셀 아트**입니다.

- 무대: 450 × 800 논리 해상도(9:16), PC에서는 중앙 정렬, 모바일에서는 화면에 꽉 차게 렌더링
- 픽셀 파이프라인: 225 × 400 오프스크린 도트 캔버스 → 정수배 최근접 업스케일(`image-rendering: pixelated`)
- 조작: PC 키보드 + 모바일 멀티터치 동시 지원
- 테스트: Vitest 111개 (물리·충돌·웨이브·업그레이드·게임 루프·UI·렌더러·픽셀 파이프라인)

---

## 1. 게임 방법

상단 차원문에서 몬스터가 세 갈래 길(중앙/좌/우)로 내려와 하단 **성문**을 부숩니다.
플리퍼로 공을 쳐서 몬스터를 없애고, 성문 내구도가 0이 되기 전에 최대한 많은 웨이브를 버티세요.

| 상황 | 결과 |
| --- | --- |
| 공이 몬스터 명중 | 데미지 + 넉백 + 데미지 팝업 + 파티클, 콤보 증가 |
| 몬스터가 성문 도달 | 성문 내구도 감소(-4 ~ -26) 후 몬스터 소멸 |
| 공이 플리퍼 사이로 빠짐 | 성문 -2, 콤보 초기화, 1.15초 후 성문 앞 런처에서 재발사 |
| 웨이브 전멸 | 업그레이드 카드 3장 중 1장 선택 → 다음 웨이브 |
| 5웨이브마다 | 보스(브루트 킹) 등장 |

### 조작

| 동작 | PC | 모바일 |
| --- | --- | --- |
| 왼쪽 플리퍼 | `A` / `Z` / `←` | 화면 왼쪽 절반 터치 |
| 오른쪽 플리퍼 | `D` / `/` / `→` | 화면 오른쪽 절반 터치 (멀티터치 동시 가능) |
| 테이블 흔들기(Nudge) | `Space` / `Shift` | 우측 하단 **NUDGE** 버튼 |
| 일시정지 | `P` / `Esc` | 우측 ❚❚ 버튼 |
| 음소거 | `M` | 좌측 하단 🔊 버튼 |
| 시작 / 재시작 | `Enter` | 화면 버튼 |

Nudge는 2.4초 쿨타임이 있고, 공이 낀 것 같으면 자동으로 살짝 흔들어 주는 안전장치도 들어 있습니다.

---

## 2. 게임 시스템

### 핀볼 물리

- 중력 1750 px/s², 속도 상한 1550 px/s, 120Hz 고정 스텝 시뮬레이션(프레임 누적 방식).
- 회전 플리퍼는 **선분-원 캡슐 충돌**로 판정하고, 접점의 표면 속도(ω × r)를 이용해 타격 임펄스를 전달합니다. 플리퍼가 올라가는 중일 때만 킥이 들어가므로 "타이밍에 맞춰 치는" 감각이 납니다.
- 외벽/상단 벽/경사 가이드 레일과 반사, 플리퍼 사이 중앙 드레인.

### 몬스터 웨이브

| 종류 | 특징 | 기본 HP | 이동 속도 | 성문 데미지 |
| --- | --- | --- | --- | --- |
| 고블린 | 기본형 | 20 | 36 | 4 |
| 정찰병 | 빠르고 약함 | 12 | 74 | 3 |
| 오크 브루트 | 느리고 단단함 | 72 | 22 | 9 |
| 브루트 킹 (보스) | 5웨이브마다, 중앙 길 | 420 | 15 | 26 |

웨이브마다 HP는 +17%, 이동 속도는 +2.4%씩 강해지고, 웨이브 2부터 정찰병, 3부터 오크가 섞입니다.
몬스터는 웨이브 시작 1.1초 뒤부터 스폰되어 갈수록 촘촘해집니다. 화면 상단 차원문 위의 `+n`은 남은 스폰 수입니다.

### 필드 머신

| 머신 | 효과 |
| --- | --- |
| **범퍼** | 공이 부딪히면 강하게 튕겨내며 주변 66px 몬스터에게 충격파 피해 |
| **번개 코일** | 공이 닿으면 반경 220px 내 최대 3마리에게 연쇄 번개 |
| **화염 화로** | 지나가는 공에 6초 화염 부여(피해 ×1.3), 범위 내 몬스터 지속 화상 |
| **가속 게이트** | 통과한 공의 속도를 최대 25% 끌어올려 타격 피해 증가 |

시작 시 범퍼 2개가 배치되어 있고, 필드에는 빈 슬롯 6개가 있어 업그레이드로 머신을 추가합니다.

### 웨이브 클리어 보상 (로그라이트)

매 웨이브 종료 시 3장 중 1장을 고릅니다. 같은 카드는 최대 중첩치까지 반복 등장합니다.

- ⚪ **추가 공** — 공 +1 (최대 3중첩)
- 🔺 **강화 공격** — 공 타격 피해 +22% (4중첩)
- ⬤ **거대 공** — 공 크기 +2, 넉백 +15% (3중첩)
- 🦾 **플리퍼 강화** — 플리퍼 타격력 +22% (4중첩)
- 📏 **플리퍼 확장** — 플리퍼 길이 +10% (3중첩)
- 🔥 **화염 공** — 상시 화염, 피해 +30% (2중첩)
- ⚡ **연쇄 번개** — 명중 시 근처 몬스터 감전, 중첩마다 대상 +1 (2중첩)
- ✨ **분열 공** — 처치 시 확률로 7초짜리 임시 공 (2중첩)
- 💥 **충격 강화** — 넉백 +45% (2중첩)
- 🛡️ **성문 수리** — 성문 +30 즉시 회복 (제한 없음)
- 🟠🔌🕯️⏩ **머신 설치** — 빈 슬롯에 범퍼/코일/화로/가속 게이트 추가

### 사운드

외부 오디오 파일 없이 Web Audio API 오실레이터·노이즈로 합성합니다.
플리퍼, 범퍼, 타격, 처치, 코일, 화로, 가속, 발사, 성문 피격, 드레인, 웨이브 클리어, 보스 등장, 게임오버까지 13종.
첫 터치/키 입력에서 AudioContext를 열고(모바일 자동재생 정책 대응), 음소거 상태는 `localStorage`에 저장됩니다.

---

## 3. 기술 스택과 구조

- **TypeScript 5** + **Vite 6** + **HTML5 Canvas 2D** (런타임 의존성 없음)
- **Vitest 3** (+ jsdom: UI/렌더러 스모크 테스트)
- HUD·타이틀·업그레이드 카드·일시정지·게임오버는 DOM/CSS 오버레이로 처리해 캔버스는 게임 필드에만 집중

```
src/
  main.ts               부트스트랩: 레이아웃, 입력(키보드/멀티터치), 고정 스텝 루프, 이벤트→사운드/토스트
  style.css             아케이드 UI·HUD·오버레이 (--u 단위로 보드 크기에 맞춰 스케일)
  game/
    constants.ts        보드 좌표, 플리퍼/게이트/경로/머신 슬롯 정의
    game.ts             세션 상태 머신(타이틀/플레이/업그레이드/일시정지/게임오버) + 고정 스텝 누적
    world.ts            시뮬레이션 본체: 공 물리, 충돌, 몬스터, 머신, 게이트, 이펙트, 이벤트
    ball.ts             공 엔티티
    flipper.ts          회전 플리퍼(각속도 기반 타격)
    monster.ts          몬스터 스탯·경로 이동
    waves.ts            웨이브 구성(종류/수/간격, 5웨이브 보스)
    machines.ts         필드 머신 정의
    upgrades.ts         업그레이드 카드 풀·가중치 추첨·적용
    geometry.ts         원-선분, 원-원 충돌 등 기하 유틸
    rng.ts              시드 기반 난수(재현 가능한 테스트용)
    render.ts           도트 렌더러(225×400 오프스크린 → 정수배 업스케일, 정적 배경 캐시 + 동적 레이어)
    color.ts            색 혼합 유틸(플리퍼 발광 등)
    ui.ts               HUD 동기화와 오버레이 화면
    audio.ts            Web Audio 합성 효과음
  render/
    pixels.ts           도트 격자 유틸(snap·도트 사각형·브레젠험 라인·도트 원·해시 노이즈)
    PixelSpriteFactory.ts  문자열 도트 맵 + 팔레트 키 → 오프스크린 스프라이트, flipX·팔레트 스왑 캐싱
    SpriteSheet.ts      프레임 시트(fps·hold·루프)와 정수 좌표 blit
    sprites.ts          몬스터 4종·보스·공·머신·화염·차원문 도트 맵과 팔레트
    tiles.ts            16×16 도트 지형 타일(잔디·흙길·자갈 경계), 성벽/성문 아치, 가이드 레일, 머신 슬롯
tests/                  geometry / flipper / waves / physics / upgrades / game / ui / render / pixel
```

### 픽셀 아트 파이프라인

1. 게임은 지금도 450 × 800 논리 좌표로 시뮬레이션합니다(물리 수치·충돌 판정 불변).
2. 렌더러는 225 × 400 `pixelCanvas`에 그립니다. 그리기 직전 좌표·크기는 `snap(v) = Math.round(v / 2)`로
   도트 격자에 스냅되므로 반 픽셀에 걸친 도형이 생기지 않습니다.
3. 완성된 도트 캔버스를 디스플레이 캔버스(도트의 정수배)에 `imageSmoothingEnabled = false`로 확대하고,
   CSS에도 `image-rendering: pixelated`를 걸어 모바일 배율에서도 각진 픽셀을 유지합니다.
4. 스프라이트는 `PixelSpriteFactory`가 문자열 도트 맵(`['..11..', ...]`)과 팔레트(`{ '1': '#...' }`)로
   런타임에 생성하고, 같은 키는 캐시합니다. `flipX`(좌우 반전)와 팔레트 스왑(피격 흰색 플래시, 공 원소별
   은/화염/번개/분열)은 별도 캐시 항목으로 관리합니다.
5. 배경(지형·성벽·레일)은 한 번만 그려 캐시하고, 성문 손상 3단계·횃불·차원문·머신·몬스터·공·파티클은
   매 프레임 그립니다. 화면 흔들림도 도트 정수 단위(최대 2도트)로만 움직입니다.

시뮬레이션은 DOM을 전혀 건드리지 않아 Node에서 헤드리스로 돌릴 수 있고, 그래서 물리·웨이브·보상 로직을 단위 테스트로 검증합니다.

---

## 4. 개발

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm test         # Vitest 111개
npm run build    # tsc --noEmit && vite build → dist/
npm run preview  # 빌드 결과 미리보기
```

---

## 5. 배포 (GitHub Pages)

`vite.config.ts`에 `base: './'`가 설정되어 있어, 도메인 루트든 `/<저장소>/` 하위 경로든
빌드 산출물이 그대로 동작합니다. 아래 두 방법 중 하나를 쓰면 됩니다.

### 방법 A — GitHub Actions (권장)

저장소 → **Settings → Pages → Build and deployment → Source: GitHub Actions** 로 바꾼 뒤,
아래 워크플로를 `.github/workflows/deploy.yml`로 추가하고 `main`에 push하면 자동 배포됩니다.

```yaml
name: Deploy to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run build
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

> 이 저장소를 다루는 자동화 도구에는 워크플로 파일 쓰기 권한이 없어 `.github/workflows/`는 커밋되어 있지 않습니다. 위 파일은 저장소 소유자가 직접 추가해야 합니다.

### 방법 B — `gh-pages` 브랜치로 수동 배포

```bash
npm run build
cd dist
git init -q
git add -A
git commit -qm "deploy: build"
git branch -M gh-pages
git remote add origin https://github.com/hcjo1223/Pinball-Defense.git
git push -f origin gh-pages
```

그다음 **Settings → Pages → Source: Deploy from a branch → Branch: `gh-pages` / `(root)`** 로 지정합니다.
잠시 후 `https://hcjo1223.github.io/Pinball-Defense/` 에서 열립니다.

### 방법 C — 정적 호스팅

`dist/` 폴더를 Vercel / Netlify / Cloudflare Pages / OCI+nginx 어디에 올려도 동일하게 동작합니다(빌드 설정: `npm run build`, 출력 디렉터리 `dist`).

---

## 6. 테스트가 검증하는 것

- `geometry` — 원-선분/원-원 충돌, 법선 방향, 관통 깊이, 끝점 처리
- `flipper` — 왕복 각도·각속도, 표면 속도 방향, 길이 업그레이드
- `waves` — 웨이브 구성, 5웨이브 보스 1마리, 난이도 스케일링, 시드 재현성
- `physics` — 중력 적분, 벽/플리퍼 반사와 킥, 드레인·리스폰·성문 페널티, 몬스터 피격/사망/성문 타격, 머신 트리거, 너지 쿨타임, 장시간 시뮬레이션 안정성(NaN·이탈 없음)
- `upgrades` — 카드 풀, 중첩 한도, 슬롯이 꽉 차면 설치 카드 제외, 효과 적용
- `game` — 상태 머신, 웨이브 클리어 → 카드 3장 → 다음 웨이브, 성문 붕괴 → 게임오버, 봇 플레이로 웨이브 1 클리어
- `ui` — 타이틀/플레이/업그레이드/일시정지/게임오버 화면과 HUD 수치
- `render` — 타이틀·전투·이펙트·플리퍼 동작 상태에서 렌더러가 예외 없이 그리는지(가짜 2D 컨텍스트)
