'use client';

import React from 'react';
import { TrendingUp } from 'lucide-react';

interface VitalsPoint {
  recordedAt: string;
  systolicBP?: number;
  diastolicBP?: number;
  heartRateBpm?: number;
  weightKg?: number;
}

export function CardioVitalsTrendChart({
  vitalsHistory,
}: {
  vitalsHistory: VitalsPoint[];
}) {
  const valid = [...(vitalsHistory || [])]
    .filter((v) => v.systolicBP && v.systolicBP > 0)
    .slice(0, 10)
    .reverse();

  if (valid.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
        Registra al menos una consulta con Tensión Arterial para visualizar la curva hemodinámica evolutiva.
      </div>
    );
  }

  const width = 560;
  const height = 170;
  const padX = 36;
  const padY = 20;
  const maxVal = Math.max(180, ...valid.map((v) => v.systolicBP || 0));
  const minVal = Math.min(50, ...valid.map((v) => v.diastolicBP || 60));
  const span = Math.max(40, maxVal - minVal);

  const xPos = (i: number) =>
    valid.length === 1
      ? width / 2
      : padX + (i / (valid.length - 1)) * (width - padX * 2);

  const yPos = (val: number) =>
    height - padY - ((val - minVal) / span) * (height - padY * 2);

  const sysPoints = valid.map((v, i) => `${xPos(i)},${yPos(v.systolicBP || 120)}`).join(' ');
  const diaPoints = valid.map((v, i) => `${xPos(i)},${yPos(v.diastolicBP || 80)}`).join(' ');

  return (
    <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
          <TrendingUp className="w-4 h-4 text-rose-500" />
          Curva Evolutiva de Presión Arterial (Últimas {valid.length} tomas)
        </h4>
        <div className="flex items-center gap-3 text-[11px] font-bold">
          <span className="flex items-center gap-1 text-rose-600"><span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> Sistólica</span>
          <span className="flex items-center gap-1 text-sky-600"><span className="w-2.5 h-2.5 rounded-full bg-sky-500 inline-block" /> Diastólica</span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[380px] h-44">
          {/* Línea guía 130 mmHg */}
          <line
            x1={padX}
            y1={yPos(130)}
            x2={width - padX}
            y2={yPos(130)}
            stroke="#f59e0b"
            strokeDasharray="4 4"
            strokeWidth="1"
            opacity="0.6"
          />
          <text x={4} y={yPos(130) + 3} fontSize="9" fill="#f59e0b">130</text>

          {valid.length > 1 && (
            <>
              <polyline fill="none" stroke="#e11d48" strokeWidth="2.5" points={sysPoints} />
              <polyline fill="none" stroke="#0284c7" strokeWidth="2.5" points={diaPoints} />
            </>
          )}

          {valid.map((v, i) => {
            const x = xPos(i);
            const ySys = yPos(v.systolicBP || 120);
            const yDia = yPos(v.diastolicBP || 80);
            const dateLbl = v.recordedAt ? new Date(v.recordedAt).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit' }) : '';
            return (
              <g key={i}>
                <circle cx={x} cy={ySys} r="4" fill="#e11d48" />
                <text x={x} y={ySys - 7} fontSize="9" fontWeight="bold" textAnchor="middle" fill="#e11d48">
                  {v.systolicBP}
                </text>
                {v.diastolicBP && (
                  <>
                    <circle cx={x} cy={yDia} r="4" fill="#0284c7" />
                    <text x={x} y={yDia + 12} fontSize="9" fontWeight="bold" textAnchor="middle" fill="#0284c7">
                      {v.diastolicBP}
                    </text>
                  </>
                )}
                <text x={x} y={height - 4} fontSize="8" textAnchor="middle" fill="#64748b">
                  {dateLbl}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
