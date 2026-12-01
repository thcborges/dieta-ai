import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  SpeechToTextService,
  resampleFloat32To16kHz,
  type SttCapabilities,
} from '../src/services/speech-to-text.service.js';

describe('SpeechToTextService (Híbrido Moto G73 5G: Capacitor Native + Web Speech API + Whisper Local)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('deve priorizar Capacitor SpeechRecognition em plataforma nativa Android quando disponível', async () => {
    const startMock = vi.fn().mockResolvedValue({ matches: ['200 gramas de frango grelhado'] });
    const stopMock = vi.fn().mockResolvedValue(undefined);
    const addListenerMock = vi.fn().mockResolvedValue({ remove: vi.fn() });

    const service = new SpeechToTextService({
      isNativePlatform: () => true,
      getCapacitorSpeechPlugin: async () => ({
        available: async () => ({ available: true }),
        checkPermissions: async () => ({ speechRecognition: 'granted' }),
        requestPermissions: async () => ({ speechRecognition: 'granted' }),
        start: startMock,
        stop: stopMock,
        addListener: addListenerMock,
        removeAllListeners: async () => undefined,
      }),
    });

    const transcripts: Array<{ text: string; isFinal: boolean }> = [];
    const engine = await service.startListening('auto', {
      onTranscript: (text, isFinal) => transcripts.push({ text, isFinal }),
    });

    expect(engine).toBe('capacitor_native');
    expect(startMock).toHaveBeenCalledWith(
      expect.objectContaining({
        language: 'pt-BR',
        partialResults: true,
      })
    );
    expect(transcripts[0]?.text).toBe('200 gramas de frango grelhado');
  });

  it('deve usar Web Speech API em tempo real no navegador mobile (Moto G73 PWA) quando não estiver em APK nativo', async () => {
    let createdRecognition: any = null;

    class MockSpeechRecognition {
      lang = '';
      interimResults = false;
      continuous = false;
      onresult: ((e: any) => void) | null = null;
      onerror: ((e: any) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn(() => {
        createdRecognition = this;
      });
      stop = vi.fn();
    }

    const service = new SpeechToTextService({
      isNativePlatform: () => false,
      getWebSpeechRecognitionClass: () => MockSpeechRecognition as any,
    });

    const transcripts: Array<{ text: string; isFinal: boolean }> = [];
    const engine = await service.startListening('auto', {
      onTranscript: (text, isFinal) => transcripts.push({ text, isFinal }),
    });

    expect(engine).toBe('web_speech');
    expect(createdRecognition.lang).toBe('pt-BR');
    expect(createdRecognition.interimResults).toBe(true);

    // Simula fala reconhecida
    createdRecognition.onresult({
      resultIndex: 0,
      results: [
        Object.assign([{ transcript: 'arroz e feijão com bife' }], { isFinal: true }),
      ],
    });

    expect(transcripts).toEqual([{ text: 'arroz e feijão com bife', isFinal: true }]);
    await service.stopListening();
    expect(createdRecognition.stop).toHaveBeenCalled();
  });

  it('deve acionar fallback para Whisper local (WASM) automaticamente quando Web Speech API estiver indisponível ou em modo whisper_local', async () => {
    const transcriberMock = vi.fn().mockResolvedValue({ text: '150g de patinho moído com arroz' });
    const loadWhisperPipelineMock = vi.fn(async (onProgress?: (pct: number) => void) => {
      onProgress?.(50);
      onProgress?.(100);
      return transcriberMock;
    });

    let recorderStopCb: (() => void) | null = null;
    const recordAudioMock = vi.fn(async () => ({
      stopAndGetAudio16k: async () => new Float32Array(1600),
      cancel: vi.fn(),
      setOnStop: (cb: () => void) => {
        recorderStopCb = cb;
      },
    }));

    const service = new SpeechToTextService({
      isNativePlatform: () => false,
      getWebSpeechRecognitionClass: () => null,
      loadWhisperPipeline: loadWhisperPipelineMock,
      startAudioCapture: recordAudioMock,
    });

    const statuses: string[] = [];
    const progressValues: number[] = [];
    const transcripts: Array<{ text: string; isFinal: boolean }> = [];

    const engine = await service.startListening('auto', {
      onStatusChange: status => statuses.push(status),
      onModelProgress: pct => progressValues.push(pct),
      onTranscript: (text, isFinal) => transcripts.push({ text, isFinal }),
    });

    expect(engine).toBe('whisper_wasm');
    expect(recordAudioMock).toHaveBeenCalled();
    expect(statuses).toContain('listening');

    await service.stopListening();

    expect(loadWhisperPipelineMock).toHaveBeenCalled();
    expect(progressValues).toEqual([50, 100]);
    expect(transcriberMock).toHaveBeenCalledWith(
      expect.any(Float32Array),
      expect.objectContaining({
        language: 'portuguese',
        task: 'transcribe',
      })
    );
    expect(transcripts).toEqual([{ text: '150g de patinho moído com arroz', isFinal: true }]);
    expect(recorderStopCb).toBeNull();
  });

  it('deve fazer fallback automático para Whisper local caso Web Speech API dispare erro de rede (offline)', async () => {
    let createdRecognition: any = null;
    class FailingSpeechRecognition {
      lang = '';
      interimResults = false;
      continuous = false;
      onresult: any = null;
      onerror: ((e: any) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn(() => {
        createdRecognition = this;
      });
      stop = vi.fn();
    }

    const transcriberMock = vi.fn().mockResolvedValue({ text: 'dois ovos mexidos' });
    const recordAudioMock = vi.fn(async () => ({
      stopAndGetAudio16k: async () => new Float32Array(800),
      cancel: vi.fn(),
    }));

    const service = new SpeechToTextService({
      isNativePlatform: () => false,
      getWebSpeechRecognitionClass: () => FailingSpeechRecognition as any,
      loadWhisperPipeline: async () => transcriberMock,
      startAudioCapture: recordAudioMock,
    });

    const enginesUsed: string[] = [];
    const engine = await service.startListening('auto', {
      onEngineSwitch: newEngine => enginesUsed.push(newEngine),
    });

    expect(engine).toBe('web_speech');
    createdRecognition.onerror({ error: 'network' });
    await vi.waitFor(() => {
      expect(enginesUsed).toContain('whisper_wasm');
    });
  });

  it('deve reamostrar corretamente áudio Float32Array para 16kHz exigido pelo Whisper', () => {
    const sample48k = new Float32Array(4800).fill(0.5);
    const resampled = resampleFloat32To16kHz(sample48k, 48000);
    expect(resampled.length).toBe(1600);
    expect(resampled[0]).toBeCloseTo(0.5, 4);

    // Quando já for 16kHz, retorna o buffer preservado
    const already16k = resampleFloat32To16kHz(resampled, 16000);
    expect(already16k.length).toBe(1600);
  });

  it('deve reportar capacidades de ambiente corretamente', async () => {
    const service = new SpeechToTextService({
      isNativePlatform: () => false,
      getWebSpeechRecognitionClass: () => null,
      hasMediaRecorder: () => true,
    });

    const caps: SttCapabilities = await service.getCapabilities();
    expect(caps.hasWebSpeech).toBe(false);
    expect(caps.hasWhisperLocal).toBe(true);
    expect(caps.recommendedEngine).toBe('whisper_wasm');
  });
});
