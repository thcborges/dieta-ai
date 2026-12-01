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
