const els = {
  questionTitle: document.getElementById("question-title"),
  questionSource: document.getElementById("question-source"),
  questionText: document.getElementById("question-text"),
  multipleHint: document.getElementById("multiple-hint"),
  options: document.getElementById("options"),
  feedback: document.getElementById("feedback"),
  score: document.getElementById("score"),
  scoreLabel: document.getElementById("score-label"),
  position: document.getElementById("position"),
  progress: document.getElementById("progress-bar"),
  next: document.getElementById("next"),
  prev: document.getElementById("prev"),
  submit: document.getElementById("submit-answer"),
  finish: document.getElementById("finish-exam"),
  mode: document.getElementById("quiz-mode"),
  modeField: document.getElementById("mode-field"),
  shuffleQuestions: document.getElementById("shuffle-questions"),
  topicLabel: document.getElementById("topic-label"),
  restartAll: document.getElementById("restart-all"),
  restartWrong: document.getElementById("restart-wrong"),
};

const state = {
  questions: [],
  deck: [],
  currentIndex: 0,
  answers: new Map(),
  drafts: new Map(),
};

const EXAM_SIZE = 10;
const QUESTION_MAX_POINTS = 1;
const SHUFFLE_PREFERENCE = "quiz.shuffleQuestions";
const pointFormat = new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 2 });
const topics = new Map([
  ["szamelm", { file: "questions.json", label: "Számelm" }],
  ["telekom", { file: "questions-telekom.json", label: "Telekom" }],
  ["konkurens", { file: "questions-konkurens.json", label: "Konkurens" }],
  ["pai", { file: "questions-pai.json", label: "PAI" }],
  ["dnd", { file: "dnd-questions.json", label: "DND" }],
]);
const params = new URLSearchParams(window.location.search);
const topicKey = params.get("topic")?.toLowerCase();
const topic = topics.get(topicKey) ?? topics.get("szamelm");
const isDnd = topicKey === "dnd";
const isPai = topicKey === "pai";
const questionSources = {
  "dnd-practice": "DND – gyakorlókérdések",
  "dnd-may12": "DND – 2026. május 12-i vizsga",
  "pai-ai": "AI in General",
  "pai-search": "Search",
  "pai-ml": "Machine Learning",
};

const isExam = () => isDnd && els.mode.value === "dnd-exam";
const examInProgress = () => isExam() && state.answers.size === 0;
const isMultiSelect = (q) => isDnd || q.options.filter((option) => option.correct).length > 1;
const formatPoints = (earned, maximum) =>
  `${pointFormat.format(earned)} / ${pointFormat.format(maximum)}`;

const escapeHtml = (text = "") =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const formatMathLike = (text = "") => {
  // Normalizálás: set-különbség jelölésekhez a duplán maradt backslash-eket egyszeresre cseréljük.
  const normalized = text.replace(/\\\\/g, "∖");
  const escaped = escapeHtml(normalized);

  let formatted = escaped;
  formatted = formatted.replace(/\\overline\{([^}]+)\}/g, '<span class="overline">$1</span>');
  formatted = formatted.replace(/([\p{L}\p{N}])_\{([^}]+)\}/gu, "$1<sub>$2</sub>");
  // Általánosabb alsó index, ha az aláírás nem betű/szám (pl. ≤_{p})
  formatted = formatted.replace(/([^\s])_\{([^}]+)\}/g, "$1<sub>$2</sub>");
  formatted = formatted.replace(/([\p{L}\p{N}])_([\p{L}\p{N}]+)/gu, "$1<sub>$2</sub>");
  formatted = formatted.replace(/([\p{L}\p{N}\)\]])\^\{([^}]+)\}/gu, "$1<sup>$2</sup>");
  formatted = formatted.replace(/([\p{L}\p{N}\)\]])\^(\d+)/gu, "$1<sup>$2</sup>");
  formatted = formatted.replace(/\n/g, "<br>");

  return formatted;
};

