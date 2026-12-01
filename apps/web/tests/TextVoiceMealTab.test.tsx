import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TextVoiceMealTab } from '../src/components/TextVoiceMealTab.js';
import type { SpeechToTextService } from '../src/services/speech-to-text.service.js';

describe('TextVoiceMealTab (@macro-metrics-refeicao Texto & Voz Híbrida)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('deve transcrever voz para a textarea via SpeechToTextService híbrido e permitir editar antes de enviar', async () => {
    const mockSttService: Partial<SpeechToTextService> = {
      startListening: vi.fn(async (_mode, callbacks) => {
        callbacks.onStatusChange?.('listening');
        callbacks.onTranscript?.('200g de peito de frango grelhado e arroz branco', true);
        return 'web_speech';
      }),
      stopListening: vi.fn(async () => undefined),
    };

    render(
      <TextVoiceMealTab
        windowKey="lunch"
        onAddFood={vi.fn()}
        sttService={mockSttService as SpeechToTextService}
        token="mock-jwt-token"
      />
    );

    const micBtn = screen.getByRole('button', { name: /Ditar refeição por voz/i });
    fireEvent.click(micBtn);

    const textarea = await screen.findByLabelText(/Descreva os alimentos e quantidades/i);
    await waitFor(() => {
      expect((textarea as HTMLTextAreaElement).value).toContain(
        '200g de peito de frango grelhado e arroz branco'
      );
    });
  });

  it('deve enviar descrição para POST /api/v1/meals/analyze-text e deixar sem medida em branco com botão de 1 toque na confirmação', async () => {
    const onAddFoodMock = vi.fn();
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        isFoodIdentified: true,
        feedbackMessage: '2 itens encontrados.',
        items: [
          {
            name: 'Filé de Frango Grelhado',
            hasExplicitMeasure: true,
            explicitGrams: 200,
            suggestedGrams: 200,
            confidence: 'high',
            per100g: { calories: 159, protein: 32, carbs: 0, fat: 3.2, fiber: 0 },
          },
          {
            name: 'Arroz Branco Cozido',
            hasExplicitMeasure: false,
            explicitGrams: null,
            suggestedGrams: 150,
            confidence: 'medium',
            clarificationNote: 'Medida não informada na frase; porção padrão sugerida de 150g.',
            per100g: { calories: 130, protein: 2.7, carbs: 28.2, fat: 0.3, fiber: 0.4 },
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <TextVoiceMealTab
        windowKey="lunch"
        onAddFood={onAddFoodMock}
        token="jwt-token-abc"
      />
    );

    const textarea = screen.getByLabelText(/Descreva os alimentos e quantidades/i);
    fireEvent.change(textarea, { target: { value: '200g de frango grelhado e arroz' } });

    const analyzeBtn = screen.getByRole('button', { name: /Analisar Refeição com IA/i });
    fireEvent.click(analyzeBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/meals/analyze-text',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer jwt-token-abc',
          }),
        })
      );
    });

    // Etapa 2: Frango veio pré-preenchido (200), Arroz veio em branco ('')
    const frangoInput = (await screen.findByLabelText(/Porção em gramas de Filé de Frango Grelhado/i)) as HTMLInputElement;
    const arrozInput = screen.getByLabelText(/Porção em gramas de Arroz Branco Cozido/i) as HTMLInputElement;

    expect(frangoInput.value).toBe('200');
    expect(arrozInput.value).toBe('');

    // Botão de confirmar deve estar bloqueado enquanto houver item com medida em branco
    const confirmBtn = screen.getByRole('button', { name: /Confirmar Lançamento/i });
    expect(confirmBtn).toBeDisabled();

    // Aceita sugestão com 1 toque ("Usar 150g")
    const acceptSuggestionBtn = screen.getByRole('button', { name: /Usar 150g/i });
    fireEvent.click(acceptSuggestionBtn);

    expect(arrozInput.value).toBe('150');
    expect(confirmBtn).not.toBeDisabled();

    // Confirma lançamento na janela correta ('lunch')
    fireEvent.click(confirmBtn);

    expect(onAddFoodMock).toHaveBeenCalledTimes(2);
    expect(onAddFoodMock).toHaveBeenCalledWith(
      'lunch',
      expect.objectContaining({
        name: 'Filé de Frango Grelhado',
        grams: 200,
        protein: 64,
      })
    );
    expect(onAddFoodMock).toHaveBeenCalledWith(
      'lunch',
      expect.objectContaining({
        name: 'Arroz Branco Cozido',
        grams: 150,
      })
    );
  });

  it('deve permitir alternar manualmente para Whisper Local (Offline) e digitar gramas manualmente no item em branco', async () => {
    const onAddFoodMock = vi.fn();
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        isFoodIdentified: true,
        feedbackMessage: '1 item identificado.',
        items: [
          {
            name: 'Feijão Preto Cozido',
            hasExplicitMeasure: false,
            explicitGrams: null,
            suggestedGrams: 100,
            confidence: 'medium',
            per100g: { calories: 77, protein: 4.5, carbs: 14, fat: 0.5, fiber: 8.4 },
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <TextVoiceMealTab
        windowKey="dinner_event"
        onAddFood={onAddFoodMock}
        token="jwt-token-xyz"
      />
    );

    const whisperToggle = screen.getByRole('button', { name: /Whisper Local/i });
    fireEvent.click(whisperToggle);
    expect(screen.getByText(/Modo Offline \(Whisper\)/i)).toBeInTheDocument();

    const textarea = screen.getByLabelText(/Descreva os alimentos e quantidades/i);
    fireEvent.change(textarea, { target: { value: 'feijão preto' } });
    fireEvent.click(screen.getByRole('button', { name: /Analisar Refeição com IA/i }));

    const feijaoInput = (await screen.findByLabelText(/Porção em gramas de Feijão Preto Cozido/i)) as HTMLInputElement;
    expect(feijaoInput.value).toBe('');

    fireEvent.change(feijaoInput, { target: { value: '120' } });
    const confirmBtn = screen.getByRole('button', { name: /Confirmar Lançamento/i });
    expect(confirmBtn).not.toBeDisabled();

    fireEvent.click(confirmBtn);
    expect(onAddFoodMock).toHaveBeenCalledWith(
      'dinner_event',
      expect.objectContaining({
        name: 'Feijão Preto Cozido',
        grams: 120,
      })
    );
  });
});
