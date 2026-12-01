import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';
import { textMealAnalysisRoutes } from '../src/routes/text-meal-analysis.route.js';
import {
  VertexTextMealAnalysisService,
  TEXT_MEAL_ANALYSIS_SYSTEM_INSTRUCTION,
  type TextMealAnalysisResult,
} from '../src/services/vertex-text-meal-analysis.service.js';
import { authService } from '../src/services/auth.service.js';
import { TokenUsageService } from '../src/services/token-usage.service.js';

describe('Text/Voice Meal Analysis via Vertex AI (@macro-metrics-refeicao) & Zero-Trust Suite', () => {
  let app: ReturnType<typeof Fastify>;
  let mockService: {
    analyzeMealText: ReturnType<typeof vi.fn>;
  };
  let validAuthHeader: { authorization: string };

  beforeEach(async () => {
    mockService = {
      analyzeMealText: vi.fn(),
    };

    const sessionToken = authService.createSessionToken({
      sub: 'test-user-text-meal',
      blindUserId: 'blind-text-123',
      email: 'user@example.com',
      name: 'Test User',
      isAdmin: false,
    });
    validAuthHeader = { authorization: `Bearer ${sessionToken}` };

    app = Fastify({ logger: false });
    await app.register(textMealAnalysisRoutes, {
      textMealAnalysisService: mockService as unknown as VertexTextMealAnalysisService,
    });
    await app.ready();
  });

  it('deve retornar erro 401 se a requisição não for autenticada (Zero-Trust)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/meals/analyze-text',
      payload: {
        description: '200g de frango grelhado com arroz',
      },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error).toBe('UNAUTHORIZED');
  });

  it('deve rejeitar descrição vazia ou curta demais com 400 INVALID_PAYLOAD', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/meals/analyze-text',
      headers: validAuthHeader,
      payload: {
        description: ' ',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('INVALID_PAYLOAD');
  });

  it('deve retornar itens com medidas explícitas preenchidas e itens sem medida com explicitGrams: null + suggestedGrams', async () => {
    const expectedResult: TextMealAnalysisResult = {
      isFoodIdentified: true,
      feedbackMessage: '2 alimentos identificados na refeição.',
      items: [
        {
          name: 'Filé de Frango Grelhado',
          hasExplicitMeasure: true,
          explicitGrams: 200,
          suggestedGrams: 200,
          confidence: 'high',
          clarificationNote: 'Medida explícita de 200g informada na descrição.',
          per100g: {
            calories: 159,
            protein: 32,
            carbs: 0,
            fat: 3.2,
            fiber: 0,
          },
        },
        {
          name: 'Arroz Branco Cozido',
          hasExplicitMeasure: false,
          explicitGrams: null,
          suggestedGrams: 150,
          confidence: 'medium',
          clarificationNote: 'Porção não informada; padrão sugerido de 150g.',
          per100g: {
            calories: 130,
            protein: 2.7,
            carbs: 28.2,
            fat: 0.3,
            fiber: 0.4,
          },
        },
      ],
    };

    mockService.analyzeMealText.mockResolvedValueOnce(expectedResult);

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/meals/analyze-text',
      headers: validAuthHeader,
      payload: {
        description: '200g de frango grelhado com arroz',
        windowKey: 'lunch',
      },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as TextMealAnalysisResult;
    expect(body.isFoodIdentified).toBe(true);
    expect(body.items).toHaveLength(2);
    expect(body.items[0].hasExplicitMeasure).toBe(true);
    expect(body.items[0].explicitGrams).toBe(200);
    expect(body.items[1].hasExplicitMeasure).toBe(false);
    expect(body.items[1].explicitGrams).toBeNull();
    expect(body.items[1].suggestedGrams).toBe(150);
    expect(mockService.analyzeMealText).toHaveBeenCalledWith(
      expect.objectContaining({
        description: '200g de frango grelhado com arroz',
        windowKey: 'lunch',
        blindUserId: 'blind-text-123',
      })
    );
  });

  it('deve incluir as diretrizes da skill @macro-metrics-refeicao no system prompt (óleos, cocção, premissas)', () => {
    expect(TEXT_MEAL_ANALYSIS_SYSTEM_INSTRUCTION).toContain('óleo');
    expect(TEXT_MEAL_ANALYSIS_SYSTEM_INSTRUCTION).toContain('hasExplicitMeasure');
    expect(TEXT_MEAL_ANALYSIS_SYSTEM_INSTRUCTION).toContain('explicitGrams');
    expect(TEXT_MEAL_ANALYSIS_SYSTEM_INSTRUCTION).toContain('suggestedGrams');
  });

  it('deve chamar Vertex AI com o modelo configurado e parsear JSON mesmo com cercas markdown', async () => {
    const generateContentMock = vi.fn().mockResolvedValueOnce({
      response: {
        candidates: [
          {
            content: {
              parts: [
                {
                  text:
                    '```json\n' +
                    JSON.stringify({
                      isFoodIdentified: true,
                      feedbackMessage: 'Análise concluída.',
                      items: [
                        {
                          name: 'Ovo Cozido',
                          hasExplicitMeasure: true,
                          explicitGrams: 150,
                          suggestedGrams: 150,
                          confidence: 'high',
                          per100g: { calories: 146, protein: 13.3, carbs: 0.6, fat: 9.5, fiber: 0 },
                        },
                      ],
                    }) +
                    '\n```',
                },
              ],
            },
          },
        ],
        usageMetadata: {
          promptTokenCount: 200,
          candidatesTokenCount: 120,
          totalTokenCount: 320,
        },
      },
    });

    const getGenerativeModelMock = vi.fn().mockReturnValue({
      generateContent: generateContentMock,
    });

    const service = new VertexTextMealAnalysisService({
      vertexAIClient: { getGenerativeModel: getGenerativeModelMock } as any,
      modelName: 'gemini-2.5-flash-image',
    });

    const res = await service.analyzeMealText({
      description: '3 ovos cozidos',
      blindUserId: 'blind-unit-1',
    });

    expect(res.isFoodIdentified).toBe(true);
    expect(res.items[0].name).toBe('Ovo Cozido');
    expect(res.items[0].explicitGrams).toBe(150);
    expect(getGenerativeModelMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemini-2.5-flash-image',
      })
    );
    // Garante que flash-image não recebe responseMimeType incompatível
    const configArg = getGenerativeModelMock.mock.calls[0][0].generationConfig;
    expect(configArg.responseMimeType).toBeUndefined();
  });

  it('deve contabilizar tokens de text_meal no TokenUsageService corretamente', async () => {
    const usageService = new TokenUsageService();
    await usageService.recordUsage({
      blindUserId: 'buser_1',
      feature: 'text_meal',
      model: 'gemini-2.5-flash-image',
      promptTokens: 300,
      candidatesTokens: 150,
      totalTokens: 450,
      date: '2026-12-01',
    });

    const stats = await usageService.getUsageStats({ startDate: '2026-12-01', endDate: '2026-12-01' });
    expect(stats.summary.totalTokens).toBe(450);
    expect(stats.summary.totalTextMealRequests).toBe(1);
    expect(stats.summary.avgTokensTextMeal).toBe(450);
    expect(stats.dailySeries[0]?.textMealTokens).toBe(450);
  });
});
