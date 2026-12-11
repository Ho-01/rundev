const copy = {
  ko: {
    skip: "본문으로 건너뛰기",
    navFeatures: "기능",
    navCharacters: "캐릭터",
    navPrivacy: "데이터",
    download: "다운로드",
    latestRelease: "최신 릴리스",
    downloadApp: "설치 파일 받기",
    title: "RunDev — 트레이 앱",
    intro:
      "집중 시간, 급여, AI 도구 사용량을 확인하는 Windows·macOS 트레이 앱입니다.",
    introDetail:
      "필요할 때 트레이를 열어 기록을 확인하고, 짧은 O/X 문제를 풀거나 메모를 남길 수 있습니다. 캐릭터는 화면에 띄우거나 꺼둘 수 있습니다.",
    basicTray: "트레이에서 실행",
    basicAccount: "별도 RunDev 계정 없음",
    basicAI: "AI 도구 연결은 선택",
    sampleScreen: "앱 화면 · 예시 데이터",
    featuresTitle: "앱에서 할 수 있는 일",
    activityTitle: "활동 시간과 급여",
    activityBody:
      "활동으로 인정할 앱을 직접 정하고 집중 시간과 누적 기록을 확인합니다. 집중 시간과 키 입력 횟수로 XP를 쌓고 레벨에 따라 특성 포인트를 받습니다. 급여와 근무 시간을 설정하면 예상 수입도 표시합니다.",
    aiTitle: "AI 도구 사용량",
    aiBody:
      "Codex, Claude Code, Cursor를 선택해 연결할 수 있습니다. 도구마다 제공하는 집계 사용량과 계정 한도를 확인합니다. 연결하지 않아도 다른 기능을 사용할 수 있습니다.",
    learningTitle: "오늘의 3문제",
    learningBody:
      "CS 분야별 O/X 문제를 한 번에 하나씩 풉니다. 해설과 용어 설명, 내 정답률을 확인하고 무한 모드로 더 풀 수 있습니다. 풀던 상태는 기기에 저장됩니다.",
    notesTitle: "마크다운 메모장",
    notesBody:
      "제목, 목록, 체크리스트를 입력하면서 서식을 바로 확인합니다. 항상 위 표시와 가장자리 스냅을 지원하고, 창을 닫아도 작성한 내용은 남습니다.",
    learningCaption: "메인 화면 옆에서 문제풀이",
    learningCaptionDetail: "해설·용어 설명·풀이 기록",
    notesCaption: "따로 띄워두는 메모",
    notesCaptionDetail: "자동 저장·항상 위·가장자리 스냅",
    charactersTitle: "캐릭터와 스킨",
    cat: "코딩 고양이",
    shrimp: "코딩 새우",
    chubby: "뚱냥이",
    vtuber: "핑크 버튜버",
    hacker: "블루 해커",
    charactersBody:
      "캐릭터마다 이동·타자·들고 옮기기 등의 동작과 스킨이 있습니다. 컬렉션에서 외형을 고르면 바로 적용됩니다. 일부 스킨은 활동 시간에 따라 해금됩니다.",
    movementBody:
      "자유롭게 돌아다니거나 마우스 주변에 머물게 할 수 있습니다. ‘글씨 피해 머물기’를 켜면 멈췄을 때 화면의 빈 공간을 찾아 이동합니다. 이 기능은 기본으로 꺼져 있습니다.",
    collectionCaption: "컬렉션에서 외형과 동작 설정",
    privacyTitle: "어떤 데이터를 다루나요?",
    storedTitle: "기기에 저장하는 기록",
    storedBody:
      "활동 시간, 키를 누른 횟수, 연결한 AI 도구의 집계 사용량, 학습 기록과 메모를 기기의 SQLite에 저장합니다. RunDev 계정이나 별도 동기화 서버는 없습니다.",
    contentTitle: "입력 내용과 작업 원문",
    contentBody:
      "키 입력 내용이나 클립보드를 읽지 않습니다. AI 프롬프트·응답 원문과 소스 코드를 활동 기록에 수집하지 않습니다. 메모장에는 직접 작성한 내용만 저장합니다.",
    screenTitle: "선택한 화면 분석",
    screenBody:
      "‘글씨 피해 머물기’를 켠 경우에만 화면을 메모리에서 일시 분석합니다. 화면은 저장하거나 전송하지 않고 사용 후 폐기합니다. 움직이는 동안에는 분석하지 않습니다.",
    networkNote:
      "앱 업데이트 확인과 연결한 AI 도구의 한도 조회에는 네트워크를 사용합니다. 화면 분석 결과나 작업 내용을 RunDev 서버로 보내지 않습니다.",
    downloadTitle: "설치 파일",
    downloadDescription: "운영체제에 맞는 파일을 선택하세요.",
    installNote:
      "macOS 배포본은 아직 공증되지 않았습니다. 처음 실행할 때 보안 안내가 표시될 수 있으니 릴리스의 설치 안내를 확인해 주세요.",
    faqAIQuestion: "AI 도구를 연결해야 사용할 수 있나요?",
    faqAIAnswer:
      "아니요. 활동 기록, 급여, 학습, 메모장과 캐릭터는 AI 도구 연결 없이 사용할 수 있습니다.",
    faqCharacterQuestion: "캐릭터를 화면에 계속 띄워둬야 하나요?",
    faqCharacterAnswer:
      "아니요. 화면 표시를 끄고 트레이만 사용할 수 있습니다. 캐릭터 표시와 마우스 따라다니기는 컬렉션에서 바꿀 수 있습니다.",
    faqSalaryQuestion: "급여 수치는 실제 지급액인가요?",
    faqSalaryAnswer:
      "입력한 급여와 근무 시간을 바탕으로 계산한 예상액입니다. 공휴일·휴가·야간근무·세금은 반영하지 않습니다.",
    changelog: "변경 내역",
    docs: "문서",
    issues: "문제 제보",
    trayAlt: "RunDev 트레이 화면 — 예시 데이터",
    learningAlt: "트레이 옆에서 한 문제씩 푸는 학습 화면",
    notesAlt: "마크다운 메모장 화면",
    collectionAlt: "캐릭터와 스킨을 선택하는 컬렉션 화면",
  },
  en: {
    skip: "Skip to content",
    navFeatures: "Features",
    navCharacters: "Characters",
    navPrivacy: "Data",
    download: "Download",
    latestRelease: "Latest release",
    downloadApp: "Get the app",
    title: "RunDev — Tray app",
    intro:
      "A Windows and macOS tray app for focus time, salary estimates and AI tool usage.",
    introDetail:
      "Open the tray to check your records, answer a short CS question or write a note. Desktop characters can be shown or hidden.",
    basicTray: "Runs in your tray",
    basicAccount: "No RunDev account",
    basicAI: "Optional AI connections",
    sampleScreen: "App screenshot · sample data",
    featuresTitle: "What the app does",
    activityTitle: "Activity time and salary",
    activityBody:
      "Choose which apps count as work. Focus time and key-press counts contribute to XP, with trait points awarded as you level up. Enter your salary and schedule to see estimated earnings.",
    aiTitle: "AI tool usage",
    aiBody:
      "Optionally connect Codex, Claude Code or Cursor to see the usage totals and account limits each tool provides. Other features work without these connections.",
    learningTitle: "Three questions a day",
    learningBody:
      "Answer one CS true-or-false question at a time. Review explanations, terms and your accuracy, or keep practicing in unlimited mode. Your progress stays on your device.",
    notesTitle: "Markdown notes",
    notesBody:
      "Write headings, lists and checklists with formatting applied as you type. Notes support always-on-top and edge snapping. Closing the window keeps your content.",
    learningCaption: "Questions beside the main tray",
    learningCaptionDetail: "Explanations, terms and answer history",
    notesCaption: "A separate notes window",
    notesCaptionDetail: "Autosave, always-on-top and edge snapping",
    charactersTitle: "Characters and skins",
    cat: "Coding Cat",
    shrimp: "Coding Shrimp",
    chubby: "Chubby Cat",
    vtuber: "Pink VTuber",
    hacker: "Blue Hacker",
    charactersBody:
      "Characters have their own movement, typing and held animations, plus selectable skins. Choosing an owned skin applies it immediately. Some skins unlock through activity time.",
    movementBody:
      "Characters can roam or stay near your pointer. The optional quiet-space setting checks for open screen space when they stop. It is off by default.",
    collectionCaption: "Choose appearance and movement in the collection",
    privacyTitle: "What data does it use?",
    storedTitle: "Records on your device",
    storedBody:
      "Activity time, key-press counts, connected AI usage totals, learning progress and notes are stored in local SQLite. There is no RunDev account or separate sync server.",
    contentTitle: "Typing and work content",
    contentBody:
      "The app does not read typed characters or your clipboard. Activity records do not collect raw AI prompts, responses or source code. The notes window saves what you write there.",
    screenTitle: "Optional screen analysis",
    screenBody:
      "Only when quiet-space placement is enabled does the app temporarily analyze a screen image in memory. Images are discarded, not saved or sent anywhere. Analysis stops during movement.",
    networkNote:
      "Update checks and connected AI account-limit requests use the network. Screen-analysis results and work content are not sent to a RunDev server.",
    downloadTitle: "Installers",
    downloadDescription: "Choose the file for your operating system.",
    installNote:
      "The macOS builds are not notarized yet. macOS may show a security notice on first launch; see the installation notes in the release.",
    faqAIQuestion: "Do I have to connect an AI tool?",
    faqAIAnswer:
      "No. Activity records, salary estimates, learning, notes and characters work without AI tool connections.",
    faqCharacterQuestion: "Does a character have to stay on screen?",
    faqCharacterAnswer:
      "No. You can hide the desktop character and use the tray alone. Display and pointer-following settings are in the collection.",
    faqSalaryQuestion: "Are the earnings my actual pay?",
    faqSalaryAnswer:
      "They are estimates based on the salary and working hours you enter. Public holidays, leave, night shifts and taxes are not included.",
    changelog: "Changelog",
    docs: "Documentation",
    issues: "Report an issue",
    trayAlt: "RunDev tray with sample data",
    learningAlt: "One-question learning panel beside the tray",
    notesAlt: "Markdown notes window",
    collectionAlt: "Character and skin selection",
  },
};
const root = document.documentElement;
function preference(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}
function remember(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
let locale = preference(
  "rundev-site-locale",
  navigator.language.toLowerCase().startsWith("ko") ? "ko" : "en",
);
if (!copy[locale]) locale = "ko";
let theme = preference(
  "rundev-site-theme",
  matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
);
if (!["dark", "light"].includes(theme)) theme = "light";
let releaseTag = "";
function render() {
  const text = copy[locale];
  root.lang = locale;
  root.dataset.theme = theme;
  document.title = text.title;
  document.querySelector('meta[name="description"]').content = text.intro;
  document.querySelector('meta[property="og:description"]').content =
    text.intro;
  document.querySelector('meta[name="theme-color"]').content =
    theme === "dark" ? "#151715" : "#f8f8f6";
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    if (text[node.dataset.i18n]) node.textContent = text[node.dataset.i18n];
  });
  document.querySelectorAll("[data-alt]").forEach((node) => {
    node.alt = text[node.dataset.alt];
  });
  if (releaseTag)
    document
      .querySelectorAll("[data-release]")
      .forEach((node) => (node.textContent = releaseTag));
  const lang = document.getElementById("language");
  lang.textContent = locale === "ko" ? "EN" : "KO";
  lang.setAttribute(
    "aria-label",
    locale === "ko" ? "Switch to English" : "한국어로 전환",
  );
  document
    .getElementById("theme")
    .setAttribute(
      "aria-label",
      locale === "ko"
        ? theme === "dark"
          ? "밝은 화면으로 전환"
          : "어두운 화면으로 전환"
        : theme === "dark"
          ? "Switch to light mode"
          : "Switch to dark mode",
    );
}
document.getElementById("language").addEventListener("click", () => {
  locale = locale === "ko" ? "en" : "ko";
  remember("rundev-site-locale", locale);
  render();
});
document.getElementById("theme").addEventListener("click", () => {
  theme = theme === "dark" ? "light" : "dark";
  remember("rundev-site-theme", theme);
  render();
});
render();
// Public, read-only release lookup. Failed API requests keep working release-page links.
async function updateRelease() {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 7000);
  try {
    const response = await fetch(
      "https://api.github.com/repos/Ho-01/rundev/releases/latest",
      {
        signal: abort.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      },
    );
    if (!response.ok) return;
    const release = await response.json();
    if (
      release.draft ||
      release.prerelease ||
      !/^v\d+\.\d+\.\d+$/.test(release.tag_name)
    )
      return;
    releaseTag = release.tag_name;
    const suffixes = {
      windows: "x64-setup.exe",
      arm: "aarch64.dmg",
      intel: "x64.dmg",
    };
    document.querySelectorAll("[data-platform]").forEach((link) => {
      const asset = (release.assets || []).find(
        (asset) =>
          asset.name ===
            `RunDev_${releaseTag.slice(1)}_${suffixes[link.dataset.platform]}` &&
          asset.size > 0,
      );
      if (!asset) return;
      const url = new URL(asset.browser_download_url);
      if (
        url.protocol === "https:" &&
        url.hostname === "github.com" &&
        url.pathname.startsWith(
          `/Ho-01/rundev/releases/download/${releaseTag}/`,
        )
      )
        link.href = url.href;
    });
    render();
  } catch {
    /* Network restrictions and API limits leave the release-page links usable. */
  } finally {
    clearTimeout(timeout);
  }
}
void updateRelease();
