'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  UploadCloud,
  Image as ImageIcon,
  FileText,
  Trash2,
  Eye,
  Calendar,
  Filter,
  X,
  Download,
  ExternalLink,
} from 'lucide-react';
import {
  getEntityAttachmentsAction,
  createEntityAttachmentAction,
  deleteEntityAttachmentAction,
} from '@/app/actions/entityRecords';
import { type EntityAttachment } from '@/lib/core/entityRecordTypes';
import { useToast } from '@/components/core/ToastProvider';
import { getLocalDateStringCaracas } from '@/lib/calendario/calendarDateUtils';

interface PatientMediaGalleryTabProps {
  entityId: string;
  tenantId: string;
  actor: any;
  patientName: string;
  accentColor?: 'pink' | 'sky';
}

const CATEGORY_OPTIONS: Array<{ value: EntityAttachment['category']; label: string }> = [
  { value: 'rx', label: 'Ecografía / Rayos X / Placa' },
  { value: 'receta', label: 'Récipe / Orden Médica' },
  { value: 'foto_antes', label: 'Foto Antes' },
  { value: 'foto_despues', label: 'Foto Después' },
  { value: 'documento', label: 'Laboratorio / Informe / Consentimiento' },
  { value: 'general', label: 'Estudio / Documento General' },
];

