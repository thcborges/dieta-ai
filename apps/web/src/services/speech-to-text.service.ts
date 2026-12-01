import { Capacitor } from '@capacitor/core';

export type SttMode = 'auto' | 'whisper_local';
export type SttEngine = 'capacitor_native' | 'web_speech' | 'whisper_wasm' | 'unavailable';
export type SttStatus = 'idle' | 'loading_model' | 'listening' | 'transcribing' | 'error';

export interface SttCallbacks {
  onTranscript?: (text: string, isFinal: boolean) => void;
  onStatusChange?: (status: SttStatus) => void;
  onModelProgress?: (progressPercent: number) => void;
  onEngineSwitch?: (engine: SttEngine) => void;
  onError?: (message: string) => void;
}

export interface SttCapabilities {
  isNativePlatform: boolean;
  hasWebSpeech: boolean;
  hasWhisperLocal: boolean;
  recommendedEngine: SttEngine;
}

export interface AudioCaptureHandle {
  stopAndGetAudio16k: () => Promise<Float32Array>;
  cancel: () => void;
}

export type WhisperTranscriber = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text?: string } | Array<{ text?: string }>>;

export interface SpeechToTextServiceOptions {
  isNativePlatform?: () => boolean;
  getCapacitorSpeechPlugin?: () => Promise<any>;
  getWebSpeechRecognitionClass?: () => any | null;
  hasMediaRecorder?: () => boolean;
  loadWhisperPipeline?: (onProgress?: (pct: number) => void) => Promise<WhisperTranscriber>;
  startAudioCapture?: () => Promise<AudioCaptureHandle>;
}

/**
 * Reamostra um buffer mono Float32Array para 16 kHz (taxa nativa exigida pelo Whisper).
 */
export function resampleFloat32To16kHz(
  samples: Float32Array,
  sourceSampleRate: number
): Float32Array {
  const targetRate = 16000;
  if (sourceSampleRate === targetRate || samples.length === 0) {
    return samples;
  }

  const ratio = sourceSampleRate / targetRate;
  const outputLength = Math.max(1, Math.round(samples.length / ratio));
  const result = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const exactIndex = i * ratio;
    const low = Math.floor(exactIndex);
    const high = Math.min(samples.length - 1, low + 1);
    const weight = exactIndex - low;
    result[i] = samples[low]! * (1 - weight) + samples[high]! * weight;
  }

  return result;
}

let cachedWhisperPipeline: WhisperTranscriber | null = null;

async function defaultLoadWhisperPipeline(
  onProgress?: (pct: number) => void
): Promise<WhisperTranscriber> {
  if (cachedWhisperPipeline) {
    return cachedWhisperPipeline;
  }

  const transformers = await import('@huggingface/transformers');
  if (transformers.env) {
    transformers.env.allowLocalModels = false;
    transformers.env.useBrowserCache = true;
  }

  const transcriber = await transformers.pipeline(
    'automatic-speech-recognition',
    'onnx-community/whisper-tiny',
    {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (info: any) => {
        if (typeof info?.progress === 'number') {
          onProgress?.(Math.min(100, Math.round(info.progress)));
        }
      },
    } as any
  );

  cachedWhisperPipeline = transcriber as unknown as WhisperTranscriber;
  return cachedWhisperPipeline;
}

async function defaultStartAudioCapture(): Promise<AudioCaptureHandle> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microfone indisponível neste navegador ou contexto inseguro (HTTPS necessário).');
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream);

  const stoppedPromise = new Promise<void>(resolve => {
    recorder.onstop = () => resolve();
  });

  recorder.ondataavailable = ev => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  recorder.start();

  const cleanupTracks = () => {
    stream.getTracks().forEach(t => t.stop());
  };

  return {
    stopAndGetAudio16k: async () => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      await stoppedPromise;
      cleanupTracks();

      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      const arrayBuffer = await blob.arrayBuffer();
      const AudioCtx =
        (window as any).AudioContext || (window as any).webkitAudioContext;
      const audioCtx = new AudioCtx();
      try {
        const audioBuffer: AudioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
        const mono = audioBuffer.getChannelData(0);
        return resampleFloat32To16kHz(mono, audioBuffer.sampleRate);
      } finally {
        await audioCtx.close().catch(() => {});
      }
    },
    cancel: () => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      cleanupTracks();
    },
  };
}

