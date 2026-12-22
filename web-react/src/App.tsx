import type { ComponentType, CSSProperties, FormEvent, ReactNode } from "react";
import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ClipboardEvent } from "react";
import { createPortal } from "react-dom";
import type { LucideProps } from "lucide-react";
import {
  Award,
  AlertCircle,
  Activity,
  BarChart3,
  Bookmark,
  BookOpen,
  Bot,
  Brain,
  Bug,
  CalendarDays,
  Check,
  CheckCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Gamepad2,
  CircleDollarSign,
  Clock,
  Download,
  Flame,
  Crown,
  Diamond,
  FileImage,
  FileAudio,
  Image as ImageIcon,
  Languages,
  LayoutDashboard,
  ListChecks,
  MessageCircle,
  Mic,
  PenLine,
  Play,
  Pencil,
  RefreshCw,
  Repeat2,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Plus,
  Target,
  Trash2,
  Trophy,
  Users,
  Volume2,
  Wand2,
  WifiOff,
  X,
} from "lucide-react";

declare global {
  interface Window {
    dataLayer?: unknown[];
    ym?: (...args: unknown[]) => void;
  }
}
import { ApiError, api, apiForm, logout, ordinaryLessonAttemptId, ordinaryLessonHeaders } from "./lib/api";
import { captureTelegramMiniAppLaunch, notifyTelegramMiniAppReady } from "./lib/telegramMiniAppLaunch";
import {
  applyNotes, applySession, BROWSER_AUTH_CHANGE_KEY, browserAuthMarker, closeSession, isBrowserAuthCurrent,
  notesOwner, publishBrowserAuthChange, type SessionChange, type SessionScope,
} from "./lib/scopedSession";
import type {
  AiTutorResponse,
  AiTutorCompletedLesson,
  AiTutorCompletedLessonsResponse,
  AiTutorStep,
  ChatMessage,
  ChoiceOption,
  LanguageOption,
  LeaderboardEntry,
  LevelQuestion,
  MistakeItem,
  NavItem,
  PhrasebookItem,
  PremiumPlan,
  SessionData,
  SpellingChallenge,
  TranslatorResult,
  UserProfile,
  ViewId,
  VocabularyItem,
  VocabularyPage,
  WordChallenge,
} from "./lib/types";
import { asText, compactNumber, percent, prettyDate } from "./lib/format";
import { learningTopicCopy } from "./lib/learningTopicCopy";
import { appCopy, appNavDescription, cleanAppText, normalizeAppLocale, translateViewDetails } from "./lib/i18n";
import { cn } from "./lib/utils";
import { Button } from "./components/ui/button";
import { LearningNavigation } from "./components/LearningNavigation";
import { WordCardPrint } from "./components/WordCardPrint";
import { TodayReview } from "./components/TodayReview";
import { LessonTextFeedback, pickOrdinaryLessonCorrection } from "./components/LessonTextFeedback";
import { canCheckLessonText, readLessonTextRetry, requestLessonTextRetry, type LessonTextRetryAction } from "./lib/lessonTextRetry";
import { enrollLessonTextTransfer } from "./lib/lessonTextTransfer";
import { recordLearningEvent, recordScenarioChoice } from "./lib/learningEvents";
import { TextPractice } from "./components/TextPractice";
import { LearningGames } from "./components/LearningGames";
import { TravelRoute } from "./components/TravelRoute";
import { OfflineReview, offlineCardIDs, saveOfflineCards, clearOfflineOwner, selectOfflineOwner, syncOfflineCards } from "./components/OfflineReview";
import { MistakeTransfer } from "./components/MistakeTransfer";
import { buildMistakeTransfer, type MistakeTransferTask } from "./lib/mistakeTransfer";
import { pwaUsesRussian } from "./components/PwaInstall";
import ChatComponent, { type ChatConfig } from "./components/ui/chat-interface";
import { InstagramIcon, TelegramIcon, TikTokIcon, YouTubeIcon } from "./components/BrandIcons";
import { VoiceInput } from "./components/ui/voice-input";
import { AudioWaveButton } from "./components/ui/audio-wave-button";
import { AnimatedThemeToggle } from "./components/ui/animated-theme-toggle";
import { Slider } from "./components/ui/interfaces-slider";
import MorphingArrowButton from "./components/ui/morphing-arrow-button";
import { MorphButton } from "./components/ui/morph-button";
import LogoutButton from "./components/ui/logout-button";
import OTPDialog from "./components/ui/otpdialog";
import type { SignInMode, Testimonial } from "./components/ui/sign-in";
import NotFoundPage from "./components/ui/404-page-not-found";
import { AudioUploadCard } from "./components/ui/audio-upload-card";
import { PasswordInputField } from "./components/ui/password-input";
import { Spinner } from "./components/ui/spinner";
import { useFileUpload } from "./components/ui/file-upload";
import { Calendar } from "./components/ui/calendar-rac";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "./components/ui/dialog";
import { usePlatform, usePlatformAttribute } from "./lib/platform";

// Страница входа (вместе с WebGL/three.js-сценой) подгружается лениво —
// чанк canvas (~879 KB) не попадает в первую загрузку приложения.
import TrialLesson from "./components/TrialLesson";
const OwnerOverview = lazy(() => import("./components/OwnerOverview"));
const SignInPage = lazy(async () => {
  const module = await import("./components/ui/sign-in");
  return { default: module.SignInPage };
});

type Theme = "light" | "dark";
type ApiRecord = Record<string, unknown>;
type StatusKind = "ok" | "error" | "info";
type LucideIcon = ComponentType<LucideProps>;
type ToolMode = "translator" | "voice" | "image";
type TrainerTone = "success" | "warning" | "info";


const poliglotSocialLinks = [
  { name: "YouTube", href: "https://www.youtube.com/@neriva_app", label: "Open NERIVA on YouTube", Icon: YouTubeIcon },
  { name: "Instagram", href: "https://www.instagram.com/neriva.ru", label: "Open NERIVA on Instagram", Icon: InstagramIcon },
  { name: "TikTok", href: "https://tiktok.com/@nerivaru", label: "Open NERIVA on TikTok", Icon: TikTokIcon },
  { name: "Telegram", href: "https://t.me/NERIVAapp_bot", label: "Open NERIVA on Telegram", Icon: TelegramIcon },
] as const;

const dailyQuestTarget = {
  lesson: 2,
  practice: 3,
  roleplay: 1,
  pronunciation: 1,
  vocabulary: 1,
  mistakes: 1,
  listening: 2,
} as const;

function dailyQuestProgress(value: unknown, target: number) {
  const count = Math.floor(Number(value || 0));
  if (!Number.isFinite(count) || count <= 0) return 0;
  return Math.min(count, target);
}

type PronunciationProblem = {
  word?: string;
  spoken?: string;
  confidence?: number;
  issue?: string;
  tip?: string;
  expected_sound?: string;
  heard_sound?: string;
};

type PronunciationAssessment = {
  expected?: string;
  spoken?: string;
  score?: number;
  accent_strength?: number;
  fluency?: number;
  similarity?: number;
  average_confidence?: number;
  confidence_source?: string;
  speech_rate_wpm?: number;
  problem_words?: PronunciationProblem[];
  phoneme_issues?: PronunciationProblem[];
  tips?: string[];
  feedback?: string;
  stress?: string;
  rhythm?: string;
  intonation?: string;
  corrected_text?: string;
  audio_model?: string;
};

type StoredPronunciationAssessment = PronunciationAssessment & {
  createdAt?: string;
  id?: string;
};

type TrainerResult = {
  tone: TrainerTone;
  title: string;
  body: string;
  selectedId?: string;
  correctId?: string;
  record?: ApiRecord;
  mode?: "words" | "word-game" | "spelling" | "level" | "mistakes";
};

type AwardInfo = {
  level: number;
  rank: string;
  story: string;
};

type LeaderboardMeta = {
  language: string;
  languageName: string;
};

type PaymentState = {
  plan: PremiumPlan;
  info?: ApiRecord | null;
};

type PremiumPlanFeature = {
  text: string;
  locked?: boolean;
  highlight?: boolean;
};

type PaymentNotice = {
  kind: "success" | "not-found";
  title: string;
  description: string;
  planTitle?: string;
  period?: string;
  premiumUntil?: string;
  amount?: string;
};

type PaymentHistoryItem = {
  id: string;
  date: string;
  plan: string;
  period: string;
  amount: string;
  method: string;
  status: string;
};

type PhrasebookSource = NonNullable<PhrasebookItem["source"]>;

type HabitDay = {
  login?: boolean;
  complete?: boolean;
  claimed?: boolean;
  claimedAt?: string;
  lessons?: number;
  practice?: number;
  voice?: number;
};

type DailyBonusNotice = {
  xp: number;
  streak: number;
};

type XPGainNotice = {
  xp: number;
  total?: number;
  title?: string;
};

type MistakeCategory = "grammar" | "word-order" | "vocabulary" | "politeness" | "spelling";
type AiTutorFeedbackState = NonNullable<AiTutorResponse["feedback"]>;
type TutorRestoreState = "checking" | "empty" | "failed";

type TelegramCodeRequest = {
  token: string;
  botURL: string;
  expiresAt: string;
};

type TutorLessonWord = {
  id: string;
  word: string;
  translation: string;
  context?: string;
  example?: string;
  example_translation?: string;
  part_of_speech?: string;
  topic?: string;
  level?: string;
  audio_text?: string;
};

type TutorChoiceOption = {
  id: string;
  text: string;
  label?: string;
  why?: string;
  skill?: string;
  quality?: string;
  avoid?: boolean;
};

type TutorAnswerVariant = {
  id: string;
  label?: string;
  text: string;
  why?: string;
  level?: string;
  use_case?: string;
  avoid?: boolean;
};

type TutorLessonChoice = {
  prompt?: string;
  options?: TutorChoiceOption[];
  correct_answer_id?: string;
  feedback?: string;
};

type TutorLessonStep = {
  code: string;
  title: string;
  summary?: string;
};

type TutorTeachingPoint = {
  title?: string;
  pattern?: string;
  scene_order?: string[];
  explanation?: string;
  model_answer?: string;
};

type TutorFinalWordCheck = {
  prompt?: string;
  items?: TutorLessonChoice[];
  required_correct?: number;
  summary_pass?: string;
  summary_retry?: string;
};

type TutorSummaryBlock = {
  can_say?: string;
  strong_items?: string[];
  weak_items?: string[];
  next_review?: string;
};

type TutorLesson = {
  id: string;
  title: string;
  level: string;
  topic: string;
  variant_code?: string;
  variant_title?: string;
  focus_skill?: string;
  success_criteria?: string[];
  lesson_number?: number;
  course_size?: number;
  learning_language: string;
  interface_language: string;
  duration_minutes?: number;
  goal?: string;
  can_do?: string;
  scenario?: string;
  teaching_point?: TutorTeachingPoint;
  final_word_check?: TutorFinalWordCheck;
  tutor_summary?: TutorSummaryBlock;
  steps?: TutorLessonStep[];
  words?: TutorLessonWord[];
  grammar_title?: string;
  grammar?: string;
  mini_explanation?: string;
  choice?: TutorLessonChoice;
  checks?: TutorLessonChoice[];
  writing_task?: string;
  writing_expected?: string[];
  answer_variants?: TutorAnswerVariant[];
  listening_task?: string;
  listening_text?: string;
  listening_question?: string;
  listening_expected?: string[];
  pronunciation_text?: string;
  dialogue?: string[];
  dialogue_prompt?: string;
  dialogue_goal?: string;
  dialogue_variants?: TutorAnswerVariant[];
  review?: TutorLessonWord[];
  review_summary?: string[];
  srs?: {
    again?: string;
    hard?: string;
    good?: string;
    easy?: string;
  };
  next_actions?: string[];
  source?: string;
};

type TutorCompletedLessonRecord = {
  id: string;
  lessonId?: string;
  sessionId?: string;
  title: string;
  topic: string;
  level: string;
  completedAt: string;
  aiLesson?: AiTutorStep["lesson"];
  lesson?: TutorLesson;
};

function tutorStableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function tutorStableShuffle<T>(items: T[], seed: string) {
  const result = [...items];
  let state = tutorStableHash(seed) || 1;
  for (let index = result.length - 1; index > 0; index -= 1) {
    state = Math.imul(state ^ (state >>> 13), 1103515245) + 12345;
    const swapIndex = Math.abs(state) % (index + 1);
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

type TutorStageId = "words" | "explain" | "choice" | "writing" | "listening" | "pronunciation" | "dialogue" | "final-check" | "assessment" | "review";
type TutorFeedbackTone = "idle" | "success" | "error";
type TutorProgressSnapshot = {
  lessonId: string;
  currentStageIndex: number;
  unlockedStageIndex: number;
  wordQuizIndex: number;
  wordQuizSelection: string;
  wordQuizAttempts: number;
  wordQuizResults: Array<{ id: string; word: string; answer: string; attempts: number }>;
  choiceCheckIndex: number;
  choiceCheckResults: Array<{ id: string; answer: string }>;
  choiceSelection: string;
  finalCheckIndex: number;
  finalCheckSelection: string;
  finalCheckResults: Array<{ id: string; answer: string }>;
  tutorDraft: string;
  srsSelection: string;
  feedback: string;
  feedbackTone: TutorFeedbackTone;
  tutorPronunciation: PronunciationAssessment | null;
  tutorPronunciationCorrection: string;
  pendingAdvanceNote: string;
  completedNotes: Record<string, string>;
};

type TurnstileAPI = {
  render: (
    target: HTMLElement,
    options: {
      sitekey: string;
      callback?: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    },
  ) => string;
  reset?: (widgetID?: string) => void;
  remove?: (widgetID?: string) => void;
};

type RoleplayScenario = {
  id: string;
  title: string;
  description: string;
  opening: string;
  goal: string;
  learnerRole: string;
  aiRole: string;
  difficulty: string;
  icon: LucideIcon;
};

type OfflineDeckItem = {
  id: string;
  title: string;
  answer?: string;
  example?: string;
  source: "vocabulary" | "mistakes" | "phrasebook";
};

const legacyAwardRanks: Record<string, string[]> = {
  en: [
    "Alphabet Spark", "Word Collector", "Phrase Hunter", "Conversation Scout", "Polyglot Apprentice",
    "Lexicon Keeper", "Small Talk Master", "Grammar Pathfinder", "Phrase Alchemist", "Confident Speaker",
    "Speech Traveler", "Dialogue Builder", "Language Navigator", "Cultural Envoy", "Polyglot Strategist",
    "Accent Hunter", "Living Speech Master", "Language Architect", "Translation Legend", "Supreme Polyglot",
  ],
  ru: [
    "Искра алфавита", "Собиратель слов", "Охотник за фразами", "Разведчик диалога", "Ученик полиглота",
    "Хранитель словаря", "Мастер живой беседы", "Следопыт грамматики", "Алхимик фраз", "Уверенный спикер",
    "Путешественник речи", "Строитель диалогов", "Языковой навигатор", "Посол культур", "Полиглот-стратег",
    "Ловец акцентов", "Мастер живой речи", "Архитектор языка", "Легенда перевода", "Верховный полиглот",
  ],
};

const legacyAwardStories: Record<string, string[]> = {
  en: [
    "The Rosetta Stone carried one message in three scripts, helping scholars hear ancient Egypt again.",
    "In Nineveh, Ashurbanipal gathered thousands of clay tablets; his library shows how memory survives when words are collected.",
    "On the Silk Road, merchants learned greetings, prices, and promises in many languages; one useful phrase could open a city gate.",
    "Interpreters in ancient ports stood between ships and markets, turning suspicion into trade one sentence at a time.",
    "In Baghdad's House of Wisdom, scholars translated Greek, Persian, Syriac, and Sanskrit works, letting knowledge sit at one table.",
    "Medieval glossaries placed difficult words beside familiar ones, like small maps for readers crossing into another language world.",
    "Travelers such as Ibn Battuta learned how to ask for water, shelter, and news; everyday speech carried them farther than royal letters.",
    "Al-Kindi studied letter frequencies and helped create cryptanalysis, proving that grammar and patterns can unlock hidden messages.",
    "Renaissance translators connected old books with new readers; a good translation could turn distant philosophy into a living conversation.",
    "Gutenberg's press made books travel faster than any teacher could walk, giving learners a steady voice to return to.",
    "Zheng He's fleets carried interpreters across the Indian Ocean, turning harbors into meeting places of stories, goods, and names.",
    "King Sejong supported Hangul so more people could read and write; an alphabet can be an act of care for ordinary voices.",
    "When Champollion read Egyptian hieroglyphs, silent monuments began to speak again, bringing centuries back into the room.",
    "L. L. Zamenhof created Esperanto hoping strangers might meet more gently; even an invented language can carry a dream of peace.",
    "The Navajo Code Talkers used a living language to protect messages in World War II, showing that culture can become strategy.",
    "Swahili grew through coastal trade with Arabic, Bantu, Persian, and Portuguese echoes; an accent can be a shore where histories meet.",
    "Nushu, the women's script of Hunan, carried songs, letters, and friendship; some languages survive because people need their own door to speak.",
    "Sequoyah's Cherokee syllabary let a nation print newspapers and letters in its own signs; one alphabet can become a house for memory.",
    "The Universal Declaration of Human Rights became one of the most translated documents on Earth, helping a shared promise reach many homes.",
    "Unicode gave digital space to scripts from across the planet; today many alphabets can stand together on one screen.",
  ],
  ru: [
    "Розеттский камень сохранил одно послание в трех письменностях и помог ученым снова услышать Древний Египет.",
    "В Ниневии Ашшурбанипал собрал тысячи глиняных табличек; его библиотека показывает, как память живет, когда слова берегут.",
    "На Шелковом пути купцы учили приветствия, цены и обещания на разных языках; одна полезная фраза могла открыть городские ворота.",
    "Переводчики древних портов стояли между кораблями и рынками, превращая недоверие в торговлю по одному предложению за раз.",
    "В багдадском Доме мудрости переводили греческие, персидские, сирийские и санскритские тексты, сажая знания за один стол.",
    "Средневековые глоссарии ставили трудные слова рядом с знакомыми, как маленькие карты для перехода в другой языковой мир.",
    "Путешественники вроде Ибн Баттуты учились просить воду, ночлег и новости; обычная речь несла их дальше царских писем.",
    "Аль-Кинди изучал частоты букв и помог создать криптоанализ, доказав, что грамматика и узоры открывают скрытые сообщения.",
    "Переводчики Возрождения связывали старые книги с новыми читателями; хороший перевод превращал далекую философию в живой разговор.",
    "Печатный станок Гутенберга заставил книги путешествовать быстрее любого учителя и дал ученикам голос, к которому можно возвращаться.",
    "Флотилии Чжэн Хэ брали переводчиков через Индийский океан, превращая гавани во встречи историй, товаров и имен.",
    "Король Седжон поддержал хангыль, чтобы больше людей могли читать и писать; алфавит может быть заботой об обычных голосах.",
    "Когда Шампольон прочитал египетские иероглифы, молчавшие памятники снова заговорили и вернули века в нашу комнату.",
    "Л. Л. Заменгоф создал эсперанто с надеждой, что незнакомцы будут встречаться мягче; даже придуманный язык может нести мечту о мире.",
    "Навахо-кодовые радисты использовали живой язык для защиты сообщений во Второй мировой войне и показали, что культура может стать стратегией.",
    "Суахили рос на прибрежной торговле с отголосками арабских, банту, персидских и португальских слов; акцент бывает берегом встречи историй.",
    "Нюйшу, женское письмо Хунани, хранило песни, письма и дружбу; некоторые языки выживают, потому что людям нужна своя дверь для речи.",
    "Слоговая азбука чероки Секвойи позволила народу печатать газеты и письма своими знаками; один алфавит может стать домом памяти.",
    "Всеобщая декларация прав человека стала одним из самых переводимых документов на Земле и помогла общей надежде дойти до многих домов.",
    "Unicode дал цифровое место письменностям всей планеты; сегодня многие алфавиты могут стоять рядом на одном экране.",
  ],
};

const navItems: NavItem[] = [
  { id: "home", label: "Сегодня", shortLabel: "Сегодня", group: "learn", description: "Daily command center", icon: LayoutDashboard, accent: "blue" },
  { id: "tutor", label: "AI Репетитор", shortLabel: "Tutor", group: "learn", description: "One guided lesson", icon: Sparkles, accent: "gold" },
  { id: "words", label: "Learn words", shortLabel: "Words", group: "words", description: "New vocabulary", icon: Brain, accent: "violet" },
  { id: "word-game", label: "Review game", shortLabel: "Review", group: "words", description: "Multiple choice", icon: Repeat2, accent: "blue" },
  { id: "games", label: "Games", group: "words", description: "Context, matching and spelling", icon: Gamepad2, accent: "violet" },
  { id: "pronunciation", label: "Pronunciation", shortLabel: "Pronounce", group: "learn", description: "Voice heatmap", icon: Activity, accent: "blue" },
  { id: "shadowing", label: "Listening", shortLabel: "Listen", group: "learn", description: "Repeat and score", icon: Volume2, accent: "mint" },
  { id: "lesson", label: "Lesson", shortLabel: "Lesson", group: "learn", description: "AI micro lesson", icon: BookOpen, accent: "indigo" },
  { id: "practice", label: "Practice", shortLabel: "Practice", group: "learn", description: "Conversation coach", icon: MessageCircle, accent: "teal" },
  { id: "roleplay", label: "Roleplay", shortLabel: "Roleplay", group: "learn", description: "AI scenarios", icon: Sparkles, accent: "violet" },
  { id: "spelling", label: "Spelling", shortLabel: "Spell", group: "words", description: "Type from memory", icon: PenLine, accent: "rose" },
  { id: "vocabulary", label: "Vocabulary", shortLabel: "Vocab", group: "words", description: "Saved words", icon: ListChecks, accent: "teal" },
  { id: "phrasebook", label: "Notes", shortLabel: "Notes", group: "words", description: "Saved lesson notes", icon: Bookmark, accent: "gold" },
  { id: "offline", label: "Offline decks", shortLabel: "Offline", group: "words", description: "PWA mini decks", icon: WifiOff, accent: "mint" },
  { id: "level", label: "Level test", shortLabel: "Level", group: "growth", description: "CEFR assessment", icon: Target, accent: "gold" },
  { id: "progress", label: "Progress", shortLabel: "Stats", group: "growth", description: "XP and streak", icon: BarChart3, accent: "indigo" },
  { id: "awards", label: "Awards", shortLabel: "Awards", group: "growth", description: "20 trophy ranks", icon: Trophy, accent: "gold" },
  { id: "leaderboard", label: "Leaderboard", shortLabel: "Ranks", group: "growth", description: "Compare learners", icon: Star, accent: "violet" },
  { id: "limits", label: "Limits", shortLabel: "Limits", group: "account", description: "Daily usage", icon: ShieldCheck, accent: "rose" },
  { id: "mistakes", label: "Mistakes", shortLabel: "Errors", group: "account", description: "Repair drills", icon: Search, accent: "rose" },
  { id: "tools", label: "Tools", shortLabel: "Tools", group: "account", description: "Translate and convert", icon: Wand2, accent: "teal" },
  { id: "dashboard", label: "Teacher dashboard", shortLabel: "Dashboard", group: "account", description: "Progress and ops", icon: BarChart3, accent: "indigo" },
  { id: "referral", label: "Referrals", shortLabel: "Invite", group: "account", description: "Invite rewards", icon: Users, accent: "mint" },
  { id: "premium", label: "Premium", shortLabel: "Plans", group: "account", description: "Plans and payments", icon: Crown, accent: "gold" },
  { id: "settings", label: "Settings", shortLabel: "Settings", group: "account", description: "Language and account", icon: Settings, accent: "blue" },
];

const roleplayScenarios: RoleplayScenario[] = [
  {
    id: "restaurant",
    aiRole: "waiter",
    learnerRole: "customer",
    goal: "Order a dish",
    opening: "What would you like to order?",
    title: "Ресторан",
    description: "Заказ, уточнения, вежливые просьбы и реакция официанта.",
    difficulty: "A1-B1",
    icon: MessageCircle,
  },
  {
    id: "work",
    aiRole: "colleague",
    learnerRole: "team member",
    goal: "Agree on the next task and deadline",
    opening: "What should we finish first?",
    title: "Работа",
    description: "Созвон, задача, сроки, короткие деловые ответы.",
    difficulty: "A2-B2",
    icon: Users,
  },
  {
    id: "travel",
    aiRole: "station clerk",
    learnerRole: "traveller",
    goal: "Buy a ticket and check the time",
    opening: "Where would you like to go?",
    title: "Путешествие",
    description: "Аэропорт, отель, маршрут и бытовые уточнения.",
    difficulty: "A1-B2",
    icon: Sparkles,
  },
  {
    id: "exam",
    aiRole: "examiner",
    learnerRole: "student",
    goal: "Give an opinion and a reason",
    opening: "What is your favourite season and why?",
    title: "Экзамен",
    description: "Короткий устный ответ, аргументы и аккуратные исправления.",
    difficulty: "A2-C1",
    icon: Trophy,
  },
  {
    id: "small-talk",
    aiRole: "new acquaintance",
    learnerRole: "guest",
    goal: "Introduce yourself and ask a question",
    opening: "Hi, how do you know the host?",
    title: "Small talk",
    description: "Лёгкая беседа, вопросы и естественные реакции.",
    difficulty: "A1-B2",
    icon: MessageCircle,
  },
  {
    id: "hotel",
    aiRole: "hotel receptionist",
    learnerRole: "guest",
    goal: "Check in with a reservation",
    opening: "Welcome! What name is the reservation under?",
    title: "Hotel check-in",
    description: "Check in, ask about breakfast, Wi-Fi, room issues, and late checkout.",
    difficulty: "A1-B2",
    icon: BookOpen,
  },
  {
    id: "shopping",
    aiRole: "shop assistant",
    learnerRole: "shopper",
    goal: "Ask about size and price",
    opening: "What size are you looking for?",
    title: "Shopping",
    description: "Ask for size, color, price, return policy, and compare options.",
    difficulty: "A1-B1",
    icon: Star,
  },
  {
    id: "doctor",
    aiRole: "clinic receptionist",
    learnerRole: "visitor",
    goal: "Book an appointment",
    opening: "When would you like to come in?",
    title: "Doctor visit",
    description: "Describe symptoms, ask for advice, understand simple instructions.",
    difficulty: "A2-B2",
    icon: ShieldCheck,
  },
  {
    id: "job-interview",
    aiRole: "interviewer",
    learnerRole: "candidate",
    goal: "Describe relevant experience",
    opening: "Could you tell me about your last job?",
    title: "Job interview",
    description: "Introduce experience, answer strengths, goals, and follow-up questions.",
    difficulty: "B1-C1",
    icon: Users,
  },
  {
    id: "bank",
    aiRole: "bank clerk",
    learnerRole: "customer",
    goal: "Ask about a payment without sharing private information",
    opening: "How can I help you with your payment?",
    title: "Bank and payment",
    description: "Ask about a card, transfer, fee, failed payment, and confirmation.",
    difficulty: "A2-B2",
    icon: CircleDollarSign,
  },
];

const chatViews: ViewId[] = ["lesson", "practice", "shadowing", "tools"];
const hiddenRibbonViews = new Set<ViewId>(["limits", "progress"]);
const clientCopyPreferredKeys = new Set([
  "phrasebook",
  "phrases",
  "nav_phrasebook_desc",
  "save_to_phrasebook",
  "saved_phrases",
  "remove",
  "add_sample",
  "phrase_source_manual",
  "phrase_source_lesson",
  "phrase_source_practice",
  "phrase_source_roleplay",
  "phrasebook_title",
  "phrasebook_body",
  "empty_phrasebook",
  "phrasebook_empty_hint",
  "phrase_saved",
  "not_found_kicker",
  "not_found_title",
  "not_found_body",
  "not_found_home",
  "daily_bonus_already_claimed",
  "bonus_claimed",
  "choose_another_scenario",
]);

function isGenericSectionCopy(value: string) {
  const text = value.trim();
  return /^[^\s:]+:\s*[a-z0-9_ -]+$/i.test(text) || /^(Section|Раздел|Mục)(?:\s*:.*)?$/i.test(text);
}

function isTutorWordLearnStage(stage?: string | null) {
  return Boolean(stage && /^word_learn_\d+$/.test(stage));
}

function isTutorWordRecallStage(stage?: string | null) {
  return Boolean(stage && /^word_recall_\d+$/.test(stage));
}

function isTutorKnownInstructionStage(stage?: string | null) {
  return Boolean(
    stage &&
      (stage === "story_intro" ||
        stage === "retell" ||
        stage === "production" ||
        stage === "lesson_feedback" ||
        stage === "review_schedule" ||
        stage === "complete" ||
        /^question_\d+$/.test(stage) ||
        isTutorWordLearnStage(stage) ||
        isTutorWordRecallStage(stage)),
  );
}

function localizedTutorOptionText(id: string, text: string, copy: (key: string, fallback: string) => string) {
  const normalized = cleanAppText(id || text).trim();
  const fallback = cleanAppText(text || id).trim().replaceAll("_", " ");
  const keys: Record<string, [string, string]> = {
    easy: ["ai_tutor_option_easy", "Easy"],
    good: ["ai_tutor_option_good", "Good"],
    hard: ["ai_tutor_option_hard", "Hard"],
    bad: ["ai_tutor_option_bad", "Bad"],
    tomorrow: ["ai_tutor_option_tomorrow", "Tomorrow"],
    "3_days": ["ai_tutor_option_3_days", "In 3 days"],
    "1_week": ["ai_tutor_option_1_week", "In 1 week"],
    no_review: ["ai_tutor_option_no_review", "No review"],
  };
  const entry = keys[normalized];
  return entry ? copy(entry[0], entry[1]) : fallback;
}

function cleanTutorPrompt(value: unknown) {
  const text = cleanAppText(value).trim();
  if (!text) return "";
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !/^Question\s+\d+\s*$/i.test(line))
    .filter((line) => !isGenericSectionCopy(line))
    .filter((line) => !/^(Next|Continue|Дальше)$/i.test(line))
    .filter((line) => !/Напишите\s+(свой\s+)?ответ к активному уроку/i.test(line));
  const seen = new Set<string>();
  return lines
    .filter((line) => {
      const key = line.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join("\n");
}

function aiTutorHistoryBody(lesson: AiTutorStep["lesson"] | undefined, step: AiTutorStep | null) {
  const story = cleanAppText(lesson?.story?.text_target).trim();
  if (story) return story;
  return cleanTutorPrompt(step?.instruction);
}

function sameTutorText(left: string, right: string) {
  const normalize = (value: string) => cleanTutorPrompt(value).replace(/\s+/g, " ").trim().toLowerCase();
  return Boolean(normalize(left) && normalize(left) === normalize(right));
}

function hasMojibakeText(value: string) {
  return /пїЅ|Гђ|Г‘|Ð|Ñ|Р[\u0400-\u045f]|С[\u0400-\u045f]|Г[\u0400-\u045f]|б»|бє|бї|аё|а№|а¤|аҐ|а¦|а§|а®|а°/u.test(value);
}

function isKnownViewValue(value: string | null) {
  return value === "progress" || Boolean(value && navItems.some((item) => item.id === value));
}

function normalizeView(value: string | null): ViewId {
  if (value === "progress") return "dashboard";
  if (value && navItems.some((item) => item.id === value)) return value as ViewId;
  return "home";
}

const appLoginPath = "/app/login";
const telegramMiniAppPath = "/api/auth/telegram/mini-app";
// Scrub the launch before the app writes history, mounts analytics or redirects to login.
let telegramProofOnLoad = typeof window !== "undefined" && location.pathname !== "/product-preview.html"
  ? captureTelegramMiniAppLaunch() : null;
type MiniAppLoginState = "hidden" | "offer" | "pending" | "failed";

function isAuthStandaloneRoute() {
  const path = location.pathname.replace(/\/+$/, "").toLowerCase();
  return document.documentElement.dataset.authStandalone === "true" || path === "/login" || path === appLoginPath;
}

function currentNotFoundPath() {
  if (isAuthStandaloneRoute()) return "";
  const normalizedPath = location.pathname.replace(/\/+$/, "").toLowerCase() || "/";
  const allowedPaths = new Set(["/", "/app", "/app/mobile", "/app/desktop"]);
  const view = new URLSearchParams(location.search).get("view");
  if (!allowedPaths.has(normalizedPath) || (view && !isKnownViewValue(view))) {
    return `${location.pathname}${location.search}`;
  }
  return "";
}

function useMobileUiLayout() {
  // Единый источник истины — lib/platform.ts: только ширина вьюпорта (760px),
  // синхронно с CSS @media (max-width: 760px). Без pointer:coarse/UA-эвристик,
  // чтобы JS- и CSS-определение мобильной раскладки не расходились на планшетах.
  return usePlatform() === "mobile";
}

function useAutoResizeTextarea(value: string) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${node.scrollHeight}px`;
  }, [value]);
  return ref;
}

function navCopyKey(view: ViewId) {
  const map: Partial<Record<ViewId, string>> = {
    home: "today",
    tutor: "ai_tutor",
    lesson: "new_lesson",
    practice: "practice",
    roleplay: "roleplay",
    shadowing: "shadowing",
    pronunciation: "pronunciation",
    words: "learn_words",
    "word-game": "word_game",
    games: "games",
    spelling: "spelling",
    vocabulary: "vocabulary",
    phrasebook: "phrasebook",
    offline: "offline_decks",
    level: "level_test",
    progress: "progress",
    awards: "awards",
    leaderboard: "leaders",
    limits: "limits",
    mistakes: "mistakes",
    tools: "tools",
    dashboard: "dashboard",
    referral: "referrals",
    premium: "premium",
    settings: "settings",
  };
  return map[view] || view;
}

const roleplayTitles: Record<string, Record<string, string>> = {
  restaurant: { en: "Restaurant", ru: "Ресторан", es: "Restaurante", fr: "Restaurant", de: "Restaurant", it: "Ristorante", pt: "Restaurante", tr: "Restoran", ar: "Ш§Щ„Щ…Ш·Ш№Щ…", zh: "й¤ђеЋ…", ja: "гѓ¬г‚№гѓ€гѓ©гѓі", ko: "м‹ќл‹№", hi: "а¤°аҐ‡а¤ёаҐЌа¤¤а¤°а¤ѕа¤‚", id: "Restoran", vi: "NhГ  hГ ng", th: "аёЈа№‰аёІаё™аё­аёІаё«аёІаёЈ", pl: "Restauracja", nl: "Restaurant", uk: "Ресторан", kk: "Мейрамхана" },
  work: { en: "Work call", ru: "Рабочий звонок", es: "Llamada de trabajo", fr: "Appel professionnel", de: "ArbeitsgesprГ¤ch", it: "Chiamata di lavoro", pt: "Chamada de trabalho", tr: "Д°Еџ gГ¶rГјЕџmesi", ar: "Щ…ЩѓШ§Щ„Щ…Ш© Ш№Щ…Щ„", zh: "е·ҐдЅњйЂљиЇќ", ja: "д»•дє‹гЃ®й›»и©±", ko: "м—…л¬ґ н†µн™”", hi: "а¤•а¤ѕа¤® а¤•аҐЂ а¤•аҐ‰а¤І", id: "Panggilan kerja", vi: "Cuб»™c gб»Ќi cГґng viб»‡c", th: "аёЄаёІаёўаё‡аёІаё™", pl: "Rozmowa sЕ‚uЕјbowa", nl: "Werkgesprek", uk: "Робочий дзвінок", kk: "ЖТ±мыс Т›оТЈырауы" },
  travel: { en: "Travel", ru: "Путешествие", es: "Viaje", fr: "Voyage", de: "Reise", it: "Viaggio", pt: "Viagem", tr: "Seyahat", ar: "Ш§Щ„ШіЩЃШ±", zh: "ж—…иЎЊ", ja: "ж—…иЎЊ", ko: "м—¬н–‰", hi: "а¤Їа¤ѕа¤¤аҐЌа¤°а¤ѕ", id: "Perjalanan", vi: "Du lб»‹ch", th: "аёЃаёІаёЈа№Ђаё”аёґаё™аё—аёІаё‡", pl: "PodrГіЕј", nl: "Reis", uk: "Подорож", kk: "Саяхат" },
  exam: { en: "Oral exam", ru: "Устный экзамен", es: "Examen oral", fr: "Examen oral", de: "MГјndliche PrГјfung", it: "Esame orale", pt: "Exame oral", tr: "SГ¶zlГј sД±nav", ar: "Ш§Ш®ШЄШЁШ§Ш± ШґЩЃЩ‡ЩЉ", zh: "еЏЈиЇ­иЂѓиЇ•", ja: "еЏЈй ­и©¦йЁ“", ko: "кµ¬м€  м‹њн—", hi: "а¤®аҐЊа¤–а¤їа¤• а¤Єа¤°аҐЂа¤•аҐЌа¤·а¤ѕ", id: "Ujian lisan", vi: "Thi nГіi", th: "аёЄаё­аёљаёћаё№аё”", pl: "Egzamin ustny", nl: "Mondeling examen", uk: "Усний іспит", kk: "Ауызша емтихан" },
  "small-talk": { en: "Small talk", ru: "Лёгкая беседа", es: "Charla informal", fr: "Petite conversation", de: "Small Talk", it: "Conversazione leggera", pt: "Conversa casual", tr: "KД±sa sohbet", ar: "Ш­ШЇЩЉШ« Щ‚ШµЩЉШ±", zh: "й—ІиЃЉ", ja: "й›‘и«‡", ko: "мЉ¤лЄ°н† нЃ¬", hi: "а¤№а¤ІаҐЌа¤•аҐЂ а¤¬а¤ѕа¤¤а¤љаҐЂа¤¤", id: "Obrolan ringan", vi: "TrГІ chuyб»‡n xГЈ giao", th: "аё„аёёаёўаёЄаё±а№‰аё™а№†", pl: "Small talk", nl: "Smalltalk", uk: "Невимушена бесіда", kk: "ЖеТЈіл У™ТЈгіме" },
  hotel: { en: "Hotel check-in", ru: "Заселение в отель", es: "Registro en hotel", fr: "ArrivГ©e Г  l'hГґtel", de: "Hotel-Check-in", it: "Check-in in hotel", pt: "Check-in no hotel", tr: "Otele giriЕџ", ar: "ШЄШіШ¬ЩЉЩ„ ШЇШ®Щ€Щ„ Ш§Щ„ЩЃЩ†ШЇЩ‚", zh: "й…’еє—е…ҐдЅЏ", ja: "гѓ›гѓ†гѓ«гѓЃг‚§гѓѓг‚Їг‚¤гѓі", ko: "нён…” мІґнЃ¬мќё", hi: "а¤№аҐ‹а¤џа¤І а¤љаҐ‡а¤•-а¤‡а¤Ё", id: "Check-in hotel", vi: "Nhбє­n phГІng khГЎch sбєЎn", th: "а№ЂаёЉа№‡аёЃаё­аёґаё™а№‚аёЈаё‡а№ЃаёЈаёЎ", pl: "Meldunek w hotelu", nl: "Hotel inchecken", uk: "Заселення в готель", kk: "ТљонаТ›ТЇйге кіру" },
  shopping: { en: "Shopping", ru: "Покупки", es: "Compras", fr: "Achats", de: "Einkaufen", it: "Shopping", pt: "Compras", tr: "AlД±ЕџveriЕџ", ar: "Ш§Щ„ШЄШіЩ€Щ‚", zh: "иґ­з‰©", ja: "иІ·гЃ„з‰©", ko: "м‡јн•‘", hi: "а¤–а¤°аҐЂа¤¦а¤ѕа¤°аҐЂ", id: "Belanja", vi: "Mua sбєЇm", th: "аёЉа№‰аё­аё›аё›аёґа№‰аё‡", pl: "Zakupy", nl: "Winkelen", uk: "Покупки", kk: "Сауда" },
  doctor: { en: "Doctor visit", ru: "Визит к врачу", es: "Visita al mГ©dico", fr: "Rendez-vous mГ©dical", de: "Arztbesuch", it: "Visita medica", pt: "Consulta mГ©dica", tr: "Doktor ziyareti", ar: "ШІЩЉШ§Ш±Ш© Ш§Щ„Ш·ШЁЩЉШЁ", zh: "зњ‹еЊ»з”џ", ja: "з—…й™ўгЃ§гЃ®дјљи©±", ko: "лі‘м›ђ л°©л¬ё", hi: "а¤ЎаҐ‰а¤•аҐЌа¤џа¤° а¤ёаҐ‡ а¤®а¤їа¤Іа¤Ёа¤ѕ", id: "Kunjungan dokter", vi: "KhГЎm bГЎc sД©", th: "а№„аё›аёћаёља№Ѓаёћаё—аёўа№Њ", pl: "Wizyta u lekarza", nl: "Doktersbezoek", uk: "Візит до лікаря", kk: "ДУ™рігерге бару" },
  "job-interview": { en: "Job interview", ru: "Собеседование", es: "Entrevista laboral", fr: "Entretien d'embauche", de: "VorstellungsgesprГ¤ch", it: "Colloquio di lavoro", pt: "Entrevista de emprego", tr: "Д°Еџ gГ¶rГјЕџmesi", ar: "Щ…Щ‚Ш§ШЁЩ„Ш© Ш№Щ…Щ„", zh: "ж±‚иЃЊйќўиЇ•", ja: "йќўжЋҐ", ko: "л©ґм ‘", hi: "а¤ЁаҐЊа¤•а¤°аҐЂ а¤ёа¤ѕа¤•аҐЌа¤·а¤ѕа¤¤аҐЌа¤•а¤ѕа¤°", id: "Wawancara kerja", vi: "Phб»Џng vбєҐn xin viб»‡c", th: "аёЄаё±аёЎаё аёІаё©аё“а№Њаё‡аёІаё™", pl: "Rozmowa kwalifikacyjna", nl: "Sollicitatiegesprek", uk: "Співбесіда", kk: "ЖТ±мыс сТ±хбаты" },
  bank: { en: "Bank and payment", ru: "Банк и платеж", es: "Banco y pago", fr: "Banque et paiement", de: "Bank und Zahlung", it: "Banca e pagamento", pt: "Banco e pagamento", tr: "Banka ve Г¶deme", ar: "Ш§Щ„ШЁЩ†Щѓ Щ€Ш§Щ„ШЇЩЃШ№", zh: "й“¶иЎЊе’Њд»ж¬ѕ", ja: "йЉЂиЎЊгЃЁж”Їж‰•гЃ„", ko: "мќЂн–‰кіј кІ°м њ", hi: "а¤¬аҐ€а¤‚а¤• а¤”а¤° а¤­аҐЃа¤—а¤¤а¤ѕа¤Ё", id: "Bank dan pembayaran", vi: "NgГўn hГ ng vГ  thanh toГЎn", th: "аёаё™аёІаё„аёІаёЈа№ЃаёҐаё°аёЃаёІаёЈаёЉаёіаёЈаё°а№Ђаё‡аёґаё™", pl: "Bank i pЕ‚atnoЕ›Д‡", nl: "Bank en betaling", uk: "Банк і платіж", kk: "Банк жУ™не тУ©лем" },
};

const roleplayDescriptions: Record<string, Record<string, string>> = {
  ru: {
    restaurant: "Заказ, уточнения, вежливые просьбы и реакция официанта.",
    work: "Задача, срок, статус и короткие деловые ответы.",
    travel: "Аэропорт, отель, маршрут и бытовые уточнения.",
    exam: "Короткий устный ответ, аргументы и аккуратное исправление.",
    "small-talk": "Лёгкая беседа, вопросы и естественные реакции.",
    hotel: "Заселение, завтрак, Wi-Fi, проблема с номером и поздний выезд.",
    shopping: "Размер, цвет, цена, возврат и сравнение вариантов.",
    doctor: "Симптомы, совет, запись и простые инструкции.",
    "job-interview": "Опыт, сильные стороны, цели и уточняющие вопросы.",
    bank: "Карта, перевод, комиссия, неуспешный платеж и подтверждение.",
  },
};

const concreteRoleplayTitles: Record<string, Record<string, string>> = {
  ru: {
    restaurant: "Ресторан",
    work: "Рабочий звонок",
    travel: "Путешествие",
    exam: "Устный экзамен",
    "small-talk": "Легкая беседа",
    hotel: "Заселение в отель",
    shopping: "Покупки",
    doctor: "Визит к врачу",
    "job-interview": "Собеседование",
    bank: "Банк и платеж",
  },
  en: { restaurant: "Restaurant", work: "Work call", travel: "Travel", exam: "Oral exam", "small-talk": "Small talk", hotel: "Hotel check-in", shopping: "Shopping", doctor: "Doctor visit", "job-interview": "Job interview", bank: "Bank and payment" },
  es: { restaurant: "Restaurante", work: "Llamada de trabajo", travel: "Viaje", exam: "Examen oral", "small-talk": "Charla informal", hotel: "Registro en hotel", shopping: "Compras", doctor: "Visita al medico", "job-interview": "Entrevista laboral", bank: "Banco y pago" },
  de: { restaurant: "Restaurant", work: "Arbeitsgesprach", travel: "Reise", exam: "Mundliche Prufung", "small-talk": "Small Talk", hotel: "Hotel-Check-in", shopping: "Einkaufen", doctor: "Arztbesuch", "job-interview": "Vorstellungsgesprach", bank: "Bank und Zahlung" },
  fr: { restaurant: "Restaurant", work: "Appel professionnel", travel: "Voyage", exam: "Examen oral", "small-talk": "Petite conversation", hotel: "Arrivee a l'hotel", shopping: "Achats", doctor: "Rendez-vous medical", "job-interview": "Entretien d'embauche", bank: "Banque et paiement" },
  it: { restaurant: "Ristorante", work: "Chiamata di lavoro", travel: "Viaggio", exam: "Esame orale", "small-talk": "Conversazione leggera", hotel: "Check-in in hotel", shopping: "Shopping", doctor: "Visita medica", "job-interview": "Colloquio di lavoro", bank: "Banca e pagamento" },
  zh: { restaurant: "餐厅", work: "工作电话", travel: "旅行", exam: "口语考试", "small-talk": "闲聊", hotel: "酒店入住", shopping: "购物", doctor: "看医生", "job-interview": "求职面试", bank: "银行和付款" },
  ja: { restaurant: "レストラン", work: "仕事の電話", travel: "旅行", exam: "口頭試験", "small-talk": "雑談", hotel: "ホテルのチェックイン", shopping: "買い物", doctor: "病院での相談", "job-interview": "就職面接", bank: "銀行と支払い" },
  ko: { restaurant: "식당", work: "업무 통화", travel: "여행", exam: "구술 시험", "small-talk": "가벼운 대화", hotel: "호텔 체크인", shopping: "쇼핑", doctor: "병원 방문", "job-interview": "취업 면접", bank: "은행과 결제" },
  tg: { restaurant: "Тарабхона", work: "Занги корӣ", travel: "Сафар", exam: "Имтиҳони шифоҳӣ", "small-talk": "Суҳбати кӯтоҳ", hotel: "Қайд дар меҳмонхона", shopping: "Харид", doctor: "Назди духтур", "job-interview": "Мусоҳибаи корӣ", bank: "Бонк ва пардохт" },
  uz: { restaurant: "Restoran", work: "Ish qo'ng'irog'i", travel: "Sayohat", exam: "Og'zaki imtihon", "small-talk": "Qisqa suhbat", hotel: "Mehmonxonaga joylashish", shopping: "Xarid", doctor: "Shifokorga borish", "job-interview": "Ish suhbati", bank: "Bank va to'lov" },
  tt: { restaurant: "Ресторан", work: "Эш шалтыратуы", travel: "Сәяхәт", exam: "Телдән имтихан", "small-talk": "Кыска сөйләшү", hotel: "Кунакханәгә урнашу", shopping: "Кибеттә сатып алу", doctor: "Табибка бару", "job-interview": "Эш әңгәмәсе", bank: "Банк һәм түләү" },
  hy: { restaurant: "Ռեստորան", work: "Աշխատանքային զանգ", travel: "Ճանապարհորդություն", exam: "Բանավոր քննություն", "small-talk": "Կարճ զրույց", hotel: "Հյուրանոցի գրանցում", shopping: "Գնումներ", doctor: "Այց բժշկին", "job-interview": "Աշխատանքի հարցազրույց", bank: "Բանկ և վճարում" },
  kk: { restaurant: "Мейрамхана", work: "Жұмыс қоңырауы", travel: "Саяхат", exam: "Ауызша емтихан", "small-talk": "Жеңіл әңгіме", hotel: "Қонақүйге тіркелу", shopping: "Сауда", doctor: "Дәрігерге бару", "job-interview": "Жұмыс сұхбаты", bank: "Банк және төлем" },
  ky: { restaurant: "Ресторан", work: "Жумуш чалуу", travel: "Саякат", exam: "Оозеки экзамен", "small-talk": "Кыска сүйлөшүү", hotel: "Мейманканага катталуу", shopping: "Сатып алуу", doctor: "Дарыгерге баруу", "job-interview": "Жумуш маеги", bank: "Банк жана төлөм" },
  ka: { restaurant: "რესტორანი", work: "სამუშაო ზარი", travel: "მოგზაურობა", exam: "ზეპირი გამოცდა", "small-talk": "მოკლე საუბარი", hotel: "სასტუმროში რეგისტრაცია", shopping: "შოპინგი", doctor: "ექიმთან ვიზიტი", "job-interview": "სამუშაო გასაუბრება", bank: "ბანკი და გადახდა" },
  uk: { restaurant: "Ресторан", work: "Робочий дзвінок", travel: "Подорож", exam: "Усний іспит", "small-talk": "Невимушена бесіда", hotel: "Заселення в готель", shopping: "Покупки", doctor: "Візит до лікаря", "job-interview": "Співбесіда", bank: "Банк і платіж" },
  pl: { restaurant: "Restauracja", work: "Rozmowa służbowa", travel: "Podróż", exam: "Egzamin ustny", "small-talk": "Luźna rozmowa", hotel: "Meldunek w hotelu", shopping: "Zakupy", doctor: "Wizyta u lekarza", "job-interview": "Rozmowa kwalifikacyjna", bank: "Bank i płatność" },
  ro: { restaurant: "Restaurant", work: "Apel de lucru", travel: "Călătorie", exam: "Examen oral", "small-talk": "Conversație scurtă", hotel: "Check-in la hotel", shopping: "Cumpărături", doctor: "Vizită la medic", "job-interview": "Interviu de angajare", bank: "Bancă și plată" },
  pt: { restaurant: "Restaurante", work: "Chamada de trabalho", travel: "Viagem", exam: "Exame oral", "small-talk": "Conversa casual", hotel: "Check-in no hotel", shopping: "Compras", doctor: "Consulta médica", "job-interview": "Entrevista de emprego", bank: "Banco e pagamento" },
  ar: { restaurant: "مطعم", work: "مكالمة عمل", travel: "سفر", exam: "امتحان شفهي", "small-talk": "حديث قصير", hotel: "تسجيل دخول الفندق", shopping: "تسوق", doctor: "زيارة الطبيب", "job-interview": "مقابلة عمل", bank: "بنك ودفع" },
  bn: { restaurant: "রেস্তোরাঁ", work: "কাজের কল", travel: "ভ্রমণ", exam: "মৌখিক পরীক্ষা", "small-talk": "হালকা আলাপ", hotel: "হোটেল চেক-ইন", shopping: "কেনাকাটা", doctor: "ডাক্তারের কাছে", "job-interview": "চাকরির সাক্ষাৎকার", bank: "ব্যাংক ও পেমেন্ট" },
  cs: { restaurant: "Restaurace", work: "Pracovní hovor", travel: "Cestování", exam: "Ústní zkouška", "small-talk": "Krátký rozhovor", hotel: "Check-in v hotelu", shopping: "Nakupování", doctor: "Návštěva lékaře", "job-interview": "Pracovní pohovor", bank: "Banka a platba" },
  el: { restaurant: "Εστιατόριο", work: "Επαγγελματική κλήση", travel: "Ταξίδι", exam: "Προφορική εξέταση", "small-talk": "Σύντομη συζήτηση", hotel: "Check-in σε ξενοδοχείο", shopping: "Αγορές", doctor: "Επίσκεψη σε γιατρό", "job-interview": "Συνέντευξη εργασίας", bank: "Τράπεζα και πληρωμή" },
  hi: { restaurant: "रेस्तरां", work: "काम की कॉल", travel: "यात्रा", exam: "मौखिक परीक्षा", "small-talk": "हल्की बातचीत", hotel: "होटल चेक-इन", shopping: "खरीदारी", doctor: "डॉक्टर से मिलना", "job-interview": "नौकरी इंटरव्यू", bank: "बैंक और भुगतान" },
  hu: { restaurant: "Étterem", work: "Munkahelyi hívás", travel: "Utazás", exam: "Szóbeli vizsga", "small-talk": "Könnyed beszélgetés", hotel: "Szállodai bejelentkezés", shopping: "Vásárlás", doctor: "Orvosi látogatás", "job-interview": "Állásinterjú", bank: "Bank és fizetés" },
  id: { restaurant: "Restoran", work: "Panggilan kerja", travel: "Perjalanan", exam: "Ujian lisan", "small-talk": "Obrolan ringan", hotel: "Check-in hotel", shopping: "Belanja", doctor: "Kunjungan dokter", "job-interview": "Wawancara kerja", bank: "Bank dan pembayaran" },
  nl: { restaurant: "Restaurant", work: "Werkgesprek", travel: "Reis", exam: "Mondeling examen", "small-talk": "Smalltalk", hotel: "Hotel inchecken", shopping: "Winkelen", doctor: "Doktersbezoek", "job-interview": "Sollicitatiegesprek", bank: "Bank en betaling" },
  sv: { restaurant: "Restaurang", work: "Jobbsamtal", travel: "Resa", exam: "Muntligt prov", "small-talk": "Småprat", hotel: "Hotellincheckning", shopping: "Shopping", doctor: "Läkarbesök", "job-interview": "Jobbintervju", bank: "Bank och betalning" },
  ta: { restaurant: "உணவகம்", work: "வேலை அழைப்பு", travel: "பயணம்", exam: "வாய்மொழி தேர்வு", "small-talk": "சிறு உரையாடல்", hotel: "ஹோட்டல் செக்-இன்", shopping: "கடைசெய்தல்", doctor: "மருத்துவர் சந்திப்பு", "job-interview": "வேலை நேர்காணல்", bank: "வங்கி மற்றும் கட்டணம்" },
  te: { restaurant: "రెస్టారెంట్", work: "పని కాల్", travel: "ప్రయాణం", exam: "మౌఖిక పరీక్ష", "small-talk": "చిన్న సంభాషణ", hotel: "హోటల్ చెక్-ఇన్", shopping: "షాపింగ్", doctor: "డాక్టర్ సందర్శన", "job-interview": "ఉద్యోగ ఇంటర్వ్యూ", bank: "బ్యాంక్ మరియు చెల్లింపు" },
  th: { restaurant: "ร้านอาหาร", work: "สายงาน", travel: "การเดินทาง", exam: "สอบพูด", "small-talk": "คุยสั้นๆ", hotel: "เช็กอินโรงแรม", shopping: "ช็อปปิ้ง", doctor: "ไปพบแพทย์", "job-interview": "สัมภาษณ์งาน", bank: "ธนาคารและการชำระเงิน" },
  tl: { restaurant: "Restawran", work: "Tawag sa trabaho", travel: "Paglalakbay", exam: "Oral exam", "small-talk": "Maikling usapan", hotel: "Hotel check-in", shopping: "Pamimili", doctor: "Pagbisita sa doktor", "job-interview": "Job interview", bank: "Bangko at bayad" },
  tr: { restaurant: "Restoran", work: "İş görüşmesi", travel: "Seyahat", exam: "Sözlü sınav", "small-talk": "Kısa sohbet", hotel: "Otele giriş", shopping: "Alışveriş", doctor: "Doktor ziyareti", "job-interview": "İş mülakatı", bank: "Banka ve ödeme" },
  vi: { restaurant: "Nhà hàng", work: "Cuộc gọi công việc", travel: "Du lịch", exam: "Thi nói", "small-talk": "Trò chuyện xã giao", hotel: "Nhận phòng khách sạn", shopping: "Mua sắm", doctor: "Khám bác sĩ", "job-interview": "Phỏng vấn xin việc", bank: "Ngân hàng và thanh toán" },
};

const roleplayGenericDescriptions: Record<string, string> = {
  en: "Practice this real-life situation with a clear goal, one question at a time, and short corrections.",
  ru: "Отработайте реальную ситуацию: цель, один вопрос за раз и короткие исправления.",
  es: "Practica esta situaciГіn real con un objetivo claro, una pregunta por vez y correcciones breves.",
  fr: "Travaillez cette situation rГ©elle avec un objectif clair, une question Г  la fois et des corrections courtes.",
  de: "Гњbe diese Alltagssituation mit klarem Ziel, einer Frage nach der anderen und kurzen Korrekturen.",
  it: "Esercita questa situazione reale con un obiettivo chiaro, una domanda alla volta e correzioni brevi.",
  pt: "Pratique esta situaГ§ГЈo real com uma meta clara, uma pergunta por vez e correГ§Гµes curtas.",
  tr: "Bu gerГ§ek durumu net bir hedefle, tek tek sorularla ve kД±sa dГјzeltmelerle Г§alД±Еџ.",
  ar: "ШЄШЇШ±Щ‘ШЁ Ш№Щ„Щ‰ Щ‡Ш°Ш§ Ш§Щ„Щ…Щ€Щ‚ЩЃ Ш§Щ„Щ€Ш§Щ‚Ш№ЩЉ ШЁЩ‡ШЇЩЃ Щ€Ш§Ш¶Ш­ШЊ ШіШ¤Ш§Щ„ Щ€Ш§Ш­ШЇ ЩЃЩЉ ЩѓЩ„ Щ…Ш±Ш© Щ€ШЄШµШ­ЩЉШ­Ш§ШЄ Щ‚ШµЩЉШ±Ш©.",
  zh: "з”ЁжЋзЎ®з›®ж ‡з»ѓд№ иї™дёЄзњџе®ћењєж™ЇпјЊдёЂж¬ЎдёЂдёЄй—®йўпјЊе№¶з»™е‡єз®Ђзџ­зє ж­ЈгЂ‚",
  ja: "жЋзўєгЃЄз›®жЁ™гЃ§гЃ“гЃ®е®џз”Ёе ґйќўг‚’з·ґзї’гЃ—гЂЃдёЂе•ЏгЃљгЃ¤зџ­гЃЏдї®ж­ЈгЃ—гЃѕгЃ™гЂ‚",
  ko: "лЄ…н™•н•њ лЄ©н‘њлЎњ м‹¤м њ мѓЃн™©мќ„ м—°мЉµн•кі , н•њ лІ€м—ђ н•њ м§€л¬ём”© м§§кІЊ кµђм •н•©л‹€л‹¤.",
  hi: "а¤ёаҐЌа¤Єа¤·аҐЌа¤џ а¤Іа¤•аҐЌа¤·аҐЌа¤Ї, а¤Џа¤• а¤¬а¤ѕа¤° а¤®аҐ‡а¤‚ а¤Џа¤• а¤ЄаҐЌа¤°а¤¶аҐЌа¤Ё а¤”а¤° а¤›аҐ‹а¤џаҐ‡ а¤ёаҐЃа¤§а¤ѕа¤°аҐ‹а¤‚ а¤•аҐ‡ а¤ёа¤ѕа¤Ґ а¤Їа¤№ а¤µа¤ѕа¤ёаҐЌа¤¤а¤µа¤їа¤• а¤ёаҐЌа¤Ґа¤їа¤¤а¤ї а¤…а¤­аҐЌа¤Їа¤ѕа¤ё а¤•а¤°аҐ‡а¤‚аҐ¤",
  id: "Latih situasi nyata ini dengan tujuan jelas, satu pertanyaan sekali, dan koreksi singkat.",
  vi: "Luyб»‡n tГ¬nh huб»‘ng thб»±c tбєї nГ y vб»›i mб»Ґc tiГЄu rГµ rГ ng, tб»«ng cГўu hб»Џi mб»™t vГ  sб»­a lб»—i ngбєЇn.",
  th: "аёќаё¶аёЃаёЄаё–аёІаё™аёЃаёІаёЈаё“а№Њаё€аёЈаёґаё‡аё™аёµа№‰аё”а№‰аё§аёўа№Ђаё›а№‰аёІаё«аёЎаёІаёўаёЉаё±аё”а№Ђаё€аё™ аё—аёµаёҐаё°аё„аёіаё–аёІаёЎ а№ЃаёҐаё°а№ЃаёЃа№‰аёЄаё±а№‰аё™а№†",
  tg: "Ин Тіолати воТ›еиро бо Тіадафи равшан, як савол дар як ваТ›т ва ислоТіи кУЇтоТі машТ› кунед.",
  uz: "Bu real vaziyatni aniq maqsad, bitta savol va qisqa tuzatishlar bilan mashq qiling.",
  tt: "Бу чын хУ™лне ачык максат, берьюлы бер сорау Т»У™м кыска тУ©зУ™тТЇлУ™р белУ™н кТЇнегегез.",
  hy: "ХЉХЎЦЂХЎХєХҐЦ„ ХЎХµХЅ Х«ЦЂХЎХЇХЎХ¶ Х«ЦЂХЎХѕХ«ХіХЎХЇХЁ Х°ХЅХїХЎХЇ Х¶ХєХЎХїХЎХЇХёХѕ, ХґХҐХЇ Х°ХЎЦЂЦЃХёХѕ Ц‡ ХЇХЎЦЂХі ХёЦ‚ХІХІХёЦ‚ХґХ¶ХҐЦЂХёХѕЦ‰",
  ky: "Бул реалдуу кырдаалды так максат, бирден суроо жана кыска оТЈдоолор менен машыгыТЈыз.",
  ka: "бѓбѓ•бѓђбѓ бѓЇбѓбѓЁбѓ”бѓ— бѓ”бѓЎ бѓ бѓ”бѓђбѓљбѓЈбѓ бѓ бѓЎбѓбѓўбѓЈбѓђбѓЄбѓбѓђ бѓ›бѓ™бѓђбѓ¤бѓбѓќ бѓ›бѓбѓ–бѓњбѓбѓ—, бѓ—бѓбѓ—бѓќ бѓ™бѓбѓ—бѓ®бѓ•бѓбѓ— бѓ“бѓђ бѓ›бѓќбѓ™бѓљбѓ” бѓЁбѓ”бѓЎбѓ¬бѓќбѓ бѓ”бѓ‘бѓ”бѓ‘бѓбѓ—.",
  pl: "Д†wicz tД™ realnД… sytuacjД™ z jasnym celem, jednym pytaniem naraz i krГіtkД… korektД….",
  ro: "ExerseazДѓ aceastДѓ situaИ›ie realДѓ cu un obiectiv clar, cГўte o Г®ntrebare И™i corecturi scurte.",
  nl: "Oefen deze echte situatie met een duidelijk doel, Г©Г©n vraag tegelijk en korte correcties.",
  uk: "Відпрацюйте реальну ситуацію з чіткою метою, одним питанням за раз і короткими виправленнями.",
  kk: "НаТ›ты жаТ“дайды айТ›ын маТ›сатпен, бір сТ±раТ›тан жУ™не Т›ысТ›а тТЇзетумен жаттыТ›тырыТЈыз.",
};

const pronunciationLocales: Record<string, Record<string, string>> = {
  en: { title: "Pronunciation", body: "A standalone pronunciation workout: listen to the model, record or upload your voice, and get a score with weak sounds.", heatmap: "Pronunciation heatmap", weak: "Weak words and sounds", history: "Score history", noData: "No voice data yet", hint: "Record or upload the phrase above.", latest: "latest score", repeat: "Try again" },
  ru: { title: "Произношение", body: "Самостоятельная тренировка произношения: послушайте образец, запишите или загрузите голос и получите оценку по словам и звукам.", heatmap: "Карта произношения", weak: "Слабые слова и звуки", history: "История прогресса", noData: "Пока нет голосовых данных", hint: "Запишите или загрузите фразу выше.", latest: "последняя оценка", repeat: "Повторить" },
  es: { title: "PronunciaciГіn", body: "Palabras dГ©biles, sonidos difГ­ciles e historial de puntuaciГіn de escucha y respuestas de voz.", heatmap: "Mapa de pronunciaciГіn", weak: "Palabras y sonidos dГ©biles", history: "Historial de puntuaciГіn", noData: "AГєn no hay datos de voz", hint: "Inicia escucha y envГ­a una respuesta de voz.", latest: "Гєltima puntuaciГіn", repeat: "Repetir" },
  de: { title: "Aussprache", body: "Schwache WГ¶rter, schwierige Laute und Bewertungsverlauf aus Listening und Sprachantworten.", heatmap: "Aussprache-Karte", weak: "Schwache WГ¶rter und Laute", history: "Bewertungsverlauf", noData: "Noch keine Sprachdaten", hint: "Starte Listening und sende eine Sprachantwort.", latest: "letzte Bewertung", repeat: "Wiederholen" },
  fr: { title: "Prononciation", body: "Mots faibles, sons difficiles et historique des scores issus de l'Г©coute et des rГ©ponses vocales.", heatmap: "Carte de prononciation", weak: "Mots et sons faibles", history: "Historique des scores", noData: "Pas encore de donnГ©es vocales", hint: "Lance l'Г©coute et envoie une rГ©ponse vocale.", latest: "dernier score", repeat: "RГ©essayer" },
  it: { title: "Pronuncia", body: "Parole deboli, suoni difficili e cronologia dei punteggi da ascolto e risposte vocali.", heatmap: "Mappa pronuncia", weak: "Parole e suoni deboli", history: "Cronologia punteggi", noData: "Nessun dato vocale ancora", hint: "Avvia l'ascolto e invia una risposta vocale.", latest: "ultimo punteggio", repeat: "Riprova" },
  zh: { title: "еЏ‘йџі", body: "жќҐи‡Єеђ¬еЉ›е’ЊиЇ­йџіе›ћз­”зљ„и–„еј±иЇЌгЂЃйљѕз‚№еЏ‘йџіе’Ње€†ж•°еЋ†еЏІгЂ‚", heatmap: "еЏ‘йџізѓ­еЉ›е›ѕ", weak: "и–„еј±иЇЌе’ЊеЈ°йџі", history: "е€†ж•°еЋ†еЏІ", noData: "иїжІЎжњ‰иЇ­йџіж•°жЌ®", hint: "ејЂе§‹еђ¬еЉ›е№¶еЏ‘йЂЃиЇ­йџіе›ћз­”гЂ‚", latest: "жњЂж–°е€†ж•°", repeat: "е†ЌиЇ•дёЂж¬Ў" },
  ja: { title: "з™єйџі", body: "гѓЄг‚№гѓ‹гѓіг‚°гЃЁйџіеЈ°е›ћз­”гЃ‹г‚‰еј±гЃ„еЌиЄћгЂЃй›ЈгЃ—гЃ„йџігЂЃг‚№г‚іг‚ўе±Ґж­ґг‚’иЎЁз¤єгЃ—гЃѕгЃ™гЂ‚", heatmap: "з™єйџігѓ’гѓјгѓ€гѓћгѓѓгѓ—", weak: "еј±гЃ„еЌиЄћгЃЁйџі", history: "г‚№г‚іг‚ўе±Ґж­ґ", noData: "йџіеЈ°гѓ‡гѓјг‚їгЃЇгЃѕгЃ гЃ‚г‚ЉгЃѕгЃ›г‚“", hint: "гѓЄг‚№гѓ‹гѓіг‚°г‚’й–‹е§‹гЃ—гЃ¦йџіеЈ°е›ћз­”г‚’йЂЃгЃЈгЃ¦гЃЏгЃ гЃ•гЃ„гЂ‚", latest: "жњЂж–°г‚№г‚іг‚ў", repeat: "г‚‚гЃ†дёЂеє¦" },
  ko: { title: "л°њмќЊ", body: "л“Јкё°м™Ђ мќЊм„± л‹µліЂм—ђм„њ м•Ѕн•њ л‹Ём–ґ, м–ґл ¤мљґ м†Њл¦¬, м ђм€ кё°лЎќмќ„ ліґм—¬м¤Ќл‹€л‹¤.", heatmap: "л°њмќЊ нћ€нЉёл§µ", weak: "м•Ѕн•њ л‹Ём–ґм™Ђ м†Њл¦¬", history: "м ђм€ кё°лЎќ", noData: "м•„м§Ѓ мќЊм„± лЌ°мќґн„°к°Ђ м—†мЉµл‹€л‹¤", hint: "л“Јкё°лҐј м‹њмћ‘н•кі  мќЊм„± л‹µліЂмќ„ ліґл‚ґм„ёмљ”.", latest: "мµњк·ј м ђм€", repeat: "л‹¤м‹њ м‹њлЏ„" },
  tg: { title: "Талаффуз", body: "КалимаТіои заиф, садоТіои душвор ва таърихи холТіо аз шунидан ва Т·авобТіои овозУЈ.", heatmap: "Харитаи талаффуз", weak: "КалимаТіо ва садоТіои заиф", history: "Таърихи холТіо", noData: "ТІоло маълумоти овозУЈ нест", hint: "Listening-ро оТ“оз кунед ва Т·авоби овозУЈ фиристед.", latest: "холи охирин", repeat: "Такрор" },
  uz: { title: "Talaffuz", body: "Listening va ovozli javoblardan zaif so'zlar, qiyin tovushlar va ball tarixi.", heatmap: "Talaffuz xaritasi", weak: "Zaif so'zlar va tovushlar", history: "Ball tarixi", noData: "Hali ovoz ma'lumoti yo'q", hint: "Listeningni boshlang va ovozli javob yuboring.", latest: "so'nggi ball", repeat: "Takrorlash" },
  tt: { title: "Уйтелеш", body: "ТыТЈлау Т»У™м тавыш Т—авапларыннан зУ™гыйфь сТЇзлУ™р, катлаулы авазлар Т»У™м баллар тарихы.", heatmap: "Уйтелеш картасы", weak: "ЗУ™гыйфь сТЇзлУ™р Т»У™м авазлар", history: "Баллар тарихы", noData: "УлегУ™ тавыш мУ™гълТЇматы юк", hint: "Listening башлап тавыш Т—авабы Т—ибУ™регез.", latest: "соТЈгы балл", repeat: "Кабатлау" },
  hy: { title: "Ф±ЦЂХїХЎХЅХЎХ¶ХёЦ‚Х©ХµХёЦ‚Х¶", body: "Ф№ХёЦ‚ХµХ¬ ХўХЎХјХҐЦЂ, Х¤ХЄХѕХЎЦЂ Х°Х¶Х№ХµХёЦ‚Х¶Х¶ХҐЦЂ Ц‡ ХЈХ¶ХЎХ°ХЎХїХЎХЇХЎХ¶Х¶ХҐЦЂХ« ХєХЎХїХґХёЦ‚Х©ХµХёЦ‚Х¶ Х¬ХЅХҐХ¬ХёЦ‚ЦЃ ХёЦ‚ Х±ХЎХµХ¶ХЎХµХ«Х¶ ХєХЎХїХЎХЅХ­ХЎХ¶Х¶ХҐЦЂХ«ЦЃЦ‰", heatmap: "Ф±ЦЂХїХЎХЅХЎХ¶ХёЦ‚Х©ХµХЎХ¶ Ц„ХЎЦЂХїХҐХ¦", weak: "Ф№ХёЦ‚ХµХ¬ ХўХЎХјХҐЦЂ Ц‡ Х°Х¶Х№ХµХёЦ‚Х¶Х¶ХҐЦЂ", history: "ФіХ¶ХЎХ°ХЎХїХЎХЇХЎХ¶Х¶ХҐЦЂХ« ХєХЎХїХґХёЦ‚Х©ХµХёЦ‚Х¶", noData: "ХЃХЎХµХ¶ХЎХµХ«Х¶ ХїХѕХµХЎХ¬Х¶ХҐЦЂ Х¤ХҐХј Х№ХЇХЎХ¶", hint: "ХЌХЇХЅХҐЦ„ Listening-ХЁ Ц‡ ХёЦ‚ХІХЎЦЂХЇХҐЦ„ Х±ХЎХµХ¶ХЎХµХ«Х¶ ХєХЎХїХЎХЅХ­ХЎХ¶Ц‰", latest: "ХѕХҐЦЂХ»Х«Х¶ ХЈХ¶ХЎХ°ХЎХїХЎХЇХЎХ¶", repeat: "ФїЦЂХЇХ¶ХҐХ¬" },
  kk: { title: "Айтылым", body: "ТыТЈдау мен дауыстыТ› жауаптардан У™лсіз сУ©здер, кТЇрделі дыбыстар жУ™не балл тарихы.", heatmap: "Айтылым картасы", weak: "Улсіз сУ©здер мен дыбыстар", history: "Балл тарихы", noData: "Узірге дауыс деректері жоТ›", hint: "Listening бастаТЈыз жУ™не дауыстыТ› жауап жіберіТЈіз.", latest: "соТЈТ“ы балл", repeat: "Тљайталау" },
  ky: { title: "Айтылыш", body: "Угуудан жана ТЇн жоопторунан алсыз сУ©здУ©р, татаал ТЇндУ©р жана упай тарыхы.", heatmap: "Айтылыш картасы", weak: "Алсыз сУ©здУ©р жана ТЇндУ©р", history: "Упай тарыхы", noData: "Азырынча ТЇн маалыматы жок", hint: "Listening баштап ТЇн жообун жУ©нУ©тТЇТЈТЇз.", latest: "акыркы упай", repeat: "Кайталоо" },
  ka: { title: "бѓ’бѓђбѓ›бѓќбѓ—бѓҐбѓ›бѓђ", body: "бѓЎбѓЈбѓЎбѓўбѓ бѓЎбѓбѓўбѓ§бѓ•бѓ”бѓ‘бѓ, бѓ бѓ—бѓЈбѓљбѓ бѓ‘бѓ’бѓ”бѓ бѓ”бѓ‘бѓ бѓ“бѓђ бѓҐбѓЈбѓљбѓ”бѓ‘бѓбѓЎ бѓбѓЎбѓўбѓќбѓ бѓбѓђ бѓ›бѓќбѓЎбѓ›бѓ”бѓњбѓбѓ“бѓђбѓњ бѓ“бѓђ бѓ®бѓ›бѓќбѓ•бѓђбѓњбѓ бѓћбѓђбѓЎбѓЈбѓ®бѓ”бѓ‘бѓбѓ“бѓђбѓњ.", heatmap: "бѓ’бѓђбѓ›бѓќбѓ—бѓҐбѓ›бѓбѓЎ бѓ бѓЈбѓ™бѓђ", weak: "бѓЎбѓЈбѓЎбѓўбѓ бѓЎбѓбѓўбѓ§бѓ•бѓ”бѓ‘бѓ бѓ“бѓђ бѓ‘бѓ’бѓ”бѓ бѓ”бѓ‘бѓ", history: "бѓҐбѓЈбѓљбѓ”бѓ‘бѓбѓЎ бѓбѓЎбѓўбѓќбѓ бѓбѓђ", noData: "бѓ®бѓ›бѓќбѓ•бѓђбѓњбѓ бѓ›бѓќбѓњбѓђбѓЄбѓ”бѓ›бѓ”бѓ‘бѓ бѓЇбѓ”бѓ  бѓђбѓ  бѓђбѓ бѓбѓЎ", hint: "бѓ“бѓђбѓбѓ¬бѓ§бѓ”бѓ— Listening бѓ“бѓђ бѓ’бѓђбѓ’бѓ–бѓђбѓ•бѓњбѓ”бѓ— бѓ®бѓ›бѓќбѓ•бѓђбѓњбѓ бѓћбѓђбѓЎбѓЈбѓ®бѓ.", latest: "бѓ‘бѓќбѓљбѓќ бѓҐбѓЈбѓљбѓђ", repeat: "бѓ’бѓђбѓ›бѓ”бѓќбѓ бѓ”бѓ‘бѓђ" },
  uk: { title: "Вимова", body: "Слабкі слова, складні звуки й історія оцінок із аудіювання та голосових відповідей.", heatmap: "Карта вимови", weak: "Слабкі слова й звуки", history: "Історія оцінок", noData: "Поки немає голосових даних", hint: "Запустіть аудіювання і надішліть голосову відповідь.", latest: "остання оцінка", repeat: "Повторити" },
  pl: { title: "Wymowa", body: "SЕ‚abe sЕ‚owa, trudne dЕєwiД™ki i historia wynikГіw z listeningu oraz odpowiedzi gЕ‚osowych.", heatmap: "Mapa wymowy", weak: "SЕ‚abe sЕ‚owa i dЕєwiД™ki", history: "Historia wynikГіw", noData: "Brak danych gЕ‚osowych", hint: "Uruchom Listening i wyЕ›lij odpowiedЕє gЕ‚osowД….", latest: "ostatni wynik", repeat: "PowtГіrz" },
  ro: { title: "PronunИ›ie", body: "Cuvinte slabe, sunete dificile И™i istoricul scorurilor din listening И™i rДѓspunsuri vocale.", heatmap: "HartДѓ de pronunИ›ie", weak: "Cuvinte И™i sunete slabe", history: "Istoric scoruri", noData: "Nu existДѓ Г®ncДѓ date vocale", hint: "PorneИ™te Listening И™i trimite un rДѓspuns vocal.", latest: "ultimul scor", repeat: "RepetДѓ" },
  pt: { title: "PronГєncia", body: "Palavras fracas, sons difГ­ceis e histГіrico de pontuaГ§ГЈo de listening e respostas de voz.", heatmap: "Mapa de pronГєncia", weak: "Palavras e sons fracos", history: "HistГіrico de pontuaГ§ГЈo", noData: "Ainda nГЈo hГЎ dados de voz", hint: "Inicie o Listening e envie uma resposta de voz.", latest: "Гєltima pontuaГ§ГЈo", repeat: "Repetir" },
};

const roleplayUiFallbacks: Record<string, { title: string; subtitle: string; result: string }> = {
  en: { title: "AI roleplay scenarios", subtitle: "Choose a situation: AI starts the dialogue, corrects phrases, and asks the next question.", result: "Roleplay result" },
  ru: { title: "AI-сценарии", subtitle: "Выберите ситуацию: AI начнет диалог, исправит фразы и задаст следующий вопрос.", result: "Результат сценария" },
  es: { title: "Escenarios AI", subtitle: "Elige una situaciГіn: la IA inicia el diГЎlogo, corrige frases y hace la siguiente pregunta.", result: "Resultado del escenario" },
  de: { title: "AI-Rollenspiele", subtitle: "WГ¤hle eine Situation: Die KI startet den Dialog, korrigiert SГ¤tze und stellt die nГ¤chste Frage.", result: "Rollenspiel-Ergebnis" },
  fr: { title: "ScГ©narios IA", subtitle: "Choisissez une situation : l'IA lance le dialogue, corrige les phrases et pose la question suivante.", result: "RГ©sultat du scГ©nario" },
  it: { title: "Scenari AI", subtitle: "Scegli una situazione: l'AI avvia il dialogo, corregge le frasi e fa la domanda successiva.", result: "Risultato scenario" },
  zh: { title: "AI жѓ…ж™ЇеЇ№иЇќ", subtitle: "йЂ‰ж‹©дёЂдёЄењєж™ЇпјљAI ејЂе§‹еЇ№иЇќгЂЃзє ж­ЈеЏҐе­ђе№¶жЏђе‡єдё‹дёЂдёЄй—®йўгЂ‚", result: "жѓ…ж™Їз»“жћњ" },
  ja: { title: "AIгѓ­гѓјгѓ«гѓ—гѓ¬г‚¤", subtitle: "е ґйќўг‚’йЃёгЃ¶гЃЁгЂЃAIгЃЊдјљи©±г‚’е§‹г‚ЃгЂЃиЎЁзЏѕг‚’з›ґгЃ—гЂЃж¬ЎгЃ®иіЄе•Џг‚’гЃ—гЃѕгЃ™гЂ‚", result: "гѓ­гѓјгѓ«гѓ—гѓ¬г‚¤зµђжћњ" },
  ko: { title: "AI лЎ¤н”Њл €мќґ", subtitle: "мѓЃн™©мќ„ м„ нѓќн•л©ґ AIк°Ђ лЊЂн™”лҐј м‹њмћ‘н•кі  л¬ёмћҐмќ„ кµђм •н•л©° л‹¤мќЊ м§€л¬ёмќ„ н•©л‹€л‹¤.", result: "лЎ¤н”Њл €мќґ кІ°кіј" },
  uk: { title: "AI-сценарії", subtitle: "Оберіть ситуацію: AI почне діалог, виправить фрази й поставить наступне питання.", result: "Результат сценарію" },
  pl: { title: "Scenariusze AI", subtitle: "Wybierz sytuacjД™: AI zacznie dialog, poprawi frazy i zada nastД™pne pytanie.", result: "Wynik scenariusza" },
  pt: { title: "CenГЎrios AI", subtitle: "Escolha uma situaГ§ГЈo: a IA inicia o diГЎlogo, corrige frases e faz a prГіxima pergunta.", result: "Resultado do cenГЎrio" },
};

function getRecord(payload: unknown): ApiRecord {
  return payload && typeof payload === "object" ? (payload as ApiRecord) : {};
}

function getPayloadUser(payload: unknown): UserProfile | undefined {
  if (payload && typeof payload === "object" && "user" in payload) {
    const user = (payload as ApiRecord).user;
    if (user && typeof user === "object") return user as UserProfile;
  }
  return undefined;
}

function toChoiceOptions(value: unknown): ChoiceOption[] {
  return Array.isArray(value)
    ? value
        .map((item) => (item && typeof item === "object" ? (item as ChoiceOption) : null))
        .filter((item): item is ChoiceOption => Boolean(item?.id && item?.text))
    : [];
}

function asTutorLesson(value: unknown): TutorLesson | null {
  if (!value || typeof value !== "object") return null;
  const lesson = value as TutorLesson;
  if (!lesson.id || !lesson.title) return null;
  return lesson;
}

function cleanTutorHistoryLabel(value: unknown, fallback = "AI Tutor") {
  const cleaned = cleanAppText(value).replace(/\s+/g, " ").trim();
  if (!cleaned) return fallback;
  const lower = cleaned.toLowerCase();
  const blockedPrefixes = ["to talk about", "topic/theme seed", "goal:", "lesson goal:", "return strict json", "create one complete"];
  if (blockedPrefixes.some((prefix) => lower.startsWith(prefix))) return fallback;
  if (/^(story|retell|question|new words|word check|writing|memory review|complete)$/i.test(cleaned)) return fallback;
  if (/^(topic|theme|level|section|раздел):\s*/i.test(cleaned)) return fallback;
  return cleaned;
}

function readTutorCompletedLessons(key: string): TutorCompletedLessonRecord[] {
  if (!key) return [];
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .map((item) => {
        const record = getRecord(item);
        const lesson = asTutorLesson(record.lesson);
        const id = cleanAppText(record.id || lesson?.id).trim();
        if (!id) return null;
        const aiLessonRecord = getRecord(record.aiLesson || record.ai_lesson || record.lesson_payload);
        const aiLesson = Object.keys(aiLessonRecord).length ? (aiLessonRecord as AiTutorStep["lesson"]) : undefined;
        const completed: TutorCompletedLessonRecord = {
          id,
          lessonId: cleanAppText(record.lessonId || record.lesson_id || lesson?.id).trim(),
          sessionId: cleanAppText(record.sessionId || record.session_id).trim(),
          title: cleanTutorHistoryLabel(record.title || lesson?.title),
          topic: cleanTutorHistoryLabel(record.topic || lesson?.topic, ""),
          level: cleanAppText(record.level || lesson?.level).trim(),
          completedAt: cleanAppText(record.completedAt || record.completed_at).trim() || new Date().toISOString(),
          aiLesson,
          lesson: lesson || undefined,
        };
        return completed;
      })
      .filter((item): item is TutorCompletedLessonRecord => Boolean(item))
      .sort((left, right) => right.completedAt.localeCompare(left.completedAt));
  } catch {
    return [];
  }
}

function writeTutorCompletedLesson(key: string, lesson: { id: string; title: string; topic: string; level: string; lessonId?: string; sessionId?: string; aiLesson?: AiTutorStep["lesson"]; lesson?: TutorLesson }) {
  if (!key || !lesson?.id) return;
  const record: TutorCompletedLessonRecord = {
    id: lesson.id,
    lessonId: cleanAppText(lesson.lessonId).trim(),
    sessionId: cleanAppText(lesson.sessionId).trim(),
    title: cleanTutorHistoryLabel(lesson.title),
    topic: cleanTutorHistoryLabel(lesson.topic, ""),
    level: cleanAppText(lesson.level).trim(),
    completedAt: new Date().toISOString(),
    aiLesson: lesson.aiLesson,
    lesson: lesson.lesson,
  };
  const current = readTutorCompletedLessons(key).filter((item) => item.id !== record.id);
  localStorage.setItem(key, JSON.stringify([record, ...current].slice(0, 100)));
}

function tutorCompletedLessonFromAPI(item: AiTutorCompletedLesson): TutorCompletedLessonRecord | null {
  const lessonId = cleanAppText(item.lesson_id).trim();
  const sessionId = cleanAppText(item.session_id).trim();
  const id = sessionId || lessonId;
  if (!id) return null;
  const aiLessonRecord = getRecord(item.lesson);
  const aiLesson = Object.keys(aiLessonRecord).length ? (aiLessonRecord as AiTutorStep["lesson"]) : undefined;
  const title = cleanTutorHistoryLabel(item.title || aiLesson?.title || item.topic);
  return {
    id,
    lessonId,
    sessionId,
    title,
    topic: cleanTutorHistoryLabel(item.topic || aiLesson?.theme || title, ""),
    level: cleanAppText(item.level || aiLesson?.level).trim(),
    completedAt: cleanAppText(item.completed_at).trim() || new Date().toISOString(),
    aiLesson,
  };
}

function mergeTutorCompletedLessons(primary: TutorCompletedLessonRecord[], fallback: TutorCompletedLessonRecord[]) {
  const result: TutorCompletedLessonRecord[] = [];
  const seen = new Set<string>();
  const add = (item: TutorCompletedLessonRecord) => {
    const keys = [item.sessionId, item.lessonId, item.id].filter(Boolean) as string[];
    if (keys.some((key) => seen.has(key))) return;
    keys.forEach((key) => seen.add(key));
    result.push(item);
  };
  primary.forEach(add);
  fallback.forEach(add);
  return result.sort((left, right) => right.completedAt.localeCompare(left.completedAt));
}

function panelMessage(message: string, tone: ChatMessage["tone"] = "default", title = "NERIVA", details?: ApiRecord, meta?: string): ChatMessage {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    role: tone === "danger" ? "system" : "assistant",
    title,
    body: message,
    tone,
    details,
    meta,
  };
}

function userMessage(message: string, title: string, meta?: string, attachments?: ChatMessage["attachments"]): ChatMessage {
  return {
    id: `${Date.now()}-user-${Math.random().toString(36).slice(2)}`,
    role: "user",
    title,
    body: message,
    meta,
    attachments,
  };
}

function challengeDetails(challenge: WordChallenge | SpellingChallenge | null): ApiRecord {
  if (!challenge) return {};
  return {
    prompt: challenge.prompt,
    context: challenge.context,
    direction: challenge.direction,
    question_audio_text: challenge.prompt,
  };
}

function challengeMessage(challenge: WordChallenge | SpellingChallenge, copy: (key: string, fallback: string) => string) {
  const prompt = cleanAppText(challenge.prompt || challenge.message);
  const context = cleanAppText(challenge.context);
  const direction = cleanAppText(challenge.direction);
  const lines = [prompt, context ? `${copy("context", "Context")}: ${context}` : "", direction ? `${copy("route", "Route")}: ${direction}` : ""];
  return lines.filter(Boolean).join("\n\n") || copy("loading", "Loading...");
}

function updateSessionUser(session: SessionData | null, user: UserProfile): SessionData {
  const currentUser = session?.user;
  const nextUser =
    currentUser && user.navigation_layout === undefined && currentUser.navigation_layout !== undefined
      ? { ...user, navigation_layout: currentUser.navigation_layout }
      : user;
  return {
    ...(session || { authenticated: true }),
    authenticated: true,
    user: nextUser,
  };
}

function recordField(record: ApiRecord, keys: string[]) {
  for (const key of keys) {
    const value = cleanAppText(record[key]);
    if (value) return value;
  }
  return "";
}

function recordList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => cleanAppText(item)).filter(Boolean);
}

function recordMistakes(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (item && typeof item === "object" ? (item as ApiRecord) : null))
    .filter((item): item is ApiRecord => Boolean(item));
}

function clampPercentScore(value: unknown, scaleUnitValue = false) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const scaled = scaleUnitValue && numeric > 0 && numeric <= 1 ? numeric * 100 : numeric;
  return Math.max(0, Math.min(100, Math.round(scaled)));
}

function pronunciationFeedbackScore(value: unknown) {
  const text = cleanAppText(value);
  const preferred = text.match(/(?:score|оценка|балл)[^0-9]{0,16}(\d{1,3})\s*\/\s*100/i);
  if (preferred) return clampPercentScore(preferred[1]);
  const matches = Array.from(text.matchAll(/(\d{1,3})\s*\/\s*100/g));
  const last = matches[matches.length - 1];
  return last ? clampPercentScore(last[1]) : 0;
}

function normalizedPronunciationScore(report: Partial<PronunciationAssessment> | null | undefined) {
  if (!report) return 0;
  const feedbackScore = pronunciationFeedbackScore(report.feedback);
  const rawScore = Number(report.score);
  if (Number.isFinite(rawScore)) {
    if (rawScore > 100 && feedbackScore) return feedbackScore;
    return clampPercentScore(rawScore);
  }
  const similarity = Number(report.similarity);
  if (Number.isFinite(similarity)) {
    if (similarity > 100 && feedbackScore) return feedbackScore;
    return clampPercentScore(similarity, true);
  }
  const averageConfidence = Number(report.average_confidence);
  if (Number.isFinite(averageConfidence)) {
    if (averageConfidence > 100 && feedbackScore) return feedbackScore;
    return clampPercentScore(averageConfidence, true);
  }
  return feedbackScore;
}

function pronunciationFrom(record: ApiRecord): PronunciationAssessment | null {
  const value = record.pronunciation;
  return value && typeof value === "object" ? (value as PronunciationAssessment) : null;
}

function pronunciationNeedsRetry(report: PronunciationAssessment) {
  return report.confidence_source === "logprobs"
    && typeof report.average_confidence === "number"
    && report.average_confidence >= 0
    && report.average_confidence < 0.45;
}

function pronunciationStorageKey(session: SessionData, user: UserProfile) {
  return `poliglot-pronunciation-v2:${asText(session.account?.login || user.telegram_account?.id || "guest", "guest")}`;
}

function pronunciationFingerprint(report: PronunciationAssessment) {
  return JSON.stringify({
    expected: cleanAppText(report.expected),
    spoken: cleanAppText(report.spoken),
    score: normalizedPronunciationScore(report),
    feedback: cleanAppText(report.feedback),
    problemWords: (report.problem_words || []).map((item) => ({
      word: cleanPronunciationWord(item.word),
      spoken: cleanPronunciationWord(item.spoken),
      issue: asText(item.issue, ""),
      tip: asText(item.tip, ""),
    })),
    phonemeIssues: report.phoneme_issues || [],
    stress: cleanAppText(report.stress),
    rhythm: cleanAppText(report.rhythm),
    intonation: cleanAppText(report.intonation),
    tips: (report.tips || []).map((tip) => cleanAppText(tip)),
  });
}

function readPronunciationHistory(key: string): StoredPronunciationAssessment[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item === "object") as StoredPronunciationAssessment[] : [];
  } catch {
    return [];
  }
}

function mergePronunciationHistory(current: PronunciationAssessment[], stored: StoredPronunciationAssessment[]) {
  const seen = new Set<string>();
  const merged: StoredPronunciationAssessment[] = [];
  [...current.map((report) => ({ ...report, createdAt: new Date().toISOString() })), ...stored].forEach((report) => {
    const fingerprint = pronunciationFingerprint(report);
    if (seen.has(fingerprint)) return;
    seen.add(fingerprint);
    merged.push(report);
  });
  return merged.slice(0, 16);
}

function formatPronunciationPlain(record: ApiRecord, copy: (key: string, fallback: string) => string) {
  const p = pronunciationFrom(record);
  if (!p) return "";
  const lines = [
    `${copy("pronunciation_score", "Pronunciation")}: ${normalizedPronunciationScore(p)}/100`,
    `${copy("accent_strength", "Accent")}: ${clampPercentScore(p.accent_strength, true)}/100`,
    `${copy("fluency", "Fluency")}: ${clampPercentScore(p.fluency, true)}/100`,
  ];
  if (p.feedback) lines.push(cleanAppText(p.feedback));
  const problemWords = Array.isArray(p.problem_words)
    ? p.problem_words
      .slice(0, 3)
      .map((item) => cleanPronunciationWord(item.word || item.spoken))
      .filter(Boolean)
    : [];
  if (problemWords.length) {
    lines.push(`${copy("problem_words", "Weak words")}: ${problemWords.join(", ")}`);
  }
  return lines.join("\n");
}

function pronunciationHistoryText(report: PronunciationAssessment, copy: (key: string, fallback: string) => string) {
  const feedback = cleanAppText(report.feedback || "");
  const scorePattern = /^(?:Оценка|Score|Pronunciation|Произношение):\s*\d{1,3}\s*\/\s*100\.?\s*/i;
  const cleaned = feedback.replace(scorePattern, "").trim();
  return cleaned || cleanAppText(report.expected) || copy("pronunciation_history_empty", "Нет текстового комментария.");
}

type LearningRecordFormatOptions = {
  includeContext?: boolean;
  includeExample?: boolean;
  includeMistakes?: boolean;
};

function formatLearningRecord(
  record: ApiRecord,
  copy: (key: string, fallback: string) => string,
  fallback: string,
  options: LearningRecordFormatOptions = {},
) {
  const includeContext = options.includeContext ?? true;
  const includeExample = options.includeExample ?? true;
  const includeMistakes = options.includeMistakes ?? true;
  const lines: string[] = [];
  const main = recordField(record, ["feedback", "reply", "message", "result", "translation", "source_text"]);
  if (main) lines.push(main);

  const correction = recordField(record, ["correction", "model_phrase"]);
  if (correction && !lines.some((line) => line.includes(correction))) lines.push(`${copy("correct_variant", "Correct variant")}: ${correction}`);

  const explanation = recordField(record, ["explanation", "tip"]);
  if (explanation && !lines.some((line) => line.includes(explanation))) lines.push(explanation);

  const context = recordField(record, ["context"]);
  if (includeContext && context && !lines.some((line) => line.includes(context))) lines.push(`${copy("context", "Context")}: ${context}`);

  const example = recordField(record, ["example"]);
  const exampleTranslation = recordField(record, ["example_translation", "exampleTranslation", "context_translation", "translation_ru"]);
  if (includeExample && example) {
    lines.push(`${copy("example", "Example")}: ${example}`);
    if (exampleTranslation && !samePhrasebookText(example, exampleTranslation)) lines.push(`${copy("translation", "Translation")}: ${exampleTranslation}`);
  }

  const mistakes = includeMistakes ? recordMistakes(record.mistakes) : [];
  if (mistakes.length) {
    lines.push(
      `${copy("mistakes", "Mistakes")}: ` +
        mistakes
          .slice(0, 4)
          .map((item) => `${cleanAppText(item.word)} → ${cleanAppText(item.correction)}${item.explanation ? ` (${cleanAppText(item.explanation)})` : ""}`)
          .join("; "),
    );
  }

  const pronunciation = formatPronunciationPlain(record, copy);
  if (pronunciation) lines.push(pronunciation);

  const promoted = recordField(record, ["promoted_to"]);
  if (promoted) lines.push(`${copy("level_updated", "Level updated")}: ${promoted}`);

  return lines.filter(Boolean).join("\n\n") || fallback;
}

function makeTrainerResult(
  record: ApiRecord,
  copy: (key: string, fallback: string) => string,
  selectedId?: string,
  mode?: TrainerResult["mode"],
): TrainerResult {
  const correct = Boolean(record.correct);
  const title = correct ? copy("correct", "Correct") : record.gave_up ? copy("correct_answer", "Correct answer") : copy("try_again", "Try again");
  const compactTrainer = mode === "words" || mode === "word-game" || mode === "spelling";
  const hideSpellingAnswer = mode === "spelling" && !correct && !record.gave_up;
  const body = formatLearningRecord(record, copy, recordField(record, ["word", "translation", "message"]) || title, {
    includeContext: !compactTrainer,
    includeExample: mode !== "spelling" || !hideSpellingAnswer,
    includeMistakes: !hideSpellingAnswer,
  });
  const correctId = recordField(record, ["correct_answer_id", "word_id"]) || (correct ? selectedId : undefined);
  return {
    tone: correct ? "success" : "warning",
    title,
    body,
    selectedId,
    correctId,
    record,
    mode,
  };
}

function awardLevel(user: UserProfile) {
  return Math.max(1, Math.min(20, Number(user.xp_level || 1)));
}

function awardFile(level: number) {
  return `/app/assets/award-${String(Math.max(1, Math.min(20, level))).padStart(2, "0")}.png`;
}

function awardInfo(level: number, copy: (key: string, fallback: string) => string, interfaceLanguage = "en"): AwardInfo {
  const normalized = Math.max(1, Math.min(20, Number(level) || 1));
  const key = String(normalized).padStart(2, "0");
  const language = (interfaceLanguage || "en").toLowerCase().split("-")[0];
  const fallbackRanks = legacyAwardRanks[language] || legacyAwardRanks.en;
  const fallbackStories = legacyAwardStories[language] || legacyAwardStories.en;
  const genericRank = copy("award_rank_template", `Rank {level}`).replace("{level}", String(normalized));
  const genericStory = copy("award_story_template", fallbackStories[normalized - 1]).replace("{level}", String(normalized));
  const rankFromCopy = copy(`award_rank_${key}`, "");
  const storyFromCopy = copy(`award_story_${key}`, "");
  const isPlaceholder = (value: string) => /^award_(rank|story)_\d{2}$/i.test(value.trim()) || /^award_(rank|story)_\d+$/i.test(value.trim());
  const rank = rankFromCopy && rankFromCopy !== genericRank && !isPlaceholder(rankFromCopy) ? rankFromCopy : fallbackRanks[normalized - 1];
  const story = storyFromCopy && storyFromCopy !== genericStory && !isPlaceholder(storyFromCopy) ? storyFromCopy : fallbackStories[normalized - 1];
  return {
    level: normalized,
    rank: cleanAppText(rank),
    story: cleanAppText(story),
  };
}

function premiumPeriodLabel(plan: PremiumPlan | undefined, copy: (key: string, fallback: string) => string) {
  const source = `${plan?.product || ""} ${plan?.title || ""} ${plan?.days_label || ""}`.toLowerCase();
  if (/year|annual|365|год/.test(source)) return copy("premium_period_year", "Год");
  if (/month|30|31|месяц/.test(source)) return copy("premium_period_month", "Месяц");
  if (/year|annual|365|год/.test(source)) return copy("premium_period_year", "Год");
  if (/month|30|31|месяц/.test(source)) return copy("premium_period_month", "Месяц");
  return cleanAppText(plan?.days_label) || copy("premium_period", "Premium");
}

function premiumPlanSource(plan: PremiumPlan | undefined) {
  return `${plan?.product || ""} ${plan?.title || ""} ${plan?.tier || ""} ${plan?.days_label || ""}`.toLowerCase();
}

function premiumPlanIsFree(plan: PremiumPlan | undefined) {
  const source = premiumPlanSource(plan);
  return source.includes("free") || source.includes("basic") || plan?.product === "free";
}

function premiumPlanIsPlatinum(plan: PremiumPlan | undefined) {
  return premiumPlanSource(plan).includes("platinum");
}

function premiumPlanIsPremium(plan: PremiumPlan | undefined) {
  const source = premiumPlanSource(plan);
  return !premiumPlanIsPlatinum(plan) && (source.includes("premium") || source.includes("month") || source.includes("year"));
}

function premiumPlanTierKey(plan: PremiumPlan | undefined) {
  if ((plan?.current || plan?.active || plan?.is_current) && premiumPlanIsFree(plan)) return "free";
  if (premiumPlanIsPlatinum(plan)) return "platinum";
  if (premiumPlanIsPremium(plan)) return "premium";
  if (premiumPlanIsFree(plan)) return "free";
  return cleanAppText(plan?.tier || plan?.product).toLowerCase();
}

function currentUserPlanKey(user: UserProfile) {
  const source = `${user.plan || ""} ${user.premium_until || ""}`.toLowerCase();
  if (source.includes("platinum")) return "platinum";
  if (source.includes("premium")) return "premium";
  if (!user.premium) return "free";
  return "premium";
}

function premiumPlanIsCurrent(plan: PremiumPlan | undefined, user: UserProfile) {
  if (plan?.current || plan?.active || plan?.is_current) return true;
  return premiumPlanTierKey(plan) === currentUserPlanKey(user);
}

function premiumPlanTitle(plan: PremiumPlan, copy: (key: string, fallback: string) => string) {
  const source = premiumPlanSource(plan);
  const title = cleanAppText(plan.title);
  const isYear = source.includes("year") || source.includes("365");
  if (premiumPlanIsFree(plan)) return title || copy("free_plan_title", "Free");
  if (premiumPlanIsPlatinum(plan)) return title || copy(isYear ? "platinum_year_title" : "platinum_month_title", isYear ? "Platinum for a year" : "Platinum");
  if (premiumPlanIsPremium(plan)) return title || copy(isYear ? "premium_year_title" : "premium_month_title", isYear ? "Premium for a year" : "Premium");
  return cleanAppText(plan.title || plan.product || copy("premium", "Premium"));
}

function premiumPlanTier(plan: PremiumPlan, copy: (key: string, fallback: string) => string) {
  const tier = cleanAppText(plan.tier);
  if (tier && !["free", "basic", "premium", "platinum"].includes(tier.toLowerCase())) return tier;
  if (premiumPlanIsFree(plan)) return copy("free_plan_tier", "Free");
  if (premiumPlanIsPlatinum(plan)) return copy("platinum_month_tier", "Platinum");
  if (premiumPlanIsPremium(plan)) return copy("premium_month_tier", "Premium");
  return cleanAppText(plan.tier || plan.product || copy("premium", "Premium"));
}

function premiumPlanLabel(plan: PremiumPlan, copy: (key: string, fallback: string) => string) {
  const label = cleanAppText(plan.label);
  if (label) return label;
  if (premiumPlanIsFree(plan)) return copy("free_plan_label", "Для начала");
  if (premiumPlanIsPlatinum(plan)) return copy("platinum_plan_label", "Intensive");
  if (premiumPlanIsPremium(plan)) return copy("premium_plan_label", "Regular study");
  return premiumPlanTier(plan, copy);
}

function premiumPlanBody(plan: PremiumPlan, copy: (key: string, fallback: string) => string) {
  const source = premiumPlanSource(plan);
  const body = cleanAppText(plan.body);
  if (body) return body;
  if (premiumPlanIsFree(plan)) return copy("free_plan_body", "Basic text learning, word training, Phrasebook, and progress overview. AI Tutor, listening practice, pronunciation scoring, and voice review open in Premium.");
  if (premiumPlanIsPlatinum(plan)) return copy("platinum_month_body", "AI Tutor with maximum daily limits, deeper role-play practice, intensive review practice, and maximum voice and pronunciation practice.");
  if (source.includes("year") || source.includes("365")) return copy("premium_year_body", "Same daily AI audio limits, paid yearly.");
  if (premiumPlanIsPremium(plan)) return copy("premium_month_body", "The main mode for daily practice: AI Tutor, listening practice, pronunciation scoring, AI-guided tutor lessons, voice review, image tools, and expanded daily limits.");
  return cleanAppText(plan.days_label) || copy("premium_month_body", "AI Tutor, listening practice, pronunciation scoring, voice tools, image practice, and focused daily training.");
}

function premiumPlanCatalog(plans: PremiumPlan[], copy: (key: string, fallback: string) => string) {
  const fallback = fallbackPlans(copy);
  const source = plans.length ? plans : fallback;
  const catalog = source.some((plan) => premiumPlanIsFree(plan)) ? source : [fallback[0], ...source];
  const seen = new Set<string>();
  return catalog.filter((plan) => {
    const key = String(plan.product || plan.title || premiumPlanTier(plan, copy)).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function premiumPlanTextList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => cleanAppText(item)).filter(Boolean);
}

function premiumPlanFeatures(plan: PremiumPlan, copy: (key: string, fallback: string) => string): PremiumPlanFeature[] {
  const features = premiumPlanTextList(plan.features);
  const lockedFeatures = premiumPlanTextList(plan.locked_features);
  if (features.length || lockedFeatures.length) {
    return [
      ...features.map((text, index) => ({ text, highlight: index === 0 && !premiumPlanIsFree(plan) })),
      ...lockedFeatures.map((text) => ({ text, locked: true })),
    ];
  }
  if (premiumPlanIsFree(plan)) {
    return [
      { text: copy("free_feature_daily", "Daily habit, starter lessons, and basic word training") },
      { text: copy("free_feature_phrasebook", "Phrasebook and progress overview") },
      { text: copy("free_feature_phrase_audio", "Phrase audio is available") },
      { text: copy("free_feature_no_ai_tutor", "AI Tutor is locked until Premium"), locked: true },
      { text: copy("free_feature_no_audio", "Listening practice and pronunciation scoring need Premium"), locked: true },
    ];
  }
  if (premiumPlanIsPlatinum(plan)) {
    return [
      { text: copy("platinum_feature_ai_tutor", "Maximum daily limits"), highlight: true },
      { text: copy("platinum_feature_voice", "More voice or image-context practice") },
      { text: copy("platinum_feature_priority", "Best mode for dense daily study") },
    ];
  }
  return [
    { text: copy("premium_feature_ai_tutor", "AI-guided tutor lessons included"), highlight: true },
    { text: copy("premium_feature_voice", "Listening practice, pronunciation scoring, image, and translator tools") },
    { text: copy("premium_feature_limits", "Expanded daily limits for steady learning") },
  ];
}

function paymentAmountLine(info: ApiRecord) {
  const currency = asText(info.currency || info.asset || info.network, "");
  const labeled = asText(info.amount_label || info.price_label, "");
  if (labeled) return labeled;
  const raw = asText(info.amount || info.price || info.amount_units, "");
  const numeric = Number(String(raw).replace(",", "."));
  let amount = raw;
  if (Number.isFinite(numeric) && numeric > 0) {
    amount = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 6 }).format(numeric);
  }
  return amount && currency && !amount.toLowerCase().includes(currency.toLowerCase()) ? `${amount} ${currency}` : amount;
}

function isConfirmedPaymentStatus(status: string) {
  return /paid|confirmed|success|succeed|complete|completed/i.test(cleanAppText(status));
}

function readPaymentHistory(key: string): PaymentHistoryItem[] {
  try {
    const value = localStorage.getItem(key);
    if (!value) return [];
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item) => isConfirmedPaymentStatus(asText(item?.status, ""))).slice(0, 20) : [];
  } catch {
    return [];
  }
}

function normalizePhrasebookItems(value: unknown): PhrasebookItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const items: PhrasebookItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as Record<string, unknown>;
    const phrase = cleanAppText(asText(record.phrase, "")).trim();
    if (!phrase) continue;
    const key = phrase.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      id: cleanAppText(asText(record.id, "")) || `${Date.now()}-${items.length}`,
      phrase,
      translation: cleanAppText(asText(record.translation, "")),
      note: cleanAppText(asText(record.note, "")),
      source: (["lesson", "practice", "roleplay", "shadowing", "mistake", "manual", "word", "tool"].includes(asText(record.source, "")) ? asText(record.source, "") : "manual") as PhrasebookSource,
      language: cleanAppText(asText(record.language, "")),
      createdAt: cleanAppText(asText(record.createdAt || record.created_at, "")) || new Date().toISOString(),
    });
  }
  return items.slice(0, 80);
}

function readHabitLog(key: string): Record<string, HabitDay> {
  try {
    const value = localStorage.getItem(key);
    if (!value) return {};
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, HabitDay> : {};
  } catch {
    return {};
  }
}

function normalizeHabitLogValue(value: unknown): Record<string, HabitDay> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, HabitDay> = {};
  Object.entries(value as Record<string, unknown>).forEach(([date, raw]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !raw || typeof raw !== "object" || Array.isArray(raw)) return;
    const record = raw as Record<string, unknown>;
    result[date] = {
      login: Boolean(record.login),
      complete: Boolean(record.complete),
      claimed: Boolean(record.claimed),
      claimedAt: asText(record.claimedAt || record.claimed_at || "", "") || undefined,
      lessons: Number(record.lessons || 0),
      practice: Number(record.practice || 0),
      voice: Number(record.voice || 0),
    };
  });
  return result;
}

function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function monthDateKeys(offset = 0) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
  const keys: string[] = [];
  for (let day = 1; day <= end.getDate(); day += 1) {
    keys.push(localDateKey(new Date(start.getFullYear(), start.getMonth(), day)));
  }
  return keys;
}

function recentDateKeys(days: number, end = new Date()) {
  const keys: string[] = [];
  const cursor = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  for (let index = 0; index < days; index += 1) {
    keys.push(localDateKey(cursor));
    cursor.setDate(cursor.getDate() - 1);
  }
  return keys;
}

function habitWeekTotal(log: Record<string, HabitDay> | undefined, field: "lessons" | "practice" | "voice") {
  return recentDateKeys(7).reduce((total, key) => total + Number(log?.[key]?.[field] || 0), 0);
}

function weeklyGoalFromDailyLimit(limit: unknown, fallback: number) {
  const daily = Number(limit || 0);
  return Math.max(1, Math.round((daily > 0 ? daily : fallback) * 7));
}

function dailyGoalComplete(user: UserProfile) {
  const voiceLimit = Number(user.voice_limit || 0);
  const voiceReady = voiceLimit > 0 ? Number(user.voice_today || 0) >= 1 : true;
  return Number(user.lessons_today || 0) >= 1 && Number(user.practice_today || 0) >= 1 && voiceReady;
}

function dailyBonusLastClaimedAt(user: UserProfile) {
  return asText(user.daily_bonus_last_claimed_at || "", "");
}

function userClaimedDailyBonusToday(user: UserProfile, todayKey = localDateKey()) {
  return Array.isArray(user.daily_bonus_claims) && user.daily_bonus_claims.includes(todayKey);
}

function dailyBonusLocked(day: HabitDay | undefined, user: UserProfile) {
  if (day?.claimed || userClaimedDailyBonusToday(user)) return true;
  const claimedAt = day?.claimedAt || dailyBonusLastClaimedAt(user);
  if (!claimedAt) return false;
  const timestamp = Date.parse(claimedAt);
  if (!Number.isFinite(timestamp)) return false;
  return Date.now() - timestamp < 24 * 60 * 60 * 1000;
}

function updateHabitForToday(current: Record<string, HabitDay>, user: UserProfile) {
  const todayKey = localDateKey();
  const previous = current[todayKey] || {};
  const claimedToday = previous.claimed || userClaimedDailyBonusToday(user, todayKey);
  const claimedAt = previous.claimedAt || dailyBonusLastClaimedAt(user) || undefined;
  return {
    ...current,
    [todayKey]: {
      ...previous,
      login: true,
      complete: previous.complete || dailyGoalComplete(user),
      claimed: claimedToday,
      claimedAt,
      lessons: Number(user.lessons_today || 0),
      practice: Number(user.practice_today || 0),
      voice: Number(user.voice_today || 0),
    },
  };
}

function habitStreak(log: Record<string, HabitDay>) {
  let streak = 0;
  const cursor = new Date();
  for (let index = 0; index < 31; index += 1) {
    const key = localDateKey(cursor);
    if (!log[key]?.complete) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function formatStreakLabel(days: number, user: UserProfile, copy: (key: string, fallback: string) => string) {
  const value = Math.max(0, Math.round(Number(days || 0)));
  const lang = languageCode(user.interface_language);
  if (lang === "ru" || lang === "uk") {
    const mod10 = value % 10;
    const mod100 = value % 100;
    const key = mod10 === 1 && mod100 !== 11 ? "days_streak_one" : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? "days_streak_few" : "days_streak_many";
    const fallback = key === "days_streak_one" ? "день подряд" : key === "days_streak_few" ? "дня подряд" : "дней подряд";
    return `${value} ${copy(key, fallback)}`;
  }
  const key = value === 1 ? "days_streak_one" : "days_streak_many";
  return `${value} ${copy(key, "day streak")}`;
}

function phraseSentenceCandidatesFromText(value: string) {
  const text = cleanAppText(value).replace(/\r/g, "\n").trim();
  if (!text) return [];
  const candidates: string[] = [];
  const serviceLine = /^(correction|исправлен|исправление|пример|example|твоя очередь|your turn|роль|roleplay|ai|нерива|neriva)\s*:/i;
  for (const rawLine of text.split(/\n+/)) {
    const line = rawLine.trim();
    if (!line || serviceLine.test(line)) {
      const [, rest = ""] = line.split(/:\s*/, 2);
      if (!rest || /^(correction|исправлен|исправление|твоя очередь|your turn)$/i.test(line.replace(/:.*/, "").trim())) continue;
      candidates.push(rest);
      continue;
    }
    candidates.push(line);
  }
  return candidates
    .flatMap((line) => line.match(/[^.!?。！？]+[.!?。！？]+|[^.!?。！？]+$/gu) || [])
    .map((item) => item.replace(/^[\s"'“”‘’«»\-–—•]+|[\s"'“”‘’«»]+$/g, "").trim())
    .filter((item) => isUsefulPhraseCandidate(item));
}

function phraseCandidatesFromMessages(messages: ChatMessage[], learningLanguage: string) {
  const learning = languageCode(learningLanguage);
  const candidates: Array<{ phrase: string; source: PhrasebookSource; details?: ApiRecord }> = [];
  const pushCandidate = (phrase: string, source: PhrasebookSource, details?: ApiRecord) => {
    const cleaned = cleanAppText(phrase).replace(/\s+/g, " ").trim();
    if (isUsefulPhraseCandidate(cleaned) && cleaned.length <= 220 && phraseLooksCompatibleWithLanguage(cleaned, learning)) candidates.push({ phrase: cleaned, source, details });
  };
  for (const message of messages) {
    if (message.role === "user") continue;
    const details = getRecord(message.details);
    const source = message.meta === "roleplay" ? "roleplay" : message.meta === "shadowing" ? "shadowing" : message.meta === "practice" ? "practice" : message.meta?.startsWith("tools:") ? "tool" : "lesson";
    const fields = ["correction", "model_phrase", "correction_audio_text", "corrected_text", "example", "target", "phrase", "question_audio_text"];
    for (const field of fields) {
      pushCandidate(recordField(details, [field]), source, details);
    }
    if (message.meta !== "roleplay" && message.meta !== "shadowing") {
      phraseSentenceCandidatesFromText(message.body).forEach((phrase) => pushCandidate(phrase, source, details));
    }
    recordList(details.answer_variants)
      .concat(recordList(details.suggestions), recordList(details.examples), recordList(details.phrases))
      .forEach((phrase) => pushCandidate(phrase, source, details));
    recordMistakes(details.mistakes).forEach((mistake) => {
      pushCandidate(recordField(mistake, ["correction", "example"]), "lesson", {
        ...details,
        note: recordField(mistake, ["word", "explanation", "context"]),
      });
    });
  }
  const seen = new Set<string>();
  return candidates.filter((item) => {
    const key = item.phrase.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 8);
}

function phrasebookKey(value: string) {
  return cleanAppText(value).replace(/\s+/g, " ").trim().toLowerCase();
}

function phraseLooksCompatibleWithLanguage(value: string, language: string) {
  const text = cleanAppText(value);
  const lang = languageCode(language);
  if (!text || !lang) return true;
  const latin = /[A-Za-zÀ-ÖØ-öø-ÿ]/u;
  const cyrillic = /[\u0400-\u04FF]/u;
  const greek = /[\u0370-\u03FF]/u;
  const arabic = /[\u0600-\u06FF]/u;
  const devanagari = /[\u0900-\u097F]/u;
  const bengali = /[\u0980-\u09FF]/u;
  const tamil = /[\u0B80-\u0BFF]/u;
  const telugu = /[\u0C00-\u0C7F]/u;
  const thai = /[\u0E00-\u0E7F]/u;
  const cjk = /[\u3400-\u9FFF]/u;
  const japanese = /[\u3040-\u30FF]/u;
  const korean = /[\uAC00-\uD7AF]/u;
  const nonLatin = cyrillic.test(text) || greek.test(text) || arabic.test(text) || devanagari.test(text) || bengali.test(text) || tamil.test(text) || telugu.test(text) || thai.test(text) || cjk.test(text) || japanese.test(text) || korean.test(text);
  if (["en", "es", "de", "fr", "it", "pt", "nl", "sv", "tr", "vi", "id", "pl", "ro", "cs", "hu"].includes(lang)) return latin.test(text) && !nonLatin;
  if (["ru", "uk", "kk", "ky", "tt", "tg"].includes(lang)) return cyrillic.test(text);
  if (lang === "el") return greek.test(text);
  if (lang === "ar") return arabic.test(text);
  if (lang === "hi") return devanagari.test(text);
  if (lang === "bn") return bengali.test(text);
  if (lang === "ta") return tamil.test(text);
  if (lang === "te") return telugu.test(text);
  if (lang === "th") return thai.test(text);
  if (lang === "zh") return cjk.test(text);
  if (lang === "ja") return japanese.test(text) || cjk.test(text);
  if (lang === "ko") return korean.test(text);
  return true;
}

function phraseCandidatesFromToolMessages(messages: ChatMessage[], learningLanguage: string) {
  const learning = languageCode(learningLanguage);
  const candidates: Array<{ phrase: string; source: PhrasebookSource; details?: ApiRecord }> = [];
  const pushCandidate = (phrase: string, details?: ApiRecord) => {
    const cleaned = cleanAppText(phrase).replace(/\s+/g, " ").trim();
    if (isUsefulPhraseCandidate(cleaned) && cleaned.length <= 220 && phraseLooksCompatibleWithLanguage(cleaned, learning)) {
      candidates.push({ phrase: cleaned, source: "tool", details });
    }
  };
  for (const message of messages) {
    if (message.role === "user") continue;
    const details = getRecord(message.details);
    const sourceLanguage = languageCode(recordField(details, ["source_language"]));
    const targetLanguage = languageCode(recordField(details, ["target_language"]));
    const sourceLooksLearned = !sourceLanguage || sourceLanguage === "auto" || sourceLanguage === learning;
    const targetLooksLearned = Boolean(targetLanguage && targetLanguage === learning);
    if (sourceLooksLearned) {
      [recordField(details, ["source_text"]), recordField(details, ["transcript"])].forEach((phrase) => pushCandidate(phrase, details));
    }
    if (targetLooksLearned) {
      [recordField(details, ["translation"]), recordField(details, ["result"])].forEach((phrase) => pushCandidate(phrase, details));
    }
    if (!sourceLooksLearned && !targetLooksLearned) {
      [recordField(details, ["source_text"]), recordField(details, ["transcript"]), recordField(details, ["translation"])].forEach((phrase) => pushCandidate(phrase, details));
    }
    recordList(details.examples).concat(recordList(details.phrases), recordList(details.suggestions)).forEach((phrase) => pushCandidate(phrase, details));
  }
  const seen = new Set<string>();
  return candidates.filter((item) => {
    const key = phrasebookKey(item.phrase);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 8);
}

function samePhrasebookText(left: string | undefined, right: string | undefined) {
  const a = phrasebookKey(left || "");
  const b = phrasebookKey(right || "");
  return Boolean(a && b && a === b);
}

function isUsefulPhraseCandidate(value: string) {
  const phrase = cleanAppText(value).replace(/\s+/g, " ").trim();
  if (phrase.length < 4 || phrase.length > 220) return false;
  if (!/[\p{L}\p{N}]/u.test(phrase)) return false;
  if (/^[\p{P}\p{S}\s]+$/u.test(phrase)) return false;
  if (/^[?.!,;:]+$/.test(phrase)) return false;
  return true;
}

function mistakeCategory(item: MistakeItem): MistakeCategory {
  const source = `${item.word || ""} ${item.correction || ""} ${item.context || ""} ${item.explanation || ""}`.toLowerCase();
  if (/(please|polite|rude|would|could|thank|tone|request|order|вежлив|просьб|заказ|тон|пожалуйста|спасибо)/i.test(source)) return "politeness";
  if (/(word order|order|position|место слова|порядок|позици|перестав|поставь|поставил)/i.test(source)) return "word-order";
  if (/(spelling|typo|letter|orthograph|правопис|орфограф|букв|опечат|написан)/i.test(source)) return "spelling";
  if (/(vocab|lexic|word choice|meaning|словар|лексик|значени|не то слово|выбор слова)/i.test(source)) return "vocabulary";
  if (/(please|polite|rude|would|could|thank|вежлив|просьб|заказ|тон)/i.test(source)) return "politeness";
  if (/(word order|order|position|порядок|позици|перестав|место слова)/i.test(source)) return "word-order";
  if (/(spelling|typo|letter|orthograph|правопис|орфограф|букв|опечат)/i.test(source)) return "spelling";
  if (/(vocab|lexic|word choice|meaning|словар|лексик|значени|не то слово)/i.test(source)) return "vocabulary";
  return "grammar";
}

function mistakeCategoryLabel(category: MistakeCategory, copy: (key: string, fallback: string) => string) {
  const labels: Record<MistakeCategory, string> = {
    grammar: copy("mistake_group_grammar", "Grammar"),
    "word-order": copy("mistake_group_word_order", "Word order"),
    vocabulary: copy("mistake_group_vocabulary", "Vocabulary"),
    politeness: copy("mistake_group_politeness", "Politeness"),
    spelling: copy("mistake_group_spelling", "Spelling"),
  };
  return labels[category];
}

type ActiveLessonTextRetry = LessonTextRetryAction & { messageId: string; expiresAt: number };

const tutorDraftPrefix = "poliglot-tutor-draft-v2:";

function clearTutorDrafts() {
  try {
    const store = window.sessionStorage;
    for (let index = store.length - 1; index >= 0; index--) {
      const key = store.key(index);
      if (key && (key.startsWith(tutorDraftPrefix) || key.startsWith("poliglot-tutor-draft:"))) store.removeItem(key);
    }
  } catch { /* Browser storage can be blocked. */ }
}

export function App() {
  const [scope, commitSession] = useState<SessionScope>({ session: null, generation: 0, closing: false });
  const { session, generation, closing } = scope;
  const activeNotes = useRef<number | null>(null);
  const [initialAuthMarker] = useState(() => browserAuthMarker());
  const authMarker = useRef(initialAuthMarker);
  const authReloading = useRef(false);
  const [telegramLaunchDetected] = useState(() => telegramProofOnLoad !== null);
  const telegramProof = useRef(telegramProofOnLoad);
  const telegramRequest = useRef<AbortController | null>(null);
  const telegramMounted = useRef(false);
  const telegramReadyNotified = useRef(false);
  const telegramAudience = useRef({ generation, anonymous: false });
  const [telegramMiniAppState, setTelegramMiniAppState] = useState<MiniAppLoginState>("hidden");
  const clearTelegramLaunch = useCallback(() => {
    telegramProof.current = null;
    const pending = telegramRequest.current;
    telegramRequest.current = null;
    pending?.abort();
  }, []);
  useLayoutEffect(() => {
    telegramProofOnLoad = null;
    telegramMounted.current = true;
    const onPageHide = () => {
      if (!telegramProof.current && !telegramRequest.current) return;
      clearTelegramLaunch();
      setTelegramMiniAppState("hidden");
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      telegramMounted.current = false;
      window.removeEventListener("pagehide", onPageHide);
      // React's development StrictMode immediately remounts the same instance.
      queueMicrotask(() => { if (!telegramMounted.current) clearTelegramLaunch(); });
    };
  }, [clearTelegramLaunch]);
  useLayoutEffect(() => {
    telegramAudience.current = { generation, anonymous: session?.authenticated === false && !closing };
    if (closing || session?.authenticated) clearTelegramLaunch();
  }, [generation, closing, session?.authenticated, clearTelegramLaunch]);
  const activeLessonScope = useRef<object | null>(null);
  const reviewLessonEpoch = useRef(0);
  const activeLessonTextRetry = useRef<ActiveLessonTextRetry | null>(null);
  const [lessonTextRetry, setLessonTextRetry] = useState<ActiveLessonTextRetry | null>(null);
  const clearLessonTextRetry = useCallback(() => {
    activeLessonTextRetry.current = null;
    setLessonTextRetry(null);
  }, []);
  const checkBrowserAuth = useCallback(() => {
    if (authReloading.current) return false;
    if (isBrowserAuthCurrent(authMarker.current)) return true;
    authReloading.current = true;
    clearTelegramLaunch();
    clearTutorDrafts();
    activeNotes.current = null;
    activeLessonScope.current = null;
    clearLessonTextRetry();
    commitSession((current) => closeSession(current, current.generation));
    // Use a fresh page so no in-memory learner state carries over to another account.
    location.reload();
    return false;
  }, [clearLessonTextRetry, clearTelegramLaunch]);
  const lessonReviewGuard = useCallback(() => {
    const marker = activeLessonScope.current;
    const epoch = reviewLessonEpoch.current;
    return () => Boolean(marker) && activeLessonScope.current === marker && reviewLessonEpoch.current === epoch && checkBrowserAuth();
  }, [checkBrowserAuth]);
  const setSession = useCallback((change: SessionChange) => {
    if (checkBrowserAuth()) commitSession((current) => applySession(current, generation, change));
  }, [checkBrowserAuth, generation]);
  const [sessionLoading, setSessionLoading] = useState(true);
  const completeBrowserLogin = (data: SessionData) => {
    if (!checkBrowserAuth()) return false;
    clearTelegramLaunch();
    clearTutorDrafts();
    authMarker.current = publishBrowserAuthChange();
    setSession(data);
    return true;
  };
  const cancelTelegramMiniApp = () => {
    clearTelegramLaunch();
    setTelegramMiniAppState("hidden");
  };

  useEffect(() => {
    if (sessionLoading || !telegramLaunchDetected || telegramReadyNotified.current) return;
    telegramReadyNotified.current = true;
    notifyTelegramMiniAppReady();
  }, [sessionLoading, telegramLaunchDetected]);

  useEffect(() => {
    if (sessionLoading || !telegramProof.current) return;
    if (!telegramAudience.current.anonymous || !checkBrowserAuth()) {
      clearTelegramLaunch();
      return;
    }
    const controller = new AbortController();
    telegramRequest.current = controller;
    const marker = authMarker.current;
    const active = () => telegramMounted.current && !controller.signal.aborted && telegramRequest.current === controller &&
      telegramAudience.current.anonymous && telegramAudience.current.generation === generation && marker === authMarker.current && checkBrowserAuth();
    const fail = () => {
      if (!active()) return;
      clearTelegramLaunch();
      setTelegramMiniAppState("failed");
    };
    const timeout = window.setTimeout(fail, 12000);
    void (async () => {
      try {
        const response = await fetch(telegramMiniAppPath, {
          method: "GET", mode: "same-origin", credentials: "same-origin", cache: "no-store",
          redirect: "error", referrerPolicy: "no-referrer", signal: controller.signal,
        });
        if (!active()) return;
        if (!response.ok) {
          if (response.status === 404) clearTelegramLaunch();
          else fail();
          return;
        }
        const capability = await response.json() as { enabled?: unknown } | null;
        if (!active()) return;
        if (capability?.enabled === true) setTelegramMiniAppState("offer");
        else clearTelegramLaunch();
      } catch {
        fail();
      } finally {
        window.clearTimeout(timeout);
        if (telegramRequest.current === controller) telegramRequest.current = null;
      }
    })();
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
      if (telegramRequest.current === controller) telegramRequest.current = null;
    };
  }, [sessionLoading, generation, closing, session?.authenticated, checkBrowserAuth, clearTelegramLaunch]);

  const confirmTelegramMiniApp = async () => {
    // Consume the in-memory launch synchronously, before any await or React render.
    let initData = telegramProof.current;
    if (telegramMiniAppState !== "offer" || !initData || telegramRequest.current ||
        !telegramAudience.current.anonymous || !checkBrowserAuth()) return;
    telegramProof.current = null;
    const controller = new AbortController();
    telegramRequest.current = controller;
    const marker = authMarker.current;
    const active = () => telegramMounted.current && !controller.signal.aborted && telegramRequest.current === controller &&
      telegramAudience.current.anonymous && telegramAudience.current.generation === generation && marker === authMarker.current && checkBrowserAuth();
    const fail = () => {
      if (!active()) return;
      clearTelegramLaunch();
      setTelegramMiniAppState("failed");
    };
    const timeout = window.setTimeout(fail, 12000);
    setTelegramMiniAppState("pending");
    try {
      const pending = fetch(telegramMiniAppPath, {
        method: "POST", mode: "same-origin", credentials: "same-origin", cache: "no-store",
        redirect: "error", referrerPolicy: "no-referrer", signal: controller.signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ init_data: initData }),
      });
      initData = null;
      const response = await pending;
      if (!active()) return;
      if (!response.ok) { fail(); return; }
      const nextSession = await response.json() as SessionData | null;
      if (!active()) return;
      if (!nextSession?.authenticated || !notesOwner(nextSession)) { fail(); return; }
      setTelegramMiniAppState("hidden");
      completeBrowserLogin(nextSession);
    } catch {
      fail();
    } finally {
      initData = null;
      window.clearTimeout(timeout);
      if (telegramRequest.current === controller) telegramRequest.current = null;
    }
  };
  const [activeView, setActiveView] = useState<ViewId>(() => normalizeView(new URLSearchParams(location.search).get("view")));
  const [notFoundPath, setNotFoundPath] = useState(() => currentNotFoundPath());
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem("poliglot-theme") === "dark" ? "dark" : "light"));
  // Платформа (mobile|desktop) — единый источник истины из lib/platform.ts,
  // синхронный с CSS @media (max-width: 760px). Выставляет data-platform на <html>
  // и переключает платформенную навигацию (FunctionRibbon на ПК / MobileBottomNav на мобильных).
  const platform = usePlatformAttribute();
  const [brightness, setBrightness] = useState(() => {
    const saved = Number(localStorage.getItem("poliglot-brightness") || 100);
    return Number.isFinite(saved) ? Math.min(125, Math.max(65, saved)) : 100;
  });
  const [busy, setBusy] = useState<string | null>(null);
  const pendingActionsRef = useRef(new Set<string>());
  const updateSafeRef = useRef(false);
  const [status, setStatus] = useState<{ kind: StatusKind; text: string; notesGeneration?: number } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    panelMessage(appCopy("ru", "ready_body"), "default", appCopy("ru", "ready_title")),
  ]);
  const messageObjectUrlsRef = useRef<Set<string>>(new Set());
  const [activeLessonTaskId, setActiveLessonTaskId] = useState("");
  const lessonAttempt = useRef<{ prompt: string; owner: string; id: string; startedAt: number } | null>(null);
  const [draft, setDraft] = useState("");
  const [savedLessonDraft, setSavedLessonDraft] = useState("");
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [wordChallenge, setWordChallenge] = useState<WordChallenge | null>(null);
  const [wordResult, setWordResult] = useState<TrainerResult | null>(null);
  const [wordGameResult, setWordGameResult] = useState<TrainerResult | null>(null);
  const [aiTutorSessionId, setAiTutorSessionId] = useState("");
  const tutorOwner = notesOwner(session);
  const tutorActorRef = useRef(tutorOwner);
  const tutorProfile = JSON.stringify([
    session?.user?.learning_language || "", session?.user?.interface_language || "",
    session?.user?.level || "", session?.user?.learning_focus || "",
  ]);
  const tutorContext = useRef({ id: aiTutorSessionId, profile: tutorProfile });
  const tutorRestoreController = useRef<AbortController | null>(null);
  const tutorEnteredByAction = useRef(false);
  const [tutorRestoreState, setTutorRestoreState] = useState<TutorRestoreState | null>("checking");
  const [tutorRestoreRetry, setTutorRestoreRetry] = useState(0);
  useLayoutEffect(() => {
    const profileChanged = tutorContext.current.profile !== tutorProfile;
    tutorContext.current = { id: aiTutorSessionId, profile: tutorProfile };
    const previous = tutorActorRef.current;
    tutorActorRef.current = tutorOwner;
    if (previous && (previous !== tutorOwner || profileChanged)) {
      if (previous !== tutorOwner) clearTutorDrafts();
      tutorRestoreController.current?.abort();
      tutorEnteredByAction.current = false;
      setAiTutorSessionId("");
      setAiTutorStep(null);
      setAiTutorFeedback(null);
      setAiTutorFeedbackStage("");
      setTutorReview({});
      setTutorLoadError("");
    }
  }, [aiTutorSessionId, tutorOwner, tutorProfile]);
  const [aiTutorStep, setAiTutorStep] = useState<AiTutorStep | null>(null);
  updateSafeRef.current = !busy && !draft.trim() && !voiceFile && !imageFile
    && !activeLessonTaskId && !aiTutorStep;
  const [aiTutorFeedback, setAiTutorFeedback] = useState<AiTutorFeedbackState | null>(null);
  const [aiTutorFeedbackStage, setAiTutorFeedbackStage] = useState("");
  const [tutorReview, setTutorReview] = useState<{ error?: string; choice?: string }>({});
  const [tutorLoadError, setTutorLoadError] = useState("");
  const [spellingChallenge, setSpellingChallenge] = useState<SpellingChallenge | null>(null);
  const [spellingResult, setSpellingResult] = useState<TrainerResult | null>(null);
  const [levelQuestion, setLevelQuestion] = useState<LevelQuestion | null>(null);
  const [levelResult, setLevelResult] = useState<TrainerResult | null>(null);
  const [vocabulary, setVocabulary] = useState<VocabularyItem[]>([]);
  const [vocabularyMeta, setVocabularyMeta] = useState<VocabularyPage>({ page: 0, page_size: 10, total: 0, total_pages: 1 });
  const [mistakes, setMistakes] = useState<MistakeItem[]>([]);
  const [mistakePractice, setMistakePractice] = useState<MistakeItem | null>(null);
  const [mistakePracticeIndex, setMistakePracticeIndex] = useState<number | null>(null);
  const [mistakeAnswer, setMistakeAnswer] = useState("");
  const [mistakeResult, setMistakeResult] = useState<TrainerResult | null>(null);
  const [mistakeTransfer, setMistakeTransfer] = useState<{ task: MistakeTransferTask; reviewId?: string; savedAnswer?: string } | null>(null);
  const [shadowingTarget, setShadowingTarget] = useState("");
  const [pronunciationTarget, setPronunciationTarget] = useState("");
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardMeta, setLeaderboardMeta] = useState<LeaderboardMeta>({ language: "", languageName: "" });
  const [leaderboardLanguage, setLeaderboardLanguage] = useState("global");
  const [premiumPlans, setPremiumPlans] = useState<PremiumPlan[] | null>(null);
  const [payment, setPayment] = useState<PaymentState | null>(null);
  const [paymentNotice, setPaymentNotice] = useState<PaymentNotice | null>(null);
  const [paymentHistory, setPaymentHistory] = useState<PaymentHistoryItem[]>([]);
  const [habitLog, setHabitLog] = useState<Record<string, HabitDay>>({});

  useEffect(() => {
    return () => {
      messageObjectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      messageObjectUrlsRef.current.clear();
    };
  }, []);
  const [dailyBonus, setDailyBonus] = useState<DailyBonusNotice | null>(null);
  const [xpGain, setXPGain] = useState<XPGainNotice | null>(null);
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [selectedAwardLevel, setSelectedAwardLevel] = useState<number | null>(null);
  const [activationKey, setActivationKey] = useState("");
  const [toolMode, setToolMode] = useState<ToolMode>("translator");
  const [toolSourceLanguage, setToolSourceLanguage] = useState("auto");
  const [toolTargetLanguage, setToolTargetLanguage] = useState("ru");
  const [toolVoiceFile, setToolVoiceFile] = useState<File | null>(null);
  const [toolImageFile, setToolImageFile] = useState<File | null>(null);
  const [toolResult, setToolResult] = useState<TranslatorResult | null>(null);
  const [roleplayResult, setRoleplayResult] = useState<ChatMessage | null>(null);
  const [roleplayEntry, setRoleplayEntry] = useState<RoleplayScenario | null>(null);
  const bootstrappedRef = useRef(false);
  const lastPremiumUntilRef = useRef("");
  const viewHistoryReadyRef = useRef(false);
  const suppressHistoryPushRef = useRef(false);
  const autoDailyBonusClaimRef = useRef("");
  const xpGainTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("poliglot-theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("poliglot-brightness", String(brightness));
  }, [brightness]);

  // Синхронизация платформенного URL-префикса: /app/mobile ↔ /app/desktop.
  // /app — универсальный вход, адаптируется под устройство без редиректа;
  // явные платформенные пути нормализуются под текущую платформу.
  useEffect(() => {
    const normalizedPath = location.pathname.replace(/\/+$/, "").toLowerCase();
    if (normalizedPath !== "/app/mobile" && normalizedPath !== "/app/desktop") return;
    const targetPath = platform === "mobile" ? "/app/mobile" : "/app/desktop";
    if (normalizedPath !== targetPath) {
      window.history.replaceState(window.history.state, "", `${targetPath}${location.search}${location.hash}`);
    }
  }, [platform]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let refreshing = false;
    const hadController = !!navigator.serviceWorker.controller;
    const reloadWhenControlled = () => {
      if (!hadController || refreshing) return;
      if (!updateSafeRef.current || document.querySelector('textarea[data-unsaved="true"]')) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", reloadWhenControlled);
      navigator.serviceWorker
        .register("/app/offline-deck-sw.js", { updateViaCache: "none" })
      .then((registration) => {
        registration.update().catch(() => undefined);
        if (registration.waiting) {
          registration.waiting.postMessage({ type: "SKIP_WAITING" });
        }
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              worker.postMessage({ type: "SKIP_WAITING" });
            }
          });
        });
      })
      .catch(() => undefined);
    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", reloadWhenControlled);
    };
  }, []);

  useEffect(() => {
    const check = () => { checkBrowserAuth(); };
    const onStorage = (event: StorageEvent) => {
      if (event.key === BROWSER_AUTH_CHANGE_KEY || event.key === null) check();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", check);
    check();
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", check);
    };
  }, [checkBrowserAuth]);

  useEffect(() => {
    let cancelled = false;
    api<SessionData>("/api/session", { cache: "no-store" })
      .then((data) => {
        if (cancelled || !checkBrowserAuth()) return;
        setSession(data);
        const activeLessonPrompt = cleanAppText(data.user?.active_lesson_prompt).trim();
        if (activeLessonPrompt) {
          const taskId = ordinaryLessonAttemptId(data.user?.active_lesson_attempt_id) || "session-active-lesson";
          const instruction = cleanAppText(data.user?.active_lesson_instruction).trim()
            || appCopy(data.user?.interface_language || "ru", "new_lesson_title", "New lesson");
          setActiveLessonTaskId(taskId);
          setMessages((current) => [
            panelMessage(activeLessonPrompt, "default", instruction, { lesson: activeLessonPrompt, instruction, task_id: taskId }, "lesson"),
            ...current.filter((message) => message.meta !== "lesson"),
          ]);
        }
      })
      .catch((error) => {
        if (!cancelled) setStatus({ kind: "error", text: error instanceof Error ? error.message : appCopy("ru", "session_failed") });
      })
      .finally(() => {
        if (!cancelled) setSessionLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isAuthStandaloneRoute() || notFoundPath) return;
    const url = new URL(location.href);
    url.searchParams.set("view", activeView);
    const state = { poliglotApp: true, view: activeView };
    if (!viewHistoryReadyRef.current) {
      history.replaceState(state, "", url);
      viewHistoryReadyRef.current = true;
      return;
    }
    if (suppressHistoryPushRef.current) {
      suppressHistoryPushRef.current = false;
      history.replaceState(state, "", url);
      return;
    }
    history.pushState(state, "", url);
  }, [activeView, notFoundPath]);

  useEffect(() => {
    const handlePopState = () => {
      const missing = currentNotFoundPath();
      if (missing) {
        setNotFoundPath(missing);
        return;
      }
      suppressHistoryPushRef.current = true;
      setNotFoundPath("");
      setActiveView(normalizeView(new URLSearchParams(location.search).get("view")));
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const user = session?.user || {};

  useEffect(() => {
    if (user.interface_language) document.documentElement.lang = normalizeAppLocale(user.interface_language);
  }, [user.interface_language]);

  useEffect(() => {
    if (user.interface_language && toolTargetLanguage === "ru") {
      setToolTargetLanguage(user.interface_language);
    }
  }, [toolTargetLanguage, user.interface_language]);

  const copy = (key: string, fallback: string) => {
    const clientValue = appCopy(user.interface_language, key, fallback);
    if (clientValue && clientValue !== key && !isGenericSectionCopy(clientValue)) return clientValue;
    const serverValue =
      cleanAppText(session?.copy?.[key]) ||
      cleanAppText(session?.tool_copy?.[key]) ||
      cleanAppText(session?.premium_copy?.[key]) ||
      cleanAppText(session?.system_copy?.[key]) ||
      "";
    if (serverValue && !isGenericSectionCopy(serverValue)) return serverValue;
    return (
      cleanAppText(pronunciationFallbackForKey(user.interface_language, key)) ||
      cleanAppText(roleplayFallbackForKey(user.interface_language, key)) ||
      clientValue ||
      cleanAppText(fallback)
    );
  };

  const accountKey = asText(session?.account?.login || user.telegram_account?.id || "guest", "guest");
  // The session is the only Notes source. Never render the previous account's
  // list while waiting for a post-render effect to copy the new profile.
  const owner = notesOwner(session);
  const lessonFeedbackScope = owner ? JSON.stringify([owner, generation, user.learning_language, user.interface_language]) : undefined;
  const phrasebook = useMemo(() => owner ? normalizePhrasebookItems(user.phrasebook) : [], [owner, user.phrasebook]);
  useLayoutEffect(() => {
    activeNotes.current = owner ? generation : null;
    return () => { activeNotes.current = null; };
  }, [owner, generation]);
  useLayoutEffect(() => {
    const marker = lessonFeedbackScope && !closing ? {} : null;
    activeLessonScope.current = marker;
    clearLessonTextRetry();
    return () => {
      if (activeLessonScope.current === marker) activeLessonScope.current = null;
      activeLessonTextRetry.current = null;
    };
  }, [lessonFeedbackScope, closing, clearLessonTextRetry]);
  useEffect(() => {
    if (!lessonTextRetry) return;
    const expiry = window.setTimeout(() => {
      if (activeLessonTextRetry.current === lessonTextRetry) clearLessonTextRetry();
    }, Math.max(0, lessonTextRetry.expiresAt - Date.now()));
    return () => window.clearTimeout(expiry);
  }, [lessonTextRetry, clearLessonTextRetry]);
  const lessonPrompt = messages.find((message) => message.meta === "lesson" && message.details?.task_id === activeLessonTaskId && message.tone === "default")?.body;
  const lessonDraftKey = `neriva-lesson-draft:${accountKey}`;
  const lessonAttemptKey = `neriva-lesson-attempt:${accountKey}`;
  useEffect(() => {
    if (!activeLessonTaskId || !lessonPrompt || accountKey === "guest") {
      setSavedLessonDraft("");
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(lessonDraftKey) || "null");
      const serverId = ordinaryLessonAttemptId(activeLessonTaskId);
      const sameTask = serverId ? saved?.serverAttemptId === serverId : !saved?.serverAttemptId;
      setSavedLessonDraft(sameTask && saved?.prompt === lessonPrompt && typeof saved.answer === "string" ? saved.answer : "");
    } catch {
      setSavedLessonDraft("");
    }
  }, [activeLessonTaskId, lessonPrompt, lessonDraftKey, accountKey]);

  function updateLessonDraft(answer: string) {
    setSavedLessonDraft(answer);
    if (accountKey === "guest" || !lessonPrompt) return;
    try {
      if (answer) localStorage.setItem(lessonDraftKey, JSON.stringify({ prompt: lessonPrompt, answer, serverAttemptId: ordinaryLessonAttemptId(activeLessonTaskId) || undefined }));
      else localStorage.removeItem(lessonDraftKey);
    } catch {
      // Keep the in-memory draft if storage is unavailable.
    }
  }
  useEffect(() => {
    if (session) selectOfflineOwner(session.authenticated ? asText(session.account?.login || user.telegram_account?.id) : "");
  }, [session?.authenticated, accountKey]);
  useEffect(() => {
    if (!session?.authenticated || accountKey === "guest") return;
    const controller = new AbortController();
    const sync = () => void syncOfflineCards(accountKey, controller.signal);
    if (navigator.onLine) sync();
    window.addEventListener("online", sync);
    return () => {
      controller.abort();
      window.removeEventListener("online", sync);
    };
  }, [session?.authenticated, accountKey]);
  useEffect(() => {
    if (sessionLoading || session || navigator.onLine) return;
    const reconnect = () => location.reload();
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [session, sessionLoading]);
  const onboardingKey = `poliglot-onboarding-v2:${accountKey}`;
  const paymentHistoryKey = `poliglot-payment-history-v2:${accountKey}`;
  const habitKey = `poliglot-habit-v2:${accountKey}`;

  const showXPGain = (xp: number, total?: number, title?: string) => {
    const amount = Math.max(0, Math.round(Number(xp || 0)));
    if (!amount) return;
    if (xpGainTimerRef.current) window.clearTimeout(xpGainTimerRef.current);
    setXPGain({ xp: amount, total: Number.isFinite(total) ? Math.round(Number(total)) : undefined, title });
    xpGainTimerRef.current = window.setTimeout(() => setXPGain(null), 4000);
  };

  useEffect(() => {
    return () => {
      if (xpGainTimerRef.current) window.clearTimeout(xpGainTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!session?.authenticated) return;
    setPaymentHistory(readPaymentHistory(paymentHistoryKey));
    const serverHabitLog = normalizeHabitLogValue(user.habit_log);
    const localHabitLog = readHabitLog(habitKey);
    const mergedHabitLog = { ...localHabitLog, ...serverHabitLog };
    setHabitLog(mergedHabitLog);
    localStorage.setItem(habitKey, JSON.stringify(mergedHabitLog));
    if (!localStorage.getItem(onboardingKey)) setOnboardingOpen(true);
  }, [session?.authenticated, paymentHistoryKey, habitKey, onboardingKey, user.habit_log]);

  useEffect(() => {
    if (!session?.authenticated) return;
    setHabitLog((current) => {
      const next = updateHabitForToday(current, user);
      localStorage.setItem(habitKey, JSON.stringify(next));
      return next;
    });
  }, [session?.authenticated, habitKey, user.lessons_today, user.practice_today, user.voice_today]);

  const rememberPaymentHistory = useCallback(
    (entry: PaymentHistoryItem) => {
      if (!isConfirmedPaymentStatus(entry.status)) return;
      setPaymentHistory((current) => {
        const next = [entry, ...current.filter((item) => item.id !== entry.id)].slice(0, 20);
        localStorage.setItem(paymentHistoryKey, JSON.stringify(next));
        return next;
      });
    },
    [paymentHistoryKey],
  );

  const noteError = useCallback((error: unknown, text: string) => {
    if (!checkBrowserAuth() || activeNotes.current !== generation) return;
    if (error instanceof ApiError && error.status === 401) {
      activeNotes.current = null;
      setSession({ authenticated: false });
      return;
    }
    setStatus({ kind: "error", text, notesGeneration: generation });
  }, [checkBrowserAuth, generation, setSession]);

  const savePhrase = useCallback(
    async (phrase: string, source: PhrasebookSource, details?: ApiRecord) => {
      const cleaned = cleanAppText(phrase).trim();
      if (!cleaned || !checkBrowserAuth() || activeNotes.current !== generation) return;
      const translation = cleanAppText(recordField(details || {}, ["translation", "prompt", "message"]));
      const rawNote = cleanAppText(recordField(details || {}, ["note", "context"]));
      const note = samePhrasebookText(rawNote, translation) || samePhrasebookText(rawNote, cleaned) ? "" : rawNote;
      const item: PhrasebookItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        phrase: cleaned,
        translation: samePhrasebookText(translation, cleaned) ? "" : translation,
        note,
        source,
        language: user.learning_language,
        createdAt: new Date().toISOString(),
      };
      try {
        const payload = await api<ApiRecord>("/api/phrasebook", { method: "POST", body: item });
        if (!checkBrowserAuth() || activeNotes.current !== generation) return;
        const serverItems = Array.isArray(payload.items) ? normalizePhrasebookItems(payload.items) : [];
        const confirmed = serverItems.some((entry) => phrasebookKey(entry.phrase) === phrasebookKey(cleaned));
        if (!confirmed) throw new Error("Phrasebook did not confirm the saved item");
        commitSession((current) => applyNotes(current, generation, serverItems));
        setStatus({ kind: "ok", notesGeneration: generation, text: copy("phrase_saved", "Фраза добавлена в заметки") });
      } catch (error) {
        noteError(error, copy("phrase_save_failed", "Не удалось сохранить заметку. Попробуйте ещё раз."));
      }
    },
    [checkBrowserAuth, copy, generation, noteError, user.learning_language],
  );

  const savedPhraseKeys = useMemo(() => new Set(phrasebook.map((item) => phrasebookKey(item.phrase)).filter(Boolean)), [phrasebook]);
  const isPhraseSaved = useCallback((phrase: string) => savedPhraseKeys.has(phrasebookKey(phrase)), [savedPhraseKeys]);

  const removePhrase = useCallback(
    async (id: string) => {
      if (!checkBrowserAuth() || activeNotes.current !== generation) return;
      try {
        const payload = await api<ApiRecord>(`/api/phrasebook?id=${encodeURIComponent(id)}`, { method: "DELETE" });
        if (!checkBrowserAuth() || activeNotes.current !== generation) return;
        // Go may encode the last deletion as a nil slice (items: null).
        if (payload.items !== null && !Array.isArray(payload.items)) throw new Error("Missing Notes response");
        const next = normalizePhrasebookItems(payload.items);
        if (next.some((item) => item.id === id)) throw new Error("Deletion was not confirmed");
        commitSession((current) => applyNotes(current, generation, next));
      } catch (error) {
        noteError(error, copy("request_failed", "Request failed"));
      }
    },
    [checkBrowserAuth, copy, generation, noteError],
  );

  const claimDailyBonus = async () => {
    const todayKey = localDateKey();
    const current = habitLog[todayKey] || updateHabitForToday({}, user)[todayKey];
    if (!current?.complete || dailyBonusLocked(current, user)) return;
    const payload = await runAction("daily-bonus", () => api<ApiRecord>("/api/daily/claim", { method: "POST", body: { date: todayKey } }));
    if (!payload) return;
    const record = getRecord(payload);
    const claimedAt = asText(record.claimed_at || record.claimedAt || new Date().toISOString(), new Date().toISOString());
    if (record.claimed === false) {
      setStatus({ kind: "info", text: copy("daily_bonus_already_claimed", "Daily bonus is available once every 24 hours.") });
      const payloadUser = getPayloadUser(payload);
      if (payloadUser) setSession((currentSession) => updateSessionUser(currentSession, payloadUser));
      return;
    }
    const xp = Number(record.xp || 25);
    const streak = Number(record.streak || habitStreak(habitLog));
    setDailyBonus({ xp, streak });
    setTimeout(() => setDailyBonus(null), 2800);
    setHabitLog((currentLog) => {
      const next = { ...currentLog, [todayKey]: { ...(currentLog[todayKey] || {}), claimed: true, claimedAt, complete: true, login: true } };
      localStorage.setItem(habitKey, JSON.stringify(next));
      return next;
    });
    const payloadUser = getPayloadUser(payload);
    if (payloadUser) {
      setSession((currentSession) => updateSessionUser(currentSession, {
        ...payloadUser,
        interface_language: user.interface_language || payloadUser.interface_language,
        learning_language: user.learning_language || payloadUser.learning_language,
      }));
    }
  };

  useEffect(() => {
    const currentUntil = asText(user.premium_until, "");
    if (!lastPremiumUntilRef.current) {
      lastPremiumUntilRef.current = currentUntil;
      return;
    }
    if (currentUntil && currentUntil !== lastPremiumUntilRef.current && user.premium) {
      setPaymentNotice({
        kind: "success",
        title: copy("payment_success_title", "Оплата подтверждена"),
        description: copy("payment_success_body", "Подписка обновлена. Premium уже активен в вашем аккаунте."),
        planTitle: user.plan || copy("premium", "Premium"),
        period: user.plan || copy("premium", "Premium"),
        premiumUntil: prettyDate(currentUntil),
      });
      rememberPaymentHistory({
        id: `premium-${currentUntil}`,
        date: new Date().toISOString(),
        plan: user.plan || copy("premium", "Premium"),
        period: user.plan || copy("premium", "Premium"),
        amount: "",
        method: copy("webhook_or_auto_check", "Webhook / auto check"),
        status: copy("paid", "Paid"),
      });
    }
    lastPremiumUntilRef.current = currentUntil;
  }, [user.premium, user.premium_until, user.plan, rememberPaymentHistory]);

  const nav = useMemo(
    () =>
      navItems
        .filter((item) => !hiddenRibbonViews.has(item.id))
        .map((item) => ({
          ...item,
          label: copy(navCopyKey(item.id), item.label),
          shortLabel: copy(navCopyKey(item.id), item.shortLabel || item.label),
          description: appNavDescription(item.id, user.interface_language, item.description),
        })),
    [session],
  );

  const activeItem = nav.find((item) => item.id === activeView) || nav[0];
  const details = translateViewDetails(activeView, copy);

  const setView = (view: ViewId) => {
    setNotFoundPath("");
    setActiveView(normalizeView(view));
  };

  const refreshSession = async () => {
    const next = await api<SessionData>("/api/session", { cache: "no-store" });
    if (!checkBrowserAuth()) return null;
    setSession(next);
    return next;
  };

  const absorbPayload = (payload: unknown, options?: { preserveLanguage?: boolean; suppressXPGain?: boolean; rewardTitle?: string }) => {
    const payloadUser = getPayloadUser(payload);
    if (!payloadUser) return;
    const nextUser = options?.preserveLanguage
      ? {
          ...payloadUser,
          interface_language: user.interface_language || payloadUser.interface_language,
          learning_language: user.learning_language || payloadUser.learning_language,
        }
      : payloadUser;
    const previousXP = Number(user.xp || 0);
    const nextXP = Number(nextUser.xp || previousXP);
    const record = getRecord(payload);
    const explicitRewardXP = Number(recordField(record, ["xp", "reward_xp", "awarded_xp"]));
    const hasExplicitReward = Number.isFinite(explicitRewardXP) && explicitRewardXP > 0;
    if (!options?.suppressXPGain && ((Number.isFinite(nextXP) && nextXP > previousXP) || hasExplicitReward)) {
      const rewardXP = hasExplicitReward ? explicitRewardXP : nextXP - previousXP;
      showXPGain(rewardXP, nextXP, options?.rewardTitle || recordField(record, ["reward_title", "source_title"]));
    }
    setSession((current) => updateSessionUser(current, nextUser));
  };

  const runAction = async (label: string, action: () => Promise<unknown>, success?: string, stillCurrent?: () => boolean) => {
    if (pendingActionsRef.current.has(label) || (stillCurrent && !stillCurrent())) return null;
    pendingActionsRef.current.add(label);
    setBusy(label);
    setStatus(null);
    try {
      const payload = await action();
      if (stillCurrent && !stillCurrent()) return null;
      // Telegram verification applies its full session below, not a partial user first.
      if (label !== "telegram-code-verify") absorbPayload(payload, {
        preserveLanguage: label === "daily-bonus",
        suppressXPGain: label === "daily-bonus",
        rewardTitle: label === "tutor" ? copy("ai_tutor", "AI Tutor") : undefined,
      });
      if (success) setStatus({ kind: "ok", text: success });
      return payload;
    } catch (error) {
      if (stillCurrent && !stillCurrent()) return null;
      const text = localizedAPIError(error, copy);
      if (label === "tutor") setTutorLoadError(text);
      setStatus({ kind: "error", text });
      setMessages((current) => [panelMessage(text, "danger", copy("request_failed", "Request failed")), ...current].slice(0, 12));
      return null;
    } finally {
      pendingActionsRef.current.delete(label);
      setBusy([...pendingActionsRef.current].slice(-1)[0] || null);
    }
  };

  const startLesson = async () => {
    const scopeAtStart = activeLessonScope.current;
    const stillCurrent = () => Boolean(scopeAtStart) && checkBrowserAuth() && activeLessonScope.current === scopeAtStart;
    if (!stillCurrent()) return;
    reviewLessonEpoch.current++;
    clearLessonTextRetry();
    const payload = await runAction("lesson", () => api<ApiRecord>("/api/lesson/start", { method: "POST", body: {} }), copy("lesson_ready", "Lesson is ready."), stillCurrent);
    if (!payload || !stillCurrent()) return;
    const record = getRecord(payload);
    const serverId = ordinaryLessonAttemptId(record.lesson_attempt_id);
    const resumed = Boolean(serverId && serverId === activeLessonTaskId);
    if (!resumed) updateLessonDraft("");
    const body = recordField(record, ["lesson", "prompt", "question", "task", "message"]) || copy("lesson_generated", "Lesson generated.");
    if (!resumed && accountKey !== "guest" && typeof globalThis.crypto?.randomUUID === "function") {
      const attempt = { prompt: body, owner: accountKey, id: crypto.randomUUID(), startedAt: Date.now() };
      lessonAttempt.current = attempt;
      try {
        localStorage.setItem(lessonAttemptKey, JSON.stringify(attempt));
      } catch {
        // The attempt remains available in this session.
      }
      recordLearningEvent("lesson_started", "", 0, attempt.id);
    }
    const taskId = serverId || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setActiveLessonTaskId(taskId);
    setMessages((current) => [
      panelMessage(body, "default", asText(record.instruction, copy("new_lesson_title", "New lesson")), { ...record, task_id: taskId }, "lesson"),
      ...current.filter((message) => message.meta !== "lesson"),
    ]);
    if (!resumed) {
      setDraft("");
      setVoiceFile(null);
      setImageFile(null);
    }
    setView("lesson");
  };

  const captureTutorActor = (boundSessionId?: string) => {
    const actor = tutorActorRef.current;
    const marker = authMarker.current;
    const profile = tutorContext.current.profile;
    return () => checkBrowserAuth() && actor === tutorActorRef.current && marker === authMarker.current &&
      profile === tutorContext.current.profile && (!boundSessionId || boundSessionId === tutorContext.current.id);
  };

  useEffect(() => {
    if (activeView !== "tutor" || !session?.authenticated || !user.premium) return;
    if (tutorEnteredByAction.current) {
      tutorEnteredByAction.current = false;
      return;
    }
    const controller = new AbortController();
    tutorRestoreController.current = controller;
    const stillCurrent = captureTutorActor();
    const active = () => !controller.signal.aborted && tutorRestoreController.current === controller && stillCurrent();
    const clear = () => {
      setAiTutorSessionId("");
      setAiTutorStep(null);
      setAiTutorFeedback(null);
      setAiTutorFeedbackStage("");
      setTutorReview({});
    };
    clear();
    setTutorLoadError("");
    setTutorRestoreState("checking");
    void (async () => {
      try {
        const response = await api<AiTutorResponse>("/api/ai-tutor/session", { method: "GET", cache: "no-store", signal: controller.signal });
        if (!active()) return;
        const step = response?.next_step;
        const id = response?.session?.id || response?.session?.ID;
        const savedStatus = response?.session?.status || response?.session?.Status;
        if (step?.stage === "complete" || savedStatus === "complete") {
          setTutorRestoreState("empty");
          return;
        }
        if (typeof id !== "string" || !id.trim() || typeof step?.stage !== "string" || !step.stage.trim() ||
            typeof step.kind !== "string" || !step.kind.trim() || (savedStatus && savedStatus !== "active")) {
          setTutorRestoreState("failed");
          return;
        }
        const savedFeedback = response.feedback && typeof response.feedback_stage === "string" && response.feedback_stage.trim()
          ? response.feedback : null;
        setAiTutorSessionId(id);
        setAiTutorStep(step);
        setAiTutorFeedback(savedFeedback);
        setAiTutorFeedbackStage(savedFeedback ? response.feedback_stage || "" : "");
        setTutorRestoreState(null);
      } catch (error) {
        if (!active()) return;
        const absent = error instanceof ApiError && error.status === 404 &&
          (apiErrorCode(error) === "tutor_session_unavailable" || error.message === "AI Tutor session not found");
        setTutorRestoreState(absent ? "empty" : "failed");
      }
    })();
    return () => {
      controller.abort();
      if (tutorRestoreController.current === controller) tutorRestoreController.current = null;
    };
  }, [activeView, Boolean(session?.authenticated), user.premium, tutorOwner, tutorProfile, tutorRestoreRetry]);

  const startTutor = async () => {
    if (pendingActionsRef.current.has("tutor")) return;
    tutorRestoreController.current?.abort();
    setTutorRestoreState(null);
    if (!user.premium) {
      const text = copy("tutor_premium_required", "AI Tutor is available with Premium.");
      setAiTutorSessionId("");
      setAiTutorStep(null);
      setAiTutorFeedback(null);
      setAiTutorFeedbackStage("");
      setTutorLoadError(text);
      setStatus({ kind: "info", text });
      setView("premium");
      return;
    }
    setAiTutorSessionId("");
    setAiTutorStep(null);
    setAiTutorFeedback(null);
    setAiTutorFeedbackStage("");
    setTutorLoadError("");
    const waitKey = `poliglot-ai-tutor-wait:${user.telegram_account?.id || user.created_at || "guest"}`;
    try {
      const previousStart = Number(window.sessionStorage.getItem(waitKey));
      if (tutorLoadError || !previousStart || Date.now() - previousStart > 5 * 60 * 1000) {
        window.sessionStorage.setItem(waitKey, String(Date.now()));
      }
    } catch {
      // The timer must not prevent a lesson from starting when storage is unavailable.
    }
    const stillCurrent = captureTutorActor();
    if (!stillCurrent()) return;
    const payload = await runAction("tutor", async () => {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 180000);
      try {
        return await api<AiTutorResponse>("/api/ai-tutor/start", { method: "POST", body: {}, signal: controller.signal });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          throw new Error(copy("tutor_timeout", "Tutor lesson is taking too long. Try again."));
        }
        throw error;
      } finally {
        window.clearTimeout(timeout);
      }
    }, copy("tutor_ready", "Tutor lesson is ready."), stillCurrent);
    if (!payload || !stillCurrent()) return;
    const response = payload as AiTutorResponse;
    const step = response.next_step || null;
    const sessionID = String(response.session?.id || response.session?.ID || "");
    const lessonPayload = response.lesson || step?.lesson;
    if (!step || !sessionID) {
      const text = copy("request_failed", "Request failed");
      setTutorLoadError(text);
      setStatus({ kind: "error", text });
      return;
    }
    try {
      window.sessionStorage.removeItem(waitKey);
    } catch {
      // Ignore unavailable session storage.
    }
    setTutorLoadError("");
    setAiTutorSessionId(sessionID);
    setTutorReview({});
    setAiTutorStep(step);
    setAiTutorFeedback(response.feedback || null);
    setAiTutorFeedbackStage(step.stage);
    setMessages((current) => [
      panelMessage(
        aiTutorHistoryBody(lessonPayload, step),
        "default",
        cleanAppText(lessonPayload?.title || step.title || copy("ai_tutor", "AI Tutor")),
        getRecord(payload),
        "tutor",
      ),
      ...current,
    ].slice(0, 12));
    tutorEnteredByAction.current = activeView !== "tutor";
    setView("tutor");
  };

  const requirePremiumFeature = (messageKey: string, fallback: string) => {
    if (user.premium) return true;
    const text = copy(messageKey, fallback);
    setStatus({ kind: "info", text });
    setView("premium");
    void loadPremiumPlans();
    return false;
  };

  const restartTutorLesson = async (lessonId: string) => {
    if (!user.premium) {
      const text = copy("tutor_premium_required", "AI Tutor is available with Premium.");
      setTutorLoadError(text);
      setStatus({ kind: "info", text });
      setView("premium");
      return false;
    }
    const cleanLessonId = cleanAppText(lessonId).trim();
    if (!cleanLessonId) return false;
    tutorRestoreController.current?.abort();
    setTutorRestoreState(null);
    setTutorLoadError("");
    const stillCurrent = captureTutorActor();
    if (!stillCurrent()) return false;
    const payload = await runAction(
      "tutor",
      () => api<AiTutorResponse>("/api/ai-tutor/restart", { method: "POST", body: { lesson_id: cleanLessonId } }),
      copy("tutor_ready", "Tutor lesson is ready."),
      stillCurrent,
    );
    if (!payload || !stillCurrent()) return false;
    const response = payload as AiTutorResponse;
    const step = response.next_step || null;
    const sessionID = String(response.session?.id || response.session?.ID || "");
    const lessonPayload = response.lesson || step?.lesson;
    if (!step || !sessionID) {
      const text = copy("request_failed", "Request failed");
      setTutorLoadError(text);
      setStatus({ kind: "error", text });
      return false;
    }
    setAiTutorSessionId(sessionID);
    setTutorReview({});
    setAiTutorStep(step);
    setAiTutorFeedback(response.feedback || null);
    setAiTutorFeedbackStage(step.stage);
    setMessages((current) => [
      panelMessage(
        aiTutorHistoryBody(lessonPayload, step),
        "default",
        cleanAppText(lessonPayload?.title || step.title || copy("ai_tutor", "AI Tutor")),
        getRecord(payload),
        "tutor",
      ),
      ...current,
    ].slice(0, 12));
    tutorEnteredByAction.current = activeView !== "tutor";
    setView("tutor");
    return true;
  };

  const submitAiTutorStep = async (stage: string, text: string, choice = "") => {
    if (!user.premium) {
      const notice = copy("tutor_premium_required", "AI Tutor is available with Premium.");
      setTutorLoadError(notice);
      setStatus({ kind: "info", text: notice });
      setView("premium");
      return;
    }
    if (!aiTutorSessionId) return;
    const stillCurrent = captureTutorActor(aiTutorSessionId);
    if (!stillCurrent()) return;
    const payload = await runAction(
      "tutor",
      () => api<AiTutorResponse>("/api/ai-tutor/answer", { method: "POST", body: { session_id: aiTutorSessionId, stage, text, choice } }),
      copy("tutor_answer_saved", "Answer saved"),
      stillCurrent,
    );
    if (!payload || !stillCurrent()) return;
    const response = payload as AiTutorResponse;
    const sessionID = String(response.session?.id || response.session?.ID || aiTutorSessionId);
    if (sessionID) setAiTutorSessionId(sessionID);
    setAiTutorFeedbackStage(stage);
    if (stage === "production" && response.next_step?.stage === "lesson_feedback") {
      const error = aiTutorActualErrorLines(parseAITutorFeedbackJSON(response.feedback?.json))[0];
      setTutorReview({ error });
    }
    if (stage === "review_schedule" && response.next_step?.stage === "complete") {
      setTutorReview((current) => ({ ...current, choice }));
    }
    setAiTutorStep(response.next_step || null);
    setAiTutorFeedback(response.feedback || null);
  };

  const reportAiTutorWord = async (input: { stage: string; proposedWord: string; proposedTranslation: string; comment: string }) => {
    if (!user.premium) {
      const notice = copy("tutor_premium_required", "AI Tutor is available with Premium.");
      setTutorLoadError(notice);
      setStatus({ kind: "info", text: notice });
      setView("premium");
      return false;
    }
    if (!aiTutorSessionId || !input.stage) return false;
    const stillCurrent = captureTutorActor(aiTutorSessionId);
    if (!stillCurrent()) return false;
    const payload = await runAction(
      "tutor-word-report",
      () => api<AiTutorResponse>("/api/ai-tutor/word-report", {
        method: "POST",
        body: {
          session_id: aiTutorSessionId,
          stage: input.stage,
          proposed_word: input.proposedWord,
          proposed_translation: input.proposedTranslation,
          comment: input.comment,
        },
      }),
      copy("ai_tutor_word_report_sent", "Report sent."),
      stillCurrent,
    );
    if (!payload || !stillCurrent()) return false;
    const response = payload as AiTutorResponse;
    const sessionID = String(response.session?.id || response.session?.ID || aiTutorSessionId);
    if (sessionID) setAiTutorSessionId(sessionID);
    setAiTutorStep(response.next_step || null);
    setAiTutorFeedback(response.feedback || null);
    setAiTutorFeedbackStage(input.stage);
    return true;
  };

  const reportWord = async (input: { wordId: string; proposedWord: string; proposedTranslation: string; comment: string }) => {
    if (!input.wordId) return false;
    const payload = await runAction(
      "word-report",
      () => api<ApiRecord>("/api/words/report", {
        method: "POST",
        body: {
          word_id: input.wordId,
          proposed_word: input.proposedWord,
          proposed_translation: input.proposedTranslation,
          comment: input.comment,
        },
      }),
      copy("ai_tutor_word_report_sent", "Report sent."),
    );
    if (!payload) return false;
    const notice = copy("ai_tutor_word_report_sent", "Report sent.");
    setStatus({ kind: "ok", text: notice });
    setWordChallenge(null);
    setWordResult(null);
    const record = getRecord(payload);
    setMessages((current) => [
      panelMessage(notice, "default", copy("ai_tutor_word_report_title", "Word report"), record, "words"),
      ...current,
    ].slice(0, 12));
    return true;
  };

  const blockExhaustedVoice = (file: File | null) => {
    if (!file || knownVoiceQuota(user)?.remaining !== 0) return false;
    setStatus({ kind: "error", text: copy("voice_exhausted_draft", languageCode(user.interface_language) === "ru"
      ? "Голосовые отправки недоступны. Удалите запись, чтобы отправить текст."
      : "Voice submissions are unavailable. Remove the recording to send text.") });
    return true;
  };

  const submitLearningAnswer = async (mode: "lesson" | "practice") => {
    if (blockExhaustedVoice(voiceFile)) return;
    const text = (mode === "lesson" ? savedLessonDraft : draft).trim();
    if (!text && !voiceFile && !(mode === "practice" && imageFile)) {
      setStatus({ kind: "error", text: copy("add_input_first", "Add text, voice, or a practice photo first.") });
      return;
    }
    const endpoint = mode === "lesson" ? "/api/lesson/answer" : "/api/practice";
    const lessonScope = activeLessonScope.current;
    const stillCurrent = mode === "lesson"
      ? () => Boolean(lessonScope) && checkBrowserAuth() && activeLessonScope.current === lessonScope
      : undefined;
    if (stillCurrent && !stillCurrent()) return;
    const headers = mode === "lesson" ? ordinaryLessonHeaders(activeLessonTaskId) : undefined;
    const sentAt = performance.now();
    const format = voiceFile ? "voice" : "text";
    let attempt = lessonAttempt.current;
    if (mode === "lesson" && !attempt) {
      try {
        const saved = JSON.parse(localStorage.getItem(lessonAttemptKey) || "null");
        if (saved?.owner === accountKey && saved.prompt === lessonPrompt && typeof saved.id === "string" && Number.isFinite(saved.startedAt)) attempt = saved;
      } catch {
        // Legacy lessons can still send unlinked events.
      }
    }
    if (attempt?.owner !== accountKey || attempt?.prompt !== lessonPrompt) attempt = null;
    if (mode === "lesson") recordLearningEvent("answer_submitted", format, attempt ? Date.now() - attempt.startedAt : 0, attempt?.id);
    const hasFile = Boolean(voiceFile || (mode === "practice" && imageFile));
    const payload = await runAction(mode, async () => {
      if (!hasFile) return api<ApiRecord>(endpoint, { method: "POST", body: { text }, headers });
      const form = new FormData();
      if (text) form.append("text", text);
      if (voiceFile) form.append("voice", voiceFile, voiceFile.name || `${mode}.webm`);
      if (mode === "practice" && imageFile) form.append("image", imageFile, imageFile.name || "practice.jpg");
      return apiForm<ApiRecord>(endpoint, form, headers);
    }, undefined, stillCurrent);
    if (!payload || (stillCurrent && !stillCurrent())) return;
    if (mode === "lesson") recordLearningEvent("answer_checked", format, performance.now() - sentAt, attempt?.id);
    const { text_retry: offeredTextRetry, ...record } = getRecord(payload);
    const responseText = formatLearningRecord(record, copy, copy("done", "Done."));
    const transcript = asText(record.transcript || text || (voiceFile ? copy("voice_message", "Voice message") : imageFile ? copy("image_message", "Image message") : ""), "");
    const nextMessages = [
      panelMessage(responseText, "success", mode === "lesson" ? copy("lesson_feedback", "Lesson feedback") : copy("practice_feedback", "Practice feedback"), mode === "lesson" ? {
        ...record, task_id: activeLessonTaskId, learner_answer: voiceFile ? record.transcript : text,
        lesson_answer_format: format, lesson_feedback_scope: lessonFeedbackScope,
      } : record, mode),
    ];
    if (transcript) nextMessages.push({
      id: `${Date.now()}-user`, role: "user", title: copy("you", "You"), body: transcript, meta: mode,
      details: mode === "lesson" ? { task_id: activeLessonTaskId, lesson_feedback_scope: lessonFeedbackScope } : undefined,
    });
    if (mode === "lesson") {
      clearLessonTextRetry();
      const challenge = format === "text" && user.learning_language === "en" &&
        ["ru", "en"].includes(normalizeAppLocale(user.interface_language))
        ? readLessonTextRetry(offeredTextRetry, activeLessonTaskId) : null;
      if (challenge && stillCurrent && pickOrdinaryLessonCorrection(text, record.mistakes)) {
        const offer: ActiveLessonTextRetry = {
          messageId: nextMessages[0].id,
          expiresAt: challenge.expiresAt,
          instruction: challenge.instruction,
          check: async (answer, signal) => {
            const current = () => !signal.aborted && activeLessonTextRetry.current === offer && stillCurrent();
            if (!current()) return { outcome: "discarded" };
            if (!canCheckLessonText(answer)) return { outcome: "transport_error" };
            if (Date.now() >= challenge.expiresAt) {
              clearLessonTextRetry();
              return { outcome: "unavailable" };
            }
            const result = await requestLessonTextRetry(challenge, answer, signal);
            if (!current()) return { outcome: "discarded" };
            if (result.outcome === "unavailable" || Date.now() >= challenge.expiresAt) {
              clearLessonTextRetry();
              return { outcome: "unavailable" };
            }
            return result;
          },
          enroll: async (proof, signal) => {
            const current = () => !signal.aborted && activeLessonTextRetry.current === offer && stillCurrent();
            if (!current()) return { outcome: "discarded" };
            if (Date.now() >= challenge.expiresAt) return { outcome: "unavailable" };
            const result = await enrollLessonTextTransfer(proof, signal);
            return current() ? result : { outcome: "discarded" };
          },
        };
        activeLessonTextRetry.current = offer;
        setLessonTextRetry(offer);
      }
    }
    setMessages((current) => [
      ...nextMessages,
      ...current,
    ].slice(0, 12));
    setDraft("");
    setVoiceFile(null);
    setImageFile(null);
    if (mode === "lesson") {
      lessonAttempt.current = null;
      try { localStorage.removeItem(lessonAttemptKey); } catch { /* Storage may be unavailable. */ }
      updateLessonDraft("");
      setActiveLessonTaskId("");
    }
  };

  const startRoleplayScenario = async (scenario: RoleplayScenario) => {
    const title = roleplayScenarioTitle(scenario, user);
    const description = roleplayScenarioDescription(scenario, user);
    const aiLine = user.learning_language === "en" ? scenario.opening : copy("roleplay_opening_line", "Hi! Do you have a minute?");
    const body = [
      description,
      `${copy("roleplay_ai_line", "AI")}: ${aiLine}`,
      copy("roleplay_your_turn", "Твоя очередь: ответь одной фразой, и я продолжу сцену."),
    ].map((line) => cleanAppText(line)).filter(Boolean).join("\n\n");
    const result = panelMessage(body, "default", title, { scenario_id: scenario.id, source: "roleplay" }, "roleplay");
    setRoleplayResult(result);
    setMessages((current) => [
      result,
      ...current.filter((message) => message.meta !== "roleplay"),
    ].slice(0, 12));
    setDraft("");
    setView("roleplay");
  };

  const submitRoleplayAnswer = async (scenario: RoleplayScenario, text: string, voice?: File | null) => {
    const learnerText = text.trim();
    if (!learnerText && !voice) {
      setStatus({ kind: "error", text: copy("add_input_first", "Add text, voice, or a practice photo first.") });
      return;
    }
    const prior = roleplayResult?.details;
    const previous = prior?.scenario_id === scenario.id && prior.roleplay_language === user.learning_language
      ? { learner: asText(prior.roleplay_line), character: asText(prior.reply) }
      : undefined;
    const prompt = buildRoleplayScenarioPrompt(scenario, user, session as SessionData,
      learnerText || copy("voice_message", "Voice message"), previous);
    const title = roleplayScenarioTitle(scenario, user);
    const payload = await runAction("roleplay", async () => {
      if (!voice) return api<ApiRecord>("/api/practice", { method: "POST", body: { text: prompt } });
      const form = new FormData();
      form.append("text", prompt);
      form.append("voice", voice, voice.name || "roleplay.webm");
      return apiForm<ApiRecord>("/api/practice", form);
    });
    if (!payload) return;
    const record = getRecord(payload);
    const transcript = asText(learnerText || (voice ? record.transcript || copy("voice_message", "Voice message") : ""), "");
    const result = panelMessage(formatLearningRecord(record, copy, copy("roleplay_ready", "Roleplay is ready.")), "success", title, {
      ...record,
      scenario_id: scenario.id,
      roleplay_language: user.learning_language,
      roleplay_line: voice ? asText(record.transcript) : learnerText,
      submitted_roleplay_text: voice ? "" : learnerText,
    }, "roleplay");
    setRoleplayResult(result);
    setMessages((current) => [
      result,
      transcript ? userMessage(transcript, copy("you", "You"), "roleplay") : null,
      ...current,
    ].filter((message): message is ChatMessage => Boolean(message)).slice(0, 12));
    setDraft("");
    setVoiceFile(null);
    setView("roleplay");
  };

  const startShadowing = async () => {
    if (!requirePremiumFeature("premium_audio_required", "Listening is available with Premium.")) return;
    const previous = cleanAppText(shadowingTarget);
    const payload = await runAction("shadowing", () => api<ApiRecord>("/api/shadowing/start", { method: "POST", body: { previous } }), copy("phrase_ready", "Phrase is ready."));
    if (!payload) return;
    const record = getRecord(payload);
    const target = asText(record.target || record.phrase || record.text || record.message, "");
    setShadowingTarget(target);
    setView("shadowing");
  };

  const submitShadowing = async () => {
    if (blockExhaustedVoice(voiceFile)) return;
    if (!requirePremiumFeature("premium_audio_required", "Listening is available with Premium.")) return;
    const text = draft.trim();
    const submittedTarget = cleanAppText(shadowingTarget);
    if (!text && !voiceFile) {
      setStatus({ kind: "error", text: copy("add_input_first", "Add text, voice, or a practice photo first.") });
      return;
    }
    const payload = await runAction("shadowing", () => apiForm<ApiRecord>("/api/shadowing/answer", buildShadowingForm(text, voiceFile, submittedTarget)));
    if (!payload) return;
    const record = getRecord(payload);
    const heardPhrase = submittedTarget || cleanAppText(recordField(record, ["target", "phrase", "correction_audio_text", "correction"]));
    const displayRecord = heardPhrase
      ? { ...record, target: heardPhrase, phrase: heardPhrase, correction_audio_text: heardPhrase }
      : record;
    let responseText = formatLearningRecord(record, copy, copy("answer_checked", "Answer checked."));
    if (heardPhrase && !responseText.includes(heardPhrase)) {
      responseText = [responseText, `${copy("listening_heard_phrase", "Heard phrase")}: ${heardPhrase}`].filter(Boolean).join("\n\n");
    }
    const transcript = asText(record.transcript || text || (voiceFile ? copy("voice_message", "Voice message") : ""), "");
    const nextMessages = [panelMessage(responseText, "success", copy("listening_feedback", "Listening feedback"), displayRecord, "shadowing")];
    if (transcript) nextMessages.push({ id: `${Date.now()}-shadowing-user`, role: "user", title: copy("you", "You"), body: transcript, meta: "shadowing" });
    setMessages((current) => [...nextMessages, ...current].slice(0, 12));
    setDraft("");
    setVoiceFile(null);
    const nextPayload = await runAction("shadowing-next", () => api<ApiRecord>("/api/shadowing/start", { method: "POST", body: { previous: heardPhrase } }), copy("phrase_ready", "Phrase is ready."));
    if (nextPayload) {
      const nextRecord = getRecord(nextPayload);
      const nextTarget = cleanAppText(nextRecord.target || nextRecord.phrase || nextRecord.text || nextRecord.message);
      if (nextTarget) setShadowingTarget(nextTarget);
    }
  };

  const startPronunciation = async () => {
    if (!requirePremiumFeature("premium_pronunciation_required", "Pronunciation practice is available with Premium.")) return;
    const previous = cleanAppText(pronunciationTarget || shadowingTarget);
    const payload = await runAction("pronunciation-start", () => api<ApiRecord>("/api/pronunciation/start", { method: "POST", body: { previous } }), copy("phrase_ready", "Phrase is ready."));
    if (!payload) return;
    const record = getRecord(payload);
    const target = cleanAppText(recordField(record, ["target", "phrase", "text"]));
    if (target) {
      setPronunciationTarget(target);
      setMessages((current) => current.filter((message) => message.meta !== "pronunciation"));
    }
    const refreshed = record.user && typeof record.user === "object" ? record.user as UserProfile : null;
    if (refreshed) setSession((current) => current ? updateSessionUser(current, refreshed) : current);
  };

  const submitPronunciation = async (target: string) => {
    if (blockExhaustedVoice(voiceFile)) return null;
    if (!requirePremiumFeature("premium_pronunciation_required", "Pronunciation practice is available with Premium.")) return null;
    const cleanTarget = cleanAppText(target).trim();
    if (!cleanTarget) {
      setStatus({ kind: "error", text: copy("pronunciation_target_missing", "Нет фразы для проверки произношения.") });
      return null;
    }
    if (!voiceFile) {
      setStatus({ kind: "error", text: copy("tutor_need_voice", "Record your voice first.") });
      return null;
    }
    const form = buildShadowingForm("", voiceFile, cleanTarget);
    const payload = await runAction("pronunciation", () => apiForm<ApiRecord>("/api/pronunciation/check", form), copy("answer_checked", "Answer checked."));
    if (!payload) return null;
    const record = getRecord(payload);
    const responseText = formatLearningRecord(record, copy, copy("pronunciation_checked", "Произношение проверено."));
    const transcript = asText(record.transcript || copy("voice_message", "Voice message"), "");
    setMessages((current) => [
      panelMessage(responseText, "success", copy("pronunciation_feedback", "Проверка произношения"), record, "pronunciation"),
      userMessage(transcript, copy("you", "You"), "pronunciation"),
      ...current.filter((message) => message.meta !== "pronunciation"),
    ].slice(0, 12));
    const refreshed = record.user && typeof record.user === "object" ? record.user as UserProfile : null;
    if (refreshed) setSession((current) => current ? updateSessionUser(current, refreshed) : current);
    setVoiceFile(null);
    return record;
  };

  const startWord = async () => {
    setWordChallenge(null);
    setWordResult(null);
    const payload = await runAction("word", () => api<WordChallenge>("/api/words/next", { method: "POST", body: {} }));
    if (!payload) return;
    setWordChallenge(payload as WordChallenge);
    setMessages((current) => [
      panelMessage(challengeMessage(payload as WordChallenge, copy), "default", copy("learn_words", "Learn words"), challengeDetails(payload as WordChallenge), "words"),
      ...current,
    ].slice(0, 12));
    setView("words");
  };

  const answerWord = async (answerId: string) => {
    const selectedText = toChoiceOptions(wordChallenge?.options).find((option) => option.id === answerId)?.text || answerId;
    const payload = await runAction("word-answer", () => api<ApiRecord>("/api/words/answer", { method: "POST", body: { answer_id: answerId } }));
    if (!payload) return;
    const record = getRecord(payload);
    setWordResult(makeTrainerResult(record, copy, answerId, "words"));
    setMessages((current) => [
      panelMessage(
        formatLearningRecord(record, copy, copy("answer_checked", "Answer checked."), { includeContext: false }),
        record.correct ? "success" : "warning",
        record.correct ? copy("saved_to_vocabulary", "Saved to vocabulary") : copy("word_trainer", "Word trainer"),
        record,
        "words",
      ),
      userMessage(selectedText, copy("you", "You"), "words"),
      ...current,
    ]);
    if (record.correct) setWordChallenge(null);
  };

  const startWordGame = async () => {
    setWordChallenge(null);
    setWordGameResult(null);
    const payload = await runAction("word-game", () => api<WordChallenge>("/api/word-game/next", { method: "POST", body: {} }));
    if (!payload) return;
    setWordChallenge(payload as WordChallenge);
    setMessages((current) => [
      panelMessage(challengeMessage(payload as WordChallenge, copy), "default", copy("word_game", "Review game"), challengeDetails(payload as WordChallenge), "word-game"),
      ...current,
    ].slice(0, 12));
    setView("word-game");
  };

  const answerWordGame = async (answerId: string) => {
    const selectedText = toChoiceOptions(wordChallenge?.options).find((option) => option.id === answerId)?.text || answerId;
    const payload = await runAction("word-game-answer", () => api<ApiRecord>("/api/word-game/answer", { method: "POST", body: { answer_id: answerId } }));
    if (!payload) return;
    const record = getRecord(payload);
    setWordGameResult(makeTrainerResult(record, copy, answerId, "word-game"));
    setMessages((current) => [
      panelMessage(
        formatLearningRecord(record, copy, copy("answer_checked", "Answer checked."), { includeContext: false }),
        record.correct ? "success" : "warning",
        copy("word_game", "Review game"),
        record,
        "word-game",
      ),
      userMessage(selectedText, copy("you", "You"), "word-game"),
      ...current,
    ]);
    if (record.correct) setWordChallenge(null);
  };

  const startSpelling = async () => {
    setSpellingChallenge(null);
    setSpellingResult(null);
    setDraft("");
    const payload = await runAction("spelling", () => api<SpellingChallenge>("/api/spelling/start", { method: "POST", body: {} }));
    if (!payload) return;
    setSpellingChallenge(payload as SpellingChallenge);
    setMessages((current) => [
      panelMessage(challengeMessage(payload as SpellingChallenge, copy), "default", copy("spelling", "Spelling"), challengeDetails(payload as SpellingChallenge), "spelling"),
      ...current,
    ].slice(0, 12));
    setView("spelling");
  };

  const answerSpelling = async (giveUp = false) => {
    const typed = draft.trim();
    const payload = await runAction("spelling-answer", () =>
      api<ApiRecord>("/api/spelling/answer", { method: "POST", body: giveUp ? { give_up: true } : { text: typed } }),
    );
    if (!payload) return;
    const record = getRecord(payload);
    setSpellingResult(makeTrainerResult(record, copy, undefined, "spelling"));
    const hideSpellingAnswer = !record.correct && !record.gave_up;
    setMessages((current) => [
      panelMessage(
        formatLearningRecord(record, copy, copy("spelling_checked", "Spelling checked."), { includeContext: false, includeMistakes: !hideSpellingAnswer }),
        record.correct ? "success" : "warning",
        copy("spelling", "Spelling"),
        record,
        "spelling",
      ),
      userMessage(giveUp ? copy("give_up", "I do not know") : typed, copy("you", "You"), "spelling"),
      ...current,
    ]);
    setDraft("");
    if (record.correct || giveUp) setSpellingChallenge(null);
  };

  const startLevel = async () => {
    setLevelQuestion(null);
    setLevelResult(null);
    const payload = await runAction("level", () => api<ApiRecord>("/api/level-test/start", { method: "POST", body: {} }));
    if (!payload) return;
    const record = getRecord(payload);
    setLevelQuestion(record.question as LevelQuestion);
    setView("level");
  };

  const answerLevel = async (answer: number) => {
    if (!levelQuestion) return;
    const payload = await runAction("level-answer", () =>
      api<ApiRecord>("/api/level-test/answer", { method: "POST", body: { index: levelQuestion.index, answer } }),
    );
    if (!payload) return;
    const record = getRecord(payload);
    if (record.complete) {
      setLevelQuestion(null);
      const result = {
        tone: "success" as const,
        title: `${copy("level_updated", "Level updated")}: ${asText(record.level, "A1")}`,
        body: "",
        record,
        mode: "level" as const,
      };
      setLevelResult(result);
      setMessages((current) => [
        panelMessage(`${result.title}\n${copy("score", "Score")}: ${asText(record.score, "0")} / ${asText(record.max_score, "0")}`, "success", copy("level_test", "Level test"), record, "level"),
        ...current,
      ]);
    } else {
      setLevelQuestion(record.question as LevelQuestion);
    }
  };

  const ensureLevelStarted = () => {
    if (levelQuestion || levelResult || busy === "level") return;
    void startLevel();
  };

  const loadVocabulary = async (page = vocabularyMeta.page, options: { navigate?: boolean; requireItems?: boolean } = {}): Promise<VocabularyItem[]> => {
    const payload = await runAction("vocabulary", () => api<ApiRecord>(`/api/vocabulary?page=${encodeURIComponent(String(page))}`));
    const record = getRecord(payload);
    if (options.requireItems && !Array.isArray(record.items)) throw new Error("Offline source unavailable");
    if (!payload) return [];
    const items = Array.isArray(record.items) ? (record.items as VocabularyItem[]) : [];
    setVocabulary(items);
    setVocabularyMeta({
      page: Number(record.page || 0),
      page_size: Number(record.page_size || 10),
      total: Number(record.total || items.length),
      total_pages: Math.max(1, Number(record.total_pages || 1)),
    });
    if (options.navigate !== false) setView("vocabulary");
    return items;
  };

  const loadMistakes = async (options: { navigate?: boolean; requireItems?: boolean } = {}): Promise<MistakeItem[]> => {
    const payload = await runAction("mistakes", () => api<ApiRecord>("/api/mistakes"));
    const record = getRecord(payload);
    if (options.requireItems && !Array.isArray(record.items)) throw new Error("Offline source unavailable");
    if (!payload) return [];
    const items = Array.isArray(record.items) ? (record.items as MistakeItem[]) : [];
    setMistakes(items);
    if (options.navigate !== false) setView("mistakes");
    return items;
  };

  const startMistakePractice = async (selection?: number | string) => {
    const body = typeof selection === "string" ? { review_id: selection } : { index: selection };
    const payload = await runAction("mistake-practice", () => api<ApiRecord>("/api/mistakes/practice/start", { method: "POST", body }));
    if (!payload) return;
    setMistakeTransfer(null);
    const record = getRecord(payload);
    if (record.empty) {
      setMistakePractice(null);
      setMessages((current) => [panelMessage(asText(record.message, copy("no_mistakes_loaded", "No mistakes loaded")), "default", copy("mistakes", "Mistakes"), record, "mistakes"), ...current]);
      setView("mistakes");
      return;
    }
    const selectedMistake = (record.mistake || null) as MistakeItem | null;
    setMistakePractice(selectedMistake);
    const selectedIndex = typeof selectedMistake?.index === "number" ? selectedMistake.index : typeof selection === "number" ? selection : null;
    setMistakePracticeIndex(selectedIndex);
    setMistakeAnswer("");
    setMistakeResult(null);
    setView("mistakes");
  };

  const submitMistakeAnswer = async () => {
    const text = mistakeAnswer.trim();
    if (!text) {
      setStatus({ kind: "error", text: copy("type_answer", "Type the answer") });
      return;
    }
    const payload = await runAction("mistake-answer", () => api<ApiRecord>("/api/mistakes/practice/answer", {
      method: "POST", body: { text, review_id: mistakePractice?.review_id },
    }));
    if (!payload) return;
    const record = getRecord(payload);
    const mistake = (record.mistake || mistakePractice || {}) as MistakeItem;
    setMistakeResult(makeTrainerResult(record, copy, undefined));
    if (record.correct) {
      const task = buildMistakeTransfer(mistake.word || "", mistake.correction || "", user.learning_language || "");
      setMistakeTransfer(task ? { task, reviewId: mistake.review_id || mistakePractice?.review_id } : null);
      setMistakePractice(null);
      setMistakePracticeIndex(null);
      setMistakeAnswer("");
      setMessages((current) => [
        panelMessage(formatLearningRecord(record, copy, `${asText(mistake.word || mistake.correction, copy("answer_checked", "Answer checked."))} +${asText(record.xp, "8")} XP`), "success", copy("mistake_repaired", "Mistake repaired"), record, "mistakes"),
        userMessage(text, copy("you", "You"), "mistakes"),
        ...current,
      ]);
      await loadMistakes({ navigate: false });
      setStatus({ kind: "ok", text: copy("mistake_repaired", "Mistake repaired") });
      return;
    }
    setMistakePractice(mistake);
    setMistakePracticeIndex(typeof mistake.index === "number" ? mistake.index : mistakePracticeIndex);
    setMessages((current) => [panelMessage(formatLearningRecord(record, copy, copy("try_again", "Try again.")), "warning", copy("mistake_practice", "Mistake practice"), record, "mistakes"), userMessage(text, copy("you", "You"), "mistakes"), ...current]);
  };

  const cancelMistakePractice = () => {
    setMistakePractice(null);
    setMistakePracticeIndex(null);
    setMistakeAnswer("");
    setMistakeResult(null);
  };

  const deleteMistake = async (index: number) => {
    const payload = await runAction("mistake-delete", () =>
      api<ApiRecord>("/api/mistakes/delete", { method: "POST", body: { index } }),
      copy("mistake_deleted", "Mistake deleted."),
    );
    if (!payload) return;
    const record = getRecord(payload);
    if (Array.isArray(record.items)) {
      setMistakes(record.items as MistakeItem[]);
    } else {
      await loadMistakes({ navigate: false });
    }
    if (mistakePracticeIndex === index) {
      setMistakePractice(null);
      setMistakePracticeIndex(null);
      setMistakeAnswer("");
      setMistakeResult(null);
    }
  };

  const clearMistakes = async () => {
    const payload = await runAction("mistakes-clear", () => api<ApiRecord>("/api/mistakes/clear", { method: "POST", body: {} }), copy("mistakes_cleared", "Mistakes cleared."));
    if (!payload) return;
    setMistakes([]);
    setMistakePractice(null);
    setMistakePracticeIndex(null);
    setMistakeAnswer("");
    setMistakeResult(null);
  };

  const submitTool = async () => {
    const text = draft.trim();
    const submittedToolImageFile = toolMode === "image" ? toolImageFile : null;
    const submittedToolVoiceFile = toolMode === "voice" ? toolVoiceFile : null;
    if (blockExhaustedVoice(submittedToolVoiceFile)) return;
    if (toolMode === "translator" && !text) {
      setStatus({ kind: "error", text: copy("paste_text_translate", "Paste text to translate") });
      return;
    }
    if (toolMode === "voice" && !toolVoiceFile) {
      setStatus({ kind: "error", text: copy("voice_file", "Voice file") });
      return;
    }
    if (toolMode === "image" && !toolImageFile) {
      setStatus({ kind: "error", text: copy("practice_photo", "Practice photo") });
      return;
    }
    const form = new FormData();
    form.append("source_language", toolSourceLanguage || "auto");
    form.append("target_language", toolTargetLanguage || user.interface_language || "ru");
    if (text) form.append("text", text);
    if (submittedToolVoiceFile) form.append("voice", submittedToolVoiceFile, submittedToolVoiceFile.name || "tool-voice.webm");
    if (toolImageFile) form.append("image", toolImageFile, toolImageFile.name || "tool-image.jpg");
    const endpoint = toolMode === "voice" ? "/api/tools/voice-text" : toolMode === "image" ? "/api/tools/image-translate" : "/api/tools/translator";
    const payload = await runAction(`tools-${toolMode}`, () => apiForm<ApiRecord>(endpoint, form), copy("tool_result_ready", "Tool result is ready."));
    if (!payload) return;
    const record = getRecord(payload);
    const result: TranslatorResult = {
      source_text: asText(record.source_text || record.transcript || text, ""),
      translation: asText(record.translation, ""),
      result: asText(record.result || record.translation || record.transcript, copy("done", "Done.")),
      source_language: asText(record.source_language || toolSourceLanguage, ""),
      target_language: asText(record.target_language || toolTargetLanguage, ""),
    };
    setToolResult(result);
    const imageAttachments: ChatMessage["attachments"] = submittedToolImageFile
      ? (() => {
          const url = URL.createObjectURL(submittedToolImageFile);
          messageObjectUrlsRef.current.add(url);
          return [{ type: "image", url, name: submittedToolImageFile.name || "tool-image.jpg" }];
        })()
      : undefined;
    const toolInput = text || (submittedToolVoiceFile ? copy("voice_message", "Voice message") : submittedToolImageFile ? copy("image_message", "Image message") : "");
    setMessages((current) => [
      panelMessage(formatLearningRecord(record, copy, result.result || result.translation || result.source_text || copy("done", "Done.")), "success", copy("tools", "Tools"), record, `tools:${toolMode}`),
      ...(toolInput ? [userMessage(toolInput, copy("you", "You"), `tools:${toolMode}`, imageAttachments)] : []),
      ...current,
    ]);
    if (toolMode === "translator") setDraft("");
    if (toolMode === "voice") setToolVoiceFile(null);
    if (toolMode === "image") setToolImageFile(null);
  };

  const loadLeaderboard = async (language = leaderboardLanguage || "global", options: { navigate?: boolean } = {}) => {
    const normalizedLanguage = language === "global" ? "all" : language || user.learning_language || "en";
    const payload = await runAction("leaderboard", () => api<ApiRecord>(`/api/leaderboard?language=${encodeURIComponent(normalizedLanguage)}`));
    if (!payload) return;
    const record = getRecord(payload);
    const global = language === "global" || normalizedLanguage === "all";
    const entries = global
      ? Array.isArray(record.overall)
        ? (record.overall as LeaderboardEntry[])
        : []
      : Array.isArray(record.language_entries)
        ? (record.language_entries as LeaderboardEntry[])
        : Array.isArray(record.overall)
          ? (record.overall as LeaderboardEntry[])
          : [];
    setLeaderboard(entries.slice(0, 10));
    setLeaderboardLanguage(global ? "global" : asText(record.language || language, language));
    setLeaderboardMeta({
      language: global ? "global" : asText(record.language || language, language),
      languageName: global ? copy("global_top", "Global top") : asText(record.language_name || language, language),
    });
    if (options.navigate !== false) setView("leaderboard");
  };

  const loadPremiumPlans = async () => {
    const payload = await runAction("premium-plans", () => api<ApiRecord>("/api/premium/plans"));
    if (!payload) return;
    const record = getRecord(payload);
    setPremiumPlans(Array.isArray(record.plans) ? (record.plans as PremiumPlan[]) : []);
    setView("premium");
  };

  const startPremiumPayment = async (plan: PremiumPlan, method: "card" | "stars", yooKassaMethod?: string) => {
    const endpoint =
      method === "card"
        ? "/api/premium/payment"
        : "/api/premium/stars";
    const payload = await runAction(`premium-${method}`, () =>
      api<ApiRecord>(endpoint, {
        method: "POST",
        body:
          method === "card"
            ? { product: plan.product, payment_method: yooKassaMethod || "" }
            : { product: plan.product },
      }),
    );
    if (!payload) return;
    const record = getRecord(payload);
    setPayment({ plan, info: record });
    const url = asText(record.confirmation_url || record.bot_url || record.invoice_url || record.url, "");
    if (url) window.open(url, "_blank", "noopener,noreferrer");
    setStatus({ kind: "ok", text: asText(record.message, copy("payment_window_ready", "Payment window is ready.")) });
  };

  const showPaymentSuccessNotice = async (record: ApiRecord, plan = payment?.plan) => {
    const nextSession = await refreshSession().catch(() => null);
    const nextUser = nextSession?.user || user;
    const premiumUntil = asText(record.premium_until || record.expires_at || nextUser.premium_until, "");
    setPaymentNotice({
      kind: "success",
      title: copy("payment_success_title", "Оплата подтверждена"),
      description: copy("payment_success_body", "Подписка обновлена. Premium уже активен в вашем аккаунте."),
      planTitle: plan?.title || nextUser.plan || copy("premium", "Premium"),
      period: premiumPeriodLabel(plan, copy),
      premiumUntil: premiumUntil ? prettyDate(premiumUntil) : "",
      amount: paymentAmountLine(record),
    });
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refreshSession().catch(() => undefined);
    }, 15 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [generation]);

  const saveSettings = async (payload: ApiRecord) => {
    if ((typeof payload.interface_language === "string" && payload.interface_language !== user.interface_language) ||
        (typeof payload.learning_language === "string" && payload.learning_language !== user.learning_language)) {
      clearLessonTextRetry();
    }
    return Boolean(await runAction("settings", () => api<SessionData>("/api/settings", { method: "POST", body: payload }), copy("settings_saved", "Settings saved.")));
  };

  const saveNavigationLayout = (patch: NonNullable<UserProfile["navigation_layout"]>) => {
    const nextLayout = { ...(session?.user?.navigation_layout || {}), ...patch };
    setSession((current) => current?.user ? updateSessionUser(current, { ...current.user, navigation_layout: nextLayout }) : current);
    void api<SessionData>("/api/navigation-layout", { method: "POST", body: nextLayout })
      .then((nextSession) => setSession((current) => {
        const source = nextSession || current;
        return source?.user ? updateSessionUser(source, { ...source.user, navigation_layout: nextLayout }) : source;
      }))
      .catch(() => undefined);
  };

  const changePassword = async (payload: { current_password: string; new_password: string; new_password_confirm: string }) => {
    await runAction("password", () => api<ApiRecord>("/api/auth/password", { method: "POST", body: payload }), copy("password_changed", "Password changed."));
    await refreshSession().catch(() => undefined);
  };

  const startTelegramCode = async (body: ApiRecord = {}): Promise<TelegramCodeRequest | null> => {
    let telegramWindow: Window | null = null;
    try {
      telegramWindow = window.open("about:blank", "_blank");
      if (telegramWindow) telegramWindow.opener = null;
    } catch {
      telegramWindow = null;
    }
    const payload = await runAction(
      "telegram-code",
      () => api<ApiRecord>("/api/auth/telegram/start", { method: "POST", body }),
      copy("telegram_code_sent", "Код отправлен в Telegram."),
    );
    if (!payload) {
      telegramWindow?.close();
      return null;
    }
    const record = getRecord(payload);
    const token = asText(record.token, "");
    const botURL = asText(record.bot_url, "");
    const expiresAt = asText(record.expires_at, "");
    if (!token || !botURL) {
      telegramWindow?.close();
      setStatus({ kind: "error", text: copy("telegram_code_start_failed", "Не удалось подготовить Telegram-код.") });
      return null;
    }
    if (telegramWindow) {
      telegramWindow.location.href = botURL;
    } else {
      window.open(botURL, "_blank", "noopener,noreferrer");
    }
    return { token, botURL, expiresAt };
  };

  const verifyTelegramCode = async (token: string, code: string): Promise<boolean> => {
    if (!token) {
      setStatus({ kind: "error", text: copy("telegram_code_missing", "Сначала отправьте код в Telegram.") });
      return false;
    }
    const payload = await runAction(
      "telegram-code-verify",
      () => api<SessionData | ApiRecord>("/api/auth/telegram/status", { method: "POST", body: { token, code } }),
      copy("telegram_linked_success", "Telegram подключен."),
    );
    if (!payload) return false;
    const nextSession = payload as SessionData;
    if (!checkBrowserAuth()) return false;
    if (nextSession.authenticated) {
      clearLessonTextRetry();
      if (notesOwner(nextSession) !== notesOwner(session)) authMarker.current = publishBrowserAuthChange();
      setSession(nextSession);
    } else {
      await refreshSession().catch(() => undefined);
    }
    return true;
  };

  const activateKey = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const key = activationKey.trim();
    if (!key) return;
    const payload = await runAction("activation", () => api<SessionData>("/api/premium/activation-key", { method: "POST", body: { key } }), copy("activation_accepted", "Activation key accepted."));
    if (payload) {
      setActivationKey("");
      await refreshSession().catch(() => undefined);
    }
  };

  const completeOnboarding = async (payload: { goal: string; level: string; learning_language: string; format: string }) => {
    localStorage.setItem(onboardingKey, JSON.stringify({ ...payload, completed_at: new Date().toISOString() }));
    setOnboardingOpen(false);
    await saveSettings({
      interface_language: user.interface_language || "ru",
      learning_language: payload.learning_language,
      level: payload.level,
      onboarding_goal: payload.goal,
      onboarding_format: payload.format,
      learning_focus: `${payload.goal}; ${payload.format}`,
    });
  };

  const onLogout = async () => {
    if (!checkBrowserAuth()) return;
    activeNotes.current = null;
    activeLessonScope.current = null;
    clearLessonTextRetry();
    clearTutorDrafts();
    commitSession((current) => closeSession(current, generation));
    setBusy("logout");
    try {
      await logout();
      authMarker.current = publishBrowserAuthChange();
      clearOfflineOwner();
    } finally {
      setPremiumPlans(null);
      location.replace(appLoginPath);
    }
  };

  useEffect(() => {
    if (!session?.authenticated || busy === "daily-bonus") return;
    const todayKey = localDateKey();
    const current = habitLog[todayKey] || updateHabitForToday({}, user)[todayKey];
    if (!current?.complete || dailyBonusLocked(current, user)) return;
    if (autoDailyBonusClaimRef.current === todayKey) return;
    autoDailyBonusClaimRef.current = todayKey;
    void claimDailyBonus();
  }, [
    session?.authenticated,
    busy,
    habitLog,
    user.lessons_today,
    user.practice_today,
    user.voice_today,
    user.lesson_limit,
    user.practice_limit,
    user.voice_limit,
    user.daily_bonus_claims,
    user.daily_bonus_last_claimed_at,
  ]);

  const activateView = (view: ViewId) => {
    view = normalizeView(view);
    if (view === "shadowing" && !requirePremiumFeature("premium_audio_required", "Listening is available with Premium.")) return;
    if (view === "pronunciation" && !requirePremiumFeature("premium_pronunciation_required", "Pronunciation practice is available with Premium.")) return;
    setNotFoundPath("");
    setActiveView(view);
    if (view === "shadowing") void startShadowing();
    if (view === "words") void startWord();
    if (view === "word-game") void startWordGame();
    if (view === "spelling") void startSpelling();
    if (view === "level") ensureLevelStarted();
    if (view === "vocabulary") void loadVocabulary(0);
    if (view === "offline") {
      void loadVocabulary(0, { navigate: false });
      void loadMistakes({ navigate: false });
    }
    if (view === "mistakes") void loadMistakes();
    if (view === "leaderboard") void loadLeaderboard();
    if (view === "dashboard") {
      void loadVocabulary(0, { navigate: false });
      void loadMistakes({ navigate: false });
      void loadLeaderboard(undefined, { navigate: false });
    }
    if (view === "premium") void loadPremiumPlans();
  };

  useEffect(() => {
    if (!session?.authenticated || bootstrappedRef.current) return;
    bootstrappedRef.current = true;
    if (activeView === "shadowing") void startShadowing();
    if (activeView === "pronunciation" && !user.premium) {
      setStatus({ kind: "info", text: copy("premium_pronunciation_required", "Pronunciation practice is available with Premium.") });
      setActiveView("premium");
      void loadPremiumPlans();
      return;
    }
    if (activeView === "words") void startWord();
    if (activeView === "word-game") void startWordGame();
    if (activeView === "spelling") void startSpelling();
    if (activeView === "level") void startLevel();
    if (activeView === "vocabulary") void loadVocabulary(0);
    if (activeView === "offline") {
      void loadVocabulary(0, { navigate: false });
      void loadMistakes({ navigate: false });
    }
    if (activeView === "mistakes") void loadMistakes();
    if (activeView === "leaderboard") void loadLeaderboard();
    if (activeView === "dashboard") {
      void loadVocabulary(0, { navigate: false });
      void loadMistakes({ navigate: false });
      void loadLeaderboard(undefined, { navigate: false });
    }
    if (activeView === "premium") void loadPremiumPlans();
  }, [session?.authenticated]);

  const primaryAction = () => {
    if (activeView === "tutor") return startTutor();
    if (activeView === "lesson") return startLesson();
    if (activeView === "practice") return submitLearningAnswer("practice");
    if (activeView === "roleplay") return setActiveView("roleplay");
    if (activeView === "shadowing") return startShadowing();
    if (activeView === "pronunciation") return requirePremiumFeature("premium_pronunciation_required", "Pronunciation practice is available with Premium.") ? setActiveView("pronunciation") : undefined;
    if (activeView === "words") return startWord();
    if (activeView === "word-game") return startWordGame();
    if (activeView === "spelling") return startSpelling();
    if (activeView === "level") return startLevel();
    if (activeView === "mistakes") return loadMistakes();
    if (activeView === "leaderboard") return loadLeaderboard();
    if (activeView === "vocabulary") return loadVocabulary();
    if (activeView === "offline") {
      void loadVocabulary(vocabularyMeta.page, { navigate: false });
      return loadMistakes({ navigate: false });
    }
    if (activeView === "dashboard") return loadLeaderboard(undefined, { navigate: false });
    if (activeView === "premium") return loadPremiumPlans();
    return startLesson();
  };

  useLayoutEffect(() => {
    if (session?.authenticated) {
      window.scrollTo({ top: 0, behavior: "instant" });
      document.getElementById("learning-main")?.focus({ preventScroll: true });
    }
  }, [activeView, session?.authenticated]);

  const authStandalone = isAuthStandaloneRoute();
  if (sessionLoading || closing) return <LoadingScreen theme={theme} />;
  if (!session && !navigator.onLine) {
    const russian = pwaUsesRussian();
    return (
      <main className="pwa-offline-screen">
        <section className="v2-panel">
          <h1>{russian ? "Нет подключения" : "You’re offline"}</h1>
          <OfflineReview russian={russian} />
          <p>{russian ? "Подключитесь к интернету, чтобы войти и загрузить прогресс." : "Connect to the internet to sign in and load your progress."}</p>
          <Button type="button" onClick={() => location.reload()}>{russian ? "Попробовать снова" : "Try again"}</Button>
        </section>
      </main>
    );
  }
  if (authStandalone && session?.authenticated && session.user) {
    location.replace("/app");
    return <LoadingScreen theme={theme} />;
  }
  if (authStandalone || (telegramLaunchDetected && !session?.authenticated)) {
    return <AuthStandaloneView session={session} theme={theme} setTheme={setTheme} onAuthenticated={completeBrowserLogin}
      telegramMiniApp={telegramLaunchDetected ? { state: telegramMiniAppState, confirm: confirmTelegramMiniApp, cancel: cancelTelegramMiniApp } : undefined} />;
  }
  if (!session?.authenticated || !session.user) {
    const params = new URLSearchParams(location.search);
    const login = new URL(appLoginPath, location.origin);
    if (params.get("install") === "1") {
      login.searchParams.set("install", "1");
      login.searchParams.set("lang", pwaUsesRussian() ? "ru" : "en");
    }
    location.replace(login);
    return <LoadingScreen theme={theme} />;
  }

  const viewProps: ViewRendererProps = {
    activeView,
    lessonFeedbackScope,
    lessonTextRetry,
    lessonReviewGuard,
    user,
    copy,
    busy,
    messages,
    activeLessonTaskId,
    draft: activeView === "lesson" ? savedLessonDraft : draft,
    setDraft: activeView === "lesson" ? updateLessonDraft : setDraft,
    voiceFile,
    imageFile,
    setVoiceFile,
    setImageFile,
    setView: activateView,
    aiTutorStep,
    aiTutorSessionId,
    tutorDraftAuthMarker: authMarker.current,
    aiTutorFeedback,
    aiTutorFeedbackStage,
    tutorReview,
    submitAiTutorStep,
    reportAiTutorWord,
    tutorLoadError,
    tutorRestoreState,
    retryTutorRestore: () => setTutorRestoreRetry((value) => value + 1),
    startTutor,
    restartTutorLesson,
    startLesson,
    submitLesson: () => submitLearningAnswer("lesson"),
    submitPractice: () => submitLearningAnswer("practice"),
    startRoleplayScenario,
    roleplayEntry,
    consumeRoleplayEntry: () => setRoleplayEntry(null),
    openTravelRoleplay: () => {
      const restaurant = roleplayScenarios.find((scenario) => scenario.id === "restaurant");
      if (!restaurant) return;
      setRoleplayEntry(restaurant);
      setVoiceFile(null);
      void startRoleplayScenario(restaurant);
    },
    submitRoleplayAnswer,
    roleplayResult,
    startShadowing,
    submitShadowing,
    pronunciationTarget,
    setPronunciationTarget,
    startPronunciation,
    submitPronunciation,
    startWord,
    wordChallenge,
    answerWord,
    reportWord,
    wordResult,
    startWordGame,
    answerWordGame,
    wordGameResult,
    spellingChallenge,
    startSpelling,
    answerSpelling,
    spellingResult,
    levelQuestion,
    startLevel,
    answerLevel,
    levelResult,
    vocabulary,
    vocabularyMeta,
    loadVocabulary,
    mistakes,
    loadMistakes,
    mistakePractice,
    mistakePracticeIndex,
    mistakeAnswer,
    setMistakeAnswer,
    startMistakePractice,
    submitMistakeAnswer,
    cancelMistakePractice,
    mistakeResult,
    mistakeTransfer,
    dismissMistakeTransfer: () => setMistakeTransfer(null),
    saveMistakeTransferAnswer: (reviewId, savedAnswer) => {
      setMistakeTransfer((current) => current && current.reviewId === reviewId ? { ...current, savedAnswer } : current);
      if (accountKey !== "guest") {
        try {
          localStorage.setItem(`neriva-transfer-example:${accountKey}:${user.learning_language}`, JSON.stringify({ answer: savedAnswer, time: Date.now() }));
        } catch {
          // The saved result is still available in the exercise.
        }
      }
    },
    openMistakeTransferPremium: () => setView("premium"),
    deleteMistake,
    clearMistakes,
    shadowingTarget,
    leaderboard,
    leaderboardMeta,
    leaderboardLanguage,
    setLeaderboardLanguage,
    loadLeaderboard,
    premiumPlans: premiumPlans ?? session.premium_plans ?? [],
    loadPremiumPlans,
    paymentHistory,
    setPayment,
    saveSettings,
    changePassword,
    startTelegramCode,
    verifyTelegramCode,
    session,
    activationKey,
    setActivationKey,
    activateKey,
    toolMode,
    setToolMode,
    toolSourceLanguage,
    setToolSourceLanguage,
    toolTargetLanguage,
    setToolTargetLanguage,
    toolVoiceFile,
    setToolVoiceFile,
    toolImageFile,
    setToolImageFile,
    toolResult,
    submitTool,
    selectedAwardLevel,
    setSelectedAwardLevel,
    phrasebook,
    isPhraseSaved,
    savePhrase,
    removePhrase,
    habitLog,
    dailyBonus,
    claimDailyBonus,
    openBugReport: () => setBugReportOpen(true),
    openGuide: () => setGuideOpen(true),
    openOnboarding: () => setOnboardingOpen(true),
  };
  const handleContextPaste = (event: ClipboardEvent<HTMLElement>) => {
    if (activeView !== "tools" || toolMode !== "image" || event.defaultPrevented) return;
    const pastedImage = firstClipboardImage(event);
    if (!pastedImage) return;
    event.preventDefault();
    setToolImageFile(nameClipboardImage(pastedImage));
  };

  return (
    <div className={cn("v2-shell", "v2-shell--learning", `v2-shell--${platform}`)} data-platform={platform} data-v2-shell="learning-workspace" style={{ "--v2-brightness": brightness / 100 } as CSSProperties}>
      <ThemeBackground theme={theme} />
      <AppCookieConsentBanner language={user.interface_language || "ru"} />
      <a className="learning-skip-link" href="#learning-main">{copy("tutor_continue", "Continue")}</a>
      <div className="v2-app">
        <TopBar
          user={user}
          session={session}
          theme={theme}
          setTheme={setTheme}
          brightness={brightness}
          setBrightness={setBrightness}
          copy={copy}
          onLogout={onLogout}
          onLanguageChange={(code) => saveSettings({ interface_language: code })}
          onSaveTopic={(topic) => saveSettings({ learning_focus: topic })}
          setView={activateView}
          busy={busy}
          onBugReport={() => setBugReportOpen(true)}
          onGuide={() => setGuideOpen(true)}
        />
        {platform === "mobile" && (activeView === "home" || activeView === "tutor") ? (
          <MobileQuickControls
            inline={activeView === "tutor"}
            user={user}
            session={session}
            theme={theme}
            setTheme={setTheme}
            copy={copy}
            onLogout={onLogout}
            onLanguageChange={(code) => saveSettings({ interface_language: code })}
            onSaveTopic={(topic) => saveSettings({ learning_focus: topic })}
            onBugReport={() => setBugReportOpen(true)}
            onGuide={() => setGuideOpen(true)}
            busy={busy}
          />
        ) : null}
        {status && (status.notesGeneration === undefined || status.notesGeneration === generation) ? <StatusBanner kind={status.kind} text={status.text} onClose={() => setStatus(null)} /> : null}
        {xpGain ? (
          <div className="xp-gain-pop-v2" role="status" aria-live="polite">
            <span className="xp-gain-pop-v2__burst" aria-hidden="true"><Sparkles size={26} /></span>
            <span className="xp-gain-pop-v2__body">
              <span className="xp-gain-pop-v2__label">{xpGain.title || copy("xp_gained_label", "XP gained")}</span>
              <strong>+{xpGain.xp} XP</strong>
              {xpGain.total ? <span className="xp-gain-pop-v2__total">XP {compactNumber(xpGain.total)}</span> : null}
            </span>
          </div>
        ) : null}
        <LearningNavigation nav={nav} activeView={activeView} setView={activateView} theme={theme} copy={copy} platform={platform} accountKey={accountKey} navigationLayout={user.navigation_layout || {}} />
        {payment ? (
          <PaymentModal
            payment={payment}
            copy={copy}
            busy={busy}
            onClose={() => setPayment(null)}
            onPay={(method, yooKassaMethod) => void startPremiumPayment(payment.plan, method, yooKassaMethod)}
          />
        ) : null}
        {paymentNotice ? <PaymentNoticeDialog notice={paymentNotice} copy={copy} onClose={() => setPaymentNotice(null)} /> : null}
        {session ? (
          <OnboardingDialog
            open={onboardingOpen}
            session={session}
            user={user}
            copy={copy}
            onComplete={completeOnboarding}
            onSkip={() => {
              localStorage.setItem(onboardingKey, JSON.stringify({ skipped_at: new Date().toISOString() }));
              setOnboardingOpen(false);
            }}
          />
        ) : null}
        {bugReportOpen ? (
          <BugReportDialog
            activeView={activeView}
            copy={copy}
            busy={busy}
            onClose={() => setBugReportOpen(false)}
            onSubmit={(form) =>
              runAction("bug-report", () => apiForm<ApiRecord>("/api/bug-report", form), copy("bug_report_sent", "Bug report saved."))
                .then((payload) => {
                  if (payload) setBugReportOpen(false);
              })
            }
          />
        ) : null}
        {guideOpen ? <AppGuideDialog copy={copy} onClose={() => setGuideOpen(false)} /> : null}
        <main
          id="learning-main"
          tabIndex={-1}
          key={notFoundPath || activeView}
          className={cn("context-display", `context-display--${notFoundPath ? "not-found" : activeView}`)}
          data-view={notFoundPath ? "not-found" : activeView}
          data-mode={notFoundPath ? "not-found" : activeView}
          data-mobile-controls={activeView === "home" ? "true" : "false"}
          onPaste={handleContextPaste}
        >
          {notFoundPath ? (
            <NotFoundPage
              kicker={copy("not_found_kicker", "404")}
              title={copy("not_found_title", "Страница не найдена")}
              description={copy("not_found_body", "Такого раздела нет или ссылка устарела. Вернитесь на главный экран приложения.")}
              actionLabel={copy("not_found_home", "На главный экран")}
              onHome={() => {
                setNotFoundPath("");
                activateView("home");
              }}
            />
          ) : (
            <>
              <header className="learning-page-heading">
                <div><span className="eyebrow">NERIVA · {copy("learning_group", "Learning")}</span><h1>{activeItem.label}</h1></div>
                <span className="learning-page-heading__level">{(user.learning_language || "en").toUpperCase()} · {user.level || "A1"}</span>
              </header>
              <ViewRenderer key={activeView === "phrasebook" || activeView === "offline" ? generation : undefined} {...viewProps} />
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function ThemeBackground({ theme }: { theme: Theme }) {
  return (
    <div className={cn("v2-bg", theme === "dark" ? "v2-bg--dark" : "v2-bg--light")} aria-hidden="true" />
  );
}

function LoadingScreen({ theme }: { theme: Theme }) {
  return (
    <div className="v2-loading" data-theme="dark">
      <ThemeBackground theme="dark" />
      <div className="v2-loading__card">
        <BrandMark />
        <Spinner size="small" />
      </div>
    </div>
  );
}

function apiErrorCode(error: unknown): string {
  if (!(error instanceof ApiError) || !error.payload || typeof error.payload !== "object") return "";
  const payload = error.payload as Record<string, unknown>;
  const apiError = payload.error;
  if (!apiError || typeof apiError !== "object") return "";
  return asText((apiError as Record<string, unknown>).code, "").trim();
}

function localizedAuthError(error: unknown, copy: (key: string, fallback: string) => string): string {
  const code = apiErrorCode(error);
  if (code) {
    return copy(`auth_error_${code}`, copy("auth_error_failed", "Authentication failed."));
  }
  const message = cleanAppText(error instanceof Error ? error.message : "");
  if (!message || /^(Section|Раздел|Mục):/i.test(message)) return copy("auth_error_failed", "Authentication failed.");
  return message;
}

function keepShortAuthPrefix(text: string): string {
  return text.replace(/^([A-Za-zА-Яа-яЁёІіЇїЄєҐґЎў])\s+(?=\S)/u, "$1\u00a0");
}

function localizedAPIError(error: unknown, copy: (key: string, fallback: string) => string): string {
  const code = apiErrorCode(error);
  if (code) {
    const apiKey = `api_error_${code}`;
    const apiMessage = cleanAppText(copy(apiKey, ""));
    if (apiMessage && apiMessage !== apiKey) return apiMessage;
    return copy(`auth_error_${code}`, copy("request_failed", "Request failed"));
  }
  const message = cleanAppText(error instanceof Error ? error.message : "");
  if (!message || isGenericSectionCopy(message)) return copy("request_failed", "Request failed");
  return message;
}

function AuthStandaloneView({
  session,
  theme,
  setTheme,
  onAuthenticated,
  telegramMiniApp,
}: {
  session: SessionData | null;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  onAuthenticated: (session: SessionData) => boolean;
  telegramMiniApp?: { state: MiniAppLoginState; confirm: () => Promise<void>; cancel: () => void };
}) {
  const storedLanguage = localStorage.getItem("poliglot-auth-language") || session?.user?.interface_language || languageCode(navigator.language || "ru");
  const [language, setLanguage] = useState(storedLanguage);
  useEffect(() => {
    document.documentElement.lang = normalizeAppLocale(language);
  }, [language]);
  const [mode, setMode] = useState<SignInMode>("login");
  const [status, setStatus] = useState<{ kind: StatusKind; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [miniAppConsent, setMiniAppConsent] = useState(false);
  // Callback-ref вместо useRef: SignInPage грузится лениво (React.lazy), поэтому
  // слот капчи монтируется ПОСЛЕ первого коммита AuthStandaloneView — эффект
  // капчи должен перезапуститься, когда элемент реально появится в DOM.
  const [captchaEl, setCaptchaEl] = useState<HTMLDivElement | null>(null);
  const captchaWidgetRef = useRef("");
  const interfaceLanguages = session?.interface_languages?.length
    ? session.interface_languages
    : [{ code: language || "ru", native_name: (language || "ru").toUpperCase() }];
  const copy = useCallback((key: string, fallback: string) => appCopy(language, key, fallback), [language]);
  const captcha = session?.captcha;
  const captchaEnabled = Boolean(captcha?.enabled && captcha.provider === "turnstile" && captcha.site_key);
  const legalLanguage = languageCode(language || "ru");
  const privacyURL = legalDocumentURL("privacy.html", legalLanguage);
  const consentURL = legalDocumentURL("consent.html", legalLanguage);
  const agreementURL = legalDocumentURL("agreement.html", legalLanguage);
  const heroImageSrc = theme === "dark" ? "/app/assets/auth-login-hero-dark.png?v=flux2-20260527-auth" : "/app/assets/auth-login-hero-light.png?v=flux2-20260527-auth";
  const testimonials = useMemo<Testimonial[]>(
    () => [
      {
        avatarSrc: "/app/assets/award-09.png",
        name: copy("auth_lessons", "Lessons"),
        handle: "@neriva",
        text: copy("auth_card_lessons", "Short AI lessons adapt to your level."),
      },
      {
        avatarSrc: "/app/assets/award-12.png",
        name: copy("auth_words", "Words"),
        handle: "@daily",
        text: copy("auth_card_words", "Daily route keeps words, practice, and review together."),
      },
      {
        avatarSrc: "/app/assets/award-16.png",
        name: copy("telegram", "Telegram"),
        handle: "@account",
        text: copy("auth_card_telegram", "Website and Telegram use one learning profile."),
      },
    ],
    [copy],
  );

  useEffect(() => {
    localStorage.setItem("poliglot-auth-language", language);
  }, [language]);

  useEffect(() => {
    if (!captchaEnabled || !captchaEl || captchaWidgetRef.current) return;
    let cancelled = false;
    const currentWindow = window as Window & { turnstile?: TurnstileAPI };
    const renderCaptcha = () => {
      if (cancelled || !currentWindow.turnstile || captchaWidgetRef.current) return;
      captchaWidgetRef.current = currentWindow.turnstile.render(captchaEl, {
        sitekey: captcha?.site_key || "",
        callback: (token) => setCaptchaToken(token || ""),
        "expired-callback": () => setCaptchaToken(""),
        "error-callback": () => setCaptchaToken(""),
      });
    };
    if (currentWindow.turnstile) {
      renderCaptcha();
      return () => {
        cancelled = true;
        if (captchaWidgetRef.current) currentWindow.turnstile?.remove?.(captchaWidgetRef.current);
        captchaWidgetRef.current = "";
      };
    }
    const scriptID = "cf-turnstile-v2-auth";
    const existing = document.getElementById(scriptID) as HTMLScriptElement | null;
    const script = existing || document.createElement("script");
    script.id = scriptID;
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = renderCaptcha;
    script.onerror = () => setStatus({ kind: "error", text: copy("captcha_load_failed", "Captcha did not load. Refresh the page and try again.") });
    if (!existing) document.head.appendChild(script);
    return () => {
      cancelled = true;
      if (captchaWidgetRef.current) currentWindow.turnstile?.remove?.(captchaWidgetRef.current);
      captchaWidgetRef.current = "";
    };
  }, [captcha?.site_key, captchaEnabled, copy, captchaEl]);

  const afterAuth = (payload: unknown) => {
    const nextSession = payload as SessionData;
    if (!nextSession?.authenticated) {
      setStatus({ kind: "error", text: copy("auth_failed", "Authentication failed") });
      return;
    }
    if (onAuthenticated(nextSession)) location.replace("/app");
  };

  const submitAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy === "auth" || telegramMiniApp?.state === "pending") return;
    const form = new FormData(event.currentTarget);
    const login = asText(form.get("login"), "").trim();
    const password = asText(form.get("password"), "");
    const passwordConfirm = asText(form.get("password_confirm"), "");
    const referralCode = asText(form.get("referral_code"), "").trim();
    if (!login || !password) {
      setStatus({ kind: "error", text: copy("auth_fill_required", "Enter login and password.") });
      return;
    }
    if (mode === "register" && password !== passwordConfirm) {
      setStatus({ kind: "error", text: copy("auth_password_mismatch", "Passwords do not match.") });
      return;
    }
    if (mode === "register" && !privacyAccepted) {
      setStatus({ kind: "error", text: copy("auth_privacy_required", "Accept the personal data policy to continue.") });
      return;
    }
    if (captchaEnabled && !captchaToken) {
      setStatus({ kind: "error", text: copy("captcha_required", "Confirm you are not a robot.") });
      return;
    }
    telegramMiniApp?.cancel();
    setMiniAppConsent(false);
    setBusy("auth");
    setStatus(null);
    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload = await api<SessionData>(endpoint, {
        method: "POST",
        body: {
          login,
          password,
          password_confirm: mode === "register" ? passwordConfirm : undefined,
          referral_code: mode === "register" ? referralCode : undefined,
          interface_language: language,
          captcha_token: captchaToken,
          privacy_consent: mode === "register" ? privacyAccepted : undefined,
          privacy_policy_url: mode === "register" ? privacyURL : undefined,
          personal_data_consent_url: mode === "register" ? consentURL : undefined,
          user_agreement_url: mode === "register" ? agreementURL : undefined,
        },
      });
      afterAuth(payload);
    } catch (error) {
      setStatus({ kind: "error", text: localizedAuthError(error, copy) });
      const currentWindow = window as Window & { turnstile?: TurnstileAPI };
      if (captchaWidgetRef.current) currentWindow.turnstile?.reset?.(captchaWidgetRef.current);
      setCaptchaToken("");
    } finally {
      setBusy(null);
    }
  };

  const captchaSlot = captchaEnabled ? (
    <div className="auth-turnstile-slot-v2" ref={setCaptchaEl} data-testid="auth-captcha" aria-label={copy("captcha_required", "Confirm you are not a robot.")} />
  ) : null;
  const authTitle = mode === "register" ? copy("auth_create_account", "Create account") : keepShortAuthPrefix(copy("auth_welcome", "Welcome back"));

  const extraFields = (
    <>
      <div className="auth-page-controls-v2 animate-element animate-delay-500">
        <AnimatedSelect
          className="auth-page-language-v2"
          value={language}
          options={interfaceLanguages}
          icon={<Languages size={15} />}
          ariaLabel={copy("interface_language", "Interface language")}
          disabled={busy === "auth"}
          onChange={setLanguage}
        />
        <AnimatedThemeToggle className="auth-page-theme-v2" theme={theme} onChange={setTheme} />
      </div>
      <label className="auth-privacy-v2 animate-element animate-delay-500">
        <input
          type="checkbox"
          name="privacy_consent"
          checked={privacyAccepted}
          onChange={(event) => setPrivacyAccepted(event.target.checked)}
        />
        <span>
          {copy("auth_privacy_consent", "I agree to personal data processing under the policy.")}{" "}
          <a href={privacyURL} target="_blank" rel="noreferrer">{copy("auth_privacy_policy", "Privacy policy")}</a>
          {" · "}
          <a href={consentURL} target="_blank" rel="noreferrer">{copy("auth_personal_data_consent", "Personal data consent")}</a>
          {" · "}
          <a href={agreementURL} target="_blank" rel="noreferrer">{copy("auth_user_agreement", "User agreement")}</a>
        </span>
      </label>
    </>
  );

  const inRussian = legalLanguage === "ru";
  const telegramLoginPanel = mode === "login" && telegramMiniApp && telegramMiniApp.state !== "hidden" ? (
    <section className="mt-4 space-y-3 rounded-2xl border p-4" aria-label={inRussian ? "Вход в мини-приложение Telegram" : "Sign in to the Telegram Mini App"}>
      {telegramMiniApp.state === "failed" ? (
        <p role="status">{inRussian ? "Не удалось войти через Telegram. Войдите обычным способом или откройте NERIVA заново в Telegram."
          : "Could not sign in through Telegram. Use regular sign-in or reopen NERIVA in Telegram."}</p>
      ) : telegramMiniApp.state === "pending" ? (
        <p role="status">{inRussian ? "Входим через Telegram…" : "Signing in through Telegram…"}</p>
      ) : (
        <>
          <p>{inRussian ? "Telegram передаст данные вашего профиля для входа в NERIVA." : "Telegram will share your profile details to sign you into NERIVA."}</p>
          <div className="auth-privacy-v2">
            <label className="flex min-h-11 items-start gap-2">
              <input type="checkbox" checked={miniAppConsent} onChange={(event) => setMiniAppConsent(event.target.checked)} />
              <span>{inRussian ? "Согласен на обработку данных для входа через Telegram." : "I agree to processing my data to sign in through Telegram."}</span>
            </label>
            <a href={privacyURL} target="_blank" rel="noopener noreferrer">{copy("auth_privacy_policy", "Privacy policy")}</a>
            {" · "}<a href={consentURL} target="_blank" rel="noopener noreferrer">{copy("auth_personal_data_consent", "Personal data consent")}</a>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" disabled={!miniAppConsent || busy === "auth"} onClick={() => {
              if (miniAppConsent && busy !== "auth") void telegramMiniApp.confirm();
            }}>{inRussian ? "Войти через Telegram" : "Sign in through Telegram"}</Button>
            <Button type="button" className="min-h-11" variant="outline" onClick={() => { telegramMiniApp.cancel(); setMiniAppConsent(false); }}>
              {inRussian ? "Обычный вход" : "Regular sign-in"}
            </Button>
          </div>
        </>
      )}
    </section>
  ) : null;

  return (
    <>
      <Suspense fallback={<LoadingScreen theme={theme} />}>
        <SignInPage
        mode={mode}
        title={<><img className="auth-brand-wordmark" src="/app/assets/neriva-wordmark.png" alt="NERIVA" /><span>{authTitle}</span></>}
        description={mode === "register" ? copy("auth_register_hint", "Choose a login and password.") : copy("auth_fill_required", "Enter login and password.")}
        heroImageSrc={heroImageSrc}
        testimonials={testimonials}
        status={status ? <span className={`is-${status.kind}`}>{status.text}</span> : null}
        trial={<>{telegramLoginPanel}<TrialLesson ru={language === "ru"} /></>}
        captchaSlot={captchaSlot}
        extraFields={extraFields}
        submitting={busy === "auth" || telegramMiniApp?.state === "pending"}
        labels={{
          login: copy("auth_username", "Login"),
          loginPlaceholder: copy("auth_username", "Login"),
          password: copy("auth_password", "Password"),
          passwordPlaceholder: copy("auth_password_placeholder", "Enter your password"),
          passwordHint: copy("auth_password_hint", "Use at least 8 characters."),
          passwordConfirm: copy("auth_password_repeat", "Repeat password"),
          passwordConfirmPlaceholder: copy("auth_password_confirm_placeholder", "Repeat the same password"),
          passwordConfirmHint: copy("auth_password_confirm_hint", "Repeat the password exactly."),
          remember: copy("keep_signed_in", "Keep me signed in"),
          resetPassword: copy("auth_support", "Account recovery"),
          submit: mode === "register" ? copy("auth_create", "Create") : copy("auth_login", "Sign in"),
          divider: copy("auth_subtitle", "Sign in or create an account"),
          social: copy("auth_telegram_title", "Sign in with Telegram"),
          createPrompt: copy("auth_new_account", "New account"),
          createAction: copy("auth_create_account", "Create account"),
          loginPrompt: copy("already_have_account", "Already have an account?"),
          loginAction: copy("auth_login", "Sign in"),
          referral: copy("auth_referral", "Referral code"),
          inviteToggle: language === "ru" ? "У меня есть код приглашения" : language === "en" ? "I have an invitation code" : copy("auth_referral", "Referral code"),
          referralPlaceholder: copy("auth_referral_placeholder", "8 characters"),
          hidePassword: copy("hide_password", "Hide password"),
          showPassword: copy("show_password", "Show password"),
        }}
        onSignIn={submitAuth}
        onResetPassword={() => window.open("https://t.me/NERIVAapp_bot", "_blank", "noopener,noreferrer")}
        onCreateAccount={() => { if (telegramMiniApp?.state !== "pending") { setMiniAppConsent(false); setMode("register"); } }}
        onLoginMode={() => setMode("login")}
        />
      </Suspense>
      <AppCookieConsentBanner language={language} />
    </>
  );
}

function BrandMark({ compact = false, subtitle }: { compact?: boolean; subtitle?: string }) {
  return (
    <div className={cn("v2-brand v2-brand--official", compact && "v2-brand--compact")}>
      <img src="/app/assets/neriva-wordmark.png" alt="NERIVA" />
      {!compact ? <small>{subtitle || "AI Tutor"}</small> : null}
    </div>
  );
}

function optionLabel(option: LanguageOption | { code: string; name?: string; native_name?: string }) {
  return option.native_name || option.name || option.code;
}

function languageCode(code?: string) {
  return (code || "en").split("-")[0].toLowerCase();
}

function legalDocumentOrigin() {
  const fallback = "https://neriva.ru";
  if (typeof window === "undefined") return fallback;
  const hostname = window.location.hostname.toLowerCase();
  if (hostname === "neriva.ru" || hostname === "www.neriva.ru") {
    return "https://neriva.ru";
  }
  return fallback;
}

function legalDocumentURL(path: "privacy.html" | "consent.html" | "agreement.html" | "terms.html", language: string) {
  return `${legalDocumentOrigin()}/${path}?lang=${encodeURIComponent(languageCode(language || "ru"))}`;
}

type AppCookieConsentChoice = {
  version: 1;
  necessary: true;
  analyticsMarketing: boolean;
};

type MetrikaFunction = ((...args: unknown[]) => void) & {
  a?: unknown[][];
  l?: number;
};

const appCookieConsentStorageKey = "poliglot-app-cookie-consent";
const appYandexMetrikaId = 109326597;

function serializeAppCookieConsent(analyticsMarketing: boolean) {
  const choice: AppCookieConsentChoice = {
    version: 1,
    necessary: true,
    analyticsMarketing,
  };

  return JSON.stringify(choice);
}

function parseCookieConsent(value: string | null): { saved: boolean; analyticsMarketing: boolean } {
  if (!value) return { saved: false, analyticsMarketing: false };
  if (value === "accepted") return { saved: true, analyticsMarketing: true };
  if (value === "necessary") return { saved: true, analyticsMarketing: false };

  try {
    const parsed = JSON.parse(value) as Partial<AppCookieConsentChoice>;
    if (parsed.version === 1 && parsed.necessary === true) {
      return { saved: true, analyticsMarketing: parsed.analyticsMarketing === true };
    }
  } catch {
    return { saved: false, analyticsMarketing: false };
  }

  return { saved: false, analyticsMarketing: false };
}

function loadYandexMetrika(counterId: number) {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const existing = document.querySelector(`script[data-yandex-metrika-id="${counterId}"]`);
  if (existing) return;

  window.dataLayer = window.dataLayer || [];
  const metrika = window as Window & { ym?: MetrikaFunction };
  metrika.ym =
    metrika.ym ||
    function ymStub(...args: unknown[]) {
      const queue = (metrika.ym as MetrikaFunction);
      queue.a = queue.a || [];
      queue.a.push(args);
    };
  metrika.ym.l = Date.now();

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://mc.yandex.ru/metrika/tag.js?id=${counterId}`;
  script.dataset.yandexMetrikaId = String(counterId);
  document.head.appendChild(script);

  metrika.ym(counterId, "init", {
    ssr: true,
    webvisor: true,
    clickmap: true,
    ecommerce: "dataLayer",
    referrer: document.referrer,
    url: location.href,
    accurateTrackBounce: true,
    trackLinks: true,
  });
}

function AppCookieConsentBanner({ language }: { language: string }) {
  const copy = useCallback((key: string, fallback: string) => appCopy(language, key, fallback), [language]);
  const privacyURL = legalDocumentURL("privacy.html", language);
  const consentURL = legalDocumentURL("consent.html", language);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [analyticsMarketing, setAnalyticsMarketing] = useState(false);
  const [visible, setVisible] = useState(() => {
    if (typeof window === "undefined") return false;
    return !parseCookieConsent(localStorage.getItem(appCookieConsentStorageKey)).saved;
  });

  useEffect(() => {
    const consent = parseCookieConsent(localStorage.getItem(appCookieConsentStorageKey));
    setVisible(!consent.saved);
    if (consent.analyticsMarketing) loadYandexMetrika(appYandexMetrikaId);
  }, []);

  const saveChoice = (value: string, allowAnalytics: boolean) => {
    try {
      localStorage.setItem(appCookieConsentStorageKey, value);
    } catch {
      // The banner stays available even when storage is unavailable.
    }
    setVisible(false);
    if (allowAnalytics) loadYandexMetrika(appYandexMetrikaId);
  };

  if (!visible) return null;

  return (
    <section className="app-cookie-consent-banner" aria-label={copy("cookie_consent_title", "Cookie consent")}>
      <div>
        <strong>{copy("cookie_consent_title", "Cookie and technical data")}</strong>
        <p>{copy("cookie_consent_body", "We use necessary cookies and local storage for login, language, theme, security, saved consents, and stable app operation. Optional cookies are used only after consent.")}</p>
        <nav>
          <a href={privacyURL} target="_blank" rel="noreferrer">{copy("auth_privacy_policy", "Privacy policy")}</a>
          <a href={consentURL} target="_blank" rel="noreferrer">{copy("auth_personal_data_consent", "Personal data consent")}</a>
        </nav>
        {settingsOpen && (
          <div className="app-cookie-consent-banner__settings" aria-label={copy("cookie_settings", "Cookie settings")}>
            <div className="app-cookie-consent-banner__setting-row">
              <div>
                <strong>{copy("cookie_necessary_title", "Necessary")}</strong>
                <span>{copy("cookie_necessary_body", "Always active for login, security, language, and saved consents.")}</span>
              </div>
              <span>{copy("cookie_always_active", "Always active")}</span>
            </div>
            <div className="app-cookie-consent-banner__setting-row">
              <div>
                <strong>{copy("cookie_analytics_title", "Analytics and marketing")}</strong>
                <span>{copy("cookie_analytics_body", "Yandex Metrika and similar tools help measure visits and improve the app after consent.")}</span>
              </div>
              <button
                type="button"
                className="app-cookie-consent-banner__switch"
                role="switch"
                aria-checked={analyticsMarketing}
                aria-label={copy("cookie_analytics_title", "Analytics and marketing")}
                onClick={() => setAnalyticsMarketing((value) => !value)}
              >
                <span />
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="app-cookie-consent-banner__actions">
        <button type="button" onClick={() => saveChoice(serializeAppCookieConsent(false), false)}>{copy("cookie_necessary", "Necessary only")}</button>
        <button type="button" data-app-cookie="settings" onClick={() => setSettingsOpen((value) => !value)}>{copy("cookie_settings", "Settings")}</button>
        {settingsOpen && <button type="button" onClick={() => saveChoice(serializeAppCookieConsent(analyticsMarketing), analyticsMarketing)}>{copy("cookie_save_selected", "Save choice")}</button>}
        <button type="button" onClick={() => saveChoice(serializeAppCookieConsent(true), true)}>{copy("cookie_accept", "Accept all cookies")}</button>
      </div>
    </section>
  );
}

function languageDisplayName(code: string | undefined, options?: LanguageOption[]) {
  const normalized = languageCode(code);
  const match = options?.find((option) => languageCode(option.code) === normalized);
  return match ? optionLabel(match) : normalized.toUpperCase();
}

function pronunciationLocale(user: UserProfile) {
  const lang = languageCode(user.interface_language);
  return pronunciationLocales[lang] || pronunciationLocales.en;
}

function cleanPronunciationWord(value: unknown) {
  return cleanAppText(asText(value, ""))
    .replace(/(?:low_confidence|substituted_or_unclear|missing)$/i, "")
    .replace(/[_-]+$/g, "")
    .trim();
}

function localizePronunciationCoachText(value: unknown, user: UserProfile, copy: (key: string, fallback: string) => string) {
  const text = cleanAppText(asText(value, "")).trim();
  if (!text || languageCode(user.interface_language) !== "ru") return text;
  const word = (match: RegExpMatchArray, index: number) => cleanAppText(match[index] || "").replace(/^['"]|['"]$/g, "");
  let match = text.match(/Your pronunciation is understandable/i);
  if (match) return copy("pronunciation_tip_understandable_low_confidence", "Произношение понятно, но оценка уверенности низкая. Говори чуть медленнее и четче.");
  match = text.match(/Focus on clear articulation of the word ['"]([^'"]+)['"]/i);
  if (match) return `${copy("pronunciation_tip_articulate_word", "Четко проговори слово")}: ${word(match, 1)}.`;
  match = text.match(/Ensure your voice volume is consistent/i);
  if (match) return copy("pronunciation_tip_consistent_volume", "Держи ровную громкость на протяжении всей фразы.");
  match = text.match(/Ensure the ['"]([^'"]+)['"] sound is clear and slightly elongated/i);
  if (match) return `${copy("pronunciation_tip_clear_sound", "Сделай звук четким и немного более протяжным")}: ${word(match, 1)}.`;
  match = text.match(/Focus on the stress:\s*(.+)$/i);
  if (match) return `${copy("pronunciation_tip_focus_stress", "Поставь ударение по схеме")}: ${cleanAppText(match[1])}`;
  match = text.match(/Stress is late on ['"]?([^.'"]+)/i);
  if (match) return `${copy("pronunciation_tip_stress_late", "Ударение в слове падает слишком поздно")}: ${word(match, 1)}.`;
  match = text.match(/Make sure to pronounce ['"]([^'"]+)['"] clearly as a long ['"]ai['"] sound/i);
  if (match) return `${copy("pronunciation_tip_long_ai", "Произнеси четко как долгий звук ай")}: ${word(match, 1)}.`;
  match = text.match(/Try to speak at a steady pace/i);
  if (match) return copy("pronunciation_tip_steady_pace", "Говори ровнее и отделяй каждое слово.");
  match = text.match(/Pay attention to the ['"]([^'"]+)['"] sound at the end of ['"]([^'"]+)['"]/i);
  if (match) return `${copy("pronunciation_tip_ending_sound", "Обрати внимание на звук в конце слова")}: ${word(match, 1)} / ${word(match, 2)}.`;
  match = text.match(/Keep the final consonant clear\.?$/i);
  if (match) return copy("pronunciation_tip_final_consonant", "Чётко произноси конечный согласный звук.");
  match = text.match(/Link (.+) smoothly\.?$/i);
  if (match) return `${copy("pronunciation_tip_link_words", "Связывай слова в одну плавную фразу")}: ${cleanAppText(match[1])}.`;
  if (/[a-z]{3,}/i.test(text) && !/[а-яё]/i.test(text)) {
    return copy("pronunciation_tip_general", "Произнеси фразу ещё раз в ровном темпе, чётко проговаривая каждое слово.");
  }
  return text;
}

function pronunciationProblemText(item: PronunciationProblem, user: UserProfile, copy: (key: string, fallback: string) => string) {
  const issue = asText(item.issue, "").trim().toLowerCase();
  const tip = localizePronunciationCoachText(item.tip || "", user, copy);
  const ru = languageCode(user.interface_language) === "ru";
  if (ru && tip.startsWith(copy("pronunciation_tip_general", "Произнеси фразу ещё раз в ровном темпе, чётко проговаривая каждое слово."))) {
    return `${copy("pronunciation_tip_practice_word", "Повтори слово отдельно, затем произнеси его в полной фразе")}: ${cleanPronunciationWord(item.word)}.`;
  }
  if (tip && !/low_confidence|substituted_or_unclear|missing/i.test(tip)) return tip;
  if (issue.includes("missing")) {
    return ru
      ? copy("pronunciation_missing_word", "Слово пропущено или не распознано. Скажи его отдельно, затем повтори всю фразу.")
      : copy("pronunciation_missing_word", "The word was missed or not recognized. Say it alone, then repeat the full phrase.");
  }
  if (issue.includes("substituted") || issue.includes("unclear")) {
    const spoken = cleanPronunciationWord(item.spoken);
    return spoken
      ? (ru
        ? copy("pronunciation_substituted_word", "Ожидалось другое слово. Сравни с услышанным вариантом и повтори медленнее.") + ` ${copy("heard", "Услышано")}: ${spoken}.`
        : copy("pronunciation_substituted_word", "A different word was recognized. Compare it with what was heard and repeat slower.") + ` ${copy("heard", "Heard")}: ${spoken}.`)
      : (ru
        ? copy("pronunciation_unclear_word", "Слово прозвучало неясно. Повтори его с ровным темпом и четким окончанием.")
        : copy("pronunciation_unclear_word", "The word sounded unclear. Repeat it with steady rhythm and a clear ending."));
  }
  if (issue.includes("low") || issue.includes("confidence")) {
    return ru
      ? copy("pronunciation_low_confidence", "Распознавание не уверено в этом слове. Выдели ударение и не проглатывай окончание.")
      : copy("pronunciation_low_confidence", "Recognition was unsure about this word. Stress it clearly and avoid swallowing the ending.");
  }
  return tip || (ru
    ? copy("pronunciation_practice_word", "Потренируй слово отдельно и затем произнеси всю фразу.")
    : copy("pronunciation_practice_word", "Practice the word alone, then say the full phrase."));
}

function pronunciationProblemLabel(item: PronunciationProblem, copy: (key: string, fallback: string) => string) {
  const word = cleanPronunciationWord(item.word) || cleanPronunciationWord(item.spoken) || copy("phrase", "Phrase");
  const confidence = Number(item.confidence);
  return {
    word,
    confidence: Number.isFinite(confidence) && confidence > 0 ? `${Math.round(confidence * 100)}%` : "",
  };
}

function uniquePronunciationProblems(items: PronunciationProblem[]) {
  const seen = new Set<string>();
  const out: PronunciationProblem[] = [];
  for (const item of items) {
    const key = cleanPronunciationWord(item.word || item.spoken).toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= 12) break;
  }
  return out;
}

function compactPronunciationMap(items: PronunciationProblem[], user: UserProfile, copy: (key: string, fallback: string) => string) {
  const seenText = new Set<string>();
  const seenSignals = new Set<string>();
  const compact: PronunciationProblem[] = [];
  for (const item of items) {
    const label = cleanPronunciationWord(item.word || item.spoken);
    if (!label) continue;
    const issue = asText(item.issue, "").toLowerCase();
    const tip = pronunciationProblemText(item, user, copy)
      .replace(/\s+/g, " ")
      .trim();
    const signal = issue.includes("missing")
      ? copy("pronunciation_map_missing", "Пропуск")
      : issue.includes("substituted") || issue.includes("unclear")
        ? copy("pronunciation_map_unclear", "Нечетко")
        : issue.includes("low") || issue.includes("confidence")
          ? copy("pronunciation_map_confidence", "Уверенность")
          : tip || copy("pronunciation_map_focus", "Фокус");
    const normalized = label.toLowerCase();
    if (seenText.has(normalized)) continue;
    const signalKey = signal.toLowerCase();
    if (seenSignals.has(signalKey)) continue;
    seenText.add(normalized);
    seenSignals.add(signalKey);
    compact.push({ ...item, issue: signal, tip: tip && tip !== signal ? tip : "" });
    if (compact.length >= 8) break;
  }
  return compact;
}

function pronunciationFocusItems(items: PronunciationProblem[], copy: (key: string, fallback: string) => string) {
  const focus = uniquePronunciationProblems(items).slice(0, 6).map((item) => {
    const word = cleanPronunciationWord(item.word || item.spoken);
    const lower = word.toLowerCase();
    const target = lower.includes("th")
      ? "th"
      : lower.match(/[rl]/)
        ? "r / l"
        : lower.match(/[vw]/)
          ? "v / w"
          : lower.length > 4
            ? copy("word_ending", "окончание")
            : copy("word_stress", "ударение");
    return { word, target };
  });
  return focus.length ? focus : [{ word: copy("no_voice_data", "Пока нет голосовых данных"), target: copy("start_pronunciation_hint", "запишите фразу выше") }];
}

function pronunciationPracticeFallback(user: UserProfile, copy: (key: string, fallback: string) => string, rotate = false) {
  const phrases = [
    copy("pronunciation_sample_1", "Could you say that a little slower, please?"),
    copy("pronunciation_sample_2", "I would like a quiet room for one night."),
    copy("pronunciation_sample_3", "The reservation is under my name."),
    copy("pronunciation_sample_4", "Can you help me with this sentence?"),
  ];
  const seed = rotate ? Date.now() : tutorStableHash(`${user.learning_language || "en"}:${user.level || "A1"}`);
  return phrases[Math.abs(seed) % phrases.length];
}

function pronunciationFallbackForKey(interfaceLanguage: string | undefined, key: string) {
  const p = pronunciationLocales[languageCode(interfaceLanguage)] || pronunciationLocales.en;
  const map: Record<string, string> = {
    pronunciation: p.title,
    pronunciation_dashboard: p.title,
    pronunciation_dashboard_body: p.body,
    pronunciation_heatmap: p.heatmap,
    weak_words: p.weak,
    score_history: p.history,
    no_voice_data: p.noData,
    start_listening_hint: p.hint,
    latest_score: p.latest,
    try_again: p.repeat,
  };
  return map[key];
}

function roleplayFallbackForKey(interfaceLanguage: string | undefined, key: string) {
  const labels = roleplayUiFallbacks[languageCode(interfaceLanguage)] || roleplayUiFallbacks.en;
  const map: Record<string, string> = {
    roleplay_title: labels.title,
    roleplay_subtitle: labels.subtitle,
    roleplay_result: labels.result,
  };
  return map[key];
}

function roleplayScenarioTitle(scenario: RoleplayScenario, user: UserProfile) {
  const lang = languageCode(user.interface_language);
  const fallbackLang = ["tg", "uz", "tt", "ky", "uk", "kk"].includes(lang) ? "ru" : "en";
  const genericRoleplay = cleanAppText(appCopy(lang, "roleplay", "Roleplay"));
  const copyCandidate = cleanAppText(appCopy(lang, `roleplay_scenario_${scenario.id}`, ""));
  if (copyCandidate && copyCandidate !== `roleplay_scenario_${scenario.id}` && copyCandidate !== genericRoleplay && !hasMojibakeText(copyCandidate)) return copyCandidate;
  const concrete = cleanAppText(concreteRoleplayTitles[lang]?.[scenario.id] || "");
  if (concrete) return concrete;
  const localized = cleanAppText(roleplayTitles[scenario.id]?.[lang] || "");
  const english = cleanAppText(roleplayTitles[scenario.id]?.en || scenario.title);
  if (localized && !hasMojibakeText(localized) && localized !== genericRoleplay) return localized;
  return cleanAppText(roleplayTitles[scenario.id]?.[fallbackLang] || english || scenario.title);
}

function roleplayScenarioDescription(scenario: RoleplayScenario, user: UserProfile) {
  const lang = languageCode(user.interface_language);
  const genericRoleplay = cleanAppText(appCopy(lang, "roleplay", "Roleplay"));
  const specificCopy = cleanAppText(appCopy(lang, `roleplay_scenario_${scenario.id}_description`, ""));
  if (specificCopy && specificCopy !== `roleplay_scenario_${scenario.id}_description` && specificCopy !== genericRoleplay && !hasMojibakeText(specificCopy)) return specificCopy;
  const localized = cleanAppText(roleplayDescriptions[lang]?.[scenario.id] || roleplayGenericDescriptions[lang] || "");
  if (localized && localized !== genericRoleplay && !hasMojibakeText(localized)) return localized;
  const copyCandidate = cleanAppText(appCopy(lang, "roleplay_scenario_description", ""));
  if (copyCandidate && copyCandidate !== "roleplay_scenario_description" && copyCandidate !== genericRoleplay && !hasMojibakeText(copyCandidate)) return copyCandidate;
  return cleanAppText(scenario.description || roleplayDescriptions.en?.[scenario.id] || roleplayGenericDescriptions.en);
}

function leaderboardLanguages(entry: LeaderboardEntry, languages: LanguageOption[], copy: (key: string, fallback: string) => string) {
  const codes = Array.isArray(entry.languages) ? entry.languages.filter(Boolean) : [];
  if (!codes.length) return copy("languages_not_listed", "Languages not listed");
  const names = codes.map((code) => languageDisplayName(code, languages));
  return `${copy("languages", "Languages")}: ${names.join(", ")}`;
}

function buildRoleplayScenarioPrompt(
  scenario: RoleplayScenario,
  user: UserProfile,
  session: SessionData,
  learnerLine = "",
  previous?: { learner: string; character: string },
) {
  const interfaceName = languageDisplayName(user.interface_language || "ru", session.interface_languages);
  const learningName = languageDisplayName(user.learning_language || "en", session.learning_languages);
  const title = roleplayScenarioTitle(scenario, user);
  const description = roleplayScenarioDescription(scenario, user);
  const { goal, learnerRole, aiRole } = scenario;
  return [
    "ROLEPLAY_TOOL_V2",
    `Interface language: ${interfaceName}`,
    `Target learning language: ${learningName}`,
    `CEFR level: ${user.level || "A1"}`,
    `Scenario: ${title}`,
    `Scenario description: ${description}`,
    `Learner role: ${learnerRole}`,
    `AI role: ${aiRole}`,
    `Goal: ${goal}`,
    ...(!previous?.learner && user.learning_language === "en" ? [`Opening line: ${scenario.opening}`] : []),
    ...(previous?.learner && previous.character ? [`Previous exchange (context only): ${JSON.stringify({
      learner: previous.learner.slice(0, 500),
      character: previous.character.slice(0, 800),
    })}`] : []),
    learnerLine ? `Learner line: ${learnerLine}` : "Learner line: <none yet>",
    "",
    "Run this as a roleplay, not as a normal practice chat.",
    `Use ${interfaceName} for setup, task text, and short correction notes.`,
    `Use ${learningName} only for the character dialogue, model phrase, corrected phrase, and the next character line.`,
    learnerLine
      ? "The learner has already answered. Correct only this latest learner line. Check the earlier roleplay turns in the supplied conversation history; do not repeat a correction already given for an earlier line. If this latest line is correct, do not invent or repeat a correction. Then continue the scene with one natural character line/question. Do not show a generic practice prompt."
      : "This is the first turn. Start with a short scene setup, one AI character line in the target language, the learner's task, and one optional example answer. Do not ask a separate 'next question' block before the learner answers.",
    "Do not invent corrections. If you name a problem, quote the exact learner fragment and the exact replacement. If a word or preposition is already present, do not say to add it.",
    "Keep labels learner-friendly. Do not write raw prompt names, system words, or technical wording. Keep it concise.",
  ].join("\n");
}

function AnimatedSelect({
  value,
  options,
  onChange,
  icon,
  label,
  ariaLabel,
  className,
  disabled,
}: {
  value: string;
  options: Array<LanguageOption | { code: string; name?: string; native_name?: string }>;
  onChange: (value: string) => void;
  icon?: ReactNode;
  label?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find((option) => option.code === value) || options[0];

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={rootRef} className={cn("animated-select-v2", open && "is-open", disabled && "is-disabled", className)}>
      {label ? <span className="animated-select-v2__label">{label}</span> : null}
      <button
        type="button"
        aria-label={ariaLabel || label}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        {icon}
        <strong>{selected ? optionLabel(selected) : value}</strong>
        <ChevronDown size={15} />
      </button>
      <div className="animated-select-v2__menu" role="listbox">
        {options.map((option) => (
          <button
            key={option.code}
            type="button"
            role="option"
            aria-selected={option.code === value}
            className={option.code === value ? "is-selected" : ""}
            onClick={() => {
              onChange(option.code);
              setOpen(false);
            }}
          >
            <span>{optionLabel(option)}</span>
            {option.code === value ? <Check size={14} /> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

function TopBar({
  user,
  session,
  theme,
  setTheme,
  brightness,
  setBrightness,
  copy,
  onLogout,
  onLanguageChange,
  onSaveTopic,
  setView,
  busy,
  onBugReport,
  onGuide,
}: {
  user: UserProfile;
  session: SessionData;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  brightness: number;
  setBrightness: (value: number) => void;
  copy: (key: string, fallback: string) => string;
  onLogout: () => void;
  onLanguageChange: (code: string) => Promise<unknown>;
  onSaveTopic: (topic: string) => Promise<boolean>;
  setView: (view: ViewId) => void;
  busy: string | null;
  onBugReport: () => void;
  onGuide: () => void;
}) {
  const interfaceLanguages = session.interface_languages?.length ? session.interface_languages : [{ code: user.interface_language || "ru", native_name: user.interface_language || "ru" }];
  const accountLogin = cleanAppText(session.account?.login) || cleanAppText(user.telegram_account?.name) || copy("learner", "Learner");
  return (
    <header className="v2-topbar">
      <button className="v2-brand-button" type="button" onClick={() => setView("settings")} aria-label={copy("settings", "Settings")}>
        <BrandMark subtitle={accountLogin} />
      </button>
      <div className="v2-topbar__profile">
        <button className="v2-level-button" type="button" onClick={() => setView("awards")} aria-label={copy("awards", "Awards")}>
          <LevelProgress user={user} copy={copy} />
        </button>
      </div>
      <div className="v2-topbar__actions">
        <button className="app-guide-button-v2" type="button" onClick={onGuide} aria-label={copy("app_guide_title", "Quick start guide")}>
          <CircleHelp size={15} />
          <span>{copy("guide", "Guide")}</span>
        </button>
        <button className="v2-report-button" type="button" onClick={onBugReport} aria-label={copy("report_bug", "Сообщить об ошибке")}>
          <Bug size={15} />
          <span>{copy("report_bug", "Сообщить об ошибке")}</span>
        </button>
        <label className="v2-brightness-control" aria-label={copy("brightness", "Brightness")}>
          <Sparkles size={14} />
          <Slider value={[brightness]} min={65} max={125} step={1} onValueChange={(value) => setBrightness(value[0] || 100)} />
        </label>
        <LearningTopicControl user={user} busy={busy === "settings"} onSave={onSaveTopic} />
        <AnimatedSelect
          className="v2-language-select"
          value={user.interface_language || "ru"}
          options={interfaceLanguages}
          icon={<Languages size={15} />}
          ariaLabel={copy("interface_language", "Interface language")}
          disabled={busy === "settings"}
          onChange={(code) => void onLanguageChange(code)}
        />
        <AnimatedThemeToggle theme={theme} onChange={setTheme} />
        <LogoutButton onConfirm={onLogout} disabled={busy === "logout"} label={copy("logout", "Log out")} cancelLabel={copy("cancel", "Cancel")} />
      </div>
    </header>
  );
}

function MobileQuickControls({
  inline,
  user,
  session,
  theme,
  setTheme,
  copy,
  onLogout,
  onLanguageChange,
  onSaveTopic,
  onBugReport,
  onGuide,
  busy,
}: {
  inline: boolean;
  user: UserProfile;
  session: SessionData;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  copy: (key: string, fallback: string) => string;
  onLogout: () => void;
  onLanguageChange: (code: string) => Promise<unknown>;
  onSaveTopic: (topic: string) => Promise<boolean>;
  onBugReport: () => void;
  onGuide: () => void;
  busy: string | null;
}) {
  const interfaceLanguages = session.interface_languages?.length ? session.interface_languages : [{ code: user.interface_language || "ru", native_name: user.interface_language || "ru" }];
  return (
    <div className={cn("mobile-quick-controls-v2", inline && "mobile-quick-controls-v2--inline")} aria-label={copy("mobile_quick_controls", "Mobile quick controls")}>
      <button className="app-guide-button-v2" type="button" onClick={onGuide} aria-label={copy("app_guide_title", "Quick start guide")}>
        <CircleHelp size={17} />
      </button>
      <button className="mobile-report-button-v2" type="button" onClick={onBugReport} aria-label={copy("report_bug", "Сообщить об ошибке")}>
        <Bug size={17} />
      </button>
      <LearningTopicControl user={user} busy={busy === "settings"} onSave={onSaveTopic} iconOnly />
      <AnimatedSelect
        className="mobile-language-select-v2"
        value={user.interface_language || "ru"}
        options={interfaceLanguages}
        icon={<Languages size={16} />}
        ariaLabel={copy("interface_language", "Interface language")}
        disabled={busy === "settings"}
        onChange={(code) => void onLanguageChange(code)}
      />
      <AnimatedThemeToggle className="mobile-theme-toggle-v2" theme={theme} onChange={setTheme} />
      <LogoutButton onConfirm={onLogout} disabled={busy === "logout"} label={copy("logout", "Log out")} cancelLabel={copy("cancel", "Cancel")} iconOnly />
    </div>
  );
}

const learningTopicPresets = roleplayScenarios.filter((scenario) => ["restaurant", "work", "travel", "exam"].includes(scenario.id));

function LearningTopicControl({ user, busy, onSave, iconOnly }: {
  user: UserProfile;
  busy: boolean;
  onSave: (topic: string) => Promise<boolean>;
  iconOnly?: boolean;
}) {
  const locale = normalizeAppLocale(user.interface_language);
  const [title, mixed, custom, save] = learningTopicCopy[locale];
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [failed, setFailed] = useState(false);
  const inputId = useId();
  const current = user.learning_focus?.trim() || "";
  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (next) {
        setDraft(current);
        setFailed(false);
      }
      setOpen(next);
    }}>
      <DialogTrigger asChild>
        <button type="button" className="v2-report-button learning-topic-trigger" aria-label={title} title={current || title}>
          <BookOpen size={16} aria-hidden="true" />
          {!iconOnly && <span>{title}</span>}
        </button>
      </DialogTrigger>
      <DialogContent className="v2-dialog-content learning-topic-dialog" aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"}>
        <form onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setFailed(false);
          if (draft.trim() === current || await onSave(draft.trim())) setOpen(false);
          else setFailed(true);
        }}>
          <DialogBody>
            <DialogTitle>{title}</DialogTitle>
            <div className="learning-topic-options">
              <button type="button" aria-pressed={!draft.trim()} onClick={() => setDraft("")}>{mixed}</button>
              {learningTopicPresets.map((scenario) => {
                const label = roleplayScenarioTitle(scenario, user);
                return <button key={scenario.id} type="button" aria-pressed={draft.trim() === label} onClick={() => setDraft(label)}>{label}</button>;
              })}
            </div>
            <label htmlFor={inputId}>{custom}</label>
            <input id={inputId} value={draft} onChange={(event) => setDraft(event.target.value)} dir="auto" />
            {failed && <p role="alert">{appCopy(locale, "request_failed", "Request failed")}</p>}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild><Button type="button" variant="outline">{appCopy(locale, "cancel", "Cancel")}</Button></DialogClose>
            <Button type="submit" disabled={busy}>{save}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LevelProgress({ user, copy }: { user: UserProfile; copy: (key: string, fallback: string) => string }) {
  const current = Number(user.xp_current ?? user.xp ?? 0);
  const needed = Number(user.xp_needed || 100);
  const pct = percent(current, needed);
  const currentAward = awardLevel(user);
  return (
    <div className="v2-level-progress">
      <span className="v2-current-award" title={`${copy("current_award", "Current award")} ${currentAward}`}>
        <img src={awardFile(currentAward)} alt="" />
      </span>
      <div>
        <strong>{user.level || "A1"} - LVL {user.xp_level || 1}</strong>
        <span>{user.xp_title || copy("current_award", "Current award")}</span>
      </div>
      <i aria-label={`${copy("progress", "Progress")} ${pct}%`}><b style={{ width: `${pct}%` }} /></i>
      <small>{formatLimit(current, needed)}</small>
    </div>
  );
}

function ContextHeader({
  item,
  details,
  busy,
  onPrimary,
}: {
  item: NavItem;
  details: { kicker: string; title: string; subtitle: string; action?: string };
  busy: string | null;
  onPrimary: () => void;
}) {
  const Icon = item.icon;
  return (
    <section className="context-header">
      <div className="context-header__icon"><Icon size={24} /></div>
      <div>
        <span className="eyebrow">{details.kicker}</span>
        <h1>{details.title}</h1>
        <p>{details.subtitle}</p>
      </div>
      {details.action ? (
        <Button className="context-header__action" onClick={onPrimary} disabled={Boolean(busy)}>
          {busy ? <Spinner size="small" className="button-spinner-v2" /> : <Play size={18} />}
          {details.action}
        </Button>
      ) : null}
    </section>
  );
}

function StatusBanner({ kind, text, onClose }: { kind: StatusKind; text: string; onClose: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 3000);
    return () => window.clearTimeout(timer);
  }, [onClose, text]);

  return (
    <div className={cn("v2-status", `v2-status--${kind}`)}>
      <span>{kind === "ok" ? <Check size={16} /> : kind === "error" ? <Search size={16} /> : <Sparkles size={16} />}</span>
      <p>{text}</p>
      <button type="button" onClick={onClose} aria-label="Close"><X size={14} /></button>
    </div>
  );
}

function PaymentNoticeDialog({
  notice,
  copy,
  onClose,
}: {
  notice: PaymentNotice;
  copy: (key: string, fallback: string) => string;
  onClose: () => void;
}) {
  const success = notice.kind === "success";
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={cn("v2-dialog-content payment-notice-dialog-v2", success ? "is-success" : "is-warning")}>
        <DialogBody className="payment-notice-dialog-v2__body">
          {success ? <CheckCircle className="payment-notice-dialog-v2__icon" /> : <AlertCircle className="payment-notice-dialog-v2__icon" />}
          <DialogTitle className="payment-notice-dialog-v2__title">{notice.title}</DialogTitle>
          <DialogDescription className="payment-notice-dialog-v2__description">{notice.description}</DialogDescription>
          {success ? (
            <div className="payment-notice-dialog-v2__summary">
              <p><span>{copy("plan", "Plan")}</span><strong>{notice.planTitle || copy("premium", "Premium")}</strong></p>
              <p><span>{copy("period", "Period")}</span><strong>{notice.period || copy("premium", "Premium")}</strong></p>
              {notice.amount ? <p><span>{copy("amount", "Amount")}</span><strong>{notice.amount}</strong></p> : null}
              {notice.premiumUntil ? <p><span>{copy("premium_until", "Premium until")}</span><strong>{notice.premiumUntil}</strong></p> : null}
            </div>
          ) : null}
        </DialogBody>
        <DialogFooter className="payment-notice-dialog-v2__footer">
          <DialogClose asChild>
            <Button className="w-full" onClick={onClose}>{success ? copy("continue", "Continue") : copy("ok", "OK")}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BugReportDialog({
  activeView,
  copy,
  busy,
  onClose,
  onSubmit,
}: {
  activeView: ViewId;
  copy: (key: string, fallback: string) => string;
  busy: string | null;
  onClose: () => void;
  onSubmit: (form: FormData) => Promise<void>;
}) {
  const [message, setMessage] = useState("");
  const [screenshots, setScreenshots] = useState<File[]>([]);
  const canSend = message.trim().length >= 8 || screenshots.length > 0;
  const screenshotKey = (file: File) => `${file.name || "clipboard"}:${file.type || "application/octet-stream"}:${file.size}`;
  const addScreenshotFiles = (files: File[]) => {
    const imageFiles = files.filter((file) => file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|svg|heic|heif)$/i.test(file.name));
    if (!imageFiles.length) return;
    setScreenshots((current) => {
      const seen = new Set(current.map(screenshotKey));
      const next = [...current];
      for (const file of imageFiles) {
        const key = screenshotKey(file);
        if (seen.has(key)) continue;
        seen.add(key);
        next.push(file);
      }
      return next.slice(0, 5);
    });
  };
  const addClipboardScreenshots = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData.files || []);
    const itemFiles = Array.from(event.clipboardData.items || [])
      .filter((item) => item.kind === "file")
      .map((item) => item.getAsFile())
      .filter((file): file is File => Boolean(file));
    addScreenshotFiles([...files, ...itemFiles]);
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSend) return;
    const form = new FormData();
    form.set("message", message.trim() || copy("bug_report_image_only", "Скриншот или изображение без текста."));
    form.set("view", activeView);
    form.set("user_agent", navigator.userAgent);
    screenshots.forEach((file) => form.append("screenshot", file));
    await onSubmit(form);
  };
  const screenshotLabel = screenshots.length
    ? screenshots.length === 1
      ? screenshots[0].name
      : `${screenshots.length} ${copy("screenshots_attached", "скриншота прикреплено")}`
    : copy("attach_screenshot", "Прикрепить скриншот");
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="v2-dialog-content bug-report-dialog-v2">
        <form onSubmit={submit}>
          <DialogBody className="bug-report-dialog-v2__body">
            <Bug className="bug-report-dialog-v2__icon" size={44} />
            <DialogTitle>{copy("report_bug", "Сообщить об ошибке")}</DialogTitle>
            <DialogDescription>
              {copy("report_bug_body", "Опишите, что произошло. Скриншот можно прикрепить сразу, отчет сохранится в файл баг-репортов.")}
            </DialogDescription>
            <label className="bug-report-dialog-v2__field">
              <span>{copy("problem_description", "Описание проблемы")}</span>
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onPaste={addClipboardScreenshots}
                placeholder={copy("problem_description_placeholder", "Опишите Вашу проблему")}
                rows={5}
              />
            </label>
            <label className="bug-report-dialog-v2__upload">
              <FileImage size={18} />
              <span>{screenshotLabel}</span>
              <input
                type="file"
                accept="image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp,.svg,.heic,.heif"
                multiple
                onChange={(event) => addScreenshotFiles(Array.from(event.target.files || []))}
              />
            </label>
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" onClick={onClose}>{copy("bug_report_close", "Закрыть")}</Button>
            </DialogClose>
            <Button type="submit" disabled={!canSend || busy === "bug-report"}>
              {busy === "bug-report" ? <Spinner size="small" className="button-spinner-v2" /> : <Send size={16} />}
              {copy("send_report", "Отправить отчет")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AppGuideDialog({
  copy,
  onClose,
}: {
  copy: (key: string, fallback: string) => string;
  onClose: () => void;
}) {
  const [activeStep, setActiveStep] = useState(0);
  const steps = [
    {
      title: copy("app_guide_step_1_title", "AI Tutor and bot"),
      body: copy("app_guide_step_1_body", "Use the website and Telegram as one learning profile. The AI Tutor runs a guided lesson: story, words, answer checks, writing, listening, pronunciation, dialogue, final word check, and review."),
      details: [
        copy("app_guide_step_1_detail_1", "Start from Today when you want a ready route, or open AI Tutor for a complete lesson."),
        copy("app_guide_step_1_detail_2", "Send text, voice, or a practice photo where the mode supports it; the bot and web app keep the same account progress."),
        copy("app_guide_step_1_detail_3", "Completed lessons stay in history, so you can return to the topic, level, summary, and review."),
      ],
      result: copy("app_guide_step_1_result", "Best first session: Today -> AI Tutor -> one weak-spot repair."),
      icon: Bot,
    },
    {
      title: copy("app_guide_step_2_title", "How plans differ"),
      body: copy("app_guide_step_2_body", "Free keeps the starter learning loop. Premium opens AI Tutor with listening practice, pronunciation scoring, voice review, image tools, and higher daily limits. Platinum is for dense study with the maximum limits."),
      details: [
        copy("app_guide_step_2_detail_1", "Free is enough to test the route and keep a small daily habit."),
        copy("app_guide_step_2_detail_2", "Premium is the normal daily mode when you need guided lessons, voice, listening, and pronunciation feedback."),
        copy("app_guide_step_2_detail_3", "Platinum is useful before travel, work, exams, or any period where you practice heavily every day."),
      ],
      result: copy("app_guide_step_2_result", "Open Premium to compare current prices, payment methods, activation keys, and active status."),
      icon: CircleDollarSign,
    },
    {
      title: copy("app_guide_step_3_title", "Global theme and settings"),
      body: copy("app_guide_step_3_body", "The theme toggle changes the whole web interface: background, menu icons, panels, dialogs, login visuals, and contrast. Brightness adjusts the app surface without changing your learning data."),
      details: [
        copy("app_guide_step_3_detail_1", "Use the sun/moon control in the top bar or mobile quick controls to switch light and dark themes."),
        copy("app_guide_step_3_detail_2", "Settings also control interface language, learning language, level, and global learning focus."),
        copy("app_guide_step_3_detail_3", "Global learning focus guides new lessons and practice topics, so the app stops jumping to random themes."),
      ],
      result: copy("app_guide_step_3_result", "Theme is visual; language, level, and learning focus affect future content."),
      icon: Settings,
    },
    {
      title: copy("app_guide_step_4_title", "How words enter vocabulary"),
      body: copy("app_guide_step_4_body", "A word does not become learned after one click. New words first go to review and spelling practice; they enter the learned vocabulary after enough correct answers, including the 10-correct-answer mastery rule used by the bot."),
      details: [
        copy("app_guide_step_4_detail_1", "Use Learn words for new cards, Review game for choices, and Spelling when you need to type from memory."),
        copy("app_guide_step_4_detail_2", "If a word or translation is wrong, report it from the AI Tutor word report button so the correction reaches the review flow."),
        copy("app_guide_step_4_detail_3", "Mistakes are grouped by grammar, word order, vocabulary, politeness, and spelling, then trained separately."),
      ],
      result: copy("app_guide_step_4_result", "Do not chase a huge list. Repeat fewer words correctly until they become stable."),
      icon: BookOpen,
    },
    {
      title: copy("app_guide_step_5_title", "Notes, audio, and reports"),
      body: copy("app_guide_step_5_body", "After lessons and practice, save useful answers, corrections, and translations to Notes. Audio buttons let you listen to messages and examples again; pronunciation and listening modes compare what you heard or said."),
      details: [
        copy("app_guide_step_5_detail_1", "Save lesson answers to Notes when they are phrases you will actually reuse."),
        copy("app_guide_step_5_detail_2", "Use Listening to hear a phrase first, repeat it, then check the weak words instead of reading the target immediately."),
        copy("app_guide_step_5_detail_3", "Use bug reports for interface issues and word reports for wrong vocabulary, translations, or lesson words."),
      ],
      result: copy("app_guide_step_5_result", "A strong loop is: listen, answer, save the best phrase, report bad data, repeat the weak spot."),
      icon: Volume2,
    },
  ];
  const totalSteps = steps.length;
  const safeStep = Math.min(activeStep, totalSteps - 1);
  const step = steps[safeStep];
  const StepIcon = step.icon;
  const atStart = safeStep === 0;
  const atEnd = safeStep === totalSteps - 1;
  const goBack = () => setActiveStep((current) => Math.max(0, current - 1));
  const goNext = () => {
    if (atEnd) {
      onClose();
      return;
    }
    setActiveStep((current) => Math.min(totalSteps - 1, current + 1));
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="v2-dialog-content app-guide-dialog-v2">
        <DialogBody className="app-guide-dialog-v2__body">
          <div className="app-guide-dialog-v2__head">
            <CircleHelp className="app-guide-dialog-v2__icon" size={42} />
            <span className="app-guide-page-v2" aria-live="polite">
              {copy("app_guide_page_label", "Page")} {safeStep + 1}/{totalSteps}
            </span>
          </div>
          <DialogTitle className="app-visually-hidden-v2">{copy("app_guide_title", "Quick start guide")}</DialogTitle>
          <DialogDescription className="app-visually-hidden-v2">{copy("app_guide_body", "Five pages for the main app flows: lessons, plans, theme, vocabulary, notes, audio, and reports.")}</DialogDescription>
          <div className="app-guide-steps-v2">
            <article className="app-guide-step-v2" key={step.title}>
              <strong>{safeStep + 1}</strong>
              <span><b><StepIcon size={18} />{step.title}</b><small>{step.body}</small></span>
              <ul className="app-guide-points-v2">
                {step.details.map((detail) => (
                  <li key={detail}><CheckCircle size={15} /><span>{detail}</span></li>
                ))}
              </ul>
              <p className="app-guide-result-v2"><Target size={15} />{step.result}</p>
            </article>
            <div className="app-guide-dots-v2" aria-label={copy("app_guide_title", "Quick start guide")}>
              {steps.map((item, index) => (
                <button
                  type="button"
                  key={item.title}
                  className={cn("app-guide-dot-v2", index === safeStep && "is-active")}
                  aria-current={index === safeStep ? "step" : undefined}
                  aria-label={`${copy("app_guide_page_label", "Page")} ${index + 1}`}
                  onClick={() => setActiveStep(index)}
                />
              ))}
            </div>
          </div>
        </DialogBody>
        <DialogFooter className="app-guide-footer-v2">
          <Button className="app-guide-close-v2" type="button" variant="ghost" onClick={onClose}>
            <X size={16} />
            {copy("bug_report_close", "Close")}
          </Button>
          <div className="app-guide-footer-v2__pages">
            <Button className="app-guide-back-v2" type="button" variant="outline" onClick={goBack} disabled={atStart}>
              <ChevronLeft size={16} />
              {copy("back", "Back")}
            </Button>
            <Button className="app-guide-next-v2" type="button" onClick={goNext}>
              {atEnd ? <Check size={16} /> : <ChevronRight size={16} />}
              {atEnd ? copy("done", "Done.") : copy("next", "Next")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OnboardingDialog({
  open,
  session,
  user,
  copy,
  onComplete,
  onSkip,
}: {
  open: boolean;
  session: SessionData;
  user: UserProfile;
  copy: (key: string, fallback: string) => string;
  onComplete: (payload: { goal: string; level: string; learning_language: string; format: string }) => Promise<void>;
  onSkip: () => void;
}) {
  const languages = session.learning_languages?.length
    ? session.learning_languages
    : [
        { code: "en", native_name: "English" },
        { code: "es", native_name: "EspaГ±ol" },
        { code: "de", native_name: "Deutsch" },
        { code: "fr", native_name: "FranГ§ais" },
      ];
  const goals = [
    { id: "speaking", label: copy("onboarding_goal_speaking", "Свободно говорить"), icon: MessageCircle },
    { id: "travel", label: copy("onboarding_goal_travel", "Путешествия"), icon: Sparkles },
    { id: "work", label: copy("onboarding_goal_work", "Работа"), icon: Users },
    { id: "exam", label: copy("onboarding_goal_exam", "Экзамен"), icon: Trophy },
  ];
  const formats = [
    { id: "voice", label: copy("onboarding_format_voice", "Голосовая практика") },
    { id: "daily", label: copy("onboarding_format_daily", "10 минут каждый день") },
    { id: "words", label: copy("onboarding_format_words", "Слова + повторение") },
    { id: "roleplay", label: copy("onboarding_format_roleplay", "AI roleplay") },
  ];
  const [goal, setGoal] = useState("speaking");
  const [level, setLevel] = useState(user.level || "A1");
  const [learningLanguage, setLearningLanguage] = useState(user.learning_language || languages[0]?.code || "en");
  const [format, setFormat] = useState("daily");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLevel(user.level || "A1");
    setLearningLanguage(user.learning_language || languages[0]?.code || "en");
  }, [open, user.level, user.learning_language]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await onComplete({ goal, level, learning_language: learningLanguage, format });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onSkip()}>
      <DialogContent className="v2-dialog-content onboarding-dialog-v2">
        <form onSubmit={submit}>
          <DialogBody className="onboarding-dialog-v2__body">
            <span className="eyebrow">{copy("onboarding_kicker", "Старт обучения")}</span>
            <DialogTitle className="onboarding-dialog-v2__title">{copy("onboarding_title", "Соберём ваш план на неделю")}</DialogTitle>
            <DialogDescription className="onboarding-dialog-v2__description">
              {copy("onboarding_description", "Выберите цель, уровень, язык и формат занятий. Web сразу покажет главный шаг на сегодня.")}
            </DialogDescription>

            <div className="onboarding-dialog-v2__section">
              <strong>{copy("learning_goal", "Цель")}</strong>
              <div className="onboarding-choice-grid-v2">
                {goals.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button key={item.id} type="button" className={goal === item.id ? "is-selected" : ""} onClick={() => setGoal(item.id)}>
                      <Icon size={17} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="onboarding-dialog-v2__fields">
              <label>
                <span>{copy("level", "Уровень")}</span>
                <select value={level} onChange={(event) => setLevel(event.target.value)}>
                  {["A1", "A2", "B1", "B2", "C1", "C2"].map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <label>
                <span>{copy("learning_language", "Язык обучения")}</span>
                <select value={learningLanguage} onChange={(event) => setLearningLanguage(event.target.value)}>
                  {languages.map((item) => <option key={item.code} value={item.code}>{cleanAppText(item.native_name || item.code)}</option>)}
                </select>
              </label>
            </div>

            <div className="onboarding-dialog-v2__section">
              <strong>{copy("training_format", "Формат")}</strong>
              <div className="onboarding-format-grid-v2">
                {formats.map((item) => (
                  <button key={item.id} type="button" className={format === item.id ? "is-selected" : ""} onClick={() => setFormat(item.id)}>
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </DialogBody>
          <DialogFooter className="onboarding-dialog-v2__footer">
            <Button type="button" variant="outline" onClick={onSkip}>{copy("later", "Позже")}</Button>
            <Button type="submit" disabled={saving}>{saving ? <Spinner size="small" className="button-spinner-v2" /> : <Check size={16} />}{copy("create_plan", "Создать план")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PaymentModal({
  payment,
  copy,
  busy,
  onClose,
  onPay,
}: {
  payment: PaymentState;
  copy: (key: string, fallback: string) => string;
  busy: string | null;
  onClose: () => void;
  onPay: (method: "card" | "stars", yooKassaMethod?: string) => void;
}) {
  const [selectedMethod, setSelectedMethod] = useState("");
  const plan = payment.plan;
  const info = payment.info || {};
  const invoiceURL = asText(info.invoice_url || info.url || info.confirmation_url || info.bot_url, "");
  const amountLine = paymentAmountLine(info);
  const status = asText(info.status || info.payment_status || "", "");
  const expiresRaw = asText(info.expires_at, "");
  const expiresLabel = (() => {
    if (!expiresRaw) return "";
    const date = new Date(expiresRaw);
    if (Number.isNaN(date.getTime())) return prettyDate(expiresRaw);
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
  })();
  const paymentInstruction = "";
  const isConfirmed = /paid|confirmed|success|succeed|complete/i.test(status);
  const chooseMethod = (key: string, method: "card" | "stars", yooKassaMethod?: string) => {
    setSelectedMethod(key);
    onPay(method, yooKassaMethod);
  };
  const requisites = [
    [copy("status", "Status"), status],
    [copy("amount", "Amount"), amountLine],
    [copy("expires_at", "Expires at"), expiresLabel],
  ].filter(([, value]) => value);
  const methodNote = (() => {
    if (selectedMethod === "stars") {
      return copy("payment_stars_instruction", "Telegram Stars payment opens in Telegram. Finish it in the bot window; Premium will turn on automatically after Telegram confirms the invoice.");
    }
    return "";
  })();
  const yooKassaMethods = [
    { id: "any", label: copy("pay_yookassa_choose", "Choose in YooKassa") },
    { id: "bank_card", label: copy("pay_card", "Bank card") },
    { id: "sbp", label: copy("pay_sbp", "SBP") },
    { id: "yoo_money", label: "ЮMoney" },
  ];
  return (
    <div className="modal-backdrop-v2" role="dialog" aria-modal="true">
      <section className="v2-payment-modal">
        <div className="panel-head">
          <div>
            <span className="eyebrow">{copy("payment_options", "Payment options")}</span>
            <h2>{premiumPlanTitle(plan, copy)}</h2>
          </div>
          <Button className="payment-back-v2" variant="outline" size="sm" onClick={onClose} aria-label={copy("back", "Back")}>
            <ChevronLeft size={18} />
            <span>{copy("back", "Back")}</span>
          </Button>
        </div>
        <p>{premiumPlanBody(plan, copy)}</p>
        <div className="payment-methods-v2">
          {yooKassaMethods.map((method) => (
            <MorphButton
              key={method.id}
              text={method.label}
              icon={<CircleDollarSign size={18} />}
              isLoading={selectedMethod === `yookassa-${method.id}` && !isConfirmed}
              onClick={() => chooseMethod(`yookassa-${method.id}`, "card", method.id)}
              className={cn("payment-method-button-v2", selectedMethod === `yookassa-${method.id}` && "is-selected")}
            />
          ))}
          <MorphButton
            text={copy("pay_stars", "Telegram Stars")}
            icon={<Star size={18} />}
            variant="secondary"
            isLoading={selectedMethod === "stars" && !isConfirmed}
            onClick={() => chooseMethod("stars", "stars")}
            className={cn("payment-method-button-v2", selectedMethod === "stars" && "is-selected")}
          />
        </div>
        {methodNote ? <div className="payment-method-note-v2">{methodNote}</div> : null}
        {requisites.length || invoiceURL ? (
          <div className="payment-invoice-v2">
            <strong>{copy("payment_requisites", "Payment requisites")}</strong>
            {paymentInstruction ? <div className="payment-instruction-v2">{paymentInstruction}</div> : null}
            {requisites.map(([label, value]) => (
              <p key={label}>
                <span>{label}</span>
                <code>{value}</code>
              </p>
            ))}
            <div className="payment-actions-v2">
              {invoiceURL ? <a href={invoiceURL} target="_blank" rel="noreferrer">{copy("open_payment", "Open payment")}</a> : null}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

type ViewRendererProps = {
  activeView: ViewId;
  lessonFeedbackScope?: string;
  lessonTextRetry?: ActiveLessonTextRetry | null;
  lessonReviewGuard?: () => () => boolean;
  user: UserProfile;
  copy: (key: string, fallback: string) => string;
  busy: string | null;
  messages: ChatMessage[];
  activeLessonTaskId: string;
  draft: string;
  setDraft: (value: string) => void;
  voiceFile: File | null;
  imageFile: File | null;
  setVoiceFile: (file: File | null) => void;
  setImageFile: (file: File | null) => void;
  setView: (view: ViewId) => void;
  aiTutorStep: AiTutorStep | null;
  aiTutorSessionId?: string;
  tutorDraftAuthMarker?: string;
  aiTutorFeedback: AiTutorFeedbackState | null;
  aiTutorFeedbackStage: string;
  tutorReview: { error?: string; choice?: string };
  submitAiTutorStep: (stage: string, text: string, choice?: string) => Promise<void>;
  reportAiTutorWord: (input: { stage: string; proposedWord: string; proposedTranslation: string; comment: string }) => Promise<boolean>;
  tutorLoadError: string;
  tutorRestoreState?: TutorRestoreState | null;
  retryTutorRestore?: () => void;
  startTutor: () => Promise<void>;
  restartTutorLesson: (lessonId: string) => Promise<boolean>;
  startLesson: () => Promise<void>;
  submitLesson: () => Promise<void>;
  submitPractice: () => Promise<void>;
  startRoleplayScenario: (scenario: RoleplayScenario) => Promise<void>;
  roleplayEntry?: RoleplayScenario | null;
  consumeRoleplayEntry?: () => void;
  openTravelRoleplay?: () => void;
  submitRoleplayAnswer: (scenario: RoleplayScenario, text: string, voice?: File | null) => Promise<void>;
  roleplayResult: ChatMessage | null;
  startShadowing: () => Promise<void>;
  submitShadowing: () => Promise<void>;
  pronunciationTarget: string;
  setPronunciationTarget: (value: string) => void;
  startPronunciation: () => Promise<void>;
  submitPronunciation: (target: string) => Promise<ApiRecord | null>;
  startWord: () => Promise<void>;
  wordChallenge: WordChallenge | null;
  answerWord: (answerId: string) => Promise<void>;
  reportWord: (input: { wordId: string; proposedWord: string; proposedTranslation: string; comment: string }) => Promise<boolean>;
  wordResult: TrainerResult | null;
  startWordGame: () => Promise<void>;
  answerWordGame: (answerId: string) => Promise<void>;
  wordGameResult: TrainerResult | null;
  spellingChallenge: SpellingChallenge | null;
  startSpelling: () => Promise<void>;
  answerSpelling: (giveUp?: boolean) => Promise<void>;
  spellingResult: TrainerResult | null;
  levelQuestion: LevelQuestion | null;
  startLevel: () => Promise<void>;
  answerLevel: (answer: number) => Promise<void>;
  levelResult: TrainerResult | null;
  vocabulary: VocabularyItem[];
  vocabularyMeta: VocabularyPage;
  loadVocabulary: (page?: number, options?: { navigate?: boolean; requireItems?: boolean }) => Promise<VocabularyItem[]>;
  mistakes: MistakeItem[];
  loadMistakes: (options?: { navigate?: boolean; requireItems?: boolean }) => Promise<MistakeItem[]>;
  mistakePractice: MistakeItem | null;
  mistakePracticeIndex: number | null;
  mistakeAnswer: string;
  setMistakeAnswer: (value: string) => void;
  startMistakePractice: (selection?: number | string) => Promise<void>;
  submitMistakeAnswer: () => Promise<void>;
  cancelMistakePractice: () => void;
  mistakeResult: TrainerResult | null;
  mistakeTransfer?: { task: MistakeTransferTask; reviewId?: string; savedAnswer?: string } | null;
  dismissMistakeTransfer?: () => void;
  saveMistakeTransferAnswer?: (reviewId: string | undefined, answer: string) => void;
  openMistakeTransferPremium?: () => void;
  deleteMistake: (index: number) => Promise<void>;
  clearMistakes: () => Promise<void>;
  shadowingTarget: string;
  leaderboard: LeaderboardEntry[];
  leaderboardMeta: LeaderboardMeta;
  leaderboardLanguage: string;
  setLeaderboardLanguage: (language: string) => void;
  loadLeaderboard: (language?: string, options?: { navigate?: boolean }) => Promise<void>;
  premiumPlans: PremiumPlan[];
  loadPremiumPlans: () => Promise<void>;
  paymentHistory: PaymentHistoryItem[];
  setPayment: (payment: PaymentState | null) => void;
  saveSettings: (payload: ApiRecord) => Promise<unknown>;
  changePassword: (payload: { current_password: string; new_password: string; new_password_confirm: string }) => Promise<void>;
  startTelegramCode: (body?: ApiRecord) => Promise<TelegramCodeRequest | null>;
  verifyTelegramCode: (token: string, code: string) => Promise<boolean>;
  session: SessionData;
  activationKey: string;
  setActivationKey: (value: string) => void;
  activateKey: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;
  toolSourceLanguage: string;
  setToolSourceLanguage: (value: string) => void;
  toolTargetLanguage: string;
  setToolTargetLanguage: (value: string) => void;
  toolVoiceFile: File | null;
  setToolVoiceFile: (file: File | null) => void;
  toolImageFile: File | null;
  setToolImageFile: (file: File | null) => void;
  toolResult: TranslatorResult | null;
  submitTool: () => Promise<void>;
  selectedAwardLevel: number | null;
  setSelectedAwardLevel: (level: number | null) => void;
  phrasebook: PhrasebookItem[];
  isPhraseSaved: (phrase: string) => boolean;
  savePhrase: (phrase: string, source: PhrasebookSource, details?: ApiRecord) => void;
  removePhrase: (id: string) => void;
  habitLog: Record<string, HabitDay>;
  dailyBonus: DailyBonusNotice | null;
  claimDailyBonus: () => Promise<void>;
  openBugReport: () => void;
  openGuide: () => void;
  openOnboarding: () => void;
};

export function ProductPreview() {
  const params = new URLSearchParams(location.search);
  const language = params.get("lang") === "en" ? "en" : "ru";
  const initialView = params.get("view");
  const [view, setView] = useState<ViewId>(() => initialView === "home" || initialView === "lesson" || initialView === "mistakes" || initialView === "phrasebook" || initialView === "pronunciation" || initialView === "tools" ? initialView : "tutor");
  const platform = usePlatform();
  const russian = language === "ru";
  const copy = (key: string, fallback: string) => appCopy(language, key, fallback);
  const user: UserProfile = { interface_language: language, learning_language: "en", level: "A1", premium: true, lesson_limit: 5, lessons_today: 2, practice_limit: 10, practice_today: 3, voice_limit: 5, voice_today: 1, xp: 80, xp_current: 80, xp_needed: 120 };
  const session: SessionData = { authenticated: false, user, learning_languages: [{ code: "en", name: "English" }, { code: "ru", name: "Русский" }] };
  const topic = russian ? "Заселение в отель" : "Hotel check-in";
  const task = russian ? "Сообщите на ресепшене, что у вас забронирован номер." : "Tell the receptionist you have a reservation.";
  const correction = "I have a reservation.";
  const explanation = russian ? "Перед reservation в единственном числе нужен артикль a." : "Use a before the singular countable noun reservation.";
  const [draft, setDraft] = useState("");
  const [toolMode, setToolMode] = useState<ToolMode>("image");
  const [toolSourceLanguage, setToolSourceLanguage] = useState("en");
  const [toolTargetLanguage, setToolTargetLanguage] = useState(russian ? "ru" : "en");
  const [pronunciationTarget, setPronunciationTarget] = useState("Could I check in now?");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [answered, setAnswered] = useState(false);
  const lessonMessage = useMemo(() => panelMessage(task, "default", topic, { task_id: "demo", topic }, "lesson"), [task, topic]);
  const [mistakes, setMistakes] = useState<MistakeItem[]>([{ index: 0, word: "I have reservation.", correction, explanation }]);
  const [mistakePractice, setMistakePractice] = useState<MistakeItem | null>(null);
  const [mistakeAnswer, setMistakeAnswer] = useState("");
  const [phrasebook, setPhrasebook] = useState<PhrasebookItem[]>([{ id: "demo-phrase", phrase: "Could you hold my luggage?", translation: russian ? "Не могли бы вы оставить у себя мой багаж?" : "Ask the hotel to store your bags.", language: "en", source: "lesson" }]);
  const [tutorStage, setTutorStage] = useState("question_1");
  const [tutorFeedback, setTutorFeedback] = useState<AiTutorFeedbackState | null>(null);
  const tutorLesson: AiTutorStep["lesson"] = { title: topic, theme: topic, level: "A1", story: { text_target: "Mia arrives at a hotel. She has a reservation." }, words: [{ id: "reservation", target: "reservation", interface_translation: russian ? "бронь" : "a booking" }] };
  const aiTutorStep: AiTutorStep = tutorStage === "complete"
    ? { stage: "complete", kind: "complete", lesson: tutorLesson }
    : { stage: "question_1", kind: "choice", lesson: tutorLesson, instruction: task, question: { question_target: "What does Mia say?" }, options: [{ id: "a", text: "I have reservation." }, { id: "b", text: correction }] };
  const noAction = () => undefined;
  const noRequest = async () => undefined;
  const loadMistakes = async () => { setView("mistakes"); return mistakes; };
  const savePhrase: ViewRendererProps["savePhrase"] = (phrase, source, details) => {
    setPhrasebook((current) => current.some((item) => item.phrase === phrase) ? current : [...current, { id: phrase, phrase, source, note: asText(details?.note, ""), language: "en" }]);
  };
  const isPhraseSaved = (phrase: string) => phrasebook.some((item) => item.phrase === phrase);
  const common = { user, copy, busy: null, setView, savePhrase, isPhraseSaved, loadMistakes };
  const startLesson = async () => { setAnswered(false); setMessages([]); setDraft(""); setView("lesson"); };
  const startTutor = async () => { setTutorStage("question_1"); setTutorFeedback(null); setView("tutor"); };
  const sources = { voiceFile: null, imageFile: null, setVoiceFile: noAction, setImageFile: noAction };
  const trainingMessages = [...messages, lessonMessage];
  const submitToolExample = async () => {
    const sample = russian ? "Завтрак до 10:30." : "Breakfast until 10:30.";
    setMessages([panelMessage(sample, "success", copy("translation", "Translation"), undefined, `tools:${toolMode}`)]);
  };

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.theme = "dark";
  }, [language]);

  let screen: React.ReactNode;
  if (view === "home") {
    screen = <HomeView {...common} startLesson={startLesson} startWord={startLesson} startShadowing={async () => setView("pronunciation")} loadVocabulary={async () => { setView("phrasebook"); return []; }} loadPremiumPlans={noRequest} habitLog={{}} dailyBonus={null} claimDailyBonus={noRequest} openOnboarding={noAction} activeLessonTaskId="demo" aiTutorStep={null} messages={trainingMessages} />;
  } else if (view === "mistakes") {
    screen = <MistakesView {...common} mistakes={mistakes} mistakePractice={mistakePractice} mistakePracticeIndex={mistakePractice?.index ?? null} mistakeAnswer={mistakeAnswer} setMistakeAnswer={setMistakeAnswer} mistakeResult={null} startMistakePractice={async (index) => { setMistakeAnswer(""); setMistakePractice(mistakes.find((item) => item.index === index) || mistakes[0] || null); }} submitMistakeAnswer={async () => { if (mistakeAnswer.trim()) setMistakePractice(null); }} cancelMistakePractice={() => setMistakePractice(null)} deleteMistake={async (index) => setMistakes((items) => items.filter((item) => item.index !== index))} clearMistakes={async () => setMistakes([])} />;
  } else if (view === "phrasebook") {
    screen = <PhrasebookView {...common} phrasebook={phrasebook} removePhrase={(id) => setPhrasebook((items) => items.filter((item) => item.id !== id))} />;
  } else if (view === "pronunciation") {
    screen = <PronunciationDashboardView {...common} {...sources} fixtureMode session={session} mistakes={mistakes} messages={[]} shadowingTarget={pronunciationTarget} pronunciationTarget={pronunciationTarget} startPronunciation={async () => setPronunciationTarget((current) => current === "Could I check in now?" ? "Could you hold my luggage?" : "Could I check in now?")} submitPronunciation={async (expected) => ({ pronunciation: { expected, spoken: expected, score: 86, feedback: russian ? "Демонстрационный результат проверки." : "Sample pronunciation result." } })} />;
  } else if (view === "tools") {
    screen = <><Button type="button" variant="outline" onClick={() => void submitToolExample()}>{russian ? "Показать пример перевода" : "Show a sample translation"}</Button><ToolsView {...common} draft={draft} setDraft={setDraft} session={session} toolMode={toolMode} setToolMode={setToolMode} toolSourceLanguage={toolSourceLanguage} setToolSourceLanguage={setToolSourceLanguage} toolTargetLanguage={toolTargetLanguage} setToolTargetLanguage={setToolTargetLanguage} toolVoiceFile={null} setToolVoiceFile={noAction} toolImageFile={null} setToolImageFile={noAction} submitTool={submitToolExample} messages={messages} /></>;
  } else if (view === "lesson") {
    screen = <ChatWorkView {...common} {...sources} mode="lesson" activeLessonTaskId={answered ? "" : "demo"} draft={draft} setDraft={setDraft} messages={trainingMessages} startLesson={startLesson} submitPractice={noRequest} startShadowing={noRequest} submitShadowing={noRequest} shadowingTarget="" submitLesson={async () => {
      if (!draft.trim()) return;
      setMessages([panelMessage(explanation, "success", copy("lesson_feedback", "Lesson feedback"), { task_id: "demo", correction }, "lesson"), userMessage(draft, copy("you", "You"), "lesson")]);
      setAnswered(true);
      setDraft("");
    }} />;
  } else {
    screen = <TutorView {...common} fixtureMode session={session} aiTutorStep={aiTutorStep} aiTutorFeedback={tutorFeedback} aiTutorFeedbackStage={tutorStage} tutorReview={{}} tutorLoadError="" startTutor={startTutor} restartTutorLesson={async () => { await startTutor(); return true; }} reportAiTutorWord={async () => false} submitAiTutorStep={async (_stage, _text, choice) => {
      if (choice === "b") { setTutorFeedback(null); setTutorStage("complete"); }
      else setTutorFeedback({ ok: false, message: explanation });
    }} />;
  }

  return (
    <div className={cn("v2-shell v2-shell--learning", `v2-shell--${platform}`, "product-preview-shell")} data-platform={platform}>
      <main className={cn("context-display", `context-display--${view}`)} data-view={view}>{screen}</main>
    </div>
  );
}

function ViewRenderer(props: ViewRendererProps) {
  if (props.activeView === "home") return <HomeView {...props} />;
  if (props.activeView === "tutor") return <TutorView {...props} />;
  if (props.activeView === "lesson") return <ChatWorkView mode="lesson" {...props} />;
  if (props.activeView === "practice") {
    const owner = props.session.account?.login || props.user.telegram_account?.id;
    const cardKey = owner ? `neriva-text-cards:${owner}:${props.user.learning_language}:${props.user.interface_language}` : "";
    return <ChatWorkView mode="practice" {...props} cardKey={cardKey} />;
  }
  if (props.activeView === "roleplay") return <RoleplayView {...props} />;
  if (props.activeView === "shadowing") return <ChatWorkView mode="shadowing" {...props} />;
  if (props.activeView === "pronunciation") return <PronunciationDashboardView {...props} />;
  if (props.activeView === "tools") return <ToolsView {...props} />;
  if (props.activeView === "words") return <ChoiceTrainer mode="words" {...props} />;
  if (props.activeView === "word-game") return <ChoiceTrainer mode="word-game" {...props} />;
  if (props.activeView === "games") return <LearningGames key={`${props.user.telegram_account?.id || props.session.account?.login}:${props.user.learning_language}:${props.user.interface_language}`} russian={languageCode(props.user.interface_language) === "ru"} learningLanguage={props.user.learning_language} openVocabulary={() => props.setView("vocabulary")} />;
  if (props.activeView === "spelling") return <SpellingView {...props} />;
  if (props.activeView === "level") return <LevelView {...props} />;
  if (props.activeView === "vocabulary") return <VocabularyView {...props} />;
  if (props.activeView === "phrasebook") return <PhrasebookView {...props} />;
  if (props.activeView === "offline") return <OfflineDecksView key={props.session.account?.login || props.user.telegram_account?.id} {...props} />;
  if (props.activeView === "mistakes") return <MistakesView {...props} />;
  if (props.activeView === "leaderboard") return <LeaderboardView {...props} />;
  if (props.activeView === "premium") return <PremiumView {...props} />;
  if (props.activeView === "settings") return <SettingsView {...props} />;
  if (props.activeView === "dashboard" || props.activeView === "progress") return <TeacherDashboardView {...props} />;
  return <MetricsView {...props} />;
}

function tutorStageLabel(stage: string, copy: ViewRendererProps["copy"]) {
  if (stage === "story_intro") return copy("tutor_step_story", "Story");
  if (stage === "retell") return copy("tutor_step_retell", "Retell");
  if (/^question_\d+$/.test(stage)) return `${copy("tutor_choice_progress", "Question")} ${stage.replace("question_", "")}`;
  if (isTutorWordLearnStage(stage)) return `${copy("tutor_step_words", "New words")} ${stage.replace("word_learn_", "")}`;
  if (isTutorWordRecallStage(stage)) return `${copy("tutor_final_check_progress", "Word check")} ${stage.replace("word_recall_", "")}`;
  if (stage === "production") return copy("tutor_step_writing", "Writing");
  if (stage === "lesson_feedback") return copy("tutor_step_assessment", "Tutor assessment");
  if (stage === "review_schedule") return copy("tutor_step_review", "Memory review");
  if (stage === "complete") return copy("tutor_lesson_complete", "Lesson complete");
  return copy("ai_tutor", "AI Tutor");
}

const tutorLessonPhases = [
  { start: "story_intro", ru: "Контекст", en: "Context" },
  { start: "retell", ru: "Понимание", en: "Comprehension" },
  { start: "word_learn_1", ru: "Слова и примеры", en: "Words and examples" },
  { start: "word_recall_1", ru: "Вспоминаем слова", en: "Recall" },
  { start: "production", ru: "Применение и итог", en: "Apply and review" },
];

function TutorView({ fixtureMode = false, user, session, aiTutorStep, aiTutorSessionId, tutorDraftAuthMarker, aiTutorFeedback, aiTutorFeedbackStage, tutorReview, submitAiTutorStep, reportAiTutorWord, tutorLoadError, tutorRestoreState, retryTutorRestore, startTutor, restartTutorLesson, busy, copy, savePhrase, isPhraseSaved, setView, loadMistakes }: Pick<ViewRendererProps, "user" | "session" | "aiTutorStep" | "aiTutorSessionId" | "tutorDraftAuthMarker" | "aiTutorFeedback" | "aiTutorFeedbackStage" | "tutorReview" | "submitAiTutorStep" | "reportAiTutorWord" | "tutorLoadError" | "tutorRestoreState" | "retryTutorRestore" | "startTutor" | "restartTutorLesson" | "busy" | "copy" | "savePhrase" | "isPhraseSaved" | "setView" | "loadMistakes"> & { fixtureMode?: boolean }) {
  const tutorPlatform = usePlatform();
  const russian = languageCode(user.interface_language) === "ru";
  const lessonLabel = (ru: string, en: string) => russian ? ru : en;
  const display = (value: unknown) => cleanAppText(value).trim();
  const tutorPremiumLocked = !user.premium;
  const [tutorDraft, setTutorDraft] = useState("");
  const [savingStoryPhrase, setSavingStoryPhrase] = useState("");
  const [selectedChoice, setSelectedChoice] = useState("");
  const [wordReportOpen, setWordReportOpen] = useState(false);
  const [wordReportWord, setWordReportWord] = useState("");
  const [wordReportTranslation, setWordReportTranslation] = useState("");
  const [wordReportComment, setWordReportComment] = useState("");
  const [wordReportError, setWordReportError] = useState("");
  const [wordReportPending, setWordReportPending] = useState(false);
  const [completedLessonsOpen, setCompletedLessonsOpen] = useState(false);
  const historyWasOpen = useRef(false);
  useLayoutEffect(() => {
    if (!completedLessonsOpen && !historyWasOpen.current) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    const target = completedLessonsOpen
      ? document.querySelector<HTMLElement>(".tutor-history-page h2")
      : document.querySelector<HTMLElement>(".tutor-completed-lessons-button-v2");
    target?.focus({ preventScroll: true });
    historyWasOpen.current = completedLessonsOpen;
  }, [completedLessonsOpen]);
  const [completedLessonPage, setCompletedLessonPage] = useState(0);
  const [completedLessonsVersion, setCompletedLessonsVersion] = useState(0);
  const [remoteCompletedLessons, setRemoteCompletedLessons] = useState<TutorCompletedLessonRecord[]>([]);
  const [completedLessonsLoading, setCompletedLessonsLoading] = useState(false);
  const [completedLessonsError, setCompletedLessonsError] = useState("");
  const [restartingLessonId, setRestartingLessonId] = useState("");
  const [previewStage, setPreviewStage] = useState("");
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [aiTutorStep?.stage, previewStage]);
  const completedRecordedRef = useRef("");
  const [stageHistory, setStageHistory] = useState<Record<string, { text?: string; choice?: string; feedback?: { ok?: boolean; message?: string } }>>({});
  const accountKey = asText(session.account?.login || user.telegram_account?.id || user.created_at || "guest", "guest");
  const completedLessonsKey = `poliglot-tutor-completed-v3:${accountKey}`;
  const draftOwner = notesOwner(session);
  const tutorDraftSession = !fixtureMode && draftOwner && aiTutorSessionId
    ? JSON.stringify([draftOwner, tutorDraftAuthMarker || "", aiTutorSessionId, user.learning_language || ""])
    : "";
  const tutorDraftKey = tutorDraftSession && aiTutorStep?.stage
    ? `${tutorDraftPrefix}${tutorDraftSession}:${aiTutorStep.stage}`
    : "";
  useLayoutEffect(() => setStageHistory({}), [tutorDraftSession]);
  const tutorWaitKey = `poliglot-ai-tutor-wait:${user.telegram_account?.id || user.created_at || "guest"}`;
  const localWaitStartedRef = useRef(Date.now());
  const [tutorElapsedSeconds, setTutorElapsedSeconds] = useState(() => {
    try {
      const startedAt = fixtureMode ? 0 : Number(window.sessionStorage.getItem(tutorWaitKey));
      return startedAt && Date.now() - startedAt <= 5 * 60 * 1000 ? Math.max(0, Math.floor((Date.now() - startedAt) / 1000)) : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    if (aiTutorStep || tutorLoadError || tutorRestoreState) return;
    localWaitStartedRef.current = Date.now();
    const updateElapsed = () => {
      let startedAt = localWaitStartedRef.current;
      try {
        const saved = Number(window.sessionStorage.getItem(tutorWaitKey));
        if (saved && Date.now() - saved <= 5 * 60 * 1000) startedAt = saved;
      } catch {
        // Keep loading usable when session storage is blocked.
      }
      setTutorElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    };
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [aiTutorStep, tutorLoadError, tutorRestoreState, tutorWaitKey]);

  useLayoutEffect(() => {
    try {
      setTutorDraft(tutorDraftKey ? window.sessionStorage.getItem(tutorDraftKey) || "" : "");
    } catch { setTutorDraft(""); }
    setSelectedChoice("");
    setPreviewStage("");
    setWordReportOpen(false);
    setWordReportError("");
  }, [aiTutorStep?.stage, tutorDraftKey]);

  const serverStages = useMemo(() => {
    const stages = [
      "story_intro",
      "retell",
      "question_1",
      "question_2",
      "question_3",
      ...Array.from({ length: 6 }, (_, index) => `word_learn_${index + 1}`),
      ...Array.from({ length: 6 }, (_, index) => `word_recall_${index + 1}`),
      "production",
      "lesson_feedback",
      "review_schedule",
      "complete",
    ];
    return stages;
  }, []);

  const currentStageIndex = Math.max(0, serverStages.indexOf(aiTutorStep?.stage || "story_intro"));
  const currentPhase = tutorLessonPhases.filter((phase) => serverStages.indexOf(phase.start) <= currentStageIndex).length - 1;
  const completedCount = aiTutorStep?.stage === "complete" ? serverStages.length : currentStageIndex;
  const progressPercent = Math.round((completedCount / Math.max(serverStages.length, 1)) * 100);
  const localCompletedLessons = useMemo(
    () => fixtureMode ? [] : readTutorCompletedLessons(completedLessonsKey),
    [completedLessonsKey, completedLessonsVersion, completedLessonsOpen],
  );
  const completedLessons = useMemo(
    () => mergeTutorCompletedLessons(remoteCompletedLessons, localCompletedLessons),
    [remoteCompletedLessons, localCompletedLessons],
  );
  const completedLessonPageSize = 10;
  const completedLessonPageCount = Math.max(1, Math.ceil(completedLessons.length / completedLessonPageSize));
  const safeCompletedLessonPage = Math.min(completedLessonPage, completedLessonPageCount - 1);
  const visibleCompletedLessons = completedLessons.slice(
    safeCompletedLessonPage * completedLessonPageSize,
    safeCompletedLessonPage * completedLessonPageSize + completedLessonPageSize,
  );

  useEffect(() => {
    if (!completedLessonsOpen || fixtureMode) return;
    let cancelled = false;
    setCompletedLessonsLoading(true);
    setCompletedLessonsError("");
    api<AiTutorCompletedLessonsResponse>("/api/ai-tutor/completed")
      .then((payload) => {
        if (cancelled) return;
        const items = (payload.items || [])
          .map(tutorCompletedLessonFromAPI)
          .filter((item): item is TutorCompletedLessonRecord => Boolean(item));
        setRemoteCompletedLessons(items);
      })
      .catch((error) => {
        if (cancelled) return;
        setCompletedLessonsError(localizedAPIError(error, copy));
      })
      .finally(() => {
        if (!cancelled) setCompletedLessonsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [completedLessonsOpen]);

  const stageLabel = (stage: string) => tutorStageLabel(stage, copy);

  const stageInstruction = (stage: string) => {
    if (stage === "story_intro") return copy("tutor_story_instruction", "Read the story, remember the main plot, then continue.");
    if (stage === "retell") return copy("tutor_retell_instruction", "Retell the story in 2-3 target-language sentences.");
    if (/^question_\d+$/.test(stage)) return copy("tutor_question_instruction", "Answer the question before moving on.");
    if (isTutorWordLearnStage(stage)) return copy("tutor_words_instruction", "Study this word and the example, then continue.");
    if (isTutorWordRecallStage(stage)) return copy("tutor_final_check_instruction", "Choose the target-language word.");
    if (stage === "production") return copy("tutor_writing_instruction", "Write 2-3 target-language sentences about the story and use at least 3 lesson words.");
    if (stage === "lesson_feedback") return copy("tutor_final_assessment_instruction", "Choose how this lesson felt.");
    if (stage === "review_schedule") return copy("tutor_review_instruction", "Choose when to review this lesson.");
    if (stage === "complete") return "";
    return "";
  };

  const currentLesson = aiTutorStep?.lesson;
  const previewStep = useMemo(
    () => previewStage && currentLesson ? buildAITutorPreviewStep(previewStage, currentLesson) : null,
    [previewStage, currentLesson],
  );
  const visibleTutorStep = previewStep || aiTutorStep;
  const isPreviewing = Boolean(previewStep);
  const lesson = visibleTutorStep?.lesson || currentLesson;
  const words = lesson?.words || [];
  const options = (visibleTutorStep?.options || [])
    .map((option) => {
      const id = typeof option === "string" ? display(option) : display(option.id || option.text);
      const rawText = typeof option === "string" ? display(option) : display(option.text || option.id);
      const text = localizedTutorOptionText(id, rawText, copy);
      return id && text ? { id, text } : null;
    })
    .filter((option): option is { id: string; text: string } => Boolean(option));
  const feedbackMessage = isPreviewing
    ? display(stageHistory[previewStage]?.feedback?.message)
    : display(aiTutorFeedbackStage === aiTutorStep?.stage ? aiTutorFeedback?.message : "");
  const feedbackOK = isPreviewing
    ? stageHistory[previewStage]?.feedback?.ok !== false
    : aiTutorFeedback?.ok !== false;

  useEffect(() => {
    if (!isPreviewing && aiTutorFeedback?.message && aiTutorFeedbackStage) {
      const stage = aiTutorFeedbackStage;
      const incoming = aiTutorFeedback;
      setStageHistory((prev) => {
        if (prev[stage]?.feedback?.message === incoming.message) return prev;
        return { ...prev, [stage]: { ...prev[stage], feedback: { ok: incoming.ok, message: incoming.message } } };
      });
    }
  }, [isPreviewing, aiTutorFeedback?.message, aiTutorFeedback?.ok, aiTutorFeedbackStage, tutorDraftSession]);
  const parsedFeedback = useMemo(() => parseAITutorFeedbackJSON(aiTutorFeedback?.json), [aiTutorFeedback?.json]);
  const phraseCandidates = useMemo(() => aiTutorPhraseCandidates(parsedFeedback, savePhrase, user.learning_language || ""), [parsedFeedback, savePhrase, user.learning_language]);
  const mistakeCandidates = useMemo(() => aiTutorMistakeCandidates(parsedFeedback, savePhrase, user.learning_language || ""), [parsedFeedback, savePhrase, user.learning_language]);
  const tutorNoteCandidates = useMemo(() => mergeTutorNoteCandidates(phraseCandidates, mistakeCandidates), [phraseCandidates, mistakeCandidates]);
  const tutorActualErrorLines = useMemo(() => aiTutorActualErrorLines(parsedFeedback), [parsedFeedback]);
  const heroTopic = display(currentLesson?.theme || currentLesson?.title || aiTutorStep?.title);
  const heroLevel = display(currentLesson?.level || user.level || "A1");
  const heroGoal = display(currentLesson?.lesson_goal) || copy("tutor_subtitle", "One server-guided AI Tutor lesson with checked answers.");
  const needsText = visibleTutorStep?.kind === "free_text" || ((visibleTutorStep?.kind === "word_recall" || isTutorWordRecallStage(visibleTutorStep?.stage)) && options.length === 0);
  const canContinue = visibleTutorStep?.kind === "story" || visibleTutorStep?.kind === "word_learn" || isTutorWordLearnStage(visibleTutorStep?.stage);
  const isChoiceStage = options.length > 0 && !canContinue;
  const isReviewChoiceStage = Boolean(aiTutorStep && ["rating", "review"].includes(aiTutorStep.kind));
  const isComplete = aiTutorStep?.kind === "complete" || aiTutorStep?.stage === "complete";
  const isVisibleComplete = visibleTutorStep?.kind === "complete" || visibleTutorStep?.stage === "complete";
  const { choice: reviewChoice, error: tutorReviewError } = tutorReview;
  const tutorReviewWords = isComplete ? words.map((word) => display(word.target)).filter(Boolean).slice(0, 3) : [];
  const printableLessonWords: VocabularyItem[] = isVisibleComplete && !isPreviewing
    ? words.flatMap((entry, index) => {
      const word = display(entry.target);
      if (!word) return [];
      return [{
        id: display(entry.id) || `lesson-word-${index}`,
        word,
        translation: display(entry.interface_translation),
        example: display(entry.example_sentence_target),
      }];
    })
    : [];
  const isProduction = visibleTutorStep?.stage === "production";
  const grammar = lesson?.grammar_focus;
  const showGrammar = (visibleTutorStep?.stage === "story_intro" || isProduction) &&
    Boolean(grammar?.short_explanation_interface || grammar?.model_sentence_target);
  const productionWordCount = lesson?.production_task?.required_word_count || 3;
  const defaultReviewChoice = aiTutorStep?.stage === "review_schedule" ? "no_review" : aiTutorStep?.stage === "lesson_feedback" ? "good" : "";
  const productionSentenceCount = countTutorSentences(tutorDraft);
  const textBlocked = needsText && (!tutorDraft.trim() || (isProduction && productionSentenceCount < 2));
  const submitIcon = busy === "tutor" ? <Spinner size="small" className="button-spinner-v2" /> : isChoiceStage && !isReviewChoiceStage ? <Check size={16} /> : needsText ? <Send size={16} /> : <ChevronRight size={16} />;
  const submitLabel = isChoiceStage && !isReviewChoiceStage
    ? copy("tutor_check_answer", "Check answer")
    : needsText
      ? copy("send", "Send")
      : copy("tutor_continue", "Continue");

  useEffect(() => {
    if (fixtureMode || !isComplete || !aiTutorStep) return;
    const completedID = display((aiTutorStep as AiTutorStep).lesson?.title || heroTopic || aiTutorStep.stage);
    const key = `${accountKey}:${completedID}:${heroLevel}`;
    if (completedRecordedRef.current === key) return;
    completedRecordedRef.current = key;
    writeTutorCompletedLesson(completedLessonsKey, {
      id: key,
      title: cleanTutorHistoryLabel(lesson?.title || copy("ai_tutor", "AI Tutor")),
      topic: cleanTutorHistoryLabel(heroTopic, copy("ai_tutor", "AI Tutor")),
      level: heroLevel,
      aiLesson: lesson,
    });
    setCompletedLessonsVersion((version) => version + 1);
  }, [isComplete, aiTutorStep?.stage, accountKey, completedLessonsKey, heroLevel, heroTopic, lesson?.title]);

  const submitCurrentStep = () => {
    if (!aiTutorStep || busy === "tutor") return;
    const stage = aiTutorStep.stage;
    if (canContinue) {
      void submitAiTutorStep(aiTutorStep?.stage || "", "", "continue");
      return;
    }
    if (isChoiceStage) {
      if (!selectedChoice && !isReviewChoiceStage) return;
      const choice = selectedChoice || defaultReviewChoice;
      setStageHistory((prev) => ({ ...prev, [stage]: { ...prev[stage], choice, text: prev[stage]?.text } }));
      void submitAiTutorStep(aiTutorStep?.stage || "", "", choice);
      return;
    }
    if (needsText) {
      if (!tutorDraft.trim()) return;
      if (isProduction && productionSentenceCount < 2) return;
      const text = tutorDraft.trim();
      setStageHistory((prev) => ({ ...prev, [stage]: { ...prev[stage], text, choice: prev[stage]?.choice } }));
      void submitAiTutorStep(aiTutorStep?.stage || "", text, "");
    }
  };

  const openAiTutorWordReport = () => {
    const word = aiTutorStep?.word || visibleTutorStep?.word;
    setWordReportWord(display(word?.target));
    setWordReportTranslation(display(word?.interface_translation));
    setWordReportComment("");
    setWordReportError("");
    setWordReportOpen(true);
  };

  const submitAiTutorWordReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!aiTutorStep || !isTutorWordLearnStage(aiTutorStep.stage)) return;
    const proposedWord = wordReportWord.trim();
    const proposedTranslation = wordReportTranslation.trim();
    if (!proposedWord || !proposedTranslation) {
      setWordReportError(copy("ai_tutor_word_report_required", "Add the corrected word and translation."));
      return;
    }
    setWordReportPending(true);
    setWordReportError("");
    const ok = await reportAiTutorWord({
      stage: aiTutorStep.stage,
      proposedWord,
      proposedTranslation,
      comment: wordReportComment.trim(),
    });
    setWordReportPending(false);
    if (!ok) {
      setWordReportError(copy("request_failed", "Request failed"));
      return;
    }
    setWordReportOpen(false);
    setWordReportWord("");
    setWordReportTranslation("");
    setWordReportComment("");
  };

  const restartCompletedLesson = async (item: TutorCompletedLessonRecord) => {
    const lessonId = display(item.lessonId);
    if (!lessonId || busy === "tutor" || restartingLessonId) {
      if (!lessonId) setCompletedLessonsError(copy("tutor_completed_restart_unavailable", "This saved lesson can only be viewed."));
      return;
    }
    setCompletedLessonsError("");
    setRestartingLessonId(lessonId);
    const ok = await restartTutorLesson(lessonId);
    setRestartingLessonId("");
    if (ok) {
      setStageHistory({});
      setPreviewStage("");
      setCompletedLessonsOpen(false);
    }
  };

  const renderWord = () => {
    const word = visibleTutorStep?.word;
    if (!word) return null;
    const isRecall = visibleTutorStep?.kind === "word_recall" || isTutorWordRecallStage(visibleTutorStep?.stage);
    if (isRecall) {
      const prompt = display(word.interface_translation || visibleTutorStep?.title);
      return prompt ? (
        <div className="tutor-word-check-v2 tutor-word-check-v2--recall">
          <strong>{prompt}</strong>
        </div>
      ) : null;
    }
    const clips = [
      { label: copy("tutor_audio_word", "Word audio"), text: display(word.audio_text_target || word.target), targetLanguage: user.learning_language },
      { label: copy("tutor_audio_example", "Example audio"), text: display(word.example_audio_text_target || word.example_sentence_target), targetLanguage: user.learning_language },
    ].filter((clip) => clip.text);
    return (
      <div className="tutor-word-check-v2">
        <strong>{display(word.target)}</strong>
        {word.interface_translation ? <span>{display(word.interface_translation)}</span> : null}
        {word.example_sentence_target ? <p>{display(word.example_sentence_target)}</p> : null}
        {clips.length ? <AudioActionRow clips={clips} /> : null}
        <PhraseQuickSave
          candidates={aiTutorWordPhraseCandidates(word, savePhrase)}
          savePhrase={savePhrase}
          isPhraseSaved={isPhraseSaved}
          copy={copy}
        />
        {!isPreviewing && isTutorWordLearnStage(aiTutorStep?.stage) ? (
          <Button className="tutor-word-report-action-v2" type="button" variant="outline" size="sm" onClick={openAiTutorWordReport}>
            <Bug size={15} />
            <span>{copy("ai_tutor_word_report_button", "Report mistake")}</span>
          </Button>
        ) : null}
      </div>
    );
  };

  const renderMaterial = () => {
    if (!visibleTutorStep) return null;
    const storyText = display(lesson?.story?.text_target);
    const storyAudioText = display(lesson?.story?.audio_text_target || lesson?.story?.text_target);
    const storyTitle = cleanTutorPrompt(lesson?.story?.title_interface || lesson?.story?.story_title || visibleTutorStep.title);
    const localInstruction = stageInstruction(visibleTutorStep.stage);
    const questionText = cleanTutorPrompt(visibleTutorStep.question?.question_target);
    const serverInstruction = isVisibleComplete ? "" : cleanTutorPrompt(visibleTutorStep.instruction);
    const instruction = isVisibleComplete ? "" : cleanTutorPrompt(serverInstruction || localInstruction);
    const showQuestionText = Boolean(questionText && !sameTutorText(questionText, instruction));
    const cardTitle = visibleTutorStep.kind === "story" && storyTitle ? storyTitle : stageLabel(visibleTutorStep.stage);
    return (
      <article className="tutor-message-v2 is-active">
        <div className="tutor-message-v2__avatar"><Sparkles size={16} /></div>
        <div>
          <strong>{cardTitle}</strong>
          {instruction ? <p>{instruction}</p> : null}
          {visibleTutorStep.kind === "story" && storyText ? (
            <>
              <p className="tutor-task-copy-v2">{storyText}</p>
              {storyAudioText ? <AudioActionRow compact clips={[{ label: copy("tutor_story_audio", "Story audio"), text: storyAudioText, targetLanguage: user.learning_language, showText: false }]} /> : null}
            </>
          ) : null}
          {renderWord()}
          {showQuestionText ? <p className="tutor-task-copy-v2">{questionText}</p> : null}
          {isVisibleComplete ? (
            <div className="tutor-review-summary-v2">
              <span>{copy("tutor_complete_body", "Lesson finished: story, retell, questions, words, writing, assessment, and review.")}</span>
              <span>{copy("ai_tutor_xp_awarded", "+40 XP awarded for this AI Tutor lesson.")}</span>
              {tutorReviewError ? <span><strong>{copy("mistakes", "Mistakes")}</strong> {tutorReviewError}</span> : null}
              {tutorReviewWords.length ? <span><strong>{copy("lesson_review_words", "Words to revisit")}</strong> <span lang={user.learning_language}>{tutorReviewWords.join(" · ")}</span></span> : null}
              {reviewChoice && reviewChoice !== "no_review" ? <span>{copy("tutor_review_scheduled", "Review scheduled")} · {localizedTutorOptionText(reviewChoice, reviewChoice, copy)}</span> : null}
            </div>
          ) : null}
          {options.length ? (
            <div className="tutor-srs" role="group" aria-label={copy("tutor_options", "Options")}>
              {options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={cn(selectedChoice === option.id && "is-selected")}
                  onClick={() => setSelectedChoice(option.id)}
                >
                  {option.text}
                </button>
              ))}
            </div>
          ) : null}
          {words.length && visibleTutorStep.kind === "story" ? (
            <div className="tutor-review-list">
              {words.slice(0, 6).map((word) => {
                const target = display(word.target);
                const translation = display(word.interface_translation);
                const example = display(word.example_sentence_target);
                const phrase = example || target;
                if (!target) return null;
                const saved = isPhraseSaved(phrase);
                return <button key={word.id || target} type="button" disabled={saved || Boolean(savingStoryPhrase)} onClick={async () => {
                  setSavingStoryPhrase(phrase);
                  try {
                    await savePhrase(phrase, "lesson", {
                      translation: example ? display(word.example_translation_interface) : translation,
                      note: example ? [target, translation].filter(Boolean).join(" — ") : "",
                    });
                  } finally {
                    setSavingStoryPhrase("");
                  }
                }}>
                  {saved ? <Check size={13} aria-hidden="true" /> : <Bookmark size={13} aria-hidden="true" />}
                  <span>{target}{translation ? ` — ${translation}` : ""}</span>
                </button>;
              })}
            </div>
          ) : null}
        </div>
      </article>
    );
  };

  return (
    <div className={cn("tutor-workspace", completedLessonsOpen && "tutor-workspace--history")}>
      <section className="v2-panel tutor-hero">
        <div className="tutor-hero__brand" aria-hidden="true">
          <img src="/app/assets/neriva-symbol.png" alt="" />
        </div>
        <div className="tutor-hero__copy">
          <span className="eyebrow">{copy("ai_tutor", "AI Tutor")}</span>
          <h2>{tutorPremiumLocked ? copy("tutor_premium_title", "AI Tutor is included with Premium") : aiTutorStep ? `${heroLevel} · ${heroTopic || copy("tutor_words_title", "Theme vocabulary")}` : copy("tutor_loading", "Preparing a guided lesson")}</h2>
          <p>{tutorPremiumLocked ? copy("tutor_premium_body", "Free keeps basic text practice. Upgrade to Premium to use guided AI Tutor lessons.") : <>{aiTutorStep ? <strong>{lessonLabel("Цель урока", "Lesson goal")}. </strong> : null}{heroGoal}</>}</p>
          <div className="tutor-hero__meta">
            <span>{copy("tutor_duration", "5-10 minutes")}</span>
          </div>
        </div>
        <div className="tutor-hero__actions">
          <Button className="tutor-completed-lessons-button-v2" type="button" variant="outline" onClick={() => { setCompletedLessonPage(0); setCompletedLessonsVersion((version) => version + 1); setCompletedLessonsOpen(true); }}>
            <BookOpen size={17} />
            <span>{copy("tutor_completed_lessons", "Completed lessons")}</span>
          </Button>
          {(!tutorRestoreState || tutorPremiumLocked) && <Button type="button" onClick={() => tutorPremiumLocked ? setView("premium") : void startTutor()} disabled={busy === "tutor"}>
            {busy === "tutor" ? <Spinner size="small" className="button-spinner-v2" /> : tutorPremiumLocked ? <Crown size={18} /> : <Sparkles size={18} />}
            <span>{tutorPremiumLocked ? copy("tutor_premium_cta", "Upgrade to Premium") : copy("tutor_new_lesson", "New tutor lesson")}</span>
          </Button>}
        </div>
      </section>

      {tutorPremiumLocked ? (
        <section className="v2-panel tutor-paywall-v2">
          <div className="tutor-paywall-v2__icon"><Crown size={24} /></div>
          <div>
            <span className="eyebrow">{copy("premium", "Premium")}</span>
            <h2>{copy("tutor_premium_title", "AI Tutor is included with Premium")}</h2>
            <p>{copy("tutor_premium_body", "Free keeps basic text practice. Upgrade to Premium to use guided AI Tutor lessons.")}</p>
          </div>
          <div className="tutor-paywall-v2__features">
            <span><ShieldCheck size={16} />{copy("free_feature_daily", "Daily habit, starter lessons, and basic word training")}</span>
            <span><Sparkles size={16} />{copy("premium_feature_ai_tutor", "AI-guided tutor lessons included")}</span>
            <span><Crown size={16} />{copy("platinum_feature_priority", "Best mode for dense daily study")}</span>
          </div>
          <Button type="button" onClick={() => setView("premium")}>
            <Crown size={18} />
            <span>{copy("tutor_premium_cta", "Upgrade to Premium")}</span>
          </Button>
        </section>
      ) : !aiTutorStep ? (
        <section className={cn("v2-panel tutor-loading-panel", (tutorLoadError || tutorRestoreState === "failed") && "is-error")}>
          {tutorRestoreState === "checking" ? (
            <div role="status">
              <Spinner size="large" show />
              <p>{lessonLabel("Ищем сохранённый урок…", "Looking for a saved lesson…")}</p>
            </div>
          ) : tutorRestoreState === "empty" ? (
            <>
              <BookOpen size={34} aria-hidden="true" />
              <h3>{lessonLabel("Нет активного урока", "No active lesson")}</h3>
              <p>{lessonLabel("Новый урок начнётся, когда вы будете готовы.", "Start a new lesson when you’re ready.")}</p>
              <Button type="button" onClick={() => void startTutor()}>{lessonLabel("Начать урок", "Start lesson")}</Button>
            </>
          ) : tutorRestoreState === "failed" ? (
            <>
              <AlertCircle size={34} aria-hidden="true" />
              <h3 role="status">{lessonLabel("Не удалось восстановить урок", "Could not restore the lesson")}</h3>
              <p>{lessonLabel("Проверьте подключение и повторите попытку. Новый урок не начался.", "Check your connection and try again. No new lesson has started.")}</p>
              <Button type="button" onClick={retryTutorRestore}>{copy("retry", "Retry")}</Button>
            </>
          ) : tutorLoadError ? (
            <>
              <AlertCircle size={34} />
              <h3>{copy("tutor_start_failed", "Could not build the lesson")}</h3>
              <p>{tutorLoadError}</p>
              <Button type="button" onClick={() => void startTutor()} disabled={busy === "tutor"}>
                {busy === "tutor" ? <Spinner size="small" className="button-spinner-v2" /> : <Repeat2 size={16} />}
                {copy("retry", "Retry")}
              </Button>
            </>
          ) : (
            <>
              <Spinner size="large" show />
              <p>{copy("tutor_loading_body", "Your lesson is being prepared. You can start before studying any words.")}</p>
              <p className="tutor-loading-elapsed-v2" role="timer" aria-live="off">
                {copy("tutor_elapsed", "Elapsed")}: {String(Math.floor(tutorElapsedSeconds / 60)).padStart(2, "0")}:{String(tutorElapsedSeconds % 60).padStart(2, "0")}
              </p>
            </>
          )}
        </section>
      ) : (
        <div className="tutor-session-v2">
          <details className="v2-panel tutor-plan-v2" open={tutorPlatform === "desktop"}>
            <summary className="tutor-plan-summary">
              <span>{copy("tutor_flow", "Lesson flow")}</span>
              <strong>{progressPercent}% · {stageLabel(aiTutorStep.stage)}</strong>
              <ChevronDown size={16} />
            </summary>
            <div className="panel-head">
              <span className="eyebrow">{copy("tutor_progress_label", "Progress")}</span>
              <h2>{progressPercent}%</h2>
            </div>
            <div className="tutor-progress-v2" role="progressbar" aria-label={copy("tutor_progress_label", "Progress")} aria-valuenow={progressPercent}><span style={{ width: `${progressPercent}%` }} /></div>
            <details className="tutor-exercise-list">
              <summary>{lessonLabel("Все упражнения", "All exercises")}</summary>
              <div className="tutor-step-list-v2">
              {serverStages.map((stage, index) => (
                <button
                  key={stage}
                  type="button"
                  className={cn("tutor-step-v2", index < currentStageIndex && "is-done", stage === aiTutorStep.stage && "is-active", stage === previewStage && "is-preview")}
                  disabled={index > currentStageIndex}
                  onClick={() => setPreviewStage(index < currentStageIndex ? stage : "")}
                >
                  <span>{index < currentStageIndex ? <Check size={13} /> : index + 1}</span>
                  <strong>{stageLabel(stage)}</strong>
                </button>
              ))}
              </div>
            </details>
          </details>

          <section className="v2-panel tutor-context-v2">
            {currentPhase >= 0 && !isComplete && <div className="today-phase-caption" aria-hidden="true">
              {currentPhase + 1} / {tutorLessonPhases.length} · {russian ? tutorLessonPhases[currentPhase].ru : tutorLessonPhases[currentPhase].en}
            </div>}
            <ol className="tutor-lesson-route tutor-phase-meter" aria-label={lessonLabel("Этапы урока", "Lesson phases")}>
              {tutorLessonPhases.map((phase, index) => {
                const completed = isComplete || index < currentPhase;
                return <li key={phase.start} aria-current={!isComplete && index === currentPhase ? "step" : undefined} className={completed ? "is-done" : undefined}>
                  <span aria-hidden="true">{completed ? <Check size={13} /> : index + 1}</span>
                  {russian ? phase.ru : phase.en}
                </li>;
              })}
            </ol>
            <div className="tutor-context-v2__head">
              <div>
                <span className="eyebrow">{copy("tutor_context_title", "Tutor context")}</span>
                <h2>{stageLabel(visibleTutorStep?.stage || aiTutorStep.stage)}</h2>
              </div>
              {isPreviewing ? (
                <Button type="button" variant="outline" size="sm" onClick={() => setPreviewStage("")}>
                  <ChevronRight size={15} />
                  {copy("tutor_back_to_current", "Back to current step")}
                </Button>
              ) : (
                <span>{completedCount}/{serverStages.length}</span>
              )}
            </div>

            {feedbackMessage ? <p className={cn("tutor-feedback-v2", feedbackOK ? "is-success" : "is-error")}>{feedbackMessage}</p> : null}
            <div className="tutor-transcript-v2" aria-live="polite">
              {renderMaterial()}
            </div>
            {showGrammar && <details key={visibleTutorStep?.stage} className="tutor-lesson-reference">
              <summary>{lessonLabel("Разбор конструкции", "Language focus")}{grammar?.name ? <span>{display(grammar.name)}</span> : null}</summary>
              {grammar?.short_explanation_interface ? <p>{display(grammar.short_explanation_interface)}</p> : null}
              {grammar?.model_sentence_target ? <p className="tutor-lesson-example" lang={user.learning_language}>{display(grammar.model_sentence_target)}</p> : null}
            </details>}
            {isProduction && !isPreviewing && <aside className="tutor-production-checklist" aria-label={lessonLabel("Критерии ответа", "Answer criteria")}>
              <strong>{lessonLabel("Критерии ответа", "Answer criteria")}</strong>
              <ul>
                <li>{lessonLabel("Напишите минимум два полных предложения", "Write at least two complete sentences")} <span>{productionSentenceCount}/2</span></li>
                <li>{lessonLabel("Используйте слова из урока", "Use words from the lesson")} <span>{productionWordCount}+</span></li>
              </ul>
            </aside>}

            {isPreviewing ? (
              <div className="tutor-composer-v2 tutor-composer-v2--preview">
                {(() => {
                  const record = previewStage ? stageHistory[previewStage] : null;
                  const answerText = display(record?.text);
                  const answerChoice = record?.choice;
                  const choiceLabel = answerChoice
                    ? options.find((option) => option.id === answerChoice)?.text || answerChoice
                    : "";
                  const hasAnswer = Boolean(answerText || choiceLabel);
                  return hasAnswer ? (
                    <div className="tutor-preview-answer-v2">
                      <span className="eyebrow">{copy("tutor_your_answer", "Ваш ответ")}</span>
                      {answerText ? <p className="tutor-preview-answer-v2__text">{answerText}</p> : null}
                      {choiceLabel ? <p className="tutor-preview-answer-v2__text">{choiceLabel}</p> : null}
                    </div>
                  ) : null;
                })()}
                <Button type="button" variant="outline" onClick={() => setPreviewStage("")}>
                  <ChevronRight size={16} />
                  <span>{copy("tutor_back_to_current", "Back to current step")}</span>
                </Button>
              </div>
            ) : !isComplete ? (
              <form
                className="tutor-composer-v2"
                onSubmit={(event) => {
                  event.preventDefault();
                  submitCurrentStep();
                }}
              >
                {needsText ? (
                  <div className="composer-textarea-shell-v2">
                    <textarea
                      value={tutorDraft}
                      data-unsaved={Boolean(tutorDraft.trim())}
                      onChange={(event) => {
                        const value = event.target.value;
                        setTutorDraft(value);
                        try { if (tutorDraftKey) window.sessionStorage.setItem(tutorDraftKey, value); } catch { /* Input remains usable without storage. */ }
                      }}
                      placeholder={isProduction ? copy("tutor_production_placeholder", "Write 2-3 complete sentences.") : copy("tutor_answer_field_placeholder", "Enter your answer in this field.")}
                      rows={3}
                    />
                  </div>
                ) : null}
                {isProduction && tutorDraft.trim() && productionSentenceCount < 2 ? (
                  <p className="tutor-feedback-v2 is-error">{copy("tutor_need_two_sentences", "Add at least two complete sentences to continue.")}</p>
                ) : null}
                <Button
                  type="submit"
                  disabled={busy === "tutor" || (isChoiceStage && !isReviewChoiceStage && !selectedChoice) || textBlocked}
                >
                  {submitIcon}
                  <span>{submitLabel}</span>
                </Button>
              </form>
            ) : (
              <div className="tutor-composer-v2">
                <Button type="button" onClick={() => void startTutor()} disabled={busy === "tutor"}>
                  {busy === "tutor" ? <Spinner size="small" className="button-spinner-v2" /> : <Sparkles size={16} />}
                  <span>{copy("tutor_restart", "Start another tutor lesson")}</span>
                </Button>
              </div>
            )}

            {isVisibleComplete && !isPreviewing ? (
              <div className="lesson-result-summary__actions tutor-review-actions">
                {tutorReviewError ? <Button type="button" variant="outline" disabled={busy === "mistakes"} onClick={() => void loadMistakes()}>{copy("mistakes", "Mistakes")}</Button> : null}
                <Button type="button" variant="outline" onClick={() => setView("word-game")}>{copy("word_game", "Review")}</Button>
              </div>
            ) : null}

            {printableLessonWords.length > 0 && <WordCardPrint items={printableLessonWords} russian={languageCode(user.interface_language) === "ru"} />}
            {tutorNoteCandidates.length ? <TutorNoteStrip candidates={tutorNoteCandidates} savePhrase={savePhrase} isPhraseSaved={isPhraseSaved} copy={copy} /> : null}
            {tutorActualErrorLines.length ? (
              <div className="tutor-answer-variants-v2 tutor-actual-errors-v2" aria-label={copy("mistakes", "Mistakes")}>
                <strong>{copy("mistakes", "Mistakes")}</strong>
                {tutorActualErrorLines.map((line) => <span key={line}>{line}</span>)}
              </div>
            ) : null}
          </section>
        </div>
      )}

      {wordReportOpen ? (
        <Dialog open onOpenChange={(open) => { if (!open) setWordReportOpen(false); }}>
          <DialogContent className="v2-dialog-content tutor-word-report-dialog-v2">
            <form onSubmit={submitAiTutorWordReport}>
              <DialogBody className="tutor-word-report-dialog-v2__body">
                <Bug className="tutor-word-report-dialog-v2__icon" size={34} />
                <DialogTitle>{copy("ai_tutor_word_report_title", "Report a word mistake")}</DialogTitle>
                <DialogDescription>{copy("ai_tutor_word_report_body", "Send the corrected word and translation. The lesson will continue with the next word.")}</DialogDescription>
                <label className="tutor-word-report-field-v2">
                  <span>{copy("ai_tutor_word_report_word_label", "Correct word")}</span>
                  <input
                    type="text"
                    value={wordReportWord}
                    maxLength={80}
                    onChange={(event) => setWordReportWord(event.target.value)}
                    placeholder={copy("ai_tutor_word_report_word_placeholder", "Word in the learning language")}
                    autoFocus
                  />
                </label>
                <label className="tutor-word-report-field-v2">
                  <span>{copy("ai_tutor_word_report_translation_label", "Correct translation")}</span>
                  <input
                    type="text"
                    value={wordReportTranslation}
                    maxLength={160}
                    onChange={(event) => setWordReportTranslation(event.target.value)}
                    placeholder={copy("ai_tutor_word_report_translation_placeholder", "Translation")}
                  />
                </label>
                <label className="tutor-word-report-field-v2">
                  <span>{copy("ai_tutor_word_report_comment_label", "Comment")}</span>
                  <textarea
                    value={wordReportComment}
                    maxLength={500}
                    rows={3}
                    onChange={(event) => setWordReportComment(event.target.value)}
                    placeholder={copy("ai_tutor_word_report_comment_placeholder", "Optional short note")}
                  />
                </label>
                {wordReportError ? <p className="tutor-feedback-v2 is-error">{wordReportError}</p> : null}
              </DialogBody>
              <DialogFooter className="tutor-word-report-dialog-v2__footer">
                <DialogClose asChild>
                  <Button type="button" variant="outline" disabled={wordReportPending}>
                    {copy("cancel", "Cancel")}
                  </Button>
                </DialogClose>
                <Button type="submit" disabled={wordReportPending || !wordReportWord.trim() || !wordReportTranslation.trim()}>
                  {wordReportPending ? <Spinner size="small" className="button-spinner-v2" /> : <Send size={15} />}
                  <span>{copy("ai_tutor_word_report_submit", "Send report")}</span>
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}

      {completedLessonsOpen ? (
        <section className="tutor-history-page tutor-completed-lessons-dialog-v2" aria-label={copy("tutor_completed_lessons", "Completed lessons")}>
            <div className="tutor-completed-lessons-dialog-v2__body">
              <BookOpen className="tutor-completed-lessons-dialog-v2__icon" size={42} />
              <h2 tabIndex={-1}>{copy("tutor_completed_lessons", "Completed lessons")}</h2>
              <p>{copy("tutor_completed_lessons_body", "Choose a finished tutor lesson to review its topic, level, and summary.")}</p>
              {completedLessonsLoading ? <p className="tutor-completed-lessons-empty-v2">{copy("loading", "Loading...")}</p> : null}
              {completedLessonsError ? <p className="tutor-feedback-v2 is-error">{completedLessonsError}</p> : null}
              <div className="tutor-completed-lessons-list-v2">
                {visibleCompletedLessons.length ? visibleCompletedLessons.map((item) => (
                  <button className="tutor-completed-lesson-v2" key={item.id} type="button" disabled={Boolean(restartingLessonId) || !item.lessonId} onClick={() => void restartCompletedLesson(item)}>
                    <span>
                      <strong>{item.topic || item.title}</strong>
                      <small>{prettyDate(item.completedAt)}</small>
                    </span>
                    <em>{restartingLessonId && restartingLessonId === item.lessonId ? copy("loading", "Loading...") : item.level || copy("level_label", "Level")}</em>
                  </button>
                )) : (
                  <p className="tutor-completed-lessons-empty-v2">{copy("tutor_completed_lessons_empty", "Completed tutor lessons will appear here after the final review.")}</p>
                )}
              </div>
            </div>
            <footer className="tutor-completed-lessons-footer-v2">
              <Button className="tutor-completed-lessons-back-v2" type="button" variant="outline" onClick={() => setCompletedLessonsOpen(false)}>
                <ChevronLeft size={16} />
                {copy("back", "Back")}
              </Button>
              <div className="tutor-completed-lessons-pages-v2">
                <Button className="tutor-completed-lessons-prev-v2" type="button" variant="outline" size="sm" disabled={safeCompletedLessonPage <= 0} onClick={() => setCompletedLessonPage((page) => Math.max(0, page - 1))}>
                  <ChevronLeft size={15} />
                  {copy("back", "Back")}
                </Button>
                <span>{safeCompletedLessonPage + 1}/{completedLessonPageCount}</span>
                <Button className="tutor-completed-lessons-next-v2" type="button" variant="outline" size="sm" disabled={safeCompletedLessonPage + 1 >= completedLessonPageCount} onClick={() => setCompletedLessonPage((page) => Math.min(completedLessonPageCount - 1, page + 1))}>
                  {copy("next", "Next")}
                  <ChevronRight size={15} />
                </Button>
              </div>
            </footer>
        </section>
      ) : null}
    </div>
  );
}

function countTutorSentences(text: string) {
  const parts = cleanAppText(text).split(/[.!????]+/).map((part) => part.trim()).filter((part) => part.length > 1);
  if (parts.length) return parts.length;
  return cleanAppText(text).trim() ? 1 : 0;
}

function buildAITutorPreviewStep(stage: string, lesson: NonNullable<AiTutorStep["lesson"]>): AiTutorStep {
  if (stage === "story_intro") {
    return { stage, kind: "story", title: lesson.title || "Story", instruction: "", lesson };
  }
  if (stage === "retell") {
    return { stage, kind: "free_text", title: "Retell", instruction: "", lesson };
  }
  const questionMatch = /^question_(\d+)$/.exec(stage);
  if (questionMatch) {
    const index = Number(questionMatch[1]) - 1;
    return {
      stage,
      kind: "free_text",
      title: `Question ${index + 1}`,
      instruction: "",
      lesson,
      question: lesson.comprehension_questions?.[index],
    };
  }
  const wordLearnMatch = /^word_learn_(\d+)$/.exec(stage);
  if (wordLearnMatch) {
    const index = Number(wordLearnMatch[1]) - 1;
    return { stage, kind: "word_learn", title: "New words", instruction: "", lesson, word: lesson.words?.[index] };
  }
  const wordRecallMatch = /^word_recall_(\d+)$/.exec(stage);
  if (wordRecallMatch) {
    const index = Number(wordRecallMatch[1]) - 1;
    return { stage, kind: "word_recall", title: "Word check", instruction: "", lesson, word: lesson.words?.[index] };
  }
  if (stage === "production") {
    return { stage, kind: "free_text", title: "Writing", instruction: lesson.production_task?.instruction_interface || "", lesson };
  }
  if (stage === "lesson_feedback") {
    return { stage, kind: "rating", title: "Tutor assessment", instruction: "", lesson };
  }
  if (stage === "review_schedule") {
    return { stage, kind: "review", title: "Memory review", instruction: "", lesson };
  }
  return { stage, kind: "complete", title: lesson.title || "AI Tutor", instruction: "", lesson };
}

function parseAITutorFeedbackJSON(raw?: string) {
  if (!raw) return {} as ApiRecord;
  try {
    return getRecord(JSON.parse(raw));
  } catch {
    return {} as ApiRecord;
  }
}

function aiTutorPhraseCandidates(feedback: ApiRecord, savePhrase: ViewRendererProps["savePhrase"], learningLanguage: string) {
  void savePhrase;
  const candidates: Array<{ phrase: string; source: PhrasebookSource; details?: ApiRecord }> = [];
  const seen = new Set<string>();
  const add = (phrase: unknown, note = "") => {
    const text = cleanAppText(phrase).trim();
    if (!isUsefulPhraseCandidate(text) || !phraseLooksCompatibleWithLanguage(text, learningLanguage)) return;
    const key = text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ phrase: text, source: "lesson", details: { note } });
  };
  phraseSentenceCandidatesFromText(cleanAppText(feedback.corrected_answer_target)).forEach((item) => add(item, "AI Tutor correction"));
  phraseSentenceCandidatesFromText(cleanAppText(feedback.corrected_version_target)).forEach((item) => add(item, "AI Tutor correction"));
  return candidates.slice(0, 6);
}

function aiTutorMistakeCandidates(feedback: ApiRecord, savePhrase: ViewRendererProps["savePhrase"], learningLanguage: string) {
  void savePhrase;
  const candidates: Array<{ phrase: string; source: PhrasebookSource; details?: ApiRecord }> = [];
  const seen = new Set<string>();
  const add = (phrase: unknown, note = "") => {
    const text = cleanAppText(phrase).trim();
    if (!text || text.length < 2 || !phraseLooksCompatibleWithLanguage(text, learningLanguage)) return;
    const key = text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ phrase: text, source: "mistake", details: { note: note || "AI Tutor mistake" } });
  };
  if (Array.isArray(feedback.mistakes)) {
    feedback.mistakes.forEach((item) => {
      const record = getRecord(item);
      add(record.correction || record.corrected || record.expected, cleanAppText(record.explanation || record.issue || "AI Tutor mistake"));
    });
  }
  phraseSentenceCandidatesFromText(cleanAppText(feedback.corrected_answer_target)).forEach((item) => add(item, "AI Tutor correction"));
  phraseSentenceCandidatesFromText(cleanAppText(feedback.corrected_version_target)).forEach((item) => add(item, "AI Tutor correction"));
  return candidates.slice(0, 6);
}

function mergeTutorNoteCandidates(...groups: Array<Array<{ phrase: string; source: PhrasebookSource; details?: ApiRecord }>>) {
  const seen = new Set<string>();
  const merged: Array<{ phrase: string; source: PhrasebookSource; details?: ApiRecord }> = [];
  for (const group of groups) {
    for (const item of group) {
      const text = cleanAppText(item.phrase).replace(/\s+/g, " ").trim();
      if (!isUsefulPhraseCandidate(text)) continue;
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push({ ...item, phrase: text });
    }
  }
  return merged.slice(0, 8);
}

function aiTutorActualErrorLines(feedback: ApiRecord) {
  if (!Array.isArray(feedback.mistakes)) return [];
  const seen = new Set<string>();
  const lines: string[] = [];
  feedback.mistakes.forEach((item) => {
    const record = getRecord(item);
    const original = cleanAppText(record.word || record.original || record.issue).trim();
    const correction = cleanAppText(record.correction || record.corrected || record.expected).trim();
    const explanation = cleanAppText(record.explanation || record.context || record.reason).trim();
    const line = [
      original && correction ? `${original} -> ${correction}` : correction || original,
      explanation,
    ].filter(Boolean).join(": ");
    if (!line || /save|phrasebook|notes?|сохран/i.test(line)) return;
    const key = line.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    lines.push(line);
  });
  return lines.slice(0, 4);
}

function aiTutorWordPhraseCandidates(word: NonNullable<AiTutorStep["word"]>, savePhrase: ViewRendererProps["savePhrase"]) {
  void savePhrase;
  const candidates: Array<{ phrase: string; source: PhrasebookSource; details?: ApiRecord }> = [];
  const example = cleanAppText(word.example_sentence_target).trim();
  const target = cleanAppText(word.target).trim();
  if (isUsefulPhraseCandidate(example)) {
    candidates.push({ phrase: example, source: "lesson", details: { translation: cleanAppText(word.interface_translation), note: target } });
  }
  if (target) {
    candidates.push({ phrase: target, source: "lesson", details: { translation: cleanAppText(word.interface_translation), note: cleanAppText(word.example_sentence_target) } });
  }
  return candidates;
}

function HomeView(props: Pick<ViewRendererProps, "lessonFeedbackScope" | "lessonReviewGuard" | "user" | "copy" | "startLesson" | "startWord" | "startShadowing" | "setView" | "loadVocabulary" | "loadMistakes" | "loadPremiumPlans" | "busy" | "habitLog" | "dailyBonus" | "claimDailyBonus" | "openOnboarding" | "activeLessonTaskId" | "aiTutorStep" | "messages"> & Partial<Pick<ViewRendererProps, "session" | "restartTutorLesson" | "startMistakePractice" | "openTravelRoleplay">>) {
  const recordedToday = useRef(false);
  const lastDueReview = useRef("");
  const reviewOwner = props.session?.account?.login || props.user.telegram_account?.id;
  const learningLanguage = props.user.learning_language;
  const reportDueReview = useCallback((reviewId: string) => {
    const key = JSON.stringify([reviewOwner, learningLanguage, reviewId]);
    if (lastDueReview.current === key) return;
    lastDueReview.current = key;
    recordLearningEvent("review_due");
  }, [reviewOwner, learningLanguage]);
  useEffect(() => {
    if (props.session?.authenticated && !recordedToday.current) {
      recordedToday.current = true;
      recordLearningEvent("today_opened");
    }
  }, [props.session?.authenticated]);
  const { user, copy, startLesson, startWord, startShadowing, setView, loadVocabulary, loadMistakes, loadPremiumPlans, busy, habitLog, dailyBonus, claimDailyBonus, openOnboarding } = props;
  const todayKey = localDateKey();
  const completedDates = Object.entries(habitLog).filter(([, day]) => day.complete).map(([date]) => date);
  const loginDates = Object.entries(habitLog).filter(([, day]) => day.login).map(([date]) => date);
  const currentHabit = habitLog[todayKey] || updateHabitForToday({}, user)[todayKey];
  const bonusLocked = dailyBonusLocked(currentHabit, user);
  const canClaimBonus = Boolean(currentHabit?.complete && !bonusLocked);
  const bonusButtonLabel = bonusLocked
    ? copy("bonus_claimed", "Bonus already claimed")
    : currentHabit?.complete
      ? copy("claim_daily_bonus", "Claim XP")
      : copy("complete_daily_first", "Complete daily first");
  const streak = habitStreak(habitLog);
  const lessonGoal = Math.min(user.lesson_limit || dailyQuestTarget.lesson, dailyQuestTarget.lesson);
  const practiceGoal = Math.min(user.practice_limit || dailyQuestTarget.practice, dailyQuestTarget.practice);
  const quests = [
    { label: copy("new_lesson", "Новый урок"), value: dailyQuestProgress(user.lessons_today, lessonGoal), max: lessonGoal, icon: BookOpen, action: () => props.activeLessonTaskId ? setView("lesson") : startLesson(), detail: lessonGoal === 1 ? copy("lessons_today", "Lessons today") : copy("quest_lesson_detail", "2 коротких урока") },
    { label: copy("practice", "Практика"), value: dailyQuestProgress(user.practice_today, practiceGoal), max: practiceGoal, icon: MessageCircle, action: () => setView("practice"), detail: practiceGoal === 1 ? copy("practice_today", "Practice today") : copy("quest_practice_detail", "3 живые фразы") },
    { label: copy("roleplay", "Ролевая"), value: dailyQuestProgress(0, dailyQuestTarget.roleplay), max: dailyQuestTarget.roleplay, icon: Sparkles, action: () => setView("roleplay"), detail: copy("quest_roleplay_detail", "1 сцена на 5 минут") },
    { label: copy("pronunciation", "Произношение"), value: dailyQuestProgress(user.voice_today, dailyQuestTarget.pronunciation), max: dailyQuestTarget.pronunciation, icon: Activity, action: () => setView("pronunciation"), detail: copy("quest_pronunciation_detail", "1 проверка произношения") },
    { label: copy("vocabulary", "Словарик"), value: dailyQuestProgress(0, dailyQuestTarget.vocabulary), max: dailyQuestTarget.vocabulary, icon: ListChecks, action: () => void loadVocabulary(), detail: copy("quest_vocabulary_detail", "5 слов + 1 пример") },
    { label: copy("mistakes", "Словарик ошибок"), value: dailyQuestProgress(Number(user.mistakes || 0) > 0 ? 0 : 1, dailyQuestTarget.mistakes), max: dailyQuestTarget.mistakes, icon: Search, action: loadMistakes, detail: copy("quest_mistakes_detail", "1-2 ошибки в ремонт") },
    { label: copy("shadowing", "Аудирование"), value: dailyQuestProgress(user.voice_today, dailyQuestTarget.listening), max: dailyQuestTarget.listening, icon: Volume2, action: startShadowing, detail: copy("quest_listening_detail", "2 аудио-повтора") },
  ];
  const routeSteps = [
    { title: copy("today_plan_words_title", "Words"), body: copy("today_plan_words_body", "Warm up with 5 words from the current level and keep only the hard ones for review."), icon: Brain, action: () => void startWord() },
    { title: copy("today_plan_speak_title", "Speak"), body: copy("today_plan_speak_body", "Turn the words into 3 useful phrases for your real situations."), icon: MessageCircle, action: () => setView("practice") },
    { title: copy("today_plan_listen_title", "Listen"), body: copy("today_plan_listen_body", "Repeat one short audio phrase and watch the weak sounds."), icon: Volume2, action: () => void startShadowing() },
    { title: copy("today_plan_repair_title", "Repair"), body: copy("today_plan_repair_body", "Close one mistake or spelling gap before adding new material."), icon: Search, action: () => void loadMistakes() },
  ];
  const weekPlan = [
    { day: copy("monday_short", "Mon"), title: copy("plan_words", "Vocabulary base"), meta: copy("plan_words_count", "Build one theme: meaning, example, review."), view: "words" as ViewId },
    { day: copy("tuesday_short", "Tue"), title: copy("plan_practice", "Phrase output"), meta: copy("plan_practice_count", "Make useful phrases and save the best one."), view: "practice" as ViewId },
    { day: copy("wednesday_short", "Wed"), title: copy("plan_listening", "Listening loop"), meta: copy("plan_listening_count", "Hear, repeat, compare, then retry once."), view: "shadowing" as ViewId },
    { day: copy("thursday_short", "Thu"), title: copy("plan_roleplay", "Dialogue"), meta: copy("plan_roleplay_count", "Run one practical scene to use the week theme."), view: "roleplay" as ViewId },
    { day: copy("friday_short", "Fri"), title: copy("plan_pronunciation", "Pronunciation"), meta: copy("plan_pronunciation_count", "Repair weak words and one recurring sound."), view: "pronunciation" as ViewId },
    { day: copy("saturday_short", "Sat"), title: copy("plan_offline", "Offline review"), meta: copy("plan_offline_count", "Refresh cards and export a compact TXT pack."), view: "offline" as ViewId },
    { day: copy("sunday_short", "Sun"), title: copy("plan_dashboard", "Weekly review"), meta: copy("weekly_review", "Check progress and choose next week's focus."), view: "dashboard" as ViewId },
  ];
  const weakSpot = Number(user.mistakes || 0) > 0 ? copy("today_plan_body_active", "Today starts with one repair, then a short speak-listen loop so new material does not pile up over old mistakes.") : copy("today_plan_body_steady", "Today keeps the rhythm: words first, then output, then listening, then one quick check.");
  const hasActiveLesson = Boolean(props.activeLessonTaskId);
  const opensTutor = user.premium && !hasActiveLesson;
  const tutorStep = opensTutor && props.aiTutorStep?.stage !== "complete" && props.aiTutorStep?.kind !== "complete" ? props.aiTutorStep : null;
  const canResume = hasActiveLesson || Boolean(tutorStep);
  const activeTask = hasActiveLesson ? props.messages.find((message) => message.meta === "lesson" && message.details?.task_id === props.activeLessonTaskId) : undefined;
  const resumeTopic = activeTask
    ? recordField(activeTask.details || {}, ["topic", "theme", "title"]) || cleanAppText(activeTask.body).trim().split(/\r?\n/, 1)[0]
    : cleanTutorPrompt(tutorStep?.lesson?.theme || tutorStep?.lesson?.title || tutorStep?.lesson?.story?.title_interface);
  const resumeStep = hasActiveLesson ? copy("lesson_answer", "Lesson answer") : tutorStep ? tutorStageLabel(tutorStep.stage, copy) : "";
  const locale = languageCode(user.interface_language);
  const local = (ru: string, en: string, key: string) => locale === "ru" ? ru : locale === "en" ? en : copy(key, en);
  const lessonDone = Number(user.lessons_today) > 0;
  const practiceDone = Number(user.practice_today) > 0;
  const review = Number(user.mistakes) > 0;
  const next = canResume || opensTutor || (!lessonDone && user.lesson_limit !== 0) ? 0 :
    !practiceDone && user.practice_limit !== 0 ? 1 : 2;
  const lessonLabel = copy("new_lesson", "Lesson");
  const mode = opensTutor ? copy("ai_tutor", "AI Tutor") : lessonLabel;
  const path = [
    {
      view: opensTutor ? "tutor" : "lesson", label: lessonLabel, done: lessonDone, icon: BookOpen,
      title: canResume ? copy("tutor_continue", "Continue") : opensTutor ? mode :
        !user.lesson_count ? local("Первый урок", "Your first lesson", "new_lesson_title") : copy("new_lesson_title", "New lesson"),
      action: canResume ? copy("tutor_continue", "Continue") : local("Начать урок", "Start lesson", "view_home_action"),
      open: () => {
        if (opensTutor) setView("tutor");
        else if (hasActiveLesson || lessonDone) setView("lesson");
        else void startLesson();
      },
    },
    {
      view: "practice", label: copy("practice", "Practice"), done: practiceDone, icon: MessageCircle,
      title: local("Практика фраз", "Practise a phrase", "practice"),
      action: local("Начать практику", "Start practice", "practice"), open: () => setView("practice"),
    },
    review ? {
      view: "mistakes", label: copy("mistakes", "Mistakes"), done: false, icon: Search,
      title: local("Закрепите материал", "Strengthen your skills", "mistakes"),
      action: copy("study_goal_mistakes", "Review mistakes"), open: () => void loadMistakes(),
    } : {
      view: "words", label: copy("words", "Words"), done: false, icon: Brain,
      title: local("Новые слова", "Explore new words", "words"),
      action: local("Учить слова", "Study words", "words"), open: () => setView("words"),
    },
  ];
  const recommendation = path[next];
  return (
    <div className="home-grid">
      <section className="learning-start" data-next={recommendation.view}>
        <div className="learning-start__copy">
          <div className="today-kicker">
            <span>{[user.learning_language?.toUpperCase(), user.level].filter(Boolean).join(" · ")}</span>
            <span className="learning-start__mode">{canResume ? mode : local("Следующий шаг", "Next step", "today")}</span>
          </div>
          <h2>{recommendation.title}</h2>
          {resumeStep ? (
            <div className="learning-start__resume">
              <strong>{resumeStep}</strong>
              {resumeTopic ? <p>{resumeTopic}</p> : null}
            </div>
          ) : user.learning_focus?.trim() ? <p className="today-subject">{user.learning_focus}</p> : null}
          <Button type="button" disabled={!!busy} onClick={recommendation.open}>
            <Play size={17} aria-hidden="true" />{recommendation.action}<ChevronRight size={17} aria-hidden="true" />
          </Button>
        </div>
        <div className="today-emblem" aria-hidden="true">
          <img className="learning-start__art" src="/app/assets/neriva-symbol.png" alt="" />
        </div>
      </section>
      <nav className="today-path" aria-label={local("План занятия", "Your lesson plan", "today")}>
        {path.map(({view, label, done, icon: Icon, open}, i) => <button
          key={view} type="button" disabled={!!busy} onClick={open}
          aria-current={i === next ? "step" : undefined} data-view={view}>
          <span>{done && i !== next ? <Check size={17} aria-label={copy("done", "Done")} /> : "0" + (i + 1)}</span>
          <strong>{label}</strong><Icon size={20} aria-hidden="true" />
        </button>)}
      </nav>
      <div className="v2-panel home-study-panel">
      <nav className="home-study-goals" aria-label={copy("study_goal", "Study goal")}>
        <Button type="button" variant="outline" onClick={() => setView("roleplay")}>
          <MessageCircle size={16} aria-hidden="true" />{copy("study_goal_roleplay", "Practise a situation")}
        </Button>
        <Button type="button" variant="outline" disabled={busy === "mistakes"} onClick={() => void loadMistakes()}>
          <Search size={16} aria-hidden="true" />{copy("study_goal_mistakes", "Review mistakes")}
        </Button>
        <Button type="button" variant="outline" onClick={() => setView("games")}>
          <Gamepad2 size={16} aria-hidden="true" />{copy("games", "Games")}
        </Button>
      </nav>
      {props.session?.authenticated && props.restartTutorLesson && props.startMistakePractice && (
        <TodayReview
          requestedId={new URLSearchParams(location.search).get("review") || undefined}
          key={props.lessonFeedbackScope ?? JSON.stringify([props.session.account?.login, user.telegram_account?.id, user.learning_language])}
          transferGuard={props.lessonFeedbackScope && user.learning_language === "en" &&
            ["ru", "en"].includes(normalizeAppLocale(user.interface_language)) ? props.lessonReviewGuard : undefined}
          onDue={reportDueReview}
          interfaceLanguage={user.interface_language}
          canStart={Boolean(user.premium)}
          hasActiveLesson={canResume}
          busy={busy === "lesson" || busy === "tutor" || busy === "mistake-practice"}
          start={props.restartTutorLesson}
          startMistakePractice={props.startMistakePractice}
        />
      )}
      </div>
      {props.session?.authenticated && props.openTravelRoleplay && user.learning_language === "en" && languageCode(user.interface_language) === "ru" && (
        <TravelRoute
          key={JSON.stringify([props.session.account?.login, user.telegram_account?.id])}
          owner={JSON.stringify([props.session.account?.login, user.telegram_account?.id])}
          russian
          onRoleplay={props.openTravelRoleplay}
        />
      )}
      <section className="v2-panel home-focus">
        <h2>{copy("progress", "Progress")}</h2>
        <Meter label={copy("lessons_today", "Lessons today")} value={user.lessons_today} max={user.lesson_limit} />
        <Meter label={copy("practice_today", "Practice today")} value={user.practice_today} max={user.practice_limit} />
        {user.voice_limit !== 0 && <Meter label={copy("voices_today", "Voice messages today")} value={user.voice_today} max={user.voice_limit} />}
      </section>
      <section className="v2-panel home-mobile-level-v2" aria-label={copy("level_label", "Level")}>
        <span className="home-mobile-level-v2__xp-label">XP</span>
        <LevelProgress user={user} copy={copy} />
      </section>
      <section className="v2-panel daily-quests-v2">
        <h2>{copy("daily_quests_title", "Задания на сегодня")}</h2>
        <div className="daily-quests-v2__list">
          {quests.slice(0, 4).map((quest) => {
            const Icon = quest.icon;
            const done = Number(quest.value) >= Number(quest.max);
            return (
              <button key={quest.label} type="button" className={done ? "is-done" : ""} onClick={() => void quest.action()}>
                <Icon size={18} />
                <span><b>{quest.label}</b><small>{quest.detail}</small></span>
                <strong>{done ? copy("done", "Готово") : formatLimit(quest.value, quest.max)}</strong>
              </button>
            );
          })}
        </div>
      </section>
      <details className="v2-panel home-plan-v2">
        <summary>{copy("today_plan_title", "Focused study plan")}</summary>
        <p>{weakSpot}</p>
        <div className="home-plan-v2__steps">
          {routeSteps.map((step) => {
            const Icon = step.icon;
            return (
              <button key={step.title} type="button" onClick={step.action}>
                <Icon size={16} />
                <span><b>{step.title}</b><small>{step.body}</small></span>
              </button>
            );
          })}
        </div>
        <Button className="home-plan-v2__edit" type="button" variant="outline" size="sm" onClick={openOnboarding}>
          <Pencil size={15} />
          {copy("change_week_plan", "Изменить план на неделю")}
        </Button>
      </details>
      <details className="v2-panel weekly-plan-v2">
        <summary>{copy("weekly_plan_title", "План обучения на неделю")}</summary>
        <div className="weekly-plan-v2__week">
          {weekPlan.map((item) => (
            <button key={item.day} type="button" onClick={() => setView(item.view)}>
              <strong>{item.day}</strong>
              <span>{item.title}</span>
              <small>{item.meta}</small>
            </button>
          ))}
        </div>
      </details>
      <details className="v2-panel habit-calendar-v2">
        <summary>{copy("habit_calendar", "Habit calendar")} · {formatStreakLabel(streak, user, copy)}</summary>
        <div className="habit-calendar-v2__layout">
          <Calendar className="calendar-rac--habit" completedDates={completedDates} loginDates={loginDates} locale={languageCode(user.interface_language || "en")} firstDayOfWeek="mon" aria-label={copy("habit_calendar", "Календарь привычки")} />
          <div className="habit-calendar-v2__side">
            <strong>{formatStreakLabel(streak, user, copy)}</strong>
            <span>{copy("habit_green_hint", "Зеленые дни - вход и выполненный дейлик.")}</span>
            <small>{copy("today_goal", "Сегодня")}: {currentHabit?.complete ? copy("done", "Готово") : copy("in_progress", "В процессе")}</small>
            <Button type="button" onClick={() => void claimDailyBonus()} disabled={!canClaimBonus || busy === "daily-bonus"}>
              {busy === "daily-bonus" ? <Spinner size="small" className="button-spinner-v2" /> : <Flame size={16} />}
              {bonusButtonLabel}
            </Button>
          </div>
        </div>
        {dailyBonus ? (
          <div className="daily-bonus-pop-v2">
            <Sparkles size={18} />
            <strong>+{dailyBonus.xp} XP</strong>
            <span>{formatStreakLabel(dailyBonus.streak, user, copy)}</span>
          </div>
        ) : null}
      </details>
    </div>
  );
}

function RoleplayView({
  startRoleplayScenario,
  roleplayEntry,
  consumeRoleplayEntry,
  submitRoleplayAnswer,
  messages,
  draft,
  setDraft,
  voiceFile,
  imageFile,
  setVoiceFile,
  setImageFile,
  busy,
  copy,
  user,
  roleplayResult,
  savePhrase,
  isPhraseSaved,
}: ViewRendererProps) {
  const [activeScenario, setActiveScenario] = useState<RoleplayScenario | null>(roleplayEntry ?? null);
  useEffect(() => {
    if (roleplayEntry) consumeRoleplayEntry?.();
  }, [roleplayEntry, consumeRoleplayEntry]);
  const [hintStep, setHintStep] = useState(0);
  const [restaurantGoalReached, setRestaurantGoalReached] = useState(false);
  const russian = languageCode(user.interface_language) === "ru";
  const isMobileUi = useMobileUiLayout();
  const beginScenario = async (scenario: RoleplayScenario) => {
    if (russian && user.learning_language === "en") recordScenarioChoice(scenario.id);
    setHintStep(0);
    setRestaurantGoalReached(false);
    setActiveScenario(scenario);
    await startRoleplayScenario(scenario);
  };
  const resetScenario = () => {
    setActiveScenario(null);
    setDraft("");
    setVoiceFile(null);
  };
  const roleplayTextareaRef = useAutoResizeTextarea(draft);
  const roleplayMessages = messages.filter((message) => message.meta === "roleplay");
  const sessionMessages = roleplayResult
    ? [roleplayResult, ...roleplayMessages.filter((message) => message.id !== roleplayResult.id)].slice(0, 8)
    : roleplayMessages.slice(0, 8);
  const phraseCandidates = phraseCandidatesFromMessages(sessionMessages, user.learning_language || "");
  const restaurantReply = asText(roleplayResult?.details?.submitted_roleplay_text).trim();
  useEffect(() => {
    if (activeScenario?.id === "restaurant" && /^(?:(?:could|can|may) i have|i(?: would like|'d like|’d like| will have|'ll have|’ll have)) (?:the |a |some )?(?:soup|salad|pasta|pizza|fish|chicken|rice)(?:,? please)?[.!?]*$/iu.test(restaurantReply)) {
      setRestaurantGoalReached(true);
    }
  }, [activeScenario?.id, restaurantReply]);
  useEffect(() => {
    if (!activeScenario) return;
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
    });
  }, [activeScenario?.id]);

  if (activeScenario) {
    return (
      <section className={cn("v2-panel roleplay-view-v2 roleplay-view-v2--session", isMobileUi ? "roleplay-view-v2--mobile-session" : "roleplay-view-v2--desktop-session")}>
        <div className="chat-workspace chat-workspace--roleplay" data-work-mode="roleplay">
          <div className="chat-workspace__output">
          <div className="roleplay-dialog-card-v2">
            <div className="panel-head roleplay-dialog-head-v2">
              <Button variant="outline" type="button" disabled={busy === "roleplay"} onClick={resetScenario}>
                <ChevronRight size={16} />
                {copy("choose_another_scenario", "Choose another scenario")}
              </Button>
              {busy === "roleplay" ? <Spinner size="small" /> : null}
            </div>
            {activeScenario.id === "restaurant" && user.learning_language === "en" && (
              <section className="roleplay-guidance" aria-label={russian ? "Цель сцены" : "Scene goal"}>
                <p>{russian ? "Закажите блюдо у официанта." : "Order a dish from the waiter."}</p>
                {restaurantReply && <p role="status">{restaurantGoalReached
                  ? (russian ? "Цель выполнена: вы заказали блюдо." : "Goal reached: you ordered a dish.")
                  : (russian ? "Попробуйте заказать блюдо, например суп, салат или пасту." : "Try ordering a dish, such as soup, salad or pasta.")}</p>}
                <div aria-live="polite">
                  {hintStep >= 1 && <p lang="en">Could I have…</p>}
                  {hintStep === 2 && <p lang="en">Could I have the soup, please?</p>}
                </div>
                {hintStep < 2 && <Button type="button" variant="outline" size="sm" onClick={() => setHintStep(hintStep + 1)}>
                  {hintStep === 0 ? (russian ? "Подсказка" : "Hint") : (russian ? "Показать пример" : "Show example")}
                </Button>}
              </section>
            )}
            <div className="roleplay-dialog-scroll-v2">
              {roleplayResult || sessionMessages.length ? (
                <ChatPanel messages={sessionMessages} copy={copy} targetLanguage={user.learning_language} />
              ) : (
                <div className="roleplay-empty-v2">
                  <Spinner size="small" show={busy === "roleplay"} />
                  <p>{copy("roleplay_loading", "Сцена готовится. Сейчас AI начнет диалог.")}</p>
                </div>
              )}
            </div>
            {phraseCandidates.length ? <PhraseQuickSave candidates={phraseCandidates} savePhrase={savePhrase} isPhraseSaved={isPhraseSaved} copy={copy} /> : null}
          </div>
          </div>
          <section className="v2-panel composer-panel-v2">
            <div className="panel-head">
              <span className="eyebrow">{copy("input", "Input")}</span>
              <h2>{copy("roleplay", "Roleplay")}</h2>
            </div>
            <div className="composer-textarea-shell-v2">
              <textarea
                ref={roleplayTextareaRef}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={copy("roleplay_answer_placeholder", "Ответьте в рамках роли. AI продолжит сцену и исправит фразу.")}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void submitRoleplayAnswer(activeScenario, draft, voiceFile);
                  }
                }}
              />
              <Button className="composer-submit-v2 roleplay-submit-v2" type="button" onClick={() => void submitRoleplayAnswer(activeScenario, draft, voiceFile)} disabled={busy === "roleplay"} aria-label={copy("send", "Send")}>
                {busy === "roleplay" ? <Spinner size="small" className="button-spinner-v2" /> : <Send size={17} />}
                <span>{copy("send", "Send")}</span>
              </Button>
            </div>
            <FileControls voiceFile={voiceFile} imageFile={imageFile} setVoiceFile={setVoiceFile} setImageFile={setImageFile} allowImage={false} user={user} copy={copy} />
          </section>
        </div>
      </section>
    );
  }

  return (
    <section className="v2-panel roleplay-view-v2">
      <div className="panel-head">
        <span className="eyebrow">{copy("roleplay", "Roleplay")}</span>
        <h2>{copy("roleplay_title", "AI roleplay-сценарии")}</h2>
        <p>{copy("roleplay_subtitle", "Выберите ситуацию: AI начнёт диалог, будет исправлять фразы и задавать следующий вопрос.")}</p>
      </div>
      <div className="roleplay-grid-v2">
        {roleplayScenarios.map((scenario) => {
          const Icon = scenario.icon;
          const title = roleplayScenarioTitle(scenario, user);
          const description = roleplayScenarioDescription(scenario, user);
          return (
            <button key={scenario.id} type="button" onClick={() => void beginScenario(scenario)} disabled={busy === "roleplay"}>
              <Icon size={22} />
              <strong>{title}</strong>
              <span>{description}</span>
              <small>{scenario.difficulty}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function PronunciationDashboardView({ fixtureMode = false, messages, mistakes, user, session, shadowingTarget, pronunciationTarget, startPronunciation, submitPronunciation, voiceFile, imageFile, setVoiceFile, setImageFile, busy, copy }: Pick<ViewRendererProps, "messages" | "mistakes" | "user" | "session" | "shadowingTarget" | "pronunciationTarget" | "startPronunciation" | "submitPronunciation" | "voiceFile" | "imageFile" | "setVoiceFile" | "setImageFile" | "busy" | "copy"> & { fixtureMode?: boolean }) {
  const p = pronunciationLocale(user);
  const isMobileUi = useMobileUiLayout();
  const liveReports = useMemo(
    () => messages
      .map((message) => pronunciationFrom(getRecord(message.details)))
      .filter((item): item is PronunciationAssessment => item !== null && !pronunciationNeedsRetry(item)),
    [messages],
  );
  const storageKey = pronunciationStorageKey(session, user);
  const [storedReports, setStoredReports] = useState<StoredPronunciationAssessment[]>(() => fixtureMode ? [] : readPronunciationHistory(storageKey));
  useEffect(() => {
    if (!fixtureMode) setStoredReports(readPronunciationHistory(storageKey));
  }, [storageKey]);
  useEffect(() => {
    if (fixtureMode || !liveReports.length) return;
    setStoredReports((current) => {
      const merged = mergePronunciationHistory(liveReports, current);
      localStorage.setItem(storageKey, JSON.stringify(merged));
      return merged;
    });
  }, [storageKey, liveReports]);
  const reports = mergePronunciationHistory(liveReports, storedReports).filter((report) => !pronunciationNeedsRetry(report));
  const latest = reports[0];
  const score = normalizedPronunciationScore(latest);
  const defaultTarget = cleanAppText(pronunciationTarget || pronunciationPracticeFallback(user, copy));
  const problemWords = uniquePronunciationProblems(reports.flatMap((report) => report.problem_words || []));
  const fallbackWords: PronunciationProblem[] = mistakes.slice(0, 8).map((item) => ({ word: item.word || item.correction || "", issue: item.explanation || copy("mistake", "Mistake") }));
  const tokens = compactPronunciationMap(uniquePronunciationProblems(problemWords.length ? problemWords : fallbackWords), user, copy);
  const focusItems = pronunciationFocusItems(tokens, copy);
  const mapTips = Array.from(new Set(reports
    .flatMap((report) => recordList(report.tips))
    .map((tip) => localizePronunciationCoachText(tip, user, copy))
    .filter(Boolean)));
  const [practiceResult, setPracticeResult] = useState<PronunciationAssessment | null>(null);
  const [previousPracticeResult, setPreviousPracticeResult] = useState<PronunciationAssessment | null>(null);
  const [focusTarget, setFocusTarget] = useState("");
  const [needsRetry, setNeedsRetry] = useState(false);
  const russian = languageCode(user.interface_language) === "ru";
  useEffect(() => {
    if (!pronunciationTarget && !busy) void startPronunciation();
  }, [Boolean(pronunciationTarget), Boolean(busy)]);
  const activeTarget = cleanAppText(focusTarget || pronunciationTarget || defaultTarget);
  const focusWord = cleanPronunciationWord(practiceResult?.phoneme_issues?.[0]?.word || practiceResult?.problem_words?.[0]?.word);
  useEffect(() => {
    setPracticeResult(null);
    setPreviousPracticeResult(null);
    setNeedsRetry(false);
    setVoiceFile(null);
  }, [activeTarget]);
  const checkPronunciation = async () => {
    const record = await submitPronunciation(activeTarget);
    const result = pronunciationFrom(record || {});
    if (result) {
      if (pronunciationNeedsRetry(result)) {
        setNeedsRetry(true);
        return;
      }
      setNeedsRetry(false);
      const resultWithTarget = { ...result, expected: result.expected || activeTarget };
      setPreviousPracticeResult(practiceResult?.expected === resultWithTarget.expected ? practiceResult : null);
      setPracticeResult(resultWithTarget);
      setStoredReports((current) => {
        const merged = mergePronunciationHistory([resultWithTarget], current);
        if (!fixtureMode) localStorage.setItem(storageKey, JSON.stringify(merged));
        return merged;
      });
    }
  };
  const nextPronunciationSample = () => {
    setFocusTarget("");
    setNeedsRetry(false);
    setPracticeResult(null);
    setPreviousPracticeResult(null);
    setVoiceFile(null);
    void startPronunciation();
  };
  return (
    <div className={cn("pronunciation-dashboard-v2", isMobileUi && "pronunciation-dashboard-v2--mobile")}>
      <section className={cn("v2-panel pronunciation-workbench-v2 pronunciation-practice-v2 pronunciation-work-window-v2", isMobileUi && "pronunciation-workbench-v2--mobile")}>
        <div className="pronunciation-target-primary-v2">
          <span className="eyebrow"><Volume2 size={15} />{copy("pronunciation_target", "Text to pronounce")}</span>
          <div>
            <h2>{activeTarget}</h2>
            <p>{copy("pronunciation_practice_body", "Послушайте пример, произнесите эту же фразу и отправьте запись на проверку.")}</p>
          </div>
          <AudioActionRow clips={[{ label: copy("spoken_model", "Spoken model"), text: activeTarget, targetLanguage: user.learning_language }]} />
        </div>
        <aside className="pronunciation-tools-v2">
          <div className="pronunciation-tool-card-v2">
            <span className="eyebrow"><Mic size={15} />{copy("record_and_check", "Record and check")}</span>
            <FileControls voiceFile={voiceFile} imageFile={imageFile} setVoiceFile={setVoiceFile} setImageFile={setImageFile} allowImage={false} user={user} copy={copy} />
            <div className="home-insights-v2__actions pronunciation-tool-actions-v2">
              <Button onClick={() => void checkPronunciation()} disabled={busy === "pronunciation"}>
                {busy === "pronunciation" ? <Spinner size="small" className="button-spinner-v2" /> : <CheckCircle size={16} />}
                {copy("check", "Check")}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={nextPronunciationSample} disabled={busy === "pronunciation-start"}>
                {busy === "pronunciation-start" ? <Spinner size="small" className="button-spinner-v2" /> : <ChevronRight size={16} />}
                {copy("next_phrase", "Next phrase")}
              </Button>
            </div>
          </div>
        </aside>
      </section>
      {needsRetry && (
        <section className="v2-panel pronunciation-retry-notice" role="status">
          {russian ? "Запись распознана неуверенно. Послушайте образец и запишите фразу ещё раз." : "The recording was hard to recognise. Listen to the example and record it again."}
        </section>
      )}
      {practiceResult && !needsRetry ? (
        <section className="v2-panel pronunciation-result-window-v2">
          <span className="eyebrow"><CheckCircle size={15} />{copy("pronunciation_result", "Статистика произношения")}</span>
          <p>{copy("pronunciation_result_body", "Разбор записи готов: оценка, слабые слова, звуки и следующий шаг.")}</p>
          {previousPracticeResult && (
            <p className="pronunciation-comparison">
              {languageCode(user.interface_language) === "ru" ? "Оценка той же фразы" : "Score for the same phrase"}{" "}
              <strong>{normalizedPronunciationScore(previousPracticeResult)}/100 → {normalizedPronunciationScore(practiceResult)}/100</strong>
            </p>
          )}
          <PronunciationReport pronunciation={practiceResult} user={user} copy={copy} />
          {focusWord && focusWord !== activeTarget && (
            <Button className="pronunciation-focus-retry" type="button" variant="outline" disabled={busy === "pronunciation" || busy === "pronunciation-start"} onClick={() => setFocusTarget(focusWord)}>
              {russian ? "Отработать слово" : "Practise the word"} <span dir="auto">{focusWord}</span>
            </Button>
          )}
        </section>
      ) : null}
      <section className="v2-panel pronunciation-hero-v2">
        <span className="eyebrow"><Activity size={15} />{copy("pronunciation", p.title)}</span>
        <h2>{copy("pronunciation_dashboard", p.title)}</h2>
        <p>{copy("pronunciation_dashboard_body", "Карта слабых слов и звуков собирается из ваших голосовых ответов и проверок произношения.")}</p>
        <div className="pronunciation-score-v2">
          <strong>{score}/100</strong>
          <span>{user.level || "A1"} · {copy("latest_score", "latest score")}</span>
        </div>
      </section>
      <section className="v2-panel heatmap-panel-v2">
        <span className="eyebrow">{copy("pronunciation_heatmap", "Heatmap")}</span>
        <h2>{copy("weak_words", "Карта произношения")}</h2>
        <div className="heatmap-grid-v2">
          {(tokens.length ? tokens : [{ word: copy("no_voice_data", "Пока нет голосовых данных"), issue: copy("start_pronunciation_hint", "Запишите фразу выше и отправьте голос") }]).map((item, index) => (
            <PronunciationHeatmapToken key={`${item.word || item.spoken || index}-${index}`} item={item} index={index} user={user} copy={copy} />
          ))}
        </div>
        <div className="pronunciation-focus-v2">
          {focusItems.map((item) => (
            <span key={`${item.word}-${item.target}`}>
              <strong>{item.word}</strong>
              <small>{item.target}</small>
            </span>
          ))}
        </div>
        {mapTips.length ? (
          <div className="pronunciation-map-tips-v2">
            <strong>{copy("pronunciation_tips", "Tips")}</strong>
            {mapTips.map((tip) => <span key={tip}>{tip}</span>)}
          </div>
        ) : null}
      </section>
      <section className="v2-panel pronunciation-history-v2">
        <span className="eyebrow"><Clock size={15} />{copy("history", "History")}</span>
        <h2>{copy("score_history", "История прогресса")}</h2>
        <div className="pronunciation-history-v2__rows">
          {reports.slice(0, 5).map((report, index) => (
            <div key={index}>
              <span>{copy("attempt", "Попытка")} {index + 1}</span>
              <strong>{normalizedPronunciationScore(report)}/100</strong>
              <small>{pronunciationHistoryText(report, copy)}</small>
            </div>
          ))}
          {!reports.length ? <p>{copy("no_pronunciation_history", "История появится после голосовых ответов.")}</p> : null}
        </div>
      </section>
    </div>
  );
}

function PronunciationHeatmapToken({
  item,
  index,
  user,
  copy,
}: {
  item: PronunciationProblem;
  index: number;
  user: UserProfile;
  copy: (key: string, fallback: string) => string;
}) {
  const label = pronunciationProblemLabel(item, copy);
  const issue = cleanAppText(item.issue || "");
  const tip = cleanAppText(item.tip || "");
  return (
    <div className="heatmap-token-v2" data-intensity={index % 3}>
      <strong>{label.word}</strong>
      {label.confidence ? <small>{label.confidence}</small> : null}
      {issue ? <em>{issue}</em> : null}
      {tip ? <span>{tip}</span> : null}
    </div>
  );
}

function buildOfflineDeck(vocabulary: VocabularyItem[], mistakes: MistakeItem[], phrasebook: PhrasebookItem[] = []): OfflineDeckItem[] {
  const words = vocabulary.slice(0, 20).map((item) => ({
    id: `vocab-${item.id || item.word}`,
    title: item.word,
    answer: item.translation,
    example: item.example || item.context,
    source: "vocabulary" as const,
  }));
  const repairs = mistakes.slice(0, 20).map((item, index) => ({
    id: `mistake-${item.review_id || (item.index ?? index)}`,
    title: item.word || item.context || "",
    answer: item.correction,
    example: item.explanation,
    source: "mistakes" as const,
  }));
  const phrases = phrasebook.slice(0, 30).map((item) => ({
    id: `phrase-${item.id}`,
    title: item.phrase,
    answer: item.translation || item.note,
    example: item.source,
    source: "phrasebook" as const,
  }));
  return [...words, ...phrases, ...repairs].filter((item) => item.title);
}

function offlineSourceExportLabel(source: OfflineDeckItem["source"]) {
  if (source === "vocabulary") return "Words";
  if (source === "phrasebook") return "Notes";
  return "Mistakes";
}

function offlineSourceUiLabel(source: OfflineDeckItem["source"], copy: (key: string, fallback: string) => string) {
  if (source === "vocabulary") return copy("words", "Слова");
  if (source === "phrasebook") return copy("phrasebook", "Заметки");
  return copy("mistakes", "Ошибки");
}

function formatOfflineDeckTxt(deck: OfflineDeckItem[], copy: (key: string, fallback: string) => string) {
  if (!deck.length) return copy("no_offline_cards", "No offline cards yet.");
  return deck
    .map((item, index) => {
      const lines = [
        `${index + 1}. ${item.title}`,
        `Source: ${offlineSourceExportLabel(item.source)}`,
      ];
      if (item.answer) lines.push(`Answer: ${item.answer}`);
      if (item.example) lines.push(`Example: ${item.example}`);
      return lines.join("\n");
    })
    .join("\n\n");
}

function OfflineDecksView({ vocabulary, mistakes, phrasebook, loadVocabulary, loadMistakes, busy, copy, session, user }: ViewRendererProps) {
  const owner = asText(session.account?.login || user.telegram_account?.id);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const deckKey = `poliglot-offline-deck-v2:${owner}`;
  const [deck, setDeck] = useState<OfflineDeckItem[] | null>(() => {
    try {
      if (!owner) return null;
      const saved = JSON.parse(localStorage.getItem(deckKey) || "null");
      return Array.isArray(saved) ? saved : null;
    } catch {
      return null;
    }
  });
  const [page, setPage] = useState(0);
  const sourceDeck = deck ?? buildOfflineDeck(vocabulary, mistakes, phrasebook);
  const visibleDeck = sourceDeck;
  const ru = languageCode(user.interface_language) === "ru";
  const [saved, setSaved] = useState(() => offlineCardIDs(owner));
  const [selection, setSelection] = useState<string[] | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const eligible = visibleDeck.filter(item => item.answer?.trim());
  const persist = (items: OfflineDeckItem[], ids: string[] | null) => {
    const chosen = items.filter(item => item.answer?.trim() && (!ids || ids.includes(item.id))).slice(0, 100);
    if (!saveOfflineCards(owner, chosen)) {
      setSaveError(true);
      return;
    }
    setSaved(chosen.map(item => item.id));
    setSelection(null);
    setSaveError(false);
  };
  const updateCatalog = (items: OfflineDeckItem[], ids: string[] | null) => {
    try {
      if (!owner) return;
      localStorage.setItem(deckKey, JSON.stringify(items));
      setDeck(items);
      persist(items, ids);
    } catch {
      setSaveError(true);
    }
  };
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(visibleDeck.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pagedDeck = visibleDeck.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const offlineSections = (["vocabulary", "phrasebook", "mistakes"] as const)
    .map((source) => ({
      source,
      label: offlineSourceUiLabel(source, copy),
      items: pagedDeck.filter((item) => item.source === source),
    }))
    .filter((section) => section.items.length > 0);
  useEffect(() => {
    setPage(0);
  }, [deck?.length]);
  const refreshDeck = async () => {
    setRefreshing(true);
    try {
      const options = { navigate: false, requireItems: true };
      const [words, repairs] = await Promise.all([loadVocabulary(0, options), loadMistakes(options)]);
      if (!mounted.current) return;
      const next = buildOfflineDeck(words, repairs, phrasebook);
      if (!next.length && saved?.length) {
        setSaveError(true);
        return;
      }
      updateCatalog(next, saved);
    } catch {
      setSaveError(true);
    } finally {
      setRefreshing(false);
    }
  };
  const removeDeckItem = (itemId: string) => {
    const next = sourceDeck.filter((item) => item.id !== itemId);
    updateCatalog(next, saved ?? []);
  };
  const downloadDeck = (format: "txt" | "json") => {
    const exportDeck = visibleDeck;
    const content = format === "txt" ? formatOfflineDeckTxt(exportDeck, copy) : JSON.stringify(exportDeck, null, 2);
    const blob = format === "txt"
      ? new Blob(["\uFEFF", content], { type: "text/plain;charset=utf-8" })
      : new Blob([content], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `poliglot-offline-deck.${format}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="offline-decks-v2">
      <section className="v2-panel offline-deck-list-v2">
        <div className="offline-deck-head-v2">
          <div className="offline-deck-summary-v2">
            <span className="eyebrow">{ru ? "Все карточки" : copy("cards", "Cards")}</span>
            <h2>{visibleDeck.length ? `${visibleDeck.length} ${copy("cards", "cards")}` : copy("no_offline_cards", "Пока нет карточек.")}</h2>
          </div>
          <div className="offline-hero-v2">
            <span className="eyebrow"><WifiOff size={15} />{copy("offline_decks", "Offline decks")}</span>
            <h2>{copy("offline_decks_title", "PWA mini-decks для повторения")}</h2>
            <p>{copy("offline_decks_body", "Мини-колоды сохраняются в браузере и доступны без Telegram. Service worker кэширует web shell.")}</p>
            <div className="home-insights-v2__actions">
              <Button onClick={() => void refreshDeck()} disabled={refreshing || selection !== null || busy === "vocabulary" || busy === "mistakes"}><Repeat2 size={16} />{copy("refresh_deck", "Обновить колоду")}</Button>
              <Button variant="outline" onClick={() => downloadDeck("txt")} disabled={!visibleDeck.length}><Download size={16} />TXT</Button>
              <Button variant="outline" onClick={() => downloadDeck("json")} disabled={!visibleDeck.length}><Download size={16} />JSON</Button>
            </div>
          </div>
        </div>
        <div className="offline-picker" data-editing={selection !== null}>
          <span role="status">{selection ? (ru ? "Выбрано" : "Selected") : (ru ? "Для повтора без сети" : "For offline review")} · {selection?.length ?? saved?.length ?? 0} / 100</span>
          {selection ? <>
            <Button variant="outline" onClick={() => setSelection(eligible.slice(0, 100).map(item => item.id))}>{ru ? "Выбрать все" : "Select all"}</Button>
            <Button variant="outline" onClick={() => setSelection([])}>{ru ? "Снять выбор" : "Deselect all"}</Button>
            <Button variant="ghost" onClick={() => { setSelection(null); setSaveError(false); }}>{ru ? "Отмена" : "Cancel"}</Button>
            <Button onClick={() => updateCatalog(visibleDeck, selection)}>{ru ? "Сохранить" : "Save"}</Button>
          </> : <Button variant="outline" disabled={refreshing || !eligible.length || !owner || busy === "vocabulary" || busy === "mistakes"}
            onClick={() => setSelection(eligible.filter(item => saved?.includes(item.id)).map(item => item.id))}>
            {ru ? "Выбрать карточки" : "Choose cards"}
          </Button>}
          {saveError && <p role="alert">{ru ? "Не удалось сохранить колоду. Попробуйте ещё раз." : "Could not save the deck. Please try again."}</p>}
        </div>
        <div className="offline-pagination-v2">
          <span>{copy("showing_cards_page", "Показано по 10")}: {visibleDeck.length ? `${safePage + 1}/${totalPages}` : "0/0"}</span>
          <div>
            <Button variant="outline" size="sm" disabled={safePage <= 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>{copy("back", "Назад")}</Button>
            <Button variant="outline" size="sm" disabled={safePage + 1 >= totalPages} onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))}>{copy("offline_next_page", "Вперёд")}</Button>
          </div>
        </div>
        <div className="offline-deck-sections-v2">
          {offlineSections.map((section) => (
            <section className="offline-deck-section-v2" data-source={section.source} key={section.source}>
              <div className="offline-deck-section-v2__head">
                <strong>{section.label}</strong>
                <span>{section.items.length} {copy("cards", "cards")}</span>
              </div>
              <div className="offline-deck-grid-v2">
                {section.items.map((item) => (
                  <article key={item.id} data-source={item.source}>
              {selection && <label className="offline-pick-card">
                <input type="checkbox" checked={selection.includes(item.id)}
                  aria-label={item.title}
                  disabled={!item.answer?.trim() || (selection.length >= 100 && !selection.includes(item.id))}
                  onChange={event => setSelection(event.target.checked ? [...selection, item.id] : selection.filter(id => id !== item.id))} />
                {item.answer?.trim() ? (ru ? "Без сети" : "Offline") : (ru ? "Нет ответа" : "No answer")}
              </label>}
              <small>{offlineSourceUiLabel(item.source, copy)}</small>
              <strong>{item.title}</strong>
              {item.answer ? <span>{item.answer}</span> : null}
              {item.example ? <p>{item.example}</p> : null}
              {!selection && <Button
                className="offline-card-delete-v2"
                variant="ghost"
                size="sm"
                type="button"
                disabled={refreshing}
                onClick={() => removeDeckItem(item.id)}
                aria-label={copy("delete_card", "Удалить карточку")}
              >
                <Trash2 size={15} />
              </Button>}
                  </article>
                ))}
              </div>
            </section>
          ))}
          {!visibleDeck.length ? <p className="empty-copy">{copy("no_offline_cards", "Пока нет карточек.")}</p> : null}
        </div>
      </section>
    </div>
  );
}

function WeeklyTransferExample({ user, session }: { user: UserProfile; session: SessionData }) {
  const owner = asText(session.account?.login || user.telegram_account?.id || "guest", "guest");
  if (owner === "guest") return null;
  try {
    const raw = localStorage.getItem(`neriva-transfer-example:${owner}:${user.learning_language}`);
    const value = raw ? JSON.parse(raw) : null;
    const now = Date.now();
    if (typeof value?.answer !== "string" || typeof value.time !== "number" || value.time > now || value.time < now - 7 * 24 * 60 * 60 * 1000) return null;
    return <div className="weekly-transfer-example">
      <h3>{languageCode(user.interface_language) === "ru" ? "Ваш удачный ответ за неделю" : "Your successful answer this week"}</h3>
      <p lang={user.learning_language} dir="auto">{value.answer}</p>
    </div>;
  } catch {
    return null;
  }
}

function TeacherDashboardView({ user, session, vocabulary, mistakes, copy, aiTutorStep, activeLessonTaskId, busy, restartTutorLesson, startMistakePractice }: ViewRendererProps) {
  const [transferProgress, setTransferProgress] = useState<{ scope: string; completed: number; recent: number | null } | null>(null);
  const transferScope = JSON.stringify([session.account?.login, user.telegram_account?.id, user.learning_language]);
  const transferCompleted = transferProgress?.scope === transferScope ? transferProgress.completed : null;
  const recentTransfers = transferProgress?.scope === transferScope ? transferProgress.recent : null;
  const russian = languageCode(user.interface_language) === "ru";
  useEffect(() => {
    if (!session.authenticated) return;
    const controller = new AbortController();
    void api<{ completed: number; completed_last_7_days?: number }>("/api/mistakes/transfer", { signal: controller.signal }).then(({ completed, completed_last_7_days: recent }) => {
      if (!controller.signal.aborted && Number.isInteger(completed) && completed >= 0) {
        setTransferProgress({
          scope: transferScope,
          completed,
          recent: typeof recent === "number" && Number.isInteger(recent) && recent >= 0 && recent <= completed ? recent : null,
        });
      }
    }).catch(() => {
      if (!controller.signal.aborted) setTransferProgress(null);
    });
    return () => controller.abort();
  }, [session.authenticated, transferScope]);
  const learnedWords = Number(user.learned_words || vocabulary.length || 0);
  const lessonCount = Number(user.lesson_count || user.lessons_today || 0);
  const practiceCount = Number(user.practice_count || user.practice_today || 0);
  const reviewCount = Number(user.word_game_count || 0);
  const voiceCount = Number(user.voice_today || 0);
  const mistakeCount = Number(user.mistakes || mistakes.length || 0);
  const weekLessons = habitWeekTotal(user.habit_log, "lessons") || Number(user.lessons_today || 0);
  const weekPractice = habitWeekTotal(user.habit_log, "practice") || Number(user.practice_today || 0);
  const weekVoice = habitWeekTotal(user.habit_log, "voice") || Number(user.voice_today || 0);
  const weeklyBalance = [
    { label: copy("words_learned", "Слов изучено"), value: Math.min(learnedWords, 70), goal: 70 },
    { label: copy("phrases_practiced", "Фраз отработано"), value: weekPractice, goal: weeklyGoalFromDailyLimit(user.practice_limit, 2) },
    { label: copy("lessons_completed", "Уроков пройдено"), value: weekLessons, goal: weeklyGoalFromDailyLimit(user.lesson_limit, 1) },
    { label: copy("review_rounds", "Повторений"), value: Math.min(reviewCount, 56), goal: 56 },
    { label: copy("voice_attempts", "Озвучено"), value: weekVoice, goal: weeklyGoalFromDailyLimit(user.voice_limit, 1) },
  ].map((metric) => ({
    ...metric,
    value: Math.max(0, Math.round(Number(metric.value || 0))),
    goal: Math.max(1, Math.round(Number(metric.goal || 1))),
  }));
  const learningMetrics = [
    { label: copy("words_learned", "Слов изучено"), value: learnedWords, icon: Brain },
    { label: copy("phrases_practiced", "Фраз отработано"), value: practiceCount, icon: MessageCircle },
    { label: copy("lessons_completed", "Уроков пройдено"), value: lessonCount, icon: BookOpen },
    { label: copy("review_rounds", "Повторений"), value: reviewCount, icon: Repeat2 },
    { label: copy("voice_attempts", "Озвучено"), value: voiceCount, icon: Volume2 },
    { label: copy("mistakes_repaired", "Ошибок в работе"), value: mistakeCount, icon: Search },
    ...(transferCompleted === null ? [] : [{
      label: russian ? "Новых ситуаций отработано" : "New situations practised",
      value: transferCompleted,
      icon: CheckCircle,
      detail: recentTransfers === null ? null : russian ? `За последние 7 дней: ${compactNumber(recentTransfers)}` : `Last 7 days: ${compactNumber(recentTransfers)}`,
    }]),
  ];
  const activityRows = [
    { label: copy("lessons_today", "Lessons today"), value: user.lessons_today, max: user.lesson_limit },
    { label: copy("practice_today", "Practice today"), value: user.practice_today, max: user.practice_limit },
    { label: copy("voices_today", "Voice messages today"), value: user.voice_today, max: user.voice_limit },
  ];
  return (
    <div className="teacher-dashboard-v2">
      <section className="v2-panel dashboard-hero-v2">
        <span className="eyebrow"><BarChart3 size={15} />{copy("dashboard", "Dashboard")}</span>
        <h2>{session.account?.login || "NERIVA learner"}</h2>
        <p>{copy("dashboard_learning_body", "Сводка только по обучению и активности: слова, уроки, разговорная практика, голосовые попытки и повторения.")}</p>
      </section>
      <section className="v2-panel dashboard-grid-v2 dashboard-grid-v2--learning">
        <Metric label="XP" value={compactNumber(user.xp || 0)} />
        <Metric label={copy("level_label", "Level")} value={`${user.level || "A1"} / ${user.xp_level || 1}`} />
        <Metric label={copy("premium", "Premium")} value={user.premium ? prettyDate(user.premium_until) : copy("base_plan", "Basic")} />
        <Metric label={copy("referrals", "Referrals")} value={user.referral_count || 0} />
      </section>
      <section className="v2-panel dashboard-learning-v2">
        <span className="eyebrow">{copy("learning_activity", "Learning activity")}</span>
        <h2>{copy("progress_without_leaderboard", "Учебный прогресс")}</h2>
        <div className="dashboard-learning-v2__grid">
          {learningMetrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <article key={metric.label}>
                <Icon size={18} />
                <span>{metric.label}</span>
                <strong>{compactNumber(metric.value)}</strong>
                {"detail" in metric && metric.detail ? <small>{metric.detail}</small> : null}
              </article>
            );
          })}
        </div>
      </section>
      <section className="v2-panel dashboard-activity-v2">
        <span className="eyebrow">{copy("activity", "Activity")}</span>
        <h2>{copy("today", "Today")}</h2>
        {activityRows.map((row) => <Meter key={row.label} label={row.label} value={row.value} max={row.max} />)}
      </section>
      <section className="v2-panel dashboard-rhythm-v2">
        <span className="eyebrow">{copy("weekly_rhythm", "Weekly rhythm")}</span>
        <h2>{copy("training_balance", "Баланс тренировки")}</h2>
        {session.authenticated && <WeeklyTransferExample key={transferScope} user={user} session={session} />}
        <div className="dashboard-rhythm-v2__bars">
          {weeklyBalance.map((metric) => (
            <span key={metric.label} style={{ "--bar": `${Math.min(100, Math.round((metric.value / metric.goal) * 100))}%` } as CSSProperties}>
              <small>{metric.label}<em>{metric.value}/{metric.goal}</em></small>
              <b />
            </span>
          ))}
        </div>
        {session.authenticated && (
          <TodayReview
            key={transferScope}
            compact
            interfaceLanguage={user.interface_language}
            canStart={Boolean(user.premium)}
            hasActiveLesson={Boolean(activeLessonTaskId || (user.premium && aiTutorStep && aiTutorStep.stage !== "complete" && aiTutorStep.kind !== "complete"))}
            busy={busy === "lesson" || busy === "tutor" || busy === "mistake-practice"}
            start={restartTutorLesson}
            startMistakePractice={startMistakePractice}
          />
        )}
      </section>
    </div>
  );
}
function ChatWorkView({
  cardKey = "",
  mode,
  lessonFeedbackScope,
  lessonTextRetry,
  messages,
  activeLessonTaskId,
  draft,
  setDraft,
  voiceFile,
  imageFile,
  setVoiceFile,
  setImageFile,
  startLesson,
  submitLesson,
  submitPractice,
  startShadowing,
  submitShadowing,
  submitPronunciation,
  shadowingTarget,
  busy,
  copy,
  user,
  savePhrase,
  isPhraseSaved,
  setView,
  loadMistakes,
}: Pick<ViewRendererProps, "lessonFeedbackScope" | "lessonTextRetry" | "messages" | "activeLessonTaskId" | "draft" | "setDraft" | "voiceFile" | "imageFile" | "setVoiceFile" | "setImageFile" | "startLesson" | "submitLesson" | "submitPractice" | "startShadowing" | "submitShadowing" | "shadowingTarget" | "busy" | "copy" | "user" | "savePhrase" | "isPhraseSaved" | "setView" | "loadMistakes"> & Partial<Pick<ViewRendererProps, "submitPronunciation">> & { cardKey?: string; mode: "lesson" | "practice" | "shadowing" }) {
  const isLesson = mode === "lesson";
  const isPractice = mode === "practice";
  const isShadowing = mode === "shadowing";
  const submit = isLesson ? submitLesson : isPractice ? submitPractice : submitShadowing;
  const scopedMessages = messages.filter((message) =>
    message.meta === mode &&
    (!isLesson || !message.details?.lesson_feedback_scope || message.details.lesson_feedback_scope === lessonFeedbackScope),
  );
  const lessonHasActiveTask = isLesson && Boolean(activeLessonTaskId);
  const completedMessage = isLesson && !lessonHasActiveTask
    ? scopedMessages.find((message) => message.tone === "success" && Boolean(message.details?.task_id))
    : undefined;
  const completedAnswer = completedMessage?.details;
  const interfaceCode = normalizeAppLocale(user.interface_language);
  const feedbackLocale = interfaceCode === "ru" || interfaceCode === "en" ? interfaceCode : null;
  const learnerAnswer = recordField(completedAnswer ?? {}, ["learner_answer", "transcript"]);
  const focusedCorrection = feedbackLocale && completedAnswer?.lesson_answer_format === "text"
    ? pickOrdinaryLessonCorrection(learnerAnswer, completedAnswer.mistakes)
    : null;
  const shadowingTitle = copy("listening_phrase", "Listening phrase");
  const visibleMessages = isShadowing
    ? scopedMessages.filter((message) => !(message.title === shadowingTitle && cleanAppText(message.body).trim() === cleanAppText(shadowingTarget).trim()))
    : focusedCorrection && completedMessage
      ? scopedMessages.filter((message) => message.id !== completedMessage.id &&
        !(message.role === "user" && message.details?.task_id === completedAnswer?.task_id))
      : scopedMessages;
  const showOutput = !isShadowing || visibleMessages.length > 0;
  const practiceEmpty = isPractice && !visibleMessages.length;
  const phraseCandidates = isLesson || isPractice || isShadowing ? phraseCandidatesFromMessages(scopedMessages, user.learning_language || "") : [];
  const lessonMistakes = recordMistakes(completedAnswer?.mistakes);
  const legacyMistake = completedAnswer?.lesson_answer_format === "text" && feedbackLocale ? {} : lessonMistakes[0] ?? {};
  const reviewPhrase = focusedCorrection?.example || recordField(legacyMistake, ["correction"]) ||
    recordField(completedAnswer ?? {}, ["correction", "model_phrase"]);
  const primaryExplanation = recordField(legacyMistake, ["explanation"]) || recordField(completedAnswer ?? {}, ["explanation"]);
  const lessonComposerLocked = isLesson && !lessonHasActiveTask;
  const summaryRef = useRef<HTMLElement>(null);
  const wasAnswering = useRef(lessonHasActiveTask);
  useLayoutEffect(() => {
    const justFinished = wasAnswering.current && !lessonHasActiveTask && Boolean(completedAnswer);
    wasAnswering.current = lessonHasActiveTask;
    if (!justFinished || !summaryRef.current) return;
    summaryRef.current.focus({ preventScroll: true });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    summaryRef.current.scrollIntoView({ block: "start", behavior: reduced ? "instant" : "smooth" });
  }, [lessonHasActiveTask, completedAnswer]);
  const textareaRef = useAutoResizeTextarea(draft);
  const answerLabel = copy("lesson_answer", "Lesson answer");
  return (
    <div className={cn("chat-workspace", `chat-workspace--${mode}`, isShadowing && !visibleMessages.length && "chat-workspace--single")} data-work-mode={mode}>
      {isPractice && <TextPractice key={cardKey} cardKey={cardKey} russian={languageCode(user.interface_language) === "ru"} />}
      {lessonHasActiveTask ? (
        <div className="lesson-answer-shortcut">
          <Button type="button" variant="outline" onClick={() => {
            const field = textareaRef.current;
            field?.focus({ preventScroll: true });
            field?.scrollIntoView({ block: "center", inline: "nearest" });
          }}>
            <PenLine aria-hidden="true" size={16} />
            {copy("lesson_jump_to_answer", answerLabel)}
          </Button>
        </div>
      ) : null}
      {showOutput ? (
        <div className="chat-workspace__output">
          {isLesson && !visibleMessages.length && !completedAnswer ? (
            <section className="v2-panel lesson-empty-v2">
              <span className="eyebrow">{copy("new_lesson_title", "New lesson")}</span>
              <h2>{copy("lesson_waiting_title", "Нажмите «Новый урок»")}</h2>
              <p>{copy("lesson_waiting_body", "Задание появится здесь и не будет перезапускаться при переходе между вкладками.")}</p>
              <Button type="button" onClick={() => void startLesson()} disabled={busy === "lesson"}>
                {busy === "lesson" ? <Spinner size="small" className="button-spinner-v2" /> : <BookOpen size={16} />}
                {copy("new_lesson", "Новый урок")}
              </Button>
            </section>
          ) : practiceEmpty ? (
            <section className="v2-panel practice-empty-v2">
              <span className="eyebrow">{copy("practice", "Практика")}</span>
              <h2>{copy("practice_empty_title", "Напишите фразу для проверки")}</h2>
              <p>{copy("practice_empty_body", "Отправьте короткий текст, вопрос или фото, и AI предложит исправление и пример.")}</p>
            </section>
          ) : (
            <>
              {visibleMessages.length > 0 && <ChatPanel messages={visibleMessages} copy={copy} targetLanguage={user.learning_language} />}
              {completedAnswer ? (
                <section className="v2-panel lesson-result-summary" ref={summaryRef} tabIndex={-1} aria-labelledby="lesson-result-title">
                  <h2 id="lesson-result-title">{copy("tutor_lesson_complete", "Lesson complete")}</h2>
                  {focusedCorrection && feedbackLocale ? (
                    <LessonTextFeedback key={completedMessage?.id} answer={learnerAnswer} correction={focusedCorrection}
                      feedback={completedMessage?.body} locale={feedbackLocale} language={user.learning_language}
                    serverRetry={lessonTextRetry && lessonTextRetry.messageId === completedMessage?.id ? lessonTextRetry : undefined} />
                  ) : (
                    <>
                      <p>{reviewPhrase ? copy("lesson_review_tomorrow", "Try saying the corrected phrase from memory tomorrow.") : copy("lesson_review_tomorrow_generic", "Tomorrow, try answering this task again from memory.")}</p>
                      {learnerAnswer && <p>{copy("you", "Your answer")}: <span lang={user.learning_language} dir="auto">{learnerAnswer}</span></p>}
                      {primaryExplanation && <p dir="auto">{primaryExplanation}</p>}
                    </>
                  )}
                  {reviewPhrase && <AudioActionRow clips={[{ label: copy("correct_variant", "Correct variant"), text: reviewPhrase, targetLanguage: user.learning_language, showText: !focusedCorrection }]} />}
                  {reviewPhrase && submitPronunciation && user.premium && (
                    <LessonVoiceRetry
                      key={String(completedAnswer.task_id) + reviewPhrase}
                      phrase={reviewPhrase}
                      user={user}
                      copy={copy}
                      voiceFile={voiceFile}
                      setVoiceFile={setVoiceFile}
                      check={submitPronunciation}
                      busy={busy === "pronunciation"}
                    />
                  )}
                  {!focusedCorrection && lessonMistakes.length > 1 && <details>
                    <summary>{copy("mistakes", "Mistakes")} · {lessonMistakes.length - 1}</summary>
                    <ul>{lessonMistakes.slice(1).map((mistake, index) => (
                      <li key={index} dir="auto">{recordField(mistake, ["correction"])} {recordField(mistake, ["explanation"])}</li>
                    ))}</ul>
                  </details>}
                  <div className="lesson-result-summary__actions">
                    {lessonMistakes.length ? <Button type="button" variant="outline" disabled={busy === "mistakes"} onClick={() => void loadMistakes()}>{copy("mistakes", "Mistakes")}</Button> : null}
                    <Button type="button" variant="outline" onClick={() => setView("word-game")}>{copy("word_game", "Review")}</Button>
                    <Button className="lesson-panel-next-v2" type="button" onClick={() => void startLesson()} disabled={busy === "lesson"}>
                      {busy === "lesson" ? <Spinner size="small" className="button-spinner-v2" /> : <BookOpen size={16} />}
                      {copy("ai_tutor_next_lesson", "Next lesson")}
                    </Button>
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {!lessonComposerLocked ? (
        <section className="v2-panel composer-panel-v2">
          {isShadowing && shadowingTarget ? (
            <div className="task-box-v2">
              <span>{copy("spoken_model", "Spoken model")}</span>
              <AudioActionRow compact clips={[{ label: copy("spoken_model", "Spoken model"), text: shadowingTarget, showText: false }]} />
              <Button className="task-box-v2__next" variant="outline" size="sm" type="button" onClick={() => void startShadowing()} disabled={busy === "shadowing"}>
                <ChevronRight size={16} />
                {copy("next_phrase", "Next phrase")}
              </Button>
            </div>
          ) : null}
            <div className="panel-head composer-panel-head-v2">
              <span className="eyebrow">{copy("input", "Input")}</span>
              <h2>{isLesson ? copy("lesson_answer", "Lesson answer") : isPractice ? copy("practice", "Practice") : copy("listening_answer", "Listening answer")}</h2>
            </div>
            <div className="composer-textarea-shell-v2">
              <textarea
                ref={textareaRef}
                aria-label={isLesson ? answerLabel : undefined}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void submit();
                  }
                }}
                placeholder={isPractice ? copy("practice_prompt", "Write a phrase, question, or short text for practice.") : isShadowing ? copy("listening_placeholder", "Type the phrase if voice is unavailable.") : copy("lesson_answer_placeholder", "Write your answer to the active lesson.")}
              />
              <Button className="composer-submit-v2" onClick={() => void submit()} disabled={busy === mode} aria-label={copy("send", "Send")}>
                {busy === mode ? <Spinner size="small" className="button-spinner-v2" /> : <Send size={18} />}
                <span>{copy("send", "Send")}</span>
              </Button>
            </div>
            <FileControls voiceFile={voiceFile} imageFile={imageFile} setVoiceFile={setVoiceFile} setImageFile={setImageFile} allowImage={isPractice} user={user} copy={copy} />
            {phraseCandidates.length ? <PhraseQuickSave candidates={phraseCandidates} savePhrase={savePhrase} isPhraseSaved={isPhraseSaved} copy={copy} /> : null}
        </section>
      ) : null}
    </div>
  );
}

function audioClipsFrom(details: ApiRecord | undefined, body: string, copy: (key: string, fallback: string) => string) {
  if (!details) return [];
  const spokenModelLabel = copy("spoken_model", "Spoken model");
  const questionAudioLabel = copy("question_audio", "Question audio");
  const clips = [
    { label: spokenModelLabel, text: recordField(details, ["correction_audio_text", "target", "phrase"]) },
    { label: questionAudioLabel, text: recordField(details, ["question_audio_text", "prompt"]) },
  ].filter((clip) => clip.text && !(clip.label === spokenModelLabel && body.includes(`${spokenModelLabel}: ${clip.text}`)));
  return clips.filter((clip, index, all) => all.findIndex((other) => other.text === clip.text) === index);
}

function ChatPanel({ messages, copy, targetLanguage }: { messages: ChatMessage[]; copy: (key: string, fallback: string) => string; targetLanguage?: string }) {
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [messages[0]?.id]);
  const chatConfig: ChatConfig = {
    leftPerson: { name: "NERIVA", avatar: "/app/assets/neriva-symbol.png" },
    rightPerson: { name: copy("you", "You") },
    targetLanguage,
    messages: messages
      .map((message) => ({
        id: message.id,
        sender: message.role === "user" ? "right" : "left",
        type: "text",
        content: message.body,
        attachments: message.attachments,
        audio: audioClipsFrom(message.details as ApiRecord | undefined, message.body, copy).map((clip) => ({ ...clip, targetLanguage })),
      })),
  };
  return (
    <div className="terminal-chat-v2">
      <ChatComponent config={chatConfig} uiConfig={{ className: "chat-panel-v2" }} />
    </div>
  );
}

function PhraseQuickSave({
  candidates,
  savePhrase,
  isPhraseSaved,
  copy,
}: {
  candidates: Array<{ phrase: string; source: PhrasebookSource; details?: ApiRecord }>;
  savePhrase: (phrase: string, source: PhrasebookSource, details?: ApiRecord) => void;
  isPhraseSaved?: (phrase: string) => boolean;
  copy: (key: string, fallback: string) => string;
}) {
  return (
    <section className="phrase-quick-save-v2">
      <span className="eyebrow"><Bookmark size={14} />{copy("save_to_phrasebook", "Сохранить в заметки")}</span>
      <div className="phrase-quick-save-v2__chips">
        {candidates.slice(0, 4).map((item) => {
          const saved = Boolean(isPhraseSaved?.(item.phrase));
          return (
            <button key={item.phrase} className={cn(saved && "is-saved")} type="button" aria-pressed={saved} onClick={() => savePhrase(item.phrase, item.source, item.details)}>
              <Bookmark size={14} fill={saved ? "currentColor" : "none"} />
              <span>{item.phrase}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function TutorNoteStrip({
  candidates,
  savePhrase,
  isPhraseSaved,
  copy,
}: {
  candidates: Array<{ phrase: string; source: PhrasebookSource; details?: ApiRecord }>;
  savePhrase: (phrase: string, source: PhrasebookSource, details?: ApiRecord) => void;
  isPhraseSaved?: (phrase: string) => boolean;
  copy: (key: string, fallback: string) => string;
}) {
  return (
    <section className="tutor-note-strip-v2" aria-label={copy("save_to_phrasebook", "Save to notes")}>
      <span className="tutor-note-strip-v2__label"><Bookmark size={14} />{copy("save_to_phrasebook", "Save to notes")}</span>
      <div className="tutor-note-strip-v2__chips">
        {candidates.map((item) => {
          const saved = Boolean(isPhraseSaved?.(item.phrase));
          return (
            <button key={`${item.source}-${item.phrase}`} className={cn(saved && "is-saved")} type="button" aria-pressed={saved} onClick={() => savePhrase(item.phrase, item.source, item.details)}>
              <Bookmark size={14} fill={saved ? "currentColor" : "none"} />
              <span>{item.phrase}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function RecordDetails({
  record,
  copy,
  user,
  showContext = true,
  showExampleText = true,
  showWordAudio = true,
  showAudio = true,
  showMistakes = true,
}: {
  record: ApiRecord;
  copy: (key: string, fallback: string) => string;
  user?: UserProfile;
  showContext?: boolean;
  showExampleText?: boolean;
  showWordAudio?: boolean;
  showAudio?: boolean;
  showMistakes?: boolean;
}) {
  const p = pronunciationFrom(record);
  const mistakes = showMistakes ? recordMistakes(record.mistakes) : [];
  const example = recordField(record, ["example"]);
  const translation = recordField(record, ["translation"]);
  const exampleTranslation = recordField(record, ["example_translation", "exampleTranslation", "context_translation", "translation_ru"]);
  const context = showContext ? recordField(record, ["context"]) : "";
  const wordId = recordField(record, ["word_id"]);
  const word = recordField(record, ["word"]);
  const correctionAudio = recordField(record, ["correction_audio_text", "correction"]);
  const promoted = recordField(record, ["promoted_to"]);
  const score = recordField(record, ["score"]);
  const maxScore = recordField(record, ["max_score", "max"]) || "100";
  const audioClips = showAudio
    ? ([
        showWordAudio && wordId && word ? { label: copy("word", "Word"), text: word, wordId } : null,
        example ? { label: copy("example", "Example"), text: example } : null,
        correctionAudio && !word ? { label: copy("correct_variant", "Correct variant"), text: correctionAudio } : null,
      ].filter(Boolean) as Array<{ label: string; text: string; wordId?: string }>)
    : [];
  const showWordTranslation = Boolean(word && translation && !samePhrasebookText(word, translation));
  const showExampleTranslation = Boolean(example && exampleTranslation && !samePhrasebookText(example, exampleTranslation));
  const reportUser = user || ({ interface_language: "ru" } as UserProfile);
  if (!p && !mistakes.length && !example && !context && !promoted && !score && !audioClips.length) return null;
  return (
    <section className="record-details-v2">
      {score ? (
        <div className="detail-chip-v2 is-score">
          <span>{copy("score", "Score")}</span>
          <strong>{score}/{maxScore}</strong>
        </div>
      ) : null}
      {promoted ? (
        <div className="detail-chip-v2">
          <span>{copy("level_updated", "Level updated")}</span>
          <strong>{promoted}</strong>
        </div>
      ) : null}
      {context ? <p><strong>{copy("context", "Context")}:</strong> {context}</p> : null}
      {showWordTranslation || (showExampleText && example) ? (
        <div className="record-audio-text-v2">
          {showWordTranslation ? (
            <p>
              <strong>{copy("word", "Word")}:</strong>
              <span>{word} — {translation}</span>
            </p>
          ) : null}
          {showExampleText && example ? (
            <p>
              <strong>{copy("example", "Example")}:</strong>
              <span>{example}</span>
              {showExampleTranslation ? <em>{exampleTranslation}</em> : null}
            </p>
          ) : null}
        </div>
      ) : null}
      <AudioActionRow clips={audioClips} />
      {mistakes.length ? (
        <div className="detail-list-v2">
          <strong>{copy("mistakes", "Mistakes")}</strong>
          {mistakes.slice(0, 4).map((item, index) => (
            <span key={index}>{cleanAppText(item.word)} → {cleanAppText(item.correction)}</span>
          ))}
        </div>
      ) : null}
      {p ? <PronunciationReport pronunciation={p} user={reportUser} copy={copy} compact /> : null}
    </section>
  );
}

function AudioActionRow({ clips, compact = false }: { clips: Array<{ label: string; text: string; wordId?: string; targetLanguage?: string; showText?: boolean }>; compact?: boolean }) {
  const uniqueClips = clips
    .map((clip) => {
      const generic = /^(Раздел|Section|Mục)$/i.test(cleanAppText(clip.label));
      if (generic && !clip.text && !clip.wordId) return null;
      return generic ? { ...clip, label: "Audio" } : clip;
    })
    .filter((clip): clip is { label: string; text: string; wordId?: string; targetLanguage?: string; showText?: boolean } => clip !== null)
    .filter((clip) => Boolean(clip.text || clip.wordId))
    .filter((clip, index, all) => all.findIndex((other) => other.text === clip.text && other.wordId === clip.wordId) === index);
  if (!uniqueClips.length) return null;
  return (
    <div className="audio-action-row-v2">
      {uniqueClips.map((clip) => (
        <AudioWaveButton key={`${clip.label}-${clip.wordId || clip.text}-${clip.targetLanguage || ""}`} label={clip.label} text={clip.text} wordId={clip.wordId} targetLanguage={clip.targetLanguage} showText={clip.showText} compact={compact} />
      ))}
    </div>
  );
}

function PronunciationReport({ pronunciation, user, copy, compact = false }: { pronunciation: PronunciationAssessment; user: UserProfile; copy: (key: string, fallback: string) => string; compact?: boolean }) {
  const problems = Array.isArray(pronunciation.problem_words) ? pronunciation.problem_words.slice(0, compact ? 8 : 12) : [];
  const phonemes = Array.isArray(pronunciation.phoneme_issues) ? pronunciation.phoneme_issues.slice(0, compact ? 2 : 5) : [];
  const tips = recordList(pronunciation.tips).map((item) => localizePronunciationCoachText(item, user, copy)).filter(Boolean).slice(0, compact ? 2 : 4);
  const diagnostics = [pronunciation.stress, pronunciation.rhythm, pronunciation.intonation].map((item) => localizePronunciationCoachText(item, user, copy)).filter(Boolean).slice(0, compact ? 2 : 3);
  return (
    <div className={cn("pronunciation-report-v2", compact && "is-compact")}>
      <div className="pronunciation-metrics-v2">
        <Metric label={copy("pronunciation_score", "Pronunciation")} value={`${normalizedPronunciationScore(pronunciation)}/100`} />
        <Metric label={copy("accent_strength", "Accent")} value={`${clampPercentScore(pronunciation.accent_strength, true)}/100`} />
        <Metric label={copy("fluency", "Fluency")} value={`${clampPercentScore(pronunciation.fluency, true)}/100`} />
      </div>
      {pronunciation.feedback ? <p>{localizePronunciationCoachText(pronunciation.feedback, user, copy)}</p> : null}
      {diagnostics.length ? (
        <div className="pronunciation-problems-v2">
          <strong>{copy("pronunciation_diagnostics", "Stress / rhythm / intonation")}</strong>
          {diagnostics.map((item) => <span key={item}>{item}</span>)}
        </div>
      ) : null}
      {problems.length ? (
        <div className="pronunciation-problems-v2">
          <strong>{copy("problem_words", "Weak words")}</strong>
          {problems.map((item, index) => {
            const label = pronunciationProblemLabel(item, copy);
            return (
              <span key={`${item.word || item.spoken || index}-${index}`}>
                {label.word}
                {label.confidence ? ` ${label.confidence}` : ""}
                {` - ${pronunciationProblemText(item, user, copy)}`}
              </span>
            );
          })}
        </div>
      ) : null}
      {phonemes.length ? (
        <div className="pronunciation-problems-v2">
          <strong>{copy("pronunciation_phonemes", "Sound details")}</strong>
          {phonemes.map((item, index) => {
            const sounds = [cleanAppText(item.expected_sound), cleanAppText(item.heard_sound)].filter(Boolean).join(" -> ");
            const label = [cleanAppText(item.word), sounds].filter(Boolean).join(": ");
            const tip = localizePronunciationCoachText(item.tip || "", user, copy);
            return <span key={`${label}-${index}`}>{label || copy("pronunciation_sound_focus", "Sound focus")}{tip ? ` - ${tip}` : ""}</span>;
          })}
        </div>
      ) : null}
      {tips.length ? (
        <div className="pronunciation-problems-v2">
          <strong>{copy("pronunciation_tips", "Tips")}</strong>
          {tips.map((tip) => <span key={tip}>{tip}</span>)}
        </div>
      ) : null}
    </div>
  );
}

function ChoiceTrainer({ mode, wordChallenge, wordResult, wordGameResult, startWord, startWordGame, answerWord, answerWordGame, reportWord, savePhrase, isPhraseSaved, busy, copy, user }: ViewRendererProps & { mode: "words" | "word-game" }) {
  const challenge = wordChallenge;
  const [wordReportOpen, setWordReportOpen] = useState(false);
  const [wordReportWord, setWordReportWord] = useState("");
  const [wordReportTranslation, setWordReportTranslation] = useState("");
  const [wordReportComment, setWordReportComment] = useState("");
  const [wordReportError, setWordReportError] = useState("");
  const options = useMemo(
    () => tutorStableShuffle(toChoiceOptions(challenge?.options), `${mode}:${challenge?.prompt || ""}:${challenge?.correct_answer_id || ""}`),
    [mode, challenge?.prompt, challenge?.correct_answer_id, challenge?.options],
  );
  const start = mode === "words" ? startWord : startWordGame;
  const answer = mode === "words" ? answerWord : answerWordGame;
  const result = mode === "words" ? wordResult : wordGameResult;
  const title = mode === "words" ? copy("learn_words", "Learn words") : copy("word_game", "Review game");
  const description = mode === "words"
    ? copy("words_section_hint", "Choose the correct translation, listen to examples, and save useful phrases from new words.")
    : copy("word_game_section_hint", "Review learned words from memory and reinforce the ones that are easy to forget.");
  useEffect(() => {
    if (!challenge && !result && !busy) void start();
  }, [mode, Boolean(challenge), Boolean(result), Boolean(busy)]);
  useEffect(() => {
    setWordReportOpen(false);
    setWordReportError("");
  }, [mode, challenge?.word_id]);
  const canReportWord = mode === "words" && !result && Boolean(challenge?.word_id && challenge?.reportable && !challenge?.empty);
  const openWordReport = () => {
    setWordReportWord(challenge?.word || "");
    setWordReportTranslation(challenge?.translation || challenge?.prompt || "");
    setWordReportComment("");
    setWordReportError("");
    setWordReportOpen(true);
  };
  const submitWordReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const wordId = challenge?.word_id || "";
    const proposedWord = wordReportWord.trim();
    const proposedTranslation = wordReportTranslation.trim();
    if (!wordId || !proposedWord || !proposedTranslation) {
      setWordReportError(copy("ai_tutor_word_report_required", "Fill in the word and translation."));
      return;
    }
    const ok = await reportWord({
      wordId,
      proposedWord,
      proposedTranslation,
      comment: wordReportComment.trim(),
    });
    if (!ok) return;
    setWordReportOpen(false);
    setWordReportWord("");
    setWordReportTranslation("");
    setWordReportComment("");
    void start();
  };
  return (
    <>
      <section className="v2-panel trainer-display">
        <span className="eyebrow">{title}</span>
        <h2>{challenge?.empty ? copy("no_words_ready", "No words ready") : challenge?.prompt || (busy ? copy("loading", "Loading...") : copy("start_new_round", "Start a new round"))}</h2>
        {!result ? <p>{challenge?.context || description}</p> : null}
        {canReportWord ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="word-report-action-v2 tutor-word-report-action-v2"
            onClick={openWordReport}
            disabled={busy === "word-report"}
          >
            <AlertCircle className="h-4 w-4" />
            {copy("ai_tutor_word_report_button", "Сообщить об ошибке")}
          </Button>
        ) : null}
        {result ? <TrainerResultBox result={result} copy={copy} user={user} onNext={() => void start()} savePhrase={savePhrase} isPhraseSaved={isPhraseSaved} /> : null}
        {options.length ? (
          <div className="choice-grid-v2">
            {options.map((option) => (
              <button
                key={option.id}
                type="button"
                className={cn(
                  result?.selectedId === option.id && "is-selected",
                  result?.correctId === option.id && result.tone === "success" && "is-correct",
                  mode === "words" && result?.selectedId === option.id && result.tone === "warning" && "is-wrong",
                )}
                onClick={() => void answer(option.id)}
                disabled={Boolean(busy) || result?.tone === "success"}
              >
                {option.text}
              </button>
            ))}
          </div>
        ) : (
          <div className="trainer-loading-v2">
            <Spinner size="small" show={Boolean(busy || (!challenge && !result))} />
          </div>
        )}
      </section>
      <Dialog open={wordReportOpen} onOpenChange={setWordReportOpen}>
        <DialogContent className="tutor-word-report-dialog-v2">
          <DialogTitle>
            <AlertCircle className="h-5 w-5 tutor-word-report-dialog-v2__icon" />
            {copy("ai_tutor_word_report_title", "Сообщить об ошибке в слове")}
          </DialogTitle>
          <DialogDescription>
            {copy("ai_tutor_word_report_body", "Модератор проверит исправление перед заменой слова.")}
          </DialogDescription>
          <form id="word-report-form-v2" className="tutor-word-report-dialog-v2__body" onSubmit={submitWordReport}>
            <label className="tutor-word-report-field-v2">
              <span>{copy("ai_tutor_word_report_word_label", "Correct word")}</span>
              <input
                value={wordReportWord}
                onChange={(event) => setWordReportWord(event.target.value)}
                maxLength={80}
                autoFocus
              />
            </label>
            <label className="tutor-word-report-field-v2">
              <span>{copy("ai_tutor_word_report_translation_label", "Correct translation")}</span>
              <input
                value={wordReportTranslation}
                onChange={(event) => setWordReportTranslation(event.target.value)}
                maxLength={160}
              />
            </label>
            <label className="tutor-word-report-field-v2">
              <span>{copy("ai_tutor_word_report_comment_label", "Comment")}</span>
              <textarea
                value={wordReportComment}
                onChange={(event) => setWordReportComment(event.target.value)}
                rows={3}
                maxLength={500}
              />
            </label>
            {wordReportError ? <p className="form-error-v2">{wordReportError}</p> : null}
          </form>
          <DialogFooter className="tutor-word-report-dialog-v2__footer">
            <DialogClose asChild>
              <Button type="button" variant="ghost">{copy("cancel", "Cancel")}</Button>
            </DialogClose>
            <Button type="submit" form="word-report-form-v2" disabled={busy === "word-report"}>
              {busy === "word-report" ? copy("loading", "Sending...") : copy("ai_tutor_word_report_submit", "Send report")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function TrainerResultBox({
  result,
  copy,
  user,
  onNext,
  savePhrase,
  isPhraseSaved,
}: {
  result: TrainerResult;
  copy: (key: string, fallback: string) => string;
  user?: UserProfile;
  onNext?: () => void;
  savePhrase?: (phrase: string, source: PhrasebookSource, details?: ApiRecord) => void;
  isPhraseSaved?: (phrase: string) => boolean;
}) {
  const canAdvance = Boolean(result.mode !== "level" && onNext && (result.tone === "success" || (result.record && recordField(result.record, ["gave_up", "word_id"]))));
  const compactWordResult = result.mode === "words" || result.mode === "word-game";
  const compactSpellingResult = result.mode === "spelling";
  const hideSpellingAnswer = compactSpellingResult && result.tone !== "success" && !result.record?.gave_up;
  const spellingAnswer = compactSpellingResult && !hideSpellingAnswer && result.record ? recordField(result.record, ["correct_answer", "word"]) : "";
  const learnedWord = compactWordResult && result.tone === "success" && result.record ? recordField(result.record, ["word", "correct_answer"]) : "";
  const learnedTranslation = compactWordResult && result.record ? recordField(result.record, ["translation", "prompt", "message"]) : "";
  const learnedExample = compactWordResult && result.tone === "success" && result.record ? recordField(result.record, ["example"]) : "";
  const learnedExampleTranslation = compactWordResult && result.record ? recordField(result.record, ["example_translation", "exampleTranslation", "context_translation", "translation_ru"]) : "";
  const learnedWordSaved = Boolean(learnedWord && isPhraseSaved?.(learnedWord));
  const learnedExampleSaved = Boolean(learnedExample && isPhraseSaved?.(learnedExample));
  const compactWordAudioClips = compactWordResult && result.record && result.tone === "success"
    ? ([
        learnedWord ? { label: copy("word", "Word"), text: learnedWord, wordId: recordField(result.record, ["word_id"]) } : null,
        learnedExample ? { label: copy("example", "Example"), text: learnedExample } : null,
      ].filter(Boolean) as Array<{ label: string; text: string; wordId?: string }>)
    : [];
  return (
    <article className={cn("trainer-result-v2", `is-${result.tone}`)}>
      <div>
        <span className="eyebrow">{copy("result", "Result")}</span>
        <h3>{result.title}</h3>
      </div>
      {result.body ? <p>{result.body}</p> : null}
      {learnedWord ? (
        <p className="trainer-correct-word-v2">
          <strong>{copy("word", "Word")}:</strong>
          <span>{learnedWord}</span>
        </p>
      ) : null}
      {spellingAnswer ? (
        <p className="trainer-correct-word-v2">
          <strong>{copy("correct_spelling", "Correct spelling")}:</strong>
          <span>{spellingAnswer}</span>
        </p>
      ) : null}
      {compactWordAudioClips.length ? <AudioActionRow clips={compactWordAudioClips} /> : null}
      {result.record && !compactWordResult && !hideSpellingAnswer ? (
        <RecordDetails
          record={result.record}
          copy={copy}
          user={user}
          showContext={!compactWordResult && !compactSpellingResult}
          showExampleText={!compactSpellingResult}
          showWordAudio={!compactSpellingResult}
          showMistakes={!hideSpellingAnswer}
          showAudio={!(compactWordResult && result.tone !== "success") && !hideSpellingAnswer}
        />
      ) : null}
      {canAdvance ? (
        <Button type="button" onClick={onNext}><ChevronRight size={17} />{copy("next_word", "Next")}</Button>
      ) : null}
      {(learnedWord || learnedExample) && savePhrase ? (
        <section className="phrase-quick-save-v2 trainer-word-save-v2">
          <div className="phrase-quick-save-v2__chips">
            {learnedWord ? (
              <button
                type="button"
                className={cn(learnedWordSaved && "is-saved")}
                aria-pressed={learnedWordSaved}
                aria-label={copy("save_to_phrasebook", "Сохранить в заметки")}
                onClick={() => savePhrase(learnedWord, "word", { ...result.record, translation: learnedTranslation, note: "" })}
              >
                <Bookmark size={14} fill={learnedWordSaved ? "currentColor" : "none"} />
                <span>{learnedWord}</span>
              </button>
            ) : null}
            {learnedExample ? (
              <button
                type="button"
                className={cn(learnedExampleSaved && "is-saved")}
                aria-pressed={learnedExampleSaved}
                aria-label={copy("save_to_phrasebook", "Save to notes")}
                onClick={() => savePhrase(learnedExample, "word", { ...result.record, translation: learnedExampleTranslation, note: learnedWord || learnedTranslation })}
              >
                <Bookmark size={14} fill={learnedExampleSaved ? "currentColor" : "none"} />
                <span>{learnedExample}</span>
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
    </article>
  );
}

function SpellingView({ spellingChallenge, spellingResult, startSpelling, answerSpelling, draft, setDraft, busy, copy, user }: ViewRendererProps) {
  useEffect(() => {
    if (!spellingChallenge && !spellingResult && !busy) void startSpelling();
  }, [Boolean(spellingChallenge), Boolean(spellingResult), Boolean(busy)]);
  return (
    <section className="v2-panel trainer-display">
      <span className="eyebrow">{spellingChallenge?.direction || copy("spelling", "Spelling")}</span>
      <h2>{spellingChallenge?.prompt || (busy ? copy("loading", "Loading...") : copy("start_spelling_drill", "Start a spelling drill"))}</h2>
      {spellingChallenge?.context ? <p>{spellingChallenge.context}</p> : null}
      {spellingChallenge ? (
        <div className="inline-form-v2">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={copy("type_answer", "Type the answer")}
            onKeyDown={(event) => {
              if (event.key === "Enter") void answerSpelling(false);
            }}
          />
          <Button variant="approve" onClick={() => void answerSpelling(false)} disabled={Boolean(busy)}><Check size={17} />{copy("check", "Check")}</Button>
          <Button variant="reject" onClick={() => void answerSpelling(true)} disabled={Boolean(busy)}>{copy("give_up", "I do not know")}</Button>
        </div>
      ) : (
        <div className="trainer-loading-v2">
          <Spinner size="small" show={Boolean(busy || (!spellingChallenge && !spellingResult))} />
        </div>
      )}
      {spellingResult ? <TrainerResultBox result={spellingResult} copy={copy} user={user} onNext={() => void startSpelling()} /> : null}
    </section>
  );
}

function LevelView({ levelQuestion, levelResult, startLevel, answerLevel, busy, copy, user }: ViewRendererProps) {
  const levelOptions = levelQuestion
    ? levelQuestion.options
      .map((option, index) => ({ option, index }))
      .filter(({ option }) => {
        const normalized = cleanAppText(option).trim().toLowerCase();
        return !["i do not know", "i don't know", "idk", "я не знаю", "не знаю"].includes(normalized);
      })
    : [];
  return (
    <section className="v2-panel trainer-display">
      <span className="eyebrow">{levelQuestion ? `${levelQuestion.index + 1} / ${levelQuestion.total}` : copy("assessment", "Assessment")}</span>
      <h2>{levelQuestion?.question || copy("start_level_test", "Start the level test")}</h2>
      <p>{copy("level_help", "Answers update the Go backend profile and keep the active question order stable.")}</p>
      {levelQuestion ? (
        <div className="level-answer-sheet-v2">
          {levelOptions.map(({ option, index }) => (
            <button key={`${option}-${index}`} type="button" onClick={() => void answerLevel(index)} disabled={Boolean(busy)}>
              <span>{String.fromCharCode(65 + index)}</span>
              {option}
            </button>
          ))}
          <Button className="level-answer-skip-v2" variant="outline" type="button" onClick={() => void answerLevel(-1)} disabled={Boolean(busy)}>
            {copy("skip", "Skip")}
          </Button>
        </div>
      ) : (
        <Button onClick={startLevel} disabled={Boolean(busy)}><Play size={18} />{copy("view_level_action", "Start test")}</Button>
      )}
      {levelResult ? <TrainerResultBox result={levelResult} copy={copy} user={user} /> : null}
    </section>
  );
}

function VocabularyView({ vocabulary, vocabularyMeta, loadVocabulary, busy, copy, user }: ViewRendererProps) {
  const russian = languageCode(user.interface_language) === "ru";
  const [printPages, setPrintPages] = useState<Record<number, VocabularyItem[]>>({});
  const printItems = Array.from(new Map(Object.values(printPages).flat().map((item) => [item.id || item.word, item])).values());
  useEffect(() => {
    if (!vocabulary.length && busy !== "vocabulary") void loadVocabulary(0);
  }, []);
  return (
    <section className="v2-panel vocabulary-panel-v2">
      <div className="panel-head">
        <div>
          <span className="eyebrow">{copy("vocabulary", "Vocabulary")}</span>
          <h2>
            {vocabulary.length
              ? `${vocabularyMeta.total} ${copy("words_count", "words")} - ${vocabularyMeta.page + 1}/${vocabularyMeta.total_pages}`
              : copy("no_vocabulary_loaded", "No vocabulary loaded")}
          </h2>
        </div>
        <div className="pagination-v2">
          <MorphingArrowButton
            direction="left"
            label={copy("back", "Back")}
            onClick={() => void loadVocabulary(Math.max(0, vocabularyMeta.page - 1))}
            disabled={busy === "vocabulary" || vocabularyMeta.page <= 0}
            className="vocabulary-arrow-v2"
          />
          <MorphingArrowButton
            direction="right"
            label={copy("next", "Next")}
            onClick={() => void loadVocabulary(vocabularyMeta.page + 1)}
            disabled={busy === "vocabulary" || vocabularyMeta.page + 1 >= vocabularyMeta.total_pages}
            className="vocabulary-arrow-v2"
          />
        </div>
      </div>
      {vocabulary.length > 0 && <WordCardPrint key={vocabularyMeta.page} items={vocabulary} russian={languageCode(user.interface_language) === "ru"} />}
      {vocabularyMeta.total_pages > 1 && vocabulary.length > 0 && (
        <section className="vocabulary-print-collection" aria-label={russian ? "Набор с нескольких страниц" : "Multi-page print set"}>
          <Button type="button" variant="outline" disabled={busy === "vocabulary"} onClick={() => setPrintPages((current) => ({ ...current, [vocabularyMeta.page]: vocabulary }))}>
            {russian ? "Добавить страницу в набор" : "Add this page to the set"}
          </Button>
          {printItems.length > 0 && <>
            <p>{russian ? "Карточек в наборе" : "Cards in the set"}: {printItems.length}</p>
            <Button type="button" variant="outline" onClick={() => setPrintPages({})}>{russian ? "Очистить набор" : "Clear the set"}</Button>
            <WordCardPrint key={JSON.stringify(Object.keys(printPages))} items={printItems} russian={russian} />
          </>}
        </section>
      )}
      <div className="vocabulary-grid-v2">
        {vocabulary.length ? (
          vocabulary.map((item) => (
            <article className="vocabulary-card-v2" key={item.id || item.word}>
              <div>
                <strong>{item.word}</strong>
                {item.translation ? <span>{item.translation}</span> : null}
                {item.example ? <p className="vocabulary-example-v2">{item.example}</p> : item.context ? <p className="vocabulary-example-v2">{item.context}</p> : null}
              </div>
              <AudioWaveButton label={copy("listen", "Listen")} wordId={item.id} text={item.word} targetLanguage={user.learning_language} compact />
            </article>
          ))
        ) : (
          <p className="empty-copy">
            {busy === "vocabulary"
              ? copy("loading", "Loading...")
              : copy("empty_panel", "No items yet. Start the related practice mode to fill this panel.")}
          </p>
        )}
      </div>
    </section>
  );
}

const phrasebookSourceOrder: PhrasebookSource[] = ["word", "lesson", "practice", "roleplay", "shadowing", "mistake", "tool", "manual"];

function phrasebookSourceLabel(source: PhrasebookSource, copy: (key: string, fallback: string) => string, interfaceLanguage: string) {
  const ru = languageCode(interfaceLanguage) === "ru";
  const fallbacks: Record<PhrasebookSource, string> = {
    word: ru ? "Слова" : "Words",
    lesson: ru ? "Уроки" : "Lessons",
    practice: ru ? "Практика" : "Practice",
    roleplay: ru ? "Ролевые" : "Roleplay",
    shadowing: ru ? "Аудирование" : "Listening",
    mistake: ru ? "Ошибки" : "Mistakes",
    tool: ru ? "Инструменты" : "Tools",
    manual: ru ? "Мои" : "Manual",
  };
  return copy(`phrase_source_${source}`, fallbacks[source]);
}

function PhrasebookView({ phrasebook, savePhrase, removePhrase, copy, user }: Pick<ViewRendererProps, "phrasebook" | "savePhrase" | "removePhrase" | "copy" | "user">) {
  const [manualPhrase, setManualPhrase] = useState("");
  const [manualNote, setManualNote] = useState("");
  const [activeSource, setActiveSource] = useState<PhrasebookSource | "all">("all");
  const [page, setPage] = useState(0);
  const pageSize = 10;
  const interfaceLanguage = user.interface_language || "";
  const learningLanguage = user.learning_language || "";
  const filteredPhrasebook = activeSource === "all" ? phrasebook : phrasebook.filter((item) => (item.source || "manual") === activeSource);
  const sourceBlocks = [
    {
      key: "all" as const,
      label: copy("all", languageCode(interfaceLanguage) === "ru" ? "Все" : "All"),
      count: phrasebook.length,
    },
    ...phrasebookSourceOrder.map((source) => ({
      key: source,
      label: phrasebookSourceLabel(source, copy, interfaceLanguage),
      count: phrasebook.filter((item) => (item.source || "manual") === source).length,
    })),
  ];
  const totalPages = Math.max(1, Math.ceil(filteredPhrasebook.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pagedPhrasebook = filteredPhrasebook.slice(safePage * pageSize, safePage * pageSize + pageSize);
  useEffect(() => {
    setPage(0);
  }, [activeSource, phrasebook.length]);
  const addManualPhrase = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const phrase = manualPhrase.trim();
    const note = manualNote.trim();
    const text = phrase || note;
    if (!text) return;
    savePhrase(text, "manual", phrase && note ? { note } : {});
    setManualPhrase("");
    setManualNote("");
  };
  return (
    <div className="phrasebook-view-v2">
      <section className="v2-panel phrasebook-hero-v2">
        <span className="eyebrow"><Bookmark size={15} />{copy("phrasebook", "Phrasebook")}</span>
        <h2>{copy("phrasebook_title", "Избранные фразы из уроков")}</h2>
        <p>{copy("phrasebook_body", "Сохраняйте удачные фразы из уроков и практики, чтобы повторять их как личный разговорник.")}</p>
        <form className="phrasebook-add-v2" onSubmit={addManualPhrase}>
          <input
            value={manualPhrase}
            onChange={(event) => setManualPhrase(event.target.value)}
            placeholder={copy("phrasebook_phrase_placeholder", "Фраза для личного разговорника")}
          />
          <input
            value={manualNote}
            onChange={(event) => setManualNote(event.target.value)}
            placeholder={copy("phrasebook_note_placeholder", "Заметка или перевод")}
          />
          <Button type="submit"><Plus size={16} />{copy("add", "Добавить")}</Button>
        </form>
      </section>
      <section className="v2-panel phrasebook-list-v2">
        <div className="panel-head">
          <div>
            <span className="eyebrow">{copy("saved_phrases", "Saved phrases")}</span>
            <h2>{filteredPhrasebook.length ? `${filteredPhrasebook.length} ${copy("phrases", "phrases")}` : phrasebook.length ? copy("empty_phrasebook_filter", "No notes in this block") : copy("empty_phrasebook", "Phrasebook is empty")}</h2>
          </div>
          <Button variant="outline" onClick={() => void savePhrase(copy("sample_phrase", "Could you say that again, please?"), "manual")}>
            <Bookmark size={16} />
            {copy("add_sample", "Добавить пример")}
          </Button>
        </div>
        <div className="phrasebook-source-filter-v2" role="tablist" aria-label={copy("phrasebook_blocks", "Note blocks")}>
          {sourceBlocks.map((block) => (
            <button
              key={block.key}
              type="button"
              role="tab"
              aria-selected={activeSource === block.key}
              className={activeSource === block.key ? "is-active" : ""}
              onClick={() => setActiveSource(block.key)}
            >
              <span>{block.label}</span>
              <small>{block.count}</small>
            </button>
          ))}
        </div>
        {filteredPhrasebook.length > pageSize ? (
          <div className="offline-pagination-v2 phrasebook-pagination-v2">
            <span>{copy("showing_cards_page", "Показано по 10")}: {filteredPhrasebook.length ? `${safePage + 1}/${totalPages}` : "0/0"}</span>
            <div>
              <Button variant="outline" size="sm" disabled={safePage <= 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>{copy("back", "Назад")}</Button>
              <Button variant="outline" size="sm" disabled={safePage + 1 >= totalPages} onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))}>{copy("next", "Вперёд")}</Button>
            </div>
          </div>
        ) : null}
        <div className="phrasebook-grid-v2">
          {filteredPhrasebook.length ? (
            pagedPhrasebook.map((item) => (
              <article className="phrasebook-card-v2" key={item.id}>
                <small>{phrasebookSourceLabel((item.source || "manual") as PhrasebookSource, copy, interfaceLanguage)} · {prettyDate(item.createdAt || item.created_at)}</small>
                <strong>{item.phrase}</strong>
                <small className="phrasebook-card-v2__group">{(item.source || "manual") === "manual" ? copy("phrasebook_group_my", languageCode(interfaceLanguage) === "ru" ? "Мои заметки" : "My notes") : copy("phrasebook_group_learning", languageCode(interfaceLanguage) === "ru" ? "Из разделов" : "From sections")}</small>
                {item.translation && !samePhrasebookText(item.translation, item.phrase) ? <p>{item.translation}</p> : null}
                {item.note && !samePhrasebookText(item.note, item.phrase) && !samePhrasebookText(item.note, item.translation) ? <p>{item.note}</p> : null}
                <div className="phrasebook-card-v2__actions">
                  <AudioWaveButton label={copy("listen", "Listen")} text={item.phrase} targetLanguage={item.language || learningLanguage} compact />
                  <Button type="button" variant="outline" size="sm" onClick={() => removePhrase(item.id)}>
                    <X size={14} />
                    {copy("remove", "Remove")}
                  </Button>
                </div>
              </article>
            ))
          ) : (
            <p className="empty-copy">{copy("phrasebook_empty_hint", "Во время урока нажмите кнопку сохранения рядом с полезной фразой.")}</p>
          )}
        </div>
      </section>
    </div>
  );
}

function MistakesView({ mistakes, loadMistakes, startMistakePractice, submitMistakeAnswer, cancelMistakePractice, deleteMistake, clearMistakes, mistakePractice, mistakePracticeIndex, mistakeAnswer, setMistakeAnswer, mistakeResult, mistakeTransfer, dismissMistakeTransfer, saveMistakeTransferAnswer, openMistakeTransferPremium, busy, copy, user }: Pick<ViewRendererProps, "mistakes" | "loadMistakes" | "startMistakePractice" | "submitMistakeAnswer" | "cancelMistakePractice" | "deleteMistake" | "clearMistakes" | "mistakePractice" | "mistakePracticeIndex" | "mistakeAnswer" | "setMistakeAnswer" | "mistakeResult" | "mistakeTransfer" | "dismissMistakeTransfer" | "saveMistakeTransferAnswer" | "openMistakeTransferPremium" | "busy" | "copy" | "user">) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [activeCategory, setActiveCategory] = useState<MistakeCategory | "all">("all");
  const [page, setPage] = useState(0);
  const categories: MistakeCategory[] = ["grammar", "word-order", "vocabulary", "politeness", "spelling"];
  const grouped = useMemo(() => {
    const seed = categories.reduce((acc, category) => ({ ...acc, [category]: [] }), {} as Record<MistakeCategory, Array<{ item: MistakeItem; index: number }>>);
    mistakes.forEach((item, index) => {
      seed[mistakeCategory(item)].push({ item, index });
    });
    return seed;
  }, [mistakes]);
  const visibleCategories = categories.filter((category) => grouped[category].length > 0);
  const visibleMistakes = activeCategory === "all"
    ? mistakes.map((item, index) => ({ item, index }))
    : grouped[activeCategory];
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(visibleMistakes.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pagedMistakes = visibleMistakes.slice(safePage * pageSize, safePage * pageSize + pageSize);

  useEffect(() => {
    if (!mistakes.length && busy !== "mistakes") void loadMistakes({ navigate: false });
  }, []);
  useEffect(() => {
    setPage(0);
  }, [activeCategory, mistakes.length]);
  useEffect(() => {
    if (activeCategory !== "all" && grouped[activeCategory].length === 0) setActiveCategory("all");
  }, [activeCategory, grouped]);

  const itemIndex = (item: MistakeItem, index: number) => item.index ?? index;
  const startPracticeFor = (item: MistakeItem, index: number) => startMistakePractice(itemIndex(item, index));
  const trainSimilar = () => {
    const category = mistakePractice ? mistakeCategory(mistakePractice) : activeCategory === "all" ? "grammar" : activeCategory;
    const activeIndex = mistakePracticeIndex ?? (typeof mistakePractice?.index === "number" ? mistakePractice.index : null);
    const pool = grouped[category]?.length ? grouped[category] : visibleMistakes;
    const candidate = pool.find(({ item, index }) => itemIndex(item, index) !== activeIndex)
      || visibleMistakes.find(({ item, index }) => itemIndex(item, index) !== activeIndex)
      || pool[0];
    if (candidate) void startPracticeFor(candidate.item, candidate.index);
  };

  const clearAction = confirmClear ? (
    <div className="confirm-clear-v2">
      <span>{copy("confirm_clear_mistakes", "Clear all saved mistakes?")}</span>
      <Button variant="destructive" size="sm" onClick={() => { setConfirmClear(false); void clearMistakes(); }} disabled={!mistakes.length || busy === "mistakes-clear"}>{copy("yes_clear", "Yes, clear")}</Button>
      <Button variant="outline" size="sm" onClick={() => setConfirmClear(false)}>{copy("cancel", "Cancel")}</Button>
    </div>
  ) : (
    <Button variant="destructive" size="sm" onClick={() => setConfirmClear(true)} disabled={!mistakes.length || busy === "mistakes-clear"}><Trash2 size={15} />{copy("clear", "Clear")}</Button>
  );

  if (mistakeTransfer && dismissMistakeTransfer) {
    return (
      <MistakeTransfer
        key={mistakeTransfer.reviewId}
        task={mistakeTransfer.task}
        reviewId={mistakeTransfer.reviewId}
        savedAnswer={mistakeTransfer.savedAnswer}
        onSaved={(answer) => saveMistakeTransferAnswer?.(mistakeTransfer.reviewId, answer)}
        trackOffer={!user.premium && user.premium_transfer_variant === "offer"}
        onPremium={user.premium || user.premium_transfer_variant === "control" ? undefined : openMistakeTransferPremium}
        russian={languageCode(user.interface_language) === "ru"}
        onClose={dismissMistakeTransfer}
      />
    );
  }

  if (mistakePractice) {
    return (
      <div className="mistake-layout-v2 mistake-layout-v2--practice">
        <section className="v2-panel mistake-dictionary-v2 mistake-dictionary-v2--practice mistake-practice-v2">
        <div className="panel-head">
          <div>
            <span className="eyebrow">{copy("mistake_practice", "Mistake practice")}</span>
            <h2>{mistakePractice.word || copy("choose_mistake", "Choose a saved mistake")}</h2>
          </div>
          <div className="panel-actions-v2">
            <Button variant="outline" size="sm" onClick={cancelMistakePractice}>
              <ChevronRight className="flip-icon-v2" size={15} />
              {copy("back_to_mistake_list", "Back to mistakes")}
            </Button>
            <Button variant="outline" size="sm" onClick={trainSimilar} disabled={!mistakes.length || busy === "mistake-practice"}>
              <Repeat2 size={15} />
              {copy("train_similar", "Practice similar")}
            </Button>
          </div>
        </div>
          <div className="mistake-card-v2">
            <span>{mistakeCategoryLabel(mistakeCategory(mistakePractice), copy)}</span>
            <strong>{mistakePractice.word || "-"}</strong>
            {mistakePractice.correction ? <p>{mistakePractice.correction}</p> : null}
            {mistakePractice.explanation ? <small>{mistakePractice.explanation}</small> : null}
            {mistakePractice.correction ? <AudioActionRow clips={[{ label: copy("correct_variant", "Correct variant"), text: mistakePractice.correction }]} /> : null}
          </div>
          <div className="inline-form-v2">
            <input value={mistakeAnswer} onChange={(event) => setMistakeAnswer(event.target.value)} placeholder={copy("type_corrected_variant", "Type the corrected variant")} onKeyDown={(event) => { if (event.key === "Enter") void submitMistakeAnswer(); }} />
            <Button onClick={() => void submitMistakeAnswer()} disabled={busy === "mistake-answer"}><Check size={17} />{copy("check", "Check")}</Button>
          </div>
        {mistakeResult ? <TrainerResultBox result={mistakeResult} copy={copy} user={user} onNext={() => void startMistakePractice()} /> : null}
        </section>
      </div>
    );
  }

  return (
    <div className="mistake-layout-v2 mistake-layout-v2--list">
      <section className="v2-panel mistake-dictionary-v2">
        <div className="panel-head">
          <div>
            <span className="eyebrow">{copy("mistakes", "Mistakes")}</span>
            <h2>{mistakes.length ? `${mistakes.length} ${copy("items", "items")}` : copy("no_mistakes_loaded", "No mistakes loaded")}</h2>
          </div>
          <div className="panel-actions-v2 mistake-header-actions-v2">
            <p className="mistake-click-hint-v2">{copy("mistake_click_hint", "Нажмите на ошибку, чтобы проработать её")}</p>
            <Button variant="outline" size="sm" onClick={() => void loadMistakes({ navigate: false })} disabled={busy === "mistakes"}>
              {busy === "mistakes" ? <Spinner size="small" className="button-spinner-v2" /> : <Search size={15} />}
              {copy("refresh", "Refresh")}
            </Button>
            {clearAction}
          </div>
        </div>
        <div className="mistake-groups-v2" role="tablist" aria-label={copy("mistake_groups", "Mistake groups")}>
          <button type="button" className={activeCategory === "all" ? "is-active" : ""} onClick={() => setActiveCategory("all")}>
            {copy("all", "All")} <span>{mistakes.length}</span>
          </button>
          {visibleCategories.map((category) => (
            <button key={category} type="button" className={activeCategory === category ? "is-active" : ""} onClick={() => setActiveCategory(category)}>
              {mistakeCategoryLabel(category, copy)} <span>{grouped[category].length}</span>
            </button>
          ))}
        </div>
        {visibleMistakes.length > pageSize ? (
          <div className="offline-pagination-v2 mistake-pagination-v2">
            <span>{copy("showing_cards_page", "Показано по 10")}: {visibleMistakes.length ? `${safePage + 1}/${totalPages}` : "0/0"}</span>
            <div>
              <Button variant="outline" size="sm" disabled={safePage <= 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>{copy("back", "Назад")}</Button>
              <Button variant="outline" size="sm" disabled={safePage + 1 >= totalPages} onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))}>{copy("next", "Вперёд")}</Button>
            </div>
          </div>
        ) : null}
        <div className="mistake-list-v2">
          {visibleMistakes.length ? pagedMistakes.map(({ item, index }) => {
            const category = mistakeCategory(item);
            const indexValue = itemIndex(item, index);
            return (
              <article key={`${item.word || "mistake"}-${index}`} className="mistake-list-card-v2">
                <button className="mistake-card-main-v2" type="button" onClick={() => void startPracticeFor(item, index)}>
                  <span>{mistakeCategoryLabel(category, copy)}</span>
                  <strong>{item.word || item.context || copy("mistake", "Mistake")}</strong>
                  {item.correction ? <em>{item.correction}</em> : null}
                  {item.explanation ? <p>{item.explanation}</p> : item.context ? <p>{item.context}</p> : null}
                </button>
                <div className="mistake-card-actions-v2">
                  {item.correction ? <AudioActionRow clips={[{ label: copy("correct_variant", "Correct variant"), text: item.correction }]} /> : null}
                  <Button className="mistake-delete-v2" variant="outline" size="sm" type="button" onClick={() => void deleteMistake(indexValue)} disabled={busy === "mistake-delete"}>
                    <Trash2 size={15} />
                    {copy("remove", "Remove")}
                  </Button>
                </div>
              </article>
            );
          }) : (
            <p className="empty-copy">{busy === "mistakes" ? copy("loading", "Loading...") : copy("no_group_mistakes", "В этой группе пока нет ошибок.")}</p>
          )}
        </div>
      </section>
    </div>
  );
}

function LeaderboardView({ leaderboard, leaderboardMeta, leaderboardLanguage, setLeaderboardLanguage, loadLeaderboard, busy, copy, session }: ViewRendererProps) {
  const languages = session.learning_languages?.length ? session.learning_languages : session.interface_languages || [];
  useEffect(() => {
    if (!leaderboard.length && busy !== "leaderboard") void loadLeaderboard(leaderboardLanguage);
  }, []);
  return (
    <section className="v2-panel data-display">
      <div className="panel-head">
        <div>
          <span className="eyebrow">{copy("language_leaderboard", "Language leaderboard")}</span>
          <h2>{leaderboardMeta.languageName || copy("top_learners", "Top learners")}</h2>
        </div>
        <div className="panel-actions-v2">
          <Button
            variant={leaderboardLanguage === "global" ? "default" : "outline"}
            onClick={() => {
              setLeaderboardLanguage("global");
              void loadLeaderboard("global");
            }}
            disabled={busy === "leaderboard"}
          >
            <Trophy size={16} />
            {copy("global_top", "Global top")}
          </Button>
          <AnimatedSelect
            className="leaderboard-select-v2"
            value={leaderboardLanguage || leaderboardMeta.language || "global"}
            options={[{ code: "global", native_name: copy("global_top", "Global top") }, ...languages]}
            onChange={(value) => {
              setLeaderboardLanguage(value);
              void loadLeaderboard(value);
            }}
            ariaLabel={copy("language_leaderboard", "Language leaderboard")}
          />
          <Button variant="outline" onClick={() => void loadLeaderboard(leaderboardLanguage || "global")} disabled={busy === "leaderboard"}>{copy("refresh", "Refresh")}</Button>
        </div>
      </div>
      <div className="leaderboard-v2">
        {(leaderboard.length ? leaderboard : [{ name: copy("load_leaderboard", "Load leaderboard"), score: 0 }]).slice(0, 10).map((entry, index) => (
          <div className="leaderboard-row-v2" key={`${entry.name || index}-${index}`}>
            <span>{index + 1}</span>
            <strong>{entry.name || entry.title || copy("learner", "Learner")}<small>{entry.level || ""}</small></strong>
            <em>{compactNumber(entry.rating_points || entry.score || 0)} {copy("rating_points", "баллов")} - {compactNumber(entry.words || 0)} {copy("words_count", "words")} - {compactNumber(entry.mistakes || 0)} {copy("mistakes", "Mistakes")}</em>
            {leaderboardLanguage === "global" ? <small className="leaderboard-languages-v2">{leaderboardLanguages(entry, languages, copy)}</small> : null}
          </div>
        ))}
      </div>
    </section>
  );
}

function PremiumView({ user, premiumPlans, loadPremiumPlans, paymentHistory, busy, activationKey, setActivationKey, activateKey, copy, setPayment }: ViewRendererProps) {
  useEffect(() => {
    void loadPremiumPlans();
  }, [user.interface_language]);
  const plans = premiumPlanCatalog(premiumPlans, copy);
  const premiumUntil = asText(user.premium_until, "");
  const tier = currentUserPlanKey(user);
  const matches = plans.filter(plan => premiumPlanIsCurrent(plan, user));
  const explicit = matches.filter(plan => plan.current || plan.active || plan.is_current);
  const selected = explicit.length ? explicit : matches;
  const ru = user.interface_language === "ru";
  const allowances = [
    { label: ru ? "Осталось уроков сегодня" : "Lessons left today", used: user.lessons_today, limit: user.lesson_limit },
    { label: ru ? "Осталось тренировок сегодня" : "Practice sessions left today", used: user.practice_today, limit: user.practice_limit },
    { label: copy("voice_remaining_today", "Voice submissions left today"), used: user.voice_today, limit: user.voice_limit },
  ];
  return (
    <div className="premium-grid-v2">
      <section className="v2-panel premium-status-v2">
        <span className="eyebrow">{copy("current_plan", "Current plan")}</span>
        <h2>{tier === "platinum" ? "Platinum" : tier === "premium" ? copy("premium", "Premium") : copy("base_plan", "Basic")}</h2>
        {!premiumPlans.length && busy !== "premium-plans" && (
          <div>
            <p>{ru ? "Цены временно недоступны." : "Prices are temporarily unavailable."}</p>
            <Button onClick={() => void loadPremiumPlans()}>{ru ? "Обновить цены" : "Reload prices"}</Button>
          </div>
        )}
        <div className="premium-status-v2__meta">
          {allowances.map(({ label, used, limit }) => limit != null && used != null && (
            <p key={label}>
              <span>{label}</span>
              <strong>{limit > 0 ? `${Math.max(0, limit - Math.max(0, used))} / ${limit}` : ru ? "Не входит в тариф" : "Not included"}</strong>
            </p>
          ))}
          <p>
            <span>{copy("premium_until", "Premium until")}</span>
            <strong>{premiumUntil ? prettyDate(premiumUntil) : copy("not_active", "Not active")}</strong>
          </p>
        </div>
      </section>
      {plans.map((plan) => {
        const isFree = premiumPlanIsFree(plan);
        const isCurrent = selected.length === 1 && selected[0] === plan;
        const rub = Number(plan.rub_price);
        const stars = Number(plan.stars_price);
        const price = Number.isFinite(rub) && rub > 0 ? `${rub} RUB` : Number.isFinite(stars) && stars > 0 ? `${stars} Stars` : "";
        const canPay = !isFree && Boolean(price);
        const planNote = cleanAppText(plan.note);
        return (
        <section className={cn("v2-panel plan-card-v2", isFree && "is-free", isCurrent && "is-current", premiumPlanIsPlatinum(plan) && "is-platinum")} key={plan.product} aria-current={isCurrent ? "true" : undefined}>
          <span>{premiumPlanLabel(plan, copy)}</span>
          <h2>{premiumPlanTitle(plan, copy)}</h2>
          {isCurrent ? (
            <span className="plan-current-badge-v2">
              <CheckCircle size={14} />
              {copy("current_plan", "Current plan")}
            </span>
          ) : null}
          <strong>{isFree ? copy("free_plan_price", "Included") : price || (ru ? "Цена недоступна" : "Price unavailable")}</strong>
          <p>{premiumPlanBody(plan, copy)}</p>
          <ul className="plan-features-v2">
            {premiumPlanFeatures(plan, copy).map((feature) => (
              <li key={feature.text} className={cn(feature.locked && "is-locked", feature.highlight && "is-highlight")}>
                {feature.locked ? <X size={15} /> : <Check size={15} />}
                <span>{feature.text}</span>
              </li>
            ))}
          </ul>
          {planNote && <p className="plan-note-v2">{planNote}</p>}
          <Button variant={canPay ? "default" : "outline"} onClick={() => canPay && setPayment({ plan })} disabled={!canPay || busy === "premium-plans"}>
            {canPay ? <CircleDollarSign size={18} /> : <ShieldCheck size={18} />}
            {isFree ? copy("free_plan_price", "Included") : matches.includes(plan) ? copy("extend_plan", "Extend") : copy("payment_options", "Payment options")}
          </Button>
        </section>
        );
      })}
      <form className="v2-panel activation-v2" onSubmit={activateKey}>
        <span className="eyebrow">{copy("activation_key", "Activation key")}</span>
        <h2>{copy("serial_premium_access", "Serial Premium access")}</h2>
        <div className="inline-form-v2">
          <input value={activationKey} onChange={(event) => setActivationKey(event.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" />
          <Button className="activation-button-v2" variant="shimmer" type="submit" disabled={busy === "activation"}><Diamond size={17} />{copy("activate", "Activate")}</Button>
        </div>
      </form>
      <section className="v2-panel payment-history-v2">
        <span className="eyebrow">{copy("payment_history", "Payment history")}</span>
        <h2>{copy("payment_history_title", "История платежей")}</h2>
        <div className="payment-history-v2__table">
          <div className="payment-history-v2__head">
            <span>{copy("date", "Дата")}</span>
            <span>{copy("plan", "План")}</span>
            <span>{copy("amount", "Сумма")}</span>
            <span>{copy("method", "Способ")}</span>
            <span>{copy("status", "Статус")}</span>
          </div>
          {paymentHistory.length ? paymentHistory.map((item) => (
            <div className="payment-history-v2__row" key={item.id}>
              <span>{prettyDate(item.date)}</span>
              <strong>{item.plan}<small>{item.period}</small></strong>
              <span>{item.amount || "-"}</span>
              <span>{item.method}</span>
              <em>{item.status}</em>
            </div>
          )) : (
            <p className="empty-copy">{copy("no_payment_history", "Подтверждённых платежей пока нет. Созданные и ожидающие оплаты счета здесь не показываются.")}</p>
          )}
        </div>
      </section>
    </div>
  );
}

function SettingsView({
  session,
  user,
  saveSettings,
  changePassword,
  startTelegramCode,
  verifyTelegramCode,
  busy,
  activationKey,
  setActivationKey,
  activateKey,
  copy,
}: ViewRendererProps) {
  const [interfaceLanguage, setInterfaceLanguage] = useState(user.interface_language || "ru");
  const [learningLanguage, setLearningLanguage] = useState(user.learning_language || "en");
  const [level, setLevel] = useState(user.level || "A1");
  const [learningFocus, setLearningFocus] = useState(user.learning_focus || "");
  const [telegramOtpOpen, setTelegramOtpOpen] = useState(false);
  const [telegramRequest, setTelegramRequest] = useState<TelegramCodeRequest | null>(null);
  const [telegramPrivacyAccepted, setTelegramPrivacyAccepted] = useState(false);
  const [telegramPrivacyError, setTelegramPrivacyError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");
  const telegramLinked = Boolean(user.telegram_account?.id || user.telegram_linked);
  const legalLanguage = languageCode(interfaceLanguage || user.interface_language || "ru");
  const privacyURL = legalDocumentURL("privacy.html", legalLanguage);
  const consentURL = legalDocumentURL("consent.html", legalLanguage);
  const agreementURL = legalDocumentURL("agreement.html", legalLanguage);
  const passwordTooShort = newPassword.length > 0 && newPassword.length < 8;
  const passwordsMatch = newPassword.length > 0 && newPasswordConfirm.length > 0 && newPassword === newPasswordConfirm;
  const passwordsMismatch = newPasswordConfirm.length > 0 && newPassword !== newPasswordConfirm;

  useEffect(() => {
    setInterfaceLanguage(user.interface_language || "ru");
  }, [user.interface_language]);

  useEffect(() => {
    setLearningLanguage(user.learning_language || "en");
  }, [user.learning_language]);

  useEffect(() => {
    setLevel(user.level || "A1");
  }, [user.level]);

  useEffect(() => {
    setLearningFocus(user.learning_focus || "");
  }, [user.learning_focus]);

  const submitPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (passwordTooShort || passwordsMismatch || !currentPassword || !newPassword) return;
    await changePassword({
      current_password: currentPassword,
      new_password: newPassword,
      new_password_confirm: newPasswordConfirm,
    });
    setCurrentPassword("");
    setNewPassword("");
    setNewPasswordConfirm("");
  };
  const openTelegramTwoFactor = async () => {
    if (!telegramPrivacyAccepted) {
      setTelegramPrivacyError(copy("auth_privacy_required", "Accept the personal data policy to continue."));
      return;
    }
    setTelegramPrivacyError("");
    const request = await startTelegramCode({
      privacy_consent: true,
      privacy_policy_url: privacyURL,
      personal_data_consent_url: consentURL,
      user_agreement_url: agreementURL,
    });
    if (!request) return;
    setTelegramRequest(request);
    setTelegramOtpOpen(true);
  };
  const resendTelegramTwoFactor = async () => {
    const request = await startTelegramCode({
      privacy_consent: true,
      privacy_policy_url: privacyURL,
      personal_data_consent_url: consentURL,
      user_agreement_url: agreementURL,
    });
    if (!request) return false;
    setTelegramRequest(request);
    return true;
  };
  const verifyTelegramTwoFactor = async (code: string) => {
    const ok = await verifyTelegramCode(telegramRequest?.token || "", code);
    if (ok) {
      setTelegramOtpOpen(false);
      setTelegramRequest(null);
    }
    return ok;
  };
  const telegramCodeExpiresAt = telegramRequest?.expiresAt ? prettyDate(telegramRequest.expiresAt) : "";
  return (
    <div className="settings-grid-v2">
      {user.is_owner && <Suspense fallback={null}><OwnerOverview /></Suspense>}
      <section className="v2-panel settings-card-v2">
        <span className="eyebrow">{copy("profile", "Profile")}</span>
        <h2>{copy("learning_settings", "Learning settings")}</h2>
        <AnimatedSelect label={copy("interface_language", "Interface language")} value={interfaceLanguage} options={session.interface_languages || []} onChange={setInterfaceLanguage} />
        <AnimatedSelect label={copy("learning_language", "Learning language")} value={learningLanguage} options={session.learning_languages || []} onChange={setLearningLanguage} />
        <AnimatedSelect label={copy("level_label", "Level")} value={level} options={["A1", "A2", "B1", "B2", "C1", "C2"].map((code) => ({ code, native_name: code }))} onChange={setLevel} />
        <label className="settings-focus-v2">
          <span>{copy("learning_focus", "Global learning focus")}</span>
          <textarea
            value={learningFocus}
            onChange={(event) => setLearningFocus(event.target.value)}
            placeholder={copy("learning_focus_placeholder", "For example: daily travel, hotel, restaurant, work calls. Leave empty for mixed topics.")}
          />
          <small>{copy("learning_focus_hint", "This changes the topic focus used after onboarding, so new lessons and practice stop repeating one random theme.")}</small>
        </label>
        <Button variant="approve" disabled={busy === "settings"} onClick={() => void saveSettings({ interface_language: interfaceLanguage, learning_language: learningLanguage, level, learning_focus: learningFocus })}><Check size={18} />{copy("save_settings", "Save settings")}</Button>
      </section>
      <form className="v2-panel settings-card-v2 password-card-v2" onSubmit={submitPassword}>
        <span className="eyebrow">{copy("security", "Security")}</span>
        <h2>{copy("change_password", "Change password")}</h2>
        <PasswordInputField
          label={copy("current_password", "Current password")}
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          autoComplete="current-password"
        />
        <PasswordInputField
          label={copy("new_password", "New password")}
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          autoComplete="new-password"
          invalid={passwordTooShort}
          errorText={copy("password_min_hint", "At least 8 characters")}
          helperText={!passwordTooShort ? copy("password_min_hint", "At least 8 characters") : undefined}
        />
        <PasswordInputField
          label={copy("confirm_password", "Confirm password")}
          value={newPasswordConfirm}
          onChange={(event) => setNewPasswordConfirm(event.target.value)}
          autoComplete="new-password"
          invalid={passwordsMismatch}
          valid={Boolean(passwordsMatch)}
          errorText={copy("passwords_do_not_match", "Passwords do not match")}
          helperText={passwordsMatch ? copy("passwords_match", "Passwords match") : undefined}
        />
        <Button variant="approve" type="submit" disabled={busy === "password" || passwordTooShort || passwordsMismatch || !currentPassword || !newPassword || !newPasswordConfirm}>
          {busy === "password" ? <Spinner size="small" className="button-spinner-v2" /> : <ShieldCheck size={18} />}
          {copy("save_password", "Save password")}
        </Button>
      </form>
      <div className="settings-side-stack-v2">
        <section className="v2-panel settings-card-v2">
          <span className="eyebrow">{copy("telegram", "Telegram")}</span>
          <h2>{user.telegram_account?.name || copy("not_linked", "Not linked")}</h2>
          <p>{user.telegram_account?.id ? `Telegram ID ${user.telegram_account.id}` : copy("telegram_link_hint", "Link Telegram to share progress between bot and web app.")}</p>
          {!telegramLinked ? (
            <label className="auth-privacy-v2 telegram-privacy-v2">
              <input
                type="checkbox"
                checked={telegramPrivacyAccepted}
                onChange={(event) => {
                  setTelegramPrivacyAccepted(event.target.checked);
                  if (event.target.checked) setTelegramPrivacyError("");
                }}
              />
              <span>
                {copy("auth_privacy_consent", "I agree to personal data processing under the policy.")}{" "}
                <a href={privacyURL} target="_blank" rel="noreferrer">{copy("auth_privacy_policy", "Privacy policy")}</a>
                {" · "}
                <a href={consentURL} target="_blank" rel="noreferrer">{copy("auth_personal_data_consent", "Personal data consent")}</a>
                {" · "}
                <a href={agreementURL} target="_blank" rel="noreferrer">{copy("auth_user_agreement", "User agreement")}</a>
              </span>
            </label>
          ) : null}
          {telegramPrivacyError ? <p className="settings-error-v2">{telegramPrivacyError}</p> : null}
          <div className="telegram-actions-v2">
            {session.telegram_login_bot ? <a className="telegram-link-v2" href={`https://t.me/${session.telegram_login_bot}`} target="_blank" rel="noreferrer"><TelegramIcon />{copy("open_telegram", "Open Telegram")}</a> : null}
            {!telegramLinked ? (
              <Button variant="outline" onClick={() => void openTelegramTwoFactor()} disabled={busy === "telegram-code"}>
                {busy === "telegram-code" ? <Spinner size="small" className="button-spinner-v2" /> : <Send size={16} />}
                {copy("send_code", "Send code")}
              </Button>
            ) : null}
          </div>
          <OTPDialog
            open={telegramOtpOpen}
            title={copy("telegram_code_title", "Telegram two-factor code")}
            description={copy("telegram_code_description", "We opened Telegram with the same code flow as Version 1. Enter the 6-digit code from the bot to link this web account.")}
            telegramUrl={telegramRequest?.botURL}
            expiresAt={telegramCodeExpiresAt}
            verifying={busy === "telegram-code-verify"}
            resending={busy === "telegram-code"}
            onVerify={verifyTelegramTwoFactor}
            onResend={resendTelegramTwoFactor}
            onClose={() => {
              setTelegramOtpOpen(false);
              setTelegramRequest(null);
            }}
          />
        </section>
        <section className="v2-panel settings-card-v2 settings-social-card-v2">
          <span className="eyebrow">{copy("social_channels", "Social channels")}</span>
          <h2>{copy("poliglot_social_title", "Follow NERIVA")}</h2>
          <p>{copy("poliglot_social_body", "Short lessons, updates, and product tips.")}</p>
          <div className="settings-social-links-v2" aria-label={copy("poliglot_social_title", "Follow NERIVA")}>
            {poliglotSocialLinks.map(({ name, href, label, Icon }) => (
              <a key={name} className={`settings-social-link-v2 settings-social-link-v2--${name.toLowerCase()}`} href={href} aria-label={label} target="_blank" rel="noreferrer">
                <Icon />
                <span>{name}</span>
              </a>
            ))}
          </div>
        </section>
        <form className="v2-panel settings-card-v2" onSubmit={activateKey}>
          <span className="eyebrow">{copy("activation", "Activation")}</span>
          <h2>{copy("premium_key", "Premium key")}</h2>
          <input value={activationKey} onChange={(event) => setActivationKey(event.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" />
          <Button className="activation-button-v2" variant="shimmer" type="submit" disabled={busy === "activation"}><Crown size={18} />{copy("activate", "Activate")}</Button>
        </form>
      </div>
    </div>
  );
}

function MetricsView({ activeView, user, copy, selectedAwardLevel, setSelectedAwardLevel }: ViewRendererProps) {
  if (activeView === "awards") {
    const currentLevel = awardLevel(user);
    const selected = selectedAwardLevel ? awardInfo(selectedAwardLevel, copy, user.interface_language) : null;
    return (
      <section className="awards-stage-v2">
        <div className="awards-summary-v2">
          <img src={awardFile(currentLevel)} alt="" />
          <div>
            <span className="eyebrow">{copy("awards", "Awards")}</span>
            <h2>{currentLevel}/20</h2>
            <p>{awardInfo(currentLevel, copy, user.interface_language).rank}</p>
          </div>
          <Meter label={copy("awards_unlocked", "Unlocked")} value={currentLevel} max={20} />
        </div>
        <div className="awards-grid-v2">
          {Array.from({ length: 20 }, (_, index) => index + 1).map((level) => {
            const unlocked = currentLevel >= level;
            const info = awardInfo(level, copy, user.interface_language);
            return (
              <button
                className={cn("award-tile-v2", unlocked && "is-unlocked", selectedAwardLevel === level && "is-selected")}
                key={level}
                type="button"
                disabled={!unlocked}
                onClick={() => setSelectedAwardLevel(level)}
                aria-label={unlocked ? info.rank : copy("award_secret", "Secret trophy")}
              >
                <img src={awardFile(level)} alt="" />
                <span>{copy("level_label", "Level")} {level}</span>
                <strong>{unlocked ? info.rank : copy("awards_locked", "Locked")}</strong>
              </button>
            );
          })}
        </div>
        {selected ? <AwardModal selected={selected} copy={copy} onClose={() => setSelectedAwardLevel(null)} /> : null}
      </section>
    );
  }
  if (activeView === "referral") {
    return <ReferralView user={user} copy={copy} />;
  }
  return (
    <section className="metrics-grid-v2">
      <Metric label={copy("level_label", "Level")} value={user.level || "A1"} />
      <Metric label={copy("xp_level", "XP level")} value={user.xp_level || 1} />
      <Metric label={copy("lessons_total", "Lessons total")} value={user.lesson_count || 0} />
      <Metric label={copy("practices_total", "Practice total")} value={user.practice_count || 0} />
      <section className="v2-panel metric-wide-v2">
        <Meter label={copy("lessons_today", "Lessons today")} value={user.lessons_today} max={user.lesson_limit} />
        <Meter label={copy("practice_today", "Practice today")} value={user.practice_today} max={user.practice_limit} />
        <Meter label={copy("voices_today", "Voice messages today")} value={user.voice_today} max={user.voice_limit} />
      </section>
    </section>
  );
}

function ReferralView({ user, copy }: { user: UserProfile; copy: (key: string, fallback: string) => string }) {
  const [page, setPage] = useState(0);
  const link = user.referral_code ? `${location.origin}/app?ref=${user.referral_code}` : "";
  const shareTemplate = copy("referral_share", "Join NERIVA with my invite and get a free week of Premium: {link}");
  const shareText = link ? shareTemplate.replace("{link}", link).replace("%s", link) : "";
  const telegramShare = link ? `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText)}` : "";
  const invitees = Array.isArray(user.referral_invitees) ? user.referral_invitees : [];
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(invitees.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const visibleInvitees = invitees.slice(safePage * pageSize, safePage * pageSize + pageSize);
  return (
    <div className="referral-view-v2">
      <section className="v2-panel data-display">
        <span className="eyebrow">{copy("referral_code", "Referral code")}</span>
        <h2>{user.referral_code || copy("no_code_yet", "No code yet")}</h2>
        <p>{link || copy("referral_unavailable", "Referral links are available after account setup.")}</p>
        <div className="referral-terms-v2">
          <div><strong>7</strong><span>{copy("referral_invitee_terms", "free days of Premium for every invited learner")}</span></div>
          <div><strong>7</strong><span>{copy("referral_inviter_terms", "days Premium when the invited learner reaches XP level 3")}</span></div>
          <div><strong>20%</strong><span>{copy("referral_direct_terms", "direct purchase reward")}</span></div>
          <div><strong>5%</strong><span>{copy("referral_indirect_terms", "second-line purchase reward")}</span></div>
          <div><strong>{user.referral_withdraw_min || "1000 RUB"}</strong><span>{copy("referral_withdraw_terms", "minimum withdrawal")}</span></div>
        </div>
        <div className="metric-grid-v2">
          <Metric label={copy("invites", "Invites")} value={user.referral_count || 0} />
          <Metric label={copy("balance", "Balance")} value={user.referral_balance || "0 RUB"} />
        </div>
        <div className="referral-actions-v2">
          <Button variant="outline" disabled={!link} onClick={() => link && navigator.clipboard?.writeText(shareText)}>{copy("copy_invite", "Copy invite")}</Button>
          {telegramShare ? <a className="telegram-link-v2" href={telegramShare} target="_blank" rel="noreferrer"><TelegramIcon />{copy("invite_telegram", "Invite in Telegram")}</a> : null}
          {navigator.share ? <Button variant="outline" disabled={!link} onClick={() => link && navigator.share({ title: "NERIVA", text: shareText, url: link })}>{copy("share", "Share")}</Button> : null}
        </div>
      </section>
      <section className="v2-panel referral-invitees-v2">
        <div className="panel-head">
          <div>
            <span className="eyebrow">{copy("referral_invitees", "Приглашённые")}</span>
            <h2>{copy("referral_invitees_title", "Кто перешёл по ссылке")}</h2>
          </div>
          <span>{invitees.length ? `${safePage + 1}/${totalPages}` : "0/0"}</span>
        </div>
        <div className="referral-invitees-v2__head">
          <span>{copy("learner", "Ученик")}</span>
          <span>{copy("level_label", "Уровень")}</span>
          <span>{copy("level_3_status", "3 уровень")}</span>
          <span>{copy("earned", "Заработано")}</span>
        </div>
        <div className="referral-invitees-v2__rows">
          {visibleInvitees.map((invitee) => (
            <article key={String(invitee.id || invitee.name || invitee.joined_at)}>
              <strong>{cleanAppText(invitee.name) || copy("learner", "Ученик")}<small>{invitee.joined_at ? prettyDate(invitee.joined_at) : ""}</small></strong>
              <span>{invitee.level || "A1"} / LVL {invitee.xp_level || 1}</span>
              <em className={invitee.reached_level_3 ? "is-reached" : ""}>{invitee.reached_level_3 ? copy("reached", "Достиг") : copy("not_yet", "Пока нет")}</em>
              <span>{invitee.earned || "0"}</span>
            </article>
          ))}
          {!visibleInvitees.length ? <p className="empty-copy">{copy("no_referral_invitees", "Пока никто не перешёл по вашей ссылке.")}</p> : null}
        </div>
        {invitees.length > pageSize ? (
          <div className="pagination-v2 referral-pagination-v2">
            <Button variant="outline" size="sm" disabled={safePage <= 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>{copy("back", "Назад")}</Button>
            <Button variant="outline" size="sm" disabled={safePage + 1 >= totalPages} onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))}>{copy("next", "Вперёд")}</Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function AwardModal({ selected, copy, onClose }: { selected: AwardInfo; copy: (key: string, fallback: string) => string; onClose: () => void }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="modal-backdrop-v2 modal-backdrop-v2--award" role="dialog" aria-modal="true">
      <section className="award-modal-v2">
        <img src={awardFile(selected.level)} alt="" />
        <div>
          <span className="eyebrow">{copy("level_label", "Level")} {selected.level}</span>
          <h3>{selected.rank}</h3>
          <p>{selected.story}</p>
        </div>
        <Button variant="outline" size="sm" onClick={onClose}>x</Button>
      </section>
    </div>,
    document.body,
  );
}

function ToolsView({ draft, setDraft, busy, copy, session, user, toolMode, setToolMode, toolSourceLanguage, setToolSourceLanguage, toolTargetLanguage, setToolTargetLanguage, toolVoiceFile, setToolVoiceFile, toolImageFile, setToolImageFile, submitTool, messages, savePhrase, isPhraseSaved }: Pick<ViewRendererProps, "draft" | "setDraft" | "busy" | "copy" | "session" | "user" | "toolMode" | "setToolMode" | "toolSourceLanguage" | "setToolSourceLanguage" | "toolTargetLanguage" | "setToolTargetLanguage" | "toolVoiceFile" | "setToolVoiceFile" | "toolImageFile" | "setToolImageFile" | "submitTool" | "messages" | "savePhrase" | "isPhraseSaved">) {
  const languageOptions = session.learning_languages?.length ? session.learning_languages : session.interface_languages || [];
  const fallbackTargetLanguage = languageOptions.find((language) => language.code !== toolTargetLanguage)?.code || toolTargetLanguage || "en";
  const toolMessages = messages.filter((message) => message.meta === `tools:${toolMode}`);
  const toolPhraseCandidates = useMemo(() => {
    const candidates = [...phraseCandidatesFromToolMessages(toolMessages, user.learning_language || "")];
    const draftPhrase = cleanAppText(draft).replace(/\s+/g, " ").trim();
    if (isUsefulPhraseCandidate(draftPhrase) && phraseLooksCompatibleWithLanguage(draftPhrase, user.learning_language || "")) candidates.unshift({ phrase: draftPhrase, source: "tool" as PhrasebookSource, details: { note: copy("tools", "Tools") } });
    const seen = new Set<string>();
    return candidates.filter((item) => {
      const key = phrasebookKey(item.phrase);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 4);
  }, [copy, draft, toolMessages, user.learning_language]);
  const [mobilePickerOpen, setMobilePickerOpen] = useState(true);
  const toolTextareaRef = useAutoResizeTextarea(draft);
  const swapToolLanguages = () => {
    if (toolSourceLanguage === "auto") {
      setToolSourceLanguage(toolTargetLanguage || fallbackTargetLanguage);
      setToolTargetLanguage(fallbackTargetLanguage);
      return;
    }
    setToolSourceLanguage(toolTargetLanguage || "auto");
    setToolTargetLanguage(toolSourceLanguage || fallbackTargetLanguage);
  };
  const chooseTool = (mode: ToolMode) => {
    setToolMode(mode);
    setMobilePickerOpen(false);
  };
  const toolText = cleanAppText(draft).trim();
  const toolsBusy = Boolean(busy?.startsWith("tools-"));
  const toolSubmitDisabled = toolsBusy
    || (toolMode === "translator" && !toolText)
    || (toolMode === "voice" && (!toolVoiceFile || knownVoiceQuota(user)?.remaining === 0))
    || (toolMode === "image" && !toolImageFile);
  const handleToolsPaste = useCallback((event: ClipboardEvent<HTMLDivElement>) => {
    if (toolMode !== "image" || event.defaultPrevented) return;
    const pastedImage = firstClipboardImage(event);
    if (!pastedImage) return;
    event.preventDefault();
    setToolImageFile(nameClipboardImage(pastedImage));
  }, [setToolImageFile, toolMode]);
  useEffect(() => {
    if (toolMode !== "image") return;
    const handleDocumentPaste = (event: globalThis.ClipboardEvent) => {
      if (event.defaultPrevented) return;
      const pastedImage = firstClipboardImageData(event.clipboardData);
      if (!pastedImage) return;
      event.preventDefault();
      setToolImageFile(nameClipboardImage(pastedImage));
    };
    document.addEventListener("paste", handleDocumentPaste);
    return () => document.removeEventListener("paste", handleDocumentPaste);
  }, [setToolImageFile, toolMode]);
  return (
    <div className={cn("tools-layout-v2", mobilePickerOpen && "is-picker-open")} onPaste={handleToolsPaste}>
      <div className="tool-switch-v2">
        <ToolButton active={!mobilePickerOpen && toolMode === "translator"} icon={Languages} title={copy("text_translator", "Text translator")} onClick={() => chooseTool("translator")} />
        <ToolButton active={!mobilePickerOpen && toolMode === "voice"} icon={FileAudio} title={copy("voice_to_text", "Voice to text")} onClick={() => chooseTool("voice")} />
        <ToolButton active={!mobilePickerOpen && toolMode === "image"} icon={ImageIcon} title={copy("photo_translation", "Photo translation")} onClick={() => chooseTool("image")} />
      </div>
      <div className="tools-work-v2">
      <Button className="tools-change-v2" variant="outline" size="sm" type="button" onClick={() => setMobilePickerOpen(true)}>
        <Wand2 size={16} />
        {copy("choose_tool", "Выбрать инструмент")}
      </Button>
      {toolMessages.length ? <ChatPanel messages={toolMessages} copy={copy} targetLanguage={toolTargetLanguage} /> : null}
      <section className="v2-panel composer-panel-v2">
        <div className="panel-head composer-panel-head-v2 tools-composer-head-v2">
          <span className="eyebrow">{copy("tools", "Tools")}</span>
          <h2>{toolMode === "translator" ? copy("quick_translator", "Quick translator") : toolMode === "voice" ? copy("voice_to_text", "Voice to text") : copy("photo_translation", "Photo translation")}</h2>
        </div>
        <div className="tool-input-shell-v2">
          <textarea
            ref={toolTextareaRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                if (toolSubmitDisabled) return;
                void submitTool();
              }
            }}
            placeholder={toolMode === "translator" ? copy("paste_text_translate", "Paste text to translate") : copy("optional_context", "Optional context for the tool")}
          />
          <Button className="tools-submit-v2" onClick={() => void submitTool()} disabled={toolSubmitDisabled}>
            {toolsBusy ? <Spinner size="small" className="button-spinner-v2" /> : <Send size={18} />}
            <span>{copy("send", "Send")}</span>
          </Button>
        </div>
        {toolMode === "translator" ? (
          <div className="language-row-v2 language-row-v2--with-swap">
            <AnimatedSelect
              label={copy("source_language", "Source language")}
              value={toolSourceLanguage}
              options={[{ code: "auto", native_name: copy("auto_detect", "Auto detect") }, ...languageOptions]}
              onChange={setToolSourceLanguage}
            />
            <button className="language-swap-v2" type="button" onClick={swapToolLanguages} aria-label={copy("swap_languages", "Swap languages")}>
              <Repeat2 size={18} />
            </button>
            <AnimatedSelect
              label={copy("target_language", "Target language")}
              value={toolTargetLanguage}
              options={languageOptions}
              onChange={setToolTargetLanguage}
            />
          </div>
        ) : (
          <FileControls voiceFile={toolVoiceFile} imageFile={toolImageFile} setVoiceFile={setToolVoiceFile} setImageFile={setToolImageFile} allowImage={toolMode === "image"} allowVoice={toolMode === "voice"} user={user} copy={copy} />
        )}
        {toolPhraseCandidates.length ? <PhraseQuickSave candidates={toolPhraseCandidates} savePhrase={savePhrase} isPhraseSaved={isPhraseSaved} copy={copy} /> : null}
      </section>
      </div>
    </div>
  );
}

function ListPanel({ title, action, onAction, busy, items, copy, extraAction, showAction = true }: { title: string; action: string; onAction: () => Promise<void>; busy: boolean; items: Array<{ key: string; title?: string; meta?: string; body?: string; audio?: Array<{ label: string; text: string }>; action?: () => Promise<void> }>; copy: (key: string, fallback: string) => string; extraAction?: ReactNode; showAction?: boolean }) {
  return (
    <section className="v2-panel list-panel-v2">
      <div className="panel-head">
        <div>
          <span className="eyebrow">{copy("mistakes", "Mistakes")}</span>
          <h2>{title}</h2>
        </div>
        <div className="panel-actions-v2">
          {showAction ? <Button variant="outline" size="sm" onClick={onAction} disabled={busy}>{busy ? <Spinner size="small" className="button-spinner-v2" /> : null}{action}</Button> : null}
          {extraAction}
        </div>
      </div>
      <div className="list-items-v2">
        {items.length ? items.map((item) => (
          <article className="list-item-v2" key={item.key}>
            <div>
              <strong>{item.title}</strong>
              {item.meta ? <span>{item.meta}</span> : null}
              {item.body ? <p>{item.body}</p> : null}
              {item.audio?.length ? <AudioActionRow clips={item.audio} /> : null}
            </div>
            {item.action ? <Button variant="outline" size="sm" onClick={() => void item.action?.()}>{copy("practice", "Practice")}</Button> : null}
          </article>
        )) : <p className="empty-copy">{copy("empty_panel", "No items yet. Start the related practice mode to fill this panel.")}</p>}
      </div>
    </section>
  );
}

function ActionCard({ icon: Icon, title, meta, onClick, busy }: { icon: LucideIcon; title: string; meta: string; onClick: () => Promise<void> | void; busy?: boolean }) {
  return (
    <button className="action-card-v2" type="button" onClick={() => void onClick()} disabled={busy}>
      <span>{busy ? <Spinner size="small" className="button-spinner-v2" /> : <Icon size={21} />}</span>
      <strong>{title}</strong>
      <small>{meta}</small>
    </button>
  );
}

function ToolButton({ active, icon: Icon, title, onClick }: { active: boolean; icon: LucideIcon; title: string; onClick: () => void }) {
  return (
    <button className={cn("tool-button-v2", active && "is-active")} type="button" onClick={onClick} aria-pressed={active}>
      <Icon size={18} />
      {title}
    </button>
  );
}

function LessonVoiceRetry({ phrase, user, copy, voiceFile, setVoiceFile, check, busy }: {
  phrase: string;
  user: UserProfile;
  copy: ViewRendererProps["copy"];
  voiceFile: File | null;
  setVoiceFile: (file: File | null) => void;
  check: NonNullable<ViewRendererProps["submitPronunciation"]>;
  busy: boolean;
}) {
  const russian = languageCode(user.interface_language) === "ru";
  const [report, setReport] = useState<PronunciationAssessment | null>(null);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  useEffect(() => setFailed(false), [voiceFile]);
  return (
    <details className="lesson-voice-retry">
      <summary>{russian ? "Произнести исправленную фразу" : "Say the corrected phrase"}</summary>
      <FileControls voiceFile={voiceFile} imageFile={null} setVoiceFile={setVoiceFile} setImageFile={() => {}} allowImage={false} user={user} copy={copy} />
      <Button type="button" disabled={busy || !voiceFile || knownVoiceQuota(user)?.remaining === 0} onClick={async () => {
        if (pending.current) return;
        pending.current = true;
        setReport(null);
        setFailed(false);
        recordLearningEvent("retry_submitted", "voice");
        try {
          const result = pronunciationFrom(await check(phrase) || {});
          if (result) setReport(result);
          else setFailed(true);
        } catch {
          setFailed(true);
        } finally {
          pending.current = false;
        }
      }}>{copy("check", "Check")}</Button>
      {failed && <p role="status">{russian ? "Не удалось проверить запись. Можно отправить её ещё раз." : "Could not check the recording. You can send it again."}</p>}
      {report && (pronunciationNeedsRetry(report)
        ? <p role="status">{russian ? "Запись распознана неуверенно. Попробуйте ещё раз." : "The recording was hard to recognise. Try again."}</p>
        : <PronunciationReport pronunciation={report} user={user} copy={copy} compact />)}
    </details>
  );
}

function VoiceDraftPreview({ file, copy, remove }: { file: File; copy: ViewRendererProps["copy"]; remove: () => void }) {
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <div className="voice-draft-v2">
      {preview?.file === file && <audio controls preload="metadata" src={preview.url} aria-label={copy("voice_file", "Voice file")} />}
      <Button type="button" variant="outline" onClick={remove}>{copy("remove", "Remove")}</Button>
    </div>
  );
}

function knownVoiceQuota(user: UserProfile) {
  const limit = user.voice_limit;
  const used = user.voice_today;
  return typeof limit === "number" && Number.isFinite(limit) && limit >= 0 &&
    typeof used === "number" && Number.isFinite(used) && used >= 0
    ? { remaining: Math.max(0, limit - used), limit }
    : null;
}

function FileControls({ voiceFile, imageFile, setVoiceFile, setImageFile, allowImage, allowVoice = true, user, copy }: { voiceFile: File | null; imageFile: File | null; setVoiceFile: (file: File | null) => void; setImageFile: (file: File | null) => void; allowImage: boolean; allowVoice?: boolean; user: UserProfile; copy: (key: string, fallback: string) => string }) {
  const quota = knownVoiceQuota(user);
  const quotaExhausted = quota?.remaining === 0;
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const generationRef = useRef(0);
  const [recording, setRecording] = useState(false);
  const [recordError, setRecordError] = useState("");
  const mountedRef = useRef(false);
  const startingRef = useRef(false);
  const disposeRecording = useCallback(() => {
    generationRef.current += 1;
    startingRef.current = false;
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder) {
      recorder.onstop = null;
      recorder.ondataavailable = null;
      recorder.onerror = null;
      if (recorder.state !== "inactive") {
        try { recorder.stop(); } catch { /* The browser may already have stopped this recorder. */ }
      }
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const onBackground = () => {
      if (document.visibilityState !== "hidden") return;
      disposeRecording();
      setRecording(false);
    };
    document.addEventListener("visibilitychange", onBackground);
    return () => {
      mountedRef.current = false;
      document.removeEventListener("visibilitychange", onBackground);
      disposeRecording();
    };
  }, [disposeRecording]);

  useEffect(() => {
    if (allowVoice && !quotaExhausted) return;
    disposeRecording();
    setRecording(false);
  }, [allowVoice, quotaExhausted, disposeRecording]);

  const stopRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }, []);

  const startRecording = useCallback(async () => {
    if (!allowVoice || quotaExhausted || startingRef.current || recorderRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setRecordError(copy("mic_unavailable", "Microphone is unavailable"));
      return;
    }
    setRecordError("");
    startingRef.current = true;
    const generation = ++generationRef.current;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      if (generation !== generationRef.current || !mountedRef.current) return;
      startingRef.current = false;
      setRecordError(error instanceof DOMException && error.name === "NotAllowedError"
        ? copy("mic_permission_denied", "Allow microphone access for this site in your browser settings, or upload an audio file.")
        : copy("mic_unavailable", "Microphone is unavailable"));
      return;
    }
    if (!mountedRef.current || generation !== generationRef.current || document.visibilityState === "hidden") {
      if (generation === generationRef.current) startingRef.current = false;
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    startingRef.current = false;
    streamRef.current = stream;
    const chunks: BlobPart[] = [];
    try {
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (generation === generationRef.current && event.data.size > 0) chunks.push(event.data);
      };
      recorder.onerror = () => {
        if (generation !== generationRef.current) return;
        disposeRecording();
        setRecording(false);
        setRecordError(copy("mic_unavailable", "Microphone is unavailable"));
      };
      recorder.onstop = () => {
        if (generation !== generationRef.current) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size > 0) {
          const extension = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : blob.type.includes("wav") ? "wav" : "webm";
          setVoiceFile(new File([blob], `voice-${Date.now()}.${extension}`, { type: blob.type }));
        } else {
          setRecordError(copy("empty_voice_recording", "No audio was captured. Try recording again."));
        }
        disposeRecording();
        setRecording(false);
      };
      recorder.start();
      setRecording(true);
    } catch {
      disposeRecording();
      setRecording(false);
      setRecordError(copy("mic_unavailable", "Microphone is unavailable"));
    }
  }, [allowVoice, quotaExhausted, copy, disposeRecording, setVoiceFile]);

  return (
    <div className="file-controls-v2">
      {allowVoice ? (
        <>
          <VoiceInput
            startLabel={copy("record_voice", "Start recording")}
            stopLabel={copy("stop_recording", "Stop recording")}
            className={cn("record-button-v2", recording && "is-recording")}
            isListening={recording}
            disabled={quotaExhausted}
            onToggle={() => recording ? stopRecording() : void startRecording()}
          />
          {!quotaExhausted && <AudioUploadCard
            className="voice-upload-control-v2"
            title={copy("voice_file", "Voice file")}
            description={voiceFile ? voiceFile.name : copy("drop_or_upload_audio", "Drop or upload audio")}
            file={voiceFile}
            onFileChange={setVoiceFile}
            compact
          />}
          {voiceFile && !recording && <VoiceDraftPreview file={voiceFile} copy={copy} remove={() => setVoiceFile(null)} />}
          {recordError ? <small className="file-error-v2" role="status">{recordError}</small> : null}
          {quota && <small className="voice-quota">
            {copy("voice_remaining_today", "Voice submissions left today")} <strong dir="ltr">{quota.remaining} / {quota.limit}</strong>
            {quotaExhausted && voiceFile && <span> {copy("voice_exhausted_draft", languageCode(user.interface_language) === "ru"
              ? "Голосовые отправки недоступны. Удалите запись, чтобы отправить текст."
              : "Voice submissions are unavailable. Remove the recording to send text.")}</span>}
          </small>}
        </>
      ) : null}
      {allowImage ? <ImageUploadControl imageFile={imageFile} setImageFile={setImageFile} copy={copy} /> : null}
    </div>
  );
}

function ImageUploadControl({ imageFile, setImageFile, copy }: { imageFile: File | null; setImageFile: (file: File | null) => void; copy: (key: string, fallback: string) => string }) {
  const [{ files, isDragging }, { addFiles, removeFile, clearFiles, openFileDialog, getInputProps, handleDragEnter, handleDragLeave, handleDragOver, handleDrop }] = useFileUpload({
    accept: "image/*",
    onFilesAdded: (added) => {
      const first = added[0]?.file;
      if (first instanceof File) setImageFile(first);
    },
    onFilesChange: (nextFiles) => {
      const first = nextFiles[0]?.file;
      setImageFile(first instanceof File ? first : null);
    },
  });
  const fallbackPreviewUrl = useMemo(() => (imageFile ? URL.createObjectURL(imageFile) : ""), [imageFile]);
  const previewUrl = files[0]?.preview || fallbackPreviewUrl;
  const fileName = files[0]?.file.name || imageFile?.name || "";
  const handlePasteImage = useCallback((event: ClipboardEvent<HTMLDivElement>) => {
    const pastedImage = firstClipboardImage(event);
    if (!pastedImage) return;
    event.preventDefault();
    addFiles([nameClipboardImage(pastedImage)]);
  }, [addFiles]);

  useEffect(() => {
    if (!imageFile && files.length) clearFiles();
  }, [clearFiles, files.length, imageFile]);

  useEffect(() => {
    return () => {
      if (fallbackPreviewUrl) URL.revokeObjectURL(fallbackPreviewUrl);
    };
  }, [fallbackPreviewUrl]);

  return (
    <div
      className={cn("image-upload-control-v2", isDragging && "is-dragging")}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onPaste={handlePasteImage}
      tabIndex={0}
    >
      <button
        type="button"
        className="attachment-button-v2 image-upload-control-v2__preview"
        onClick={openFileDialog}
        aria-label={fileName ? copy("change_image", "Change image") : copy("upload_image", "Upload image")}
      >
        {previewUrl ? <img src={previewUrl} alt="" /> : <FileImage size={18} />}
      </button>
      <input {...getInputProps()} className="sr-only" aria-label={copy("upload_image", "Upload image")} tabIndex={-1} />
      {fileName ? (
        <div className="file-chip-v2">
          <FileImage size={15} />
          <span>{fileName}</span>
          <button type="button" onClick={() => { removeFile(files[0]?.id || ""); setImageFile(null); }} aria-label={copy("remove", "Remove")}>
            <X size={13} />
          </button>
        </div>
      ) : null}
    </div>
  );
}

function isClipboardImageFile(file: File) {
  return file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|svg|heic|heif)$/i.test(file.name || "");
}

function firstClipboardImage(event: ClipboardEvent<HTMLElement>) {
  return firstClipboardImageData(event.clipboardData);
}

function firstClipboardImageData(clipboardData: DataTransfer | null) {
  const clipboardFiles = Array.from(clipboardData?.files || []).filter(isClipboardImageFile);
  const itemFiles = Array.from(clipboardData?.items || [])
    .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
    .map((item) => item.getAsFile())
    .filter((file): file is File => file instanceof File && isClipboardImageFile(file));
  return [...clipboardFiles, ...itemFiles][0] || null;
}

function nameClipboardImage(file: File) {
  if (file.name) return file;
  return new File([file], "clipboard-image.png", { type: file.type || "image/png" });
}

function Meter({ label, value, max }: { label: string; value: unknown; max: unknown }) {
  const pct = percent(value, max);
  return (
    <div className="meter-v2">
      <div><span>{label}</span><strong>{formatLimit(value, max)}</strong></div>
      <i><b style={{ width: `${pct}%` }} /></i>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="metric-v2">
      <span>{label}</span>
      <strong>{typeof value === "number" ? compactNumber(value) : asText(value, "0")}</strong>
    </div>
  );
}

function buildShadowingForm(text: string, voice: File | null, target: string) {
  const form = new FormData();
  if (target.trim()) form.append("target", target.trim());
  if (text.trim()) form.append("text", text.trim());
  if (voice) form.append("voice", voice, voice.name || "repeat.webm");
  return form;
}

function formatLimit(value: unknown, max: unknown) {
  const current = Number(value || 0);
  const total = Number(max || 0);
  if (!total) return compactNumber(current);
  return `${compactNumber(current)} / ${compactNumber(total)}`;
}

function fallbackPlans(copy: (key: string, fallback: string) => string): PremiumPlan[] {
  return [
    {
      product: "free",
      title: copy("free_plan_title", "Free"),
      tier: "free",
      label: copy("free_plan_label", "Для начала"),
      body: copy("free_plan_body", "Basic text learning, word training, notes, and progress overview. AI Tutor, listening practice, pronunciation scoring, and voice review open in Premium."),
      features: [
        copy("free_feature_daily", "ежедневная привычка и стартовые уроки"),
        copy("free_feature_words", "базовая тренировка слов"),
        copy("free_feature_phrasebook", "notes, Phrasebook, and progress overview"),
        copy("free_feature_phrase_audio", "Phrase audio is available"),
      ],
      locked_features: [
        copy("free_locked_ai_tutor", "AI-guided tutor lessons are locked until Premium"),
        copy("free_locked_listening", "Listening practice and pronunciation scoring need Premium"),
        copy("free_locked_voice_photo", "Voice review and image tools are locked until Premium"),
      ],
      note: copy("free_plan_note", "Подходит для знакомства с продуктом без оплаты."),
      rub_price: "0",
    },
  ];
}

const MENU_ASSET_VERSION = "flux2-20260526-pronunciation-phrases-offline-roleplay";

function assetSlug(view: ViewId) {
  if (view === "word-game") return "word-game";
  if (view === "dashboard") return "progress";
  return view;
}

function menuAssetUrl(view: ViewId, theme: Theme) {
  if (view === "tutor") return "/app/assets/neriva-symbol.png";
  return `/app/assets/icon-${assetSlug(view)}-${theme}.png?v=${MENU_ASSET_VERSION}`;
}
