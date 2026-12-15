import showcase from "./showcase.json";
const copy = {
  ko: {
    activityScreenAlt: "급여 설정의 하루 근무시간 막대와 입력 항목 — 예시 데이터",
    aiScreenAlt: "Codex 집계 사용량과 계정 한도 위젯 — 예시 데이터",
    desktopTitle: "화면 위의 캐릭터", demoNote: "동작 예시 · 실제 캐릭터 애셋",
    throwTitle: "잡고, 던지고, 골 넣기",
    throwBody: "캐릭터를 잡아 빠르게 끌었다 놓으면 날아갑니다. 벽에 닿으면 튕기고, 골대 안으로 들어가면 속도와 방향에 맞춰 그물이 늘어납니다.",
    throwAlt: "실제 뚱뚱치즈까스 비행 프레임과 앱의 축구 골대를 배치한 던지기 동작 예시",
    roamTitle: "돌아다니기와 마우스 따라오기",
    roamBody: "자유롭게 돌아다니거나 마우스 주변에서 머물게 할 수 있습니다. 원하면 ‘글씨 피해 머물기’를 켜 빈 공간으로 이동하게 합니다.",
    roamAlt: "우주냥이 화면의 빈 공간에서 마우스 주변으로 이동하는 동작 예시",
    feedTitle: "파일 먹여서 휴지통으로",
    feedBody: "파일을 캐릭터 위로 끌어 놓으면 먹는 동작과 함께 휴지통으로 보냅니다. 영구 삭제가 아니며, 시스템 휴지통에서 복원할 수 있습니다.",
    feedAlt: "예시 파일을 바삭새우에게 끌어 놓아 먹이는 동작 예시",
    showcaseLabel: "캐릭터별 다양한 동작과 스킨", pauseMotion: "움직임 멈추기", resumeMotion: "움직임 재생",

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
    introDetail: "트레이에서 기록을 확인하고, 필요한 위젯만 꺼내 놓거나 메모를 남길 수 있습니다. 캐릭터는 화면에 띄우거나 꺼둘 수 있습니다.",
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
    widgetsTitle: "위젯 서랍",
    widgetsBody: "티어, 활동 시간, 키 입력, AI 도구와 급여 중 원하는 항목만 표시합니다. 토글로 켜고 끄고, 서랍에서 항목을 끌어 순서를 바꿉니다. 표시 설정은 다음 실행에도 유지됩니다.",
    notesTitle: "마크다운 메모장",
    notesBody:
      "제목, 목록, 체크리스트를 입력하면서 서식을 바로 확인합니다. 항상 위 표시와 가장자리 스냅을 지원하고, 창을 닫아도 작성한 내용은 남습니다. 탭으로 메모를 나누고, 원하는 폴더에 .md 파일로 내보낼 수 있습니다.",
    widgetsCaption: "필요한 항목만 보이는 트레이",
    widgetsCaptionDetail: "원클릭 토글 · 드래그 정렬 · 표시 설정 저장",
    notesCaption: "따로 띄워두는 메모",
    notesCaptionDetail: "탭 전환·자동 저장·마크다운 파일 내보내기",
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
    storedBody: "활동 시간, 키를 누른 횟수, 연결한 AI 도구의 집계 사용량과 메모를 기기의 SQLite에 저장합니다. RunDev 계정이나 별도 동기화 서버는 없습니다.",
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
    faqAIAnswer: "아니요. 활동 기록, 급여, 메모장과 캐릭터는 AI 도구 연결 없이 사용할 수 있습니다.",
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
    widgetsAlt: "실제 트레이 옆에 열린 위젯 서랍 화면",
    notesAlt: "마크다운 메모장 화면",
    collectionAlt: "캐릭터와 스킨을 선택하는 컬렉션 화면",
  },
  en: {
    activityScreenAlt: "Salary settings and daily work timeline with sample data",
    aiScreenAlt: "Codex aggregated usage and account limits with sample data",
    desktopTitle: "Characters on your desktop", demoNote: "Action examples · actual character assets",
    throwTitle: "Grab, throw and score",
    throwBody: "Drag a character quickly and release to throw it. It bounces off screen edges, and the goal net stretches with the direction and speed of a scored shot.",
    throwAlt: "Throwing example using actual Cheese Cutlet flight art and the app-rendered goal",
    roamTitle: "Roam or follow your pointer",
    roamBody: "Let characters wander or stay near your pointer. Optional quiet-space placement moves them to open screen space when they settle.",
    roamAlt: "Space Cat moving through open space toward a pointer in an action example",
    feedTitle: "Feed files to the recycle bin",
    feedBody: "Drop a file on a character to send it to the system recycle bin with a feeding animation. Files are not permanently deleted and can be restored from the bin.",
    feedAlt: "An example file being dragged to Crispy Shrimp for its feeding action",
    showcaseLabel: "Skins and movements across the collection", pauseMotion: "Pause motion", resumeMotion: "Play motion",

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
    introDetail: "Open the tray to check your records, choose visible widgets or write a note. Desktop characters can be shown or hidden.",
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
    widgetsTitle: "Widget drawer",
    widgetsBody: "Show the tier, focus time, key count, AI tools and salary widgets you need. Toggle individual items and drag rows in the drawer to change their order. Your layout is restored when you reopen the app.",
    notesTitle: "Markdown notes",
    notesBody:
      "Write headings, lists and checklists with formatting applied as you type. Notes support always-on-top and edge snapping. Closing the window keeps your content. Use tabs for separate notes and export them as .md files to a folder you choose.",
    widgetsCaption: "Choose what appears in the tray",
    widgetsCaptionDetail: "One-click toggles, drag to reorder, saved layout",
    notesCaption: "A separate notes window",
    notesCaptionDetail: "Tabs, autosave and Markdown export",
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
    storedBody: "Activity time, key-press counts, connected AI usage totals and notes are stored in local SQLite. There is no RunDev account or separate sync server.",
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
    faqAIAnswer: "No. Activity records, salary estimates, notes and characters work without AI tool connections.",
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
    widgetsAlt: "Widget drawer beside the RunDev tray",
    notesAlt: "Markdown notes window",
    collectionAlt: "Character and skin selection",
  },
};
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let motionPaused = reducedMotion.matches;
let showcaseItems = [];
function renderShowcaseLabels() {
  const text = copy[locale];
  document.getElementById("motion-toggle").textContent = motionPaused ? text.resumeMotion : text.pauseMotion;
  document.getElementById("motion-toggle").setAttribute("aria-pressed", String(motionPaused));
  showcaseItems.forEach(({ label, entry }) => { label.textContent = entry[locale]; });
}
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
  renderShowcaseLabels();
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

