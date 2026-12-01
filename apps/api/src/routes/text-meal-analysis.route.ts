import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import {
  VertexTextMealAnalysisService,
  vertexTextMealAnalysisService,
} from '../services/vertex-text-meal-analysis.service.js';
import { requireAuth } from '../middleware/auth.middleware.js';

export interface TextMealAnalysisRouteOptions {
  textMealAnalysisService?: VertexTextMealAnalysisService;
}

const analyzeTextMealBodySchema = z.object({
  description: z
    .string()
    .transform(val => val.trim())
    .pipe(z.string().min(2, 'Informe a descrição dos alimentos consumidos.').max(1500)),
  windowKey: z.enum(['breakfast', 'lunch', 'afternoon_snack', 'dinner_event']).optional(),
});

/**
 * Rota Zero-Trust para análise nutricional de refeições descritas em texto ou voz via Vertex AI.
 */
export const textMealAnalysisRoutes: FastifyPluginAsync<TextMealAnalysisRouteOptions> = async (
  app,
  opts
) => {
  const service = opts.textMealAnalysisService || vertexTextMealAnalysisService;

  const authenticate = async (req: FastifyRequest, reply: FastifyReply) => {
    return requireAuth(req, reply);
  };

  app.post(
    '/api/v1/meals/analyze-text',
    {
      preHandler: [authenticate],
    },
    async (req: FastifyRequest, reply: FastifyReply) => {
      const parseResult = analyzeTextMealBodySchema.safeParse(req.body);

      if (!parseResult.success) {
        return reply.status(400).send({
          error: 'INVALID_PAYLOAD',
          message: 'Payload inválido para análise de refeição por texto.',
          details: parseResult.error.format(),
        });
      }

      try {
        const result = await service.analyzeMealText({
          ...parseResult.data,
          blindUserId: req.user?.blindUserId,
        });
        return reply.status(200).send(result);
      } catch (err: any) {
        req.log.error(err, 'Erro durante análise textual de refeição no Vertex AI');
        return reply.status(500).send({
          error: 'VERTEX_AI_TEXT_ANALYSIS_FAILED',
          message: 'Não foi possível processar a descrição da refeição no momento.',
          details: err.message,
        });
      }
    }
  );
};
