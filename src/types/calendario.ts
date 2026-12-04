export type AppointmentStatus =
  | 'scheduled'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export interface TimeInterval {
  start: string; // HH:mm
  end: string;   // HH:mm
}

export type WorkingHours = Record<string, TimeInterval[]>;

export interface Service {
  id: string;
  tenant_id: string;
  name: string;
  description?: string | null;
  duration_minutes: number;
  price: number;
  category?: string | null;
  color?: string | null;
  is_active: boolean;
  is_group_session?: boolean;
  max_capacity?: number;
  buffer_time_minutes?: number;
  metadata?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface Employee {
  id: string;
  tenant_id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  role?: string | null;
  avatar_url?: string | null;
  specialties?: string[];
  is_active: boolean;
  bookable?: boolean;
  metadata?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface Appointment {
  id: string;
  tenant_id: string;
  title: string;
  description?: string | null;
  client_id?: string | null;
  client_name?: string | null;
  client_phone?: string | null;
  client_email?: string | null;
  service_id?: string | null;
  service_name?: string | null;
  service_duration?: number;
  employee_id?: string | null;
  employee_name?: string | null;
  start_time: string; // ISO 8601 string
  end_time: string;   // ISO 8601 string
  status: AppointmentStatus;
  notes?: string | null;
  price?: number;
  location?: string | null;
  metadata?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface AppointmentFilterState {
  date_range?: {
    start: string; // YYYY-MM-DD
    end: string;   // YYYY-MM-DD
  };
  employee_id?: string | 'all';
  service_id?: string | 'all';
  status?: AppointmentStatus | 'all';
  search?: string;
  view_mode?: 'month' | 'week' | 'day' | 'list';
}

export interface CreateAppointmentInput {
  title: string;
  description?: string | null;
  client_id?: string | null;
  service_id?: string | null;
  employee_id?: string | null;
  start_time: string; // ISO 8601
  end_time?: string | null; // ISO 8601 or calculated from duration
  duration_minutes?: number;
  status?: AppointmentStatus;
  notes?: string | null;
  price?: number;
  location?: string | null;
  metadata?: Record<string, unknown>;
}

export interface UpdateAppointmentInput extends Partial<CreateAppointmentInput> {
  id: string;
}

export interface BlockInput {
  title: string;
  reasonType: string;
  scope: 'all' | 'employee';
  employeeId?: string | null;
  mode: 'hours' | 'full_day' | 'multi_day';
  date?: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  durationMinutes?: number;
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  notes?: string;
  color?: string;
  timezoneOffset?: string; // e.g. '-04:00'
}

export interface CourtResource {
  id: string;
  name: string;
  type?: 'cristal' | 'panoramica' | 'individual' | 'standard' | string;
  is_active: boolean;
  color?: string;
}

export const DEFAULT_SPORTS_COURTS: CourtResource[] = [
  { id: 'court-1', name: 'Pista 1 (Cristal Pro)', type: 'cristal', is_active: true, color: '#3b82f6' },
  { id: 'court-2', name: 'Pista 2 (Panorámica)', type: 'panoramica', is_active: true, color: '#10b981' },
  { id: 'court-3', name: 'Pista 3 (Central)', type: 'cristal', is_active: true, color: '#8b5cf6' },
  { id: 'court-4', name: 'Pista 4 (Individual/Entrenamiento)', type: 'individual', is_active: true, color: '#f59e0b' },
];

