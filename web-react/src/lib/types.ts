import type { ComponentType } from "react";
import type { LucideProps } from "lucide-react";

export type ViewId =
  | "home"
  | "tutor"
  | "lesson"
  | "practice"
  | "roleplay"
  | "shadowing"
  | "pronunciation"
  | "words"
  | "word-game"
  | "games"
  | "spelling"
  | "vocabulary"
  | "phrasebook"
  | "offline"
  | "level"
  | "progress"
  | "awards"
  | "leaderboard"
  | "limits"
  | "mistakes"
  | "tools"
  | "dashboard"
  | "referral"
  | "premium"
  | "settings";

export type LanguageOption = {
  code: string;
  name?: string;
  native_name?: string;
  nativeName?: string;
  interface_name?: string;
};

export type UserProfile = {
  interface_language?: string;
  learning_language?: string;
  telegram_linked?: boolean;
  telegram_account?: { id?: number; name?: string; label?: string } | null;
  created_at?: string;
  level?: string;
  learning_focus?: string;
  plan?: string;
  premium?: boolean;
  premium_transfer_variant?: "control" | "offer";
  premium_until?: string;
  is_owner?: boolean;
  referral_code?: string;
  referral_count?: number;
  referral_balance?: string;
  referral_withdraw_min?: string;
  referral_invitees?: ReferralInvitee[];
  phrasebook?: PhrasebookItem[];
  invited_by?: string;
  xp?: number;
  xp_level?: number;
  xp_title?: string;
  xp_current?: number;
  xp_needed?: number;
  lessons_today?: number;
  lesson_limit?: number;
  practice_today?: number;
  practice_limit?: number;
  voice_today?: number;
  voice_limit?: number;
  daily_bonus_claims?: string[];
  daily_bonus_last_claimed_at?: string;
  active_lesson_prompt?: string;
  active_lesson_attempt_id?: string;
  active_lesson_instruction?: string;
  habit_log?: Record<string, {
    login?: boolean;
    complete?: boolean;
    claimed?: boolean;
    claimedAt?: string;
    claimed_at?: string;
    lessons?: number;
    practice?: number;
    voice?: number;
  }>;
  navigation_layout?: {
    function_ribbon?: ViewId[];
    mobile_pinned?: ViewId[];
    mobile_more?: ViewId[];
    mobile_rail?: ViewId[];
  };
  lesson_count?: number;
  practice_count?: number;
  word_game_count?: number;
  learned_words?: number;
  mistakes?: number;
};

export type ReferralInvitee = {
  id?: number | string;
  name?: string;
  level?: string;
  xp_level?: number;
  xp?: number;
  reached_level_3?: boolean;
  level_rewarded?: boolean;
  earned?: string;
  joined_at?: string;
};

export type PhrasebookItem = {
  id: string;
  phrase: string;
  translation?: string;
  note?: string;
  source?: "lesson" | "practice" | "roleplay" | "shadowing" | "mistake" | "manual" | "word" | "tool";
  language?: string;
  createdAt?: string;
  created_at?: string;
};

export type AiTutorStep = {
  stage: string;
  kind: string;
  title?: string;
  instruction?: string;
  lesson?: {
    title?: string;
    level?: string;
    theme?: string;
    lesson_goal?: string;
    grammar_focus?: { name?: string; short_explanation_interface?: string; model_sentence_target?: string };
    story?: { title_interface?: string; story_title?: string; text_target?: string; audio_text_target?: string };
    words?: Array<{ id?: string; target?: string; interface_translation?: string; example_sentence_target?: string; example_translation_interface?: string; audio_text_target?: string; example_audio_text_target?: string }>;
    comprehension_questions?: Array<{ id?: string; question_target?: string }>;
    production_task?: { instruction_interface?: string; required_word_count?: number; sentence_count?: string };
  };
  word?: { id?: string; target?: string; interface_translation?: string; example_sentence_target?: string; audio_text_target?: string; example_audio_text_target?: string };
  question?: { id?: string; question_target?: string };
  options?: Array<string | { id?: string; text?: string; correct?: boolean }>;
};

