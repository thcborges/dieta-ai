import { VertexAI } from '@google-cloud/vertexai';
import type { TextMealAnalyzedItem, TextMealAnalysisResult } from '@dieta-ai/core';
import { tokenUsageService } from './token-usage.service.js';

export type { TextMealAnalyzedItem, TextMealAnalysisResult };

export interface AnalyzeTextMealInput {
  description: string;
  windowKey?: string;
  blindUserId?: string;
}

export interface VertexTextMealAnalysisServiceOptions {
  vertexAIClient?: VertexAI;
  projectId?: string;
  region?: string;
  modelName?: string;
}

export const TEXT_MEAL_ANALYSIS_SYSTEM_INSTRUCTION = `Você é o analisador nutricional estruturado @macro-metrics-refeicao do MacroMetrics Pro (dieta-ai).
Sua missão é receber uma descrição livre (digitada ou ditada por voz) de uma refeição completa composta por múltiplos itens, porções ou preparações e decompô-la em cada item individual com densidade nutricional rigorosa por 100g.

DIRETRIZES CENTRAIS (BASEADAS NA SKILL @macro-metrics-refeicao):
1. DECOMPOSIÇÃO DE ITENS E PREPARAÇÕES:
   - Identifique cada alimento, ingrediente ou preparação mencionada na descrição da refeição.
   - Se a entrada não contiver alimentos reconhecíveis, defina "isFoodIdentified": false, explique objetivamente em "feedbackMessage" e retorne "items": [].

2. MEDIDAS EXPLÍCITAS vs. OMISSÃO DE MEDIDAS (REGRA CRÍTICA):
   - Se o usuário informou explicitamente a quantidade ou unidade do item (ex: "200g de arroz", "3 ovos", "150ml de leite", "2 fatias de pão"), converta para gramas aproximadas, defina "hasExplicitMeasure": true, preencha "explicitGrams" com o valor numérico em gramas e "suggestedGrams" com o mesmo valor.
   - Se o usuário NÃO informou a medida/peso daquele item (ex: "comi frango grelhado, arroz e feijão"), defina "hasExplicitMeasure": false, "explicitGrams": null, e forneça em "suggestedGrams" uma porção padrão realista para a refeição (ex: 150g), deixando a premissa explícita em "clarificationNote".

3. GOTCHAS DE COCÇÃO, ÓLEOS E CALORIAS OCULTAS:
   - Nunca omita gorduras ou calorias de óleo, azeite, manteiga ou molhos quando a preparação indicar fritura, refogado, milanesa ou finalização. Inclua essas gorduras na densidade ou como item/premissa explícita com "clarificationNote" direta e sem enrolação.

4. DENSIDADE NUTRICIONAL RIGOROSA:
   - Calcule "per100g" ("calories", "protein", "carbs", "fat", "fiber") usando referências confiáveis (TACO, IBGE ou USDA) e garanta consistência com a regra 4-4-9 (P*4 + C*4 + G*9).

5. FORMATO DE SAÍDA OBRIGATÓRIO:
   - Retorne SEMPRE E EXCLUSIVAMENTE um objeto JSON válido, sem texto fora do JSON:
   {
     "isFoodIdentified": boolean,
     "feedbackMessage": string,
     "items": [
       {
         "name": string,
         "hasExplicitMeasure": boolean,
         "explicitGrams": number | null,
         "suggestedGrams": number,
         "confidence": "high" | "medium" | "low",
         "clarificationNote": string,
         "per100g": {
           "calories": number,
           "protein": number,
           "carbs": number,
           "fat": number,
           "fiber": number
         }
       }
     ]
   }`;

export const DEFAULT_TEXT_MEAL_MODEL = 'gemini-2.5-flash-image';

/**
 * Serviço responsável por analisar descrições textuais ou ditadas por voz de refeições
 * completas via Vertex AI seguindo a skill @macro-metrics-refeicao.
 */
export class VertexTextMealAnalysisService {
  private readonly vertexAI: VertexAI;
  private readonly region: string;
  private readonly modelName: string;
  private readonly projectId: string;