/**
 * Serviço híbrido de Speech-to-Text otimizado para Android/PWA (priorizando Moto G73 5G):
 * 1. Capacitor SpeechRecognition nativo no APK Android
 * 2. Web Speech API em tempo real no Chrome Mobile PWA
 * 3. Fallback local offline com Whisper WASM (@huggingface/transformers)
 */
export class SpeechToTextService {
  private readonly isNativePlatformFn: () => boolean;
  private readonly getCapacitorPluginFn: () => Promise<any>;
  private readonly getWebSpeechClassFn: () => any | null;
  private readonly hasMediaRecorderFn: () => boolean;
  private readonly loadWhisperFn: (onProgress?: (pct: number) => void) => Promise<WhisperTranscriber>;
  private readonly startAudioCaptureFn: () => Promise<AudioCaptureHandle>;

  private activeEngine: SttEngine = 'unavailable';
  private activeWebRecognition: any = null;
  private activeAudioCapture: AudioCaptureHandle | null = null;
  private activeCallbacks: SttCallbacks = {};
  private capacitorPluginInstance: any = null;

  constructor(options: SpeechToTextServiceOptions = {}) {
    this.isNativePlatformFn =
      options.isNativePlatform || (() => Capacitor.isNativePlatform());

    this.getCapacitorPluginFn =
      options.getCapacitorSpeechPlugin ||
      (async () => {
        const mod = await import('@capacitor-community/speech-recognition');
        return mod.SpeechRecognition;
      });

    this.getWebSpeechClassFn =
      options.getWebSpeechRecognitionClass ||
      (() => {
        if (typeof window === 'undefined') return null;
        return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
      });

    this.hasMediaRecorderFn =
      options.hasMediaRecorder ||
      (() =>
        typeof window !== 'undefined' &&
        typeof MediaRecorder !== 'undefined' &&
        Boolean(navigator?.mediaDevices?.getUserMedia));

    this.loadWhisperFn = options.loadWhisperPipeline || defaultLoadWhisperPipeline;
    this.startAudioCaptureFn = options.startAudioCapture || defaultStartAudioCapture;
  }

  public async getCapabilities(): Promise<SttCapabilities> {
    const isNative = this.isNativePlatformFn();
    const hasWebSpeech = Boolean(this.getWebSpeechClassFn());
    const hasWhisperLocal = this.hasMediaRecorderFn();

    let recommendedEngine: SttEngine = 'unavailable';
    if (isNative) {
      recommendedEngine = 'capacitor_native';
    } else if (hasWebSpeech) {
      recommendedEngine = 'web_speech';
    } else if (hasWhisperLocal) {
      recommendedEngine = 'whisper_wasm';
    }

    return {
      isNativePlatform: isNative,
      hasWebSpeech,
      hasWhisperLocal,
      recommendedEngine,
    };
  }

