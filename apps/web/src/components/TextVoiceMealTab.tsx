import React, { useState, useRef } from 'react';
import type { MealWindow, TextMealAnalyzedItem, TextMealAnalysisResult } from '@dieta-ai/core';
import {
  Mic,
  MicOff,
  Sparkles,
  Trash2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  ChevronLeft,
  Cpu,
  CheckCircle2,
} from 'lucide-react';
import type { LoggedFood } from './MealBuilder.js';
import {
  SpeechToTextService,
  defaultSpeechToTextService,
  type SttEngine,
  type SttMode,
  type SttStatus,
} from '../services/speech-to-text.service.js';

interface ReviewTextMealItem {
  id: string;
  name: string;
  hasExplicitMeasure: boolean;
  gramsInput: string;
  suggestedGrams: number;
  confidence: 'high' | 'medium' | 'low';
  clarificationNote?: string;
  per100g: TextMealAnalyzedItem['per100g'];
}

export interface TextVoiceMealTabProps {
  windowKey: MealWindow;
  onAddFood: (window: MealWindow, item: LoggedFood) => void;
  onSuccessComplete?: () => void;
  token?: string;
  sttService?: SpeechToTextService;
}

/**
 * Aba Texto / Voz (IA) baseada na skill @macro-metrics-refeicao:
 * - Captura fala via Speech-to-Text híbrido (Nativo Android/Web Speech + Fallback Whisper local WASM)
 * - Decompõe a refeição via Vertex AI preservando medidas informadas e deixando medidas omitidas em branco
 */
