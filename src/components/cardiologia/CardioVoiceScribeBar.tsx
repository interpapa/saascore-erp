'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Sparkles, CheckCircle2, AlertTriangle, Loader2, X, ShieldCheck } from 'lucide-react';
import type { CardioScribeDraftResult } from '@/lib/ai/cardioScribeSchema';
import { useToast } from '@/components/core/ToastProvider';

interface CardioVoiceScribeBarProps {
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
  onApplyDraft: (draft: CardioScribeDraftResult) => void;
}

function getSupportedAudioMimeType(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return '';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export function CardioVoiceScribeBar({
  tenantId,
  actor,
  patientName,
  catalogProcedures,
  onApplyDraft,
}: CardioVoiceScribeBarProps) {
  const { toast } = useToast();
  const [status, setStatus] = useState<'idle' | 'recording' | 'processing' | 'preview'>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [consentConfirmed, setConsentConfirmed] = useState(true);
  const [draft, setDraft] = useState<CardioScribeDraftResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  const stopTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const handleStart = async () => {
    setErrorMsg(null);
    if (!consentConfirmed) {
      toast({ title: 'Consentimiento requerido', description: 'Confirma el consentimiento del paciente antes de grabar.', variant: 'warning' });
      return;
    }
    if (!navigator?.mediaDevices?.getUserMedia) {
      setErrorMsg('Este navegador no soporta captura de micrófono.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = getSupportedAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        if (timerRef.current) clearInterval(timerRef.current);
        stopTracks();
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 500) {
          setStatus('idle');
          return;
        }
        await processAudio(blob, recorder.mimeType || 'audio/webm');
      };
      mediaRecorderRef.current = recorder;
      recorder.start(1000);
      setElapsedSeconds(0);
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => setElapsedSeconds((p) => p + 1), 1000);
      setStatus('recording');
    } catch (err: any) {
      stopTracks();
      setErrorMsg(err?.message || 'No se pudo acceder al micrófono.');
    }
  };

  const handleStopAndAnalyze = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      setStatus('processing');
      mediaRecorderRef.current.stop();
    }
  };

  const processAudio = async (blob: Blob, mimeType: string) => {
    try {
      setStatus('processing');
      const fd = new FormData();
      fd.append('audio', blob, 'consulta-cardio.webm');
      fd.append('mimeType', mimeType);
      fd.append('tenantId', tenantId);
      fd.append('actorEmail', actor?.email || '');
      fd.append('actorRole', actor?.role || 'owner');
      if (actor?.token) fd.append('actorToken', actor.token);
      fd.append(
        'catalogContext',
        JSON.stringify(
          catalogProcedures.map((p) => ({
            id: p.id,
            code: p.code,
            name: p.name,
            category: p.category,
            price: p.defaultPriceUSD,
          }))
        )
      );

      const res = await fetch('/api/ai/cardio-scribe', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || 'No se pudo analizar la consulta cardiológica.');
        setStatus('idle');
        return;
      }
      setDraft(data.draft);
      setStatus('preview');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error de red enviando audio al Escriba IA.');
      setStatus('idle');
    }
  };

  return (
    <div className="rounded-2xl border border-rose-500/25 bg-gradient-to-r from-rose-500/5 via-card to-indigo-500/5 p-3.5 shadow-sm space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
              Escriba Clínico IA Cardiología
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600">Voz → SOAP + Récipe + POS</span>
            </h4>
            <p className="text-[11px] text-muted-foreground">Paciente: {patientName}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {status === 'idle' && (
            <>
              <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground cursor-pointer">
                <input type="checkbox" checked={consentConfirmed} onChange={(e) => setConsentConfirmed(e.target.checked)} className="accent-rose-600" />
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Consentimiento
              </label>
              <button type="button" onClick={handleStart} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black">
                <Mic className="w-3.5 h-3.5" /> Escuchar Consulta
              </button>
            </>
          )}
          {status === 'recording' && (
            <button type="button" onClick={handleStopAndAnalyze} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-black animate-pulse">
              <Square className="w-3.5 h-3.5 fill-rose-500 text-rose-500" /> Detener ({formatTimer(elapsedSeconds)})
            </button>
          )}
          {status === 'processing' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-muted text-xs font-bold">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" /> Procesando dictado...
            </span>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> {errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {status === 'preview' && draft && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-black text-emerald-700">Borrador IA generado — revisa antes de aplicar</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onApplyDraft(draft);
                  setStatus('idle');
                  setDraft(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-black"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Aplicar a Consulta
              </button>
              <button type="button" onClick={() => { setStatus('idle'); setDraft(null); }} className="px-2.5 py-1.5 rounded-lg border border-border font-bold">
                Descartar
              </button>
            </div>
          </div>
          <p className="text-muted-foreground">{draft.transcriptSummary}</p>
        </div>
      )}
    </div>
  );
}
