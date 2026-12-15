# RunDev website

RunDev 데스크톱 앱과 빌드 경계를 공유하지 않는 GitHub Pages 전용 정적 사이트다.

```powershell
npm.cmd ci --prefix website
npm.cmd run dev --prefix website
npm.cmd run build --prefix website
```

- 홈페이지 소스: `website/src/`
- 홈페이지 공개 에셋: `website/public/`
- 홈페이지 빌드 결과: `website/dist/`
- 배포: `.github/workflows/pages.yml`

루트의 `npm.cmd run build`와 Tauri 빌드는 이 디렉터리를 읽지 않는다. 반대로
홈페이지는 루트 `src/`, `src-tauri/`, `docs/`를 import하거나 빌드 입력으로 사용하지
않는다. 제품 이미지가 바뀌면 필요한 파일만 `website/public/assets/`에 명시적으로
복사한다.

현재 소개는 활동·급여, AI 집계, 위젯 서랍, 메모장과 다섯 캐릭터의 전체 스킨을 다룬다. 장식용
제품 모형 대신 예시 데이터로 캡처한 실제 UI 이미지를 쓴다. 위젯 서랍·메모 이미지는
브라우저 미리보기에서만 만들며 사용자 SQLite나 실제 화면 캡처를 사용하지 않는다.

버전 표시와 OS별 설치 링크는 공개 GitHub Releases의 latest 응답에서 읽는다.
요청 실패·API 제한 시에는 최신 릴리스 페이지 링크를 유지한다. 버전명을 페이지에
고정하지 않는다. 언어·테마 설정 외 방문자 데이터를 저장하거나 전송하지 않는다.

GitHub 프로젝트 Pages 기본 경로는 `/rundev/`다. 사용자·조직 Pages 또는 사용자
도메인으로 옮길 때는 배포 워크플로의 `SITE_BASE_PATH`를 `/`로 변경한다.


## 제품 화면 갱신

앱 브라우저 미리보기를 실행한 뒤 루트에서 다음 명령으로 로즈 기본 테마의
화면과 전체 스킨 동작 시트를 생성한다. 루트 개발 의존성만 사용한다.

```powershell
npm.cmd run dev
# 별도 터미널 (기본 미리보기 주소 127.0.0.1:1420)
node scripts/generate-website-assets.mjs
```

다른 포트는 `RUNDEV_PREVIEW_URL` 환경변수로 지정한다. 실제 사용자 DB·화면은
읽지 않으며 예시 데이터만 캡처한다. 파일 먹이기·이동·던지기 이미지는 실제
런타임 애셋과 앱이 렌더링한 골대를 배치한 **동작 예시**로 표기한다.
`showcase.json`과 128px 동작 시트는 승인된 전체 외형을 포함하고,
`runner-motion.json`의 프레임 순서·시간을 따른다. 사이트 빌드에서는 생성기를
실행하지 않는다. 두 줄 띠는 화면 밖·백그라운드에서 멈추고 정지 버튼과
운영체제의 동작 줄이기 설정을 지원한다.