  constructor(options: VertexTextMealAnalysisServiceOptions = {}) {
    this.region = options.region || process.env.GCP_REGION || 'us-central1';
    this.projectId = options.projectId || process.env.GCP_PROJECT_ID || 'thcborges-dieta-ai-dev';
    this.modelName =
      options.modelName ||
      process.env.VERTEX_AI_TEXT_MEAL_MODEL ||
      process.env.VERTEX_AI_FOOD_ESTIMATE_MODEL ||
      process.env.VERTEX_AI_MODEL ||
      DEFAULT_TEXT_MEAL_MODEL;

    this.vertexAI =
      options.vertexAIClient ||
      new VertexAI({
        project: this.projectId,
        location: this.region,
      });
  }

  public getModelName(): string {
    return this.modelName;
  }

  public async analyzeMealText(input: AnalyzeTextMealInput): Promise<TextMealAnalysisResult> {
    const generationConfig: Record<string, any> = {
      temperature: 0.1,
      maxOutputTokens: 1000,
    };
    if (!this.modelName.includes('flash-image')) {
      generationConfig.responseMimeType = 'application/json';
    }

    const generativeModel = this.vertexAI.getGenerativeModel({
      model: this.modelName,
      systemInstruction: TEXT_MEAL_ANALYSIS_SYSTEM_INSTRUCTION,
      generationConfig,
    });

    const contextPrefix = input.windowKey ? `[Janela: ${input.windowKey}] ` : '';
    const userPrompt = `@macro-metrics-refeicao ${contextPrefix}${input.description.trim()}`;

    const response = await generativeModel.generateContent({
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    });

    const usageMetadata = response.response?.usageMetadata;
    if (usageMetadata) {
      await tokenUsageService
        .recordUsage({
          blindUserId: input.blindUserId,
          feature: 'text_meal',
          model: this.modelName,
          promptTokens: usageMetadata.promptTokenCount || 0,
          candidatesTokens: usageMetadata.candidatesTokenCount || 0,
          totalTokens: usageMetadata.totalTokenCount || 0,
        })
        .catch(() => {});
    }

    const responseContent =
      response.response?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';

    const sanitizedText = responseContent
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const parsed = JSON.parse(sanitizedText);

    return {
      isFoodIdentified: Boolean(parsed.isFoodIdentified),
      feedbackMessage:
        parsed.feedbackMessage ||
        (parsed.isFoodIdentified
          ? 'Refeição analisada com sucesso.'
          : 'Nenhum alimento reconhecível foi identificado na descrição.'),
      items: Array.isArray(parsed.items)
        ? parsed.items.map((item: any): TextMealAnalyzedItem => {
            const hasExplicit = Boolean(item.hasExplicitMeasure) && Number(item.explicitGrams) > 0;
            const explicitVal = hasExplicit ? Math.max(1, Math.round(Number(item.explicitGrams))) : null;
            const suggestedVal = Math.max(
              1,
              Math.round(Number(item.suggestedGrams) || explicitVal || 100)
            );
            return {
              name: String(item.name || 'Alimento').trim(),
              hasExplicitMeasure: hasExplicit,
              explicitGrams: explicitVal,
              suggestedGrams: suggestedVal,
              confidence: ['high', 'medium', 'low'].includes(item.confidence)
                ? item.confidence
                : 'medium',
              clarificationNote: item.clarificationNote
                ? String(item.clarificationNote).trim()
                : undefined,
              per100g: {
                calories: Math.max(0, Math.round(Number(item.per100g?.calories) || 0)),
                protein: Math.max(0, Math.round((Number(item.per100g?.protein) || 0) * 10) / 10),
                carbs: Math.max(0, Math.round((Number(item.per100g?.carbs) || 0) * 10) / 10),
                fat: Math.max(0, Math.round((Number(item.per100g?.fat) || 0) * 10) / 10),
                fiber: Math.max(0, Math.round((Number(item.per100g?.fiber) || 0) * 10) / 10),
              },
            };
          })
        : [],
    };
  }
}

export const vertexTextMealAnalysisService = new VertexTextMealAnalysisService();
