'use client';

import { useState, useEffect, useCallback, useTransition, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { CalendarKPIs } from '@/components/calendario/CalendarKPIs';
import { CalendarFilters } from '@/components/calendario/CalendarFilters';
import { CalendarGrid } from '@/components/calendario/CalendarGrid';
import { AppointmentModal } from '@/components/calendario/AppointmentModal';
import { AppointmentDetailsModal } from '@/components/calendario/AppointmentDetailsModal';
import { useToast } from '@/components/core/ToastProvider';
import { useERPStore } from '@/store/useERPStore';
import { useViewModeStore } from '@/store/useViewModeStore';
import { DailyTimelineExpress } from '@/components/calendario/DailyTimelineExpress';
import { useTenantResolver } from '@/hooks/useTenantResolver';
import { useActionActor } from '@/hooks/useActionActor';
import {
  getAppointmentsAction,
  createAppointmentAction,
  createAppointmentBlockAction,
  deleteAppointmentAction,
  updateAppointmentStatusAction,
  updateAppointmentMetadataAction,
} from '@/app/actions/appointments';
import { getEntitiesAction, createEntityAction } from '@/app/actions/entities';
import { Entity } from '@/lib/api/entities';
import { getItemsAction } from '@/app/actions/items';
import { supabase } from '@/lib/supabase';
import {
  Appointment,
  AppointmentFilterState,
  AppointmentStatus,
  CreateAppointmentInput,
  BlockInput,
  Employee,
  Service,
} from '@/types/calendario';

import { BookingConfigModal } from '@/components/calendario/BookingConfigModal';
import { isModuleActive } from '@/lib/core/kernel/moduleRegistry';
import { QrCode, Settings, Calendar as CalendarHeaderIcon } from 'lucide-react';
import { TenantSwitcher } from '@/components/core/TenantSwitcher';

export default function CalendarioPage() {
  const currentTenant = useTenantResolver();
  const searchParams = useSearchParams();
  const session = useERPStore(s => s.session);
  const { toast } = useToast();
  const globalViewMode = useViewModeStore((s) => s.viewMode);
  const [isPending, startTransition] = useTransition();

  const clientParam = searchParams.get('client') || searchParams.get('client_id');

  // Primary Data States
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [clients, setClients] = useState<Entity[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filter & Navigation States
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month' | 'agenda'>('week');
  const [mobileView, setMobileView] = useState<'today' | 'month' | 'agenda'>('today');
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [filterState, setFilterState] = useState<AppointmentFilterState>({
    status: 'all',
    employee_id: 'all',
    service_id: 'all',
    search: '',
  });

  // Modal States
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createModalType, setCreateModalType] = useState<'appointment' | 'block'>('appointment');
  const [selectedDateForCreate, setSelectedDateForCreate] = useState<Date | null>(null);
  const [selectedTimeForCreate, setSelectedTimeForCreate] = useState<string | null>(null);
  const [selectedCourtForCreate, setSelectedCourtForCreate] = useState<string | null>(null);
  const [selectedEmployeeForCreate, setSelectedEmployeeForCreate] = useState<string | null>(null);
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  
  // NEW: Settings Modal State
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);

  useEffect(() => {
    if (clientParam) {
      setIsCreateModalOpen(true);
    }
  }, [clientParam]);

  const actor = useActionActor();

  const effectiveActor = actor || (session?.userEmail ? {
    email: session.userEmail,
    role: session.role || 'owner',
    token: session.token,
  } : null);

  const bookableEmployees = employees.filter(e => e.bookable);

  const tenantModules = (currentTenant?.active_modules && currentTenant.active_modules.length > 0)
    ? currentTenant.active_modules
    : ((currentTenant?.metadata as any)?.active_modules && Array.isArray((currentTenant?.metadata as any).active_modules) && (currentTenant?.metadata as any).active_modules.length > 0)
      ? (currentTenant?.metadata as any).active_modules
      : null;

  const isInventoryEnabled = isModuleActive(tenantModules, 'inventario');
  const isCRMEnabled = isModuleActive(tenantModules, 'clientes');
  const isTeamEnabled = isModuleActive(tenantModules, 'equipo');
  const isDentalActive = isModuleActive(tenantModules, 'odontologia');
  const useSportsCourts = Boolean(
    (currentTenant?.metadata as any)?.features?.use_sports_courts === true ||
    (currentTenant?.metadata?.booking_settings as any)?.enable_courts === true
  );

  // Fetch Data Function (Adaptativo a Módulos Habilitados, con soporte silencioso para background)
  const lastSilentFetchRef = useRef<number>(0);
  const fetchData = useCallback(async (options?: { silent?: boolean }) => {
    if (!currentTenant) return;
    const activeActor = actor || (session?.userEmail ? {
      email: session.userEmail,
      role: session.role || 'owner',
      token: session.token,
    } : null);

    // Si el actor aún no está listo (cargando token), esperar brevemente y reintentar una vez
    if (!activeActor) {
      setTimeout(() => {
        const latestActor = useERPStore.getState().session;
        if (latestActor?.userEmail) fetchData(options);
      }, 500);
      return;
    }
    try {
      if (!options?.silent) {
        setIsLoading(true);
      }
      const [apptsRes, empRes, custRes, srvRes] = await Promise.allSettled([
        getAppointmentsAction(currentTenant.id, filterState, activeActor),
        getEntitiesAction(currentTenant.id, 'employee', 100, activeActor),
        isCRMEnabled ? getEntitiesAction(currentTenant.id, 'customer', 300, activeActor) : Promise.resolve({ success: true, entities: [] }),
        getItemsAction(currentTenant.id, 'service', 100, activeActor),
      ]);

      if (apptsRes.status === 'fulfilled') {
        const res = apptsRes.value;
        if (res.success && res.appointments) {
          setAppointments(res.appointments || []);
        } else {
          // Fallback directo vía cliente Supabase
          try {
            const { data: directAppts } = await supabase
              .from('appointments')
              .select('*')
              .eq('tenant_id', currentTenant.id)
              .order('start_time', { ascending: true });
            if (directAppts && directAppts.length > 0) {
              setAppointments(directAppts as any);
            }
          } catch (cErr) {
            console.warn('[Calendario] Fallback cliente Supabase:', cErr);
          }
        }
      } else {
        try {
          const { data: directAppts } = await supabase
            .from('appointments')
            .select('*')
            .eq('tenant_id', currentTenant.id)
            .order('start_time', { ascending: true });
          if (directAppts && directAppts.length > 0) {
            setAppointments(directAppts as any);
          }
        } catch (cErr) {
          console.warn('[Calendario] Fallback cliente Supabase:', cErr);
        }
      }

      let employeeEntities: any[] = [];
      if (empRes.status === 'fulfilled' && empRes.value.success && Array.isArray(empRes.value.entities)) {
        employeeEntities = empRes.value.entities;
      } else {
        try {
          const restResp = await fetch(`/api/employees?tenantId=${currentTenant.id}&actorEmail=${encodeURIComponent(activeActor?.email || '')}&limit=100`, { cache: 'no-store' });
          const restData = await restResp.json().catch(() => ({}));
          if (restData.success && Array.isArray(restData.employees)) {
            employeeEntities = restData.employees;
          }
        } catch {}
      }

      if (employeeEntities.length > 0) {
        const mappedEmps: Employee[] = employeeEntities.map((e: any) => ({
          id: e.id,
          tenant_id: e.tenant_id,
          name: e.name,
          email: e.email,
          phone: e.phone,
          role: e.metadata?.role || e.metadata?.role_title || 'Empleado',
          is_active: e.status === 'active',
          bookable: e.metadata?.bookable !== false,
          metadata: e.metadata,
        }));
        setEmployees(mappedEmps);
      }

      if (custRes.status === 'fulfilled' && custRes.value.success) {
        setClients(custRes.value.entities || []);
      }

      // Fusionar servicios de tabla `items` + procedimientos configurados en especialistas (/equipo)
      const catalogServices: Service[] = (srvRes.status === 'fulfilled' && srvRes.value.success)
        ? (srvRes.value.items || []).map((s: any) => ({
            id: s.id,
            tenant_id: s.tenant_id,
            name: s.name,
            description: s.description,
            category: s.category,
            duration_minutes: s.metadata?.duration_minutes || 60,
            price: Number(s.base_price || 0),
            is_active: s.is_active ?? true,
            is_group_session: Boolean(s.metadata?.is_group_session),
            max_capacity: Number(s.metadata?.max_capacity || 1),
            metadata: s.metadata,
          }))
        : [];

      const seenNames = new Set(catalogServices.map(s => s.name.trim().toLowerCase()));
      const extraEmpServices: Service[] = [];

      employeeEntities.forEach((emp: any) => {
        if (emp.metadata?.bookable === false) return;
        const empSvcs = Array.isArray(emp.metadata?.services) ? emp.metadata.services : [];
        empSvcs.forEach((ps: any, idx: number) => {
          const pName = String(ps?.name || '').trim();
          if (!pName || seenNames.has(pName.toLowerCase())) return;
          seenNames.add(pName.toLowerCase());
          extraEmpServices.push({
            id: `emp-svc::${emp.id}::${idx}::${pName}`,
            tenant_id: currentTenant.id,
            name: pName,
            description: `Procedimiento de ${emp.name}`,
            duration_minutes: Number(ps?.durationMinutes) || Number(emp.metadata?.default_slot_minutes) || 45,
            price: Number(ps?.price) || 0,
            is_active: true,
            metadata: { source_employee_id: emp.id, source_employee_name: emp.name },
          });
        });

        const generalName = String(emp.metadata?.general_service_name || '').trim();
        if (generalName && !seenNames.has(generalName.toLowerCase())) {
          seenNames.add(generalName.toLowerCase());
          extraEmpServices.push({
            id: `emp-branch::${emp.id}::${generalName}`,
            tenant_id: currentTenant.id,
            name: generalName,
            description: `Consulta / Servicio de ${emp.name}`,
            duration_minutes: Number(emp.metadata?.default_slot_minutes || emp.metadata?.general_slot_minutes) || 60,
            price: Number(emp.metadata?.general_service_price) || 0,
            is_active: true,
            metadata: { source_employee_id: emp.id, source_employee_name: emp.name },
          });
        }
      });

      setServices([...catalogServices, ...extraEmpServices]);
    } catch (err: unknown) {
      console.error('[CalendarioPage Fetch Error]:', err);
    } finally {
      if (!options?.silent) {
        setIsLoading(false);
      }
    }
  }, [currentTenant?.id, actor, session?.userEmail, session?.token, session?.role, filterState, toast, isTeamEnabled, isCRMEnabled, isInventoryEnabled]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

    const broadcastLocalChange = useCallback((channelName: 'rendo_appointments_sync' | 'rendo_entities_sync' = 'rendo_appointments_sync') => {
    if (typeof window !== 'undefined' && currentTenant?.id) {
      try {
        const bc = new BroadcastChannel(channelName);
        bc.postMessage({ type: 'UPDATED', tenantId: currentTenant.id });
        bc.close();
      } catch {}
    }
  }, [currentTenant?.id]);

  const fetchDataRef = useRef(fetchData);
  useEffect(() => {
    fetchDataRef.current = fetchData;
  }, [fetchData]);

  // Sincronización en Vivo Multicapa estable por tenant (WebSocket Realtime + Cross-Tab Broadcast + Visibility + Heartbeat 15m)
  useEffect(() => {
    if (!currentTenant?.id) return;
    const tenantId = currentTenant.id;

    const silentRefresh = () => {
      const now = Date.now();
      if (now - lastSilentFetchRef.current < 2500) return;
      lastSilentFetchRef.current = now;
      fetchDataRef.current({ silent: true });
    };

    // 1. Canal WebSocket Supabase Realtime estable (Citas y Clientes/Deuda)
    const channel = supabase
      .channel(`realtime-appointments-${tenantId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'appointments',
          filter: `tenant_id=eq.${tenantId}`,
        },
        () => {
          silentRefresh();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'entities',
          filter: `tenant_id=eq.${tenantId}`,
        },
        () => {
          silentRefresh();
        }
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('[Calendario Realtime] Reconectando canal tras estado:', status);
        }
      });

    // 2. BroadcastChannel para sincronización instantánea (<1ms) entre pestañas del mismo navegador
    let bc: BroadcastChannel | null = null;
    let bcEntities: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('rendo_appointments_sync');
      bc.onmessage = (event) => {
        if (event.data?.tenantId === tenantId) {
          silentRefresh();
        }
      };
      bcEntities = new BroadcastChannel('rendo_entities_sync');
      bcEntities.onmessage = (event) => {
        if (event.data?.tenantId === tenantId) {
          silentRefresh();
        }
      };
    } catch {}

    // 3. Auto-refresco silencioso al volver a enfocar la pestaña (con throttle)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        silentRefresh();
      }
    };
    window.addEventListener('visibilitychange', handleVisibilityChange);

    // 4. Latido periódico silencioso cada 15 minutos si la pestaña está activa
    const heartbeatInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchDataRef.current({ silent: true });
      }
    }, 15 * 60 * 1000);

    return () => {
      supabase.removeChannel(channel);
      if (bc) bc.close();
      if (bcEntities) bcEntities.close();
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(heartbeatInterval);
    };
  }, [currentTenant?.id]);

  // Handler for Create Appointment with Optimistic UI Update
  
  // Handler for Blocking Agenda / Maintenance
  const handleSaveBlock = async (input: BlockInput) => {
    if (!currentTenant) {
      toast({ variant: 'error', title: 'Sin empresa activa' });
      return;
    }
    const activeActor = effectiveActor || actor;
    if (!activeActor) {
      toast({ variant: 'error', title: 'Error', description: 'Tu sesión ha expirado.' });
      return;
    }

    try {
      const offMin = -new Date().getTimezoneOffset();
      const absMin = Math.abs(offMin);
      const tzSign = offMin >= 0 ? '+' : '-';
      const tzHh = String(Math.floor(absMin / 60)).padStart(2, '0');
      const tzMm = String(absMin % 60).padStart(2, '0');
      const browserTzOffset = `${tzSign}${tzHh}:${tzMm}`;

      const res = await createAppointmentBlockAction(
        currentTenant.id,
        { ...input, timezoneOffset: input.timezoneOffset || browserTzOffset },
        activeActor
      );
      if (res.success) {
        toast({
          variant: 'success',
          title: 'Bloqueo registrado',
          description: `Se aplicó el bloqueo (${input.title}) en la agenda exitosamente.`,
        });
        fetchData({ silent: true });
        broadcastLocalChange();
      } else {
        toast({
          variant: 'error',
          title: 'Error al bloquear',
          description: res.error || 'No se pudo aplicar el bloqueo.',
        });
      }
    } catch (err: unknown) {
      toast({
        variant: 'error',
        title: 'Error inesperado',
        description: (err as Error).message || 'Error al procesar el bloqueo.',
      });
    }
  };

  // Handler for Deleting / Unlocking Appointment
  const handleDeleteAppointment = async (id: string) => {
    const activeActor = effectiveActor || actor;
    if (!currentTenant) return;

    const performLocalCleanup = () => {
      setAppointments((prev) => prev.filter((a) => a.id !== id));
      setIsDetailsModalOpen(false);
      setSelectedAppointment(null);
      broadcastLocalChange();
      toast({
        variant: 'success',
        title: 'Horario liberado',
        description: 'El horario o cita ha sido desbloqueado y eliminado correctamente.',
      });
    };

    let serverActionError = '';

    // 1. Intento primario vía Server Action
    if (activeActor) {
      try {
        const res = await deleteAppointmentAction(id, currentTenant.id, activeActor);
        if (res.success) {
          performLocalCleanup();
          return;
        } else {
          serverActionError = res.error || 'No se pudo eliminar el registro.';
        }
      } catch (err: unknown) {
        serverActionError = (err as Error).message || 'Error en comunicación con el servidor.';
      }
    }

    // 2. Fallback de alta resiliencia vía REST API
    try {
      const resp = await fetch('/api/appointments/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          tenantId: currentTenant.id,
          actor: activeActor,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.success) {
        performLocalCleanup();
        return;
      }
      throw new Error(data.error || serverActionError || 'Error al eliminar el registro.');
    } catch (restErr: any) {
      toast({
        variant: 'error',
        title: 'Error al eliminar',
        description: restErr?.message || serverActionError || 'No se pudo eliminar el registro.',
      });
      throw restErr;
    }
  };

  const handleCreateAppointment = async (input: CreateAppointmentInput) => {
    if (!currentTenant) {
      toast({ variant: 'error', title: 'Sin empresa activa' });
      return;
    }

    // Prepare optimistic appointment
    const clientName = clients.find((c) => c.id === input.client_id)?.name || 'Cliente';
    const employeeName = employees.find((e) => e.id === input.employee_id)?.name || 'Sin Asignar';
    const serviceName = services.find((s) => s.id === input.service_id)?.name || 'Servicio';

    const optimisticId = `temp-${Date.now()}`;
    const optimisticAppt: Appointment = {
      id: optimisticId,
      tenant_id: currentTenant.id,
      title: input.title,
      description: input.description,
      client_id: input.client_id,
      client_name: clientName,
      service_id: input.service_id,
      service_name: serviceName,
      employee_id: input.employee_id,
      employee_name: employeeName,
      start_time: input.start_time,
      end_time: input.end_time || new Date(new Date(input.start_time).getTime() + (input.duration_minutes || 60) * 60000).toISOString(),
      status: input.status || 'scheduled',
      notes: input.notes,
      price: input.price || 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Optimistically insert item
    setAppointments((prev) => [optimisticAppt, ...prev]);

    try {
      const activeActor = effectiveActor || actor;
      if (!activeActor) {
        setAppointments((prev) => prev.filter((a) => a.id !== optimisticId));
        toast({ variant: 'error', title: 'Error', description: 'Tu sesión ha expirado. Por favor, recarga la página.' });
        return;
      }
      const res = await createAppointmentAction(input, currentTenant.id, activeActor);

      if (res.success && res.appointment) {
        // Replace temp item with real server item
        setAppointments((prev) =>
          prev.map((a) => (a.id === optimisticId ? res.appointment! : a))
        );
        broadcastLocalChange();
        toast({
          variant: 'success',
          title: 'Cita agendada',
          description: `Se agendó la cita "${input.title}" exitosamente.`,
        });
      } else {
        // Revert optimistic insert
        setAppointments((prev) => prev.filter((a) => a.id !== optimisticId));
        toast({
          variant: 'error',
          title: 'Error al agendar',
          description: res.error || 'No se pudo guardar la cita.',
        });
      }
    } catch (err: unknown) {
      setAppointments((prev) => prev.filter((a) => a.id !== optimisticId));
      toast({
        variant: 'error',
        title: 'Error inesperado',
        description: (err as Error).message || 'Ocurrió un error al procesar la cita.',
      });
    }
  };

  // Handler for Update Status with Optimistic UI Update
  const handleUpdateStatus = async (id: string, status: AppointmentStatus) => {
    if (!currentTenant) return;

    // Save current status for potential rollback
    const originalAppt = appointments.find((a) => a.id === id);
    if (!originalAppt) return;
    const oldStatus = originalAppt.status;

    // Optimistically update local status
    setAppointments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status } : a))
    );

    try {
      const activeActor = effectiveActor || actor;
      if (!activeActor) {
        setAppointments((prev) => prev.map((a) => (a.id === id ? { ...a, status: oldStatus } : a)));
        toast({ variant: 'error', title: 'Error', description: 'Tu sesión ha expirado. Por favor, recarga la página.' });
        return;
      }
      let res: any = null;
      try {
        res = await updateAppointmentStatusAction(id, status, currentTenant.id, activeActor);
      } catch {}

      if (!res || !res.success) {
        const resp = await fetch('/api/appointments/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'status',
            id,
            tenantId: currentTenant.id,
            actor: activeActor,
            payload: { status },
          }),
        });
        const restJson = await resp.json().catch(() => ({}));
        if (resp.ok && restJson?.success) {
          res = restJson;
        } else if (!res?.error && restJson?.error) {
          res = restJson;
        }
      }

      if (!res?.success) {
        throw new Error(res?.error || 'Error al actualizar estado');
      }
      setSelectedAppointment((prev) => prev?.id === id ? { ...prev, status } : prev);
      broadcastLocalChange();
      toast({
        variant: 'success',
        title: 'Estado actualizado',
        description: `La cita ahora está en estado: ${status}`,
      });
    } catch (err) {
      console.error(err);
      // Rollback status
      setAppointments((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status: oldStatus } : a))
      );
      toast({
        variant: 'error',
        title: 'Error inesperado',
        description: (err as Error).message || 'Error al actualizar el estado.',
      });
    }
  };

  const handleQuickCreateClient = async (input: { name: string; phone?: string; tax_id?: string }): Promise<Entity | null> => {
    if (!currentTenant) return null;
    const activeActor = effectiveActor || actor;
    if (!activeActor) {
      toast({ variant: 'error', title: 'Error', description: 'Tu sesión ha expirado.' });
      return null;
    }

    const res = await createEntityAction(
      {
        type: 'customer',
        name: input.name.trim(),
        phone: input.phone?.trim() || undefined,
        tax_id: input.tax_id?.trim() || undefined,
        status: 'active',
        metadata: { source: 'calendario_quick_create', total_debt: 0 },
      },
      currentTenant.id,
      activeActor
    );

    if (res.success && res.entity) {
      setClients(prev => [res.entity as Entity, ...prev.filter(c => c.id !== res.entity?.id)]);
      broadcastLocalChange('rendo_entities_sync');
      toast({
        variant: 'success',
        title: 'Cliente creado',
        description: `${res.entity.name} agregado al directorio y listo para agendar.`,
      });
      return res.entity as Entity;
    }
    toast({
      variant: 'error',
      title: 'No se pudo crear el cliente',
      description: res.error || 'Verifica los datos e intenta nuevamente.',
    });
    return null;
  };

  // Open Create Modal for a specific date slot
  const handleSelectDateSlot = (date: Date, timeStr?: string, prefillCourt?: string, prefillEmployeeId?: string) => {
    setSelectedEmployeeForCreate(prefillEmployeeId || null);
    setSelectedDateForCreate(date);
    setSelectedTimeForCreate(timeStr || null);
    setSelectedCourtForCreate(prefillCourt || null);
    setCreateModalType('appointment');
    setIsCreateModalOpen(true);
  };

  // Open Details Modal for an appointment
  const handleSelectAppointment = (appt: Appointment) => {
    setSelectedAppointment(appt);
    setIsDetailsModalOpen(true);
  };

  const handleUpdateMetadata = async (id: string, newMetadata: Record<string, any>) => {
    if (!currentTenant) return;

    const originalAppt = appointments.find((a) => a.id === id);
    if (!originalAppt) return;
    const oldMetadata = originalAppt.metadata || {};

    setAppointments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, metadata: newMetadata } : a))
    );
    setSelectedAppointment((prev) => prev?.id === id ? { ...prev, metadata: newMetadata } : prev);

    try {
      const activeActor = effectiveActor || actor;
      if (!activeActor) {
        setAppointments((prev) => prev.map((a) => (a.id === id ? { ...a, metadata: oldMetadata } : a)));
        setSelectedAppointment((prev) => prev?.id === id ? { ...prev, metadata: oldMetadata } : prev);
        toast({ variant: 'error', title: 'Error', description: 'Tu sesión ha expirado. Por favor, recarga la página.' });
        return;
      }

      let res: any = null;
      try {
        res = await updateAppointmentMetadataAction(id, newMetadata, currentTenant.id, activeActor);
      } catch {}

      if (!res || !res.success) {
        const resp = await fetch('/api/appointments/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'metadata',
            id,
            tenantId: currentTenant.id,
            actor: activeActor,
            payload: { metadata: newMetadata },
          }),
        });
        const restJson = await resp.json().catch(() => ({}));
        if (resp.ok && restJson?.success) {
          res = restJson;
        } else if (!res?.error && restJson?.error) {
          res = restJson;
        }
      }

      if (!res?.success) throw new Error(res?.error || 'Error al actualizar.');
      broadcastLocalChange('rendo_appointments_sync');
      if (newMetadata?.payment_status === 'paid' || newMetadata?.payment_status === 'pending') {
        broadcastLocalChange('rendo_entities_sync');
        fetchData({ silent: true });
      }
      toast({
        variant: 'success',
        title: newMetadata?.payment_status === 'paid'
          ? 'Pago registrado'
          : newMetadata?.payment_status === 'pending'
            ? 'Pago marcado como pendiente'
            : 'Cita actualizada',
        description: 'Los cambios se guardaron correctamente.'
      });
    } catch (err) {
      setAppointments((prev) =>
        prev.map((a) => (a.id === id ? { ...a, metadata: oldMetadata } : a))
      );
      setSelectedAppointment((prev) => prev?.id === id ? { ...prev, metadata: oldMetadata } : prev);
      toast({
        variant: 'error',
        title: 'Error al actualizar',
        description: (err as Error).message
      });
    }
  };

  const handleAppointmentUpdated = (updated: Partial<Appointment> & { id: string }) => {
    setAppointments((prev) =>
      prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a))
    );
    setSelectedAppointment((prev) =>
      prev?.id === updated.id ? { ...prev, ...updated } : prev
    );
    broadcastLocalChange();
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-3xl font-black text-foreground tracking-tight">
              Gestión de Citas y Turnos
            </h1>
            <TenantSwitcher variant="inline" />
          </div>
          <p className="text-slate-600 dark:text-slate-400 font-medium text-sm mt-1">
            Control de agenda, personal asignado y estados de servicio
          </p>
        </div>
        
        {/* Botones de QR, Enlace Público y Configuración */}
        <div className="flex items-center gap-2 flex-wrap">
          {currentTenant && (
            <>
              <button 
                onClick={() => setIsConfigModalOpen(true)}
                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm transition-all shadow-sm"
                title="Ver y Descargar Código QR de Reservas para Clientes"
              >
                <QrCode className="w-4 h-4" />
                <span>QR de Citas</span>
              </button>

              <button 
                onClick={() => setIsConfigModalOpen(true)}
                className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300 px-3.5 py-2.5 rounded-xl font-bold text-sm transition-colors shadow-sm"
                title="Configuración de Página Pública, Horarios y Tema"
              >
                <Settings className="w-4 h-4" />
                <span className="hidden sm:inline">Configuración</span>
              </button>

              <button 
                onClick={() => {
                  const url = `${window.location.origin}/reservas/${currentTenant.id}`;
                  navigator.clipboard.writeText(url);
                  toast({ variant: 'success', title: '¡Enlace copiado!', description: 'El enlace público de reservas ha sido copiado al portapapeles.' });
                }}
                className="flex items-center gap-2 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400 px-3.5 py-2.5 rounded-xl font-bold text-sm transition-colors shadow-sm"
                title="Copiar Link para enviar a clientes o publicar en redes"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
                <span className="hidden sm:inline">Copiar Enlace</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          1. VISTA MÓVIL OPERATIVA CON SELECTOR DE MES Y AGENDA
         ───────────────────────────────────────────────────────────── */}
      <div className="block md:hidden space-y-4">
        {/* Selector Táctil de Vistas para Móvil */}
        <div className="flex items-center bg-card border border-border p-1 rounded-2xl gap-1 shadow-xs">
          <button
            type="button"
            onClick={() => setMobileView('today')}
            className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-black transition-all btn-haptic ${
              mobileView === 'today'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            Hoy
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileView('month');
              setViewMode('month');
            }}
            className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-black transition-all btn-haptic ${
              mobileView === 'month'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            Mes ({appointments.filter(a => {
              try {
                const d = new Date(a.start_time);
                return d.getMonth() === currentDate.getMonth() && d.getFullYear() === currentDate.getFullYear();
              } catch {
                return false;
              }
            }).length})
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileView('agenda');
              setViewMode('agenda');
            }}
            className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-black transition-all btn-haptic ${
              mobileView === 'agenda'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            Agenda ({appointments.length})
          </button>
        </div>

        {mobileView === 'today' ? (
          <DailyTimelineExpress
            appointments={appointments}
            employees={bookableEmployees}
            onSelectAppointment={handleSelectAppointment}
            onUpdateStatus={handleUpdateStatus}
            onOpenCreateModal={() => {
              setSelectedDateForCreate(currentDate);
              setCreateModalType('appointment');
              setIsCreateModalOpen(true);
            }}
            currentDate={currentDate}
            onDateChange={setCurrentDate}
            isDentalActive={isDentalActive}
            onOpenBlockModal={() => {
              setSelectedDateForCreate(currentDate);
              setCreateModalType('block');
              setIsCreateModalOpen(true);
            }}
          />
        ) : (
          <div className="space-y-4">
            <CalendarGrid
              viewMode={mobileView}
              currentDate={currentDate}
              appointments={appointments}
              employees={filterState.employee_id !== 'all' ? bookableEmployees.filter(e => e.id === filterState.employee_id) : bookableEmployees}
              courts={useSportsCourts ? (currentTenant?.metadata?.courts as any) : undefined}
              useCourts={useSportsCourts}
              isLoading={isLoading}
              onSelectAppointment={handleSelectAppointment}
              onSelectDateSlot={handleSelectDateSlot}
              onDrillDown={(date, mode) => {
                setCurrentDate(date);
                if (mode === 'day') {
                  setMobileView('today');
                } else {
                  setMobileView(mode as any);
                }
              }}
              onOpenCreateModal={(type = 'appointment') => {
                setSelectedDateForCreate(null);
                setSelectedTimeForCreate(null);
                setSelectedCourtForCreate(null);
                setSelectedEmployeeForCreate(filterState.employee_id !== 'all' ? (filterState.employee_id || null) : null);
                setCreateModalType(type);
                setIsCreateModalOpen(true);
              }}
            />
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────────
          2. VISTA ESCRITORIO (Centro de Mando con Grilla Multi-Recurso)
         ───────────────────────────────────────────────────────────── */}
      <div className="hidden md:block space-y-6">
        {globalViewMode === 'express' ? (
        <div className="animate-in fade-in duration-200">
          <DailyTimelineExpress
            appointments={appointments}
            employees={bookableEmployees}
            onSelectAppointment={handleSelectAppointment}
            onUpdateStatus={handleUpdateStatus}
            onOpenCreateModal={() => {
              setSelectedDateForCreate(currentDate);
              setCreateModalType('appointment');
              setIsCreateModalOpen(true);
            }}
            currentDate={currentDate}
            onDateChange={setCurrentDate}
            isDentalActive={isDentalActive}
            onOpenBlockModal={() => {
              setSelectedDateForCreate(currentDate);
              setCreateModalType('block');
              setIsCreateModalOpen(true);
            }}
          />
        </div>
      ) : (
        <>
          {/* Real-time KPI Cards */}
          <CalendarKPIs appointments={appointments} />

          {/* Filters & View Switcher */}
          <CalendarFilters
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            currentDate={currentDate}
            onDateChange={setCurrentDate}
            filterState={filterState}
            onFilterChange={setFilterState}
            employees={bookableEmployees}
            services={services}
            appointments={appointments}
            onSelectAppointment={handleSelectAppointment}
            onOpenCreateModal={(type = 'appointment') => {
              setSelectedDateForCreate(null);
              setCreateModalType(type);
              setIsCreateModalOpen(true);
            }}
          />

          {/* Interactive Monthly / Weekly / Daily Event Grid */}
          <CalendarGrid
            viewMode={viewMode}
            currentDate={currentDate}
            appointments={appointments}
            employees={filterState.employee_id !== 'all' ? bookableEmployees.filter(e => e.id === filterState.employee_id) : bookableEmployees}
            courts={useSportsCourts ? (currentTenant?.metadata?.courts as any) : undefined}
            useCourts={useSportsCourts}
            isLoading={isLoading}
            onSelectAppointment={handleSelectAppointment}
            onSelectDateSlot={handleSelectDateSlot}
            onDrillDown={(date, mode) => {
              setCurrentDate(date);
              setViewMode(mode);
            }}
            onOpenCreateModal={(type = 'appointment') => {
              setSelectedDateForCreate(null);
              setSelectedTimeForCreate(null);
              setSelectedCourtForCreate(null);
              setSelectedEmployeeForCreate(filterState.employee_id !== 'all' ? (filterState.employee_id || null) : null);
              setCreateModalType(type);
              setIsCreateModalOpen(true);
            }}
          />
        </>
        )}
      </div>

      {/* Create Appointment Modal */}
      <AppointmentModal
        isOpen={isCreateModalOpen}
        type={createModalType}
        onClose={() => {
          setIsCreateModalOpen(false);
          setSelectedDateForCreate(null);
          setSelectedTimeForCreate(null);
          setSelectedCourtForCreate(null);
          setSelectedEmployeeForCreate(null);
        }}
        onSave={handleCreateAppointment}
        onSaveBlock={handleSaveBlock}
        employees={bookableEmployees}
        services={services}
        clients={clients}
        courts={useSportsCourts ? (currentTenant?.metadata?.courts as any) : undefined}
        initialDate={selectedDateForCreate}
        initialTime={selectedTimeForCreate}
        initialClientId={clientParam}
        initialLocation={selectedCourtForCreate}
        initialEmployeeId={selectedEmployeeForCreate}
        existingAppointments={appointments}
        onQuickCreateClient={handleQuickCreateClient}
      />

      {/* Appointment Details & Status Transition Modal */}
      <AppointmentDetailsModal
        isOpen={isDetailsModalOpen}
        onClose={() => {
          setIsDetailsModalOpen(false);
          setSelectedAppointment(null);
        }}
        appointment={selectedAppointment}
        onUpdateStatus={handleUpdateStatus}
        clients={clients}
        employees={bookableEmployees}
        onUpdateMetadata={handleUpdateMetadata}
        onDeleteAppointment={handleDeleteAppointment}
        onAppointmentUpdated={handleAppointmentUpdated}
      />

      {/* NEW: Booking Settings Modal */}
      <BookingConfigModal 
        isOpen={isConfigModalOpen}
        onClose={() => setIsConfigModalOpen(false)}
        tenant={currentTenant}
      />
    </div>
  );
}
