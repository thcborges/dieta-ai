/**
 * Shared Type Definitions & DTOs: MacroMetrics Pro (dieta-ai)
 */

export type Environment = 'development' | 'production' | 'test';

export interface SessionContextEvent {
  type: string;
  timestamp: string;
  path?: string;
  payload?: Record<string, unknown>;
}

export interface TelemetryErrorEvent {
  errorId: string;
  timestamp: string;
  environment: Environment;
  message: string;
  stack?: string;
  userId?: string;
  sessionId?: string;
  recentEvents: SessionContextEvent[];
}

export interface TelegramAlertPayload {
  chatId: string;
  text: string;
  parseMode?: 'Markdown' | 'HTML';
}

export interface HealerJob {
  errorId: string;
  errorMessage: string;
  errorStack?: string;
  recentEvents: SessionContextEvent[];
  environment: Environment;
  branchName: string;
}

export interface HealerJobResult {
  errorId: string;
  branchName: string;
  pullRequestUrl?: string;
  success: boolean;
  message: string;
}

export type DietGoal = 'weight_loss' | 'weight_gain' | 'muscle_gain' | 'maintenance';
export type BmrSource = 'mifflin_st_jeor' | 'manual_bioimpedance';

export interface UserBiometrics {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  isMale: boolean;
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'very_active' | 'extra_active';
  proteinTargetGPerKg?: number;
  fixedProteinTargetG?: number;
  bmrSource?: BmrSource;
  manualBmr?: number;
  goal?: DietGoal;
}

export interface MacroBreakdown {
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatsGrams: number;
  fiberGrams?: number;
}

export interface FoodItemDto {
  id: string;
  name: string;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatsPer100g: number;
  fiberPer100g?: number;
  servingUnit: string;
  defaultServingGrams: number;
  isSocialEventFood?: boolean;
  isCustom?: boolean;
  blindUserId?: string;
}

export type MealWindow = 'breakfast' | 'lunch' | 'afternoon_snack' | 'dinner';

export interface LoggedFoodItemDto {
  foodId: string;
  name: string;
  servingGrams: number;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatsGrams: number;
  fiberGrams?: number;
}

export interface UserMacroTargetsDto {
  calories: number;
  proteinGrams: number;
  carbGrams: number;
  fatGrams: number;
  fiberGrams: number;
}

export interface UserProfileDto {
  id: string;
  email: string;
  name: string;
  picture?: string;
  biometrics?: UserBiometrics;
  customMacros?: UserMacroTargetsDto;
}

export interface UserDocumentDto {
  id: string;
  email: string;
  name: string;
  picture?: string;
  googleSub?: string;
  blindUserId: string;
  isAdmin: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string;
}

export interface LgpdDeletionRequestDto {
  userId: string;
  pseudonymId: string;
  requestedAt: string;
  scheduledPurgeAt: string;
  status: 'PENDING_15_DAYS' | 'COMPLETED' | 'CANCELLED';
}

export type WeeklyThermometerStatus =
  | 'optimal'
  | 'warning'
  | 'blown'
  | 'critical_deficit'
  | 'surplus_drift';

export interface RollingDayLog {
  date: string;
  calories: number;
  proteinGrams?: number;
}

export interface WeeklyThermometerInput {
  goal: DietGoal;
  dailyTargetCalories: number;
  tdee: number;
  weightKg: number;
  dailyDeficitKcal?: number;
  dailySurplusKcal?: number;
  tolerancePercent?: number; // default: 3 (%)
  days: RollingDayLog[]; // Up to 7 days
}

export interface WeeklyThermometerAlert {
  code:
    | 'BLOWN_BUDGET'
    | 'WARNING_BUDGET'
    | 'CRITICAL_WEIGHT_LOSS'
    | 'WARNING_LOW_CALORIES'
    | 'MAINTENANCE_DRIFT_HIGH'
    | 'MAINTENANCE_DRIFT_LOW';
  severity: 'INFO' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  message: string;
}

export interface WeeklyThermometerReport {
  goal: DietGoal;
  daysCount: number;
  totalTargetCalories: number;
  totalActualCalories: number;
  weeklySlipKcal: number;
  thermalRatioPercent: number;
  adherenceScorePercent: number;
  status: WeeklyThermometerStatus;
  projectedWeightDeltaKg: number;
  neutralizedDeficitDays?: number;
  alerts: WeeklyThermometerAlert[];
}

export interface DiaryHistoryItem {
  date: string;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number;
}

export interface DiaryDatesResponse {
  dates: string[];
  count: number;
}

export interface DiaryHistoryResponse {
  history: DiaryHistoryItem[];
  days: number;
  endDate: string;
}

export type AIFeatureType = 'photo_meal' | 'food_estimate' | 'text_meal';

export interface TextMealNutritionalDensity {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface TextMealAnalyzedItem {
  name: string;
  hasExplicitMeasure: boolean;
  explicitGrams: number | null;
  suggestedGrams: number;
  confidence: 'high' | 'medium' | 'low';
  clarificationNote?: string;
  per100g: TextMealNutritionalDensity;
}

export interface TextMealAnalysisResult {
  isFoodIdentified: boolean;
  feedbackMessage: string;
  items: TextMealAnalyzedItem[];
}

export interface TokenUsageRecord {
  id: string;
  blindUserId: string;
  feature: AIFeatureType;
  model: string;
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
  date: string; // YYYY-MM-DD
  timestamp: string; // ISO 8601
}

export interface TokenUsageDailyPoint {
  date: string;
  totalTokens: number;
  photoTokens: number;
  foodEstimateTokens: number;
  textMealTokens?: number;
  costUsd: number;
  requestsCount: number;
}

export interface TokenUsageMetrics {
  totalTokens: number;
  promptTokens: number;
  candidatesTokens: number;
  estimatedCostUsd: number;
  avgTokensPhotoMeal: number;
  avgTokensFoodEstimate: number;
  avgTokensTextMeal?: number;
  projectedMonthlyTokensPerUser: number;
  totalRequests: number;
  totalPhotoRequests: number;
  totalFoodEstimateRequests: number;
  totalTextMealRequests?: number;
}

export interface AdminTokenUsageResponse {
  summary: TokenUsageMetrics;
  dailySeries: TokenUsageDailyPoint[];
  userList: string[]; // List of anonymized user hashes (e.g. 'User_9a4f...')
  startDate: string;
  endDate: string;
  selectedUserHash?: string;
}


