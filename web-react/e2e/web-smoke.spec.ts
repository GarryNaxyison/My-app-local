import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { appCopy, appLocaleCodes } from "../src/lib/i18n";
import { learningTopicCopy } from "../src/lib/learningTopicCopy";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  "base64",
);

const zoomViewportMatrix = [
  { zoom: "80%", desktop: { width: 1800, height: 1125 }, mobile: { width: 488, height: 1055 } },
  { zoom: "100%", desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } },
  { zoom: "125%", desktop: { width: 1152, height: 720 }, mobile: { width: 312, height: 675 } },
  { zoom: "150%", desktop: { width: 960, height: 600 }, mobile: { width: 260, height: 563 } },
  { zoom: "200%", desktop: { width: 720, height: 450 }, mobile: { width: 195, height: 422 } },
] as const;

const longPronunciationCheckPayload = {
  transcript: "better than most people would expect from a difficult presentation",
  pronunciation: {
    score: 68,
    accent_strength: 24,
    fluency: 74,
    feedback: "Your pronunciation is clear, but confidence is low. Keep a steady pace and speak with slightly more volume throughout the sentence.",
    stress: "Keep the primary stress clear in presentation and difficult, then finish the sentence without dropping the final consonants.",
    rhythm: "Connect better than most people smoothly so the phrase has one steady rhythm instead of several short pauses.",
    intonation: "Let the final phrase fall naturally to show that the statement is complete and confident.",
    problem_words: [
      { word: "better", confidence: 0.65, issue: "low_confidence", tip: "Focus on the tt sound; in American English it becomes a quick d, like bed-der." },
      { word: "than", confidence: 0.68, issue: "low_confidence", tip: "Voice the th by placing the tongue gently between the teeth and vibrating the vocal cords." },
      { word: "most", confidence: 0.61, issue: "missing", tip: "Keep the final t audible before moving into the next word." },
      { word: "people", confidence: 0.57, issue: "low_confidence", tip: "Keep both syllables distinct instead of shortening the vowel in the first syllable." },
      { word: "expect", confidence: 0.54, issue: "low_confidence", tip: "Stress the second syllable and release the final ct clearly." },
      { word: "presentation", confidence: 0.49, issue: "low_confidence", tip: "Use the long ay sound in the stressed syllable and keep every remaining syllable audible." },
    ],
    phoneme_issues: [
      { word: "better", expected_sound: "/t/", heard_sound: "/d/", confidence: 0.65, tip: "Use a quick flap without pausing between the vowels." },
      { word: "than", expected_sound: "/dh/", heard_sound: "/z/", confidence: 0.68, tip: "Keep the tongue visible between the teeth for the voiced th." },
      { word: "expect", expected_sound: "/kt/", heard_sound: "/k/", confidence: 0.54, tip: "Release the final consonant cluster before the next word." },
    ],
    tips: [
      "Practice better than as one connected phrase without pausing between the words.",
      "Repeat the sentence at a slower speed, then increase the tempo while keeping each final consonant audible.",
      "Record the sentence once at a comfortable volume and once slightly louder to build a steadier delivery.",
      "Listen back for every stressed syllable before trying the full sentence again.",
      "Use one breath group for most people would expect so the middle of the sentence remains connected.",
    ],
  },
  correction_audio_text: "Better than most people would expect from a difficult presentation.",
};

const ru = (key: string, fallback = key) => appCopy("ru", key, fallback);
const mojibakePattern = /пїЅ|Гђ|Г‘|\u0420[\u201a\u0403\u201e\u2026\u2020\u2021\u20ac\u2030\u0409\u2039\u040a\u040b\u040f]|\u0421[\u201a\u0403\u201e\u2026\u2020\u2021\u20ac\u2030\u0409\u2039\u040a\u040b\u040f]/u;

const broadMojibakePattern = /РїС—Р…|Р“С’|Р“вЂ|РЎвЂ№|Р±В»|Р±С”|Р±С—/u;

const vocabularyItems = Array.from({ length: 12 }, (_, index) => ({
  id: `word-${index + 1}`,
  word: `travel-word-${index + 1}`,
  translation: index === 2 ? "самолётостроение" : `слово ${index + 1}`,
  example: `Example sentence ${index + 1}`,
}));

const referralInvitees = Array.from({ length: 11 }, (_, index) => ({
  id: 9000 + index,
  name: `ref-user-${index + 1}`,
  level: index % 3 === 0 ? "B1" : "A2",
  xp_level: index + 1,
  xp: 120 + index * 35,
  reached_level_3: index % 2 === 0,
  level_rewarded: index % 2 === 0,
  earned: index % 2 === 0 ? "150 RUB" : "0 RUB",
  joined_at: "2026-05-26T10:00:00Z",
}));

const mistakeItems = Array.from({ length: 18 }, (_, index) => ({
  index,
  word: `wrong phrase ${index + 1}`,
  correction: `Correct phrase ${index + 1}.`,
  explanation: index % 2 === 0 ? "Use the verb and article." : "Word order needs correction.",
}));

const roleplayScenarioIds = [
  "restaurant",
  "work",
  "travel",
  "exam",
  "small-talk",
  "hotel",
  "shopping",
  "doctor",
  "job-interview",
  "bank",
];

const leaderboardItems = Array.from({ length: 12 }, (_, index) => ({
  name: index === 0 ? "Irina" : `Learner ${index + 1}`,
  score: 520 - index * 23,
  rating_points: 520 - index * 23,
  xp: 1200 - index * 35,
  words: 42 - index,
  mistakes: index % 3,
  level: index % 2 === 0 ? "B1" : "A2",
  languages: ["en", "es", "de"],
}));

const phrasebookSeed = [
  {
    id: "seed-phrase",
    phrase: "I have a reservation under the name Ivan Petrov.",
    translation: "У меня бронь на имя Иван Петров.",
    source: "lesson",
    language: "en",
    createdAt: new Date().toISOString(),
  },
];

const sessionPayload = {
  authenticated: true,
  account: { login: "demor22", password_set: true, profile_ready: true },
  user: {
    interface_language: "ru",
    learning_language: "en",
    telegram_linked: true,
    telegram_account: { id: 185156683, name: "demor22" },
    level: "A2",
    plan: "free",
    premium: false,
    xp: 635,
    xp_level: 9,
    xp_title: "Алхимик фраз",
    xp_current: 58,
    xp_needed: 100,
    lessons_today: 1,
    lesson_limit: 1,
    practice_today: 1,
    practice_limit: 1,
    voice_today: 0,
    voice_limit: 0,
    lesson_count: 12,
    practice_count: 9,
    word_game_count: 5,
    learned_words: 24,
    mistakes: 2,
    invited_count: 11,
    referral_balance_kopecks: 30000,
    referral_code: "DEMO22",
    referral_link: "https://t.me/NERIVAapp_bot?start=ref_DEMO22",
    referral_invitees: referralInvitees,
    phrasebook: phrasebookSeed,
  },
  interface_languages: appLocaleCodes.map((code) => ({ code, native_name: code.toUpperCase() })),
  learning_languages: [{ code: "en", native_name: "English" }],
  premium_plans: [
    { product: "premium_month", title: "Premium 30 дней", days_label: "6 AI audio actions per day", rub_price: "300" },
    { product: "platinum_month", title: "Platinum 30 дней", days_label: "18 AI audio actions per day", rub_price: "590" },
  ],
  yookassa_enabled: true,
  telegram_login_bot: "neriva_app",
};

const legacyPhrasebookSeed = [
  {
    id: "seed-phrase",
    phrase: "I have a reservation under the name Ivan Petrov.",
    translation: "У меня бронь на имя Иван Петров.",
    source: "lesson",
    language: "en",
    createdAt: new Date().toISOString(),
  },
];

const paymentHistorySeed = [
  {
    id: "pending-card",
    date: "2026-05-26T09:00:00Z",
    plan: "Premium 30 дней",
    period: "Месяц",
    amount: "300 RUB",
    method: "Bank card",
    status: "pending",
  },
  {
    id: "created-card",
    date: "2026-05-26T09:05:00Z",
    plan: "Platinum 30 дней",
    period: "Месяц",
    amount: "590 RUB",
    method: "Bank card",
    status: "created",
  },
  {
    id: "paid-card",
    date: "2026-05-26T09:10:00Z",
    plan: "Premium 30 дней",
    period: "Месяц",
    amount: "300 RUB",
    method: "Bank card",
    status: "paid",
  },
];

let testSessionPayloadOverride: typeof sessionPayload | null = null;
let testPhrasebookItemsOverride: unknown[] | null = null;

async function mockApi(page: Page) {
  await page.route("**/api/learning-events", (route) => route.fulfill({ json: { stored: true } }));
  await page.route("**/api/mistakes/transfer", (route) => route.fulfill({ json: { completed: 0, completed_last_7_days: 0 } }));
  await page.route(/\/api\/learning-reviews(?:\?|$)/, (route) => route.fulfill({ json: { items: [] } }));
  await page.addInitScript(
    ({ phrases, payments }) => {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.getRegistrations().then((registrations) => {
          registrations.forEach((registration) => registration.unregister());
        });
      }
      if ("caches" in window) {
        caches.keys().then((keys) => {
          keys.forEach((key) => caches.delete(key));
        });
      }
      if (localStorage.getItem("poliglot-test-show-onboarding") === "1") {
        localStorage.removeItem("poliglot-onboarding-v2:demor22");
      } else {
        localStorage.setItem("poliglot-onboarding-v2:demor22", JSON.stringify({ completed_at: new Date().toISOString() }));
      }
      localStorage.setItem("poliglot-phrasebook-v2:demor22", JSON.stringify(phrases));
      localStorage.setItem("poliglot-payment-history-v2:demor22", JSON.stringify(payments));
      if (localStorage.getItem("poliglot-test-show-cookie-banner") === "1") {
        localStorage.removeItem("poliglot-app-cookie-consent");
      } else {
        localStorage.setItem("poliglot-app-cookie-consent", "necessary");
      }
      localStorage.removeItem("poliglot-offline-deck-v2");
      if (sessionStorage.getItem("poliglot-test-nav-reset-v2") !== "1") {
        localStorage.removeItem("poliglot-mobile-nav-v2:demor22");
        localStorage.removeItem("poliglot-mobile-nav-more-v2:demor22");
        localStorage.removeItem("poliglot-mobile-nav-rail-v2:demor22");
        sessionStorage.setItem("poliglot-test-nav-reset-v2", "1");
      }
    },
    { phrases: phrasebookSeed, payments: paymentHistorySeed },
  );

  const wordRounds = [
    {
      prompt: "яблоко",
      correct: "en:apple",
      options: [
        { id: "en:apple", text: "apple" },
        { id: "en:station", text: "station" },
        { id: "en:ticket", text: "ticket" },
        { id: "en:coffee", text: "coffee" },
      ],
    },
    {
      prompt: "поезд",
      correct: "en:train",
      options: [
        { id: "en:train", text: "train" },
        { id: "en:window", text: "window" },
        { id: "en:meeting", text: "meeting" },
        { id: "en:market", text: "market" },
      ],
    },
  ];
  let wordRoundIndex = 0;
  let tutorCompleteCount = 0;

  await page.route("**/app/assets/**", (route) => {
    const request = route.request();
    const assetPath = new URL(request.url()).pathname.toLowerCase();
    if (request.resourceType() === "image" || /\.(avif|gif|ico|jpe?g|png|svg|webp)$/.test(assetPath)) {
      return route.fulfill({ status: 200, contentType: "image/png", body: png });
    }
    return route.continue();
  });
  await page.route("**/api/session", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(testSessionPayloadOverride || sessionPayload) }));
  await page.route("**/api/settings", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sessionPayload) }));
  await page.route("**/api/navigation-layout", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sessionPayload) }));
  const aiTutorLesson = {
    title: "AI Репетитор",
    level: "A1",
    target_language: "en",
    interface_language: "ru",
    theme: "Утренняя рутина",
    lesson_goal: "Понять короткую историю и составить 2-3 предложения о своей рутине.",
    story: {
      text_target: "Mia wakes up at seven. She gets ready quickly. She eats breakfast. She leaves home at eight. She starts work at nine.",
      audio_text_target: "Mia wakes up at seven. She gets ready quickly. She eats breakfast. She leaves home at eight. She starts work at nine.",
    },
    words: [
      { id: "w1", target: "wake up", interface_translation: "просыпаться", example_sentence_target: "I wake up early on weekdays.", audio_text_target: "wake up", example_audio_text_target: "I wake up early on weekdays." },
      { id: "w2", target: "get ready", interface_translation: "собираться", example_sentence_target: "I get ready in ten minutes.", audio_text_target: "get ready", example_audio_text_target: "I get ready in ten minutes." },
      { id: "w3", target: "routine", interface_translation: "рутина", example_sentence_target: "My morning routine is simple.", audio_text_target: "routine", example_audio_text_target: "My morning routine is simple." },
      { id: "w4", target: "leave", interface_translation: "уходить", example_sentence_target: "I leave home at eight.", audio_text_target: "leave", example_audio_text_target: "I leave home at eight." },
      { id: "w5", target: "breakfast", interface_translation: "завтрак", example_sentence_target: "I eat breakfast at home.", audio_text_target: "breakfast", example_audio_text_target: "I eat breakfast at home." },
      { id: "w6", target: "work", interface_translation: "работа", example_sentence_target: "I start work at nine.", audio_text_target: "work", example_audio_text_target: "I start work at nine." },
    ],
    comprehension_questions: [
      { id: "q1", question_target: "What time does the person wake up?", expected_points: ["seven"] },
      { id: "q2", question_target: "What does the person eat?", expected_points: ["breakfast"] },
      { id: "q3", question_target: "What time does work start?", expected_points: ["nine"] },
    ],
    production_task: {
      instruction_interface: "Напишите 2-3 предложения о своей утренней рутине.",
      required_word_count: 3,
      sentence_count: "2-3",
      recommendations_interface: ["Повторите wake up, get ready и leave завтра."],
    },
  };
  const aiTutorStages = [
    "story_intro",
    "retell",
    "question_1",
    "question_2",
    "question_3",
    "word_learn_1",
    "word_learn_2",
    "word_learn_3",
    "word_learn_4",
    "word_learn_5",
    "word_learn_6",
    "word_recall_1",
    "word_recall_2",
    "word_recall_3",
    "word_recall_4",
    "word_recall_5",
    "word_recall_6",
    "production",
    "lesson_feedback",
    "review_schedule",
    "complete",
  ];
  let aiTutorStage = "story_intro";
  const aiTutorStep = (stage: string) => {
    const wordMatch = stage.match(/^word_(learn|recall)_(\d+)$/);
    const questionMatch = stage.match(/^question_(\d+)$/);
    const base: Record<string, unknown> = { stage, lesson: aiTutorLesson };
    if (stage === "story_intro") return { ...base, kind: "story", title: aiTutorLesson.title, instruction: aiTutorLesson.lesson_goal };
    if (stage === "retell") return { ...base, kind: "free_text", title: "Retell", instruction: "Расскажите историю своими словами." };
    if (questionMatch) {
      const question = aiTutorLesson.comprehension_questions[Number(questionMatch[1]) - 1];
      return { ...base, kind: "free_text", title: `Question ${questionMatch[1]}`, instruction: question.question_target, question };
    }
    if (wordMatch) {
      const index = Number(wordMatch[2]) - 1;
      const word = aiTutorLesson.words[index];
      if (wordMatch[1] === "learn") return { ...base, kind: "word_learn", title: word.target, instruction: word.interface_translation, word };
      const options = [
        aiTutorLesson.words[(index + 2) % aiTutorLesson.words.length],
        word,
        aiTutorLesson.words[(index + 3) % aiTutorLesson.words.length],
        aiTutorLesson.words[(index + 1) % aiTutorLesson.words.length],
      ].map((item) => ({ id: item.id, text: item.target }));
      return { ...base, kind: "word_recall", title: word.interface_translation, instruction: "Вспомните слово.", word, options };
    }
    if (stage === "production") return { ...base, kind: "free_text", title: "Your sentences", instruction: aiTutorLesson.production_task.instruction_interface };
    if (stage === "lesson_feedback") return { ...base, kind: "rating", title: "Lesson feedback", instruction: "How did this lesson feel?", options: ["easy", "good", "hard", "bad"].map((id) => ({ id, text: id.replace("_", " ") })) };
    if (stage === "review_schedule") return { ...base, kind: "review", title: "Review", instruction: "Choose review time.", options: ["tomorrow", "3_days", "1_week", "no_review"].map((id) => ({ id, text: id.replace("_", " ") })) };
    return { ...base, kind: "complete", title: "Complete", instruction: "Lesson complete." };
  };
  const aiTutorResponse = (feedback: Record<string, unknown> = {}) => {
    const complete = aiTutorStage === "complete";
    const baseUser = (testSessionPayloadOverride || sessionPayload).user;
    const awarded = complete ? 40 : 0;
    return {
      session: { id: "session-ai-tutor", current_stage: aiTutorStage, status: complete ? "complete" : "active" },
      lesson: aiTutorLesson,
      lesson_status: "approved",
      current_stage: aiTutorStage,
      next_step: aiTutorStep(aiTutorStage),
      feedback,
      ...(awarded ? { xp: awarded, reward_xp: awarded, reward_title: "AI Tutor" } : {}),
      user: awarded ? { ...baseUser, xp: Number(baseUser.xp || 0) + awarded, xp_current: Number(baseUser.xp_current || 0) + awarded } : baseUser,
    };
  };
  await page.route("**/api/ai-tutor/start", (route) => {
    aiTutorStage = "story_intro";
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(aiTutorResponse()) });
  });
  await page.route("**/api/ai-tutor/session", (route) => aiTutorStage === "complete"
    ? route.fulfill({ status: 404, json: { error: { code: "tutor_session_unavailable" } } })
    : route.fulfill({ json: { ...aiTutorResponse(), feedback: null } }));
  await page.route("**/api/ai-tutor/completed", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            session_id: "session-ai-tutor-completed",
            lesson_id: "lesson-ai-tutor-morning",
            title: aiTutorLesson.title,
            topic: aiTutorLesson.theme,
            level: aiTutorLesson.level,
            completed_at: "2026-06-12T12:00:00Z",
            lesson: aiTutorLesson,
          },
        ],
        total: 1,
      }),
    }),
  );
  await page.route("**/api/ai-tutor/answer", async (route) => {
    const body = route.request().postDataJSON() as { text?: string; choice?: string };
    if (aiTutorStage === "production" && String(body.text || "").split(/[.!?]+/).map((part) => part.trim()).filter(Boolean).length < 2) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(aiTutorResponse({ ok: false, message: "Напишите минимум два полных предложения, чтобы продолжить." })),
      });
    }
    const currentIndex = aiTutorStages.indexOf(aiTutorStage);
    aiTutorStage = aiTutorStages[Math.min(currentIndex + 1, aiTutorStages.length - 1)];
    const feedback = aiTutorStage === "lesson_feedback"
      ? { ok: true, message: "Повторите wake up завтра.", json: JSON.stringify({ corrected_version_target: "I wake up at seven. I get ready quickly.", recommendations_interface: ["Повторите wake up завтра."], mistakes: [{ correction: "I wake up at seven.", explanation: "Use at + time." }] }) }
      : { ok: true, message: "Ответ сохранён" };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(aiTutorResponse(feedback)) });
  });
  await page.route("**/api/ai-tutor/review", async (route) => {
    aiTutorStage = "complete";
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(aiTutorResponse({ ok: true, message: "Повторение запланировано" })) });
  });
  await page.route("**/api/ai-tutor/finish", async (route) => {
    aiTutorStage = "complete";
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(aiTutorResponse({ ok: true, message: "Урок завершён" })) });
  });
  await page.route("**/api/words/next", (route) => {
    const round = wordRounds[wordRoundIndex % wordRounds.length];
    wordRoundIndex += 1;
    const correctOption = round.options.find((option) => option.id === round.correct);
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        empty: false,
        prompt: round.prompt,
        context: "Pick the target-language word.",
        direction: "RU -> EN",
        options: round.options,
        correct_answer_id: round.correct,
        instruction: "Choose answer",
        word_id: round.correct,
        word: correctOption?.text,
        translation: round.prompt,
        reportable: true,
      }),
    });
  });
  await page.route("**/api/words/report", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, word_report: { id: "report-word-test" } }),
    }),
  );
  await page.route("**/api/words/answer", async (route) => {
    const answer = route.request().postDataJSON();
    const answerId = String(answer.answer_id || "");
    const isTrain = answerId.includes("train");
    const correct = answerId.includes("apple") || isTrain;
    const word = isTrain ? "train" : "apple";
    const translation = isTrain ? "\u043f\u043e\u0435\u0437\u0434" : "\u044f\u0431\u043b\u043e\u043a\u043e";
    const example = isTrain ? "I caught the train." : "I bought an apple.";
    const exampleTranslation = isTrain ? "\u042f \u0443\u0441\u043f\u0435\u043b \u043d\u0430 \u043f\u043e\u0435\u0437\u0434." : "\u042f \u043a\u0443\u043f\u0438\u043b \u044f\u0431\u043b\u043e\u043a\u043e.";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        correct,
        learned: correct,
        total: 1,
        word_id: answerId,
        word: correct ? word : "",
        translation,
        context: "Saved.",
        example,
        example_translation: exampleTranslation,
        xp: correct ? 15 : 0,
        user: correct ? { ...sessionPayload.user, xp: sessionPayload.user.xp + 15 } : sessionPayload.user,
      }),
    });
  });
  await page.route("**/api/word-game/next", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        empty: false,
        prompt: "\u044f\u0431\u043b\u043e\u043a\u043e",
        context: "Pick the learned target-language word.",
        direction: "RU -> EN",
        options: [
          { id: "en:apple", text: "apple" },
          { id: "en:station", text: "station" },
          { id: "en:ticket", text: "ticket" },
          { id: "en:coffee", text: "coffee" },
        ],
        correct_answer_id: "en:apple",
        instruction: "Choose answer",
        word_id: "en:apple",
        word: "apple",
        translation: "\u044f\u0431\u043b\u043e\u043a\u043e",
      }),
    }),
  );
  await page.route("**/api/word-game/answer", async (route) => {
    const answer = route.request().postDataJSON();
    const answerId = String(answer.answer_id || "");
    const correct = answerId === "en:apple";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        correct,
        word_id: "en:apple",
        word: "apple",
        translation: "\u044f\u0431\u043b\u043e\u043a\u043e",
        context: correct ? "Reviewed." : "Try again.",
        example: "I bought an apple.",
        xp: correct ? 5 : 0,
        user: correct ? { ...sessionPayload.user, xp: sessionPayload.user.xp + 5 } : sessionPayload.user,
      }),
    });
  });
  await page.route("**/api/vocabulary**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: vocabularyItems, page: { page: 0, page_size: 20, total: vocabularyItems.length, total_pages: 1 } }),
    }),
  );
  await page.route("**/api/level-test/start", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        question: {
          index: 2,
          total: 36,
          question: "What does 'to bring up a topic' mean?",
          options: ["to mention it", "to lift it", "to forget it", "to prove it", "I do not know"],
        },
      }),
    }),
  );
  await page.route("**/api/level-test/answer", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ complete: true, level: "B1", score: 12, max_score: 36 }),
    }),
  );
  await page.route("**/api/phrasebook**", async (route) => {
    const request = route.request();
    const phrasebookItems = testPhrasebookItemsOverride || phrasebookSeed;
    if (request.method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: phrasebookItems }) });
      return;
    }
    if (request.method() === "POST") {
      const item = request.postDataJSON();
      testPhrasebookItemsOverride = [item, ...phrasebookItems.filter((entry: any) => entry.phrase !== item.phrase)];
      sessionPayload.user.phrasebook = testPhrasebookItemsOverride;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, items: testPhrasebookItemsOverride }) });
      return;
    }
    if (request.method() === "DELETE") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, items: [] }) });
      return;
    }
    await route.fulfill({ status: 405, contentType: "application/json", body: JSON.stringify({ error: "method not allowed" }) });
  });
  await page.route("**/api/mistakes", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: mistakeItems,
      }),
    }),
  );
  await page.route("**/api/mistakes/practice/start", async (route) => {
    const body = route.request().postDataJSON();
    const index = Number(body.index ?? 0);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ empty: false, mistake: mistakeItems[Math.max(0, Math.min(mistakeItems.length - 1, index))] }),
    });
  });
  await page.route("**/api/mistakes/practice/answer", async (route) => {
    const body = route.request().postDataJSON();
    const correct = String(body.text || "").toLowerCase().includes("correct phrase");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        correct,
        xp: correct ? 8 : 0,
        mistake: mistakeItems[0],
        correction: "Correct phrase 1.",
        explanation: correct ? "Mistake repaired." : "Try the corrected phrase.",
      }),
    });
  });
  await page.route("**/api/spelling/start", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ empty: false, word_id: "spell-clear", prompt: "ясный", context: "Used for something easy to understand.", direction: "RU -> EN" }),
    }),
  );
  await page.route("**/api/spelling/answer", async (route) => {
    const body = route.request().postDataJSON();
    const gaveUp = Boolean(body.give_up);
    const correct = !gaveUp && String(body.text || "").trim().toLowerCase() === "clear";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        correct,
        gave_up: gaveUp,
        word_id: "spell-clear",
        word: "clear",
        correct_answer: "clear",
        translation: "ясный",
        context: "Used for something easy to understand.",
        example: "The singer has a clear voice.",
        message: correct ? "Great spelling!" : "Correct answer shown without XP.",
      }),
    });
  });
  await page.route("**/api/lesson/start", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ prompt: "Say that you have a reservation.", example: "I have a reservation under the name Ivan Petrov.", question_audio_text: "Could you please show me your passport?" }),
    }),
  );
  await page.route("**/api/lesson/answer", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ correction: "I have a reservation under the name Ivan Petrov.", explanation: "Use under the name for reservations.", correction_audio_text: "I have a reservation under the name Ivan Petrov." }),
    }),
  );
  await page.route("**/api/practice", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ correction: "Could you repeat that, please?", explanation: "Short polite request.", question_audio_text: "?" }),
    }),
  );
  await page.route("**/api/shadowing/start", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ phrase: "Could you repeat that, please?", target: "Could you repeat that, please?" }),
    }),
  );
  let pronunciationSampleIndex = 0;
  const pronunciationSamples = [
    "Could you repeat that, please?",
    "That meeting starts at five.",
    "We are leaving on Friday.",
  ];
  await page.route("**/api/pronunciation/start", (route) => {
    const phrase = pronunciationSamples[pronunciationSampleIndex % pronunciationSamples.length];
    pronunciationSampleIndex += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ phrase, target: phrase, user: (testSessionPayloadOverride || sessionPayload).user }),
    });
  });
  await page.route("**/api/shadowing/answer", (route) => {
    const body = route.request().postData() || "";
    const isTutorListening = body.includes("Good morning") || body.includes("coffee");
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        transcript: isTutorListening ? "menu coffee breakfast" : "Could you repeat that please",
        pronunciation: {
          score: 67,
          accent_strength: 42,
          fluency: 74,
          stress: "Stress is late on coffee.",
          rhythm: "Rhythm has one long pause.",
          intonation: "Intonation rises naturally.",
          feedback: "Good rhythm. Work on endings.",
          problem_words: [
            { word: "coffee", confidence: 0.42, issue: "low_confidence", tip: "Keep the first syllable clear." },
            { word: "breakfast", confidence: 0.39, issue: "low_confidence", tip: "Do not drop the final sound." },
            { word: "please", confidence: 0.28, issue: "missing", tip: "" },
          ],
          phoneme_issues: [
            { word: "coffee", expected_sound: "/f/", heard_sound: "/v/", confidence: 0.58, tip: "Keep /f/ unvoiced." },
          ],
          corrected_text: "Good morning. Could I see the menu? I'd like coffee for breakfast, please.",
        },
        correction_audio_text: "Good morning. Could I see the menu? I'd like coffee for breakfast, please.",
      }),
    });
  });
  await page.route("**/api/pronunciation/check", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        transcript: "menu coffee breakfast",
        pronunciation: {
          score: 67,
          accent_strength: 42,
          fluency: 74,
          stress: "Stress is late on coffee.",
          rhythm: "Rhythm has one long pause.",
          intonation: "Intonation rises naturally.",
          feedback: "Good rhythm. Work on endings.",
          problem_words: [
            { word: "coffee", confidence: 0.42, issue: "low_confidence", tip: "Keep the first syllable clear." },
            { word: "breakfast", confidence: 0.39, issue: "low_confidence", tip: "Do not drop the final sound." },
            { word: "please", confidence: 0.28, issue: "missing", tip: "" },
          ],
          phoneme_issues: [
            { word: "coffee", expected_sound: "/f/", heard_sound: "/v/", confidence: 0.58, tip: "Keep /f/ unvoiced." },
          ],
          corrected_text: "Good morning. Could I see the menu? I'd like coffee for breakfast, please.",
        },
        correction_audio_text: "Good morning. Could I see the menu? I'd like coffee for breakfast, please.",
      }),
    }),
  );
  await page.route("**/api/daily/claim", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, claimed: true, xp: 25, streak: 1, user: { ...(testSessionPayloadOverride || sessionPayload).user, xp: 660 } }) }),
  );
  await page.route("**/api/bug-report", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test-report" }) }));
  await page.route("**/api/premium/plans", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ plans: sessionPayload.premium_plans, enabled: true }) }));
  await page.route("**/api/leaderboard**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: leaderboardItems, overall: leaderboardItems, meta: { language: "en" } }) }));
}

async function openSection(page: Page, view: string) {
  await expect(page.locator(".learning-sidebar:visible, .learning-bottom-nav:visible").first()).toBeVisible();
  const direct = page.locator(`.learning-sidebar button[data-view="${view}"], .learning-bottom-nav button[data-view="${view}"]`).first();
  if (await direct.isVisible()) {
    await direct.click();
    return;
  }
  await page.locator('.learning-bottom-nav [data-view="more"]').click();
  await page.locator(`.learning-catalog button[data-view="${view}"]`).click();
}

async function expectNoMojibake(page: Page) {
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(mojibakePattern);
  expect(text).not.toMatch(broadMojibakePattern);
}

async function useInterfaceLanguage(page: Page, code: string) {
  const base = testSessionPayloadOverride || sessionPayload;
  const payload = {
    ...base,
    user: { ...base.user, interface_language: code },
  };
  testSessionPayloadOverride = payload;
  await page.unroute("**/api/session").catch(() => undefined);
  await page.unroute("**/api/settings").catch(() => undefined);
  await page.unroute("**/api/navigation-layout").catch(() => undefined);
  await page.route("**/api/session", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload) }));
  await page.route("**/api/settings", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload) }));
  await page.route("**/api/navigation-layout", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload) }));
}

async function mockAnonymousAuth(page: Page) {
  await page.unroute("**/api/session");
  await page.addInitScript(() => {
    const popup = { opener: null, location: { href: "" }, close: () => undefined };
    Object.defineProperty(window, "open", { value: () => popup, writable: true });
    (window as unknown as { turnstile: unknown }).turnstile = {
      render: (_target: HTMLElement, options: { callback?: (token: string) => void }) => {
        window.setTimeout(() => options.callback?.("test-captcha-token"), 0);
        return "test-widget";
      },
      reset: () => undefined,
      remove: () => undefined,
    };
  });
  await page.route("**/api/session", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        authenticated: false,
        interface_languages: sessionPayload.interface_languages,
        learning_languages: sessionPayload.learning_languages,
        captcha: { enabled: true, provider: "turnstile", site_key: "1x00000000000000000000AA" },
        telegram_login_bot: "neriva_app",
      }),
    }),
  );
}

function usePremiumSession(overrides: Partial<typeof sessionPayload.user> = {}) {
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      plan: "premium",
      premium: true,
      premium_until: "2026-07-12T12:00:00Z",
      lesson_limit: 50,
      practice_limit: 200,
      voice_limit: 20,
      ...overrides,
    },
  };
}

test.beforeEach(async ({ page }) => {
  testSessionPayloadOverride = null;
  testPhrasebookItemsOverride = null;
  sessionPayload.user.phrasebook = phrasebookSeed;
  await mockApi(page);
});

test("capture branded product screenshots", async ({ page, isMobile }) => {
  test.skip(process.env.NERIVA_CAPTURE !== "1" || isMobile, "explicit, single-project product capture");
  test.setTimeout(120_000);
  usePremiumSession({ premium_until: "2027-01-15T12:00:00Z", lessons_today: 1, practice_today: 2, voice_today: 1, mistakes: 3 });
  const sampleNotes = [
    { id: "travel-note", phrase: "Could you recommend a quiet table?", translation: "Не могли бы вы посоветовать тихий столик?", source: "lesson", language: "en", createdAt: "2026-11-15T09:00:00Z" },
    { id: "work-note", phrase: "Let me check my schedule and get back to you.", translation: "Я проверю расписание и вернусь с ответом.", source: "practice", language: "en", createdAt: "2026-11-14T09:00:00Z" },
    { id: "travel-note-two", phrase: "I'd like to book a room for two nights.", translation: "Я хотел бы забронировать номер на две ночи.", source: "lesson", language: "en", createdAt: "2026-11-13T09:00:00Z" },
  ];
  testSessionPayloadOverride = {
    ...testSessionPayloadOverride!,
    account: { ...sessionPayload.account, login: "learner" },
    user: { ...testSessionPayloadOverride!.user, telegram_account: { id: 0, name: "Учебный профиль" }, phrasebook: sampleNotes },
  };
  // A capture must keep its anonymous Premium profile when the automatic daily
  // reward refreshes the session; the general free-plan reward fixture is unsuitable.
  await page.unroute("**/api/daily/claim");
  await page.route("**/api/daily/claim", (route) => route.fulfill({ json: {
    ok: true, claimed: true, xp: 0, streak: 1,
    user: { ...testSessionPayloadOverride!.user, daily_bonus_claims: [new Date().toISOString().slice(0, 10)], daily_bonus_last_claimed_at: new Date().toISOString() },
  } }));
  testPhrasebookItemsOverride = sampleNotes;
  await page.unroute("**/app/assets/**");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("poliglot-theme", "dark");
    localStorage.setItem("poliglot-onboarding-v2:learner", JSON.stringify({ completed_at: "2026-11-15T09:00:00Z" }));
  });
  await page.unroute("**/api/mistakes");
  await page.route("**/api/mistakes", (route) => route.fulfill({ json: { items: [
    { index: 0, word: "I am agree with you.", correction: "I agree with you.", explanation: "Agree — самостоятельный глагол: перед ним не нужен am." },
    { index: 1, word: "She go to work by bus.", correction: "She goes to work by bus.", explanation: "В Present Simple после she добавляем окончание -s." },
    { index: 2, word: "I have reservation.", correction: "I have a reservation.", explanation: "Перед исчисляемым существительным в единственном числе нужен артикль a." },
  ] } }));
  const output = resolve(process.cwd(), "../site-react/public/assets/product/2026-11-15");
  mkdirSync(output, { recursive: true });
  const shot = async (name: string) => {
    await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
    await expect(page.locator(".v2-shell--learning")).toBeVisible();
    await expect.poll(() => page.evaluate(() => [...document.images].filter((image) => image.getClientRects().length && image.src.includes("/assets/neriva-")).every((image) => image.complete && image.naturalWidth > 0))).toBe(true);
    const notice = page.locator(".v2-status button");
    if (await notice.isVisible()) await notice.click();
    await page.screenshot({ path: resolve(output, name), animations: "disabled", scale: "css" });
  };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/app/?view=home");
  await expect(page.locator(".learning-start")).toBeVisible();
  await shot("today-desktop.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app/?view=home");
  await shot("today-mobile.png");

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/app/?view=tutor");
  await expect(page.locator(".tutor-context-v2")).toContainText("Mia wakes up at seven");
  await shot("tutor-desktop.png");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/lesson/start", (route) => route.fulfill({ json: {
    prompt: "Вы на ресепшене отеля. Сообщите, что у вас забронирован номер.",
    example: "I have a reservation under the name Alex.",
    question_audio_text: "Could you please tell me your name?",
  } }));
  await page.route("**/api/lesson/answer", (route) => route.fulfill({ json: {
    correction: "I have a reservation under the name Alex.",
    explanation: "Перед reservation нужен артикль a. Выражение under the name помогает назвать имя, на которое оформлена бронь.",
    correction_audio_text: "I have a reservation under the name Alex.",
  } }));
  await page.goto("/app/?view=lesson");
  await page.locator(".lesson-empty-v2 button").click();
  await page.locator(".context-display--lesson textarea").fill("I have reservation under name Alex.");
  await page.locator(".composer-submit-v2").click();
  await expect(page.locator(".lesson-panel-next-v2")).toBeVisible();
  await shot("lesson-mobile.png");

  for (const [name, width, height] of [["mistakes-desktop.png", 1440, 1000], ["mistakes-mobile.png", 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/app/?view=mistakes");
    await expect(page.locator(".context-display--mistakes")).toContainText("I agree with you.");
    await shot(name);
  }
  for (const [name, width, height] of [["voice-desktop.png", 1440, 1100], ["voice-mobile.png", 390, 1000]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/app/?view=pronunciation");
    await page.locator('.pronunciation-tools-v2 input[type="file"]').setInputFiles({ name: "pronunciation.webm", mimeType: "audio/webm", buffer: Buffer.from("sample-audio-fixture") });
    await page.locator(".pronunciation-tools-v2").getByRole("button", { name: /Record and check|Записать|Проверить/ }).click();
    await expect(page.locator(".pronunciation-result-window-v2")).toContainText("67/100");
    await shot(name);
  }

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/app/?view=tools");
  await page.locator(".tool-switch-v2 button").nth(2).click();
  await page.route("**/api/tools/image-translate", (route) => route.fulfill({ json: { source_text: "Today's menu\nVegetable soup — 6 €\nPasta with tomatoes — 12 €", translation: "Меню на сегодня\nОвощной суп — 6 €\nПаста с томатами — 12 €", result: "Меню на сегодня\nОвощной суп — 6 €\nПаста с томатами — 12 €", source_language: "en", target_language: "ru" } }));
  const menuImage = await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 500; canvas.height = 320;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff9ee"; context.fillRect(0, 0, 500, 320); context.fillStyle = "#242336";
    context.font = "bold 32px Georgia"; context.fillText("Today's menu", 36, 65);
    context.font = "22px Georgia"; context.fillText("Vegetable soup — 6 €", 36, 140); context.fillText("Pasta with tomatoes — 12 €", 36, 190);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.locator('.image-upload-control-v2 input[type="file"]').setInputFiles({ name: "cafe-menu.png", mimeType: "image/png", buffer: Buffer.from(menuImage, "base64") });
  await page.locator(".tools-submit-v2").click();
  await expect(page.locator(".chat-interface")).toContainText("Меню на сегодня");
  await shot("photo-desktop.png");

  await page.goto("/app/?view=phrasebook");
  await expect(page.locator(".phrasebook-list-v2")).toContainText("Could you recommend a quiet table?");
  await shot("notes-desktop.png");
});

test("official brand replaces the old application logo", async ({ page, isMobile }) => {
  await page.unroute("**/app/assets/**");
  await page.goto("/app/?view=home");
  await expect(page.locator('.learning-start__art')).toHaveAttribute('src', /\/app\/assets\/neriva-/);
  if (!isMobile) await expect(page.locator('.learning-sidebar__brand img')).toHaveAttribute('src', /\/app\/assets\/neriva-/);
  const manifest = await (await page.request.get('/app/manifest.webmanifest')).json();
  expect(manifest.icons.map((icon: { src: string }) => icon.src).join(' ')).toContain('/assets/neriva-icon-');
});

test("mobile catalogue descriptions explain actions without punctuation or repeated titles", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile catalogue assertion");
  await page.unroute("**/app/assets/**");
  await page.goto("/app/?view=home");
  await page.locator('.learning-bottom-nav [data-view="more"]').click();
  const catalog = page.locator(".learning-catalog");
  await expect(catalog).toBeVisible();
  await expect(catalog.locator('[data-view="words"] small')).toHaveText("Новые слова и примеры");
  await expect(catalog.locator('[data-view="lesson"] small')).toHaveText("Короткое задание с проверкой");
  await expect(catalog.locator('[data-view="level"] small')).toHaveText("Проверка уровня языка");
  const cards = await catalog.locator(".learning-catalog__items button").evaluateAll((buttons) => buttons.map((button) => ({
    title: button.querySelector("strong")?.textContent || "",
    description: button.querySelector("small")?.textContent || "",
  })));
  const wordsOnly = (text: string) => text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  for (const card of cards.filter((card) => card.description)) {
    expect(wordsOnly(card.description), `${card.title}: explanatory copy`).not.toBe("");
    expect(wordsOnly(card.description), `${card.title}: avoids duplicate heading`).not.toBe(wordsOnly(card.title));
  }
  await page.screenshot({ path: "../tmp/neriva-catalog-fixed.png", animations: "disabled", scale: "css" });
});

test("desktop section search filters destinations and resets on Escape", async ({page, isMobile}) => {
  test.skip(!!isMobile);
  await page.goto("/app/?view=home");
  const search = page.locator(".today-nav-search input");
  await search.fill("xyz-no-match");
  await expect(page.locator(".learning-sidebar__item")).toHaveCount(0);
  await search.press("Escape");
  await search.fill("Произношение");
  await expect(page.locator(".learning-sidebar [data-view=pronunciation]")).toBeVisible();
  await search.press("Escape");
  await expect(search).toHaveValue("");
});

test("daily goals stay bounded on plans with high limits", async ({ page }) => {
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: { ...sessionPayload.user, lesson_limit: 50, practice_limit: 200, lessons_today: 1, practice_today: 2 },
  };
  await page.goto("/app/?view=home");
  const goals = page.locator(".daily-quests-v2__list button strong");
  await expect(goals.nth(0)).toHaveText("1 / 2");
  await expect(goals.nth(1)).toHaveText("2 / 3");
});

test("today route adapts to the learner and available practice", async ({ page }) => {
  const learner = { ...sessionPayload.user, learning_focus: "Работа в отеле", lessons_today: 0, practice_today: 0 };
  testSessionPayloadOverride = { ...sessionPayload, user: learner };
  await page.goto("/app/?view=home");
  const hero = page.locator(".learning-start");
  await expect(hero).toContainText(learner.learning_focus);
  await expect(hero.getByRole("button")).toHaveAccessibleName("Начать урок");
  await expect(page.locator(".today-path button")).toHaveCount(3);
  await expect(page.locator(".daily-quests-v2__list button").first()).toContainText("0 / 1");
  await expect(page.locator(".daily-quests-v2__list button").nth(1)).toContainText("0 / 1");
  learner.lessons_today = 1;
  await page.reload();
  await expect(hero).toHaveAttribute("data-next", "practice");
  await expect(page.locator(".today-path [aria-current=step]")).toContainText("Практика");
  await hero.getByRole("button").click();
  await expect(page).toHaveURL(/view=practice/);
});

test("learning redesign uses a sidebar or five destinations and an inline catalog", async ({ page, isMobile }) => {
  await page.unroute("**/app/assets/**");
  await page.goto("/app/?view=home");
  await expect(page.locator(".learning-start")).toBeVisible();
  await expect(page.locator(".learning-start")).toHaveAttribute("data-next", /words|mistakes/);
  await expect(page.locator(".function-ribbon")).toHaveCount(0);
  const hero = await page.locator(".learning-start").boundingBox();
  expect(hero).not.toBeNull();
  expect(hero!.y).toBeGreaterThanOrEqual(0);
  expect(hero!.y).toBeLessThan(page.viewportSize()!.height);
  await expect(page.locator(".learning-start button").first()).toBeInViewport();
  await page.screenshot({ path: `../tmp/neriva-redesign-${isMobile ? "mobile" : "desktop"}.png`, fullPage: false });
  if (isMobile) {
    await expect(page.locator(".learning-bottom-nav > button")).toHaveCount(5);
    await page.locator('.learning-bottom-nav [data-view="more"]').click();
    await expect(page.locator(".learning-catalog")).toBeVisible();
    await expect(page.locator(".context-display")).toBeHidden();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.locator('.learning-catalog [data-view="vocabulary"]').click();
    await expect(page.locator(".context-display--vocabulary")).toBeVisible();
  } else {
    await expect(page.locator(".learning-sidebar")).toBeVisible();
    const sidebar = await page.locator(".learning-sidebar").boundingBox();
    expect(sidebar!.x).toBe(0);
    expect(sidebar!.width).toBeLessThanOrEqual(244);
    await page.locator('.learning-sidebar [data-view="practice"]').click();
    await expect(page.locator(".context-display--practice")).toBeVisible();
  }
});

test("learning redesign reflows without nested chat scrolling across widths", async ({ page }) => {
  for (const width of [360, 390, 760, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/app/?view=practice");
    await expect(page.locator(".context-display--practice .composer-textarea-shell-v2 textarea")).toBeVisible();
    const geometry = await page.evaluate(() => ({
      viewport: innerWidth,
      width: document.documentElement.scrollWidth,
      nested: [...document.querySelectorAll('.context-display, .chat-workspace, .chat-interface__scroll')].filter((el) => {
        const style = getComputedStyle(el);
        return /auto|scroll/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 2;
      }).length,
    }));
    expect(geometry.width).toBeLessThanOrEqual(Math.max(geometry.viewport, 320) + 1);
    expect(geometry.nested).toBe(0);
  }
});

test("learning redesign screen matrix stays within mobile tablet and desktop widths", async ({ page }) => {
  test.setTimeout(120_000);
  usePremiumSession();
  for (const width of [360, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of ["home", "lesson", "practice", "words", "roleplay", "tools", "pronunciation", "settings", "premium"]) {
      await page.goto(`/app/?view=${view}`);
      await expect(page.locator(`.context-display--${view}`), `${width}px ${view}: screen renders`).toBeVisible();
      const metrics = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
      expect(metrics.document, `${width}px ${view}: no horizontal overflow`).toBeLessThanOrEqual(metrics.viewport + 1);
      await expect(page.locator(".context-display"), `${width}px ${view}: document handles scrolling`).toHaveCSS("overflow-y", "visible");
    }
  }
});

test("mobile learning navigation remains fixed at the viewport bottom after document scrolling", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile navigation assertion");
  await page.goto("/app/?view=home");
  const nav = page.locator(".learning-bottom-nav");
  await expect(nav).toBeVisible();
  await expect(nav).toHaveCSS("position", "fixed");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  const metrics = await nav.evaluate((node) => ({ bottom: node.getBoundingClientRect().bottom, top: node.getBoundingClientRect().top, height: innerHeight }));
  expect(Math.abs(metrics.bottom - metrics.height)).toBeLessThanOrEqual(1);
  expect(metrics.top).toBeGreaterThan(0);
  await expect(nav.locator('[data-view="home"]')).toBeInViewport();
  await nav.locator('[data-view="more"]').click();
  await expect(page.locator(".learning-catalog")).toBeVisible();
  await expect(page.locator(".context-display")).toBeHidden();
});

const todayReviewItem = {
  id: "ai_tutor:scheduled-lesson",
  lesson_id: "scheduled-lesson",
  source: "ai_tutor",
  title: "A scheduled travel lesson",
  due_at: "2025-11-16T09:30:00Z",
  status: "due",
};

test("Today links study goals to roleplay and mistakes", async ({ page }) => {
  await page.goto("/app/?view=home");
  const goals = page.getByRole("navigation", { name: "Цель занятия" });
  await goals.getByRole("button", { name: "Разыграть ситуацию" }).click();
  await expect(page.locator(".roleplay-grid-v2")).toBeVisible();
  await page.goBack();
  await goals.getByRole("button", { name: "Разобрать ошибки" }).click();
  await expect(page.locator(".context-display--mistakes")).toBeVisible();
});

test("catalog choices report the selected topic without dialogue text", async ({page}) => {
  await page.goto("/app/?view=roleplay");
  const selected = page.waitForRequest(r => r.url().endsWith("/api/learning-events") && r.postDataJSON().stage === "roleplay_selected", {timeout:4000});
  await page.locator(".roleplay-grid-v2 button").first().click();
  expect((await selected).postDataJSON()).toEqual({id:expect.any(String),stage:"roleplay_selected",format:"restaurant",elapsed_ms:0});
});

test("travel route hints guide retries and a repeat starts a fresh attempt", async ({page},testInfo) => {
  const attempts: string[] = [];
  page.on("request", request => {
    if (request.url().endsWith("/api/learning-events") && request.postDataJSON().stage === "travel_started") {
      attempts.push(request.postDataJSON().attempt_id);
    }
  });
  await page.goto("/app/?view=home");
  const route = page.locator(".travel-route");
  await route.locator("summary").first().click();
  await expect(route).toContainText("номер уже забронирован", {timeout:2000});
  await route.getByRole("button",{name:"menu", exact:true}).click();
  await expect(route.getByRole("status")).toContainText("Menu");
  await expect(route.locator("[aria-current=step]")).toContainText("Отель");
  await route.screenshot({path:testInfo.outputPath("travel.png"),animations:"disabled",scale:"css"});
  for (const word of ["reservation","ticket","menu"]) {
    await route.getByRole("button",{name:word,exact:true}).click();
  }
  await route.getByRole("button",{name:"Повторить маршрут"}).click();
  await expect(route).toContainText("0/3");
  await expect.poll(() => new Set(attempts).size).toBe(2);
  await expect(route.locator(".travel-word-review")).toHaveCount(0);
});

test("travel route unlocks printable cards after three exercises", async ({ page }) => {
  const events: {stage:string; attempt_id:string}[] = [];
  page.on("request", r => {
    if (r.url().endsWith("/api/learning-events") && /^(travel_|roleplay_selected)/.test(r.postDataJSON().stage)) events.push(r.postDataJSON());
  });
  await page.goto("/app/?view=home");
  const route = page.locator(".travel-route");
  await route.locator("summary").click();
  await route.getByRole("button", { name: "menu", exact: true }).click();
  await expect(route).toContainText("0/3");
  await route.getByRole("button", { name: "reservation", exact: true }).click();
  await page.reload();
  await route.locator("summary").click();
  await expect(route).toContainText("1/3");
  for (const answer of ["ticket", "menu"]) {
    await route.getByRole("button", { name: answer, exact: true }).click();
  }
  await expect(route).toContainText("3/3");
  await route.getByText("Повторить слова", { exact: true }).click();
  const review = route.locator(".travel-word-review");
  await expect(review).toContainText("бронирование");
  await expect(review.getByText("reservation", { exact: true })).toHaveCount(0);
  await review.getByRole("button", { name: "Показать ответ" }).click();
  await expect(review.getByText("reservation", { exact: true })).toBeVisible();
  await review.getByRole("button", { name: "Следующее слово" }).click();
  await expect(review).toContainText("билет");
  await route.getByRole("button", { name: "Печатные карточки" }).click();
  await expect(route.locator("[data-word-card-sheet]")).toHaveCount(1);
  await route.getByRole("button", { name: "Начать сцену «Ресторан»" }).click();
  await expect(page.locator(".roleplay-view-v2--session .roleplay-guidance")).toContainText("Закажите блюдо");
  await expect(page.locator(".roleplay-grid-v2")).toHaveCount(0);
  await expect.poll(() => events.map(e => e.stage), {timeout:3000}).toEqual(["travel_started","travel_completed","travel_review","travel_scene"]);
  expect(events[0].attempt_id).toMatch(/^[a-f0-9-]{36}$/);
  expect(new Set(events.map(e => e.attempt_id)).size).toBe(1);
});

test("text practice saves edited cards and checks a scenario without losing an answer", async ({ page }, testInfo) => {
  const scenario = "Tell a friend when to meet you at the station.";
  await page.route("**/api/practice/text-questions", route => route.fulfill({json: {
    scenario, questions: ["When?", "Where?"], words: [
      {word:"train",translation:"состав"}, {word:"station",translation:"станция"},
    ],
  }}));
  let checks = 0;
  await page.route("**/api/practice", route => {
    expect(route.request().postDataJSON().text).toContain(scenario);
    return route.fulfill(++checks === 1 ? {status:503} : {json:{reply:"Good answer."}});
  });
  await page.goto("/app/?view=practice");
  const panel = page.locator(".text-practice");
  await panel.locator("summary").first().click();
  await panel.locator("textarea").first().fill("My train leaves the station at nine.");
  await panel.getByRole("button", {name:"Подготовить вопросы"}).click();
  await panel.getByRole("button",{name:scenario}).click({timeout:3000});
  const answer = panel.getByLabel("Ваш ответ");
  await answer.fill("Meet me at eight.");
  const check = panel.getByRole("button",{name:"Проверить ответ"});
  await check.click();
  await expect(panel).toContainText("Не удалось проверить");
  await expect(answer).toHaveValue("Meet me at eight.");
  await check.click();
  await expect(panel).toContainText("Good answer.");
  const editor = panel.locator(".text-cards");
  await editor.getByRole("checkbox").last().uncheck();
  const translation = editor.getByLabel("Перевод 1");
  await translation.fill("");
  const save = editor.getByRole("button",{name:"Сохранить набор"});
  await expect(save).toBeDisabled();
  await translation.fill("поезд");
  await save.click();
  await expect(editor).toContainText("Набор сохранён");
  await editor.scrollIntoViewIfNeeded();
  await page.screenshot({ path:testInfo.outputPath("cards.png"), animations:"disabled", scale:"css" });
  await expect.poll(() => editor.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.reload();
  await panel.locator("summary").first().click();
  await expect(translation).toHaveValue("поезд");
  await expect(editor.getByRole("checkbox")).toHaveCount(1);
  await expect(panel.locator("textarea").first()).toHaveValue("");
  await panel.getByRole("button",{name:"Печатные карточки"}).click();
  await expect(panel.locator("[data-word-card-sheet]")).toHaveCount(1);
  await page.evaluate(() => localStorage.setItem("poliglot-onboarding-v2:another", JSON.stringify({completed_at: new Date().toISOString()})));
  testSessionPayloadOverride = {...sessionPayload, account:{...sessionPayload.account,login:"another"}};
  await page.reload();
  await panel.locator("summary").first().click();
  await expect(editor).toHaveCount(0);
});

test("text practice handles empty results and storage failure without losing edits", async ({page}) => {
  await page.route("**/api/practice/text-questions", route => route.fulfill({json:{questions:[],words:[]}}));
  await page.goto("/app/?view=practice");
  const panel = page.locator(".text-practice");
  await panel.locator("summary").first().click();
  await panel.locator("textarea").first().fill("🚆".repeat(1200));
  await panel.getByRole("button",{name:"Подготовить вопросы"}).click();
  await expect(panel.getByRole("button",{name:/главную мысль/})).toBeVisible();
  const editor = panel.locator(".text-cards");
  await editor.getByRole("button",{name:"Добавить слово"}).click();
  await editor.getByLabel("Слово 1").fill("train");
  await editor.getByLabel("Перевод 1").fill("поезд");
  await editor.getByRole("button",{name:"Добавить слово"}).click();
  await editor.getByLabel("Слово 2").fill(" Train ");
  await editor.getByLabel("Перевод 2").fill("состав");
  await expect(editor.getByRole("button",{name:"Сохранить набор"})).toBeDisabled();
  await editor.getByRole("checkbox").last().uncheck();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith("neriva-text-cards:")) throw new DOMException("Full", "QuotaExceededError");
      write.call(this, key, value);
    };
  });
  await editor.getByRole("button",{name:"Сохранить набор"}).click();
  await expect(editor.getByRole("alert")).toContainText("Не удалось сохранить");
  await expect(editor.getByLabel("Перевод 1")).toHaveValue("поезд");
  await editor.getByRole("button",{name:"Печатные карточки"}).click();
  await expect(editor.locator("[data-word-card-sheet]")).toHaveCount(1);
});

test("practice with pasted text checks the learner answer in context", async ({ page }) => {
  await page.route("**/api/practice/text-questions", (route) => {
    expect(route.request().postDataJSON()).toEqual({ text: "The train leaves at nine." });
    return route.fulfill({ json: { questions: ["When does the train leave?", "What vehicle is mentioned?"], words: [{ word: "train", translation: "поезд" }] } });
  });
  await page.route("**/api/practice", (route) => {
    expect(route.request().postDataJSON().text).toContain("The train leaves at nine.");
    expect(route.request().postDataJSON().text).toContain("The train leaves in the morning.");
    return route.fulfill({ json: { reply: "Correct summary." } });
  });
  await page.goto("/app/?view=practice");
  const panel = page.locator(".text-practice");
  await panel.locator("summary").click();
  const prepare = panel.getByRole("button", { name: /Подготовить вопросы|Prepare questions/ });
  await expect(prepare).toBeDisabled();
  await panel.locator("textarea").fill("x".repeat(1201));
  await expect(prepare).toBeDisabled();
  await panel.locator("textarea").fill("The train leaves at nine.");
  await prepare.click();
  await panel.getByRole("button", { name: /Печатные карточки|Print word cards/ }).click();
  await expect(panel.locator("[data-word-card-sheet]")).toHaveCount(1);
  await panel.getByRole("button", { name: "When does the train leave?" }).click();
  await panel.getByLabel(/Ваш ответ|Your answer/).fill("The train leaves in the morning.");
  await panel.getByRole("button", { name: /Проверить ответ|Check answer/ }).click();
  await expect(panel.getByRole("status")).toHaveText("Correct summary.");
  await page.route("**/api/practice/text-questions", (route) => route.fulfill({ status: 503 }));
  await prepare.click();
  await expect(panel.getByRole("button", { name: /главную мысль|main idea/ })).toBeVisible();
});

test("offline attempts survive reload, failed sync and replay", async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("offline-fixture")) {
      localStorage.setItem("offline-fixture", "1");
      localStorage.setItem("neriva-offline-owner", "demor22");
      localStorage.setItem("neriva-offline-cards:demor22", JSON.stringify([{ id: "private-id", title: "Train", answer: "Поезд" }]));
    }
    if (!sessionStorage.getItem("reconnected")) Object.defineProperty(navigator, "onLine", { value: false });
  });
  await page.route("**/api/session", route => route.abort());
  await page.goto("/app/");
  const deck = page.locator(".offline-review");
  for (const choice of [/Повторить позже|Review later/, /Вспомнил|I remembered/]) {
    await deck.getByRole("button", {name: /Показать ответ|Show answer/}).click();
    await deck.getByRole("button", {name: choice}).click();
    await page.reload();
  }
  await expect(deck).toContainText(/(синхронизации|Pending sync).*2/i);
  const batches: string[] = [];
  await page.route("**/api/offline-reviews", route => {
    const body = route.request().postDataJSON();
    if (!body.attempts) return route.fulfill({json:{synced: 1}});
    expect(body.owner).toBe("demor22");
    expect(JSON.stringify(body)).not.toContain("private-id");
    expect(body.attempts.map((item: { remembered: boolean }) => item.remembered).sort()).toEqual([false,true]);
    expect(body.attempts[0].card_id).toMatch(/^[a-f0-9]{64}$/);
    expect(body.attempts[0].id).not.toBe(body.attempts[1].id);
    batches.push(JSON.stringify(body));
    return batches.length === 1 ? route.abort() : route.fulfill({json:{accepted:2}});
  });
  await page.evaluate(() => sessionStorage.setItem("reconnected","1"));
  await page.unroute("**/api/session");
  await page.route("**/api/session", route => route.fulfill({ json: sessionPayload }));
  await page.reload();
  await expect.poll(() => batches.length).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => batches.length).toBe(2);
  expect(batches[1]).toBe(batches[0]);
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("neriva-offline-attempt:demor22:")).length)).toBe(0);
});

test("offline attempts send only the current account in bounded batches", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("neriva-offline-cards:demor22", "[]");
    for (let i = 0; i < 102; i++) {
      const id = crypto.randomUUID();
      const owner = i === 101 ? "another" : "demor22";
      localStorage.setItem("neriva-offline-attempt:" + owner + ":" + id, JSON.stringify({id, card: "card", remembered: false}));
    }
  });
  const sizes: number[] = [];
  await page.route("**/api/offline-reviews", route => {
    const { owner, attempts } = route.request().postDataJSON();
    expect(owner).toBe("demor22");
    sizes.push(attempts.length);
    return route.fulfill({ json: sizes.length === 1 ? {accepted: 100} : {synced: 0} });
  });
  await page.goto("/app/");
  await expect.poll(() => sizes).toEqual([100,1]);
  const keys = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("neriva-offline-attempt:")));
  expect(keys.filter(k => k.includes(":another:"))).toHaveLength(1);
  expect(keys.filter(k => k.includes(":demor22:"))).toHaveLength(1);
});

test("offline deck closes when another tab signs out", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("neriva-offline-owner", "demor22");
    localStorage.setItem("neriva-offline-cards:demor22", JSON.stringify([{ id: "item", title: "Train", answer: "Поезд" }]));
    Object.defineProperty(navigator, "onLine", { value: false });
  });
  await page.route("**/api/session", route => route.abort());
  await page.goto("/app/");
  await expect(page.locator(".offline-review")).toContainText("Train");
  await page.evaluate(() => {
    localStorage.removeItem("neriva-offline-owner");
    window.dispatchEvent(new StorageEvent("storage", { key: "neriva-offline-owner", newValue: null }));
  });
  await expect(page.locator(".offline-review")).toHaveCount(0, { timeout: 1500 });
});

test("saved offline marks sync on sign-in without sending another account's marks", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("neriva-offline-reviewed:demor22", JSON.stringify(["card-a"]));
    localStorage.setItem("neriva-offline-reviewed:another", JSON.stringify(["private-card"]));
    localStorage.setItem("neriva-offline-cards:demor22", "[]");
  });
  await page.route("**/api/offline-reviews", (route) => {
    const { card_ids } = route.request().postDataJSON();
    expect(card_ids).toHaveLength(1);
    expect(card_ids[0]).toMatch(/^[a-f0-9]{64}$/);
    return route.fulfill({ json: { synced: 1 } });
  });
  await page.goto("/app/");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("neriva-offline-synced:demor22"))).toBe('["card-a"]');
  expect(await page.evaluate(() => localStorage.getItem("neriva-offline-synced:another"))).toBeNull();
});

test("offline selection keeps chosen cards across pages and reload", async ({ page }, testInfo) => {
  await page.goto("/app/");
  await page.evaluate(() => {
    const cards = Array.from({length: 12}, (_, i) => ({
      id: "item-" + i, title: "Choice " + i, answer: i === 2 ? "" : "Answer " + i, source: "phrasebook",
    }));
    localStorage.setItem("poliglot-offline-deck-v2:demor22", JSON.stringify(cards));
  });
  await page.goto("/app/?view=offline");
  const picker = page.locator(".offline-picker");
  const choose = picker.getByRole("button", { name: /Выбрать карточки|Choose cards/ });
  await choose.click({timeout: 3000});
  const boxes = page.locator(".offline-deck-grid-v2 input[type=checkbox]");
  await expect(boxes.nth(2)).toBeDisabled();
  await boxes.first().check();
  await expect(picker).toContainText("1 / 100");
  await picker.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("picker.png"), animations: "disabled", scale: "css" });
  expect(await picker.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBeTruthy();
  await page.locator(".offline-pagination-v2 button").nth(1).click();
  await boxes.last().check();
  await picker.getByRole("button", { name: /Сохранить|Save/ }).click();
  const ids = () => page.evaluate(() => JSON.parse(localStorage.getItem("neriva-offline-cards:demor22") || "[]").map((c: {id:string}) => c.id));
  expect(await ids()).toEqual(["item-0","item-11"]);
  await page.reload();
  await choose.click();
  await expect(boxes.first()).toBeChecked();
  await boxes.first().uncheck();
  await picker.getByRole("button", {name: /Отмена|Cancel/}).click();
  expect(await ids()).toEqual(["item-0","item-11"]);
  await page.locator(".offline-card-delete-v2").first().click();
  expect(await ids()).toEqual(["item-11"]);
});

test("offline selection survives catalog refresh and a storage error", async ({ page }) => {
  await page.goto("/app/?view=offline");
  const refresh = page.locator(".offline-hero-v2 .home-insights-v2__actions button").first();
  const picker = page.locator(".offline-picker");
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("neriva-offline-cards:demor22") || "[]").map((item: {id: string}) => item.id));
  await refresh.click();
  await expect.poll(async () => (await saved()).length).toBeGreaterThan(1);
  await picker.getByRole("button",{name:/Выбрать карточки|Choose cards/}).click();
  await picker.getByRole("button",{name:/Снять выбор|Deselect all/}).click();
  await page.locator(".offline-deck-grid-v2 input:enabled").first().check();
  const save = picker.getByRole("button",{name:/Сохранить|Save/});
  await save.click();
  const ids = await saved();
  expect(ids).toHaveLength(1);
  await refresh.click();
  await expect(refresh).toBeEnabled();
  await picker.getByRole("button",{name:/Выбрать карточки|Choose cards/}).click();
  await expect(picker).toContainText("1 / 100");
  await picker.getByRole("button",{name:/Выбрать все|Select all/}).click();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith("neriva-offline-cards:")) throw new DOMException("Full", "QuotaExceededError");
      write.call(this, key, value);
    };
  });
  await save.click();
  await expect(picker.getByRole("alert")).toBeVisible();
  expect(await saved()).toEqual(ids);
});

test("offline selection stays intact when a source fails", async ({ page }) => {
  await page.goto("/app/");
  await page.evaluate(() => {
    localStorage.setItem("neriva-offline-cards:demor22", JSON.stringify([{ id:"existing", title:"Seat", answer:"Место" }]));
  });
  await page.route("**/api/mistakes", route => route.fulfill({status:503,json:{}}));
  await page.goto("/app/?view=offline");
  await page.locator(".offline-hero-v2 .home-insights-v2__actions button").first().click();
  await expect(page.locator(".offline-picker [role=alert]")).toBeVisible({timeout:2500});
  expect(await page.evaluate(() => localStorage.getItem("neriva-offline-cards:demor22"))).toContain("existing");
});

test("refreshing the offline deck saves cards under the signed-in account", async ({ page }) => {
  await page.goto("/app/?view=offline");
  await page.locator(".offline-hero-v2 .home-insights-v2__actions button").first().click();
  await expect.poll(() => page.evaluate(() => {
    const owner = localStorage.getItem("neriva-offline-owner");
    const cards = JSON.parse(localStorage.getItem(`neriva-offline-cards:${owner}`) || "[]");
    return owner === "demor22" && cards.length > 0 && cards.length <= 100;
  })).toBe(true);
});

test("Telegram review link selects the exact item and never substitutes another", async ({ page }) => {
  const target = { ...todayReviewItem, id: "mistake:linked", source: "mistake", title: "Linked exercise" };
  await page.route(/\/api\/learning-reviews(?:\?|$)/, (route) => route.fulfill({ json: { items: [todayReviewItem, target] } }));
  await page.goto("/app/?view=home&review=mistake%3Alinked");
  await expect(page.locator(".today-review")).toContainText(target.title);
  await page.goto("/app/?view=home&review=mistake%3Aunknown");
  await expect(page.locator(".today-review")).toContainText(/Повторение недоступно|Review unavailable/);
  await expect(page.locator(".today-review button")).toHaveCount(0);
});

test("Progress loads saved exercises from the profile after reload", async ({ page }) => {
  let completed = 0;
  await page.route("**/api/mistakes/transfer", (route) => route.fulfill({ json: { completed, completed_last_7_days: completed ? 2 : 0 } }));
  await page.goto("/app/?view=progress");
  const metric = page.locator(".dashboard-learning-v2__grid article").filter({ hasText: /Новых ситуаций отработано|New situations practised/ });
  await expect(metric).toContainText("0");
  completed = 7;
  await page.reload();
  await expect(metric.locator("strong")).toHaveText("7");
  await expect(metric.locator("small")).toHaveText(/За последние 7 дней: 2|Last 7 days: 2/);
});

test("Today opens the scheduled tutor lesson", async ({ page }) => {
  usePremiumSession();
  let requestedLesson = "";
  await page.route(/\/api\/learning-reviews(?:\?|$)/, (route) => route.fulfill({ json: { items: [todayReviewItem] } }));
  await page.route("**/api/ai-tutor/restart", (route) => {
    requestedLesson = route.request().postDataJSON().lesson_id;
    return route.fulfill({ json: {
      session: { id: "scheduled-session" },
      next_step: { stage: "story_intro", kind: "story", lesson: { title: todayReviewItem.title } },
    } });
  });
  await page.goto("/app/?view=home");
  const card = page.locator(".today-review");
  await expect(card).toContainText(todayReviewItem.title);
  await expect(card.locator("time")).toHaveAttribute("datetime", todayReviewItem.due_at);
  await card.getByRole("button").click();
  await expect(page.locator(".context-display--tutor")).toBeVisible();
  expect(requestedLesson).toBe(todayReviewItem.lesson_id);
});

test("Progress shows the next action from the review queue", async ({ page }) => {
  await page.route(/\/api\/learning-reviews(?:\?|$)/, (route) => route.fulfill({
    json: { items: [{ ...todayReviewItem, id: "mistake:next", source: "mistake", title: "I go yesterday" }] },
  }));
  await page.route("**/api/mistakes/practice/start", (route) => {
    expect(route.request().postDataJSON()).toEqual({ review_id: "mistake:next" });
    return route.fulfill({ json: { mistake: { index: 0, word: "I go yesterday", correction: "I went yesterday" } } });
  });
  await page.goto("/app/?view=progress");
  const nextReview = page.locator(".dashboard-rhythm-v2 .today-review");
  await expect(nextReview).toContainText("I go yesterday");
  await nextReview.getByRole("button").click();
  await expect(page.locator(".mistake-practice-v2")).toContainText("I go yesterday");
});

test("Today shows the date for an upcoming tutor review without a start action", async ({ page }) => {
  usePremiumSession();
  const dueAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await page.route(/\/api\/learning-reviews(?:\?|$)/, (route) => route.fulfill({
    json: { items: [{ ...todayReviewItem, status: "upcoming", due_at: dueAt }] },
  }));
  await page.goto("/app/?view=home");
  const card = page.locator(".today-review");
  await expect(card.locator("time")).toHaveAttribute("datetime", dueAt);
  await expect(card.getByRole("button")).toHaveCount(0);
});

for (const variant of ["legacy", "control", "offer"] as const) test(`Today opens a saved mistake by its review ID (${variant})`, async ({ page }) => {
  if (variant !== "legacy") {
    testSessionPayloadOverride = {
      ...sessionPayload,
      user: { ...sessionPayload.user, premium_transfer_variant: variant },
    };
  }
  const review = { ...todayReviewItem, id: "mistake:review", source: "mistake", title: "I go yesterday" };
  let reviewID = "";
  const signals: string[] = [];
  page.on("request", request => {
    if (request.url().endsWith("/api/learning-events")) {
      const stage = request.postDataJSON()?.stage;
      if (stage?.startsWith("premium_transfer_")) signals.push(stage);
    }
  });
  let transferSaves = 0;
  await page.route("**/api/mistakes/transfer", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { completed: 1 } });
    expect(route.request().postDataJSON()).toEqual({ review_id: review.id });
    transferSaves += 1;
    return route.fulfill(transferSaves === 1 ? { status: 503 } : { json: { completed: 1 } });
  });
  await page.route(/\/api\/learning-reviews(?:\?|$)/, (route) => route.fulfill({ json: { items: [review] } }));
  await page.route("**/api/mistakes/practice/start", (route) => {
    reviewID = route.request().postDataJSON().review_id;
    return route.fulfill({ json: { mistake: { index: 0, review_id: review.id, word: review.title, correction: "I went yesterday" } } });
  });
  await page.route("**/api/mistakes/practice/answer", (route) => route.fulfill({
    json: { correct: true, xp: 8, mistake: { word: review.title, correction: "I went yesterday" } },
  }));
  await page.goto("/app/?view=home");
  const card = page.locator(".today-review");
  await expect(card).toContainText(review.title);
  await card.getByRole("button").click();
  await expect(page.locator(".context-display--mistakes")).toBeVisible();
  expect(reviewID).toBe(review.id);
  const answerRequest = page.waitForRequest("**/api/mistakes/practice/answer");
  const answer = page.locator(".mistake-practice-v2 input");
  await answer.fill("I went yesterday");
  await answer.press("Enter");
  expect((await answerRequest).postDataJSON()).toEqual({ text: "I went yesterday", review_id: review.id });
  const transfer = page.locator(".mistake-transfer");
  const premiumOffer = transfer.getByRole("button", { name: /Посмотреть Premium|Explore Premium/ });
  await expect(premiumOffer).toHaveCount(0);
  const transferAnswer = transfer.getByRole("textbox");
  await transferAnswer.fill("I go to the station yesterday.");
  await transferAnswer.press("Enter");
  await expect(transfer.getByRole("status")).toContainText(/Попробуйте ещё раз|Try again/);
  await transferAnswer.fill("Yesterday, I walked to the station.");
  await transferAnswer.press("Enter");
  await expect(transfer.getByRole("status")).toContainText(/Верно|Correct/);
  expect(signals).toEqual([]);
  const spacer = variant === "offer"
    ? await page.addStyleTag({ content: ".mistake-transfer__premium { margin-top: 200vh !important; }" })
    : null;
  await transfer.getByRole("button", { name: /Повторить сохранение|Retry saving/ }).click();
  await expect(transfer.getByRole("status")).toContainText(/Результат сохранён|Result saved/);
  expect(transferSaves).toBe(2);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("neriva-transfer-example:demor22:en") || "null")?.answer)).toBe("Yesterday, I walked to the station.");
  if (variant === "control") {
    await expect(premiumOffer).toHaveCount(0);
  } else {
    if (spacer) {
      await expect(premiumOffer).not.toBeInViewport();
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      expect(signals).toEqual([]);
      await spacer.evaluate(el => el.remove());
    }
    await premiumOffer.scrollIntoViewIfNeeded();
    if (variant === "offer") await expect.poll(() => signals).toEqual(["premium_transfer_shown"]);
    await premiumOffer.click();
    if (variant === "offer") await expect.poll(() => signals).toContain("premium_transfer_clicked");
    await expect(page.locator(".context-display--premium")).toBeVisible();
    await page.goBack();
  }
  await expect(transfer.getByRole("status")).toContainText(/Результат сохранён|Result saved/);
  await transfer.getByRole("button", { name: /К списку ошибок|Back to mistakes/ }).click();
  await expect(transfer).toHaveCount(0);
  if (variant !== "offer") expect(signals).toEqual([]);
  await page.goto("/app/?view=progress");
  await expect(page.locator(".weekly-transfer-example")).toContainText("Yesterday, I walked to the station.");
});

test("ordinary lesson restores its own draft and clears it after success", async ({ page }) => {
  const prompt = "Describe your next trip.";
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: { ...sessionPayload.user, active_lesson_prompt: prompt },
  };
  await page.goto("/app/?view=lesson");
  const answer = page.locator(".chat-workspace--lesson textarea");
  await answer.fill("I will go by train.");
  await page.reload();
  await expect(answer).toHaveValue("I will go by train.");
  const sent = page.waitForRequest("**/api/lesson/answer");
  await page.locator(".composer-submit-v2").click();
  expect((await sent).postDataJSON()).toMatchObject({ text: "I will go by train." });
  await expect.poll(() => page.evaluate(() => localStorage.getItem("neriva-lesson-draft:demor22"))).toBeNull();
});

for (const mode of ["text", "voice"] as const) {
  test(`ordinary lesson retries the original ${mode} submission after a lost response`, async ({ page }) => {
    const attempt = "acaf4da1e15a478f97ef3f7c7ee84d68";
    const prompt = "Give a short example.";
    const input = "This is my answer.";
    testSessionPayloadOverride = {
      ...sessionPayload,
      user: { ...sessionPayload.user, active_lesson_prompt: prompt, active_lesson_attempt_id: attempt },
    };
    const requests: Array<{ attempt?: string; body: string | null }> = [];
    await page.route("**/api/lesson/answer", async (route) => {
      const request = route.request();
      requests.push({ attempt: request.headers()["x-neriva-lesson-attempt"], body: request.postData() });
      if (requests.length === 1) return route.abort("failed");
      return route.fulfill({ json: { feedback: "Feedback restored from the original check.",
        transcript: input, from_voice: mode === "voice", replayed: true } });
    });
    await page.goto("/app/?view=lesson");
    const workspace = page.locator(".chat-workspace--lesson");
    const submit = workspace.locator(".composer-submit-v2");
    await expect(submit).toBeVisible();
    if (mode === "text") {
      const answer = workspace.locator("textarea");
      await answer.fill(input);
      await page.reload();
      await expect(answer).toHaveValue(input);
    } else {
      await workspace.locator('.voice-upload-control-v2 input[type="file"]').setInputFiles({
        name: "synthetic.webm", mimeType: "audio/webm", buffer: Buffer.from("synthetic retained recording"),
      });
      await expect(workspace.getByText("synthetic.webm").first()).toBeVisible();
    }
    await submit.click();
    await expect.poll(() => requests.length).toBe(1);
    await expect(submit).toBeEnabled();
    if (mode === "text") await expect(workspace.locator("textarea")).toHaveValue(input);
    else await expect(workspace.getByText("synthetic.webm").first()).toBeVisible();
    await submit.click();
    await expect(workspace.locator(".chat-interface")).toContainText("Feedback restored from the original check.");
    expect(requests.map((entry) => entry.attempt)).toEqual([attempt, attempt]);
    for (const entry of requests) {
      expect(entry.body).toContain(mode === "text" ? input : "synthetic retained recording");
    }
  });
}

test("home Continue resumes the existing ordinary lesson for a Premium learner", async ({ page }) => {
  usePremiumSession();
  await page.route(/\/api\/learning-reviews(?:\?|$)/, (route) => route.fulfill({ json: { items: [todayReviewItem] } }));
  let lessonStarts = 0;
  let tutorStarts = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/ai-tutor/start")) tutorStarts += 1;
  });
  await page.unroute("**/api/lesson/start");
  await page.route("**/api/lesson/start", (route) => {
    lessonStarts += 1;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      prompt: "Resume this existing ordinary lesson.",
      example: "I have a reservation under the name Ivan Petrov.",
      question_audio_text: "Could you please show me your passport?",
    }) });
  });
  await page.goto("/app/?view=lesson");
  await page.locator(".lesson-empty-v2 button").click();
  await expect(page.locator(".context-display--lesson")).toContainText("Resume this existing ordinary lesson.");
  await openSection(page, "home");
  await expect(page.locator(".today-review").getByRole("button")).toBeDisabled();
  const resume = page.locator(".learning-start button").first();
  await expect(page.locator(".learning-start__mode")).toHaveText(appCopy("ru", "new_lesson"));
  await expect(page.locator(".learning-start__resume")).toContainText("Resume this existing ordinary lesson.");
  await expect(page.locator(".learning-start__resume")).toContainText(appCopy("ru", "lesson_answer"));
  await expect(resume).toContainText(appCopy("ru", "tutor_continue"));
  await resume.click();
  await expect(page.locator(".context-display--lesson")).toBeVisible();
  await expect(page.locator(".context-display--lesson")).toContainText("Resume this existing ordinary lesson.");
  await expect(page.locator(".context-display--lesson textarea")).toBeVisible();
  expect(lessonStarts).toBe(1);
  expect(tutorStarts).toBe(0);
});

test("lesson answer shortcut focuses a reachable reply and keeps lesson progression", async ({ page, isMobile }) => {
  usePremiumSession();
  const prompt = "Complete the hotel check-in exercise.";
  const taskLines = Array.from({ length: 40 }, (_, index) => `Example ${index + 1}: read this line before you answer.`).join("\n");
  const draft = "I have a reservation under the name Alex.";
  const correction = "Could you check my reservation under the name Alex?";
  await page.route("**/api/lesson/start", (route) => route.fulfill({ json: {
    prompt: `${prompt}\n${taskLines}`,
    example: draft,
    question_audio_text: "Could you tell me your name?",
  } }));
  await page.route("**/api/lesson/answer", (route) => route.fulfill({ json: {
    correction,
    explanation: "Use a polite request at check-in.",
  } }));

  await page.goto("/app/?view=lesson");
  const lesson = page.locator(".context-display--lesson");
  const shortcut = lesson.getByRole("button", { name: /К ответу|Go to answer/ });
  await expect(shortcut).toHaveCount(0);
  const startedEvent = page.waitForRequest((request) => request.url().endsWith("/api/learning-events") && request.postDataJSON()?.stage === "lesson_started");
  await page.locator(".lesson-empty-v2 button").click();
  const attemptID = (await startedEvent).postDataJSON().attempt_id;
  await expect(lesson.locator(".chat-interface")).toContainText(prompt);
  await expect(shortcut).toBeInViewport();
  const textarea = lesson.locator("textarea");
  await expect(textarea).not.toBeInViewport();
  await shortcut.click();
  await expect(textarea).toBeFocused();
  await expect(textarea).toBeInViewport();
  await expect.poll(async () => {
    const reply = await textarea.boundingBox();
    const bottom = isMobile ? (await page.locator(".learning-bottom-nav").boundingBox())!.y : page.viewportSize()!.height;
    return reply !== null && reply.y >= 0 && reply.y + reply.height <= bottom;
  }).toBe(true);
  await textarea.fill(draft);
  const submission = page.waitForRequest((request) => request.url().endsWith("/api/lesson/answer") && request.method() === "POST");
  const checkedEvent = page.waitForRequest((request) => request.url().endsWith("/api/learning-events") && request.postDataJSON()?.stage === "answer_checked");
  await lesson.locator(".composer-submit-v2").click();
  expect((await submission).postDataJSON()).toMatchObject({ text: draft });
  const checked = (await checkedEvent).postDataJSON();
  expect(attemptID).toEqual(expect.any(String));
  expect(checked).toEqual({ id: expect.any(String), attempt_id: attemptID, stage: "answer_checked", format: "text", elapsed_ms: expect.any(Number) });
  await expect(lesson.locator(".chat-interface")).toContainText(correction);
  await expect(lesson.locator(".chat-interface")).toContainText(prompt);
  await expect(lesson.locator(".lesson-panel-next-v2")).toBeVisible();
  await expect(shortcut).toHaveCount(0);
  const summary = lesson.locator(".lesson-result-summary");
  await expect(summary).toContainText(correction);
  await expect(summary).toContainText(draft);
  await expect(summary).toContainText("Use a polite request at check-in.");
  await expect(summary.locator(".audio-wave-button-v2")).toBeVisible();
  await expect(summary).toBeFocused();
  await expect(summary).toBeInViewport();
  const retry = summary.locator(".lesson-voice-retry");
  await retry.locator("summary").click();
  await retry.locator('input[type="file"]').setInputFiles({
    name: "repeat.webm", mimeType: "audio/webm", buffer: Buffer.from("test-audio"),
  });
  await expect(retry.locator("audio")).toBeVisible();
  await page.route("**/api/pronunciation/check", (route) => route.abort("internetdisconnected"), { times: 1 });
  const check = retry.getByRole("button", { name: appCopy("ru", "check"), exact: true });
  await check.click();
  await expect(retry.getByRole("status")).toContainText("Не удалось проверить запись");
  await expect(retry.locator("audio")).toBeVisible();
  const retryRequest = page.waitForRequest("**/api/pronunciation/check");
  await check.click();
  expect((await retryRequest).postData()).toContain(correction);
  await expect(retry.locator(".pronunciation-report-v2")).toBeVisible();
  await summary.getByRole("button", { name: appCopy("ru", "word_game") }).click();
  await expect(page).toHaveURL(/view=word-game/);
});


test("ordinary text lesson offers one focused correction and a local self-check", async ({ page }, testInfo) => {
  const localOrigin = new URL(testInfo.project.use.baseURL!).origin;
  await page.context().route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === localOrigin && !url.pathname.startsWith("/api/")
      ? route.fallback() : route.abort();
  });
  const answers: Array<unknown> = [];
  const lessonMutations: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") return;
    const { pathname } = new URL(request.url());
    if (/^\/api\/(?:lesson|mistakes|practice|pronunciation)\b/.test(pathname)) lessonMutations.push(pathname);
  });
  await page.route("**/api/lesson/start", (route) => route.fulfill({ json: {
    lesson: "Ask about a hotel booking you made yesterday.",
  } }));
  await page.route("**/api/lesson/answer", (route) => {
    answers.push(route.request().postDataJSON());
    const first = answers.length === 1;
    return route.fulfill({ json: first ? {
      feedback: "A longer coach comment. Make the time reference clearer.",
      from_voice: false, transcript: "I booked a room yesterday.",
      correction_audio_text: "Did you receive my hotel booking?",
      mistakes: [
        { word: "ook", correction: "look", explanation: "A false substring match." },
        { word: "BOOK", correction: "book", explanation: "No change." },
        { word: "book", correction: "booked", explanation: "Use the past tense for yesterday." },
        { word: "room", correction: "quiet room", explanation: "An optional detail." },
      ],
    } : {
      feedback: "That request works as written.",
      from_voice: false, transcript: "Can you confirm my reservation?",
      correction_audio_text: "Could you confirm my reservation, please?",
      mistakes: [],
    } });
  });
  await page.goto("/app/?view=lesson");
  await page.locator(".lesson-empty-v2 button").click();
  await page.locator(".composer-panel-v2 textarea").fill("I book a room yesterday.");
  await page.locator(".composer-submit-v2").click();

  const result = page.locator(".lesson-result-summary");
  await expect(result).toBeFocused();
  await expect(result.getByText("I book a room yesterday.", { exact: true })).toBeVisible();
  await expect(result.getByText("booked", { exact: true })).toBeVisible();
  await expect(result.getByText("Did you receive my hotel booking?", { exact: true })).toHaveCount(0);
  await expect(result.getByText("Use the past tense for yesterday.", { exact: true })).toBeHidden();
  await expect(page.locator(".chat-interface")).not.toContainText("A longer coach comment.");
  const why = result.getByText("Почему?", { exact: true });
  await why.focus();
  await page.keyboard.press("Enter");
  await expect(result.getByText("Use the past tense for yesterday.", { exact: true })).toBeVisible();
  await expect(result.getByText("An optional detail.", { exact: true })).toBeHidden();
  await result.getByText("Подробный разбор", { exact: true }).click();
  await expect(result.getByText("A longer coach comment.", { exact: false })).toBeVisible();

  const train = result.getByRole("button", { name: "Потренироваться в тексте" });
  await train.focus();
  await page.keyboard.press("Enter");
  const draft = result.getByRole("textbox", { name: "Тренировочный ответ" });
  await expect(draft).toBeFocused();
  await expect(draft).toHaveAccessibleDescription("Этот черновик не отправляется. Проверки и XP нет.");
  await draft.fill("I booked a room yesterday.");
  await page.keyboard.press("Enter");
  await result.getByRole("button", { name: "Сверить с образцом" }).click();
  await expect(result.getByRole("heading", { name: "Для самопроверки" })).toBeFocused();
  await expect(result.locator(".lesson-text-feedback__comparison").getByText("I booked a room yesterday.", { exact: true })).toBeVisible();
  expect(answers).toEqual([{ text: "I book a room yesterday." }]);
  expect(lessonMutations).toEqual(["/api/lesson/start", "/api/lesson/answer"]);

  await result.locator(".lesson-panel-next-v2").click();
  await page.locator(".composer-panel-v2 textarea").fill("Can you confirm my reservation?");
  await page.locator(".composer-submit-v2").click();
  await expect(page.locator(".chat-interface")).toContainText("That request works as written.");
  await expect(result.getByRole("button", { name: "Потренироваться в тексте" })).toHaveCount(0);
  await expect(result.getByRole("textbox", { name: "Тренировочный ответ" })).toHaveCount(0);
});

test("ordinary lesson private text check remains explicit, scoped and recoverable", async ({ page }, testInfo) => {
  const origin = new URL(testInfo.project.use.baseURL!).origin;
  await page.context().route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin && !url.pathname.startsWith("/api/") ? route.fallback() : route.abort();
  });
  let lesson = 0;
  let answerCalls = 0;
  const attempt = (i: number) => "a".repeat(31) + i.toString(16);
  await page.route("**/api/lesson/start", (route) => route.fulfill({ json: {
    lesson: `Practice the past tense, lesson ${++lesson}.`,
    lesson_attempt_id: attempt(lesson),
  } }));
  await page.route("**/api/lesson/answer", (route) => {
    ++answerCalls;
    return route.fulfill({ json: {
      feedback: "One synthetic correction.", from_voice: false, transcript: "I goed home yesterday.",
      mistakes: [{ word: "goed", correction: "went", explanation: "Use the past form of go." }],
      text_retry: {
        challenge_id: "b".repeat(64), source_lesson_attempt_id: attempt(lesson === 2 ? 1 : lesson),
        level: "A2", instruction: "Перепишите предложение, сохранив его смысл.",
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      },
    } });
  });
  const checks: unknown[] = [];
  let finishLate: (() => Promise<void>) | undefined;
  await page.route(/\/api\/lesson\/text-retry(?:\?|$)/, async (route) => {
    checks.push(route.request().postDataJSON());
    if (checks.length === 1) return route.abort("internetdisconnected");
    if (checks.length === 2) return route.fulfill({ json: {
      outcome: "not_checked", feedback: "Сравните ответ с образцом.",
    } });
    if (checks.length === 3) return route.fulfill({ json: {
      outcome: "accepted", feedback: "Сервер подтвердил прошедшую форму.",
    } });
    if (checks.length === 4) return route.fulfill({ status: 409, json: {
      error: { code: "text_retry_unavailable", message: "Expired" },
    } });
    finishLate = () => route.fulfill({ json: {
      outcome: "accepted", feedback: "Старый ответ не должен появиться.",
    } }).catch(() => {});
  });

  await page.goto("/app/?view=lesson");
  const summary = page.locator(".lesson-result-summary");
  const panel = summary.locator(".lesson-text-feedback");
  const draft = panel.getByRole("textbox", { name: "Тренировочный ответ" });
  const check = panel.getByRole("button", { name: "Проверить ответ", exact: true });
  const status = panel.getByRole("status");
  const next = () => summary.locator(".lesson-panel-next-v2").click();
  const complete = async () => {
    await page.locator(".composer-panel-v2 textarea").fill("I goed home yesterday.");
    await page.locator(".composer-submit-v2").click();
    await panel.getByRole("button", { name: "Потренироваться в тексте" }).click();
  };
  await page.locator(".lesson-empty-v2 button").click();
  await complete();
  await expect(check).toBeDisabled();
  await expect(draft).toHaveAccessibleDescription(/отправится только по кнопке/);
  await draft.fill("x".repeat(201));
  await expect(check).toBeDisabled();
  await expect(panel.getByText(/не больше 200 знаков/)).toBeVisible();

  await draft.fill("I returned home yesterday.");
  await draft.press("Enter");
  expect(checks).toHaveLength(0);
  await check.click();
  await expect(status).toContainText("Не удалось проверить ответ.");
  await expect(draft).toHaveValue("I returned home yesterday.\n");
  await check.click();
  await expect(status).toContainText("Вариант не проверен");
  await expect(status).not.toContainText("Ответ принят");
  expect(checks[0]).toEqual({
    challenge_id: "b".repeat(64), source_lesson_attempt_id: attempt(1),
    text: "I returned home yesterday.",
  });

  await draft.fill("I went home yesterday.");
  await expect(status).not.toContainText("Вариант не проверен");
  await check.click();
  await expect(status).toContainText("Ответ принят");
  await expect(status).toContainText("Сервер подтвердил прошедшую форму.");
  await check.click();
  await expect(check).toHaveCount(0);
  await expect(status).toContainText("Проверка больше недоступна");
  await expect(status).not.toContainText("Ответ принят");
  await expect(draft).toHaveValue("I went home yesterday.");
  await panel.getByRole("button", { name: "Сверить с образцом" }).click();
  await expect(panel.getByRole("heading", { name: "Для самопроверки" })).toBeVisible();
  expect(answerCalls).toBe(1);

  await next();
  await complete();
  await expect(check).toHaveCount(0);
  await expect(draft).toHaveAccessibleDescription("Этот черновик не отправляется. Проверки и XP нет.");

  await next();
  await complete();
  await draft.fill("I went home yesterday.");
  await check.click();
  await expect.poll(() => Boolean(finishLate)).toBe(true);
  await next();
  await expect(page.locator(".chat-interface")).toContainText("lesson 4");
  await finishLate!();
  finishLate = undefined;
  await complete();
  await expect(status).not.toContainText("Старый ответ");

  await draft.fill("Yesterday I went home.");
  await check.click();
  await expect.poll(() => Boolean(finishLate)).toBe(true);
  // The mock keeps the same account; the app must still honor its auth generation signal.
  await page.evaluate(() => {
    const key = "neriva-auth-change-v1";
    localStorage.setItem(key, "synthetic-relogin");
    window.dispatchEvent(new StorageEvent("storage", { key }));
  });
  await expect(page.locator(".lesson-empty-v2")).toBeVisible();
  await finishLate!();
  await expect(panel).toHaveCount(0);
  await expect(page.getByText("Старый ответ не должен появиться.")).toHaveCount(0);
  expect(answerCalls).toBe(4);
  expect(checks).toHaveLength(6);
});
test("ordinary lesson transfer is explicit, deferred and keeps the existing Today review", async ({ page }, testInfo) => {
  const origin = new URL(testInfo.project.use.baseURL!).origin;
  await page.context().route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin && !url.pathname.startsWith("/api/") ? route.fallback() : route.abort();
  });
  const cap = "lesson-text-transfer-v1";
  const attempt = "a".repeat(32);
  const reviewId = "mistake:" + "b".repeat(64);
  const proof = () => attempt + "." + Math.floor((Date.now() + 60_000) / 1000) + "." + "c".repeat(64);
  const pending: { value?: string } = {};
  let responses: "off" | "enabled" = "off";
  let queue: "old" | "due" | "complete" = "old";
  let legacy = 0;
  const enrollmentBodies: unknown[] = [];
  const checkBodies: unknown[] = [];
  const stages: string[] = [];
  await page.route("**/api/learning-events", (route) => {
    stages.push(route.request().postDataJSON().stage);
    return route.fulfill({ json: { stored: true } });
  });
  const newResponse = (outcome: string, feedback: string) => ({ outcome, feedback });
  await page.route("**/api/lesson/start", (route) => route.fulfill({ json: {
    lesson: "Write about going home yesterday.", lesson_attempt_id: attempt,
  } }));
  await page.route("**/api/lesson/answer", (route) => route.fulfill({ json: {
    feedback: "Use the past.", from_voice: false, transcript: "I goed home yesterday.",
    mistakes: [{ word: "goed", correction: "went", explanation: "Past form." }],
    text_retry: { challenge_id: "a".repeat(64), source_lesson_attempt_id: attempt, level: "A2",
      instruction: "Перепишите фразу в прошедшем времени.", expires_at: new Date(Date.now() + 60_000).toISOString() },
  } }));
  await page.route(/\/api\/lesson\/text-retry(?:\?|$)/, (route) => {
    if (responses === "off") return route.fulfill({ json: newResponse("accepted", "Проверили исходную правку.") });
    expect(new URL(route.request().url()).searchParams.get("cap")).toBe(cap);
    pending.value = proof();
    return route.fulfill({ json: { ...newResponse("accepted", "Проверили исходную правку."),
      transfer_enrollment: { origin_review_id: reviewId, enrollment_proof: pending.value,
        expires_at: new Date(Date.now() + 60_000).toISOString() } } });
  });
  await page.route(/\/api\/lesson\/text-transfer\/enroll\?/, (route) => {
    expect(new URL(route.request().url()).searchParams.get("cap")).toBe(cap);
    enrollmentBodies.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: "scheduled", due_at: new Date(Date.now() + 86_400_000).toISOString() } });
  });
  await page.route(/\/api\/learning-reviews(?:\?|$)/, (route) => {
    const row = { id: reviewId, source: "mistake", title: "goed", due_at: "2026-01-01T07:00:00Z", status: "due" };
    if (queue === "complete") return route.fulfill({ json: { items: [] } });
    if (queue === "due") {
      expect(new URL(route.request().url()).searchParams.get("cap")).toBe(cap);
      return route.fulfill({ json: { items: [{ ...row, text_transfer: {
        challenge_id: "f".repeat(64) + "." + Math.floor((Date.now() + 60_000) / 1000) + "." + "d".repeat(64),
        expires_at: new Date(Date.now() + 60_000).toISOString(), level: "A2",
        instruction: "Напишите другу по-английски: в понедельник вы сходили в музей.",
      } }] } });
    }
    return route.fulfill({ json: { items: [row] } });
  });
  await page.route(/\/api\/lesson\/text-transfer\/check\?/, (route) => {
    expect(new URL(route.request().url()).searchParams.get("cap")).toBe(cap);
    checkBodies.push(route.request().postDataJSON());
    if (checkBodies.length === 1) return route.abort("internetdisconnected");
    if (checkBodies.length === 2) return route.fulfill({ json: newResponse("not_checked", "Сравните с образцом.") });
    if (checkBodies.length === 3) return route.fulfill({ status: 409, json: { error: { code: "text_transfer_unavailable" } } });
    queue = "complete";
    return route.fulfill({ json: newResponse("accepted", "Вы использовали went и сохранили смысл.") });
  });
  await page.route("**/api/mistakes/practice/start", (route) => {
    legacy++;
    return route.fulfill({ json: { empty: false, mistake: { index: 0, review_id: reviewId, word: "goed", correction: "went" } } });
  });
  await page.goto("/app/?view=lesson");
  await page.locator(".lesson-empty-v2 button").click();
  await page.locator(".composer-panel-v2 textarea").fill("I goed home yesterday.");
  await page.locator(".composer-submit-v2").click();
  const panel = page.locator(".lesson-text-feedback");
  await panel.getByRole("button", { name: "Потренироваться в тексте" }).click();
  const original = panel.getByRole("textbox", { name: "Тренировочный ответ" });
  await original.fill("I went home yesterday.");
  const check = panel.getByRole("button", { name: "Проверить ответ", exact: true });
  await check.click();
  await expect(panel).toContainText("Проверили исходную правку.");
  const optIn = panel.getByRole("button", { name: "Запланировать повторение" });
  await expect(optIn).toHaveCount(0);
  responses = "enabled";
  await check.click();
  await expect(optIn).toBeVisible({ timeout: 4000 });
  expect(enrollmentBodies).toEqual([]);
  await optIn.click();
  await expect(panel).toContainText(/через 24 часа/i);
  await expect(panel).toContainText(/нет отдельного напоминания/i);
  expect(enrollmentBodies).toEqual([{ origin_review_id: reviewId, enrollment_proof: pending.value }]);

  const home = "/app/?view=home&review=" + encodeURIComponent(reviewId);
  await page.goto(home);
  const today = page.locator(".today-review");
  const newAction = today.getByRole("button", { name: "Попробовать в новой ситуации" });
  const oldAction = today.getByRole("button", { name: "Исправить ошибку" });
  await expect(oldAction).toBeVisible();
  await expect(newAction).toHaveCount(0);
  queue = "due";
  await page.goto(home);
  await expect(today).toHaveCount(1);
  await expect(oldAction).toBeVisible();
  await newAction.click();
  const input = today.getByRole("textbox", { name: "Ответ в новой ситуации" });
  const run = today.getByRole("button", { name: "Проверить новый ответ" });
  await expect(input).toBeFocused();
  await input.fill("I went to the zoo on Monday.");
  await input.press("Enter");
  expect(checkBodies).toHaveLength(0);
  await run.click();
  await expect(today).toContainText("Черновик остался");
  await expect(input).toHaveValue("I went to the zoo on Monday.\n");
  await run.click();
  await expect(today).toContainText("Вариант не проверен");
  await expect(today).not.toContainText("Ответ неверен");
  await run.click();
  await expect(today).toContainText("Доступно обычное повторение ошибки");
  await expect(oldAction).toBeVisible();
  await expect(newAction).toHaveCount(0);

  await page.goto(home);
  await newAction.click();
  await input.fill("I went to the museum on Monday.");
  await run.click();
  await expect(today).toContainText("Вы использовали went и сохранили смысл.");
  await expect(today).toContainText("XP не начисляются");
  await expect(oldAction).toHaveCount(0);
  expect(checkBodies[3]).toEqual({ origin_review_id: reviewId, challenge_id: expect.stringMatching(/^[a-f0-9]{64}\.[0-9]+\.[a-f0-9]{64}$/),
    text: "I went to the museum on Monday." });
  expect(legacy).toBe(0);
  expect(stages.filter((stage) => !["today_opened", "review_due", "lesson_started", "answer_submitted", "answer_checked"].includes(stage))).toEqual([]);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toContain("I went to the museum on Monday.");
  expect(stored).not.toContain(pending.value);
});

test("ordinary lesson transfer discards late enrollment and same-account relogin responses", async ({ page }, testInfo) => {
  const origin = new URL(testInfo.project.use.baseURL!).origin;
  await page.context().route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin && !url.pathname.startsWith("/api/") ? route.fallback() : route.abort();
  });
  let lesson = 0;
  let checkLate: (() => Promise<void>) | undefined;
  let enrollmentLate: (() => Promise<void>) | undefined;
  let showTransfer = true;
  let failNewLesson = false;
  await page.route("**/api/session", (route) => route.fulfill({ json: { ...sessionPayload, user: { ...sessionPayload.user, lessons_today: 0 } } }));
  const reviewId = "mistake:" + "b".repeat(64);
  const attempt = () => "a".repeat(31) + lesson.toString(16);
  const expiry = () => new Date(Date.now() + 60_000).toISOString();
  const tokenExpiry = () => Math.floor((Date.now() + 60_000) / 1000);
  await page.route("**/api/lesson/start", (route) => failNewLesson
    ? route.fulfill({ status: 503, json: { error: "Synthetic unavailable lesson" } })
    : route.fulfill({ json: { lesson: "Write about yesterday. Lesson " + ++lesson, lesson_attempt_id: attempt() } }));
  await page.route("**/api/lesson/answer", (route) => route.fulfill({ json: {
    feedback: "Use the past.", from_voice: false, transcript: "I goed home yesterday.",
    mistakes: [{ word: "goed", correction: "went" }],
    text_retry: { challenge_id: "a".repeat(64), source_lesson_attempt_id: attempt(), level: "A2",
      instruction: "Прошедшее время.", expires_at: expiry() },
  } }));
  await page.route(/\/api\/lesson\/text-retry(?:\?|$)/, (route) => route.fulfill({ json: {
    outcome: "accepted", feedback: "Проверили исходную правку.",
    transfer_enrollment: { origin_review_id: reviewId, expires_at: expiry(),
      enrollment_proof: attempt() + "." + tokenExpiry() + "." + "c".repeat(64) },
  } }));
  await page.route(/\/api\/lesson\/text-transfer\/enroll\?/, (route) => {
    enrollmentLate = () => route.fulfill({ json: { status: "scheduled", due_at: new Date(Date.now() + 86_400_000).toISOString() } }).catch(() => {});
  });
  await page.route(/\/api\/learning-reviews(?:\?|$)/, (route) => route.fulfill({ json: { items: [{
    id: reviewId, source: "mistake", title: "goed", due_at: "2026-01-01T07:00:00Z", status: "due",
    text_transfer: showTransfer ? { challenge_id: "b".repeat(64) + "." + tokenExpiry() + "." + "c".repeat(64),
      expires_at: expiry(), level: "A2", instruction: "Скажите, куда вы сходили в понедельник." } : undefined,
  }] } }));
  await page.route(/\/api\/lesson\/text-transfer\/check\?/, (route) => {
    checkLate = () => route.fulfill({ json: { outcome: "accepted", feedback: "Этот поздний результат не должен появиться." } }).catch(() => {});
  });
  await page.goto("/app/?view=lesson");
  await page.locator(".lesson-empty-v2 button").click();
  const finish = async () => {
    await page.locator(".composer-panel-v2 textarea").fill("I goed home yesterday.");
    await page.locator(".composer-submit-v2").click();
  };
  await finish();
  const panel = page.locator(".lesson-text-feedback");
  await panel.getByRole("button", { name: "Потренироваться в тексте" }).click();
  await panel.getByRole("textbox", { name: "Тренировочный ответ" }).fill("I went home yesterday.");
  await panel.getByRole("button", { name: "Проверить ответ", exact: true }).click();
  await panel.getByRole("button", { name: "Запланировать повторение" }).click();
  await expect.poll(() => Boolean(enrollmentLate)).toBe(true);
  await page.locator(".lesson-result-summary .lesson-panel-next-v2").click();
  await expect(page.locator(".chat-interface")).toContainText("Lesson 2");
  await enrollmentLate!();
  await finish();
  await expect(panel).toBeVisible();
  await expect(page.getByText(/Повторение запланировано/)).toHaveCount(0);

  await page.goto("/app/?view=home&review=" + encodeURIComponent(reviewId));
  const today = page.locator(".today-review");
  await today.getByRole("button", { name: "Попробовать в новой ситуации" }).click();
  await today.getByRole("textbox", { name: "Ответ в новой ситуации" }).fill("I went to the museum on Monday.");
  await today.getByRole("button", { name: "Проверить новый ответ" }).click();
  await expect.poll(() => Boolean(checkLate)).toBe(true);
  showTransfer = false;
  await page.evaluate(() => {
    const key = "neriva-auth-change-v1";
    localStorage.setItem(key, "synthetic-same-account-relogin");
    window.dispatchEvent(new StorageEvent("storage", { key }));
  });
  await expect(today.getByRole("button", { name: "Исправить ошибку" })).toBeVisible();
  await expect(today.getByRole("textbox", { name: "Ответ в новой ситуации" })).toHaveCount(0);
  await checkLate!();
  await expect(page.getByText("Этот поздний результат не должен появиться.")).toHaveCount(0);
  await expect(today.getByText("Повторение завершено")).toHaveCount(0);

  showTransfer = true;
  checkLate = undefined;
  await page.route("**/api/settings", (route) => {
    expect(route.request().postDataJSON()).toEqual({ interface_language: "en" });
    showTransfer = false;
    return route.fulfill({ json: { ...sessionPayload, user: { ...sessionPayload.user, interface_language: "en" } } });
  });
  await page.goto("/app/?view=home&review=" + encodeURIComponent(reviewId));
  await today.getByRole("button", { name: "Попробовать в новой ситуации" }).click();
  await today.getByRole("textbox", { name: "Ответ в новой ситуации" }).fill("I went to the museum on Monday.");
  await today.getByRole("button", { name: "Проверить новый ответ" }).click();
  await expect.poll(() => Boolean(checkLate)).toBe(true);
  const picker = page.locator(testInfo.project.use.isMobile ? ".mobile-language-select-v2" : ".v2-language-select");
  await picker.getByRole("button").first().click();
  await picker.getByRole("option", { name: "EN", exact: true }).click();
  await expect(today.getByRole("button", { name: "Fix the mistake" })).toBeVisible();
  await expect(today.getByRole("textbox")).toHaveCount(0);
  await checkLate!();
  await expect(page.getByText("Этот поздний результат не должен появиться.")).toHaveCount(0);
  await expect(today.getByText("Review complete")).toHaveCount(0);

  // A failed lesson start leaves Today mounted but must not refresh the authorization
  // of an offer fetched under the previous lesson epoch.
  showTransfer = true;
  failNewLesson = true;
  await page.goto("/app/?view=home&review=" + encodeURIComponent(reviewId));
  const alternate = today.getByRole("button", { name: "Попробовать в новой ситуации" });
  await expect(alternate).toBeVisible();
  const failure = page.waitForResponse((reply) => reply.url().endsWith("/api/lesson/start") && reply.status() === 503);
  await page.locator(".today-path [data-view=lesson]").click();
  await failure;
  await expect(today.getByRole("button", { name: "Исправить ошибку" })).toBeEnabled();
  await expect(alternate).toHaveCount(0);
});

test("next long lesson starts at the document beginning after completing the previous lesson", async ({ page }) => {
  let starts = 0;
  await page.unroute("**/api/lesson/start");
  await page.route("**/api/lesson/start", (route) => {
    starts += 1;
    const lines = Array.from({ length: 45 }, (_, index) => `Step ${index + 1}: read this useful lesson sentence.`).join("\n");
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      prompt: `Long lesson ${starts}: read from the beginning.\n${lines}`,
      example: "I have a reservation under the name Ivan Petrov.",
      question_audio_text: "Could you please show me your passport?",
    }) });
  });
  await page.goto("/app/?view=lesson");
  await page.locator(".lesson-empty-v2 button").click();
  await expect(page.locator(".chat-interface")).toContainText("Long lesson 1: read from the beginning.");
  await page.locator(".context-display--lesson textarea").fill("I have a reservation under the name Ivan Petrov.");
  await page.locator(".composer-submit-v2").click();
  await expect(page.locator(".lesson-panel-next-v2")).toBeVisible();
  await page.locator(".lesson-panel-next-v2").click();
  await expect(page.locator(".chat-interface")).toContainText("Long lesson 2: read from the beginning.");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(200);
  await expect(page.locator(".chat-interface__scroll")).toHaveCSS("overflow-y", "visible");
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeGreaterThan(page.viewportSize()!.height);
  expect(starts).toBe(2);
});

test("long practice feedback remains reachable through the document scroll", async ({ page, isMobile }) => {
  const marker = "Final practice feedback marker.";
  const explanation = Array.from({ length: 45 }, (_, index) => `Feedback ${index + 1}: keep the natural word order in your next sentence.`).join("\n") + `\n${marker}`;
  await page.unroute("**/api/practice");
  await page.route("**/api/practice", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
    correction: "Could you repeat that, please?", explanation,
  }) }));
  await page.goto("/app/?view=practice");
  await page.locator(".composer-panel-v2 textarea").fill("Can you repeat?");
  await page.locator(".composer-submit-v2").click();
  await expect(page.locator(".chat-interface")).toContainText(marker);
  await expect(page.locator(".chat-interface__scroll")).toHaveCSS("overflow-y", "visible");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const markerBox = await page.locator(".chat-interface").evaluate((node, text) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let current: Node | null;
    while ((current = walker.nextNode())) {
      const index = (current.textContent || "").indexOf(text);
      if (index < 0) continue;
      const range = document.createRange();
      range.setStart(current, index);
      range.setEnd(current, index + text.length);
      const box = range.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom };
    }
    return null;
  }, marker);
  expect(markerBox).not.toBeNull();
  expect(markerBox!.top).toBeGreaterThanOrEqual(0);
  const bottom = isMobile ? (await page.locator(".learning-bottom-nav").boundingBox())!.y : page.viewportSize()!.height;
  expect(markerBox!.bottom).toBeLessThanOrEqual(bottom - 4);
});

test("app shell embeds branded loader before JavaScript hydrates", () => {
  const html = readFileSync("index.html", "utf8");
  expect(html).toContain('class="poliglot-boot"');
  expect(html).toContain("/app/assets/neriva-symbol.png");
  expect(html).toContain("NERIVA");
  expect(html).toContain("poliglotBootSpin");
  expect(html).toContain("poliglotBootOrbit");
  expect(html).toContain("poliglotBootBackground");
  expect(html).toContain("poliglotBootDrift");
});

test("PWA service worker limits cleanup to app shell caches", () => {
  const worker = readFileSync("public/offline-deck-sw.js", "utf8");
  expect(worker).toContain('const CACHE_NAME = "neriva-app-static-v4"');
  expect(worker).toContain("neriva-app-static-|poliglot-v2-static-shell-");
});

test("PWA caches static app assets without caching API responses", () => {
  const worker = readFileSync("public/offline-deck-sw.js", "utf8");
  expect(worker).toContain('url.pathname.startsWith("/api/")');
  expect(worker).toContain("isBuildAsset(url)");
  expect(worker).toContain("if (validAsset(url.pathname, cached)) return cached");
  expect(worker).toContain("cacheShell");
});

test("v2 required labels are localized for all 35 interface languages", () => {
  const keys = [
    "roleplay",
    "phrasebook",
    "offline_decks",
    "dashboard",
    "referrals",
    "daily_quests",
    "weekly_plan",
    "daily_route",
    "v2_learning_lab",
    "v2_learning_lab_title",
    "tutor_short_hint",
    "offline_decks_title",
    "offline_short_hint",
    "send_code",
    "refresh_deck",
    "payment_history_title",
    "date",
    "plan",
    "method",
    "status",
    "nav_lesson_desc",
    "nav_practice_desc",
    "nav_roleplay_desc",
    "nav_phrasebook_desc",
    "nav_offline_desc",
    "nav_tools_desc",
    "nav_mistakes_desc",
    "nav_spelling_desc",
    "nav_progress_desc",
    "choose_another_scenario",
    "choose_tool",
    "skip",
    "cancel",
    "save_to_phrasebook",
    "phrasebook_title",
    "empty_phrasebook",
    "auth_fill_required",
    "auth_telegram_title",
    "auth_login_hint",
    "auth_register_hint",
    "auth_support",
    "auth_subtitle",
    "auth_referral_placeholder",
    "auth_finish_account",
    "auth_words",
    "auth_card_lessons",
    "auth_card_words",
    "auth_card_telegram",
    "auth_privacy_consent",
    "auth_privacy_policy",
    "auth_privacy_required",
    "choose_mistake",
    "back_to_mistake_list",
    "correct_spelling",
    "train_similar",
    "confirm_clear_mistakes",
    "yes_clear",
    "mistake_groups",
    "no_mistakes_loaded",
    "referral_invitee_terms",
    "referral_inviter_terms",
    "referral_direct_terms",
    "referral_indirect_terms",
    "referral_withdraw_terms",
    "referral_invitees",
    "referral_invitees_title",
    "level_3_status",
    "earned",
    "reached",
    "not_yet",
    "no_referral_invitees",
    "roleplay_loading",
    "roleplay_answer_placeholder",
    "logout",
    "lessons_today",
    "practice_today",
    "voices_today",
    "smart_training_plan",
    "today_plan_title",
    "today_plan_body_active",
    "today_plan_body_steady",
    "today_plan_words_title",
    "today_plan_words_body",
    "today_plan_speak_title",
    "today_plan_speak_body",
    "today_plan_listen_title",
    "today_plan_listen_body",
    "today_plan_repair_title",
    "today_plan_repair_body",
    "monday_short",
    "tuesday_short",
    "wednesday_short",
    "thursday_short",
    "friday_short",
    "saturday_short",
    "sunday_short",
    "plan_words",
    "plan_words_count",
    "plan_practice",
    "plan_practice_count",
    "plan_listening",
    "plan_listening_count",
    "plan_roleplay",
    "plan_roleplay_count",
    "plan_pronunciation",
    "plan_pronunciation_count",
    "plan_offline",
    "plan_offline_count",
    "plan_dashboard",
    "weekly_review",
    "daily_quests_title",
    "weekly_plan_title",
    "habit_calendar_title",
    "roleplay_title",
    "roleplay_subtitle",
    ...roleplayScenarioIds.flatMap((id) => [`roleplay_scenario_${id}`, `roleplay_scenario_${id}_description`]),
    "mistake_group_grammar",
    "mistake_group_word_order",
    "mistake_group_vocabulary",
    "mistake_group_politeness",
    "mistake_group_spelling",
    "security",
    "change_password",
    "current_password",
    "new_password",
    "confirm_password",
    "password_min_hint",
    "passwords_do_not_match",
    "passwords_match",
    "save_password",
    "auth_password_hint",
    "auth_password_confirm_hint",
    "auth_password_placeholder",
    "auth_password_confirm_placeholder",
    "pay_stars",
    "payment_stars_instruction",
    "free_plan_title",
    "free_plan_tier",
    "free_plan_body",
    "free_plan_price",
    "current_plan",
    "free_feature_daily",
    "free_feature_phrasebook",
    "free_feature_no_ai_tutor",
    "free_feature_no_audio",
    "report_bug",
    "report_bug_body",
    "problem_description",
    "problem_description_placeholder",
    "attach_screenshot",
    "screenshots_attached",
    "bug_report_close",
    "send_report",
    "bug_report_image_only",
    "bug_report_sent",
    "guide",
    "app_guide_title",
    "app_guide_body",
    "app_guide_page_label",
    "app_guide_step_1_title",
    "app_guide_step_1_body",
    "app_guide_step_1_detail_1",
    "app_guide_step_1_detail_2",
    "app_guide_step_1_detail_3",
    "app_guide_step_1_result",
    "app_guide_step_2_title",
    "app_guide_step_2_body",
    "app_guide_step_2_detail_1",
    "app_guide_step_2_detail_2",
    "app_guide_step_2_detail_3",
    "app_guide_step_2_result",
    "app_guide_step_3_title",
    "app_guide_step_3_body",
    "app_guide_step_3_detail_1",
    "app_guide_step_3_detail_2",
    "app_guide_step_3_detail_3",
    "app_guide_step_3_result",
    "app_guide_step_4_title",
    "app_guide_step_4_body",
    "app_guide_step_4_detail_1",
    "app_guide_step_4_detail_2",
    "app_guide_step_4_detail_3",
    "app_guide_step_4_result",
    "app_guide_step_5_title",
    "app_guide_step_5_body",
    "app_guide_step_5_detail_1",
    "app_guide_step_5_detail_2",
    "app_guide_step_5_detail_3",
    "app_guide_step_5_result",
    "xp_gained_label",
    "tutor_reward_saved",
    "tutor_completed_lessons",
    "tutor_completed_lessons_body",
    "tutor_completed_lessons_empty",
    "tutor_step_pronunciation",
    "tutor_step_final_check",
    "tutor_step_assessment",
    "tutor_final_check_instruction",
    "tutor_final_check_progress",
    "tutor_final_check_done",
    "tutor_final_check_results",
    "tutor_pronunciation_instruction",
    "tutor_pronunciation_target",
    "tutor_need_voice",
    "tutor_voice_ready",
    "tutor_voice_hint",
    "tutor_pronunciation_retry",
    "tutor_pronunciation_feedback",
    "tutor_audio_word",
    "tutor_audio_example",
    "tutor_audio_question",
    "tutor_audio_system",
    "tutor_final_assessment",
    "tutor_final_assessment_instruction",
    "tutor_final_assessment_review",
    "tutor_final_assessment_empty",
    "social_channels",
    "poliglot_social_title",
    "poliglot_social_body",
  ];
  expect(appLocaleCodes).toHaveLength(35);
  for (const code of appLocaleCodes) {
    for (const key of keys) {
      const value = appCopy(code, key);
      expect(value, `${code}.${key}`).toBeTruthy();
      expect(value, `${code}.${key}`).not.toMatch(mojibakePattern);
    }
  }
  for (const code of appLocaleCodes) {
    expect(appCopy(code, "pay_stars"), `${code}.pay_stars keeps branded payment label`).toBe("Telegram Stars");
  }
  expect(appCopy("vi", "roleplay_scenario_restaurant")).toBe("Nhà hàng");
  expect(appCopy("vi", "roleplay_title")).toBe("Kịch bản nhập vai AI");
  expect(appCopy("ka", "logout")).toBe("გასვლა");
  expect(appCopy("ka", "roleplay_scenario_restaurant")).toBe("რესტორანი");
  expect(appCopy("es", "app_guide_page_label")).toBe("Página");
  expect(appCopy("de", "app_guide_page_label")).toBe("Seite");
  for (const code of appLocaleCodes.filter((locale) => locale !== "ru" && locale !== "en")) {
    const guideBody = appCopy(code, "app_guide_body");
    const oldPlaceholder = `${appCopy(code, "today")}: ${appCopy(code, "learn_words")}, ${appCopy(code, "progress")}.`;
    const minimumDescriptiveLength = ["zh", "ja", "ko", "th"].includes(code) ? 20 : 60;
    expect(guideBody, `${code}.app_guide_body must be full guide copy`).not.toBe(oldPlaceholder);
    expect(guideBody.length, `${code}.app_guide_body must be descriptive`).toBeGreaterThan(minimumDescriptiveLength);
    expect(appCopy(code, "app_guide_step_1_detail_1"), `${code}.app_guide_step_1_detail_1 must be localized`).not.toBe(appCopy("en", "app_guide_step_1_detail_1"));
    expect(appCopy(code, "app_guide_step_5_result"), `${code}.app_guide_step_5_result must be localized`).not.toBe(appCopy("en", "app_guide_step_5_result"));
  }
  for (const code of ["vi", "ka"] as const) {
    const visibleCritical = [
      "logout",
      "pronunciation",
      "phrasebook",
      "offline_decks",
      "dashboard",
      "referrals",
      "awards",
      "roleplay_title",
      "roleplay_subtitle",
      "lessons_today",
      "practice_today",
      "daily_route",
      "weekly_plan_title",
      "today_plan_title",
      "payment_stars_instruction",
      "change_password",
      "password_min_hint",
      "roleplay_scenario_restaurant",
      "roleplay_scenario_work",
      "roleplay_scenario_description",
    ];
    for (const key of visibleCritical) {
      const value = appCopy(code, key);
      expect(value, `${code}.${key}`).not.toMatch(/^(Section|Раздел|Mục):/);
      expect(value, `${code}.${key}`).not.toMatch(/AI roleplay scenarios|Choose a situation|Lessons today|Practice today|Daily route|Weekly plan|Dashboard|Invite|Notes|Pronunciation|Offline|Restaurant|Work call/);
    }
  }
  const noEnglishFallbackKeys = [
    "ready_title",
    "ready_body",
    "request_failed",
    "lesson_ready",
    "practice_feedback",
    "language_cockpit",
    "learning_group",
    "words_group",
    "growth_group",
    "account_group",
    "training_signal",
    "practice_prompt",
    "lesson_answer_placeholder",
    "no_vocabulary_loaded",
    "language_leaderboard",
    "global_top",
    "payment_options",
    "learning_settings",
    "text_translator_body",
    "empty_panel",
    "view_home_title",
    "view_home_subtitle",
    "view_lesson_title",
    "view_lesson_subtitle",
    "view_practice_title",
    "view_practice_subtitle",
    "view_settings_title",
    "view_settings_subtitle",
    "nav_lesson_desc",
    "nav_practice_desc",
    "nav_tools_desc",
    "learning_activity",
    "progress_without_leaderboard",
    "weekly_rhythm",
    "training_balance",
    "words_learned",
    "phrases_practiced",
    "lessons_completed",
    "review_rounds",
    "voice_attempts",
    "mistakes_repaired",
    "xp_level",
    "lessons_total",
    "practices_total",
    "lessons_today",
    "practice_today",
    "voices_today",
    "phrasebook_note_placeholder",
    "premium_month_title",
    "platinum_month_title",
    "premium_year_title",
    "today_plan_title",
    "today_plan_body_active",
    "today_plan_body_steady",
    "change_password",
    "password_min_hint",
    "payment_stars_instruction",
    "tutor_step_pronunciation",
    "tutor_step_final_check",
    "tutor_step_assessment",
    "tutor_final_check_instruction",
    "tutor_final_check_progress",
    "tutor_final_check_done",
    "tutor_final_check_results",
    "tutor_pronunciation_instruction",
    "tutor_pronunciation_target",
    "tutor_need_voice",
    "tutor_voice_ready",
    "tutor_voice_hint",
    "tutor_pronunciation_retry",
    "tutor_pronunciation_feedback",
    "tutor_audio_word",
    "tutor_audio_example",
    "tutor_audio_question",
    "tutor_audio_system",
    "tutor_final_assessment",
    "tutor_final_assessment_instruction",
    "tutor_final_assessment_review",
    "tutor_final_assessment_empty",
  ];
  for (const code of appLocaleCodes.filter((locale) => locale !== "en")) {
    for (const key of noEnglishFallbackKeys) {
      expect(appCopy(code, key), `${code}.${key} should not fall back to English`).not.toBe(appCopy("en", key));
    }
  }
  expect(appCopy("ru", "roleplay")).toBe("Ролевая");
  expect(appCopy("ru", "offline_decks")).toBe("Оффлайн");
  expect(appCopy("ru", "dashboard")).toBe("Статистика");
  expect(appCopy("ru", "referrals")).toBe("Приглашения");
  expect(appCopy("ru", "phrasebook")).toBe("Заметки");
  expect(appCopy("ru", "cancel")).toBe("Отмена");
  expect(appCopy("en", "cancel")).toBe("Cancel");
  expect(appCopy("ru", "global_top")).toBe("Общий");
  expect(appCopy("en", "phrasebook")).toBe("Notes");
  expect(appCopy("en", "save_to_phrasebook")).toBe("Save to notes");
  expect(appCopy("en", "poliglot_social_title")).toBe("Follow NERIVA");
  expect(appCopy("en", "poliglot_social_body")).toBe("Short lessons, updates, and product tips.");
  expect(appCopy("ru", "poliglot_social_title")).toBe("Соцсети NERIVA");
  expect(appCopy("ru", "poliglot_social_body")).toBe("Короткие уроки, обновления и советы по обучению.");
  expect(appCopy("ru", "auth_login_hint")).toBe("Введите логин и пароль или подтвердите вход через Telegram.");
  expect(appCopy("ru", "auth_subtitle")).toBe("Вход или регистрация");
  expect(appCopy("ru", "v2_learning_lab")).toBe("Новые функции");
  expect(appCopy("ru", "v2_learning_lab_title")).toBe("Из последнего крупного обновления");
  const noSectionLeakKeys = [
    "auth_login_hint",
    "auth_register_hint",
    "auth_subtitle",
    "auth_telegram_title",
    "auth_privacy_consent",
    "auth_privacy_policy",
    "monday_short",
    "tuesday_short",
    "wednesday_short",
    "thursday_short",
    "friday_short",
    "saturday_short",
    "sunday_short",
    "v2_learning_lab",
    "v2_learning_lab_title",
    "tutor_short_hint",
    "plan_words",
    "plan_words_count",
    "plan_practice",
    "plan_practice_count",
    "plan_listening",
    "plan_listening_count",
    "plan_roleplay",
    "plan_roleplay_count",
    "plan_pronunciation",
    "plan_pronunciation_count",
    "plan_offline",
    "plan_offline_count",
    "plan_dashboard",
    "weekly_review",
    "report_bug",
    "report_bug_body",
    "problem_description",
    "problem_description_placeholder",
    "attach_screenshot",
    "screenshots_attached",
    "bug_report_close",
    "send_report",
    "bug_report_image_only",
    "bug_report_sent",
    "guide",
    "app_guide_title",
    "app_guide_body",
    "app_guide_page_label",
    "app_guide_step_1_title",
    "app_guide_step_1_body",
    "app_guide_step_2_title",
    "app_guide_step_2_body",
    "app_guide_step_3_title",
    "app_guide_step_3_body",
    "app_guide_step_4_title",
    "app_guide_step_4_body",
    "app_guide_step_5_title",
    "app_guide_step_5_body",
    "xp_gained_label",
    "tutor_reward_saved",
    "tutor_completed_lessons",
    "tutor_completed_lessons_body",
    "tutor_completed_lessons_empty",
  ];
  for (const code of appLocaleCodes) {
    for (const key of noSectionLeakKeys) {
      const value = appCopy(code, key);
      expect(value, `${code}.${key} must not expose a generic section fallback`).not.toMatch(/^(Section|Раздел|Mục)(:|$)/);
      expect(value, `${code}.${key} must not expose the i18n key`).not.toBe(key);
    }
  }
  const collapsedLabelKeys = [
    "learning_activity",
    "progress_without_leaderboard",
    "weekly_rhythm",
    "training_balance",
    "words_learned",
    "phrases_practiced",
    "lessons_completed",
    "review_rounds",
    "voice_attempts",
    "mistakes_repaired",
    "lessons_today",
    "practice_today",
    "voices_today",
  ];
  for (const code of appLocaleCodes) {
    const dashboard = appCopy(code, "dashboard");
    const premium = appCopy(code, "premium");
    const phrasebook = appCopy(code, "phrasebook");
    for (const key of collapsedLabelKeys) {
      expect(appCopy(code, key), `${code}.${key} must not collapse to dashboard`).not.toBe(dashboard);
    }
    expect(appCopy(code, "phrasebook_note_placeholder"), `${code}.phrasebook_note_placeholder must not collapse to notes`).not.toBe(phrasebook);
    expect(appCopy(code, "premium_month_title"), `${code}.premium_month_title must not collapse to premium`).not.toBe(premium);
    expect(appCopy(code, "platinum_month_title"), `${code}.platinum_month_title must not collapse to premium`).not.toBe(premium);
  }
});

test("roleplay scenario copy and mistake category labels stay localized for all 35 languages", () => {
  const englishFallbacks = [
    "Hotel check-in",
    "Shopping",
    "Doctor visit",
    "Job interview",
    "Bank and payment",
    "Ask for size",
    "Describe symptoms",
    "Introduce experience",
    "Ask about a card",
  ];
  const mistakeGroupKeys = [
    "mistake_group_grammar",
    "mistake_group_word_order",
    "mistake_group_vocabulary",
    "mistake_group_politeness",
    "mistake_group_spelling",
  ];

  for (const code of appLocaleCodes) {
    for (const id of roleplayScenarioIds) {
      const title = appCopy(code, `roleplay_scenario_${id}`);
      const description = appCopy(code, `roleplay_scenario_${id}_description`);
      expect(title, `${code}.${id}.title`).toBeTruthy();
      expect(description, `${code}.${id}.description`).toBeTruthy();
      expect(title, `${code}.${id}.title key leak`).not.toBe(`roleplay_scenario_${id}`);
      expect(description, `${code}.${id}.description key leak`).not.toBe(`roleplay_scenario_${id}_description`);
      expect(title, `${code}.${id}.title mojibake`).not.toMatch(mojibakePattern);
      expect(description, `${code}.${id}.description mojibake`).not.toMatch(mojibakePattern);
      if (code !== "en") {
        expect(description, `${code}.${id}.description should be localized`).not.toBe(appCopy("en", `roleplay_scenario_${id}_description`));
      }
      if (code === "ru") {
        for (const fragment of englishFallbacks) {
          expect(`${title} ${description}`, `ru.${id} leaks ${fragment}`).not.toContain(fragment);
        }
      }
    }

    const groupLabels = mistakeGroupKeys.map((key) => appCopy(code, key));
    expect(new Set(groupLabels).size, `${code}.mistake groups are distinct`).toBe(groupLabels.length);
    for (const [index, label] of groupLabels.entries()) {
      expect(label, `${code}.${mistakeGroupKeys[index]}`).toBeTruthy();
      expect(label, `${code}.${mistakeGroupKeys[index]} key leak`).not.toBe(mistakeGroupKeys[index]);
      expect(label, `${code}.${mistakeGroupKeys[index]} mojibake`).not.toMatch(mojibakePattern);
      if (code !== "en") {
        expect(label, `${code}.${mistakeGroupKeys[index]} should be localized`).not.toBe(appCopy("en", mistakeGroupKeys[index]));
      }
    }
  }
});

test("main web screens do not expose mojibake or fallback labels across interface languages", async ({ page }) => {
  test.setTimeout(600_000);
  const views = ["home", "roleplay", "pronunciation", "offline", "mistakes", "leaderboard", "spelling", "tools", "dashboard"] as const;
  const fallbackFragments: Array<string | RegExp> = [
    "AI roleplay scenarios",
    "Choose a situation",
    "Lessons today",
    "Practice today",
    "Voice messages today",
    "Daily route",
    "Weekly plan",
    "Dashboard",
    /\bInvite\b/,
    "Pronunciation",
    "Offline decks",
    /\bWork call\b/,
    "Умный план",
    "Квесты",
    "План обучения",
    "Новые обучающие",
    "Раздел:",
    "Mục:",
  ];
  for (const code of appLocaleCodes.filter((locale) => locale !== "en")) {
    await useInterfaceLanguage(page, code);
    for (const view of views) {
      await page.goto(`/app/?view=${view}`);
      await expect(page.locator(".context-display")).toBeVisible();
      const text = await page.locator("body").innerText();
      if (code !== "ru") expect(text, `${code}.${view} mojibake`).not.toMatch(broadMojibakePattern);
      for (const fragment of fallbackFragments) {
        if (code === "ru" && typeof fragment === "string" && /[\u0400-\u04ff]/.test(fragment)) continue;
        if (typeof fragment === "string") {
          expect(text, `${code}.${view} fallback ${fragment}`).not.toContain(fragment);
        } else {
          expect(text, `${code}.${view} fallback ${fragment}`).not.toMatch(fragment);
        }
      }
    }
  }
});

test("menu labels for spelling progress and mistakes are localized in every non-English UI language", () => {
  const criticalMenuKeys = [
    "navigation_search",
    "navigation_empty",
    "ai_tutor",
    "nav_tutor_desc",
    "view_tutor_title",
    "spelling",
    "progress",
    "mistakes",
    "nav_spelling_desc",
    "nav_progress_desc",
    "nav_mistakes_desc",
    "view_spelling_title",
    "view_progress_title",
    "view_mistakes_title",
  ];
  const english = Object.fromEntries(criticalMenuKeys.map((key) => [key, appCopy("en", key)]));

  for (const code of appLocaleCodes) {
    for (const key of criticalMenuKeys) {
      const value = appCopy(code, key);
      expect(value, `${code}.${key}`).toBeTruthy();
      expect(value, `${code}.${key}`).not.toMatch(mojibakePattern);
      if (code !== "en") {
        expect(value.toLowerCase(), `${code}.${key} must not leak English`).not.toBe(String(english[key]).toLowerCase());
      }
    }
  }
});

test("today plan and settings password helper copy stay localized", async ({ page }) => {
  await page.goto("/app/?view=home");
  await expect(page.locator(".home-plan-v2")).toContainText("План обучения на сегодня");
  await expect(page.locator(".home-plan-v2")).toContainText("Сначала закрываем одну ошибку");
  await expect(page.locator(".weekly-plan-v2")).toContainText("Словарная база");
  await expect(page.locator(".weekly-plan-v2")).toContainText("Одна тема");
  await expect(page.locator(".weekly-plan-v2")).not.toContainText("Раздел");
  await expect(page.locator(".learning-start")).toBeVisible();
  await expect(page.locator(".learning-start")).not.toContainText("Раздел");
  await expect(page.locator(".learning-lab-v2, .home-premium")).toHaveCount(0);

  await page.goto("/app/?view=settings");
  const settingsSocial = page.locator(".settings-social-card-v2");
  await expect(settingsSocial).toBeVisible();
  await expect(settingsSocial).toContainText("Соцсети NERIVA");
  await expect(settingsSocial).toContainText("Короткие уроки, обновления и советы по обучению.");
  await expect(settingsSocial.locator("a")).toHaveCount(4);
  await expect(settingsSocial.locator('a[href="https://www.youtube.com/@neriva_app"]')).toHaveAttribute("aria-label", "Open NERIVA on YouTube");
  await expect(settingsSocial.locator('a[href="https://www.instagram.com/neriva.ru"]')).toHaveAttribute("aria-label", "Open NERIVA on Instagram");
  await expect(settingsSocial.locator('a[href="https://tiktok.com/@nerivaru"]')).toHaveAttribute("aria-label", "Open NERIVA on TikTok");
  await expect(settingsSocial.locator('a[href="https://t.me/NERIVAapp_bot"]')).toHaveAttribute("aria-label", "Open NERIVA on Telegram");
  await expect(settingsSocial.locator('a[href="https://t.me/NERIVAapp_bot"]')).toHaveAttribute("target", "_blank");
  await expect(settingsSocial.locator('a[href="https://t.me/NERIVAapp_bot"]')).toHaveAttribute("rel", "noreferrer");
  await expect(page.locator(".password-card-v2")).toContainText("Смена пароля");
  await page.locator(".password-card-v2 input").nth(0).fill("old-password");
  await page.locator(".password-card-v2 input").nth(1).fill("short");
  await expect(page.locator(".password-card-v2")).toContainText("Минимум 8 символов");
  await page.locator(".password-card-v2 input").nth(1).fill("new-password");
  await page.locator(".password-card-v2 input").nth(2).fill("other-password");
  await expect(page.locator(".password-card-v2")).toContainText("Пароли не совпадают");
  await page.locator(".password-card-v2 input").nth(2).fill("new-password");
  await expect(page.locator(".password-card-v2")).toContainText("Пароли совпадают");
});

test("settings social links stay localized in English", async ({ page }) => {
  await useInterfaceLanguage(page, "en");
  await page.goto("/app/?view=settings");

  const settingsSocial = page.locator(".settings-social-card-v2");
  await expect(settingsSocial).toBeVisible();
  await expect(settingsSocial).toContainText("Follow NERIVA");
  await expect(settingsSocial).toContainText("Short lessons, updates, and product tips.");
  await expect(settingsSocial).not.toContainText("Соцсети NERIVA");
  await expect(settingsSocial.locator("a")).toHaveCount(4);
  await expect(settingsSocial.locator('a[href="https://www.youtube.com/@neriva_app"]')).toHaveAttribute("target", "_blank");
  await expect(settingsSocial.locator('a[href="https://www.instagram.com/neriva.ru"]')).toHaveAttribute("target", "_blank");
  await expect(settingsSocial.locator('a[href="https://tiktok.com/@nerivaru"]')).toHaveAttribute("target", "_blank");
  await expect(settingsSocial.locator('a[href="https://t.me/NERIVAapp_bot"]')).toHaveAttribute("target", "_blank");
  await expect(settingsSocial.locator('a[href="https://t.me/NERIVAapp_bot"]')).toHaveAttribute("rel", "noreferrer");
});

test("tools spacing and free plan Russian copy stay compact and localized", async ({ page, isMobile }) => {
  test.skip(isMobile, "Desktop spacing regression uses the desktop two-column tools layout.");

  await page.goto("/app/?view=premium");
  const freePlan = page.locator(".plan-card-v2.is-free");
  const freeLabel = freePlan.locator("> span").first();
  await expect(freePlan).toBeVisible();
  await expect(freeLabel).toHaveText("Для начала");
  await expect(freeLabel).toHaveCSS("text-transform", "none");
  await expect(freePlan.locator("h2")).toHaveText("Бесплатный");
  await expect(freePlan).toContainText("Включено");
  await expect(freePlan).toContainText("Базовое текстовое обучение");
  await expect(freePlan).toContainText("Заметки и обзор прогресса");
  await expect(freePlan).toContainText("AI Tutor закрыт до Premium");
  await expect(freePlan).toContainText("Озвучивание фраз доступно");
  await expect(freePlan).toContainText("Проверка голоса и произношения - в Premium");
  await expect(freePlan).toContainText("Фото-инструменты закрыты до Premium");
  await expect(freePlan).not.toContainText("Попробовать маршрут");
  await expect(freePlan).not.toContainText("Статистика");
  await expect(freePlan).not.toContainText("Раздел");
  await expect(freePlan).not.toContainText("AI Tutor guided lessons");
  await expect(freePlan).not.toContainText("Listening и pronunciation");
  await expect(freePlan).not.toContainText("voice checks и photo tools");

  await page.goto("/app/?view=tools");
  await expect(page.locator(".tool-switch-v2")).toBeVisible();
  await expect(page.locator(".composer-panel-v2")).toBeVisible();
  const switchBox = await page.locator(".tool-switch-v2").boundingBox();
  const composerBox = await page.locator(".composer-panel-v2").boundingBox();
  expect(switchBox).not.toBeNull();
  expect(composerBox).not.toBeNull();
  expect(composerBox!.y - (switchBox!.y + switchBox!.height)).toBeLessThanOrEqual(28);
});

test("bug report paste keeps one clipboard image and no generic section text", async ({ page, isMobile }) => {
  await page.goto("/app/?view=home");
  const controls = page.locator(isMobile ? ".mobile-quick-controls-v2" : ".v2-topbar__actions");
  const reportButton = controls.getByRole("button", { name: /Сообщить об ошибке|Report a bug/i });
  await expect(reportButton).toBeVisible();
  if (!isMobile) {
    await expect(reportButton).toHaveAccessibleName(ru("report_bug", "Сообщить об ошибке"));
    const box = await reportButton.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width - 8);
  }
  await reportButton.click();
  const dialog = page.locator(".bug-report-dialog-v2");
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toContainText("Раздел");
  await expect(dialog.locator("textarea")).toHaveAttribute("placeholder", "Опишите Вашу проблему");
  await dialog.locator("textarea").evaluate((node) => {
    const file = new File([new Uint8Array([137, 80, 78, 71])], "paste.png", { type: "image/png", lastModified: 123 });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: { files: transfer.files, items: transfer.items } });
    node.dispatchEvent(event);
  });
  await expect(dialog.locator(".bug-report-dialog-v2__upload")).toContainText("paste.png");
  await expect(dialog.locator(".bug-report-dialog-v2__upload")).not.toContainText("2 ");
});

test("bug report dialog contains long report text and screenshot filename on mobile", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Mobile viewport catches the bug report dialog overflow regression.");

  await page.goto("/app/?view=home");
  await page.locator(".mobile-report-button-v2").click();

  const dialog = page.locator(".bug-report-dialog-v2");
  await expect(dialog).toBeVisible();

  await dialog.locator("textarea").fill(
    "Слишком-длинный-багрепорт-без-пробелов-".repeat(12),
  );
  await dialog.locator("textarea").evaluate((node) => {
    const longName = `screenshot_${"2026-07-04-13-28-24-759_".repeat(7)}org.mozilla.fenix.jpg`;
    const file = new File([new Uint8Array([137, 80, 78, 71])], longName, { type: "image/jpeg", lastModified: 123 });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: { files: transfer.files, items: transfer.items } });
    node.dispatchEvent(event);
  });

  await expect(dialog.locator(".bug-report-dialog-v2__upload")).toContainText("screenshot_");

  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    const dialog = document.querySelector(".bug-report-dialog-v2");
    const upload = document.querySelector(".bug-report-dialog-v2__upload");
    const uploadText = document.querySelector(".bug-report-dialog-v2__upload span");
    const dialogBox = dialog?.getBoundingClientRect();
    const uploadBox = upload?.getBoundingClientRect();
    const uploadTextBox = uploadText?.getBoundingClientRect();
    return {
      pageOverflowX: Math.max(0, root.scrollWidth - root.clientWidth),
      uploadOverflowX: upload ? Math.max(0, upload.scrollWidth - upload.clientWidth) : 0,
      uploadWidth: uploadBox ? uploadBox.width : 0,
      uploadTextOverflow: uploadText ? getComputedStyle(uploadText).textOverflow : "",
      uploadTextWhiteSpace: uploadText ? getComputedStyle(uploadText).whiteSpace : "",
      dialogRight: dialogBox ? dialogBox.right : 0,
      uploadRight: uploadBox ? uploadBox.right : 0,
      uploadTextRight: uploadTextBox ? uploadTextBox.right : 0,
      viewportWidth: window.innerWidth,
    };
  });
  expect(overflow.pageOverflowX).toBe(0);
  expect(overflow.uploadOverflowX).toBe(0);
  expect(overflow.uploadWidth).toBeGreaterThan(280);
  expect(overflow.uploadTextOverflow).toBe("ellipsis");
  expect(overflow.uploadTextWhiteSpace).toBe("nowrap");
  expect(overflow.dialogRight).toBeLessThanOrEqual(overflow.viewportWidth);
  expect(overflow.uploadRight).toBeLessThanOrEqual(overflow.viewportWidth);
  expect(overflow.uploadTextRight).toBeLessThanOrEqual(overflow.uploadRight);
});

test("free users see AI Tutor premium paywall instead of starting a lesson", async ({ page }) => {
  let startCalled = false;
  await page.unroute("**/api/ai-tutor/start").catch(() => undefined);
  await page.route("**/api/ai-tutor/start", (route) => {
    startCalled = true;
    return route.fulfill({
      status: 402,
      contentType: "application/json",
      body: JSON.stringify({ error: { code: "premium_required", message: "AI Tutor is available with Premium." } }),
    });
  });

  await page.goto("/app/?view=tutor");
  await expect(page.locator(".tutor-paywall-v2")).toContainText(ru("tutor_premium_title", "AI Tutor is included with Premium"));
  await expect(page.locator(".tutor-session-v2")).toHaveCount(0);
  expect(startCalled).toBe(false);
});

test("AI Tutor server-driven lesson blocks old local flow and awards XP", async ({ page, isMobile }) => {
  let tutorStartCalls = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/ai-tutor/start")) tutorStartCalls += 1;
  });
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      plan: "premium",
      premium: true,
      premium_until: "2026-07-12T12:00:00Z",
      lesson_limit: 50,
      practice_limit: 200,
      voice_limit: 20,
    },
  };
  await page.goto("/app/?view=tutor");
  const tutorNavEntry = isMobile
    ? page.locator('.mobile-bottom-nav-v2 [data-view="tutor"]')
    : page.locator('.learning-sidebar [data-view="tutor"]');
  await expect(tutorNavEntry).toContainText("AI Репетитор");
  await expect(page.locator(".tutor-workspace")).toContainText("Утренняя рутина");
  await expect(page.locator(".tutor-session-v2")).toBeVisible();
  await expect(page.locator(".tutor-step-v2")).toHaveCount(21);
  await expect(page.locator(".tutor-context-v2")).not.toContainText("Раздел");
  await expect(page.locator(".tutor-context-v2__head > span")).not.toContainText("story_intro");
  await expect(page.locator(".tutor-context-v2")).toContainText("Mia wakes up at seven");
  await expect(page.locator(".tutor-context-v2 .audio-wave-button-v2")).toContainText(appCopy("ru", "tutor_story_audio"));
  await openSection(page, "home");
  await expect(page.locator(".learning-start__resume")).toContainText("Утренняя рутина");
  await expect(page.locator(".learning-start__resume")).toContainText(appCopy("ru", "tutor_step_story"));
  await page.locator(".learning-start button").first().click();

  const tutorSubmit = page.locator(".tutor-context-v2 .tutor-composer-v2 button").last();
  await tutorSubmit.click();
  await expect(page.locator(".tutor-context-v2__head h2")).toContainText(appCopy("ru", "tutor_step_retell"));
  await page.locator(".tutor-context-v2 textarea").fill("Mia wakes up at seven and goes to work.");
  await tutorSubmit.click();
  await expect(page.locator(".tutor-context-v2__head h2")).toContainText("Вопрос 1");
  await expect(page.locator(".tutor-message-v2.is-active")).toContainText("What time does the person wake up?");
  await expect(page.locator(".tutor-context-v2")).not.toContainText("Ответ сохранён");
  await expect(page.locator(".tutor-phase-meter [aria-current=step]")).toHaveCount(1);
  if (isMobile) await page.locator(".tutor-plan-summary").click();
  await page.locator(".tutor-exercise-list > summary").click();
  await page.locator(".tutor-step-v2").filter({ hasText: "Пересказ" }).click();
  await expect(page.locator(".tutor-context-v2")).toContainText("Ответ сохранён");
  await expect(page.locator(".tutor-context-v2")).toContainText("Mia wakes up at seven and goes to work.");
  await page.locator(".tutor-context-v2").getByRole("button", { name: appCopy("ru", "tutor_back_to_current") }).last().click();
  await expect(page.locator(".tutor-context-v2__head h2")).toContainText("Вопрос 1");
  const questionCardText = await page.locator(".tutor-message-v2.is-active").innerText();
  expect((questionCardText.match(/What time does the person wake up\?/g) || []).length).toBe(1);
  expect(questionCardText).not.toContain("Question 1");
  await page.locator(".tutor-context-v2 textarea").fill("At seven.");
  await tutorSubmit.click();
  await expect(page.locator(".tutor-context-v2__head h2")).toContainText("Вопрос 2");
  await page.locator(".tutor-context-v2 textarea").fill("Breakfast.");
  await tutorSubmit.click();
  await expect(page.locator(".tutor-context-v2__head h2")).toContainText("Вопрос 3");
  await page.locator(".tutor-context-v2 textarea").fill("At nine.");
  await tutorSubmit.click();

  await expect(page.locator(".tutor-context-v2__head h2")).toContainText("Новые слова 1");
  await expect(page.locator(".tutor-word-check-v2")).toContainText("wake up");
  await expect(page.locator(".tutor-word-check-v2")).toContainText("просыпаться");
  await expect(page.locator(".tutor-word-check-v2")).not.toContainText("Раздел");
  expect(await page.locator(".tutor-word-check-v2 .phrase-quick-save-v2 button").count()).toBeGreaterThan(1);
  for (let index = 0; index < 6; index += 1) {
    await tutorSubmit.click();
  }

  await expect(page.locator(".tutor-context-v2__head h2")).toContainText("Проверка слов 1");
  await expect(page.locator(".tutor-context-v2")).not.toContainText("Recall the target word.");
  await expect(page.locator(".tutor-word-check-v2")).toContainText("просыпаться");
  await expect(page.locator(".tutor-word-check-v2")).not.toContainText("wake up");
  await expect(page.locator(".tutor-word-check-v2 .phrase-quick-save-v2")).toHaveCount(0);
  const firstRecallOptions = await page.locator(".tutor-srs button").allInnerTexts();
  expect(firstRecallOptions).not.toEqual(["wake up", "get ready", "routine", "leave"]);
  await page.locator(".tutor-srs button").filter({ hasText: "wake up" }).click();
  await tutorSubmit.click();
  for (const word of ["get ready", "routine", "leave", "breakfast", "work"]) {
    await page.locator(".tutor-srs button").filter({ hasText: word }).click();
    await tutorSubmit.click();
  }

  await expect(page.locator(".tutor-context-v2__head h2")).toContainText("Письмо");
  await expect(tutorSubmit).toBeDisabled();
  await page.locator(".tutor-context-v2 textarea").fill("I wake up at seven.");
  await expect(tutorSubmit).toBeDisabled();
  await expect(page.locator(".tutor-feedback-v2.is-error")).toContainText("минимум два");
  await page.locator(".tutor-context-v2 textarea").fill("I wake up at seven. I get ready quickly.");
  await tutorSubmit.click();
  await expect(page.locator(".tutor-context-v2__head h2")).toContainText("Разбор репетитора");
  await expect(tutorSubmit).toContainText(appCopy("ru", "tutor_continue"));
  await expect(tutorSubmit).not.toContainText(appCopy("ru", "tutor_check_answer"));
  await expect(tutorSubmit).toBeEnabled();
  const tutorNotes = page.locator(".tutor-context-v2 .tutor-note-strip-v2");
  await expect(tutorNotes).toHaveCount(1);
  await expect(tutorNotes).toContainText(appCopy("ru", "save_to_phrasebook"));
  await expect(tutorNotes.locator("button").filter({ hasText: "I wake up at seven" }).first()).toBeVisible();
  await expect(tutorNotes.locator("button").filter({ hasText: "I get ready quickly" })).toHaveCount(1);
  await expect(tutorNotes.locator("button").filter({ hasText: "Повторите wake up завтра" })).toHaveCount(0);
  await expect(page.locator(".tutor-context-v2 .phrase-quick-save-v2")).toHaveCount(0);
  await expect(page.locator(".tutor-context-v2 .tutor-notes-suggestions-v2")).toHaveCount(0);
  await expect(page.locator(".tutor-context-v2")).not.toContainText(/Ошибки:\s*Сохранить в заметки/);
  const tutorErrors = page.locator(".tutor-context-v2 .tutor-actual-errors-v2");
  await expect(tutorErrors).toHaveCount(1);
  await expect(tutorErrors).toContainText("I wake up at seven.: Use at + time.");
  await expect(tutorErrors).not.toContainText(appCopy("ru", "save_to_phrasebook"));
  const composerBeforeNotes = await page.locator(".tutor-context-v2").evaluate((node) => {
    const composer = node.querySelector(".tutor-composer-v2");
    const saveBlock = node.querySelector(".tutor-note-strip-v2");
    return Boolean(composer && saveBlock && (composer.compareDocumentPosition(saveBlock) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(composerBeforeNotes).toBe(true);

  await page.locator(".tutor-srs button").filter({ hasText: appCopy("ru", "ai_tutor_option_good") }).click();
  await tutorSubmit.click();
  await expect(page.locator(".tutor-context-v2__head h2")).toContainText("Повторение");
  await expect(page.locator(".tutor-context-v2")).not.toContainText("Review");
  await page.locator(".tutor-srs button").filter({ hasText: appCopy("ru", "ai_tutor_option_tomorrow") }).click();
  await tutorSubmit.click();
  await expect(page.locator(".tutor-context-v2__head h2")).toContainText("Урок завершён");
  await expect(page.locator(".tutor-context-v2")).not.toContainText("Complete");
  const summary = page.locator(".tutor-review-summary-v2");
  await expect(summary).toContainText(appCopy("ru", "lesson_review_words"));
  await expect(summary).toContainText("I wake up at seven.: Use at + time.");
  await expect(summary).toContainText(`${appCopy("ru", "tutor_review_scheduled")} · ${appCopy("ru", "ai_tutor_option_tomorrow")}`);
  await expect(page.locator(".tutor-review-actions").getByRole("button", { name: appCopy("ru", "word_game") })).toBeVisible();
  await expect(page.locator(".xp-gain-pop-v2")).toContainText("+40 XP");
  await expect(page.locator(".xp-gain-pop-v2")).toContainText("AI Репетитор");

  const printableWords = page.locator(".tutor-context-v2 .word-card-print");
  await printableWords.getByRole("button", { name: "Печатные карточки" }).click();
  await expect(printableWords.locator("[data-word-card-sheet]")).toHaveCount(1);
  await printableWords.locator("summary").click();
  await expect(printableWords.getByRole("checkbox", { name: /wake up/ })).toBeChecked();
  await expect(printableWords.locator("[data-word-card-sheet]")).toHaveAttribute("width", "1240");

  await page.locator(".tutor-completed-lessons-button-v2").click();
  const completedDialog = page.locator(".tutor-history-page");
  await expect(completedDialog).toBeVisible();
  await expect(completedDialog).toContainText("Пройденные уроки");
  await expect(completedDialog).toContainText("Утренняя рутина");
  await expect(completedDialog).toContainText("A1");
  await completedDialog.locator(".tutor-completed-lessons-back-v2").click();
  await expect(completedDialog).toHaveCount(0);

  await page.locator(".tutor-context-v2 .tutor-composer-v2 button").click();
  await expect(page.locator(".tutor-context-v2__head h2")).toContainText("История");
  expect(tutorStartCalls).toBe(1);

  await useInterfaceLanguage(page, "de");
  await page.goto("/app/?view=tutor");
  await expect(page.locator(".tutor-context-v2")).toContainText("Geschichte");
  await expect(page.locator(".tutor-context-v2")).not.toContainText("Новые слова");

  await useInterfaceLanguage(page, "ru");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app/?view=home");
  await expect(page.locator('.mobile-bottom-nav-v2 [data-view="tutor"]')).toContainText("AI Репетитор");
  await page.locator('.mobile-bottom-nav-v2 [data-view="tutor"]').click();
  await expect(page.locator(".tutor-session-v2")).toBeVisible();
  const mobileTutorMetrics = await page.evaluate(() => {
    const rect = (selector: string) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      return box ? { left: box.left, right: box.right, top: box.top, width: box.width } : null;
    };
    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      context: rect(".tutor-context-v2"),
      plan: rect(".tutor-plan-v2"),
    };
  });
  expect(mobileTutorMetrics.context).not.toBeNull();
  expect(mobileTutorMetrics.plan).not.toBeNull();
  expect(mobileTutorMetrics.context!.top).toBeGreaterThan(mobileTutorMetrics.plan!.top);
  expect(mobileTutorMetrics.scrollWidth).toBeLessThanOrEqual(mobileTutorMetrics.innerWidth + 1);
  expect(mobileTutorMetrics.context!.right).toBeLessThanOrEqual(mobileTutorMetrics.innerWidth + 1);
  expect(mobileTutorMetrics.plan!.right).toBeLessThanOrEqual(mobileTutorMetrics.innerWidth + 1);
});

test("AI Tutor completed lessons page paginates finished lesson history", async ({ page }) => {
  await page.unroute("**/api/ai-tutor/completed").catch(() => undefined);
  await page.route("**/api/ai-tutor/completed", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], total: 0 }) }),
  );
  await page.addInitScript(() => {
    const lessons = Array.from({ length: 12 }, (_, index) => ({
      id: `completed-${index + 1}`,
      title: "AI Репетитор",
      topic: `Cafe ${index + 1}`,
      level: index % 2 === 0 ? "A1" : "A2",
      completedAt: new Date(Date.now() - index * 1000).toISOString(),
      lesson: {
        id: `completed-${index + 1}`,
        title: "AI Репетитор",
        topic: `Cafe ${index + 1}`,
        level: index % 2 === 0 ? "A1" : "A2",
        learning_language: "en",
        interface_language: "ru",
        words: [],
      },
    }));
    localStorage.setItem("poliglot-tutor-completed-v3:demor22", JSON.stringify(lessons));
  });
  await page.goto("/app/?view=tutor");
  await page.locator(".tutor-completed-lessons-button-v2").click();
  const dialog = page.locator(".tutor-history-page");
  const lessonTitles = dialog.locator(".tutor-completed-lesson-v2 strong");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".tutor-completed-lesson-v2")).toHaveCount(10);
  await expect(lessonTitles).toHaveText(["Cafe 1", "Cafe 2", "Cafe 3", "Cafe 4", "Cafe 5", "Cafe 6", "Cafe 7", "Cafe 8", "Cafe 9", "Cafe 10"]);
  await dialog.locator(".tutor-completed-lessons-next-v2").click();
  await expect(lessonTitles).toHaveText(["Cafe 11", "Cafe 12"]);
  await expect(dialog.locator(".tutor-completed-lesson-v2")).toHaveCount(2);
  await dialog.locator(".tutor-completed-lessons-back-v2").click();
  await expect(dialog).toHaveCount(0);
});

test("guide button opens localized quick start guide and mobile home shows level XP panel", async ({ page, isMobile }) => {
  await page.goto("/app/?view=home");
  await page.locator(isMobile ? ".mobile-quick-controls-v2 .app-guide-button-v2" : ".v2-topbar .app-guide-button-v2").click();
  const guide = page.locator(".app-guide-dialog-v2");
  await expect(guide).toBeVisible();
  await expect(guide.locator(".app-guide-step-v2")).toHaveCount(1);
  await expect(guide.locator(".app-guide-page-v2")).toContainText("1/5");
  await expect(guide.locator("[data-slot='dialog-title']", { hasText: "Как начать" })).toBeHidden();
  await expect(guide.locator("[data-slot='dialog-description']", { hasText: "Пять страниц про главные сценарии" })).toBeHidden();
  await expect(guide).toContainText("AI Tutor и бот");
  await guide.locator(".app-guide-next-v2").click();
  await expect(guide.locator(".app-guide-page-v2")).toContainText("2/5");
  await expect(guide).toContainText("Чем отличаются тарифы");
  await guide.locator(".app-guide-next-v2").click();
  await guide.locator(".app-guide-next-v2").click();
  await expect(guide.locator(".app-guide-page-v2")).toContainText("4/5");
  await expect(guide).toContainText("Словарь пополняется по правилам");
  await guide.locator(".app-guide-back-v2").click();
  await expect(guide.locator(".app-guide-page-v2")).toContainText("3/5");
  await guide.locator(".app-guide-close-v2").click();
  await expect(guide).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app/?view=home");
  await expect(page.locator(".home-mobile-level-v2")).toBeVisible();
  await expect(page.locator(".home-mobile-level-v2")).toContainText("A2");
  await expect(page.locator(".home-mobile-level-v2")).toContainText("XP");
  await page.locator(".mobile-quick-controls-v2 .app-guide-button-v2").click();
  await expect(page.locator(".app-guide-dialog-v2")).toBeVisible();
});

test("word trainer shuffles options away from API order", async ({ page }) => {
  await page.goto("/app/?view=words");
  await expect(page.locator(".choice-grid-v2 button")).toHaveCount(4);
  const prompt = await page.locator(".trainer-display h2").innerText();
  const optionTexts = await page.locator(".choice-grid-v2 button").allInnerTexts();
  if (prompt.includes("яблоко")) {
    expect(optionTexts).not.toEqual(["apple", "station", "ticket", "coffee"]);
  } else {
    expect(optionTexts).not.toEqual(["train", "window", "meeting", "market"]);
  }
});

test("word trainer reports the active word with its word id", async ({ page }) => {
  let reportPayload: Record<string, unknown> | null = null;
  await page.unroute("**/api/words/next").catch(() => undefined);
  await page.route("**/api/words/next", (route) => {
    const round = reportPayload
      ? { id: "en:train", prompt: "поезд", word: "train" }
      : { id: "en:apple", prompt: "яблоко", word: "apple" };
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        empty: false,
        prompt: round.prompt,
        context: "Pick the target-language word.",
        direction: "RU -> EN",
        options: [
          { id: round.id, text: round.word },
          { id: "en:station", text: "station" },
          { id: "en:ticket", text: "ticket" },
          { id: "en:coffee", text: "coffee" },
        ],
        correct_answer_id: round.id,
        instruction: "Choose answer",
        word_id: round.id,
        word: round.word,
        translation: round.prompt,
        reportable: true,
      }),
    });
  });
  await page.unroute("**/api/words/report").catch(() => undefined);
  await page.route("**/api/words/report", async (route) => {
    reportPayload = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, word_report: { id: "report-word-test" } }),
    });
  });

  await page.goto("/app/?view=words");
  await expect(page.locator(".trainer-display h2")).toContainText("яблоко");
  const reportButton = page.locator(".context-display--words .word-report-action-v2");
  await expect(reportButton).toBeVisible();
  await reportButton.click();

  const dialog = page.locator(".tutor-word-report-dialog-v2");
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toContainText("Раздел");
  await expect(dialog.getByRole("button", { name: "Отмена" })).toBeVisible();
  await dialog.locator("input").nth(0).fill("apple tree");
  await dialog.locator("input").nth(1).fill("яблоня");
  await dialog.locator("textarea").fill("bad dictionary row");
  await dialog.getByRole("button", { name: /Отправить|Send report/ }).click();

  await expect.poll(() => reportPayload).toMatchObject({
    word_id: "en:apple",
    proposed_word: "apple tree",
    proposed_translation: "яблоня",
    comment: "bad dictionary row",
  });
  await expect(page.locator(".trainer-display h2")).toContainText("поезд");
});

test("standalone listening hides the target text and leaves only audio playback", async ({ page }) => {
  usePremiumSession();
  await page.goto("/app/?view=shadowing");
  const listeningPanel = page.locator(".chat-workspace--shadowing .task-box-v2");
  await expect(listeningPanel.locator(".audio-wave-button-v2")).toBeVisible();
  await expect(listeningPanel).not.toContainText("Could you repeat that, please?");
  await expect(listeningPanel.locator("strong")).toHaveCount(0);
});

test("standalone listening reveals the heard phrase after the answer is checked", async ({ page }) => {
  usePremiumSession();
  const phrases = ["Would you like to bring me some water now?", "Can I help you with your medicine later today?"];
  let phraseIndex = 0;
  await page.unroute("**/api/shadowing/start").catch(() => undefined);
  await page.route("**/api/shadowing/start", (route) => {
    const phrase = phrases[Math.min(phraseIndex, phrases.length - 1)];
    phraseIndex += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ phrase, target: phrase }),
    });
  });
  await page.unroute("**/api/shadowing/answer").catch(() => undefined);
  await page.route("**/api/shadowing/answer", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        feedback: "Оценка: 25/100. Балл ограничен: сверяю распознанный текст с образцом.",
        transcript: "Would you like to bring me some water now",
        target: phrases[1],
        correction_audio_text: phrases[1],
      }),
    }),
  );
  await page.goto("/app/?view=shadowing");
  const listeningPanel = page.locator(".chat-workspace--shadowing .task-box-v2");
  await expect(listeningPanel.locator(".audio-wave-button-v2")).toBeVisible();
  await expect(listeningPanel).not.toContainText(phrases[0]);

  await page.locator(".composer-panel-v2 textarea").fill("Would you like to bring me some water now");
  await page.locator(".chat-workspace--shadowing .composer-submit-v2").click();

  const feedback = page.locator(".chat-workspace--shadowing .chat-interface");
  await expect(feedback).toContainText("Оценка: 25/100");
  await expect(feedback).toContainText(phrases[0]);
  await expect(feedback).not.toContainText(phrases[1]);
  const quickSave = page.locator(".chat-workspace--shadowing .phrase-quick-save-v2");
  await expect(quickSave.locator("button").filter({ hasText: phrases[0] })).toBeVisible();
  await expect(quickSave.locator("button").filter({ hasText: "РћС†РµРЅРєР°" })).toHaveCount(0);
  await expect.poll(() => phraseIndex).toBeGreaterThan(1);
  await expect(listeningPanel).not.toContainText(phrases[1]);
});

test("pronunciation shows the text-to-pronounce block before the pronunciation summary", async ({ page }) => {
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      plan: "premium",
      premium: true,
      premium_until: "2026-07-12T12:00:00Z",
      voice_limit: 20,
    },
  };
  await page.goto("/app/?view=pronunciation");
  await expect(page.locator(".context-display--pronunciation")).toBeVisible();
  const targetBox = await page.locator(".pronunciation-target-primary-v2").boundingBox();
  const summaryBox = await page.locator(".pronunciation-hero-v2").boundingBox();
  expect(targetBox, "text-to-pronounce block").not.toBeNull();
  expect(summaryBox, "pronunciation summary block").not.toBeNull();
  expect(targetBox!.y).toBeLessThan(summaryBox!.y);
});

test("guest lesson works before login", async ({page}) => {
  await mockAnonymousAuth(page);
  await page.goto("/app/login");
  await page.getByRole("button", {name: "Try a lesson without signing in"}).click();
  const lesson = page.getByRole("dialog").filter({hasText:"At the café"});
  for (const answer of ["want", "please", "to go"]) {
    await lesson.getByRole("button", {name:answer, exact:true}).click();
    await lesson.getByRole("button", {name:"Next"}).click();
  }
  await expect(lesson).toContainText("2 / 3");
  await lesson.getByRole("button", {name:"Close"}).click();
  await expect(lesson).toHaveCount(0);
});

test("owner overview separates untracked money from recorded zero", async ({ page }) => {
  testSessionPayloadOverride = { ...sessionPayload, user: { ...sessionPayload.user, is_owner: true } };
  let since = "2026-12-08T00:00:00Z";
  await page.route("**/api/owner/overview**", route => route.fulfill({ json: {
    accounts: 2, premium: 0, active: 0, profiles: 2, tracking_since: since,
    retention: { d1: 0, d1_base: 0, d7: 0, d7_base: 0 },
    days: Array.from({ length: 7 }, (_, i) => ({
      date: `2026-12-0${i + 1}`, new: 0, events: 0, active: 0,
      payments: i === 0 ? 1 : 0, rub_kopecks: i === 0 ? 99999 : 0,
      stars: 0, ai_calls: 0, ai_priced: 0, ai_credits: 0,
    })),
  } }));
  await page.goto("/app/?view=settings");
  await page.getByText("Панель владельца").click();
  const panel = page.locator(".owner-overview");
  const rubles = panel.locator(".owner-finance > div").filter({ hasText: "ЮKassa" });
  const stars = panel.locator(".owner-finance > div").filter({ hasText: "Telegram Stars" });
  await expect(rubles).toContainText("Нет данных");
  await expect(stars).toContainText("Нет данных");
  await expect(panel).not.toContainText("999,99");
  since = "2026-12-04T12:00:00Z";
  await panel.getByRole("button", { name: "Обновить" }).click();
  await expect(rubles).toContainText("0,00");
  await expect(stars).toContainText("0 XTR");
  await expect(panel).toContainText("Учтена только часть выбранного периода");
  await panel.getByRole("button", { name: "Рубли" }).click();
  await expect(panel.locator(".owner-axis")).toContainText("Пик · 0,00");
  await expect(panel).not.toContainText("999,99");
});

test("owner overview is private and refreshes", async ({ page }, testInfo) => {
  await page.goto("/app/?view=settings");
  await expect(page.locator(".settings-grid-v2")).toBeVisible();
  await expect(page.getByText("Панель владельца")).toHaveCount(0);
  const owner = { ...sessionPayload, user: { ...sessionPayload.user, is_owner: true } };
  testSessionPayloadOverride = owner;
  let calls = 0;
  await page.route("**/api/owner/overview**", route => {
    const length = Number(new URL(route.request().url()).searchParams.get("days") || 7);
    return route.fulfill({ json: {
      accounts: 123 + calls++, premium: 8, active: 15, profiles: 208,
      tracking_since: "2026-12-01T11:00:00Z",
      retention: { d1: 1, d1_base: 4, d7: 0, d7_base: 0 },
      routes: {
        android: length === 30
          ? {lesson_started:6,lesson_completed:4,travel_started:0,travel_completed:0,travel_review:0,travel_scene:0,scenes:{}}
          : {lesson_started:12,lesson_completed:5,travel_started:9,travel_completed:7,travel_review:4,travel_scene:3,scenes:{bank:2,doctor:8}},
        travel_started:5,travel_completed:3,travel_review:2,travel_scene:1,lesson_started:4,lesson_completed:1,scenes:{hotel:5,work:2}},
      premium_transfer_enabled: false,
      premium_transfer: length === 30 ? [] : [{ variant: "offer", learners: 4, purchasers: 1, shown: 3, clicked: 2, after_click: 1, day_seven_returns: 2,
        free_started: 3, free_completed: 2, voice_calls: 5, voice_priced: 3, voice_credits: 0.125 }],
      days: Array.from({length}, (_, i) => ({
        date: "2026-12-" + String(i+1).padStart(2,"0"), new: i, events: i*4, active: i,
        payments: 1, rub_kopecks: 12345, stars: 0, ai_calls: 2, ai_priced: 1, ai_credits: 0.000001,
      })),
    } });
  });
  await page.reload();
  await page.getByText("Панель владельца").click();
  const panel = page.locator(".owner-overview");
  await expect(panel).toContainText("123");
  await panel.getByRole("button", {name:"Обновить"}).click();
  await expect(panel).toContainText("124");
  await panel.getByText("По дням", {exact:true}).click();
  await expect(panel.locator("tbody tr")).toHaveCount(7);
  await expect(panel).toContainText("864,15");
  await expect(panel).toContainText("25");
  await expect(panel).toContainText("Нет данных");
  await expect(panel).toContainText("7 из 14");
  await expect(panel).toContainText("Купили после нажатия");
  await expect(panel).toContainText("1 из 2");
  await expect(panel).toContainText("66,7");
  await expect(panel).toContainText("0,125");
  await expect(panel).toContainText("3 из 5");
  const routes = panel.getByRole("region", {name:"Учебные маршруты"});
  const android = routes.getByRole("region", {name:"Поездка на Android"});
  for (const value of ["7 из 9", "4 из 7", "3 из 7"]) await expect(android).toContainText(value);
  const lessons = routes.getByRole("region", {name:"Обычный урок на Android"});
  await expect(lessons).toContainText("5 из 12");
  const catalog = routes.getByRole("region", {name:"Выбор сцен на Android"});
  await expect(catalog.locator("dt")).toHaveText(["У врача", "Банк и оплата"]);
  await expect(catalog.locator("dd")).toHaveText(["8", "2"]);
  await expect(routes).toContainText("60");
  await expect(routes).toContainText("1 из 4");
  await expect(routes).toContainText("2 из 3");
  await expect(routes.locator(".owner-topics dt").first()).toHaveText("Отель");
  await expect(panel).toContainText("Пока нет участников с полным периодом наблюдения");
  await panel.getByText("По дням", {exact:true}).click();
  await panel.screenshot({ path: testInfo.outputPath("owner-panel.png"), animations: "disabled", scale: "css" });
  await panel.getByRole("button", {name:"30 дней"}).click();
  await expect(panel.locator("tbody tr")).toHaveCount(30);
  await expect(android).toContainText("нет данных о старте маршрута");
  await expect(android).not.toContainText("7 из 9");
  await expect(lessons).toContainText("4 из 6");
  await expect(catalog).toContainText("Пока нет данных о выборе сцен");
  await expect(catalog.locator("dt")).toHaveCount(0);
  await expect(panel).toContainText("Эксперимент выключен");
  await expect(panel).not.toContainText("С предложением");
  await panel.getByRole("button", {name:"Участники"}).click();
  await expect(panel.getByRole("img")).toHaveAccessibleName(/Участники/);
  await panel.getByRole("button", {name:"Кредиты AI"}).click();
  await panel.getByText("По дням", {exact:true}).click();
  await expect(panel.locator("tbody tr").first()).toContainText("0,000001");
  await page.route("**/api/owner/overview**", route => route.fulfill({ status: 403, json: {} }));
  await panel.getByRole("button", {name:"Обновить"}).click();
  await expect(panel.getByRole("status")).toContainText("Не удалось");
  await expect(panel.locator("table")).toHaveCount(0);
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
});

test("auth registration shows localized password rules", async ({ page }) => {
  await mockAnonymousAuth(page);
  await page.goto("/app/login");
  await page.locator(".sign-in-page-v2 p a").last().click();
  const invite = page.locator('input[name="referral_code"]');
  await expect(invite).toBeHidden();
  const toggle = page.getByRole("button", {name: "I have an invitation code"});
  await toggle.click();
  await invite.fill("ABC23456");
  await toggle.click();
  await expect(invite).toHaveCount(0);
  await expect(page.locator(".sign-in-page-v2")).toContainText(appCopy("en", "auth_password_hint"));
  await expect(page.locator(".sign-in-page-v2")).toContainText(appCopy("en", "auth_password_confirm_hint"));
});

test("premium payment modal explains Stars and keeps retired crypto methods hidden", async ({ page }) => {
  await page.route("**/api/premium/stars", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ bot_url: "https://t.me/NERIVAapp_bot?start=stars_invoice", status: "created", message: "Stars invoice created." }),
    }),
  );

  await page.goto("/app/?view=premium");
  await page.locator(".plan-card-v2:not(.is-free) button").first().click();
  await expect(page.locator(".v2-payment-modal")).toBeVisible();
  await page.locator(".payment-method-button-v2").filter({ hasText: "Telegram Stars" }).click();
  await expect(page.locator(".v2-payment-modal")).toContainText(appCopy("ru", "payment_stars_instruction"));
  await expect(page.locator(".payment-method-button-v2").filter({ hasText: /TON|USDT|TRC20|crypto/i })).toHaveCount(0);
  await expect(page.locator(".v2-payment-modal")).not.toContainText(/TON|USDT|TRC20|UQCDkENqCLcFLvAzPHX8LxfK6wdlPEmpFQ5DQ5UhG9BIZQ3i/);
  await expect(page.locator(".payment-invoice-v2")).not.toContainText("Раздел");
});

test("premium plans show AI Tutor as a paid-only upgrade ladder", async ({ page }) => {
  await page.goto("/app/?view=premium");
  const cards = page.locator(".plan-card-v2");
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toContainText(ru("free_feature_no_ai_tutor", "AI Tutor is locked until Premium"));
  await expect(cards.nth(0).locator("button")).toBeDisabled();
  await expect(cards.nth(1)).toContainText(ru("premium_feature_ai_tutor", "AI Tutor guided lessons included"));
  await expect(cards.nth(2)).toContainText(ru("platinum_feature_priority", "Best tier for heavy daily learning"));
});

test("auth login page uses React sign-in component, Cloudflare slot and current login API", async ({ page, isMobile }) => {
  await mockAnonymousAuth(page);
  let loginPayload: Record<string, unknown> | null = null;
  await page.route("**/api/auth/login", async (route) => {
    loginPayload = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sessionPayload) });
  });

  await page.goto("/app/login");
  await expect(page.locator(".sign-in-page-v2")).toBeVisible();
  await expect(page.locator(".sign-in-page-v2")).not.toContainText("Раздел");
  await expect(page.locator(".sign-in-page-v2")).toContainText(appCopy("en", "auth_welcome"));
  await expect(page.locator(".sign-in-page-v2")).toContainText(appCopy("en", "auth_fill_required"));
  // WebGL-сцена — только в ПК-версии (ленивый чанк, поэтому ждём появления);
  // на мобильных вместо неё — статичный CSS-градиент (см. lib/platform.ts).
  const sceneSelector = isMobile ? ".sign-in-page-v2__static-scene" : ".auth-generative-scene-v2";
  if (isMobile) {
    await expect(page.locator(".sign-in-page-v2__static-scene")).toHaveCount(1);
    expect(await page.locator(".auth-generative-scene-v2 canvas").count()).toBe(0);
  } else {
    await expect(page.locator(".auth-generative-scene-v2 canvas")).toHaveCount(1);
  }
  await expect(page.locator(".sign-in-page-v2__hero-wrap, .sign-in-page-v2__hero, .sign-in-page-v2__side-panel, .sign-in-page-v2__testimonials")).toHaveCount(0);
  const layout = await page.evaluate((sceneSel) => {
    const toRect = (element: Element | null) => {
      const rect = element?.getBoundingClientRect();
      return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
    };
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      card: toRect(document.querySelector(".sign-in-page-v2__form-card")),
      section: toRect(document.querySelector(".sign-in-page-v2__form-section")),
      scene: toRect(document.querySelector(sceneSel)),
      canvas: toRect(document.querySelector(`${sceneSel} canvas`)),
    };
  }, sceneSelector);
  expect(layout.card).not.toBeNull();
  expect(layout.section).not.toBeNull();
  expect(layout.scene).not.toBeNull();
  const cardCenterX = layout.card!.x + layout.card!.width / 2;
  const cardCenterY = layout.card!.y + layout.card!.height / 2;
  const sceneCenterX = layout.scene!.x + layout.scene!.width / 2;
  const sceneCenterY = layout.scene!.y + layout.scene!.height / 2;
  expect(Math.abs(cardCenterX - layout.viewport.width / 2)).toBeLessThan(layout.viewport.width * 0.08);
  expect(Math.abs(cardCenterY - layout.viewport.height / 2)).toBeLessThan(layout.viewport.height * 0.14);
  expect(Math.abs(sceneCenterX - layout.viewport.width / 2)).toBeLessThan(2);
  expect(Math.abs(sceneCenterY - layout.viewport.height / 2)).toBeLessThan(2);
  if (!isMobile) {
    expect(layout.canvas).not.toBeNull();
    expect(layout.canvas!.width).toBeGreaterThanOrEqual(layout.viewport.width - 2);
    expect(layout.canvas!.height).toBeGreaterThanOrEqual(layout.viewport.height - 2);
  }
  await expect(page.locator('[data-testid="auth-captcha"]')).toBeVisible();
  await page.locator('input[name="login"]').fill("demor22");
  await page.locator('input[name="password"]').fill("strong-password");
  await expect.poll(() => loginPayload).toBeNull();
  await page.locator('button[type="submit"]').click();
  await expect.poll(() => loginPayload).not.toBeNull();
  expect(loginPayload).toMatchObject({ login: "demor22", password: "strong-password", captcha_token: "test-captcha-token" });
  await expect(page).toHaveURL(/\/app$/);
});

test("auth login Russian title does not leave the short preposition alone", async ({ page }) => {
  await mockAnonymousAuth(page);
  await page.setViewportSize({ width: 900, height: 720 });
  await page.addInitScript(() => localStorage.setItem("poliglot-auth-language", "ru"));
  await page.goto("/app/login");

  const titleLines = await page.locator(".sign-in-page-v2 h1").evaluate((heading) => {
    const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    const textNode = walker.nextNode();
    const text = textNode?.textContent || "";
    const chars: Array<{ top: number; left: number; text: string }> = [];
    for (let index = 0; index < text.length; index += 1) {
      const range = document.createRange();
      range.setStart(textNode!, index);
      range.setEnd(textNode!, index + 1);
      const rect = range.getBoundingClientRect();
      range.detach();
      if (rect.height > 0) chars.push({ top: Math.round(rect.top), left: rect.left, text: text[index] });
    }
    const grouped: Array<Array<{ top: number; left: number; text: string }>> = [];
    for (const item of chars) {
      const line = grouped.find((group) => Math.abs(group[0].top - item.top) <= 2);
      if (line) line.push(item);
      else grouped.push([item]);
    }
    return grouped
      .sort((a, b) => a[0].top - b[0].top)
      .map((line) => line.sort((a, b) => a.left - b.left).map((item) => item.text).join("").trim())
      .filter(Boolean);
  });

  expect(titleLines[0]).not.toBe("С");
});

test("auth login and registration do not expose Telegram entry", async ({ page }) => {
  await mockAnonymousAuth(page);
  let telegramStartPayload: Record<string, unknown> | null = null;
  await page.route("**/api/auth/telegram/start", (route) => {
    telegramStartPayload = route.request().postDataJSON();
    return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "telegram disabled" }) });
  });

  await page.goto("/app/login");
  await expect(page.getByRole("button", { name: /Telegram/ })).toHaveCount(0);
  await expect(page.locator(".auth-social-button-v2")).toHaveCount(0);
  await expect(page.locator(".otp-dialog-v2")).toHaveCount(0);
  await page.getByRole("link", { name: appCopy("en", "auth_create_account") }).click();
  await expect(page.getByRole("button", { name: /Telegram/ })).toHaveCount(0);
  expect(telegramStartPayload).toBeNull();
});

test("desktop Today has no top quick buttons, has compact quests and a green streak", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout assertion");
  await page.setViewportSize({ width: 1180, height: 825 });
  await page.goto("/app/?view=home");
  await expect(page.locator(".context-display--home")).toBeVisible();
  await expect(page.locator(".v2-topbar .logout-button-v2")).toBeVisible();
  await expectNoMojibake(page);

  const appBox = await page.locator(".v2-app").boundingBox();
  const topbarBox = await page.locator(".v2-topbar").boundingBox();
  const logoutBox = await page.locator(".v2-topbar .logout-button-v2").boundingBox();
  expect(appBox).not.toBeNull();
  expect(topbarBox).not.toBeNull();
  expect(logoutBox).not.toBeNull();
  expect(appBox!.y).toBeLessThanOrEqual(6);
  expect(topbarBox!.y).toBeGreaterThanOrEqual(appBox!.y - 1);
  expect(logoutBox!.x + logoutBox!.width).toBeLessThanOrEqual(appBox!.x + appBox!.width - 6);
  expect(logoutBox!.y + logoutBox!.height).toBeLessThanOrEqual(topbarBox!.y + topbarBox!.height + 1);

  await expect(page.locator(".action-card-v2")).toHaveCount(0);
  await expect(page.locator(".daily-quests-v2__list button")).toHaveCount(4);
  await expect(page.locator(".weekly-plan-v2__week button")).toHaveCount(7);
  await expect(page.locator(".home-grid details[open]")).toHaveCount(0);
  await expect(page.getByText("Next features")).toHaveCount(0);

  await page.locator(".habit-calendar-v2 summary").click();
  const calendar = await page.locator(".calendar-rac--habit").boundingBox();
  const side = await page.locator(".habit-calendar-v2__side").boundingBox();
  expect(calendar).not.toBeNull();
  expect(side).not.toBeNull();
  expect(side!.y).toBeGreaterThanOrEqual(calendar!.y + calendar!.height - 2);
  expect(side!.x).toBeGreaterThanOrEqual(calendar!.x - 2);

  const streakColor = await page.locator(".habit-calendar-v2__side strong").evaluate((node) => getComputedStyle(node).color);
  const channels = streakColor.match(/\d+/g)?.map(Number) || [];
  expect(channels[1]).toBeGreaterThan(channels[0]);
});

test("desktop sidebar keeps generated artwork and all navigation inside its frame", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout assertion");
  await page.goto("/app/?view=home");
  const sidebar = page.locator(".learning-sidebar");
  await expect(sidebar).toBeVisible();
  await expect(sidebar.locator(".learning-sidebar__group")).toHaveCount(4);
  await expect(page.locator(".function-ribbon-shell")).toHaveCount(0);
  const box = await sidebar.boundingBox();
  const main = await page.locator(".context-display").boundingBox();
  expect(box).not.toBeNull();
  expect(main).not.toBeNull();
  expect(main!.x).toBeGreaterThanOrEqual(box!.x + box!.width - 1);
  for (const view of ["pronunciation", "phrasebook", "offline", "roleplay"]) {
    const background = await sidebar.locator(`[data-view="${view}"] .function-chip__art`).evaluate((node) => getComputedStyle(node).backgroundImage);
    expect(background).toContain(`icon-${view}-light.png?v=flux2-20260526-pronunciation-phrases-offline-roleplay`);
  }
  await openSection(page, "settings");
  await expect(page.locator(".context-display--settings")).toBeVisible();
});


test("browser back navigates inside app history instead of leaving the app", async ({ page, isMobile }) => {
  await page.goto("/app/?view=home");
  await expect(page.locator(".context-display--home")).toBeVisible();
  const practiceNav = isMobile ? page.locator('.mobile-bottom-nav-v2 [data-view="practice"]') : page.locator('.function-chip[data-view="practice"]');
  await practiceNav.click();
  await expect(page.locator(".context-display--practice")).toBeVisible();
  await expect(page).toHaveURL(/view=practice/);
  await page.goBack();
  await expect(page.locator(".context-display--home")).toBeVisible();
  await expect(page).toHaveURL(/view=home/);
});

test("unknown app route renders localized 404 without leaving shell", async ({ page }) => {
  await page.goto("/app/?view=unknown-section");
  await expect(page.locator(".context-display--not-found")).toBeVisible();
  await expect(page.getByText("Страница не найдена")).toBeVisible();
  await page.getByRole("button", { name: /На главный экран|Go home/ }).click();
  await expect(page.locator(".context-display--home")).toBeVisible();
});

test("daily bonus button stays locked when last claim is within 24 hours", async ({ page }) => {
  const today = new Date().toISOString().slice(0, 10);
  let dailyClaimCalled = false;
  await page.route("**/api/session", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ...sessionPayload,
        user: {
          ...sessionPayload.user,
          daily_bonus_claims: [today],
          daily_bonus_last_claimed_at: new Date().toISOString(),
        },
      }),
    }),
  );
  await page.route("**/api/daily/claim", (route) => {
    dailyClaimCalled = true;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, claimed: false }) });
  });
  await page.goto("/app/?view=home");
  await page.locator(".habit-calendar-v2 summary").click();
  const claimButton = page.locator(".habit-calendar-v2__side button").last();
  await expect(claimButton).toBeDisabled();
  await expect(claimButton).toContainText(/Бонус получен|Bonus claimed/);
  await claimButton.click({ force: true });
  expect(dailyClaimCalled).toBe(false);
});

test("daily bonus is claimed automatically when today's available goal is complete", async ({ page }) => {
  let dailyClaimCalls = 0;
  await page.route("**/api/daily/claim", (route) => {
    dailyClaimCalls += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, claimed: true, claimed_at: new Date().toISOString(), xp: 25, streak: 1, user: { ...sessionPayload.user, xp: 660 } }),
    });
  });

  await page.goto("/app/?view=home");
  await expect(page.locator(".context-display--home")).toBeVisible();
  await expect.poll(() => dailyClaimCalls).toBe(1);
  await expect(page.locator(".calendar-rac-cell--today")).toHaveAttribute("data-complete", "true");
  await expect(page.locator(".habit-calendar-v2__side button").last()).toContainText(/Бонус получен|Bonus claimed/);
});

test("learning actions show a visible XP gain after profile XP increases", async ({ page }) => {
  const today = new Date().toISOString().slice(0, 10);
  const claimedSession = {
    ...sessionPayload,
    user: { ...sessionPayload.user, daily_bonus_claims: [today], daily_bonus_last_claimed_at: new Date().toISOString() },
  };
  let practiceCalled = false;
  await page.route("**/api/session", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(claimedSession) }));
  await page.route("**/api/practice", (route) => {
    practiceCalled = true;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        correction: "Could you repeat that, please?",
        explanation: "Short polite request.",
        xp: 5,
        user: { ...claimedSession.user, xp: Number(sessionPayload.user.xp) + 5, xp_current: Number(sessionPayload.user.xp_current) + 5 },
      }),
    });
  });

  await page.goto("/app/?view=practice");
  await expect(page.locator(".context-display--practice")).toBeVisible();
  await page.locator(".composer-panel-v2 textarea").fill("Can you repeat?");
  await page.locator(".composer-panel-v2 textarea").press("Enter");
  await expect.poll(() => practiceCalled).toBe(true);
  await expect(page.locator(".xp-gain-pop-v2")).toContainText("+5 XP");
});

test("payment history shows only confirmed payments", async ({ page }) => {
  await page.goto("/app/?view=premium");
  const history = page.locator(".payment-history-v2");
  await expect(history).toBeVisible();
  await expect(history.getByText("300 RUB")).toBeVisible();
  await expect(history.getByText("paid")).toBeVisible();
  await expect(history.getByText("590 RUB")).toHaveCount(0);
  await expect(history.getByText("pending")).toHaveCount(0);
  await expect(history.getByText("created")).toHaveCount(0);
});

test("mobile payment modal stays above bottom navigation without retired crypto requisites", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile payment layout assertion");
  await page.route("**/api/premium/stars", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ bot_url: "https://t.me/NERIVAapp_bot?start=stars_invoice", status: "created", message: "Stars invoice created." }),
    }),
  );
  await page.goto("/app/?view=premium");
  await page.locator(".plan-card-v2:not(.is-free) button").first().click();
  await expect(page.locator(".v2-payment-modal")).toBeVisible();
  await expect(page.locator(".payment-method-button-v2").filter({ hasText: /TON|USDT|TRC20|crypto/i })).toHaveCount(0);
  await page.locator(".payment-method-button-v2").filter({ hasText: "Telegram Stars" }).click();
  await expect(page.locator(".payment-method-note-v2")).toContainText("Telegram Stars");
  await expect(page.locator(".v2-payment-modal")).not.toContainText(/TON|USDT|TRC20|UQCDkENqCLcFLvAzPHX8LxfK6wdlPEmpFQ5DQ5UhG9BIZQ3i/);

  const backdropZ = await page.locator(".modal-backdrop-v2").evaluate((node) => Number(getComputedStyle(node).zIndex));
  const navZ = await page.locator(".mobile-bottom-nav-v2").evaluate((node) => Number(getComputedStyle(node).zIndex));
  expect(backdropZ).toBeGreaterThan(navZ);

  const metrics = await page.locator(".modal-backdrop-v2").evaluate((node) => ({
    clientHeight: node.clientHeight,
      height: node.getBoundingClientRect().height,
    scrollHeight: node.scrollHeight,
    overflowY: getComputedStyle(node).overflowY,
  }));
  expect(metrics.overflowY).toMatch(/auto|scroll/);
  expect(metrics.scrollHeight).toBeGreaterThanOrEqual(metrics.clientHeight);
});

test("mobile onboarding dialog scrolls and keeps actions reachable", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.setViewportSize({ width: 390, height: 640 });
  await page.addInitScript(() => {
    localStorage.setItem("poliglot-test-show-onboarding", "1");
    localStorage.removeItem("poliglot-onboarding-v2:demor22");
  });
  await page.goto("/app/?view=home");
  const dialog = page.locator(".onboarding-dialog-v2");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('select').first()).toContainText("C2");
  const viewport = page.viewportSize();
  const dialogBox = await dialog.boundingBox();
  const bodyMetrics = await dialog.locator(".onboarding-dialog-v2__body").evaluate((node) => ({
    clientHeight: node.clientHeight,
      height: node.getBoundingClientRect().height,
    scrollHeight: node.scrollHeight,
  }));
  expect(viewport).not.toBeNull();
  expect(dialogBox).not.toBeNull();
  expect(dialogBox!.height).toBeLessThanOrEqual(viewport!.height - 8);
  expect(bodyMetrics.scrollHeight).toBeGreaterThan(bodyMetrics.clientHeight);

  await dialog.locator(".onboarding-dialog-v2__body").evaluate((node) => node.scrollTo(0, node.scrollHeight));
  const submit = dialog.locator('.onboarding-dialog-v2__footer button[type="submit"]');
  await expect(submit).toBeVisible();
  const submitBox = await submit.boundingBox();
  expect(submitBox).not.toBeNull();
  expect(submitBox!.y + submitBox!.height).toBeLessThanOrEqual(viewport!.height);
  await submit.click();
  await expect(dialog).toHaveCount(0);
});

test("offline deck paginates by 10 and exports the full deck", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop download assertion");
  await page.goto("/app/?view=offline");
  await expect(page.getByText("Оффлайн-карточки для повторения")).toBeVisible();
  await page.getByRole("button", { name: /Обновить колоду/ }).click();
  await expect(page.locator(".offline-deck-grid-v2 article")).toHaveCount(10);
  await expect(page.getByText(/1\/4/)).toBeVisible();
  await expect(page.getByText("travel-word-12")).toHaveCount(0);

  await page.locator(".offline-pagination-v2 button").nth(1).click();
  await expect(page.getByText("travel-word-12")).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "TXT" }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).toBeTruthy();
  const content = readFileSync(path!, "utf8");
  expect(content).toContain("travel-word-1");
  expect(content).toContain("travel-word-12");
  expect(content).toContain("I have a reservation under the name Ivan Petrov.");
});

test("offline deck has no grouping tabs and paginates the mixed deck by 10", async ({ page }) => {
  await page.addInitScript(() => {
    const notes = Array.from({ length: 13 }, (_, index) => ({
      id: `offline-note-${index + 1}`,
      title: `Offline note phrase ${index + 1}`,
      answer: index === 0 ? "перевод заметки 1" : `Offline note translation ${index + 1}`,
      example: "practice",
      source: "phrasebook",
    }));
    const mixedDeck = [
      { id: "offline-word-1", title: "Downloaded word", answer: "слово", example: "vocabulary", source: "vocabulary" },
      ...notes,
      { id: "offline-mistake-1", title: "Downloaded mistake", answer: "correction", example: "mistake", source: "mistakes" },
    ];
    localStorage.setItem("poliglot-offline-deck-v2", JSON.stringify([{...notes[0], title: "Unowned card"}]));
    localStorage.setItem("poliglot-offline-deck-v2:demor22", JSON.stringify(mixedDeck));
  });

  await page.goto("/app/?view=offline");
  await expect(page.locator(".context-display--offline")).toBeVisible();
  await expect(page.locator(".offline-group-tabs-v2")).toHaveCount(0);
  await expect(page.locator(".offline-deck-grid-v2 article")).toHaveCount(10);
  await expect(page.getByText(/1\/2/)).toBeVisible();
  await expect(page.getByText("Offline note phrase 10")).toHaveCount(0);

  await page.locator(".offline-pagination-v2 button").nth(1).click();
  await expect(page.locator(".offline-deck-grid-v2 article")).toHaveCount(5);
  await expect(page.getByText(/2\/2/)).toBeVisible();
  await expect(page.getByText("Offline note phrase 10")).toBeVisible();
  await expect(page.getByText(/^Offline note phrase 1$/)).toHaveCount(0);
  await expect(page.locator(".offline-pagination-v2 button").nth(1)).not.toContainText(/пароль/i);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "TXT" }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).toBeTruthy();
  const bytes = readFileSync(path!);
  expect(bytes[0]).toBe(0xef);
  expect(bytes[1]).toBe(0xbb);
  expect(bytes[2]).toBe(0xbf);
  const content = bytes.toString("utf8");
  expect(content).toContain("Offline note phrase 1");
  expect(content).toContain("перевод заметки 1");
  expect(content).toContain("Offline note phrase 13");
  expect(content).toContain("Downloaded word");
  expect(content).toContain("Downloaded mistake");
  expect(content).not.toMatch(mojibakePattern);

  await page.locator(".offline-card-delete-v2").first().click();
  await expect(page.getByText("Offline note phrase 10")).toHaveCount(0);
  await expect(page.locator(".offline-deck-grid-v2 article")).toHaveCount(10);
  await expect(page.getByText(/1\/2/)).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem("poliglot-offline-deck-v2:demor22") || "[]").some((item: { id: string }) => item.id === "offline-note-10")),
    )
    .toBe(false);
});

test("referral block shows invited users, level 3 status, earnings and pagination", async ({ page }) => {
  await page.goto("/app/?view=referral");
  await expect(page.locator(".context-display--referral")).toBeVisible();
  await expect(page.getByText("Кто перешёл по ссылке")).toBeVisible();
  await expect(page.locator(".referral-invitees-v2__rows article")).toHaveCount(10);
  await expect(page.locator(".referral-invitees-v2__rows article").first().locator("strong")).toContainText("ref-user-1");
  await expect(page.getByText("ref-user-11")).toHaveCount(0);
  await expect(page.getByText("150 RUB").first()).toBeVisible();
  await page.locator(".referral-pagination-v2 button").nth(1).click();
  await expect(page.getByText("ref-user-11")).toBeVisible();
});

test("linked Telegram account hides Send code in settings", async ({ page }) => {
  await page.goto("/app/?view=settings");
  await expect(page.locator(".context-display--settings")).toBeVisible();
  await expect(page.getByText("Telegram ID 185156683")).toBeVisible();
  await expect(page.getByRole("button", { name: /Send code|Отправить код/ })).toHaveCount(0);
});

test("pronunciation map is compact and removes repeated advice", async ({ page }) => {
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      plan: "premium",
      premium: true,
      premium_until: "2026-07-12T12:00:00Z",
      voice_limit: 20,
    },
  };
  await page.goto("/app/?view=shadowing");
  await expect(page.locator(".context-display--shadowing")).toBeVisible();
  await page.locator("textarea").fill("Could you repeat that please");
  await page.locator("textarea").press("Enter");
  await openSection(page, "pronunciation");
  await expect(page.locator(".context-display--pronunciation")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Карта произношения" })).toBeVisible();
  await expect(page.locator(".heatmap-token-v2")).toHaveCount(2);
  await expect(page.locator(".heatmap-token-v2 em", { hasText: "Уверенность" })).toHaveCount(1);
  const stored = await page.evaluate(() => localStorage.getItem("poliglot-pronunciation-v2:demor22") || "");
  expect(stored).toContain("coffee");
  await page.reload();
  await expect(page.locator(".context-display--pronunciation")).toBeVisible();
  await expect(page.locator(".heatmap-token-v2")).toHaveCount(2);
  await expect(page.locator(".pronunciation-history-v2__rows > div")).toHaveCount(1);
});

test("pronunciation is a standalone sample, voice input, result and next sample flow", async ({ page }) => {
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      plan: "premium",
      premium: true,
      premium_until: "2026-07-12T12:00:00Z",
      voice_limit: 20,
    },
  };
  await page.goto("/app/?view=pronunciation");
  await expect(page.locator(".context-display--pronunciation")).toBeVisible();
  await expect(page.locator(".context-display--shadowing")).toHaveCount(0);
  await expect(page.locator(".pronunciation-workbench-v2")).toBeVisible();
  await expect(page.locator(".pronunciation-target-primary-v2 .audio-wave-button-v2")).toBeVisible();
  await expect(page.locator(".pronunciation-tools-v2 .file-controls-v2")).toBeVisible();
  await expect(page.locator(".pronunciation-tools-v2 .voice-quota")).toContainText("20 / 20");
  await expect(page.locator(".pronunciation-result-window-v2")).toHaveCount(0);

  await page.locator('.pronunciation-tools-v2 input[type="file"]').setInputFiles({
    name: "pronunciation.webm",
    mimeType: "audio/webm",
    buffer: Buffer.from("test-audio"),
  });
  await page.locator(".pronunciation-tools-v2").getByRole("button", { name: /Record and check|Записать|Проверить/ }).click();
  await expect(page.locator(".pronunciation-target-primary-v2")).toBeVisible();
  await expect(page.locator(".pronunciation-result-window-v2 .pronunciation-report-v2")).toContainText("67/100");
  await expect(page.locator(".pronunciation-result-window-v2")).toContainText("Ударение в слове падает слишком поздно: coffee.");
  await expect(page.locator(".pronunciation-tools-v2 .pronunciation-report-v2")).toHaveCount(0);

  const comparison = page.locator(".pronunciation-comparison");
  await expect(comparison).toHaveCount(0);
  await page.locator('.pronunciation-tools-v2 input[type="file"]').setInputFiles({
    name: "pronunciation-retry.webm", mimeType: "audio/webm", buffer: Buffer.from("retry-audio"),
  });
  await page.locator(".pronunciation-tools-v2").getByRole("button", { name: /Record and check|Записать|Проверить/ }).click();
  await expect(comparison).toContainText("67/100 → 67/100");
  await page.locator(".pronunciation-focus-retry").click();
  await expect(page.locator(".pronunciation-target-primary-v2 h2")).toHaveText("coffee");
  await expect(comparison).toHaveCount(0);
  await page.route("**/api/pronunciation/check", (route) => route.fulfill({
    json: { pronunciation: { expected: "coffee", spoken: "", score: 18, confidence_source: "logprobs", average_confidence: 0.2 } },
  }));
  await page.locator('.pronunciation-tools-v2 input[type="file"]').setInputFiles({
    name: "quiet.webm", mimeType: "audio/webm", buffer: Buffer.from("quiet-audio"),
  });
  await page.locator(".pronunciation-tools-v2").getByRole("button", { name: /Record and check|Записать|Проверить/ }).click();
  await expect(page.locator(".pronunciation-retry-notice")).toBeVisible();
  await expect(page.locator(".pronunciation-result-window-v2 .pronunciation-report-v2")).toHaveCount(0);

  await page.locator(".pronunciation-tools-v2").getByRole("button", { name: /Next phrase|Следующая|Следующий/ }).click();
  await expect(page.locator(".pronunciation-workbench-v2")).toBeVisible();
  await expect(page.locator(".pronunciation-result-window-v2")).toHaveCount(0);
});

test.skip("regression: desktop pronunciation report opens below the recording workspace", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout assertion");
  usePremiumSession();

  await page.goto("/app/?view=pronunciation");
  const workbench = page.locator(".pronunciation-workbench-v2");
  const tools = page.locator(".pronunciation-tools-v2");
  const report = page.locator(".pronunciation-result-window-v2");
  await expect(workbench).toBeVisible();
  await tools.locator('input[type="file"]').setInputFiles({
    name: "pronunciation.webm",
    mimeType: "audio/webm",
    buffer: Buffer.from("pronunciation-test"),
  });
  await tools.getByRole("button", { name: /Record and check|Р—Р°РїРёСЃР°С‚СЊ|РџСЂРѕРІРµСЂРёС‚СЊ/ }).click();
  await expect(report).toContainText("67/100");

  const workbenchBox = await workbench.boundingBox();
  const reportBox = await report.boundingBox();
  const viewport = page.viewportSize();
  expect(workbenchBox).not.toBeNull();
  expect(reportBox).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(reportBox!.y).toBeGreaterThanOrEqual(workbenchBox!.y + workbenchBox!.height - 1);
  expect(reportBox!.x).toBeGreaterThanOrEqual(0);
  expect(reportBox!.x + reportBox!.width).toBeLessThanOrEqual(viewport!.width + 1);
});

test.skip("regression: mobile pronunciation report follows the target and recording controls", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  usePremiumSession();

  await page.goto("/app/?view=pronunciation");
  const target = page.locator(".pronunciation-target-primary-v2");
  const controls = page.locator(".pronunciation-tool-card-v2").first();
  const report = page.locator(".pronunciation-result-window-v2");
  await expect(target).toBeVisible();
  await page.locator(".pronunciation-tools-v2 input[type='file']").setInputFiles({
    name: "pronunciation.webm",
    mimeType: "audio/webm",
    buffer: Buffer.from("pronunciation-test"),
  });
  await page.getByRole("button", { name: /Check|РџСЂРѕРІРµСЂРёС‚СЊ/ }).click();
  await expect(report).toContainText("67/100");

  const targetBox = await target.boundingBox();
  const controlsBox = await controls.boundingBox();
  const reportBox = await report.boundingBox();
  const viewport = page.viewportSize();
  expect(targetBox).not.toBeNull();
  expect(controlsBox).not.toBeNull();
  expect(reportBox).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(controlsBox!.y).toBeGreaterThanOrEqual(targetBox!.y + targetBox!.height - 1);
  expect(reportBox!.y).toBeGreaterThanOrEqual(controlsBox!.y + controlsBox!.height - 1);
  expect(reportBox!.x).toBeGreaterThanOrEqual(0);
  expect(reportBox!.x + reportBox!.width).toBeLessThanOrEqual(viewport!.width + 1);
});

test("regression: pronunciation report follows the desktop workspace across zoom-equivalent viewports", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout assertion");
  test.setTimeout(120_000);
  usePremiumSession();

  for (const { zoom, desktop } of zoomViewportMatrix) {
    await page.setViewportSize(desktop);
    await page.goto("/app/?view=pronunciation");
    const workbench = page.locator(".pronunciation-workbench-v2");
    const tools = page.locator(".pronunciation-tools-v2");
    const report = page.locator(".pronunciation-result-window-v2");
    await expect(workbench, `${zoom}: recording workspace`).toBeVisible();
    await tools.locator('input[type="file"]').setInputFiles({
      name: "pronunciation.webm",
      mimeType: "audio/webm",
      buffer: Buffer.from("pronunciation-test"),
    });
    await tools.locator(".pronunciation-tool-actions-v2 button").first().click();
    await expect(report, `${zoom}: standalone report`).toContainText("67/100");

    const workbenchBox = await workbench.boundingBox();
    const reportBox = await report.boundingBox();
    const viewport = page.viewportSize();
    const pageOverflowX = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));
    expect(workbenchBox, `${zoom}: workbench geometry`).not.toBeNull();
    expect(reportBox, `${zoom}: report geometry`).not.toBeNull();
    expect(viewport, `${zoom}: viewport geometry`).not.toBeNull();
    expect(reportBox!.y, `${zoom}: result follows workspace`).toBeGreaterThanOrEqual(workbenchBox!.y + workbenchBox!.height - 1);
    expect(reportBox!.x, `${zoom}: report starts inside viewport`).toBeGreaterThanOrEqual(0);
    expect(reportBox!.x + reportBox!.width, `${zoom}: report ends inside viewport`).toBeLessThanOrEqual(viewport!.width + 1);
    expect(pageOverflowX, `${zoom}: application has no horizontal overflow`).toBeLessThanOrEqual(1);
  }
});

test("regression: long pronunciation report keeps mobile flow across zoom-equivalent viewports", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  test.setTimeout(120_000);
  usePremiumSession();
  await page.unroute("**/api/pronunciation/check");
  await page.route("**/api/pronunciation/check", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(longPronunciationCheckPayload),
    }),
  );

  for (const { zoom, mobile } of zoomViewportMatrix) {
    await page.setViewportSize({ ...mobile, width: Math.max(320, mobile.width) });
    await page.goto("/app/?view=pronunciation");
    const workbench = page.locator(".pronunciation-workbench-v2");
    const target = page.locator(".pronunciation-target-primary-v2");
    const controls = page.locator(".pronunciation-tool-card-v2").first();
    const report = page.locator(".pronunciation-result-window-v2");
    const bottomNav = page.locator(".mobile-bottom-nav-v2");
    await expect(target, `${zoom}: target`).toBeVisible();
    await page.locator(".pronunciation-tools-v2 input[type='file']").setInputFiles({
      name: "pronunciation.webm",
      mimeType: "audio/webm",
      buffer: Buffer.from("pronunciation-test"),
    });
    await page.locator(".pronunciation-tool-actions-v2 button").first().click();
    await expect(report, `${zoom}: standalone long report`).toContainText("68/100");
    await expect(report).toContainText("presentation");
    await page.evaluate(() => window.scrollTo({ left: 0, top: window.scrollY }));

    const workbenchBox = await workbench.boundingBox();
    const targetBox = await target.boundingBox();
    const controlsBox = await controls.boundingBox();
    const reportBox = await report.boundingBox();
    const viewport = page.viewportSize();
    const viewportOffsetLeft = await page.evaluate(() => window.visualViewport?.offsetLeft || 0);
    const pageOverflowX = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));
    expect(workbenchBox, `${zoom}: workbench geometry`).not.toBeNull();
    expect(targetBox, `${zoom}: target geometry`).not.toBeNull();
    expect(controlsBox, `${zoom}: controls geometry`).not.toBeNull();
    expect(reportBox, `${zoom}: report geometry`).not.toBeNull();
    expect(viewport, `${zoom}: viewport geometry`).not.toBeNull();
    expect(controlsBox!.y, `${zoom}: controls follow target`).toBeGreaterThanOrEqual(targetBox!.y + targetBox!.height - 1);
    expect(reportBox!.y, `${zoom}: report follows controls`).toBeGreaterThanOrEqual(controlsBox!.y + controlsBox!.height - 1);
    expect(reportBox!.y, `${zoom}: report follows workbench`).toBeGreaterThanOrEqual(workbenchBox!.y + workbenchBox!.height - 1);
    expect(reportBox!.x, `${zoom}: report starts inside visual viewport`).toBeGreaterThanOrEqual(-viewportOffsetLeft);
    expect(reportBox!.x + reportBox!.width, `${zoom}: report ends inside visual viewport`).toBeLessThanOrEqual(viewport!.width - viewportOffsetLeft + 1);
    expect(pageOverflowX, `${zoom}: application has no horizontal overflow`).toBeLessThanOrEqual(1);

    const finalReportSection = report.locator(".pronunciation-problems-v2").last();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const finalReportSectionBox = await finalReportSection.boundingBox();
    const bottomNavBox = await bottomNav.boundingBox();
    expect(finalReportSectionBox, `${zoom}: final report section geometry`).not.toBeNull();
    expect(bottomNavBox, `${zoom}: mobile navigation geometry`).not.toBeNull();
    expect(finalReportSectionBox!.y + finalReportSectionBox!.height, `${zoom}: final report content remains reachable above bottom navigation`).toBeLessThanOrEqual(bottomNavBox!.y - 4);
  }
});

test("regression: lesson tab keeps one active task until the learner submits", async ({ page }) => {
  let lessonStarts = 0;
  await page.unroute("**/api/lesson/start").catch(() => undefined);
  await page.route("**/api/lesson/start", (route) => {
    lessonStarts += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        prompt: `Lesson task ${lessonStarts}`,
        example: "I have a reservation under the name Ivan Petrov.",
        question_audio_text: "Could you please show me your passport?",
      }),
    });
  });

  await page.goto("/app/?view=lesson");
  await page.locator(".lesson-empty-v2 button").click();
  await expect(page.locator(".context-display--lesson")).toContainText("Lesson task 1");
  await openSection(page, "words");
  await expect(page.locator(".context-display--words")).toBeVisible();
  await openSection(page, "lesson");
  await expect(page.locator(".context-display--lesson")).toContainText("Lesson task 1");
  await expect(page.locator(".context-display--lesson")).not.toContainText("Lesson task 2");
  expect(lessonStarts).toBe(1);

  await page.locator(".context-display--lesson textarea").fill("I have a reservation under the name Ivan Petrov.");
  await page.locator(".context-display--lesson").getByRole("button", { name: /Отправить|Send/ }).click();
  await expect(page.locator(".context-display--lesson")).toContainText("Use under the name for reservations.");
  await expect(page.locator(".context-display--lesson textarea")).toHaveCount(0);
  await expect(page.locator(".context-display--lesson .composer-panel-v2")).toHaveCount(0);
  const panelNextButton = page.locator(".context-display--lesson .lesson-panel-next-v2");
  await expect(panelNextButton).toBeVisible();
  await expect(panelNextButton).toContainText("Следующий урок");
  await expect(page.locator(".lesson-new-button-v2")).toHaveCount(0);
  await expect(page.locator(".context-display--lesson .lesson-panel-next-v2")).toHaveCount(1);
  await panelNextButton.click();
  await expect(page.locator(".context-display--lesson")).toContainText("Lesson task 2");
  expect(lessonStarts).toBe(2);
});

test("regression: lesson opens at the beginning instead of auto-scrolling to the answer form", async ({ page }) => {
  await page.unroute("**/api/lesson/start").catch(() => undefined);
  const longTask = Array.from({ length: 28 }, (_, index) => `• Step ${index + 1}: read this lesson line before answering.`).join("\n");
  await page.route("**/api/lesson/start", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        prompt: `Read from the top first.\n${longTask}`,
        example: "Would you like to come to my birthday party this Saturday?",
        question_audio_text: "Would you like to come to my birthday party this Saturday?",
      }),
    }),
  );

  await page.goto("/app/?view=lesson");
  await page.locator(".lesson-empty-v2 button").click();
  await expect(page.locator(".chat-interface__scroll")).toBeVisible();
  const metrics = await page.locator(".chat-interface__scroll").evaluate((node) => {
    const element = node as HTMLElement;
    return { scrollTop: element.scrollTop, clientHeight: element.clientHeight, scrollHeight: element.scrollHeight };
  });
  await expect(page.locator(".chat-interface__scroll")).toHaveCSS("overflow-y", "visible");
  expect(metrics.scrollTop).toBeLessThanOrEqual(2);
  await expect(page.locator(".chat-interface")).toContainText("Step 1:");
  await expect(page.locator(".chat-interface")).toContainText("Step 28:");
  const documentMetrics = await page.evaluate(() => ({ top: window.scrollY, height: document.documentElement.scrollHeight, viewport: innerHeight }));
  expect(documentMetrics.height).toBeGreaterThan(documentMetrics.viewport);
  expect(documentMetrics.top).toBeLessThan(300);
});

test("regression: level tab keeps its active question when the learner returns", async ({ page }) => {
  let levelStarts = 0;
  await page.unroute("**/api/level-test/start").catch(() => undefined);
  await page.route("**/api/level-test/start", (route) => {
    levelStarts += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        question: {
          index: levelStarts,
          total: 36,
          question: `Level question ${levelStarts}`,
          options: ["Option A", "Option B", "Option C", "Option D", "I do not know"],
        },
      }),
    });
  });

  await page.goto("/app/?view=level");
  await expect(page.locator(".context-display--level")).toContainText("Level question 1");
  await openSection(page, "home");
  await expect(page.locator(".context-display--home")).toBeVisible();
  await openSection(page, "level");
  await expect(page.locator(".context-display--level")).toContainText("Level question 1");
  await expect(page.locator(".context-display--level")).not.toContainText("Level question 2");
  expect(levelStarts).toBe(1);
});

test("regression: mobile composer and recording controls expose clear labels", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      plan: "premium",
      premium: true,
      premium_until: "2026-07-12T12:00:00Z",
      voice_limit: 20,
    },
  };
  await page.goto("/app/?view=lesson");
  await page.locator(".lesson-empty-v2 button").click();
  await expect(page.locator(".chat-interface").getByText("Say that you have a reservation.").first()).toBeVisible();
  const sendButton = page.locator(".context-display--lesson .composer-submit-v2");
  await expect(sendButton).toBeVisible();
  await expect(sendButton).toContainText("Отправить");
  const sendFits = await sendButton.evaluate((node) => {
    const element = node as HTMLElement;
    return element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1;
  });
  expect(sendFits).toBe(true);

  await page.goto("/app/?view=pronunciation");
  const checkButton = page.locator(".pronunciation-tools-v2").getByRole("button", { name: /Проверить|Check/ }).first();
  await expect(checkButton).toBeVisible();
  await expect(checkButton).toContainText("Проверить");
});

test("regression: mobile listening uses one compact spoken-model player", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  usePremiumSession();
  await page.goto("/app/?view=shadowing");
  await expect(page.locator(".context-display--shadowing .task-box-v2 .audio-wave-button-v2.is-compact")).toBeVisible();
  await expect(page.locator(".context-display--shadowing .task-box-v2 .audio-wave-button-v2")).toHaveCount(1);
});

test("regression: mobile audio text, notes, and roleplay use readable document flow", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=lesson");
  await page.locator(".lesson-empty-v2 button").click();

  const audioText = page.locator(".audio-wave-button-v2__text").first();
  await expect(audioText).toBeVisible();
  const audioTextStyle = await audioText.evaluate((node) => getComputedStyle(node).webkitLineClamp);
  expect(audioTextStyle).toBe("none");

  await page.goto("/app/?view=roleplay");
  await page.locator(".roleplay-grid-v2 button").first().click();
  await expect(page.locator(".roleplay-dialog-scroll-v2")).toBeVisible();
  const roleplayScroll = page.locator(".roleplay-dialog-scroll-v2");
  const roleplayStyle = await roleplayScroll.evaluate((node) => getComputedStyle(node).overflowY);
  expect(roleplayStyle).toBe("visible");
  const contextStyle = await page.locator(".context-display--roleplay").evaluate((node) => getComputedStyle(node).overflowY);
  expect(contextStyle).toBe("visible");
});

test("regression: mobile XP gain notice stays compact", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=home");
  const wordsNav = page.locator('[data-view="words"]:visible').first();
  await expect(wordsNav).toBeVisible();
  await wordsNav.click();
  await expect(page.locator(".context-display--words")).toBeVisible();
  await expect(page.locator(".choice-grid-v2 button")).toHaveCount(4);
  await page.locator(".choice-grid-v2 button", { hasText: "apple" }).click();
  const notice = page.locator(".xp-gain-pop-v2");
  await expect(notice).toBeVisible();
  const box = await notice.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeLessThanOrEqual(360);
  expect(box!.height).toBeLessThanOrEqual(112);
});

test("desktop pronunciation workspace makes the target phrase the primary panel", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout assertion");
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      plan: "premium",
      premium: true,
      premium_until: "2026-07-12T12:00:00Z",
      voice_limit: 20,
    },
  };
  await page.goto("/app/?view=pronunciation");
  await expect(page.locator(".context-display--pronunciation")).toBeVisible();
  await expect(page.locator(".pronunciation-workbench-v2")).toBeVisible();

  const targetPanel = page.locator(".pronunciation-target-primary-v2");
  const toolsPanel = page.locator(".pronunciation-tools-v2");
  await expect(targetPanel).toBeVisible();
  await expect(toolsPanel).toBeVisible();
  await expect(targetPanel.locator(".audio-wave-button-v2")).toBeVisible();
  await expect(toolsPanel.locator(".file-controls-v2")).toBeVisible();

  const targetBox = await targetPanel.boundingBox();
  const toolsBox = await toolsPanel.boundingBox();
  expect(targetBox).not.toBeNull();
  expect(toolsBox).not.toBeNull();
  expect(Math.abs(targetBox!.width - toolsBox!.width)).toBeLessThanOrEqual(1);
  expect(targetBox!.height).toBeGreaterThan(240);
  expect(toolsBox!.y).toBeGreaterThanOrEqual(targetBox!.y + targetBox!.height - 1);

  await toolsPanel.locator('input[type="file"]').setInputFiles({
    name: "pronunciation.webm",
    mimeType: "audio/webm",
    buffer: Buffer.from("test-audio"),
  });
  await toolsPanel.getByRole("button", { name: /Record and check|Записать|Проверить/ }).click();
  await expect(targetPanel).toBeVisible();
  await expect(page.locator(".pronunciation-result-window-v2 .pronunciation-report-v2")).toContainText("67/100");
  await expect(toolsPanel.locator(".pronunciation-report-v2")).toHaveCount(0);
});

test("regression: desktop sidebar entries stay clickable inside the menu frame", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout assertion");
  await page.goto("/app/?view=pronunciation");
  const sidebar = page.locator(".learning-sidebar");
  await expect(sidebar).toBeVisible();
  const entry = sidebar.locator('[data-view="settings"]');
  await entry.scrollIntoViewIfNeeded();
  const metrics = await entry.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const nav = node.closest(".learning-sidebar")!.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return { left: box.left, right: box.right, frameLeft: nav.left, frameRight: nav.right, height: box.height, hit: Boolean(hit?.closest('[data-view="settings"]')) };
  });
  expect(metrics.left).toBeGreaterThanOrEqual(metrics.frameLeft);
  expect(metrics.right).toBeLessThanOrEqual(metrics.frameRight);
  expect(metrics.height).toBeGreaterThanOrEqual(44);
  expect(metrics.hit).toBe(true);
  await entry.click();
  await expect(page.locator(".context-display--settings")).toBeVisible();
});


test("regression: mobile pronunciation blocks keep vertical order after checking audio", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      plan: "premium",
      premium: true,
      premium_until: "2026-07-12T12:00:00Z",
      voice_limit: 20,
    },
  };
  await page.goto("/app/?view=pronunciation");
  await expect(page.locator(".context-display--pronunciation")).toBeVisible();
  await page.locator(".pronunciation-tools-v2 input[type='file']").setInputFiles({
    name: "pronunciation.webm",
    mimeType: "audio/webm",
    buffer: Buffer.from("pronunciation-test"),
  });
  await page.getByRole("button", { name: /Check|Проверить/ }).click();
  await expect(page.locator(".pronunciation-result-window-v2 .pronunciation-report-v2")).toContainText("67/100");
  const boxes = await page.locator(".pronunciation-dashboard-v2").evaluate((node) => {
    const rect = (element: Element | null) => {
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, width: box.width, height: box.height };
    };
    return {
      target: rect(node.querySelector(".pronunciation-target-primary-v2")),
      tools: rect(node.querySelector(".pronunciation-tools-v2")),
      controls: rect(node.querySelector(".pronunciation-tool-card-v2")),
      report: rect(node.querySelector(".pronunciation-result-window-v2")),
      workbench: rect(node.querySelector(".pronunciation-workbench-v2")),
    };
  });
  expect(boxes.target).not.toBeNull();
  expect(boxes.tools).not.toBeNull();
  expect(boxes.controls).not.toBeNull();
  expect(boxes.report).not.toBeNull();
  expect(boxes.tools!.top).toBeGreaterThanOrEqual(boxes.target!.bottom - 1);
  expect(boxes.report!.top).toBeGreaterThanOrEqual(boxes.controls!.bottom - 1);
  expect(boxes.report!.top).toBeGreaterThanOrEqual(boxes.workbench!.bottom - 1);
});

test("regression: desktop tools selector buttons stay compact", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout assertion");
  await page.goto("/app/?view=tools");
  await expect(page.locator(".context-display--tools")).toBeVisible();
  await expect(page.locator('a[href*="AiRouterRu_bot"]')).toHaveCount(0);
  const toolButtons = page.locator(".tool-switch-v2 .tool-button-v2");
  await expect(toolButtons).toHaveCount(3);
  const buttons = await toolButtons.evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = (node as HTMLElement).getBoundingClientRect();
      return { width: box.width, height: box.height, scrollWidth: (node as HTMLElement).scrollWidth };
    }),
  );
  for (const button of buttons) {
    expect(button.height).toBeLessThanOrEqual(40);
    expect(button.scrollWidth).toBeLessThanOrEqual(button.width + 1);
  }
});

test("restaurant roleplay reveals its hints in order", async ({ page }) => {
  const turns: string[] = [];
  await page.route("**/api/practice", async (route) => {
    turns.push(route.request().postDataJSON().text);
    await route.fulfill({ json: { reply: "What would you like to order?" } });
  });
  await page.goto("/app/?view=roleplay");
  await page.locator(".roleplay-grid-v2 button").first().click();
  await expect(page.locator(".roleplay-dialog-scroll-v2")).toContainText("What would you like to order?");
  const guidance = page.locator(".roleplay-guidance");
  await expect(guidance).toContainText(/Закажите|Order/);
  const hint = guidance.getByRole("button", { name: /Подсказка|Hint/ });
  await hint.click();
  await expect(guidance).toContainText("Could I have");
  await expect(guidance).not.toContainText("Could I have the soup, please?");
  await guidance.getByRole("button", { name: /Показать пример|Show example/ }).click();
  await expect(guidance).toContainText("Could I have the soup, please?");
  const reply = page.locator(".roleplay-view-v2--session textarea");
  await reply.fill("Could I have the menu, please?");
  await reply.press("Enter");
  await expect(guidance.getByRole("status")).toContainText(/Попробуйте заказать|Try ordering/);
  await reply.fill("Could I have the soup, please?");
  await reply.press("Enter");
  await expect(guidance.getByRole("status")).toContainText(/Цель выполнена|Goal reached/);
  expect(turns[0]).not.toContain("Previous exchange");
  expect(turns[0]).toContain("AI role: waiter");
  expect(turns[0]).toContain("Learner role: customer");
  expect(turns[0]).toContain("Opening line: What would you like to order?");
  expect(turns[1]).toContain("Previous exchange");
  expect(turns[1]).toContain("Could I have the menu, please?");
  expect(turns[1]).toContain("What would you like to order?");
  expect(turns[1]).toContain("Learner line: Could I have the soup, please?");
});

test("roleplay scenario cards show concrete roles instead of the generic roleplay label", async ({ page }) => {
  await page.goto("/app/?view=roleplay");
  await expect(page.locator(".context-display--roleplay")).toBeVisible();
  await expect(page.locator(".roleplay-grid-v2 button").nth(0)).toContainText("Ресторан");
  await expect(page.locator(".roleplay-grid-v2 button").nth(1)).toContainText("Рабочий");
  await expect(page.locator(".roleplay-grid-v2 button").nth(2)).toContainText("Путешествие");
  const genericCards = await page.locator(".roleplay-grid-v2 button").evaluateAll((cards) =>
    cards.filter((card) => {
      const parts = Array.from(card.querySelectorAll("strong, span")).map((node) => (node.textContent || "").trim());
      return parts.filter(Boolean).every((part) => part === "Ролевая");
    }).length,
  );
  expect(genericCards).toBe(0);
});

test("desktop roleplay scenario cards stay near the top of the panel", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout assertion");
  await page.goto("/app/?view=roleplay");
  const panel = await page.locator(".context-display--roleplay").boundingBox();
  const firstCard = await page.locator(".roleplay-grid-v2 button").first().boundingBox();
  expect(panel).not.toBeNull();
  expect(firstCard).not.toBeNull();
  const header = await page.locator(".roleplay-view-v2 > .panel-head").boundingBox();
  expect(header).not.toBeNull();
  expect(firstCard!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1);
  expect(firstCard!.y - (header!.y + header!.height)).toBeLessThanOrEqual(32);
});

test("AI Tutor failed start stops loading loop and shows retry", async ({ page }) => {
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      plan: "premium",
      premium: true,
      premium_until: "2026-07-12T12:00:00Z",
      lesson_limit: 50,
      practice_limit: 200,
      voice_limit: 20,
    },
  };
  let tutorStartCalls = 0;
  await page.unroute("**/api/ai-tutor/start");
  await page.route("**/api/ai-tutor/start", (route) => {
    tutorStartCalls += 1;
    return route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: "No tutor lesson available" }),
    });
  });

  await page.route("**/api/ai-tutor/session", route => route.fulfill({ status: 404, json: { error: { code: "tutor_session_unavailable" } } }));
  await page.goto("/app/?view=tutor");
  await page.locator(".tutor-loading-panel").getByRole("button", { name: /Начать урок|Start lesson/i }).click();
  await expect(page.locator(".tutor-loading-panel")).toContainText(/No tutor lesson available|Не удалось/);
  await expect(page.locator(".tutor-loading-panel").getByRole("button", { name: /Retry|Повторить/ })).toBeVisible();
  expect(tutorStartCalls).toBe(1);
});

test("AI Tutor preparation timer survives a page refresh", async ({ page }) => {
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      plan: "premium",
      premium: true,
      premium_until: "2027-07-12T12:00:00Z",
      lesson_limit: 50,
      practice_limit: 200,
      voice_limit: 20,
    },
  };
  for (const path of ["**/api/session", "**/api/settings", "**/api/navigation-layout"]) {
    await page.unroute(path).catch(() => undefined);
    await page.route(path, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(testSessionPayloadOverride) }));
  }
  await page.unroute("**/api/ai-tutor/start");
  await page.route("**/api/ai-tutor/start", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 8000));
    try {
      await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Still preparing" }) });
    } catch {
      // A refresh aborts the previous request; the next request remains pending for this assertion.
    }
  });

  await page.route("**/api/ai-tutor/session", route => route.fulfill({ status: 404, json: { error: { code: "tutor_session_unavailable" } } }));
  await page.goto("/app/?view=tutor");
  await page.locator(".tutor-loading-panel").getByRole("button", { name: /Начать урок|Start lesson/i }).click();
  const elapsed = page.locator('.tutor-loading-panel [role="timer"]');
  await expect(elapsed).toBeVisible();
  await expect(page.locator(".tutor-loading-panel")).toContainText("Урок готовится");
  await page.waitForTimeout(1500);
  await page.reload();
  await page.locator(".tutor-loading-panel").getByRole("button", { name: /Начать урок|Start lesson/i }).click();
  await expect(page.locator(".tutor-loading-panel [role=timer]")).toBeVisible();
  await expect(page.locator(".tutor-loading-panel [role=timer]")).not.toHaveText("Прошло: 00:00");
});

test("microphone icon stays in place when the recording button is hovered", async ({ page, isMobile }) => {
  test.skip(isMobile, "pointer hover");
  await page.goto("/app/?view=practice");
  const button = page.locator(".record-button-v2 .voice-input-shell");
  const icon = button.locator("svg");
  await expect(icon).toBeVisible();
  const before = await button.boundingBox();
  await button.hover();
  await button.evaluate(async (element) => {
    element.getBoundingClientRect();
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
  const after = await button.boundingBox();
  const glyph = await icon.boundingBox();
  expect(after!.y).toBeCloseTo(before!.y, 1);
  expect(glyph!.y).toBeGreaterThan(after!.y);
  expect(glyph!.y + glyph!.height).toBeLessThan(after!.y + after!.height);
});

test("voice recording recovers after microphone permission is denied", async ({ page }) => {
  usePremiumSession();
  await page.addInitScript(() => {
    let calls = 0;
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
      getUserMedia: async () => {
        if (++calls === 1) throw new DOMException("Denied", "NotAllowedError");
        return { getTracks: () => [{ stop() {} }] };
      },
    } });
    Object.defineProperty(window, "MediaRecorder", { configurable: true, value: class {
      state = "inactive";
      start() { this.state = "recording"; }
      stop() { this.state = "inactive"; }
    } });
  });
  await page.goto("/app/?view=practice");
  await page.locator(".voice-input-shell").click();
  await expect(page.locator(".file-error-v2")).toContainText(/Разрешите доступ к микрофону|Allow microphone access/);
  await page.locator(".voice-input-shell").click();
  await expect(page.locator(".record-button-v2.is-recording")).toBeVisible();
  await expect(page.locator(".file-error-v2")).toHaveCount(0);
});

test("voice recording releases the microphone when leaving practice", async ({ page, isMobile }) => {
  usePremiumSession();
  await page.addInitScript(() => {
    (window as any).__stoppedTracks = 0;
    const track = { stop: () => { (window as any).__stoppedTracks += 1; } };
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [track] }) } });
    (window as any).MediaRecorder = class {
      state = "inactive"; onstop: (() => void) | null = null; ondataavailable = null;
      start() { this.state = "recording"; }
      stop() { this.state = "inactive"; this.onstop?.(); }
    };
  });
  await page.goto("/app/?view=practice");
  await page.locator(".voice-input-shell").click();
  await expect(page.locator(".record-button-v2.is-recording")).toBeVisible();
  await page.getByRole("button", { name: /Стоп|Stop recording/ }).press("Enter");
  await expect(page.locator(".file-error-v2")).toContainText(/Аудио не записалось|No audio was captured/);
  await page.locator(".voice-input-shell").click();
  await expect(page.locator(".record-button-v2.is-recording")).toBeVisible();
  await expect(page.locator(".file-error-v2")).toHaveCount(0);
  await page.locator(`${isMobile ? ".mobile-bottom-nav-v2" : ".learning-sidebar"} [data-view="home"]`).click();
  await expect.poll(() => page.evaluate(() => (window as any).__stoppedTracks)).toBe(2);
});

test("voice recording discards a permission reply after hiding and recovers from recorder errors", async ({ page }) => {
  usePremiumSession();
  await page.addInitScript(() => {
    const fixture = { requests: 0, stops: 0, recorders: 0, resolve: () => {}, error: () => {}, hidden: false };
    (window as any).__voiceRace = fixture;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => fixture.hidden ? "hidden" : "visible" });
    const stream = { getTracks: () => [{ stop: () => { fixture.stops++; } }] };
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
      getUserMedia: () => ++fixture.requests === 1
        ? new Promise(resolve => { fixture.resolve = () => resolve(stream); })
        : Promise.resolve(stream),
    } });
    (window as any).MediaRecorder = class {
      state = "inactive";
      onerror: (() => void) | null = null;
      constructor() { fixture.recorders++; fixture.error = () => this.onerror?.(); }
      start() { this.state = "recording"; }
      stop() { this.state = "inactive"; }
    };
  });
  await page.goto("/app/?view=practice");
  const mic = page.locator(".chat-workspace--practice .voice-input-shell");
  await mic.click();
  await expect.poll(() => page.evaluate(() => (window as any).__voiceRace.requests)).toBe(1);
  await page.evaluate(() => {
    const fixture = (window as any).__voiceRace;
    fixture.hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    fixture.hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    fixture.resolve();
  });
  await expect.poll(() => page.evaluate(() => (window as any).__voiceRace.stops)).toBe(1);
  expect(await page.evaluate(() => (window as any).__voiceRace.recorders)).toBe(0);
  await mic.click();
  await expect(page.locator(".record-button-v2.is-recording")).toBeVisible();
  await page.evaluate(() => (window as any).__voiceRace.error());
  await expect(page.locator(".file-error-v2")).toContainText(/Микрофон недоступен|Microphone is unavailable/);
  await expect(page.locator(".record-button-v2.is-recording")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).__voiceRace.stops)).toBe(2);
  await expect(page.locator(".voice-draft-v2")).toHaveCount(0);
  await mic.click();
  await expect(page.locator(".record-button-v2.is-recording")).toBeVisible();
});

test("practice voice draft previews locally and can be removed without losing the text", async ({ page }) => {
  usePremiumSession();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
      getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }),
    } });
    (window as any).MediaRecorder = class {
      state = "inactive";
      mimeType = "audio/wav";
      onstop: (() => void) | null = null;
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        const bytes = new ArrayBuffer(46);
        const wav = new DataView(bytes);
        const text = (offset: number, value: string) => Array.from(value).forEach((letter, i) => wav.setUint8(offset + i, letter.charCodeAt(0)));
        text(0, "RIFF"); wav.setUint32(4, 38, true); text(8, "WAVEfmt ");
        wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
        wav.setUint32(24, 16000, true); wav.setUint32(28, 32000, true);
        wav.setUint16(32, 2, true); wav.setUint16(34, 16, true);
        text(36, "data"); wav.setUint32(40, 2, true); wav.setInt16(44, 350, true);
        this.ondataavailable?.({ data: new Blob([bytes], { type: this.mimeType }) });
        this.onstop?.();
      }
    };
  });
  let submissions = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && /\/api\/(?:practice|lesson\/answer)(?:\/|\?|$)/.test(request.url())) submissions++;
  });
  await page.goto("/app/?view=practice");
  const practice = page.locator(".chat-workspace--practice");
  const textarea = practice.locator(".composer-textarea-shell-v2 textarea");
  await textarea.fill("Keep this typed draft");
  const microphone = practice.locator(".voice-input-shell");
  await microphone.click();
  await expect(practice.locator(".record-button-v2.is-recording")).toBeVisible();
  await microphone.click();
  const preview = practice.locator(".voice-draft-v2 audio");
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute("src", /^blob:/);
  await expect(textarea).toHaveValue("Keep this typed draft");
  await practice.locator(".voice-draft-v2 button").click();
  await expect(preview).toHaveCount(0);
  await expect(textarea).toHaveValue("Keep this typed draft");
  expect(submissions).toBe(0);
});

test("practice does not request microphone access when the known voice quota is exhausted", async ({ page }) => {
  usePremiumSession({ voice_limit: 1, voice_today: 1 });
  await page.addInitScript(() => {
    (window as any).__voicePermissionRequests = 0;
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
      getUserMedia: async () => {
        (window as any).__voicePermissionRequests++;
        return { getTracks: () => [{ stop() {} }] };
      },
    } });
  });
  await page.goto("/app/?view=practice");
  const mic = page.locator(".chat-workspace--practice .voice-input-shell");
  await expect(mic).toBeDisabled();
  expect(await page.evaluate(() => (window as any).__voicePermissionRequests)).toBe(0);
});

test("PWA controller updates preserve an unsent practice answer", async ({ page }) => {
  await page.addInitScript(() => {
    const worker = Object.assign(new EventTarget(), {
      controller: {},
      getRegistrations: async () => [],
      register: async () => { throw new Error("test worker registration disabled"); },
    });
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: worker });
  });
  await page.goto("/app/?view=practice");
  const input = page.locator(".chat-workspace--practice .composer-textarea-shell-v2 textarea");
  await input.fill("Do not lose this answer");
  let navigated = false;
  page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) navigated = true; });
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event("controllerchange")));
  await page.waitForTimeout(300);
  expect(navigated).toBe(false);
  await expect(input).toHaveValue("Do not lose this answer");
});

test("learning topic controls have copy for all interface languages", () => {
  expect(Object.keys(learningTopicCopy)).toEqual([...appLocaleCodes]);
  for (const locale of appLocaleCodes) {
    expect(learningTopicCopy[locale]).toHaveLength(4);
    expect(learningTopicCopy[locale].every((label) => label.trim())).toBe(true);
  }
});

test("top controls save a preset and custom learning topic", async ({ page, isMobile }) => {
  await useInterfaceLanguage(page, "ru");
  const writes: string[] = [];
  await page.route("**/api/settings", async (route) => {
    const body = route.request().postDataJSON();
    expect(Object.keys(body)).toEqual(["learning_focus"]);
    writes.push(body.learning_focus);
    await route.fulfill({ json: { ...sessionPayload, user: { ...sessionPayload.user, learning_focus: body.learning_focus } } });
  });
  await page.goto("/app/?view=home");
  const controls = page.locator(isMobile ? ".mobile-quick-controls-v2" : ".v2-topbar__actions");
  const trigger = controls.getByRole("button", { name: "Тема обучения" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Тема обучения" });
  await dialog.getByRole("button", { name: /Ресторан/ }).click();
  await dialog.getByRole("button", { name: "Сохранить" }).click();
  await expect(dialog).toBeHidden();
  await trigger.click();
  await expect(dialog.getByRole("textbox")).toHaveValue(writes[0]);
  await dialog.getByRole("textbox").fill("Поездка на поезде");
  await dialog.getByRole("button", { name: "Сохранить" }).click();
  await expect(dialog).toBeHidden();
  expect(writes[0]).toMatch(/Ресторан/);
  expect(writes[1]).toBe("Поездка на поезде");
});

test("learning topic stays accessible in the AI Tutor header in Arabic", async ({ page, isMobile }) => {
  await useInterfaceLanguage(page, "ar");
  if (isMobile) await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/app/?view=tutor");
  const controls = page.locator(isMobile ? ".mobile-quick-controls-v2" : ".v2-topbar__actions");
  await controls.getByRole("button", { name: learningTopicCopy.ar[0] }).click();
  const dialog = page.getByRole("dialog", { name: learningTopicCopy.ar[0] });
  await expect(dialog).toHaveAttribute("dir", "rtl");
  await expect(dialog.getByRole("button", { name: /مطعم/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: learningTopicCopy.ar[1] })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

for (const theme of ["light", "dark"] as const) {
  test(`Games artwork matches the ${theme} theme`, async ({ page, isMobile }, testInfo) => {
    await page.unroute("**/app/assets/**");
    await page.addInitScript((value) => localStorage.setItem("poliglot-theme", value), theme);
    await page.goto("/app/?view=games");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.locator(".learning-games__art")).toHaveCSS("background-image", new RegExp(`icon-games-${theme}\\.png`));
    if (isMobile) await page.locator('.learning-bottom-nav [data-view="more"]').click();
    const art = page.locator(`${isMobile ? ".learning-catalog" : ".learning-sidebar"} [data-view="games"] .learning-nav-art`);
    await expect(art).toHaveCSS("background-image", new RegExp(`icon-games-${theme}\\.png`));
    const loaded = await art.evaluate(async (node) => {
      const url = getComputedStyle(node).backgroundImage.slice(5, -2);
      const image = new Image();
      image.src = url;
      await image.decode();
      return image.naturalWidth;
    });
    expect(loaded).toBeGreaterThan(500);
    await page.screenshot({ path: testInfo.outputPath(`games-${theme}.png`), animations: "disabled" });
  });
}

test("Games opens from Today and plays context, pairs and spelling", async ({ page }, testInfo) => {
  const gameRequests: Record<string, unknown>[] = [];
  await page.route("**/api/games/context", (route) => {
    const body = route.request().postDataJSON();
    gameRequests.push(body);
    if (body.complete_only) return route.fulfill({ json: { completed: true } });
    return route.fulfill({ json: { lesson_id: "travel-round", questions: [
    { context: "Для поездки нужен ___.", options: ["ticket", "hotel", "train"], correct_index: 0, explanation: "Ticket означает билет." },
    { context: "Место посадки — ___.", options: ["train", "platform", "ticket"], correct_index: 1, explanation: "Platform означает платформу." },
    { context: "Со станции уходит ___.", options: ["platform", "ticket", "train"], correct_index: 2, explanation: "Train означает поезд." },
  ] } });
  });
  await page.route("**/api/vocabulary?*", (route) => route.fulfill({ json: { items: [
    { id: "cat", word: "cat", translation: "кот" },
    { id: "dog", word: "dog", translation: "пёс" },
  ] } }));
  await page.goto("/app/?view=home");
  await page.locator(".home-study-goals").getByRole("button", { name: "Игры" }).click();
  const games = page.locator(".learning-games");
  await expect(games).toBeVisible();
  await games.getByRole("button", { name: "Поездка" }).click();
  await expect(games.locator(".learning-games__choices button")).toHaveCount(3);
  await page.screenshot({ path: testInfo.outputPath("context-game.png"), animations: "disabled" });
  await games.getByRole("button", { name: "hotel" }).click();
  await expect(games.getByRole("status")).toContainText("Правильный вариант: ticket");
  await games.getByRole("button", { name: "Дальше" }).click();
  await expect(games.locator(".learning-games__question")).toContainText("2 / 3");
  await games.getByRole("button", { name: "platform", exact: true }).click();
  await games.getByRole("button", { name: "Дальше" }).click();
  await games.getByRole("button", { name: "train", exact: true }).click();
  await games.getByRole("button", { name: "Дальше" }).click();
  await expect(games.getByRole("button", { name: "Следующая игра" })).toBeVisible();
  expect(gameRequests[1]).toMatchObject({ preset: "travel", completed_id: "travel-round", complete_only: true });
  await games.getByRole("button", { name: "Следующая игра" }).click();
  await expect(games.locator(".learning-games__question")).toContainText("1 / 3");
  expect(gameRequests).toHaveLength(3);
  await games.getByRole("button", { name: /Пары/ }).click();
  await games.getByRole("button", { name: "Начать игру" }).click();
  await games.getByRole("button", { name: "cat", exact: true }).click();
  await games.getByRole("button", { name: "кот", exact: true }).click();
  await expect(games.locator(".learning-games__connections path")).toHaveCount(1);
  await games.getByRole("button", { name: "dog", exact: true }).click();
  await games.getByRole("button", { name: "пёс", exact: true }).click();
  await expect(games.getByText("Раунд пройден")).toBeVisible();
  await games.getByRole("button", { name: /Собери слово/ }).click();
  await games.getByRole("button", { name: "Начать игру" }).click();
  const word = (await games.locator(".learning-games__board > strong").innerText()).includes("кот") ? "cat" : "dog";
  for (const letter of word) await games.getByRole("button", { name: letter, exact: true }).click();
  await expect(games.locator(".learning-games__puzzle")).toHaveText(word);
  await games.getByRole("button", { name: "Дальше" }).click();
  await expect(games.locator(".learning-games__board > strong")).toContainText("2 / 2");
  await openSection(page, "home");
  const gamesMenu = page.locator('.learning-sidebar:visible button[data-view="games"]');
  if (await gamesMenu.count()) await expect(gamesMenu.locator(".learning-nav-art")).toHaveCSS("background-image", /icon-games-light\.png/);
  await openSection(page, "games");
  await expect(games).toBeVisible();
});

test("AI Tutor story vocabulary saves a phrase to notes", async ({ page }) => {
  usePremiumSession();
  await page.goto("/app/?view=tutor");
  const word = page.locator(".tutor-review-list").getByRole("button", { name: /wake up/ });
  const request = page.waitForRequest((item) => item.url().endsWith("/api/phrasebook") && item.method() === "POST");
  await word.click();
  expect((await request).postDataJSON()).toMatchObject({ phrase: expect.stringContaining("wake up"), source: "lesson" });
  await expect(word).toBeDisabled();
});

test("AI Tutor introduces the lesson goal and marked learning route", async ({ page }, testInfo) => {
  usePremiumSession();
  await useInterfaceLanguage(page, "ru");
  await page.goto("/app/?view=tutor");
  const route = page.locator(".tutor-lesson-route");
  await expect(route.getByRole("listitem")).toHaveCount(5);
  await expect(route.locator("[aria-current=step]")).toContainText("Контекст");
  await expect(page.locator(".tutor-hero")).toContainText("Цель урока");
  await page.screenshot({ path: testInfo.outputPath("lesson-context.png"), animations: "disabled" });
  await page.locator(".tutor-context-v2 .tutor-composer-v2 button").last().click();
  await expect(route.locator("[aria-current=step]")).toContainText("Понимание");
});

test("AI Tutor shows a language model on demand and live writing criteria", async ({ page }) => {
  usePremiumSession();
  await useInterfaceLanguage(page, "ru");
  await page.route("**/api/ai-tutor/session", (route) => route.fulfill({ json: {
    session: { id: "lesson-test", current_stage: "production" },
    next_step: {
      stage: "production", kind: "free_text", instruction: "Опишите своё утро.",
      lesson: {
        theme: "Утро", lesson_goal: "Описать утренние привычки",
        grammar_focus: { name: "Present Simple", short_explanation_interface: "Используйте форму настоящего времени.", model_sentence_target: "I walk to work." },
        production_task: { required_word_count: 4 },
      },
    },
  } }));
  await page.goto("/app/?view=tutor");
  const reference = page.locator(".tutor-lesson-reference");
  await expect(reference.getByText("I walk to work.")).toBeHidden();
  await reference.locator("summary").click();
  await expect(reference.getByText("I walk to work.")).toBeVisible();
  const criteria = page.getByRole("complementary", { name: "Критерии ответа" });
  await expect(criteria).toContainText("4+");
  const form = page.locator(".tutor-context-v2 form.tutor-composer-v2");
  await form.locator("textarea").fill("I wake up early.");
  await expect(criteria).toContainText("1/2");
  await expect(form.locator('button[type="submit"]')).toBeDisabled();
  await form.locator("textarea").fill("I wake up early. I walk to work.");
  await expect(criteria).toContainText("2/2");
  await expect(form.locator('button[type="submit"]')).toBeEnabled();
});

function savedTutorFixture(id = "persisted-tutor-id") {
  return {
    session: { ID: id, Status: "active", CurrentStage: "retell" },
    current_stage: "retell",
    feedback_stage: "retell",
    feedback: { ok: false, message: "Mention the shop from the saved lesson." },
    next_step: { stage: "retell", kind: "free_text", title: "Recall the saved lesson", lesson: {
      title: "Saved Market Visit", theme: "Saved Market Visit", story: { text_target: "Mia visits the market." },
    } },
  };
}

test("tutor recovery restores the saved stage and feedback without starting or grading", async ({ page }) => {
  usePremiumSession();
  let discovery = 0;
  let mutations = 0;
  await page.route("**/api/ai-tutor/session", route => {
    expect(route.request().method()).toBe("GET");
    expect(new URL(route.request().url()).search).toBe("");
    discovery++;
    return route.fulfill({ json: savedTutorFixture() });
  });
  page.on("request", request => {
    if (request.method() === "POST" && /\/api\/ai-tutor\/(start|answer)$/.test(request.url())) mutations++;
  });
  await page.goto("/app/?view=tutor");
  await expect(page.locator(".tutor-hero")).toContainText("Saved Market Visit");
  await expect(page.locator(".tutor-context-v2")).toContainText("Mention the shop from the saved lesson.");
  await page.locator(".tutor-context-v2 textarea").fill("My unfinished details");
  await page.reload();
  await expect(page.locator(".tutor-context-v2 textarea")).toHaveValue("My unfinished details");
  expect(discovery).toBe(2);
  expect(mutations).toBe(0);
});

for (const result of ["missing", "completed"] as const) {
  test(`tutor recovery ${result} stays idle until an explicit new lesson`, async ({ page }) => {
    usePremiumSession();
    let starts = 0;
    page.on("request", request => { if (request.url().endsWith("/api/ai-tutor/start")) starts++; });
    await page.route("**/api/ai-tutor/session", route => result === "missing"
      ? route.fulfill({ status: 404, json: { error: { code: "tutor_session_unavailable", message: "No compatible active lesson" } } })
      : route.fulfill({ json: { ...savedTutorFixture(), session: { ID: "closed-id", Status: "complete" }, next_step: { stage: "complete" }, reward_xp: 120 } }));
    await page.goto("/app/?view=tutor");
    await expect(page.locator(".tutor-loading-panel")).toContainText(/Нет активного урока|No active lesson/);
    await expect(page.locator(".tutor-session-v2")).toHaveCount(0);
    expect(starts).toBe(0);
    await page.locator(".tutor-loading-panel").getByRole("button", { name: /Начать урок|Start lesson/i }).click();
    await expect(page.locator(".tutor-session-v2")).toBeVisible();
    expect(starts).toBe(1);
  });
}

test("tutor recovery retries transport failure with GET and never creates a lesson", async ({ page }) => {
  usePremiumSession();
  let queries = 0;
  let starts = 0;
  page.on("request", request => { if (request.url().endsWith("/api/ai-tutor/start")) starts++; });
  await page.route("**/api/ai-tutor/session", route => ++queries === 1
    ? route.fulfill({ status: 503, json: { error: { code: "tutor_session_unavailable", message: "Try again later" } } })
    : route.fulfill({ json: savedTutorFixture() }));
  await page.goto("/app/?view=tutor");
  const pending = page.locator(".tutor-loading-panel");
  await expect(pending).toContainText(/Не удалось восстановить|Could not restore/);
  expect(starts).toBe(0);
  await pending.getByRole("button", { name: /Повторить|Retry/ }).click();
  await expect(page.locator(".tutor-hero")).toContainText("Saved Market Visit");
  expect(queries).toBe(2);
  expect(starts).toBe(0);
});

test("tutor recovery drops the first account response after browser authentication changes", async ({ page }) => {
  usePremiumSession();
  let reads = 0;
  let starts = 0;
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  page.on("request", request => { if (request.url().endsWith("/api/ai-tutor/start")) starts++; });
  await page.route("**/api/ai-tutor/session", async route => {
    if (++reads === 1) {
      await held;
      const old = savedTutorFixture("previous-owner-id");
      old.next_step.lesson.theme = "Previous owner private lesson";
      old.feedback.message = "Previous owner private feedback";
      await route.fulfill({ json: old }).catch(() => undefined);
    } else {
      await route.fulfill({ json: savedTutorFixture("current-owner-id") });
    }
  });
  try {
    await page.goto("/app/?view=tutor");
    await expect.poll(() => reads).toBe(1);
    const premium = testSessionPayloadOverride!;
    testSessionPayloadOverride = { ...premium, account: { ...premium.account, login: "synthetic-second-learner" },
      user: { ...premium.user, telegram_account: { id: 777000001, name: "Synthetic learner" } } };
    await page.evaluate(() => {
      const key = "neriva-auth-change-v1";
      localStorage.setItem(key, "synthetic-new-profile");
      window.dispatchEvent(new StorageEvent("storage", { key }));
    });
    await expect(page.locator(".tutor-hero")).toContainText("Saved Market Visit");
    release();
    await expect(page.locator(".tutor-workspace")).not.toContainText("Previous owner private");
    expect(reads).toBe(2);
    expect(starts).toBe(0);
  } finally { release(); }
});

test("tutor recovery rejects unexpected authorization and route errors without using POST", async ({ page }) => {
  usePremiumSession();
  let status = 401;
  let starts = 0;
  page.on("request", request => { if (request.url().endsWith("/api/ai-tutor/start")) starts++; });
  await page.route("**/api/ai-tutor/session", route => route.fulfill({ status, json: { error: "Synthetic unexpected response" } }));
  for (const failure of [401, 402, 404]) {
    status = failure;
    await page.goto("/app/?view=tutor");
    await expect(page.locator(".tutor-loading-panel")).toContainText(/Не удалось восстановить|Could not restore/);
    await expect(page.locator(".tutor-loading-panel").getByRole("button", { name: /Начать урок|Start lesson/i })).toHaveCount(0);
  }
  expect(starts).toBe(0);
});

test("tutor recovery rejects blank stage or kind in a malformed saved lesson", async ({ page }) => {
  usePremiumSession();
  let column: "stage" | "kind" = "stage";
  let starts = 0;
  page.on("request", request => { if (request.url().endsWith("/api/ai-tutor/start")) starts++; });
  await page.route("**/api/ai-tutor/session", route => {
    const saved = savedTutorFixture();
    saved.next_step[column] = "   ";
    return route.fulfill({ json: saved });
  });
  for (const invalid of ["stage", "kind"] as const) {
    column = invalid;
    await page.goto("/app/?view=tutor");
    await expect(page.locator(".tutor-loading-panel")).toContainText(/Не удалось восстановить|Could not restore/);
    await expect(page.locator(".tutor-session-v2")).toHaveCount(0);
  }
  expect(starts).toBe(0);
});

test("tutor next session never inherits the same story draft", async ({ page }) => {
  usePremiumSession();
  let id = "session-a-synthetic";
  const story = "Synthetic story marker shared between lessons.";
  await page.route("**/api/ai-tutor/session", route => route.fulfill({ json: {
    session: { ID: id, CurrentStage: "retell" },
    next_step: { stage: "retell", kind: "free_text", title: "Retell the story", lesson: {
      title: "Same Story", story: { text_target: story },
    } },
  } }));
  await page.goto("/app/?view=tutor");
  const input = page.locator(".tutor-context-v2 textarea");
  await input.fill("My private unfinished answer");
  await page.reload();
  await expect(input).toHaveValue("My private unfinished answer");
  id = "session-b-synthetic";
  await page.reload();
  await expect(input).toHaveValue("");
  const draftKeys = await page.evaluate(() => Object.keys(sessionStorage).filter(key => key.includes("tutor-draft")));
  expect(draftKeys.length).toBeGreaterThan(0);
  expect(draftKeys.some(key => key.includes(story))).toBe(false);
  await input.fill("Second private draft");
  const restarted = page.waitForResponse(response => response.url().includes("/api/ai-tutor/session"));
  await page.evaluate(() => {
    const key = "neriva-auth-change-v1";
    localStorage.setItem(key, "synthetic-new-auth-generation");
    window.dispatchEvent(new StorageEvent("storage", { key }));
  });
  await restarted;
  await expect(input).toHaveValue("");
  expect(await page.evaluate(() => Object.keys(sessionStorage).some(key => key.includes("tutor-draft")))).toBe(false);
});

test("tutor draft survives reload and answer carries its stage", async ({ page }) => {
  usePremiumSession();
  await useInterfaceLanguage(page, "ru");
  await page.goto("/app/?view=tutor");
  await page.locator(".tutor-context-v2 .tutor-composer-v2 button").last().click();
  const input = page.locator(".tutor-context-v2 textarea");
  await input.fill("My unfinished answer");
  // Resume the persisted server step directly, without posting the introduction again.
  await page.reload();
  await expect(page.locator(".tutor-context-v2 textarea")).toHaveValue("My unfinished answer");
  const request = page.waitForRequest((req) => req.url().includes("/api/ai-tutor/answer"));
  await page.locator(".tutor-context-v2 .tutor-composer-v2 button").last().click();
  expect((await request).postDataJSON().stage).toBe("retell");
});

test("learn words shows varied wrong answer options across rounds", async ({ page }) => {
  await page.goto("/app/?view=words");
  await expect(page.locator(".context-display--words")).toBeVisible();
  await expect(page.locator(".choice-grid-v2 button")).toHaveCount(4);
  const firstOptions = await page.locator(".choice-grid-v2 button").allInnerTexts();
  const firstCorrect = firstOptions.includes("apple") ? "apple" : "train";
  await page.locator(".choice-grid-v2 button", { hasText: firstCorrect }).click();
  await expect(page.locator(".trainer-result-v2")).toBeVisible();
  const resultBox = await page.locator(".trainer-result-v2").boundingBox();
  const headingBox = await page.locator(".trainer-display h2").boundingBox();
  expect(resultBox).not.toBeNull();
  expect(headingBox).not.toBeNull();
  expect(resultBox!.y).toBeGreaterThanOrEqual(headingBox!.y + headingBox!.height - 2);
  expect(resultBox!.y).toBeLessThan(headingBox!.y + headingBox!.height + 24);
  await page.locator(".trainer-result-v2 > button").click();
  await expect(page.locator(".context-display--words")).toBeVisible();
  await expect(page.locator(".choice-grid-v2 button")).toHaveCount(4);
  const secondOptions = await page.locator(".choice-grid-v2 button").allInnerTexts();
  const firstWrong = firstOptions.filter((text) => !["apple", "train"].includes(text)).sort();
  const secondWrong = secondOptions.filter((text) => !["apple", "train"].includes(text)).sort();
  expect(firstWrong).not.toEqual(secondWrong);
});

test("learn words result shows target word and saves word pair to notes", async ({ page, isMobile }) => {
  let savedItem: Record<string, unknown> | null = null;
  await page.route("**/api/phrasebook**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      savedItem = request.postDataJSON();
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, items: [savedItem, ...phrasebookSeed] }) });
      return;
    }
    await route.fallback();
  });

  await page.goto("/app/?view=words");
  await expect(page.locator(".context-display--words")).toBeVisible();
  await expect(page.locator(".choice-grid-v2 button")).toHaveCount(4);
  const options = await page.locator(".choice-grid-v2 button").allInnerTexts();
  const targetWord = options.includes("apple") ? "apple" : "train";
  const targetTranslation = targetWord === "apple" ? "\u044f\u0431\u043b\u043e\u043a\u043e" : "\u043f\u043e\u0435\u0437\u0434";
  await page.locator(".choice-grid-v2 button", { hasText: targetWord }).click();

  const result = page.locator(".trainer-result-v2");
  await expect(result).toBeVisible();
  await expect(result.locator(".trainer-correct-word-v2")).toContainText(targetWord);
  await expect(result).toContainText(targetTranslation);
  await expect(result).toContainText(targetWord === "apple" ? "\u042f \u043a\u0443\u043f\u0438\u043b \u044f\u0431\u043b\u043e\u043a\u043e." : "\u042f \u0443\u0441\u043f\u0435\u043b \u043d\u0430 \u043f\u043e\u0435\u0437\u0434.");
  await expect(result.locator(".record-details-v2")).toHaveCount(0);

  const nextButton = result.getByRole("button", { name: new RegExp(ru("next_word", "Next")) });
  const saveChips = result.locator(".trainer-word-save-v2 .phrase-quick-save-v2__chips button");
  const saveChip = saveChips.filter({ hasText: targetWord }).first();
  const exampleChip = saveChips.filter({ hasText: targetWord === "apple" ? "I bought an apple." : "I caught the train." }).first();
  await expect(nextButton).toBeVisible();
  await expect(saveChips).toHaveCount(2);
  await expect(saveChip).toContainText(targetWord);
  await expect(saveChip).not.toContainText(targetTranslation);
  await expect(exampleChip).toBeVisible();
  await expect(exampleChip).not.toContainText(targetTranslation);

  const nextBox = await nextButton.boundingBox();
  const saveBox = await saveChip.boundingBox();
  expect(nextBox).not.toBeNull();
  expect(saveBox).not.toBeNull();
  expect(saveBox!.y).toBeGreaterThan(nextBox!.y);
  if (isMobile) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const resultBox = await result.boundingBox();
    const navBox = await page.locator(".mobile-bottom-nav-v2").boundingBox();
    expect(resultBox).not.toBeNull();
    expect(navBox).not.toBeNull();
    expect(resultBox!.y + resultBox!.height).toBeLessThanOrEqual(navBox!.y - 4);
  }

  await saveChip.click();
  await expect.poll(() => String(savedItem?.phrase || "")).toContain(targetWord);
  expect(String(savedItem?.translation || savedItem?.note || "")).toContain(targetTranslation);
});

test("mobile learn words result wraps long corrected answer inside the interface", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  const longWord = "extraordinarily-long-corrected-learning-word-that-must-wrap-inside-mobile";
  await page.unroute("**/api/words/next").catch(() => undefined);
  await page.unroute("**/api/words/answer").catch(() => undefined);
  await page.route("**/api/words/next", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        empty: false,
        prompt: "\u043e\u0447\u0435\u043d\u044c \u0434\u043b\u0438\u043d\u043d\u043e\u0435 \u0441\u043b\u043e\u0432\u043e",
        context: "Pick the target-language word.",
        options: [
          { id: "en:long", text: longWord },
          { id: "en:short1", text: "short" },
          { id: "en:short2", text: "near" },
          { id: "en:short3", text: "plain" },
        ],
        correct_answer_id: "en:long",
        instruction: "Choose answer",
        word_id: "en:long",
        word: longWord,
      }),
    }),
  );
  await page.route("**/api/words/answer", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        correct: true,
        learned: true,
        word_id: "en:long",
        word: longWord,
        translation: "\u043e\u0447\u0435\u043d\u044c-\u0434\u043b\u0438\u043d\u043d\u044b\u0439-\u043f\u0435\u0440\u0435\u0432\u043e\u0434-\u043a\u043e\u0442\u043e\u0440\u044b\u0439-\u0442\u043e\u0436\u0435-\u0434\u043e\u043b\u0436\u0435\u043d-\u043f\u0435\u0440\u0435\u043d\u043e\u0441\u0438\u0442\u044c\u0441\u044f-\u0432\u043d\u0443\u0442\u0440\u0438-\u043c\u043e\u0431\u0438\u043b\u044c\u043d\u043e\u0433\u043e-\u0438\u043d\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430",
        example: "This extraordinarily-long-corrected-learning-word-that-must-wrap-inside-mobile appears in a sentence.",
        example_translation: "\u042d\u0442\u043e\u0442 \u043e\u0447\u0435\u043d\u044c \u0434\u043b\u0438\u043d\u043d\u044b\u0439 \u0438\u0441\u043f\u0440\u0430\u0432\u043b\u0435\u043d\u043d\u044b\u0439 \u0432\u0430\u0440\u0438\u0430\u043d\u0442 \u043f\u0435\u0440\u0435\u043d\u043e\u0441\u0438\u0442\u0441\u044f \u0432\u043d\u0443\u0442\u0440\u0438 \u043c\u043e\u0431\u0438\u043b\u044c\u043d\u043e\u0433\u043e \u0438\u043d\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430.",
        xp: 15,
        user: sessionPayload.user,
      }),
    }),
  );

  await page.goto("/app/?view=words");
  await page.locator(".choice-grid-v2 button", { hasText: longWord }).click();
  const result = page.locator(".trainer-result-v2");
  await expect(result).toBeVisible();
  await expect(result.locator(".record-details-v2")).toHaveCount(0);
  await expect(result).toContainText("\u042d\u0442\u043e\u0442 \u043e\u0447\u0435\u043d\u044c \u0434\u043b\u0438\u043d\u043d\u044b\u0439 \u0438\u0441\u043f\u0440\u0430\u0432\u043b\u0435\u043d\u043d\u044b\u0439 \u0432\u0430\u0440\u0438\u0430\u043d\u0442");
  const metrics = await result.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const children = Array.from(node.querySelectorAll("p, span, button")) as HTMLElement[];
    return {
      pageOverflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      resultOverflowX: Math.max(0, node.scrollWidth - node.clientWidth),
      resultRight: rect.right,
      viewportWidth: window.innerWidth,
      childOverflow: children.some((child) => child.getBoundingClientRect().right > window.innerWidth + 1),
    };
  });
  expect(metrics.pageOverflowX).toBe(0);
  expect(metrics.resultOverflowX).toBe(0);
  expect(metrics.resultRight).toBeLessThanOrEqual(metrics.viewportWidth + 1);
  expect(metrics.childOverflow).toBe(false);
});

test("word review wrong answer does not leave a red selected option", async ({ page }) => {
  await page.goto("/app/?view=word-game");
  await expect(page.locator(".context-display--word-game")).toBeVisible();
  await expect(page.locator(".choice-grid-v2 button")).toHaveCount(4);
  await page.locator(".choice-grid-v2 button", { hasText: "station" }).click();
  await expect(page.locator(".trainer-result-v2")).toBeVisible();
  await expect(page.locator(".trainer-result-v2")).toContainText(/Try again|Попробуйте|Try/);
  await expect(page.locator(".choice-grid-v2 button.is-wrong")).toHaveCount(0);
});

test("spelling result shows the correct target-language word", async ({ page }) => {
  await page.goto("/app/?view=spelling");
  await expect(page.locator(".context-display--spelling")).toBeVisible();
  await page.locator(".trainer-display input").fill("clear");
  await page.locator(".trainer-display button", { hasText: ru("check", "Check") }).click();
  await expect(page.locator(".trainer-correct-word-v2")).toContainText("clear");
  await expect(page.locator(".trainer-result-v2")).toContainText("The singer has a clear voice.");
});

test("spelling wrong attempt does not reveal the correct answer", async ({ page }) => {
  await page.goto("/app/?view=spelling");
  await expect(page.locator(".context-display--spelling")).toBeVisible();
  await page.locator(".trainer-display input").fill("cler");
  await page.locator(".trainer-display button", { hasText: ru("check", "Check") }).click();
  const result = page.locator(".trainer-result-v2");
  await expect(result).toBeVisible();
  await expect(result.locator(".trainer-correct-word-v2")).toHaveCount(0);
  await expect(result).not.toContainText("clear");
  await expect(result).not.toContainText("The singer has a clear voice.");
});

test("mobile spelling result stays readable above bottom menu", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=spelling");
  await expect(page.locator(".context-display--spelling")).toBeVisible();
  await page.locator(".trainer-display input").fill("clear");
  await page.locator(".trainer-display button", { hasText: ru("check", "Check") }).click();
  await expect(page.locator(".trainer-correct-word-v2")).toContainText("clear");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const resultBox = await page.locator(".trainer-result-v2").boundingBox();
  const navBox = await page.locator(".mobile-bottom-nav-v2").boundingBox();
  expect(resultBox).not.toBeNull();
  expect(navBox).not.toBeNull();
  expect(resultBox!.y + resultBox!.height).toBeLessThanOrEqual(navBox!.y - 4);
});

test("mobile header controls and five-button navigation open a searchable inline catalog", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=home");
  await expect(page.locator(".v2-topbar")).toBeHidden();
  await expect(page.locator(".learning-sidebar")).toHaveCount(0);
  for (const selector of [".mobile-report-button-v2", ".mobile-language-select-v2", ".mobile-theme-toggle-v2", ".logout-button-v2"]) {
    await expect(page.locator(`.mobile-quick-controls-v2 ${selector}`)).toBeVisible();
  }
  const quick = await page.locator(".mobile-quick-controls-v2").boundingBox();
  const content = await page.locator(".context-display").boundingBox();
  expect(quick).not.toBeNull();
  expect(content).not.toBeNull();
  expect(quick!.y + quick!.height).toBeLessThanOrEqual(content!.y + 1);
  const bottom = page.locator(".learning-bottom-nav");
  await expect(bottom.locator("button")).toHaveCount(5);
  const buttons = await bottom.locator("button").evaluateAll((nodes) => nodes.map((node) => {
    const box = node.getBoundingClientRect();
    return { width: box.width, height: box.height, right: box.right };
  }));
  for (const box of buttons) {
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.right).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  }
  const beforeLayout = await page.evaluate(() => localStorage.getItem("poliglot-mobile-nav-rail-v2:demor22"));
  await bottom.locator('[data-view="more"]').click();
  await expect(page.locator(".learning-catalog")).toBeVisible();
  await expect(page.locator(".context-display")).toBeHidden();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  for (const view of ["pronunciation", "phrasebook", "offline"]) {
    const background = await page.locator(`.learning-catalog [data-view="${view}"] .learning-nav-art`).evaluate((node) => getComputedStyle(node).backgroundImage);
    expect(background).toContain(`icon-${view}-light.png?v=flux2-20260526-pronunciation-phrases-offline-roleplay`);
  }
  const search = page.locator('.learning-catalog input[type="search"]');
  await search.fill("zzzz-no-section");
  await expect(page.locator(".learning-catalog__items button")).toHaveCount(0);
  await expect(page.locator(".learning-catalog__empty")).toBeVisible();
  await search.fill("Настройки");
  await expect(page.locator('.learning-catalog [data-view="settings"]')).toBeVisible();
  await page.locator('.learning-catalog [data-view="settings"]').click();
  await expect(page.locator(".context-display--settings")).toBeVisible();
  await expect(page.locator(".learning-catalog")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("poliglot-mobile-nav-rail-v2:demor22"))).toBe(beforeLayout);
  await bottom.locator('[data-view="more"]').click();
  await page.locator("#learning-catalog-title").press("Escape");
  await expect(page.locator(".learning-catalog")).toHaveCount(0);
  await expect(bottom.locator('[data-view="more"]')).toBeFocused();
});


test("mobile nav rail order reloads from the per-user server layout", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  let serverSession = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      navigation_layout: {
        mobile_rail: ["settings", "home", "tutor", "words", "word-game", "pronunciation", "shadowing"],
      },
    },
  };
  await page.unroute("**/api/session");
  await page.unroute("**/api/navigation-layout");
  await page.route("**/api/session", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(serverSession) }));
  await page.route("**/api/navigation-layout", async (route) => {
    const payload = route.request().postDataJSON() as Record<string, unknown>;
    serverSession = { ...serverSession, user: { ...serverSession.user, navigation_layout: payload } };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(serverSession) });
  });
  await page.goto("/app/?view=home");
  await expect(page.locator(".mobile-bottom-nav-v2 button[data-view]").first()).toHaveAttribute("data-view", "settings");
  await page.evaluate(() => localStorage.removeItem("poliglot-mobile-nav-rail-v2:demor22"));
  await page.reload();
  await expect(page.locator(".mobile-bottom-nav-v2 button[data-view]").first()).toHaveAttribute("data-view", "settings");
});

test("desktop sidebar preserves saved ordering within learning groups after reload", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop navigation assertion");
  await page.addInitScript(() => localStorage.setItem("poliglot-function-ribbon-v2:demor22", JSON.stringify(["practice", "tutor", "home", "words"])));
  await page.goto("/app/?view=home");
  const learning = page.locator(".learning-sidebar__group").first();
  await expect(learning.locator("button").first()).toHaveAttribute("data-view", "practice");
  await openSection(page, "words");
  await expect(page.locator(".context-display--words")).toBeVisible();
  await page.reload();
  await expect(learning.locator("button").first()).toHaveAttribute("data-view", "practice");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("poliglot-function-ribbon-v2:demor22") || "[]"));
  expect(saved).toEqual(["practice", "tutor", "home", "words"]);
});


test("mobile lesson keeps output readable and phrase save inside input controls", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=lesson");
  await expect(page.locator(".context-display--lesson")).toBeVisible();
  const emptyPanel = await page.locator(".lesson-empty-v2").boundingBox();
  const emptyEyebrow = await page.locator(".lesson-empty-v2 .eyebrow").boundingBox();
  expect(emptyPanel).not.toBeNull();
  expect(emptyEyebrow).not.toBeNull();
  expect(emptyEyebrow!.y - emptyPanel!.y).toBeLessThanOrEqual(32);
  await expect(page.locator(".lesson-new-button-v2")).toHaveCount(0);
  await page.locator(".lesson-empty-v2 button").click();
  await expect(page.locator(".chat-interface").getByText("Say that you have a reservation.").first()).toBeVisible();
  await expect(page.locator(".phrase-quick-save-v2")).toBeVisible();

  const output = await page.locator(".chat-workspace__output").boundingBox();
  const composer = await page.locator(".composer-panel-v2").boundingBox();
  const fileControls = await page.locator(".file-controls-v2").boundingBox();
  const sendButton = await page.locator(".composer-submit-v2").boundingBox();
  await expect(page.locator(".composer-panel-v2 .phrase-quick-save-v2")).toBeVisible();
  let phraseSave = await page.locator(".phrase-quick-save-v2").boundingBox();
  expect(output).not.toBeNull();
  expect(composer).not.toBeNull();
  expect(fileControls).not.toBeNull();
  expect(sendButton).not.toBeNull();
  expect(phraseSave).not.toBeNull();
  expect(output!.height).toBeGreaterThan(0);
  expect(composer!.y).toBeGreaterThanOrEqual(output!.y + output!.height - 2);
  expect(phraseSave!.y).toBeGreaterThanOrEqual(fileControls!.y + fileControls!.height - 2);
  expect(sendButton!.x + sendButton!.width).toBeLessThanOrEqual((await page.locator(".composer-textarea-shell-v2").boundingBox())!.x + (await page.locator(".composer-textarea-shell-v2").boundingBox())!.width + 2);
  expect(phraseSave!.height).toBeLessThanOrEqual(130);
  await expect(page.locator(".composer-submit-v2 svg")).toBeVisible();
  const lessonTextareaMetrics = await page.locator(".context-display--lesson textarea").evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      clientHeight: node.clientHeight,
      height: node.getBoundingClientRect().height,
      scrollHeight: node.scrollHeight,
      overflowY: style.overflowY,
    };
  });
  expect(lessonTextareaMetrics.height).toBeGreaterThanOrEqual(130);
  expect(lessonTextareaMetrics.scrollHeight).toBeLessThanOrEqual(lessonTextareaMetrics.clientHeight + 1);
  expect(lessonTextareaMetrics.overflowY).not.toBe("scroll");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  phraseSave = await page.locator(".phrase-quick-save-v2").boundingBox();
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  expect(phraseSave).not.toBeNull();
  expect(phraseSave!.y + phraseSave!.height).toBeLessThanOrEqual(viewport!.height - 64);

  const mobileNav = await page.locator(".mobile-bottom-nav-v2").boundingBox();
  expect(mobileNav).not.toBeNull();
  await expect(page.locator(".lesson-new-button-v2")).toHaveCount(0);

  await page.locator(".composer-panel-v2 textarea").fill("I have a reservation.");
  await page.locator(".composer-panel-v2 textarea").press("Enter");
  await expect(page.getByText("Use under the name for reservations.", { exact: true })).toBeVisible();
  await expect(page.locator(".chat-interface__audio .audio-wave-button-v2").first()).toBeVisible();
  await expect(page.locator(".context-display--lesson .lesson-panel-next-v2")).toHaveCount(1);
  await expect(page.locator(".lesson-new-button-v2")).toHaveCount(0);
});

test("mobile roleplay session has readable scenario, dialogue and input without overlap", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=roleplay");
  await expect(page.locator(".context-display--roleplay")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.locator(".roleplay-grid-v2 button").last().click();
  await expect(page.locator(".roleplay-view-v2--session")).toBeVisible();
  await expect(page.locator(".roleplay-view-v2--mobile-session")).toBeVisible();
  await expect.poll(() => page.locator(".context-display--roleplay").evaluate((node) => node.scrollTop)).toBeLessThan(24);
  await expect(page.locator(".roleplay-view-v2--session .roleplay-brief-v2")).toBeHidden();
  await expect(page.getByText(/ROLEPLAY DIALOGUE|Диалоговая сцена/)).toHaveCount(0);
  await expect(page.locator(".roleplay-dialog-head-v2 button")).toBeVisible();
  await expect(page.locator(".roleplay-dialog-scroll-v2")).toBeVisible();
  await expect(page.locator(".roleplay-dialog-scroll-v2")).not.toContainText("Short polite request.");
  await expect(page.locator(".roleplay-view-v2--session .composer-panel-v2")).toBeVisible();
  await expect(page.locator(".roleplay-view-v2--session .composer-textarea-shell-v2 textarea")).toBeVisible();
  await expect(page.locator(".roleplay-composer-v2")).toHaveCount(0);

  const dialog = await page.locator(".roleplay-dialog-scroll-v2").boundingBox();
  const composer = await page.locator(".roleplay-view-v2--session .composer-panel-v2").boundingBox();
  expect(dialog).not.toBeNull();
  expect(composer).not.toBeNull();
  expect(composer!.y).toBeGreaterThan(dialog!.y + dialog!.height - 4);

  await page.locator(".roleplay-view-v2--session .composer-textarea-shell-v2 textarea").fill("Could you repeat that, please?");
  await page.locator(".roleplay-view-v2--session .composer-textarea-shell-v2 textarea").press("Enter");
  await expect(page.locator(".roleplay-dialog-scroll-v2").getByText("Short polite request.").first()).toBeVisible();
  const quickSave = page.locator(".roleplay-dialog-card-v2 .phrase-quick-save-v2");
  await expect(quickSave.locator("button").filter({ hasText: "Could you repeat that, please?" })).toBeVisible();
  await expect(quickSave.locator("button").filter({ hasText: "Short polite request." })).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const postAnswerMetrics = await page.locator(".roleplay-view-v2--mobile-session").evaluate((node) => {
    const panel = node.getBoundingClientRect();
    const composer = node.querySelector(".composer-panel-v2")?.getBoundingClientRect();
    const chips = Array.from(node.querySelectorAll(".phrase-quick-save-v2 button")) as HTMLElement[];
    return {
      pageOverflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      panelRight: panel.right,
      composerBottom: composer?.bottom || 0,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      chipOverflow: chips.some((chip) => chip.getBoundingClientRect().right > window.innerWidth + 1),
    };
  });
  const navBox = await page.locator(".mobile-bottom-nav-v2").boundingBox();
  expect(navBox).not.toBeNull();
  expect(postAnswerMetrics.pageOverflowX).toBe(0);
  expect(postAnswerMetrics.panelRight).toBeLessThanOrEqual(postAnswerMetrics.viewportWidth + 1);
  expect(postAnswerMetrics.chipOverflow).toBe(false);
  expect(postAnswerMetrics.composerBottom).toBeLessThanOrEqual(navBox!.y + 1);
});

test("regression: roleplay accepts a voice answer and shows the transcript", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop interaction assertion");
  let roleplayUploadSeen = false;
  await page.unroute("**/api/practice");
  await page.route("**/api/practice", async (route) => {
    const request = route.request();
    const contentType = request.headers()["content-type"] || "";
    const body = request.postData() || "";
    roleplayUploadSeen = contentType.includes("multipart/form-data") && body.includes("roleplay-voice.webm");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        transcript: "Could you repeat that, please?",
        correction: "Could you repeat that, please?",
        explanation: "Short polite request.",
        correction_audio_text: "Could you repeat that, please?",
      }),
    });
  });
  await page.goto("/app/?view=roleplay");
  await expect(page.locator(".context-display--roleplay")).toBeVisible();
  await page.locator(".roleplay-grid-v2 button").first().click();
  await expect(page.locator(".roleplay-view-v2--desktop-session")).toBeVisible();
  await page.locator(".roleplay-view-v2--session .file-controls-v2 input[type='file']").setInputFiles({
    name: "roleplay-voice.webm",
    mimeType: "audio/webm",
    buffer: Buffer.from("voice-test"),
  });
  await page.locator(".roleplay-submit-v2").click();
  await expect(page.locator(".roleplay-dialog-scroll-v2").getByText("Could you repeat that, please?").first()).toBeVisible();
  expect(roleplayUploadSeen).toBe(true);
});

test("regression: every roleplay scenario starts and sends its own scenario prompt", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop interaction assertion");
  const prompts: string[] = [];
  await page.unroute("**/api/practice");
  await page.route("**/api/practice", async (route) => {
    const body = JSON.parse(route.request().postData() || "{}") as { text?: string };
    prompts.push(body.text || "");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        explanation: "Scenario reply is ready.",
        correction_audio_text: "Scenario reply is ready.",
      }),
    });
  });

  await page.goto("/app/?view=roleplay");
  const cards = page.locator(".roleplay-grid-v2 button");
  await expect(cards).toHaveCount(roleplayScenarioIds.length);

  for (let index = 0; index < roleplayScenarioIds.length; index += 1) {
    await cards.nth(index).click();
    await expect(page.locator(".roleplay-view-v2--desktop-session")).toBeVisible();
    const answer = `Scenario answer ${index + 1}`;
    await page.locator(".roleplay-view-v2--session .composer-textarea-shell-v2 textarea").fill(answer);
    await page.locator(".roleplay-submit-v2").click();
    await expect(page.locator(".roleplay-dialog-scroll-v2")).toContainText("Scenario reply is ready.");
    await page.locator(".roleplay-dialog-head-v2 button").click();
    await expect(cards).toHaveCount(roleplayScenarioIds.length);
  }

  expect(prompts).toHaveLength(roleplayScenarioIds.length);
  expect(prompts.every((prompt) => !prompt.includes("Previous exchange"))).toBe(true);
  for (const field of ["Opening line", "AI role", "Goal"]) {
    const values = prompts.map((prompt) => prompt.split("\n").find((line) => line.startsWith(field + ": ")));
    expect(values.every(Boolean)).toBe(true);
    expect(new Set(values).size).toBe(roleplayScenarioIds.length);
  }
  expect(prompts.every((prompt, index) => prompt.includes("ROLEPLAY_TOOL_V2") && prompt.includes(`Learner line: Scenario answer ${index + 1}`) && prompt.includes("do not repeat a correction already given"))).toBe(true);
  expect(new Set(prompts.map((prompt) => prompt.match(/^Scenario: (.+)$/m)?.[1] || "")).size).toBe(roleplayScenarioIds.length);
});

test("regression: roleplay quick save offers separate useful reply sentences", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop interaction assertion");
  await page.unroute("**/api/practice");
  await page.route("**/api/practice", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        explanation: "Short polite request. Could you tell me your name?",
        question_audio_text: "Could you tell me your name?",
      }),
    });
  });
  await page.goto("/app/?view=roleplay");
  await expect(page.locator(".context-display--roleplay")).toBeVisible();
  await page.locator(".roleplay-grid-v2 button").first().click();
  await page.locator(".roleplay-view-v2--session .composer-textarea-shell-v2 textarea").fill("Hello.");
  await page.locator(".roleplay-submit-v2").click();
  const quickSave = page.locator(".roleplay-dialog-card-v2 .phrase-quick-save-v2");
  await expect(quickSave).toBeVisible();
  await expect(quickSave.locator("button").filter({ hasText: "Short polite request." })).toHaveCount(0);
  await expect(quickSave.locator("button").filter({ hasText: "Could you tell me your name?" })).toBeVisible();
  const geometry = await page.locator(".roleplay-view-v2--session").evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const chips = Array.from(node.querySelectorAll(".phrase-quick-save-v2 button")) as HTMLElement[];
    return {
      pageOverflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      panelRight: rect.right,
      viewportWidth: window.innerWidth,
      chipOverflow: chips.some((chip) => chip.getBoundingClientRect().right > window.innerWidth + 1),
    };
  });
  expect(geometry.pageOverflowX).toBe(0);
  expect(geometry.panelRight).toBeLessThanOrEqual(geometry.viewportWidth + 1);
  expect(geometry.chipOverflow).toBe(false);
});

test("regression: image tool accepts a pasted clipboard image", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop clipboard assertion");
  let uploadedImageSeen = false;
  await page.unroute("**/api/tools/image-translate");
  await page.route("**/api/tools/image-translate", async (route) => {
    const request = route.request();
    const contentType = request.headers()["content-type"] || "";
    const body = request.postData() || "";
    uploadedImageSeen = contentType.includes("multipart/form-data") && body.includes("clipboard-image-from-page.png");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        source_text: "Cafe menu",
        translation: "Меню кафе",
        result: "Меню кафе",
        source_language: "auto",
        target_language: "ru",
      }),
    });
  });

  await page.goto("/app/?view=tools");
  await expect(page.locator(".context-display--tools")).toBeVisible();
  await page.locator(".tool-switch-v2 button").nth(2).click();
  await expect(page.locator(".image-upload-control-v2")).toBeVisible();
  await page.locator(".image-upload-control-v2").evaluate((node, bytes) => {
    const file = new File([new Uint8Array(bytes)], "clipboard-image.png", { type: "image/png" });
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
    node.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dataTransfer, bubbles: true, cancelable: true }));
  }, Array.from(png));
  await expect(page.locator(".file-chip-v2")).toContainText("clipboard-image.png");
  await page.locator(".file-chip-v2 button").click();
  await expect(page.locator(".file-chip-v2")).toHaveCount(0);
  await page.locator(".context-display--tools").evaluate((node, bytes) => {
    const file = new File([new Uint8Array(bytes)], "clipboard-image-from-page.png", { type: "image/png" });
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
    node.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dataTransfer, bubbles: true, cancelable: true }));
  }, Array.from(png));
  await expect(page.locator(".file-chip-v2")).toContainText("clipboard-image-from-page.png");
  await page.locator(".tools-submit-v2").click();
  await expect(page.locator(".chat-interface").getByText("Меню кафе").first()).toBeVisible();
  await expect(page.locator('.chat-interface__image img[alt="clipboard-image-from-page.png"]')).toBeVisible();
  const quickSave = page.locator(".tools-work-v2 .phrase-quick-save-v2");
  await expect(quickSave.locator("button").filter({ hasText: "Cafe menu" })).toBeVisible();
  await expect(quickSave.locator("button").filter({ hasText: "Меню кафе" })).toHaveCount(0);
  expect(uploadedImageSeen).toBe(true);
});

test("desktop roleplay session places the answer after the dialogue", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout assertion");
  await page.goto("/app/?view=roleplay");
  await expect(page.locator(".context-display--roleplay")).toBeVisible();
  await page.locator(".roleplay-grid-v2 button").first().click();
  await expect(page.locator(".roleplay-view-v2--desktop-session")).toBeVisible();
  await expect(page.locator(".roleplay-view-v2--session .roleplay-brief-v2")).toHaveCount(0);
  await expect(page.locator(".roleplay-view-v2--session .chat-workspace--roleplay")).toBeVisible();
  await expect(page.locator(".roleplay-view-v2--session .composer-panel-v2")).toBeVisible();
  await expect(page.locator(".roleplay-view-v2--session .composer-textarea-shell-v2")).toBeVisible();
  await expect(page.locator(".roleplay-composer-v2")).toHaveCount(0);

  const panel = await page.locator(".roleplay-view-v2--session").boundingBox();
  const dialog = await page.locator(".roleplay-dialog-card-v2").boundingBox();
  const composer = await page.locator(".roleplay-view-v2--session .composer-panel-v2").boundingBox();
  expect(panel).not.toBeNull();
  expect(dialog).not.toBeNull();
  expect(composer).not.toBeNull();
  expect(dialog!.width).toBeLessThanOrEqual(panel!.width + 1);
  expect(composer!.y).toBeGreaterThanOrEqual(dialog!.y + dialog!.height - 2);
  await expect(page.locator(".roleplay-dialog-scroll-v2")).toHaveCSS("overflow-y", "visible");
});

test("regression: quick save bookmark becomes active after saving to notes", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop state assertion");
  await page.goto("/app/?view=practice");
  await expect(page.locator(".context-display--practice")).toBeVisible();
  await page.locator(".composer-panel-v2 textarea").fill("Can you repeat?");
  await page.locator(".composer-panel-v2 textarea").press("Enter");
  const saveButton = page.locator(".phrase-quick-save-v2 button").filter({ hasText: "Could you repeat that, please?" }).first();
  await expect(saveButton).toBeVisible();
  await expect(saveButton).toHaveAttribute("aria-pressed", "false");
  const colorBefore = await saveButton.locator("svg").evaluate((node) => getComputedStyle(node).color);
  await saveButton.click();
  await expect(saveButton).toHaveAttribute("aria-pressed", "true");
  await expect(saveButton).toHaveClass(/is-saved/);
  const colorAfter = await saveButton.locator("svg").evaluate((node) => getComputedStyle(node).color);
  expect(colorAfter).not.toBe(colorBefore);
});

test("mobile roleplay scenario cards expand and scroll above bottom menu", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=roleplay");
  await expect(page.locator(".context-display--roleplay")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

  const cards = await page.locator(".roleplay-grid-v2 button").evaluateAll((nodes) =>
    nodes.map((node) => {
      const element = node as HTMLElement;
      return {
        height: element.getBoundingClientRect().height,
        offsetHeight: element.offsetHeight,
        scrollHeight: element.scrollHeight,
      };
    }),
  );
  expect(cards.length).toBeGreaterThan(8);
  expect(cards.filter((card) => card.scrollHeight > card.offsetHeight + 2)).toEqual([]);
  const clippedText = await page.locator(".roleplay-grid-v2 button").evaluateAll((nodes) =>
    nodes.flatMap((node, cardIndex) => {
      const card = (node as HTMLElement).getBoundingClientRect();
      return Array.from((node as HTMLElement).querySelectorAll<HTMLElement>("strong, span, small"))
        .filter((child) => {
          const box = child.getBoundingClientRect();
          return box.bottom > card.bottom + 2 || box.right > card.right + 2 || box.left < card.left - 2;
        })
        .map((child) => ({ cardIndex, text: child.textContent || "", cardBottom: card.bottom, childBottom: child.getBoundingClientRect().bottom }));
    }),
  );
  expect(clippedText).toEqual([]);

  const lastCard = page.locator(".roleplay-grid-v2 button").last();
  await expect(lastCard).toBeVisible();
  const cardBox = await lastCard.boundingBox();
  const navBox = await page.locator(".mobile-bottom-nav-v2").boundingBox();
  const listBox = await page.locator(".roleplay-grid-v2").boundingBox();
  expect(cardBox).not.toBeNull();
  expect(navBox).not.toBeNull();
  expect(listBox).not.toBeNull();
  expect(listBox!.y + listBox!.height).toBeGreaterThanOrEqual(cardBox!.y + cardBox!.height - 2);
  expect(cardBox!.y + cardBox!.height).toBeLessThanOrEqual(navBox!.y - 4);
});

test("shadowing uses one compact work panel with the sample audio inside the task", async ({ page }) => {
  usePremiumSession();
  const phrases = ["Could you repeat that, please?", "The train leaves at nine."];
  let phraseIndex = 0;
  const spokenTexts: string[] = [];
  await page.addInitScript(() => {
    Object.defineProperty(HTMLMediaElement.prototype, "play", {
      configurable: true,
      value() {
        setTimeout(() => this.dispatchEvent(new Event("ended")), 0);
        return Promise.resolve();
      },
    });
    Object.defineProperty(HTMLMediaElement.prototype, "pause", {
      configurable: true,
      value() {},
    });
  });
  await page.unroute("**/api/shadowing/start");
  await page.route("**/api/shadowing/start", (route) => {
    const phrase = phrases[Math.min(phraseIndex, phrases.length - 1)];
    phraseIndex += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ phrase, target: phrase }),
    });
  });
  await page.route("**/api/tools/translator-speech", async (route) => {
    const payload = route.request().postDataJSON() as Record<string, unknown>;
    spokenTexts.push(String(payload.text || ""));
    await route.fulfill({
      status: 200,
      contentType: "audio/mpeg",
      body: Buffer.from("test-audio"),
    });
  });
  await page.goto("/app/?view=home");
  await page.locator(".home-plan-v2 summary").click();
  await page.locator(".home-plan-v2__steps button").filter({ hasText: appCopy("ru", "today_plan_listen_title") }).click();
  await expect(page.locator(".context-display--shadowing")).toBeVisible();
  await expect(page.locator(".chat-workspace--single")).toBeVisible();
  await expect(page.locator(".chat-workspace__output")).toHaveCount(0);
  await expect(page.locator(".task-box-v2 .audio-wave-button-v2")).toBeVisible();
  await page.locator(".task-box-v2 .audio-wave-button-v2").click();
  await expect.poll(() => spokenTexts).toEqual([phrases[0]]);
  await expect(page.locator(".task-box-v2 .audio-wave-button-v2")).not.toHaveClass(/is-playing/);
  await expect(page.locator(".task-box-v2")).not.toContainText("Could you repeat that, please?");
  await expect(page.locator(".task-box-v2 strong")).toHaveCount(0);
  await page.locator(".task-box-v2__next").click();
  await expect.poll(() => phraseIndex).toBeGreaterThan(1);
  await expect(page.locator(".chat-workspace--single")).toBeVisible();
  await expect(page.locator(".chat-workspace__output")).toHaveCount(0);
  await expect(page.locator(".task-box-v2 .audio-wave-button-v2")).toHaveCount(1);
  await expect(page.locator(".task-box-v2 .audio-wave-button-v2")).toBeEnabled();
  await expect(page.locator(".task-box-v2 .audio-wave-button-v2")).not.toHaveClass(/is-playing/);
  await page.locator(".task-box-v2 .audio-wave-button-v2").click();
  await expect.poll(() => spokenTexts).toEqual([phrases[0], phrases[1]]);
});

test("mobile listening panel stays above bottom menu", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  usePremiumSession();
  await page.goto("/app/?view=shadowing");
  await expect(page.locator(".context-display--shadowing")).toBeVisible();
  await expect(page.locator(".task-box-v2 .audio-wave-button-v2")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const taskBox = await page.locator(".task-box-v2").boundingBox();
  const navBox = await page.locator(".mobile-bottom-nav-v2").boundingBox();
  expect(taskBox).not.toBeNull();
  expect(navBox).not.toBeNull();
  expect(taskBox!.y + taskBox!.height).toBeLessThanOrEqual(navBox!.y - 4);

  await page.locator(".composer-panel-v2 textarea").fill("Could you repeat that please");
  await page.locator(".chat-workspace--shadowing .composer-submit-v2").click();
  const quickSave = page.locator(".chat-workspace--shadowing .phrase-quick-save-v2");
  await expect(quickSave).toBeVisible();
  await expect(quickSave.locator("button").filter({ hasText: "Could you repeat that, please?" })).toBeVisible();
  const metrics = await page.locator(".context-display--shadowing").evaluate((node) => {
    const panel = node.getBoundingClientRect();
    const chips = Array.from(node.querySelectorAll(".phrase-quick-save-v2 button")) as HTMLElement[];
    return {
      pageOverflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      panelRight: panel.right,
      viewportWidth: window.innerWidth,
      chipOverflow: chips.some((chip) => chip.getBoundingClientRect().right > window.innerWidth + 1),
    };
  });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const navAfterAnswer = await page.locator(".mobile-bottom-nav-v2").boundingBox();
  const composerAfterAnswer = await page.locator(".chat-workspace--shadowing .composer-panel-v2").boundingBox();
  expect(navAfterAnswer).not.toBeNull();
  expect(composerAfterAnswer).not.toBeNull();
  expect(metrics.pageOverflowX).toBe(0);
  expect(metrics.panelRight).toBeLessThanOrEqual(metrics.viewportWidth + 1);
  expect(metrics.chipOverflow).toBe(false);
  expect(composerAfterAnswer!.y + composerAfterAnswer!.height).toBeLessThanOrEqual(navAfterAnswer!.y + 1);
});

test("mobile practice and tools keep input controls visible and tools selectable", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=practice");
  await expect(page.locator(".context-display--practice")).toBeVisible();
  await expect(page.locator(".mobile-quick-controls-v2")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator(".practice-empty-v2")).toBeVisible();
  const practiceOutput = await page.locator(".chat-workspace__output").boundingBox();
  const practiceComposer = await page.locator(".composer-panel-v2").boundingBox();
  const practiceInput = await page.locator(".composer-panel-v2 textarea").boundingBox();
  const viewport = page.viewportSize();
  expect(practiceOutput).not.toBeNull();
  expect(practiceComposer).not.toBeNull();
  expect(practiceInput).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(practiceOutput!.height).toBeLessThan(320);
  expect(practiceInput!.y + practiceInput!.height).toBeLessThanOrEqual(viewport!.height - 64);
  const practiceTextareaMetrics = await page.locator(".context-display--practice .composer-textarea-shell-v2 textarea").evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      clientHeight: node.clientHeight,
      height: node.getBoundingClientRect().height,
      scrollHeight: node.scrollHeight,
      overflowY: style.overflowY,
    };
  });
  expect(practiceTextareaMetrics.height).toBeGreaterThanOrEqual(130);
  expect(practiceTextareaMetrics.scrollHeight).toBeLessThanOrEqual(practiceTextareaMetrics.clientHeight + 1);
  expect(practiceTextareaMetrics.overflowY).not.toBe("scroll");
  await page.locator(".composer-panel-v2 textarea").fill("Can you repeat?");
  await page.locator(".composer-panel-v2 textarea").press("Enter");
  await expect(page.locator(".phrase-quick-save-v2")).toBeVisible();
  const quickSaveText = await page.locator(".phrase-quick-save-v2").innerText();
  expect(quickSaveText).toContain("Could you repeat that, please?");
  expect(quickSaveText.split(/\s+/)).not.toContain("?");
  const practiceFileControls = await page.locator(".file-controls-v2").boundingBox();
  const practiceSend = await page.locator(".composer-submit-v2").boundingBox();
  const practiceSave = await page.locator(".phrase-quick-save-v2").boundingBox();
  expect(practiceFileControls).not.toBeNull();
  expect(practiceSend).not.toBeNull();
  expect(practiceSave).not.toBeNull();
  expect(practiceSave!.y).toBeGreaterThanOrEqual(practiceFileControls!.y + practiceFileControls!.height - 2);
  expect(practiceSend!.x + practiceSend!.width).toBeLessThanOrEqual((await page.locator(".composer-textarea-shell-v2").boundingBox())!.x + (await page.locator(".composer-textarea-shell-v2").boundingBox())!.width + 2);

  await page.goto("/app/?view=tools");
  await expect(page.locator(".context-display--tools")).toBeVisible();
  await expect(page.locator(".tool-switch-v2 button")).toHaveCount(3);
  await expect(page.locator(".tools-work-v2 .composer-panel-v2 textarea:visible")).toHaveCount(0);
  await page.locator(".tool-switch-v2 button").nth(1).click();
  await expect(page.locator(".tool-switch-v2 button:visible")).toHaveCount(0);
  await expect(page.locator(".tools-change-v2")).toBeVisible();
  await expect(page.locator(".tools-submit-v2")).toBeVisible();
  await expect(page.locator(".tools-submit-v2 svg")).toBeVisible();
  const inputShell = await page.locator(".tool-input-shell-v2").boundingBox();
  const submitButton = await page.locator(".tools-submit-v2").boundingBox();
  const toolsInput = await page.locator(".composer-panel-v2 textarea").boundingBox();
  expect(inputShell).not.toBeNull();
  expect(submitButton).not.toBeNull();
  expect(toolsInput).not.toBeNull();
  expect(toolsInput!.y + toolsInput!.height).toBeLessThanOrEqual(viewport!.height - 64);
  expect(submitButton!.x + submitButton!.width).toBeLessThanOrEqual(inputShell!.x + inputShell!.width + 2);
  expect(submitButton!.y + submitButton!.height).toBeLessThanOrEqual(inputShell!.y + inputShell!.height + 2);
  const toolsTextareaMetrics = await page.locator(".context-display--tools textarea").evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      clientHeight: node.clientHeight,
      height: node.getBoundingClientRect().height,
      scrollHeight: node.scrollHeight,
      overflowY: style.overflowY,
    };
  });
  expect(toolsTextareaMetrics.height).toBeGreaterThanOrEqual(130);
  expect(toolsTextareaMetrics.scrollHeight).toBeLessThanOrEqual(toolsTextareaMetrics.clientHeight + 1);
  expect(toolsTextareaMetrics.overflowY).not.toBe("scroll");
});

test("regression: mobile tools translator controls stack without overlap", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=tools");
  await expect(page.locator(".context-display--tools")).toBeVisible();
  await page.locator(".tool-switch-v2 button").first().click();
  await expect(page.locator(".tools-change-v2")).toBeVisible();
  await expect(page.locator(".tools-submit-v2")).toBeDisabled();
  await page.locator(".tool-input-shell-v2 textarea").click();
  await expect(page.locator(".v2-status", { hasText: /Вставьте текст|Paste text/ })).toHaveCount(0);
  await page.locator(".composer-panel-v2 textarea").fill("Hello");
  await expect(page.locator(".tools-submit-v2")).toBeEnabled();

  const composer = await page.locator(".tools-work-v2 .composer-panel-v2").boundingBox();
  const textarea = await page.locator(".tool-input-shell-v2 textarea").boundingBox();
  const submit = await page.locator(".tools-submit-v2").boundingBox();
  const languageRow = await page.locator(".language-row-v2").boundingBox();
  expect(composer).not.toBeNull();
  expect(textarea).not.toBeNull();
  expect(submit).not.toBeNull();
  expect(languageRow).not.toBeNull();
  expect(submit!.y).toBeGreaterThanOrEqual(textarea!.y + textarea!.height + 6);
  expect(languageRow!.y).toBeGreaterThanOrEqual(submit!.y + submit!.height + 6);
  expect(languageRow!.x).toBeGreaterThanOrEqual(composer!.x - 2);
  expect(languageRow!.x + languageRow!.width).toBeLessThanOrEqual(composer!.x + composer!.width + 2);
});

test("regression: mobile tools hide empty output and show a taller result panel after submit", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.route("**/api/tools/translator", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        source_text: "Hello",
        translation: "Привет. Это немного более длинный результат, чтобы панель вывода была заметной и читабельной на мобильном экране.",
        result: "Привет. Это немного более длинный результат, чтобы панель вывода была заметной и читабельной на мобильном экране.",
        source_language: "en",
        target_language: "ru",
      }),
    }),
  );

  await page.goto("/app/?view=tools");
  await expect(page.locator(".context-display--tools")).toBeVisible();
  await page.locator(".tool-switch-v2 button").first().click();
  await expect(page.locator(".tools-change-v2")).toBeVisible();
  await expect(page.locator(".tools-work-v2 .terminal-chat-v2")).toHaveCount(0);

  await page.locator(".composer-panel-v2 textarea").fill("Hello");
  await page.locator(".tools-submit-v2").click();
  await expect(page.locator(".tools-work-v2 .terminal-chat-v2")).toBeVisible();
  await expect(page.locator(".chat-interface").getByText("Привет").first()).toBeVisible();

  const output = await page.locator(".tools-work-v2 .terminal-chat-v2").boundingBox();
  const composer = await page.locator(".tools-work-v2 .composer-panel-v2").boundingBox();
  expect(output).not.toBeNull();
  expect(composer).not.toBeNull();
  expect(output!.height).toBeGreaterThan(0);
  expect(composer!.y).toBeGreaterThanOrEqual(output!.y + output!.height + 8);
});

test("regression: add sample confirms a persisted note before showing success", async ({ page }) => {
  await page.goto("/app/?view=phrasebook");
  const sample = "Could you say that again, please?";
  await page.locator(".phrasebook-list-v2").getByRole("button", { name: /add example|добавить пример/i }).click();
  await expect(page.locator(".phrasebook-list-v2")).toContainText(sample);
  await expect(page.locator(".v2-status")).toContainText(/added|добавлена/i);
  await page.reload();
  await expect(page.locator(".phrasebook-list-v2")).toContainText(sample);
});

test("regression: narrow mobile composer controls stay in separate rows after submit", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/app/?view=practice");
  await page.locator(".composer-panel-v2 textarea").fill("Can you repeat?");
  await page.locator(".composer-submit-v2").click();
  await expect(page.locator(".phrase-quick-save-v2")).toBeVisible();
  const textarea = await page.locator(".composer-textarea-shell-v2 textarea").boundingBox();
  const submit = await page.locator(".composer-submit-v2").boundingBox();
  const files = await page.locator(".composer-panel-v2 .file-controls-v2").boundingBox();
  expect(textarea).not.toBeNull();
  expect(submit).not.toBeNull();
  expect(files).not.toBeNull();
  expect(submit!.y).toBeGreaterThanOrEqual(textarea!.y + textarea!.height);
  expect(files!.y).toBeGreaterThanOrEqual(submit!.y + submit!.height - 1);
  const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));
  expect(overflow).toBeLessThanOrEqual(1);
});

test("mobile mistakes dictionary paginates after ten cards", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=mistakes");
  await expect(page.locator(".context-display--mistakes")).toBeVisible();
  await expect(page.locator(".mistake-pagination-v2")).toBeVisible();
  await expect(page.locator(".mistake-list-card-v2")).toHaveCount(10);
  await expect(page.getByText("wrong phrase 18")).toHaveCount(0);
  await page.locator(".mistake-pagination-v2 button").nth(1).click();
  await expect(page.locator(".mistake-list-card-v2")).toHaveCount(8);
  await expect(page.getByText("wrong phrase 18")).toBeVisible();
});

test("regression: mobile mistakes show practice hint, delete one item, and train a different similar mistake", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  let items = [
    { index: 0, word: "wrong grammar one", correction: "Correct phrase 1.", explanation: "Use the verb and article." },
    { index: 1, word: "wrong grammar two", correction: "Correct phrase 2.", explanation: "Use the verb and article." },
    { index: 2, word: "wrong spelling one", correction: "Correct spelling.", explanation: "Spelling needs correction." },
  ];
  const startedIndices: number[] = [];
  await page.unroute("**/api/mistakes").catch(() => undefined);
  await page.unroute("**/api/mistakes/delete").catch(() => undefined);
  await page.unroute("**/api/mistakes/practice/start").catch(() => undefined);
  await page.route("**/api/mistakes", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items, total: items.length }),
    }),
  );
  await page.route("**/api/mistakes/delete", async (route) => {
    const body = route.request().postDataJSON() as { index?: number };
    items = items.filter((item) => item.index !== Number(body.index));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, items, total: items.length }),
    });
  });
  await page.route("**/api/mistakes/practice/start", async (route) => {
    const body = route.request().postDataJSON() as { index?: number };
    const index = Number(body.index ?? 0);
    startedIndices.push(index);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ empty: false, mistake: items.find((item) => item.index === index) || items[0] }),
    });
  });

  await page.goto("/app/?view=mistakes");
  await expect(page.locator(".mistake-click-hint-v2")).toContainText("Нажмите на ошибку");
  await expect(page.locator(".mistake-list-card-v2")).toHaveCount(3);
  await page.locator(".mistake-delete-v2").first().click();
  await expect(page.locator(".mistake-list-card-v2")).toHaveCount(2);
  await expect(page.getByText("wrong grammar one")).toHaveCount(0);

  await page.locator(".mistake-card-main-v2").first().click();
  await expect(page.locator(".mistake-practice-v2")).toBeVisible();
  await page.getByRole("button", { name: /Потренировать похожие|Train similar/ }).click();
  expect(startedIndices.length).toBeGreaterThanOrEqual(2);
  expect(startedIndices[startedIndices.length - 1]).not.toBe(startedIndices[startedIndices.length - 2]);
});

test("mobile phrasebook list can scroll below the bottom menu", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=phrasebook");
  await expect(page.locator(".context-display--phrasebook")).toBeVisible();
  await page.getByRole("button", { name: /Добавить пример|Add example/ }).click();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const lastCard = page.locator(".phrasebook-card-v2").last();
  await expect(page.locator(".phrasebook-card-v2")).toHaveCount(2);
  await lastCard.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(lastCard).toBeInViewport();
  const cardBox = await lastCard.boundingBox();
  const navBox = await page.locator(".mobile-bottom-nav-v2").boundingBox();
  expect(cardBox).not.toBeNull();
  expect(navBox).not.toBeNull();
  expect(cardBox!.y + cardBox!.height).toBeLessThanOrEqual(navBox!.y - 4);
});

test("mobile phrasebook paginates notes after ten cards", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  const manyPhrases = Array.from({ length: 12 }, (_, index) => ({
    id: `phrase-page-${index + 1}`,
    phrase: `Saved phrase ${index + 1}`,
    translation: `Translation ${index + 1}`,
    source: "manual",
    language: "en",
    createdAt: new Date().toISOString(),
  }));
  await page.addInitScript((phrases) => {
    localStorage.setItem("poliglot-phrasebook-v2:demor22", JSON.stringify(phrases));
  }, manyPhrases);
  testSessionPayloadOverride = { ...sessionPayload, user: { ...sessionPayload.user, phrasebook: manyPhrases } };
  testPhrasebookItemsOverride = manyPhrases;
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.route("**/app/assets/**", (route) => {
    const request = route.request();
    const assetPath = new URL(request.url()).pathname.toLowerCase();
    if (request.resourceType() === "image" || /\.(avif|gif|ico|jpe?g|png|svg|webp)$/.test(assetPath)) {
      return route.fulfill({ status: 200, contentType: "image/png", body: png });
    }
    return route.continue();
  });
  await page.route("**/api/session", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ...sessionPayload, user: { ...sessionPayload.user, phrasebook: manyPhrases } }),
    }),
  );
  await page.route("**/api/daily/claim", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, already_claimed: true }) }),
  );
  await page.route("**/api/phrasebook**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: manyPhrases }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, items: manyPhrases }) });
  });
  await page.goto("/app/?view=phrasebook");
  await expect(page.locator(".context-display--phrasebook")).toBeVisible();
  await expect(page.locator(".phrasebook-pagination-v2")).toBeVisible();
  await expect(page.locator(".phrasebook-card-v2")).toHaveCount(10);
  await expect(page.getByText("Saved phrase 11")).toHaveCount(0);
  await page.locator(".phrasebook-pagination-v2 button").nth(1).click();
  await expect(page.locator(".phrasebook-card-v2")).toHaveCount(2);
  await expect(page.locator(".phrasebook-card-v2 strong", { hasText: "Saved phrase 11" })).toBeVisible();
});

test("phrasebook source blocks filter notes and keep the all block", async ({ page, isMobile }) => {
  const phrases = [
    { id: "word-note", phrase: "apple", translation: "яблоко", source: "word", language: "en", createdAt: "2026-07-01T10:00:00Z" },
    { id: "lesson-note", phrase: "I have a reservation.", translation: "У меня бронь.", source: "lesson", language: "en", createdAt: "2026-07-01T10:01:00Z" },
    { id: "listening-note", phrase: "Could you repeat that, please?", translation: "Повторите, пожалуйста.", source: "shadowing", language: "en", createdAt: "2026-07-01T10:02:00Z" },
    { id: "manual-note", phrase: "Today is a good day.", source: "manual", language: "en", createdAt: "2026-07-01T10:03:00Z" },
  ];
  testPhrasebookItemsOverride = phrases;
  const sessionWithPhrases = { ...sessionPayload, user: { ...sessionPayload.user, phrasebook: phrases } };
  testSessionPayloadOverride = sessionWithPhrases;
  await page.addInitScript((items) => {
    localStorage.setItem("poliglot-phrasebook-v2:demor22", JSON.stringify(items));
  }, phrases);
  await page.unroute("**/api/session").catch(() => undefined);
  await page.unroute("**/api/phrasebook**").catch(() => undefined);
  await page.unroute("**/api/daily/claim").catch(() => undefined);
  await page.route("**/api/session", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sessionWithPhrases) }),
  );
  await page.route("**/api/daily/claim", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, claimed: true, xp: 25, streak: 1, user: sessionWithPhrases.user }),
    }),
  );
  await page.route("**/api/phrasebook**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: phrases }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, items: phrases }) });
  });

  await page.goto("/app/?view=phrasebook");
  await expect(page.locator(".phrasebook-source-filter-v2")).toBeVisible();
  const tabs = page.locator(".phrasebook-source-filter-v2 button");
  await expect(tabs.first()).toContainText(/Все|All/);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".phrasebook-card-v2")).toHaveCount(4);

  await tabs.filter({ hasText: /Аудирование|Listening/ }).click();
  await expect(page.locator(".phrasebook-card-v2")).toHaveCount(1);
  await expect(page.locator(".phrasebook-card-v2")).toContainText("Could you repeat that, please?");
  await expect(page.locator(".phrasebook-card-v2")).not.toContainText("apple");

  await tabs.filter({ hasText: /Слова|Words/ }).click();
  await expect(page.locator(".phrasebook-card-v2")).toHaveCount(1);
  await expect(page.locator(".phrasebook-card-v2")).toContainText("apple");
  await expect(page.locator(".phrasebook-card-v2")).not.toContainText("Could you repeat that, please?");

  await tabs.first().click();
  await expect(page.locator(".phrasebook-card-v2")).toHaveCount(4);

  if (isMobile) {
    const metrics = await page.locator(".context-display--phrasebook").evaluate((node) => {
      const tabs = Array.from(node.querySelectorAll(".phrasebook-source-filter-v2 button")) as HTMLElement[];
      return {
        pageOverflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        tabOverflow: tabs.some((tab) => tab.getBoundingClientRect().right > window.innerWidth + 1),
      };
    });
    expect(metrics.pageOverflowX).toBe(0);
    expect(metrics.tabOverflow).toBe(false);
  }
});

test("mobile award details open in the current viewport", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=awards");
  await expect(page.locator(".context-display--awards")).toBeVisible();
  await page.locator(".context-display").evaluate((node) => node.scrollTo(0, 420));
  await page.locator(".award-tile-v2.is-unlocked").nth(4).click();
  await expect(page.locator(".award-modal-v2")).toBeVisible();
  const viewport = page.viewportSize();
  const modal = await page.locator(".award-modal-v2").boundingBox();
  expect(viewport).not.toBeNull();
  expect(modal).not.toBeNull();
  expect(modal!.y).toBeGreaterThanOrEqual(0);
  expect(modal!.y + modal!.height).toBeLessThanOrEqual(viewport!.height);
});

test("phrasebook loads from session and save calls persistent API", async ({ page }) => {
  let savedPhrase = "";
  await page.route("**/api/phrasebook**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      const item = request.postDataJSON();
      savedPhrase = String(item.phrase || "");
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, items: [item, ...phrasebookSeed] }) });
      return;
    }
    await route.fallback();
  });
  await page.goto("/app/?view=phrasebook");
  await expect(page.locator(".phrasebook-card-v2 strong", { hasText: "I have a reservation under the name Ivan Petrov." })).toBeVisible();
  await page.getByRole("button", { name: /Добавить пример|Add sample/ }).click();
  await expect.poll(() => savedPhrase).toContain("Could you say that again");
});

test("Platinum shows the tier without guessing the purchased term", async ({ page }) => {
  usePremiumSession({ plan: "Platinum", voice_today: 23, lessons_today: 2, practice_today: 5 });
  await page.route("**/api/premium/plans", route => route.fulfill({ json: { plans: [
    ...sessionPayload.premium_plans,
    { product: "platinum_year", title: "Platinum 365", rub_price: 5000 },
  ] } }));
  await page.goto("/app/?view=premium");
  await expect(page.locator(".plan-card-v2.is-platinum")).toHaveCount(2);
  await expect(page.locator(".premium-status-v2 h2")).toHaveText("Platinum");
  await expect(page.locator(".premium-status-v2__meta strong")).toContainText(["48 / 50", "195 / 200", "0 / 20"]);
  await expect(page.locator(".plan-current-badge-v2")).toHaveCount(0);
});

test("premium offer without a price cannot open payment", async ({ page }) => {
  await page.route("**/api/premium/plans", route => route.fulfill({ json: { plans: [
    { product: "premium_month", title: "Missing price", rub_price: "0", stars_price: 0 },
  ] } }));
  await page.goto("/app/?view=premium");
  const card = page.locator(".plan-card-v2").filter({ hasText: "Missing price" });
  await expect(card.locator("button")).toBeDisabled();
  await expect(card).not.toContainText("0 RUB");
});

test("empty premium catalog drops stale prices and retries", async ({ page }) => {
  let restored = false;
  await page.route("**/api/premium/plans", route => route.fulfill({ json: { plans: restored ? sessionPayload.premium_plans : [] } }));
  await page.goto("/app/?view=premium");
  const retry = page.locator(".premium-status-v2 button");
  await expect(retry).toBeVisible({ timeout: 5000 });
  await expect(page.locator(".plan-card-v2")).toHaveCount(1);
  restored = true;
  await retry.click();
  await expect(page.locator(".plan-card-v2")).toHaveCount(3);
  await expect(retry).toHaveCount(0);
});

test("tutor keeps the answer after an unavailable verdict", async ({ page }) => {
  usePremiumSession();
  await page.goto("/app/?view=tutor");
  const submit = page.locator(".tutor-context-v2 .tutor-composer-v2 button").last();
  await submit.click();
  const input = page.locator(".tutor-context-v2 textarea");
  await input.fill("My answer");
  await page.route("**/api/ai-tutor/answer", route => route.fulfill({ status: 502, json: { error: { code: "tutor_verdict_unavailable", message: "Please send it again." } } }), { times: 1 });
  const failed = page.waitForResponse(r => r.url().includes("/api/ai-tutor/answer") && r.status() === 502);
  await submit.click();
  await failed;
  await expect(submit).toBeEnabled();
  await expect(input).toHaveValue("My answer");
  const retry = page.waitForRequest(r => r.url().includes("/api/ai-tutor/answer"));
  await submit.click();
  expect((await retry).postData()).toContain("My answer");
});

test("regression: paid Platinum subscription is marked as the current plan", async ({ page }) => {
  usePremiumSession({ plan: "Platinum 2026-07-12", premium_until: "2026-07-12T12:00:00Z" });
  await page.goto("/app/?view=premium");
  const freeCard = page.locator(".plan-card-v2.is-free");
  const platinumCard = page.locator(".plan-card-v2").filter({ hasText: /Platinum 30/ }).first();
  await expect(freeCard).toBeVisible();
  await expect(platinumCard).toBeVisible();
  await expect(freeCard.locator(".plan-current-badge-v2")).toHaveCount(0);
  await expect(platinumCard.locator(".plan-current-badge-v2")).toContainText(/Текущий план|Current plan/);
});

test("regression: phrasebook note field can add a manual note without a phrase", async ({ page }) => {
  let savedItem: Record<string, unknown> | null = null;
  await page.route("**/api/phrasebook**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      savedItem = request.postDataJSON() as Record<string, unknown>;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, items: [savedItem, ...phrasebookSeed] }) });
      return;
    }
    await route.fallback();
  });
  await page.goto("/app/?view=phrasebook");
  await page.getByPlaceholder(ru("phrasebook_note_placeholder", "Заметка или перевод")).fill("Today is a good day.");
  await page.locator(".phrasebook-add-v2 button[type='submit']").click();
  await expect.poll(() => String(savedItem?.phrase || "")).toBe("Today is a good day.");
  expect(String(savedItem?.note || savedItem?.translation || "")).toBe("");
});

test("regression: audio buttons show a loading status while speech is generated", async ({ page }) => {
  let resolveSpeech: (() => void) | null = null;
  await page.addInitScript(() => {
    Object.defineProperty(HTMLMediaElement.prototype, "play", {
      configurable: true,
      value() {
        setTimeout(() => this.dispatchEvent(new Event("ended")), 0);
        return Promise.resolve();
      },
    });
  });
  await page.unroute("**/api/tools/translator-speech");
  await page.route("**/api/tools/translator-speech", async (route) => {
    await new Promise<void>((resolve) => {
      resolveSpeech = resolve;
    });
    await route.fulfill({ status: 200, contentType: "audio/mpeg", body: Buffer.from("test-audio") });
  });
  await page.goto("/app/?view=phrasebook");
  const audioButton = page.locator(".phrasebook-card-v2 .audio-wave-button-v2").first();
  await audioButton.click();
  await expect(audioButton).toContainText(/Загрузка|Loading/);
  resolveSpeech?.();
  await expect(audioButton).not.toContainText(/Загрузка|Loading/);
});

test("regression: audio falls back to browser speech when the server is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__spokenFallbackText = "";
    if ("speechSynthesis" in window) {
      Object.defineProperty(window.speechSynthesis, "speak", {
        configurable: true,
        value: (utterance: SpeechSynthesisUtterance) => { (window as any).__spokenFallbackText = utterance.text; },
      });
    }
  });
  await page.unroute("**/api/tools/translator-speech");
  await page.route("**/api/tools/translator-speech", (route) => route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "TTS failed" }) }));
  await page.goto("/app/?view=phrasebook");
  const audioButton = page.locator(".phrasebook-card-v2 .audio-wave-button-v2").first();
  await audioButton.click();
  await expect.poll(() => page.evaluate(() => (window as any).__spokenFallbackText)).toBe("I have a reservation under the name Ivan Petrov.");
  await expect(audioButton).not.toContainText("Retry audio");
});

test("regression: pronunciation history normalizes over-limit score", async ({ page }) => {
  usePremiumSession();
  await page.addInitScript(() => {
    localStorage.setItem("poliglot-pronunciation-v2:demor22", JSON.stringify([
      {
        score: 222,
        feedback: "Оценка: 22/100. Балл ограничен: сравниваем распознанный текст с образцом.",
        expected: "Do you think this shirt looks good on me",
        spoken: "Do you think this shirt",
        createdAt: "2026-06-19T12:00:00.000Z",
      },
    ]));
  });
  await page.goto("/app/?view=pronunciation");
  await expect(page.locator(".pronunciation-score-v2")).toContainText("22/100");
  await expect(page.locator(".pronunciation-history-v2")).toContainText("22/100");
  await expect(page.locator(".pronunciation-history-v2")).not.toContainText("222/100");
});

test("regression: pronunciation map keeps distinct advice for otherwise matching attempts", async ({ page }) => {
  usePremiumSession();
  await page.addInitScript(() => {
    localStorage.setItem("poliglot-pronunciation-v2:demor22", JSON.stringify([
      {
        expected: "Can we meet earlier?",
        spoken: "Can we meet earlier?",
        score: 70,
        tips: ["Keep the final consonant clear."],
        createdAt: "2026-07-21T10:00:00.000Z",
      },
      {
        expected: "Can we meet earlier?",
        spoken: "Can we meet earlier?",
        score: 70,
        tips: ["Link meet and earlier smoothly."],
        createdAt: "2026-07-21T10:01:00.000Z",
      },
    ]));
  });
  await page.goto("/app/?view=pronunciation");
  await expect(page.locator(".pronunciation-history-v2__rows > div")).toHaveCount(2);
  await expect(page.locator(".pronunciation-map-tips-v2")).toContainText("Чётко произноси конечный согласный звук.");
  await expect(page.locator(".pronunciation-map-tips-v2")).toContainText("Связывай слова в одну плавную фразу: meet and earlier.");
});

test("regression: auth language menu is layered above privacy and captcha blocks", async ({ page }) => {
  await mockAnonymousAuth(page);
  await page.goto("/app/login");
  await page.locator(".auth-page-language-v2 > button").click();
  const menu = page.locator(".auth-page-language-v2 .animated-select-v2__menu");
  await expect(menu).toBeVisible();
  const zIndex = await menu.evaluate((node) => Number(getComputedStyle(node).zIndex || 0));
  expect(zIndex).toBeGreaterThanOrEqual(1200);
  const menuBox = await menu.boundingBox();
  const privacyBox = await page.locator(".auth-privacy-v2").boundingBox();
  expect(menuBox).not.toBeNull();
  expect(privacyBox).not.toBeNull();
  expect(menuBox!.y + menuBox!.height).toBeGreaterThan(privacyBox!.y);
  await expect(page.locator(".auth-privacy-v2 a[href*='privacy.html']")).toBeVisible();
  await expect(page.locator(".auth-privacy-v2 a[href*='consent.html']")).toBeVisible();
  await expect(page.locator(".auth-privacy-v2 a[href*='agreement.html']")).toBeVisible();
});

test("web app hides cookie consent banner after saving choices", async ({ page, isMobile }) => {
  test.setTimeout(60_000);

  await mockAnonymousAuth(page);
  await page.goto("/app/login", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    localStorage.setItem("poliglot-test-show-cookie-banner", "1");
    localStorage.removeItem("poliglot-app-cookie-consent");
  });
  await page.goto("/app/login", { waitUntil: "domcontentloaded" });
  const banner = page.locator(".app-cookie-consent-banner");
  await expect(banner).toBeVisible();
  await expect(banner.locator("a[href*='privacy.html']")).toBeVisible();
  await expect(banner.locator("a[href*='consent.html']")).toBeVisible();
  if (!isMobile) {
    const bannerBox = await banner.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        width: rect.width,
        viewportWidth: window.innerWidth,
        computedLeft: getComputedStyle(node).left,
      };
    });
    const center = bannerBox.left + bannerBox.width / 2;
    expect(Math.abs(center - bannerBox.viewportWidth / 2)).toBeLessThanOrEqual(2);
    expect(bannerBox.right).toBeLessThanOrEqual(bannerBox.viewportWidth - 12);
    expect(bannerBox.computedLeft).not.toBe("auto");
  }
  await expect(banner.locator("[data-app-cookie='settings']")).toBeVisible();
  await banner.getByRole("button", { name: /Accept|Принять/ }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("poliglot-app-cookie-consent"))).toContain("analyticsMarketing");
  await expect(banner).toBeHidden();
  await page.evaluate(() => localStorage.removeItem("poliglot-test-show-cookie-banner"));
  await page.goto("/app/login", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".app-cookie-consent-banner")).toBeHidden();
});

test("web app cookie settings stay compact on the login page", async ({ page, isMobile }) => {
  await mockAnonymousAuth(page);
  await page.goto("/app/login", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    localStorage.setItem("poliglot-test-show-cookie-banner", "1");
    localStorage.removeItem("poliglot-app-cookie-consent");
  });
  await page.goto("/app/login", { waitUntil: "domcontentloaded" });

  const banner = page.locator(".app-cookie-consent-banner");
  await expect(page.locator(".cookie-consent-banner")).toHaveCount(0);
  await expect(banner).toBeVisible();
  await banner.getByRole("button", { name: /Settings|Настроить/ }).click();
  await expect(banner.locator(".app-cookie-consent-banner__settings")).toBeVisible();

  const metrics = await banner.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const buttons = Array.from(node.querySelectorAll(".app-cookie-consent-banner__actions > button")).map((button) => button.getBoundingClientRect());
    return {
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      maxButtonHeight: Math.max(...buttons.map((button) => button.height)),
      minButtonWidth: Math.min(...buttons.map((button) => button.width)),
    };
  });

  expect(metrics.left).toBeGreaterThanOrEqual(8);
  expect(metrics.right).toBeLessThanOrEqual(metrics.viewportWidth - 8);
  expect(metrics.bottom).toBeLessThanOrEqual(metrics.viewportHeight - 8);
  expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewportWidth + 1);
  expect(metrics.height).toBeLessThanOrEqual(isMobile ? Math.min(540, metrics.viewportHeight - 24) : 360);
  expect(metrics.maxButtonHeight).toBeLessThanOrEqual(64);
  expect(metrics.minButtonWidth).toBeGreaterThanOrEqual(isMobile ? 120 : 132);

  if (isMobile) {
    expect(metrics.top).toBeGreaterThan(metrics.viewportHeight * 0.28);
  } else {
    expect(metrics.width).toBeGreaterThanOrEqual(Math.min(620, metrics.viewportWidth - 24));
  }
});

test("main mobile and desktop views have scrollable output without mojibake", async ({ page, isMobile }) => {
  const views = isMobile ? ["home", "offline", "referral", "settings", "tools"] : ["home", "offline", "premium", "referral", "settings"];
  for (const view of views) {
    await page.goto(`/app/?view=${view}`);
    await expect(page.locator(`.context-display--${view}`)).toBeVisible();
    await expectNoMojibake(page);
    const metrics = await page.locator(".context-display").evaluate((node) => ({
      clientHeight: node.clientHeight,
      height: node.getBoundingClientRect().height,
      scrollHeight: node.scrollHeight,
    }));
    expect(metrics.scrollHeight).toBeGreaterThanOrEqual(metrics.clientHeight);
  }
});

test("regression: desktop offline controls are folded into the deck panel on the right", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout assertion");
  await page.goto("/app/?view=offline");
  await expect(page.locator(".context-display--offline")).toBeVisible();
  const panelBox = await page.locator(".offline-deck-list-v2").boundingBox();
  const summaryBox = await page.locator(".offline-deck-summary-v2").boundingBox();
  const controlsBox = await page.locator(".offline-hero-v2").boundingBox();
  expect(panelBox).not.toBeNull();
  expect(summaryBox).not.toBeNull();
  expect(controlsBox).not.toBeNull();
  expect(controlsBox!.x).toBeGreaterThan(summaryBox!.x + summaryBox!.width - 8);
  expect(controlsBox!.x + controlsBox!.width).toBeLessThanOrEqual(panelBox!.x + panelBox!.width + 2);
  expect(controlsBox!.y).toBeGreaterThanOrEqual(panelBox!.y + 12);
  expect(controlsBox!.y + controlsBox!.height).toBeLessThan(panelBox!.y + panelBox!.height);
  const actionDirection = await page.locator(".offline-hero-v2 .home-insights-v2__actions").evaluate((node) => getComputedStyle(node).flexDirection);
  expect(actionDirection).toBe("row");
});

test("regression: dashboard training balance uses the current week and does not max every bar", async ({ page }) => {
  const today = new Date();
  const dayKey = (offset: number) => {
    const date = new Date(today);
    date.setDate(today.getDate() - offset);
    return date.toISOString().slice(0, 10);
  };
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      lesson_limit: 2,
      practice_limit: 2,
      voice_limit: 2,
      lessons_today: 1,
      practice_today: 0,
      voice_today: 0,
      lesson_count: 42,
      practice_count: 42,
      word_game_count: 42,
      learned_words: 42,
      habit_log: {
        [dayKey(0)]: { login: true, complete: false, lessons: 1, practice: 0, voice: 0 },
        [dayKey(1)]: { login: true, complete: true, lessons: 1, practice: 1, voice: 0 },
        [dayKey(2)]: { login: true, complete: false, lessons: 0, practice: 1, voice: 0 },
        [dayKey(8)]: { login: true, complete: true, lessons: 7, practice: 7, voice: 7 },
      },
    },
  };
  await page.goto("/app/?view=dashboard");
  await expect(page.locator(".dashboard-rhythm-v2")).toBeVisible();
  const barRatios = await page.locator(".dashboard-rhythm-v2__bars span").evaluateAll((nodes) =>
    nodes.map((node) => {
      const row = node as HTMLElement;
      const bar = row.querySelector("b") as HTMLElement | null;
      const rowWidth = row.getBoundingClientRect().width;
      const barWidth = bar?.getBoundingClientRect().width || 0;
      return Number((barWidth / Math.max(1, rowWidth)).toFixed(2));
    }),
  );
  expect(barRatios.length).toBeGreaterThanOrEqual(5);
  expect(barRatios.filter((ratio) => ratio < 0.7).length).toBeGreaterThanOrEqual(3);
  expect(Math.max(...barRatios)).toBeLessThan(0.95);
});

test("regression: chat messages keep the speaker marker beside the bubble", async ({ page }) => {
  await page.goto("/app/?view=lesson");
  await page.locator(".lesson-empty-v2 button").click();
  await expect(page.locator(".chat-interface__group").first()).toBeVisible();
  const metrics = await page.locator(".chat-interface__group").first().evaluate((group) => {
    const meta = group.querySelector(".chat-interface__meta") as HTMLElement | null;
    const bubble = group.querySelector(".chat-interface__bubble") as HTMLElement | null;
    const metaBox = meta?.getBoundingClientRect();
    const bubbleBox = bubble?.getBoundingClientRect();
    return {
      metaRight: metaBox ? metaBox.x + metaBox.width : 0,
      bubbleX: bubbleBox?.x || 0,
      metaCenterY: metaBox ? metaBox.y + metaBox.height / 2 : 0,
      bubbleCenterY: bubbleBox ? bubbleBox.y + bubbleBox.height / 2 : 0,
      bubbleWidth: bubbleBox?.width || 0,
      content: bubble?.textContent || "",
    };
  });
  expect(metrics.metaRight).toBeLessThanOrEqual(metrics.bubbleX - 4);
  expect(Math.abs(metrics.metaCenterY - metrics.bubbleCenterY)).toBeLessThan(42);
  expect(metrics.bubbleWidth).toBeGreaterThan(240);
  expect(metrics.content).not.toMatch(/^NERIVA\s+/);
});

test("regression: chat user bubble does not duplicate the you label", async ({ page }) => {
  await page.goto("/app/?view=practice");
  await expect(page.locator(".context-display--practice")).toBeVisible();
  await page.locator(".composer-panel-v2 textarea").fill("Hello.");
  await page.locator(".composer-panel-v2 textarea").press("Enter");
  const userBubble = page.locator(".chat-interface__bubble--right").first();
  await expect(userBubble).toBeVisible();
  await expect(userBubble).toHaveText("Hello.");
});

test("regression: classic lesson restores an active prompt from the session after reload", async ({ page }) => {
  testSessionPayloadOverride = {
    ...sessionPayload,
    user: {
      ...sessionPayload.user,
      active_lesson_prompt: "Persisted lesson task after reload.",
      active_lesson_instruction: "Урок",
    },
  };
  await page.goto("/app/?view=lesson");
  await expect(page.locator(".context-display--lesson")).toBeVisible();
  await expect(page.locator(".chat-interface")).toContainText("Persisted lesson task after reload.");
  await expect(page.locator(".lesson-empty-v2")).toHaveCount(0);
});

test("regression: mobile awards header stays compact and mistakes open as list then practice screen", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");

  await page.goto("/app/?view=awards");
  await expect(page.locator(".awards-summary-v2")).toBeVisible();
  const awardsHeader = await page.locator(".awards-summary-v2").boundingBox();
  expect(awardsHeader).not.toBeNull();
  expect(awardsHeader!.height).toBeLessThanOrEqual(180);

  await page.goto("/app/?view=mistakes");
  await expect(page.locator(".mistake-layout-v2")).toBeVisible();
  await expect(page.locator(".mistake-dictionary-v2")).toBeVisible();
  await expect(page.locator(".mistake-practice-v2")).toHaveCount(0);
  await page.locator(".mistake-list-card-v2 button").first().click();
  await expect(page.locator(".mistake-practice-v2")).toBeVisible();
  await expect(page.locator(".mistake-dictionary-v2")).toHaveCount(1);
  await expect(page.locator(".mistake-dictionary-v2--practice")).toBeVisible();
  const practice = await page.locator(".mistake-practice-v2").boundingBox();
  expect(practice).not.toBeNull();
  expect(practice!.height).toBeGreaterThan(340);
  await page.locator(".mistake-practice-v2 input").fill("Correct phrase 1.");
  await page.locator(".mistake-practice-v2 button", { hasText: ru("check", "Check") }).click();
  await expect(page.locator(".mistake-dictionary-v2")).toBeVisible();
  await expect(page.locator(".mistake-dictionary-v2--practice")).toHaveCount(0);
  await expect(page.locator(".mistake-practice-v2")).toHaveCount(0);
});

test("regression: mobile cards expand to fit text in leaderboard notes and offline decks", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");

  const expectNoCardOverflow = async (selector: string) => {
    const overflows = await page.locator(selector).evaluateAll((nodes) =>
      nodes.slice(0, 6).map((node) => {
        const element = node as HTMLElement;
        return {
          text: element.innerText.slice(0, 80),
          height: element.getBoundingClientRect().height,
          scrollHeight: element.scrollHeight,
        };
      }).filter((item) => item.scrollHeight > item.height + 2),
    );
    expect(overflows).toEqual([]);
  };

  const expectPanelWrapsLastItem = async (panelSelector: string, itemSelector: string) => {
    const panelBox = await page.locator(panelSelector).boundingBox();
    const lastItemBox = await page.locator(itemSelector).last().boundingBox();
    expect(panelBox).not.toBeNull();
    expect(lastItemBox).not.toBeNull();
    expect(panelBox!.y + panelBox!.height).toBeGreaterThanOrEqual(lastItemBox!.y + lastItemBox!.height - 2);
  };

  await page.goto("/app/?view=leaderboard");
  await expect(page.locator(".context-display--leaderboard")).toBeVisible();
  await expect(page.locator(".context-display--leaderboard h2")).toContainText("Общий");
  await expect(page.locator(".leaderboard-select-v2")).toContainText("Общий");
  await expect(page.locator(".leaderboard-row-v2").first()).toContainText("баллов");
  await expect(page.locator(".leaderboard-row-v2").first()).not.toContainText("XP");
  await expectNoCardOverflow(".leaderboard-row-v2");
  const leaderboardClippedText = await page.locator(".leaderboard-row-v2").evaluateAll((nodes) =>
    nodes.flatMap((node, rowIndex) => {
      const row = (node as HTMLElement).getBoundingClientRect();
      return Array.from((node as HTMLElement).querySelectorAll<HTMLElement>("strong, em, small"))
        .filter((child) => {
          const box = child.getBoundingClientRect();
          return box.bottom > row.bottom + 2 || box.right > row.right + 2 || box.left < row.left - 2;
        })
        .map((child) => ({ rowIndex, text: child.textContent || "", rowBottom: row.bottom, childBottom: child.getBoundingClientRect().bottom }));
    }),
  );
  expect(leaderboardClippedText).toEqual([]);
  await expectPanelWrapsLastItem(".context-display--leaderboard .data-display", ".leaderboard-row-v2");

  await page.goto("/app/?view=roleplay");
  await expect(page.locator(".context-display--roleplay")).toBeVisible();
  await expectNoCardOverflow(".roleplay-grid-v2 button");
  await expectPanelWrapsLastItem(".context-display--roleplay .roleplay-view-v2", ".roleplay-grid-v2 button");

  await page.goto("/app/?view=phrasebook");
  await expect(page.locator(".context-display--phrasebook")).toBeVisible();
  await expectNoCardOverflow(".phrasebook-card-v2");

  await page.goto("/app/?view=settings");
  await expect(page.locator(".settings-social-card-v2")).toBeVisible();
  await expectNoCardOverflow(".settings-social-card-v2");
  const settingsSocialOverflow = await page.locator(".settings-social-card-v2, .settings-social-links-v2").evaluateAll((nodes) =>
    nodes.map((node) => {
      const element = node as HTMLElement;
      return {
        text: element.innerText.slice(0, 80),
        width: element.getBoundingClientRect().width,
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      };
    }).filter((item) => item.width > 0 && item.scrollWidth > item.clientWidth + 2),
  );
  expect(settingsSocialOverflow).toEqual([]);

  await page.goto("/app/?view=vocabulary");
  await expect(page.locator(".context-display--vocabulary")).toBeVisible();
  await expect(page.getByText("самолётостроение")).toBeVisible();
  await expectNoCardOverflow(".vocabulary-card-v2");

  await page.goto("/app/?view=level");
  await expect(page.locator(".context-display--level")).toBeVisible();
  await expect(page.locator(".level-answer-skip-v2")).toHaveText("Skip");
  await expect(page.locator(".level-answer-skip-v2")).not.toHaveText("Раздел");
  const skipTextFits = await page.locator(".level-answer-skip-v2 > span").last().evaluate((node) => {
    const element = node as HTMLElement;
    return element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1;
  });
  expect(skipTextFits).toBe(true);
  await expectNoCardOverflow(".trainer-display");

  await page.goto("/app/?view=offline");
  await expect(page.locator(".context-display--offline")).toBeVisible();
  await expectNoCardOverflow(".offline-deck-grid-v2 article");
});

test("regression: leaderboard language selector opens above the panel", async ({ page }) => {
  await page.goto("/app/?view=leaderboard");
  await expect(page.locator(".context-display--leaderboard")).toBeVisible();
  const select = page.locator(".context-display--leaderboard .leaderboard-select-v2").first();
  await expect(select).toBeVisible();
  await select.click();
  const listbox = select.locator(".animated-select-v2__menu");
  await expect(listbox).toBeVisible();
  const zIndex = await listbox.evaluate((node) => Number(getComputedStyle(node).zIndex || 0));
  expect(zIndex).toBeGreaterThanOrEqual(40);
});

test("regression: desktop leaderboard uses the document scroll without a nested context window", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop scroll assertion");
  await page.goto("/app/?view=leaderboard");
  await expect(page.locator(".context-display--leaderboard")).toBeVisible();
  await expect(page.locator(".context-display--leaderboard")).toHaveCSS("overflow-y", "visible");
  await expect(page.locator(".leaderboard-row-v2")).toHaveCount(10);
  await page.locator(".leaderboard-row-v2").last().scrollIntoViewIfNeeded();
  await expect(page.locator(".leaderboard-row-v2").last()).toBeInViewport();
});


test("regression: mobile leaderboard stays readable above bottom menu", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile layout assertion");
  await page.goto("/app/?view=leaderboard");
  await expect(page.locator(".context-display--leaderboard")).toBeVisible();
  await expect(page.locator(".leaderboard-row-v2")).toHaveCount(10);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const lastRow = page.locator(".leaderboard-row-v2").last();
  await expect(lastRow).toBeVisible();
  const rowBox = await lastRow.boundingBox();
  const navBox = await page.locator(".mobile-bottom-nav-v2").boundingBox();
  expect(rowBox).not.toBeNull();
  expect(navBox).not.toBeNull();
  expect(rowBox!.y + rowBox!.height).toBeLessThanOrEqual(navBox!.y - 4);
  const scrollMetrics = await page.evaluate(() => ({
    windowScrollY: window.scrollY,
    overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
  }));
  expect(scrollMetrics.windowScrollY).toBeGreaterThanOrEqual(0);
  expect(scrollMetrics.overflowX).toBeLessThanOrEqual(1);
});

test("prints vocabulary as ordered folding sheets", async ({ page }) => {
  await mockApi(page);
  await page.goto("/app/?view=vocabulary");
  await page.getByRole("button", { name: /Print word cards|Печатные карточки/ }).click();
  const sheets = page.locator("[data-word-card-sheet]");
  await expect(sheets).toHaveCount(2);
  await expect(sheets.first()).toHaveAttribute("width", "1240");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "PNG 2" }).click();
  expect((await download).suggestedFilename()).toBe("NERIVA-A4-2.png");
  const layout = page.getByRole("combobox", { name: /Layout|Раскладка/ });
  await layout.selectOption("cut");
  await expect(sheets).toHaveCount(2);
  await page.locator(".word-card-print summary").click();
  for (const checkbox of (await page.locator(".word-card-print__selection input").all()).slice(6)) {
    await checkbox.uncheck();
  }
  await expect(sheets).toHaveCount(1);
});

test("exports twelve folding cards as two A4 PDF pages", async ({ page }, testInfo) => {
  await mockApi(page);
  const words = ["train", "ticket", "map", "hotel", "bus", "gate", "taxi", "bag", "ship", "seat", "port", "road"];
  await page.route("**/api/vocabulary**", (route) => route.fulfill({ json: {
    items: words.map((word, index) => ({ id: String(index), word, translation: "перевод" })),
    page: 0, page_size: 20, total: words.length, total_pages: 1,
  } }));
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto("/app/?view=vocabulary");
  await page.getByRole("button", { name: /Print word cards|Печатные карточки/ }).click();
  await expect(page.locator("[data-word-card-sheet]")).toHaveCount(2);
  await page.getByRole("button", { name: /Print \/ PDF|Печать \/ PDF/ }).click();

  const frame = page.locator(".word-card-print__frame");
  const sheets = frame.contentFrame().locator(".sheet");
  await expect(sheets).toHaveCount(2);
  for (const [index, word] of words.entries()) {
    await expect(sheets.nth(Math.floor(index / 6)).getByText(word, { exact: true })).toHaveCount(1);
  }

  const document = await frame.getAttribute("srcdoc");
  if (!document) throw new Error("The print frame is missing its document");
  const printPage = await page.context().newPage();
  try {
    const printURL = new URL("/app/word-cards-print-test", page.url()).href;
    await printPage.route(printURL, (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: document }));
    await printPage.goto(printURL);
    const pdf = await printPage.pdf({ path: testInfo.outputPath("NERIVA-A4.pdf"), preferCSSPageSize: true, printBackground: true });
    const pageBoxes = [...pdf.toString("latin1").matchAll(/\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/g)];
    expect(pageBoxes).toHaveLength(2);
    for (const [, width, height] of pageBoxes) {
      expect(Math.abs(Number(width) - 595.28)).toBeLessThan(1);
      expect(Math.abs(Number(height) - 841.89)).toBeLessThan(1);
    }
  } finally {
    await printPage.close();
  }
});

test("keeps A4 word-card PDF pages and text inside their cut and fold lines", async ({ page }, testInfo) => {
  const localOrigin = new URL(testInfo.project.use.baseURL!).origin;
  await page.context().route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === localOrigin && !url.pathname.startsWith("/api/")
      ? route.fallback() : route.abort();
  });
  const translations = ["поезд", "билет", "карта", "гостиница", "вокзал", "станция", "порт"];
  const words = ["café", "ticket", "mappa", "hôtel", "Bahnhof", "estación", "port"];
  type Item = { id: string; word: string; translation: string; example?: string };
  let items: Item[] = words.map((word, index) => ({
    id: index < 2 ? "shared-id" : String(index), word, translation: translations[index],
  }));
  await page.route("**/api/vocabulary**", (route) => route.fulfill({ json: {
    items, page: 0, page_size: 20, total: items.length, total_pages: 1,
  } }));
  await page.addInitScript(() => { window.print = () => {}; });
  const preview = page.locator("[data-word-card-sheet]");
  const printButton = page.getByRole("button", { name: /Print \/ PDF|Печать \/ PDF/ });
  const openPreview = async () => {
    await page.goto("/app/?view=vocabulary");
    await page.getByRole("button", { name: /Print word cards|Печатные карточки/ }).click();
  };
  const verifyPdf = async (name: string, layout: "fold" | "cut", expected: Item[][], title: string) => {
    await expect(preview).toHaveCount(expected.length);
    await printButton.click();
    const frame = page.locator(".word-card-print__frame");
    const pages = frame.contentFrame().locator(".sheet");
    await expect(pages).toHaveCount(expected.length);
    for (const [index, cards] of expected.entries()) {
      await expect(pages.nth(index)).toContainText(title);
      await expect(pages.nth(index).locator(".card")).toHaveCount(cards.length);
      const htmlLines = (await pages.nth(index).locator("span").allTextContents()).join("").replace(/\s+/gu, "");
      for (const card of cards) {
        for (const value of [card.word, card.translation, card.example]) {
          if (value) expect(htmlLines).toContain(value.replace(/\s+/gu, ""));
        }
      }
    }
    const doc = await frame.getAttribute("srcdoc");
    if (!doc) throw new Error("The print frame is missing its document");
    // Simulate returning from the system dialog before attempting another export.
    await frame.evaluate((element) => {
      (element as HTMLIFrameElement).contentWindow!.dispatchEvent(new Event("afterprint"));
    });
    await expect(frame).toHaveCount(0);

    const printPage = await page.context().newPage();
    try {
      const url = new URL("/app/word-cards-pdf-geometry-test", page.url()).href;
      await printPage.route(url, (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: doc }));
      await printPage.goto(url);
      const geometry = await printPage.locator(".sheet").evaluateAll((sheets) => sheets.map((sheet) =>
        [...sheet.querySelectorAll<HTMLElement>(".card")].map((card) => ({
          // CSS uses 96 px/in. PDF page coordinates use points (72/in).
          x: card.offsetLeft * .75, y: card.offsetTop * .75,
          width: card.getBoundingClientRect().width * .75,
          height: card.getBoundingClientRect().height * .75,
        })),
      ));
      const pdfPath = testInfo.outputPath(`${name}.pdf`);
      const pdf = await printPage.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
      const pageBoxes = [...pdf.toString("latin1").matchAll(/\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/g)];
      expect(pageBoxes).toHaveLength(expected.length);
      for (const [, width, height] of pageBoxes) {
        expect(Math.abs(Number(width) - 595.28)).toBeLessThan(1);
        expect(Math.abs(Number(height) - 841.89)).toBeLessThan(1);
      }
      if (process.env.NERIVA_VERIFY_PRINT_PDF === "1") {
        const detailsPath = testInfo.outputPath(`${name}.json`);
        writeFileSync(detailsPath, JSON.stringify({ expected, geometry, layout, title }));
        execFileSync(process.env.NERIVA_PDF_PYTHON || "python", [
          "-B", resolve(process.cwd(), "e2e/check-word-card-pdf.py"), pdfPath, detailsPath,
        ], { stdio: "pipe" });
      }
    } finally {
      await printPage.close();
    }
  };

  await openPreview();
  await verifyPdf("fold-seven", "fold", [items.slice(0, 6), items.slice(6)], "Разрезать и сложить");
  await page.getByText("Выбрать слова", { exact: true }).click();
  const cards = page.locator(".word-card-print__selection input");
  await cards.nth(6).uncheck();
  await verifyPdf("fold-six", "fold", [items.slice(0, 6)], "Разрезать и сложить");
  for (const checkbox of (await cards.all()).slice(1, 6)) await checkbox.uncheck();
  await verifyPdf("fold-one", "fold", [items.slice(0, 1)], "Разрезать и сложить");

  const long = {
    id: "long", word: "Überraschungsverhältnismäßigkeit".repeat(6),
    translation: "précision extraordinaire", example: "Un exemple concis pour la carte.",
  };
  const tooLong = { id: "too-long", word: "Z".repeat(3500), translation: "не помещается" };
  items = [items[0], items[1], long, tooLong, items[2]];
  await useInterfaceLanguage(page, "en");
  await openPreview();
  await expect(page.getByText("Too long even on a separate sheet", { exact: false })).toHaveCount(1);
  const expected = [items.slice(0, 2), [long], [items[4]]];
  await verifyPdf("fold-long", "fold", expected, "Cut and fold");
  await page.getByRole("combobox", { name: "Layout" }).selectOption("cut");
  await verifyPdf("cut-long", "cut", expected, "Cut out");
});

test("collects dictionary pages and prints their words as text", async ({ page }) => {
  await page.route("**/api/vocabulary**", (route) => {
    const index = Number(new URL(route.request().url()).searchParams.get("page") || 0);
    return route.fulfill({ json: {
      items: [{ id: String(index), word: index ? "ticket" : "train", translation: "перевод" }],
      page: index, page_size: 1, total: 2, total_pages: 2,
    } });
  });
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto("/app/?view=vocabulary");
  const set = page.locator(".vocabulary-print-collection");
  const add = set.getByRole("button", { name: "Добавить страницу в набор" });
  await add.click();
  await page.locator(".vocabulary-arrow-v2").last().click();
  await expect(page.locator(".vocabulary-card-v2")).toContainText("ticket");
  await add.click();
  await expect(set).toContainText("Карточек в наборе: 2");
  await set.getByRole("button", { name: "Печатные карточки" }).click();
  await set.getByRole("button", { name: "Печать / PDF" }).click();
  const sheet = page.frameLocator(".word-card-print__frame").locator(".sheet");
  await expect(sheet.getByText("train", { exact: true })).toBeVisible();
  await expect(sheet.getByText("ticket", { exact: true })).toBeVisible();
});