  public async startListening(mode: SttMode, callbacks: SttCallbacks): Promise<SttEngine> {
    this.activeCallbacks = callbacks;

    if (mode === 'whisper_local') {
      return this.startWhisperLocal(callbacks);
    }

    // Tentativa 1: Capacitor Nativo no APK Android
    if (this.isNativePlatformFn()) {
      try {
        const plugin = await this.getCapacitorPluginFn();
        const avail = await plugin.available();
        if (avail?.available) {
          const perm = await plugin.checkPermissions();
          if (perm?.speechRecognition !== 'granted') {
            await plugin.requestPermissions();
          }

          this.capacitorPluginInstance = plugin;
          this.activeEngine = 'capacitor_native';
          callbacks.onStatusChange?.('listening');

          await plugin.addListener?.('partialResults', (data: { matches?: string[] }) => {
            const firstMatch = data?.matches?.[0];
            if (firstMatch) {
              callbacks.onTranscript?.(firstMatch, false);
            }
          });

          const result = await plugin.start({
            language: 'pt-BR',
            partialResults: true,
            popup: false,
          });
          if (result?.matches?.[0]) {
            callbacks.onTranscript?.(result.matches[0], true);
            callbacks.onStatusChange?.('idle');
          }
          return 'capacitor_native';
        }
      } catch {
        // Segue para Web Speech / Whisper fallback
      }
    }

    // Tentativa 2: Web Speech API em tempo real (Chrome Mobile PWA / Desktop)
    const SpeechRecClass = this.getWebSpeechClassFn();
    if (SpeechRecClass) {
      try {
        const recognition = new SpeechRecClass();
        recognition.lang = 'pt-BR';
        recognition.interimResults = true;
        recognition.continuous = true;

        recognition.onresult = (event: any) => {
          let finalChunk = '';
          let interimChunk = '';
          for (let i = event.resultIndex || 0; i < event.results.length; i++) {
            const res = event.results[i];
            const transcript = res?.[0]?.transcript || '';
            if (res?.isFinal) {
              finalChunk += transcript;
            } else {
              interimChunk += transcript;
            }
          }
          if (finalChunk.trim()) {
            callbacks.onTranscript?.(finalChunk.trim(), true);
          } else if (interimChunk.trim()) {
            callbacks.onTranscript?.(interimChunk.trim(), false);
          }
        };

        recognition.onerror = async (event: any) => {
          const errCode = event?.error;
          if (errCode === 'network' || errCode === 'service-not-allowed' || errCode === 'audio-capture') {
            this.activeWebRecognition = null;
            try {
              const fallbackEngine = await this.startWhisperLocal(callbacks);
              callbacks.onEngineSwitch?.(fallbackEngine);
            } catch (fallbackErr: any) {
              callbacks.onStatusChange?.('error');
              callbacks.onError?.(
                fallbackErr?.message || 'Falha no reconhecimento de voz offline (Whisper).'
              );
            }
            return;
          }
          callbacks.onStatusChange?.('error');
          callbacks.onError?.(`Erro no reconhecimento de voz: ${errCode || 'desconhecido'}`);
        };

        recognition.onend = () => {
          if (this.activeEngine === 'web_speech') {
            callbacks.onStatusChange?.('idle');
          }
        };

        this.activeWebRecognition = recognition;
        this.activeEngine = 'web_speech';
        callbacks.onStatusChange?.('listening');
        recognition.start();
        return 'web_speech';
      } catch {
        // Fallback para Whisper local
      }
    }

    // Tentativa 3: Whisper Local (WASM)
    return this.startWhisperLocal(callbacks);
  }

  private async startWhisperLocal(callbacks: SttCallbacks): Promise<SttEngine> {
    this.activeEngine = 'whisper_wasm';
    callbacks.onStatusChange?.('listening');
    this.activeAudioCapture = await this.startAudioCaptureFn();
    return 'whisper_wasm';
  }

  public async stopListening(): Promise<void> {
    const callbacks = this.activeCallbacks;

    if (this.activeEngine === 'capacitor_native' && this.capacitorPluginInstance) {
      try {
        await this.capacitorPluginInstance.stop?.();
        await this.capacitorPluginInstance.removeAllListeners?.();
      } finally {
        this.activeEngine = 'unavailable';
        callbacks.onStatusChange?.('idle');
      }
      return;
    }

    if (this.activeEngine === 'web_speech' && this.activeWebRecognition) {
      try {
        this.activeWebRecognition.stop?.();
      } finally {
        this.activeWebRecognition = null;
        this.activeEngine = 'unavailable';
        callbacks.onStatusChange?.('idle');
      }
      return;
    }

    if (this.activeEngine === 'whisper_wasm' && this.activeAudioCapture) {
      const capture = this.activeAudioCapture;
      this.activeAudioCapture = null;

      try {
        callbacks.onStatusChange?.('transcribing');
        const audio16k = await capture.stopAndGetAudio16k();

        callbacks.onStatusChange?.('loading_model');
        const transcriber = await this.loadWhisperFn(pct => callbacks.onModelProgress?.(pct));

        callbacks.onStatusChange?.('transcribing');
        const output = await transcriber(audio16k, {
          language: 'portuguese',
          task: 'transcribe',
        });

        const text = Array.isArray(output) ? output[0]?.text : output?.text;
        if (text && text.trim()) {
          callbacks.onTranscript?.(text.trim(), true);
        }
        callbacks.onStatusChange?.('idle');
      } catch (err: any) {
        callbacks.onStatusChange?.('error');
        callbacks.onError?.(err?.message || 'Erro ao transcrever áudio via Whisper local.');
      } finally {
        this.activeEngine = 'unavailable';
      }
    }
  }
}

export const defaultSpeechToTextService = new SpeechToTextService();