export function PatientMediaGalleryTab({
  entityId,
  tenantId,
  actor,
  patientName,
  accentColor = 'sky',
}: PatientMediaGalleryTabProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [attachments, setAttachments] = useState<EntityAttachment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);

  const [uploadCategory, setUploadCategory] = useState<EntityAttachment['category']>('rx');
  const [uploadDate, setUploadDate] = useState<string>(getLocalDateStringCaracas());
  const [uploadNote, setUploadNote] = useState('');

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [lightboxItem, setLightboxItem] = useState<EntityAttachment | null>(null);

  const loadAttachments = async () => {
    if (!tenantId || !entityId || !actor) return;
    setIsLoading(true);
    try {
      const res = await getEntityAttachmentsAction(tenantId, entityId, actor);
      if (res.success && Array.isArray(res.attachments)) {
        setAttachments(res.attachments);
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAttachments();
  }, [entityId, tenantId]);

  const processUploadFile = (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      toast({
        variant: 'warning',
        title: 'Archivo muy pesado',
        description: 'El límite por archivo es de 5 MB.',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const base64Url = reader.result as string;
      setIsUploading(true);
      try {
        const res = await createEntityAttachmentAction(
          {
            entity_id: entityId,
            file_name: uploadDate ? `[${uploadDate}] ${file.name}` : file.name,
            file_url: base64Url,
            file_type: file.type.startsWith('image/') ? 'image' : file.type.includes('pdf') ? 'pdf' : 'document',
            category: uploadCategory,
            description: uploadNote.trim() || `Fecha estudio: ${uploadDate}`,
          },
          tenantId,
          actor
        );
        if (res.success && res.attachment) {
          setAttachments((prev) => [res.attachment!, ...prev]);
          setUploadNote('');
          toast({
            variant: 'success',
            title: 'Estudio / Imagen Guardada',
            description: `${file.name} archivado para ${patientName}.`,
          });
        } else {
          toast({ variant: 'error', title: 'Error', description: res.error || 'No se pudo subir el archivo.' });
        }
      } finally {
        setIsUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          processUploadFile(file);
          break;
        }
      }
    }
  };

  const handleDelete = async (attId: string) => {
    if (!confirm('¿Eliminar este archivo o imagen del expediente?')) return;
    const res = await deleteEntityAttachmentAction(attId, entityId, tenantId, actor);
    if (res.success) {
      setAttachments((prev) => prev.filter((a) => a.id !== attId));
      toast({ variant: 'info', title: 'Archivo eliminado' });
    }
  };

  const getAttachmentDateKey = (att: EntityAttachment) => {
    const match = att.file_name?.match(/^\[(\d{4}-\d{2}-\d{2})\]/);
    if (match) return match[1];
    return att.created_at ? att.created_at.slice(0, 10) : getLocalDateStringCaracas();
  };

  const filtered = useMemo(() => {
    return attachments
      .filter((att) => {
        if (categoryFilter !== 'all' && att.category !== categoryFilter) return false;
        const dKey = getAttachmentDateKey(att);
        if (fromDate && dKey < fromDate) return false;
        if (toDate && dKey > toDate) return false;
        return true;
      })
      .sort((a, b) => getAttachmentDateKey(b).localeCompare(getAttachmentDateKey(a)));
  }, [attachments, categoryFilter, fromDate, toDate]);

  const groupedByDate = useMemo(() => {
    const groups: Array<{ dateKey: string; label: string; items: EntityAttachment[] }> = [];
    const idxMap = new Map<string, number>();

    filtered.forEach((att) => {
      const dateKey = getAttachmentDateKey(att);
      const label = new Date(`${dateKey}T12:00:00Z`).toLocaleDateString('es-VE', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'America/Caracas',
      });
      if (!idxMap.has(dateKey)) {
        idxMap.set(dateKey, groups.length);
        groups.push({ dateKey, label, items: [att] });
      } else {
        groups[idxMap.get(dateKey)!].items.push(att);
      }
    });

    return groups;
  }, [filtered]);

  const primaryBtn =
    accentColor === 'pink'
      ? 'bg-pink-500 hover:bg-pink-600 text-white'
      : 'bg-sky-600 hover:bg-sky-500 text-white';

  return (
    <div className="space-y-4" onPaste={handlePaste}>
      {/* Subida rápida por fecha y categoría */}
      <div className="rounded-2xl border border-border bg-card p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
              <ImageIcon size={15} className={accentColor === 'pink' ? 'text-pink-500' : 'text-sky-500'} />
              Subir Ecografía, Foto o Estudio PDF
            </h4>
            <p className="text-[11px] text-slate-400">
              Organizado por fecha del estudio · También puedes pegar capturas con Ctrl+V
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) processUploadFile(f);
                e.target.value = '';
              }}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) processUploadFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={isUploading}
              onClick={() => cameraInputRef.current?.click()}
              className="px-3 py-2 rounded-xl border border-border bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 text-xs font-bold flex items-center gap-1.5 btn-haptic"
            >
              <Camera size={14} /> Cámara
            </button>
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 btn-haptic disabled:opacity-50 ${primaryBtn}`}
            >
              <UploadCloud size={14} /> {isUploading ? 'Subiendo...' : 'Subir Archivo'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <div>
            <label className="text-[10px] font-bold text-slate-400 block mb-0.5">Categoría</label>
            <select
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value as EntityAttachment['category'])}
              className="w-full px-2.5 py-2 rounded-xl border border-border bg-slate-50 dark:bg-slate-900 font-semibold"
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-400 block mb-0.5">Fecha del estudio</label>
            <input
              type="date"
              value={uploadDate}
              onChange={(e) => setUploadDate(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-border bg-slate-50 dark:bg-slate-900 font-semibold"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-400 block mb-0.5">Nota / Descripción corta</label>
            <input
              type="text"
              value={uploadNote}
              onChange={(e) => setUploadNote(e.target.value)}
              placeholder="Ej: Eco semana 24, Perfil tiroideo..."
              className="w-full px-2.5 py-2 rounded-xl border border-border bg-slate-50 dark:bg-slate-900"
            />
          </div>
        </div>
      </div>

      {/* Filtros de Galería */}
      <div className="rounded-2xl border border-border bg-card p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          <Filter size={14} className="text-slate-400 shrink-0" />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-slate-50 dark:bg-slate-900 font-bold"
          >
            <option value="all">Todas las categorías ({attachments.length})</option>
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            title="Desde fecha"
            className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-slate-50 dark:bg-slate-900"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            title="Hasta fecha"
            className="w-full px-2.5 py-1.5 rounded-xl border border-border bg-slate-50 dark:bg-slate-900"
          />
          {(fromDate || toDate || categoryFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
                setCategoryFilter('all');
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-foreground"
              title="Limpiar filtros"
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Galería agrupada por fecha */}
      {isLoading ? (
        <div className="py-10 text-center text-xs text-slate-400">Cargando galería del paciente...</div>
      ) : groupedByDate.length === 0 ? (
        <div className="py-10 text-center rounded-2xl border border-dashed border-border bg-card text-xs text-slate-400 space-y-1">
          <ImageIcon size={28} className="mx-auto opacity-40" />
          <p className="font-bold text-foreground">Sin imágenes o estudios en este rango</p>
          <p>Las fotos subidas aquí o desde Recepción (`/clientes`) aparecen organizadas por fecha.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((group) => (
            <div key={group.dateKey} className="space-y-2">
              <div className="flex items-center gap-2 px-1">
                <Calendar size={13} className="text-slate-400" />
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  {group.label}
                </span>
                <div className="flex-1 h-px bg-border/70" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {group.items.map((att) => {
                  const isImage =
                    att.file_type === 'image' ||
                    att.file_url?.startsWith('data:image/') ||
                    /\.(png|jpg|jpeg|webp|gif)$/i.test(att.file_name || '');

                  return (
                    <div
                      key={att.id}
                      className="rounded-2xl border border-border bg-card overflow-hidden flex flex-col justify-between group"
                    >
                      <div
                        onClick={() => setLightboxItem(att)}
                        className="h-40 bg-slate-100 dark:bg-slate-900 relative overflow-hidden cursor-pointer flex items-center justify-center"
                      >
                        {isImage ? (
                          <img
                            src={att.file_url}
                            alt={att.file_name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="flex flex-col items-center gap-1.5 text-slate-500">
                            <FileText size={30} />
                            <span className="text-[10px] font-bold uppercase">Documento / PDF</span>
                          </div>
                        )}
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-slate-950/70 text-white text-[10px] font-bold">
                          {CATEGORY_OPTIONS.find((c) => c.value === att.category)?.label || att.category}
                        </span>
                      </div>

                      <div className="p-3 space-y-1.5 text-xs">
                        <p className="font-bold text-foreground truncate" title={att.file_name}>
                          {att.file_name.replace(/^\[\d{4}-\d{2}-\d{2}\]\s*/, '')}
                        </p>
                        {att.description && (
                          <p className="text-[11px] text-slate-500 line-clamp-1">{att.description}</p>
                        )}
                        <div className="flex items-center justify-between pt-1 border-t border-border/50">
                          <button
                            type="button"
                            onClick={() => setLightboxItem(att)}
                            className="text-sky-600 font-bold text-[11px] inline-flex items-center gap-1"
                          >
                            <Eye size={12} /> Ver
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(att.id)}
                            className="text-rose-500 hover:text-rose-600 p-1 rounded-lg"
                            title="Eliminar"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Visor Lightbox */}
      {lightboxItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md">
          <div className="relative w-full max-w-4xl rounded-3xl bg-card border border-border overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-black text-foreground truncate">{lightboxItem.file_name}</h4>
                <p className="text-[11px] text-slate-500">{lightboxItem.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={lightboxItem.file_url}
                  download={lightboxItem.file_name}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold flex items-center gap-1"
                >
                  <Download size={13} /> Descargar
                </a>
                {!lightboxItem.file_url?.startsWith('data:') && (
                  <a
                    href={lightboxItem.file_url}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold flex items-center gap-1"
                  >
                    <ExternalLink size={13} /> Abrir
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxItem(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-foreground"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-slate-950 flex items-center justify-center">
              {lightboxItem.file_type === 'image' || lightboxItem.file_url?.startsWith('data:image/') ? (
                <img
                  src={lightboxItem.file_url}
                  alt={lightboxItem.file_name}
                  className="max-h-[75vh] w-auto object-contain rounded-xl"
                />
              ) : (
                <iframe
                  src={lightboxItem.file_url}
                  className="w-full h-[75vh] rounded-xl bg-white"
                  title={lightboxItem.file_name}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