export const TextVoiceMealTab: React.FC<TextVoiceMealTabProps> = ({
  windowKey,
  onAddFood,
  onSuccessComplete,
  token: propsToken,
  sttService = defaultSpeechToTextService,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [description, setDescription] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [sttMode, setSttMode] = useState<SttMode>('auto');
  const [sttStatus, setSttStatus] = useState<SttStatus>('idle');
  const [activeEngine, setActiveEngine] = useState<SttEngine | null>(null);
  const [modelProgress, setModelProgress] = useState<number | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [items, setItems] = useState<ReviewTextMealItem[]>([]);
  const baseTextBeforeListenRef = useRef('');

  const isListening = sttStatus === 'listening';

  const getToken = (): string | undefined => {
    if (propsToken) return propsToken;
    try {
      const saved = localStorage.getItem('macrometrics_auth_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        return parsed.sessionToken || parsed.idToken;
      }
    } catch {
      // ignore storage errors
    }
    return undefined;
  };

  const handleToggleMic = async () => {
    setErrorMessage(null);
    if (isListening) {
      await sttService.stopListening();
      setInterimTranscript('');
      return;
    }

    baseTextBeforeListenRef.current = description.trim();
    try {
      const engine = await sttService.startListening(sttMode, {
        onStatusChange: status => {
          setSttStatus(status);
          if (status === 'idle' || status === 'error') {
            setInterimTranscript('');
          }
        },
        onModelProgress: pct => setModelProgress(pct),
        onEngineSwitch: newEngine => setActiveEngine(newEngine),
        onError: msg => setErrorMessage(msg),
        onTranscript: (text, isFinal) => {
          if (isFinal) {
            setDescription(prev => {
              const trimmedPrev = prev.trim();
              return trimmedPrev ? `${trimmedPrev} ${text}` : text;
            });
            setInterimTranscript('');
          } else {
            setInterimTranscript(text);
          }
        },
      });
      setActiveEngine(engine);
    } catch (err: any) {
      setSttStatus('error');
      setErrorMessage(err?.message || 'Não foi possível iniciar o microfone neste dispositivo.');
    }
  };

  const handleAnalyzeText = async () => {
    if (!description.trim()) return;
    if (isListening) {
      await sttService.stopListening();
    }

    setIsAnalyzing(true);
    setErrorMessage(null);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      const token = getToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch('/api/v1/meals/analyze-text', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          description: description.trim(),
          windowKey,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Erro ao analisar descrição da refeição com a IA.');
      }

      const parsedResult = data as TextMealAnalysisResult;
      if (!parsedResult.isFoodIdentified || !parsedResult.items?.length) {
        setErrorMessage(
          parsedResult.feedbackMessage ||
            'Nenhum alimento foi reconhecido na descrição. Informe os alimentos e tente novamente.'
        );
        return;
      }

      const mapped: ReviewTextMealItem[] = parsedResult.items.map((it, idx) => ({
        id: `txt_item_${Date.now()}_${idx}`,
        name: it.name,
        hasExplicitMeasure: it.hasExplicitMeasure,
        gramsInput:
          it.hasExplicitMeasure && it.explicitGrams && it.explicitGrams > 0
            ? String(it.explicitGrams)
            : '',
        suggestedGrams: it.suggestedGrams || 100,
        confidence: it.confidence,
        clarificationNote: it.clarificationNote,
        per100g: it.per100g,
      }));

      setItems(mapped);
      setStep(2);
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Falha ao analisar a descrição. Verifique sua conexão e tente novamente.'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleGramsChange = (itemId: string, rawValue: string) => {
    setItems(prev =>
      prev.map(it => (it.id === itemId ? { ...it, gramsInput: rawValue } : it))
    );
  };

  const handleAcceptSuggestion = (itemId: string, suggestedGrams: number) => {
    setItems(prev =>
      prev.map(it =>
        it.id === itemId ? { ...it, gramsInput: String(suggestedGrams) } : it
      )
    );
  };

  const handleRemoveItem = (itemId: string) => {
    setItems(prev => prev.filter(it => it.id !== itemId));
  };

  const computeTotals = (it: ReviewTextMealItem) => {
    const grams = Number(it.gramsInput);
    const validGrams = !Number.isNaN(grams) && grams > 0 ? grams : 0;
    const ratio = validGrams / 100;
    return {
      grams: validGrams,
      calories: Math.round(it.per100g.calories * ratio),
      protein: Math.round(it.per100g.protein * ratio * 10) / 10,
      carbs: Math.round(it.per100g.carbs * ratio * 10) / 10,
      fat: Math.round(it.per100g.fat * ratio * 10) / 10,
      fiber: Math.round(it.per100g.fiber * ratio * 10) / 10,
    };
  };

  const hasMissingMeasures = items.some(it => {
    const num = Number(it.gramsInput);
    return it.gramsInput.trim() === '' || Number.isNaN(num) || num <= 0;
  });

  const totals = items.reduce(
    (acc, it) => {
      const t = computeTotals(it);
      return {
        calories: acc.calories + t.calories,
        protein: Math.round((acc.protein + t.protein) * 10) / 10,
        carbs: Math.round((acc.carbs + t.carbs) * 10) / 10,
        fat: Math.round((acc.fat + t.fat) * 10) / 10,
        fiber: Math.round((acc.fiber + t.fiber) * 10) / 10,
      };
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  );

  const handleConfirm = () => {
    if (items.length === 0 || hasMissingMeasures) return;

    items.forEach(it => {
      const itemTotals = computeTotals(it);
      onAddFood(windowKey, {
        id: `item_text_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        foodId: `text_ai_${it.name.toLowerCase().replace(/\s+/g, '_').slice(0, 30)}`,
        name: it.name,
        grams: itemTotals.grams,
        calories: itemTotals.calories,
        protein: itemTotals.protein,
        carbs: itemTotals.carbs,
        fat: itemTotals.fat,
        fiber: itemTotals.fiber,
      });
    });

    setStep(1);
    setDescription('');
    setItems([]);
    onSuccessComplete?.();
  };

  if (step === 1) {
    return (
      <div className="space-y-4">
        {/* Modo STT & Indicador Mobile */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-m3-surface-container-low border border-m3-outline-variant/60 rounded-2xl p-3">
          <div className="flex items-center gap-2 text-xs text-m3-on-surface-variant">
            <Cpu className="w-4 h-4 text-m3-primary shrink-0" />
            <span>
              {sttMode === 'whisper_local'
                ? 'Modo Offline (Whisper)'
                : activeEngine === 'whisper_wasm'
                  ? 'Whisper Local Ativo'
                  : 'Voz Híbrida PT-BR (Nativo + Whisper Fallback)'}
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              setSttMode(prev => (prev === 'auto' ? 'whisper_local' : 'auto'))
            }
            className={`px-2.5 py-1 rounded-xl text-[11px] font-medium border transition-colors ${
              sttMode === 'whisper_local'
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                : 'bg-m3-surface-container-high text-m3-outline hover:text-m3-on-surface border-m3-outline-variant'
            }`}
          >
            {sttMode === 'whisper_local' ? 'Usar Automático' : 'Whisper Local'}
          </button>
        </div>

        {/* Progresso de download do modelo Whisper na primeira execução */}
        {sttStatus === 'loading_model' && (
          <div className="p-3 rounded-2xl bg-m3-surface-container-high border border-m3-primary/40 text-xs flex items-center gap-2 text-m3-primary">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>
              Carregando modelo local Whisper ({modelProgress ?? 0}%)... ficará em cache no aparelho.
            </span>
          </div>
        )}

        {sttStatus === 'transcribing' && (
          <div className="p-3 rounded-2xl bg-m3-surface-container-high border border-sky-500/40 text-xs flex items-center gap-2 text-sky-300">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>Transcrevendo fala localmente...</span>
          </div>
        )}

        {/* Campo de Texto + Botão Microfone */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="text-voice-meal-input"
              className="text-xs font-medium text-m3-on-surface-variant"
            >
              Descreva os alimentos e quantidades (digite ou fale no microfone)
            </label>
            <button
              type="button"
              onClick={handleToggleMic}
              aria-label={isListening ? 'Parar ditado por voz' : 'Ditar refeição por voz'}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                isListening
                  ? 'bg-red-500/20 text-red-300 border-red-500/50 animate-pulse'
                  : 'bg-m3-primary/15 text-m3-primary border-m3-primary/40 hover:bg-m3-primary/25'
              }`}
            >
              {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{isListening ? 'Parar' : 'Falar'}</span>
            </button>
          </div>

          <textarea
            id="text-voice-meal-input"
            aria-label="Descreva os alimentos e quantidades"
            value={interimTranscript ? `${description} ${interimTranscript}`.trim() : description}
            onChange={e => setDescription(e.target.value)}
            rows={4}
            placeholder="Ex: 200g de peito de frango grelhado, arroz branco, feijão preto e 1 colher de azeite"
            className="w-full px-3.5 py-2.5 bg-m3-surface-container-low border border-m3-outline-variant rounded-2xl text-sm text-m3-on-surface placeholder:text-m3-outline/60 focus:outline-none focus:border-m3-primary resize-none"
          />

          <p className="text-[11px] text-m3-outline">
            Itens sem medida na frase ficarão em branco na revisão para preenchimento ou aceitação em 1 toque.
          </p>
        </div>

        {errorMessage && (
          <div className="p-3 rounded-2xl bg-red-950/40 border border-red-500/40 flex items-start gap-2 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleAnalyzeText}
          disabled={isAnalyzing || !description.trim()}
          className="w-full py-3 rounded-2xl bg-m3-primary text-m3-on-primary font-semibold text-sm flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-50"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Calculando macros com IA...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Analisar Refeição com IA</span>
            </>
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setStep(1)}
          className="flex items-center gap-1 text-xs text-m3-outline hover:text-m3-on-surface transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Editar descrição</span>
        </button>
        <span className="text-[11px] font-mono text-m3-outline">
          {items.length} {items.length === 1 ? 'item identificado' : 'itens identificados'}
        </span>
      </div>

      {/* Lista de revisão */}
      <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1 custom-scrollbar">
        {items.map(item => {
          const itemTotals = computeTotals(item);
          const isBlank = item.gramsInput.trim() === '' || Number(item.gramsInput) <= 0;

          return (
            <div
              key={item.id}
              className={`p-3.5 rounded-2xl border space-y-2.5 ${
                isBlank
                  ? 'bg-amber-950/20 border-amber-500/50'
                  : 'bg-m3-surface-container-low border-m3-outline-variant/60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-sm font-semibold text-m3-on-surface">{item.name}</span>
                    {!item.hasExplicitMeasure && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        <AlertTriangle className="w-3 h-3" />
                        Medida pendente
                      </span>
                    )}
                    {item.hasExplicitMeasure && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        <CheckCircle2 className="w-3 h-3" />
                        Medida informada
                      </span>
                    )}
                  </div>
                  {item.clarificationNote && (
                    <p className="text-[11px] text-amber-200/80 mt-1 leading-snug">
                      {item.clarificationNote}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleRemoveItem(item.id)}
                  aria-label={`Remover ${item.name}`}
                  className="p-1.5 rounded-lg text-m3-outline hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-m3-outline-variant/30">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor={`grams-${item.id}`}
                    className="text-xs text-m3-outline"
                  >
                    Porção (g):
                  </label>
                  <input
                    id={`grams-${item.id}`}
                    type="number"
                    min="1"
                    max="3000"
                    aria-label={`Porção em gramas de ${item.name}`}
                    value={item.gramsInput}
                    placeholder={`${item.suggestedGrams}`}
                    onChange={e => handleGramsChange(item.id, e.target.value)}
                    className={`w-20 px-2.5 py-1.5 rounded-xl bg-m3-surface-container-high border text-xs font-mono text-m3-on-surface text-center focus:outline-none ${
                      isBlank
                        ? 'border-amber-400 focus:border-amber-300'
                        : 'border-m3-outline-variant focus:border-m3-primary'
                    }`}
                  />
                  {!item.hasExplicitMeasure && (
                    <button
                      type="button"
                      onClick={() => handleAcceptSuggestion(item.id, item.suggestedGrams)}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[11px] font-medium transition-colors"
                    >
                      Usar {item.suggestedGrams}g
                    </button>
                  )}
                </div>

                <div className="text-[11px] font-mono text-m3-on-surface-variant flex items-center gap-2">
                  <span className="font-semibold text-m3-on-surface">{itemTotals.calories} kcal</span>
                  <span className="text-emerald-400">{itemTotals.protein}g P</span>
                  <span className="text-amber-400">{itemTotals.carbs}g C</span>
                  <span className="text-purple-400">{itemTotals.fat}g G</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Total consolidado */}
      <div className="p-3 rounded-2xl bg-m3-surface-container-lowest border border-m3-outline-variant/50 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <span className="text-m3-outline uppercase">Total Estimado:</span>
        <div className="flex items-center gap-2.5">
          <span className="font-bold text-m3-on-surface">{totals.calories} kcal</span>
          <span className="text-emerald-400">{totals.protein}g P</span>
          <span className="text-amber-400">{totals.carbs}g C</span>
          <span className="text-purple-400">{totals.fat}g G</span>
          <span className="text-sky-400">{totals.fiber}g Fib</span>
        </div>
      </div>

      {hasMissingMeasures && (
        <p className="text-xs text-amber-300 text-center">
          Preencha as gramas em branco (ou toque em "Usar Xg") para confirmar o lançamento.
        </p>
      )}

      <button
        type="button"
        onClick={handleConfirm}
        disabled={items.length === 0 || hasMissingMeasures}
        className="w-full py-3 rounded-2xl bg-emerald-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-40"
      >
        Confirmar Lançamento
      </button>
    </div>
  );
};