const setFormattedHtml = (el, text = "") => {
  if (isDnd) {
    el.textContent = text;
    window.renderMathInElement?.(el, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false },
      ],
      throwOnError: false,
    });
    return;
  }
  el.innerHTML = formatMathLike(text);
};

const shuffle = (arr) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

function inBankOrder(questions) {
  const included = new Set(questions);
  return state.questions.filter((q) => included.has(q));
}

async function loadQuestions(file) {
  const res = await fetch(file);
  if (!res.ok) throw new Error(`Nem sikerült betölteni a kérdéseket (${file}, ${res.status})`);
  return res.json();
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.crossOrigin = "anonymous";
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

async function loadMath() {
  const cdn = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/";
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = cdn + "katex.min.css";
  stylesheet.crossOrigin = "anonymous";
  document.head.appendChild(stylesheet);
  try {
    await loadScript(cdn + "katex.min.js");
    await loadScript(cdn + "contrib/auto-render.min.js");
  } catch {
    // The question and its original notation remain readable without KaTeX.
  }
}

async function init() {
  try {
    els.topicLabel.textContent = `Kvíz gyakorlás · ${topic.label}`;
    els.modeField.hidden = !isDnd;
    try {
      els.shuffleQuestions.checked = window.localStorage.getItem(SHUFFLE_PREFERENCE) !== "false";
    } catch {
      // The checkbox still works when browser storage is unavailable.
    }
    if (isPai) {
      for (const el of [els.questionSource, els.questionText, els.multipleHint, els.options, els.feedback]) {
        el.lang = "en";
      }
      els.multipleHint.textContent = "Select all correct answers.";
    }
    if (isDnd && params.get("mode") === "exam") els.mode.value = "dnd-exam";
    const [questions] = await Promise.all([
      loadQuestions(topic.file),
      isDnd ? loadMath() : null,
    ]);
    state.questions = questions;
    els.mode.disabled = false;
    els.shuffleQuestions.disabled = false;
    els.restartAll.disabled = false;
    els.restartWrong.disabled = false;
    restartAll();
  } catch (err) {
    els.questionTitle.textContent = "Hoppá, hiba történt";
    els.questionText.textContent = err.message;
    els.options.innerHTML = "";
    els.next.disabled = true;
    els.prev.disabled = true;
  }
}

function startSession(list) {
  const exam = isExam();
  const shuffleQuestions = els.shuffleQuestions.checked;
  const ordered = exam || shuffleQuestions ? shuffle(list) : list;
  const selected = exam ? ordered.slice(0, EXAM_SIZE) : ordered;
  state.deck = shuffleQuestions ? selected : inBankOrder(selected);
  state.currentIndex = 0;
  state.answers = new Map();
  state.drafts = new Map();
  els.restartAll.textContent = isExam() ? "Új vizsga" : "Újrakezdés (összes)";
  els.restartWrong.hidden = isExam();
  renderQuestion();
}

function changeQuestionOrder() {
  const shuffleQuestions = els.shuffleQuestions.checked;
  try {
    window.localStorage.setItem(SHUFFLE_PREFERENCE, String(shuffleQuestions));
  } catch {
    // Keep the choice for this page even if it cannot be saved.
  }

  const hasProgress = state.currentIndex > 0 || state.answers.size > 0 || state.drafts.size > 0;
  const start = hasProgress ? state.currentIndex + 1 : 0;
  const upcoming = state.deck.slice(start);
  const ordered = shuffleQuestions ? shuffle(upcoming) : inBankOrder(upcoming);
  state.deck = [...state.deck.slice(0, start), ...ordered];
  if (!hasProgress) renderQuestion();
}

function currentQuestion() {
  return state.deck[state.currentIndex];
}

function toggleChoice(q, selected, index, option) {
  const checked = !selected.has(index);
  if (checked) selected.add(index);
  else selected.delete(index);
  if (selected.size) state.drafts.set(q.id, selected);
  else state.drafts.delete(q.id);
  option.classList.toggle("chosen", checked);
  if (examInProgress()) updateStats();
  return checked;
}

function renderQuestion() {
  if (!state.deck.length) {
    els.questionTitle.textContent = "Nincs kérdés";
    setFormattedHtml(els.questionText, "Adj hozzá kérdéseket a questions.json fájlba.");
    els.options.innerHTML = "";
    els.feedback.innerHTML = "";
    els.questionSource.hidden = true;
    els.multipleHint.hidden = true;
    els.submit.hidden = true;
    els.submit.disabled = true;
    els.finish.hidden = true;
    els.finish.disabled = true;
    els.next.disabled = true;
    els.prev.disabled = true;
    updateStats();
    return;
  }

  const q = currentQuestion();
  const answer = state.answers.get(q.id);
  const selected = answer?.selected ?? state.drafts.get(q.id) ?? new Set();
  const source = questionSources[q.bank];
  const takingExam = examInProgress();
  const multiSelect = isMultiSelect(q);

  els.questionTitle.textContent = `Kérdés ${state.currentIndex + 1}`;
  els.questionSource.hidden = !source;
  if (source) {
    if (isPai) {
      els.questionSource.textContent = `${source} · questions.pdf, p. ${q.sourcePage}, Q${q.sourceQuestion}`;
    } else {
      els.questionSource.textContent = q.sourcePage
        ? `${source} · PDF ${q.sourcePage}. oldal, ${q.sourceQuestion}. kérdés`
        : source;
    }
  }
  setFormattedHtml(els.questionText, q.question);
  els.multipleHint.hidden = !(isDnd && q.bank !== "dnd-may12") && !(isPai && multiSelect);
  els.options.innerHTML = "";

  q.options.forEach((opt, idx) => {
    const option = document.createElement(isDnd ? "label" : "button");
    option.className = "option";
    option.classList.toggle("chosen", selected.has(idx));
    option.classList.toggle("correct", !!answer && opt.correct);
    option.classList.toggle("wrong", !!answer && selected.has(idx) && !opt.correct);

    if (isDnd) {
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = selected.has(idx);
      checkbox.disabled = !!answer;
      checkbox.addEventListener("change", () => toggleChoice(q, selected, idx, option));

      const content = document.createElement("span");
      content.className = "option-text";
      setFormattedHtml(content, opt.text || "—");
      option.append(checkbox, content);
    } else {
      option.type = "button";
      option.disabled = !!answer;
      setFormattedHtml(option, opt.text || "—");
      if (multiSelect) {
        option.setAttribute("aria-pressed", selected.has(idx));
        option.addEventListener("click", () => {
          option.setAttribute("aria-pressed", toggleChoice(q, selected, idx, option));
        });
      } else {
        option.addEventListener("click", () => handleAnswer(new Set([idx])));
      }
    }
    els.options.appendChild(option);
  });

  els.prev.disabled = state.currentIndex === 0;
  const lastQuestion = state.currentIndex === state.deck.length - 1;
  const checkWithNext = !isDnd && multiSelect && !answer;
  els.next.textContent = checkWithNext ? "Ellenőrzés" : "Következő";
  els.next.disabled = isExam() ? lastQuestion : !answer && !checkWithNext;
  els.submit.hidden = !isDnd || isExam();
  els.submit.disabled = !!answer || els.submit.hidden;
  els.finish.hidden = !takingExam;
  els.finish.disabled = !takingExam;
  setFormattedHtml(els.feedback, answer ? feedbackMessage(q, answer) : "");
  updateStats();
}

function gradeAnswer(q, selected = new Set()) {
  if (!selected.size) return { selected, points: 0 };

  const mistakes = q.options.filter((opt, idx) => opt.correct !== selected.has(idx)).length;
  let points = 0;
  if (mistakes === 0) points = QUESTION_MAX_POINTS;
  else if (isDnd && mistakes === 1) points = QUESTION_MAX_POINTS / 2;
  return { selected, points };
}

function handleAnswer(selected) {
  const q = currentQuestion();
  if (!q || isExam() || state.answers.has(q.id)) return;
  state.answers.set(q.id, gradeAnswer(q, selected));
  state.drafts.delete(q.id);
  renderQuestion();
  els.next.focus();
}

function finishExam() {
  if (!examInProgress() || !state.deck.length) return;
  for (const q of state.deck) {
    state.answers.set(q.id, gradeAnswer(q, state.drafts.get(q.id)));
  }
  state.drafts.clear();
  state.currentIndex = 0;
  renderQuestion();
  els.next.focus();
}

function feedbackMessage(q, answer) {
  const correctTexts = q.options.filter((o) => o.correct).map((o) => o.text);
  const correctMessage = isPai ? "Correct!" : "Helyes válasz!";
  const answerLabel = isPai ? "Correct answer" : "Helyes megoldás";
  const result = answer.points === QUESTION_MAX_POINTS
    ? correctMessage
    : `${answerLabel}: ${correctTexts.join(" | ")}`;
  const base = isDnd
    ? `${formatPoints(answer.points, QUESTION_MAX_POINTS)} pont\n${result}`
    : result;
  const explanation = typeof q.explanation === "string" ? q.explanation.trim() : "";
  if (!explanation) return base;
  const explanationLabel = isPai ? "Explanation" : "Magyarázat";
  return `${base}\n\n${explanationLabel}: ${explanation}`;
}

function updateStats() {
  const total = state.deck.length;
  const takingExam = examInProgress();
  const answered = takingExam ? state.drafts.size : state.answers.size;
  if (takingExam) {
    els.scoreLabel.textContent = "Megválaszolt / összes";
    els.score.textContent = `${answered} / ${total}`;
  } else {
    const points = Array.from(state.answers.values()).reduce((sum, answer) => sum + answer.points, 0);
    els.scoreLabel.textContent = isDnd ? "Pontszám" : "Helyes / összes";
    els.score.textContent = formatPoints(points, total * QUESTION_MAX_POINTS);
  }
  els.position.textContent = `${total ? state.currentIndex + 1 : 0} / ${total}`;
  els.progress.style.width = `${total ? (answered / total) * 100 : 0}%`;
}

function goNext() {
  const q = currentQuestion();
  if (!isDnd && q && isMultiSelect(q) && !state.answers.has(q.id)) {
    handleAnswer(state.drafts.get(q.id));
    return;
  }
  if (state.currentIndex < state.deck.length - 1) {
    state.currentIndex += 1;
    renderQuestion();
  } else {
    setFormattedHtml(
      els.feedback,
      "Végigértél ezen a körön. Újrakezdés gombokkal választhatsz új paklit."
    );
  }
}

function goPrev() {
  if (state.currentIndex > 0) {
    state.currentIndex -= 1;
    renderQuestion();
  }
}

function restartAll() {
  const questions = isExam()
    ? state.questions.filter((q) => q.bank === "dnd-may12")
    : state.questions;
  startSession(questions);
}

function restartWrong() {
  if (isExam()) return;
  if (!state.answers.size) {
    setFormattedHtml(
      els.feedback,
      "Előbb válaszolj néhány kérdésre, hogy legyen hibás lista."
    );
    return;
  }
  const subset = state.deck.filter((q) => {
    const answer = state.answers.get(q.id);
    return answer && answer.points < QUESTION_MAX_POINTS;
  });
  if (!subset.length) {
    setFormattedHtml(
      els.feedback,
      "Nincs hibás válasz ebből a körből, menj végig az összesen."
    );
    return;
  }
  startSession(subset);
}

els.next.addEventListener("click", goNext);
els.prev.addEventListener("click", goPrev);
els.submit.addEventListener("click", () => handleAnswer(state.drafts.get(currentQuestion()?.id)));
els.finish.addEventListener("click", finishExam);
els.mode.addEventListener("change", () => {
  const url = new URL(window.location.href);
  if (isExam()) url.searchParams.set("mode", "exam");
  else url.searchParams.delete("mode");
  window.history.replaceState(null, "", url);
  restartAll();
});
els.shuffleQuestions.addEventListener("change", changeQuestionOrder);
els.restartAll.addEventListener("click", restartAll);
els.restartWrong.addEventListener("click", restartWrong);

init();