export type AiTutorSession = {
  ID?: string;
  id?: string;
  CurrentStage?: string;
  current_stage?: string;
  Status?: string;
  status?: string;
};

export type AiTutorResponse = {
  session?: AiTutorSession;
  lesson?: AiTutorStep["lesson"];
  current_stage?: string;
  next_step?: AiTutorStep;
  feedback?: { ok?: boolean; message?: string; json?: string } | null;
  feedback_stage?: string;
  xp?: number;
  reward_xp?: number;
  reward_title?: string;
  user?: unknown;
};

export type AiTutorCompletedLesson = {
  session_id?: string;
  lesson_id?: string;
  title?: string;
  topic?: string;
  level?: string;
  completed_at?: string;
  lesson?: AiTutorStep["lesson"];
};

export type AiTutorCompletedLessonsResponse = {
  items?: AiTutorCompletedLesson[];
  total?: number;
};

export type SessionData = {
  authenticated: boolean;
  account?: {
    login?: string;
    password_set?: boolean;
    profile_ready?: boolean;
  };
  user?: UserProfile;
  copy?: Record<string, string>;
  tool_copy?: Record<string, string>;
  system_copy?: Record<string, string>;
  premium_copy?: Record<string, string>;
  interface_languages?: LanguageOption[];
  learning_languages?: LanguageOption[];
  premium_plans?: PremiumPlan[];
  yookassa_enabled?: boolean;
  telegram_login_bot?: string;
  web_app_url?: string;
  support?: {
    telegram?: string;
    email?: string;
  };
  captcha?: {
    enabled?: boolean;
    site_key?: string;
    provider?: string;
  };
  activation?: {
    duration_days?: number;
    tier?: string;
    premium_until?: string;
  };
};

export type PremiumPlan = {
  product: string;
  tier?: string;
  current?: boolean;
  active?: boolean;
  is_current?: boolean;
  title?: string;
  label?: string;
  body?: string;
  features?: string[];
  locked_features?: string[];
  note?: string;
  days_label?: string;
  rub_price?: string | number;
  stars_price?: string | number;
};

export type NavItem = {
  id: ViewId;
  label: string;
  shortLabel?: string;
  group: "learn" | "words" | "growth" | "account";
  description: string;
  icon: ComponentType<LucideProps>;
  accent: string;
};

export type ChatMessage = {
  id: string;
  role: "system" | "user" | "assistant";
  title?: string;
  body: string;
  attachments?: Array<{ type: "image"; url: string; name: string }>;
  tone?: "default" | "success" | "warning" | "danger";
  meta?: string;
  details?: Record<string, unknown>;
};

export type ChoiceOption = {
  id: string;
  text: string;
};

export type WordChallenge = {
  empty?: boolean;
  message?: string;
  prompt?: string;
  context?: string;
  direction?: string;
  options?: ChoiceOption[];
  instruction?: string;
  correct_answer_id?: string;
  word_id?: string;
  word?: string;
  translation?: string;
  reportable?: boolean;
};

export type SpellingChallenge = {
  empty?: boolean;
  message?: string;
  word_id?: string;
  prompt?: string;
  context?: string;
  direction?: string;
};

export type LevelQuestion = {
  index: number;
  total: number;
  question: string;
  options: string[];
  score?: number;
};

export type VocabularyItem = {
  id: string;
  word: string;
  translation?: string;
  context?: string;
  example?: string;
  review_correct_count?: number;
  spelling_correct_count?: number;
  training_count?: number;
};

export type VocabularyPage = {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
};

export type MistakeItem = {
  index?: number;
  review_id?: string;
  word?: string;
  correction?: string;
  context?: string;
  explanation?: string;
  created_at?: string;
  count?: number;
};

export type LeaderboardEntry = {
  name?: string;
  score?: number;
  rating_points?: number;
  xp?: number;
  words?: number;
  mistakes?: number;
  languages?: string[];
  level?: string;
  title?: string;
};

export type TranslatorResult = {
  source_text?: string;
  translation?: string;
  result?: string;
  source_language?: string;
  target_language?: string;
};
