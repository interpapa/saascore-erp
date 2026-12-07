'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Pause,
  Play,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
  ShieldCheck,
} from 'lucide-react';
import type { GinecoScribeDraftResult } from '@/lib/ai/ginecoScribeSchema';
import { useToast } from '@/components/core/ToastProvider';

interface GinecoVoiceScribeBarProps {
  tenantId: string;
  actor: { email: string; role: string; token?: string } | null;
  patientName: string;
  catalogProcedures: Array<{
    id: string;
    code: string;
    name: string;
    defaultPriceUSD: number;
    category: string;
  }>;
  onApplyDraft: (draft: GinecoScribeDraftResult) => void;
}

function getSupportedAudioMimeType(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export function GinecoVoiceScribeBar({
  tenantId,
  actor,
  patientName,
  catalogProcedures,
  onApplyDraft,
}: GinecoVoiceScribeBarProps) {
  const { toast } = useToast();
  const [status, setStatus] = useState<'idle' | 'recording' | 'paused' | 'processing' | 'preview'>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [consentConfirmed, setConsentConfirmed] = useState(true);
  const [draft, setDraft] = useState<GinecoScribeDraftResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const formatTimer = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const startTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
  };

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleStartRecording = async () => {
    if (!consentConfirmed) {
      toast({
        variant: 'warning',
        title: 'Consentimiento requerido',
        description: 'Confirma que la paciente autoriza el dictado asistido antes de grabar.',
      });
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast({
        variant: 'error',
        title: 'Micrófono no disponible',
        description: 'Este navegador no soporta captura de audio o requiere HTTPS.',
      });
      return;
    }

    setErrorMsg(null);
    setDraft(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = getSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        stopTimer();
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];

        if (blob.size < 1000) {
          setStatus('idle');
          toast({ variant: 'info', title: 'Grabación muy corta', description: 'Intenta grabar unos segundos de consulta.' });
          return;
        }

        await processAudioBlob(blob, finalMime);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(1000);
      setElapsedSeconds(0);
      setStatus('recording');
      startTimer();
    } catch (err: any) {
      setStatus('idle');
      toast({
        variant: 'error',
        title: 'Acceso al micrófono denegado',
        description: err?.message || 'Verifica los permisos de micrófono en tu navegador.',
      });
    }
  };

  const handlePauseResume = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (status === 'recording' && rec.state === 'recording') {
      rec.pause();
      stopTimer();
      setStatus('paused');
    } else if (status === 'paused' && rec.state === 'paused') {
      rec.resume();
      startTimer();
      setStatus('recording');
    }
  };

  const handleStopAndAnalyze = () => {
    const rec = mediaRecorderRef.current;
    if (rec && (rec.state === 'recording' || rec.state === 'paused')) {
      setStatus('processing');
      rec.stop();
    }
  };

  const processAudioBlob = async (blob: Blob, mimeType: string) => {
    setStatus('processing');
    setErrorMsg(null);
    try {
      const formData = new FormData();
      const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
      formData.append('audio', blob, `consulta.${ext}`);
      formData.append('mimeType', mimeType.split(';')[0]);
      formData.append('tenantId', tenantId);
      formData.append('actorEmail', actor?.email || '');
      formData.append('actorRole', actor?.role || 'owner');
      formData.append('actorToken', actor?.token || '');
      formData.append(
        'catalogContext',
        JSON.stringify(
          catalogProcedures.slice(0, 40).map((p) => ({
            id: p.id,
            code: p.code,
            name: p.name,
            category: p.category,
            price: p.defaultPriceUSD,
          }))
        )
      );

      const resp = await fetch('/api/ai/gineco-scribe', {
        method: 'POST',
        body: formData,
      });
      const json = await resp.json().catch(() => ({}));

      if (!resp.ok || !json.success || !json.draft) {
        const message = json.error || 'No se pudo procesar el audio de la consulta.';
        setErrorMsg(message);
        setStatus('idle');
        toast({ variant: 'warning', title: 'Escriba IA', description: message });
        return;
      }

      setDraft(json.draft as GinecoScribeDraftResult);
      setStatus('preview');
      toast({
        variant: 'success',
        title: 'Borrador Clínico Listo',
        description: `Revisa los datos extraídos para ${patientName} antes de aplicar.`,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error de red procesando audio.');
      setStatus('idle');
    }
  };

  return (
    <div className="rounded-2xl border border-pink-500/30 bg-gradient-to-r from-pink-500/8 via-purple-500/5 to-transparent p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-pink-500 to-purple-600 text-white flex items-center justify-center shadow-sm shrink-0">
            {status === 'processing' ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-black text-foreground">Escriba Clínico IA por Voz (MVP)</span>
              <span className="px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-600 dark:text-purple-300 text-[9px] font-black uppercase">
                Audio Efímero
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Dicta o escucha la consulta para autocompletar SOAP, CIE-10, récipe y servicios a cobrar.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status === 'idle' && (
            <>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={consentConfirmed}
                  onChange={(e) => setConsentConfirmed(e.target.checked)}
                  className="rounded accent-pink-500"
                />
                <span>Consentimiento verbal</span>
              </label>
              <button
                type="button"
                onClick={handleStartRecording}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:opacity-95 text-white text-xs font-black shadow-sm flex items-center gap-1.5 btn-haptic"
              >
                <Mic size={14} /> Escuchar / Dictar Consulta
              </button>
            </>
          )}

          {(status === 'recording' || status === 'paused') && (
            <div className="flex items-center gap-2">
              <span className={`px-2.5 py-1 rounded-xl font-mono text-xs font-black flex items-center gap-1.5 ${
                status === 'recording' ? 'bg-rose-500/15 text-rose-600 animate-pulse' : 'bg-amber-500/15 text-amber-600'
              }`}>
                <span className="w-2 h-2 rounded-full bg-current" />
                {formatTimer(elapsedSeconds)}
              </span>
              <button
                type="button"
                onClick={handlePauseResume}
                className="px-2.5 py-1.5 rounded-xl border border-border bg-card text-xs font-bold flex items-center gap-1"
              >
                {status === 'recording' ? <><Pause size={13} /> Pausar</> : <><Play size={13} /> Reanudar</>}
              </button>
              <button
                type="button"
                onClick={handleStopAndAnalyze}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1 btn-haptic"
              >
                <Square size={12} /> Finalizar y Estructurar
              </button>
            </div>
          )}

          {status === 'processing' && (
            <span className="text-xs font-bold text-purple-600 flex items-center gap-1.5">
              <Loader2 size={14} className="animate-spin" /> Analizando consulta con Gemini...
            </span>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={14} className="shrink-0" /> {errorMsg}
          </span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* Previsualización obligatoria antes de aplicar al expediente */}
      {status === 'preview' && draft && (
        <div className="rounded-2xl border border-purple-500/30 bg-card p-3.5 space-y-3 text-xs animate-in fade-in duration-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
            <div className="flex items-center gap-1.5 font-black text-purple-600">
              <ShieldCheck size={15} />
              <span>Borrador Asistido por IA (Requiere Validación Médica)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDraft(null);
                  setStatus('idle');
                }}
                className="px-2.5 py-1 rounded-lg border border-border text-slate-500 font-bold"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={() => {
                  onApplyDraft(draft);
                  setDraft(null);
                  setStatus('idle');
                }}
                className="px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-black flex items-center gap-1 btn-haptic"
              >
                <CheckCircle2 size={13} /> Aplicar Borrador al Formulario
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-border">
              <span className="text-[10px] font-black uppercase text-slate-400 block">Resumen & Motivo</span>
              <p className="font-bold text-foreground mt-0.5">{draft.chiefComplaint}</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">{draft.transcriptSummary}</p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-border space-y-1">
              <span className="text-[10px] font-black uppercase text-slate-400 block">Diagnóstico & Servicios Detectados</span>
              <p className="font-bold text-emerald-600">
                {draft.matchedCie10 ? `[${draft.matchedCie10.code}] ` : ''}
                {draft.soap.assessment || 'Sin diagnóstico explícito'}
              </p>
              {draft.matchedProcedures.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {draft.matchedProcedures.map((p) => (
                    <span key={p.id} className="px-2 py-0.5 rounded-md bg-pink-500/10 text-pink-600 font-bold text-[10px]">
                      + {p.name} (${p.price.toFixed(2)})
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {draft.clinicalWarnings.length > 0 && (
            <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-700 dark:text-amber-300">
              <strong>Notas de revisión IA:</strong> {draft.clinicalWarnings.join(' · ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