// Two seamless rows; each appearance occurs once before its inaccessible loop copy.
// Only the sheets selected for this visit are loaded. Runtime timings are generated
// from runner-motion.json, with one shared clock and no offscreen animation work.
const marquee = document.getElementById("character-marquee");
const actions = ["typing", "walking", "flying", "held", "feeding"];
const shuffled = [...showcase].sort(() => Math.random() - .5);
for (let row = 0; row < 2; row++) {
  const lane = document.createElement("div"); lane.className = "marquee-lane";
  const track = document.createElement("div"); track.className = "marquee-track";
  const group = document.createElement("div"); group.className = "marquee-group";
  shuffled.slice(row * 6, row * 6 + 6).forEach((entry, i) => {
    const action = actions[(row * 6 + i) % actions.length], clip = entry.actions[action];
    const figure = document.createElement("figure");
    const sprite = document.createElement("div"); sprite.className = `marquee-sprite${entry.soft ? " soft" : ""}`;
    sprite.style.backgroundImage = `url("${import.meta.env.BASE_URL}assets/${clip.file}")`;
    sprite.style.backgroundSize = `${clip.count * 128}px 128px`;
    sprite.setAttribute("aria-hidden", "true");
    const label = document.createElement("figcaption"); label.textContent = entry[locale];
    figure.append(sprite, label); group.append(figure);
    showcaseItems.push({ sprite, label, entry, clip, phase: Math.random() * 3000, previous: -1 });
  });
  const duplicate = group.cloneNode(true); duplicate.setAttribute("aria-hidden", "true");
  track.append(group, duplicate); lane.append(track); marquee.append(lane);
  const clones = duplicate.querySelectorAll(".marquee-sprite");
  showcaseItems.slice(row * 6, row * 6 + 6).forEach((item, i) => { item.clone = clones[i]; item.cloneLabel = clones[i].nextElementSibling; });
}
let inView = false, clock;
function syncMotion() {
  marquee.classList.toggle("motion-paused", motionPaused || !inView || document.hidden);
  cancelAnimationFrame(clock);
  if (!motionPaused && inView && !document.hidden) clock = requestAnimationFrame(animateSprites);
}
function animateSprites(now) {
  for (const item of showcaseItems) {
    const { clip } = item; const total = clip.durations.reduce((a,b) => a+b, 0);
    let time = (now + item.phase) % total, frame = clip.frames[0];
    for (let i = 0; i < clip.frames.length; i++) { if (time < clip.durations[i]) { frame = clip.frames[i]; break; } time -= clip.durations[i]; }
    if (frame !== item.previous) { item.sprite.style.backgroundPosition = item.clone.style.backgroundPosition = `${-128 * frame}px 0`; item.previous = frame; }
  }
  clock = requestAnimationFrame(animateSprites);
}
new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; syncMotion(); }).observe(marquee);
document.addEventListener("visibilitychange", syncMotion);
reducedMotion.addEventListener("change", event => { motionPaused = event.matches; renderShowcaseLabels(); syncMotion(); });
document.getElementById("motion-toggle").addEventListener("click", () => { motionPaused = !motionPaused; renderShowcaseLabels(); syncMotion(); });
// Duplicates remain decorative, but keep their visible translated labels current.
const labelObserver = new MutationObserver(() => showcaseItems.forEach(item => { if(item.cloneLabel.textContent !== item.label.textContent) item.cloneLabel.textContent = item.label.textContent; }));
showcaseItems.forEach(item => labelObserver.observe(item.label, { childList:true }));
renderShowcaseLabels(); syncMotion();
