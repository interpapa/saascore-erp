/**
 * Utilidades de Identidad Única y Deduplicación de Pacientes / Clientes
 * Evita duplicados por variaciones de tildes, formatos de teléfono (+58 vs 0414) o cédula.
 */

export interface PatientIdentityCandidate {
  id: string;
  name?: string | null;
  phone?: string | null;
  tax_id?: string | null;
  metadata?: Record<string, any> | null;
}

export function normalizeTaxId(raw?: string | null): string {
  return (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function extractTaxIdDigits(raw?: string | null): string {
  return (raw || '').replace(/\D/g, '');
}

export function normalizePhoneLast10(raw?: string | null): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length < 7) return '';
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function normalizePersonName(raw?: string | null): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface PatientMatchResult<T extends PatientIdentityCandidate = PatientIdentityCandidate> {
  entity: T;
  matchBy: 'tax_id' | 'phone' | 'name';
}

/**
 * Busca la coincidencia más confiable para un paciente:
 * 1) Cédula / RIF normalizado (match exacto o >=6 dígitos numéricos)
 * 2) Teléfono normalizado (últimos 10 dígitos)
 * 3) Nombre completo normalizado (sin tildes ni dobles espacios)
 */
export function findBestPatientMatch<T extends PatientIdentityCandidate>(
  candidates: T[],
  input: { taxId?: string | null; phone?: string | null; name?: string | null }
): PatientMatchResult<T> | null {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  const targetTax = normalizeTaxId(input.taxId);
  const targetTaxDigits = extractTaxIdDigits(input.taxId);
  const targetPhone = normalizePhoneLast10(input.phone);
  const targetName = normalizePersonName(input.name);

  if (targetTax || targetTaxDigits.length >= 6) {
    for (const c of candidates) {
      const metaTax = (c.metadata as any)?.cedula || (c.metadata as any)?.dni || (c.metadata as any)?.ci || '';
      const candTax = normalizeTaxId(c.tax_id || metaTax);
      const candDigits = extractTaxIdDigits(c.tax_id || metaTax);
      if (
        (targetTax && candTax && candTax === targetTax) ||
        (targetTaxDigits.length >= 6 && candDigits.length >= 6 && candDigits === targetTaxDigits)
      ) {
        return { entity: c, matchBy: 'tax_id' };
      }
    }
  }

  if (targetPhone) {
    for (const c of candidates) {
      const candPhone = normalizePhoneLast10(c.phone);
      if (candPhone && candPhone === targetPhone) {
        return { entity: c, matchBy: 'phone' };
      }
    }
  }

  if (targetName && targetName.length >= 3) {
    for (const c of candidates) {
      const candName = normalizePersonName(c.name);
      if (candName && candName === targetName) {
        return { entity: c, matchBy: 'name' };
      }
    }
  }

  return null;
}

/**
 * Devuelve una lista ordenada de candidatos probables para vinculación manual en 1 clic
 * cuando una cita llega sin `client_id` o con nombre abreviado.
 */
export function rankPatientSuggestions<T extends PatientIdentityCandidate>(
  candidates: T[],
  input: { taxId?: string | null; phone?: string | null; name?: string | null },
  limit = 5
): Array<{ entity: T; reason: string; score: number }> {
  const targetTax = normalizeTaxId(input.taxId);
  const targetPhone = normalizePhoneLast10(input.phone);
  const targetName = normalizePersonName(input.name);
  const nameTokens = targetName.split(' ').filter((t) => t.length >= 2);

  const scored: Array<{ entity: T; reason: string; score: number }> = [];

  for (const c of candidates) {
    let score = 0;
    const reasons: string[] = [];
    const candTax = normalizeTaxId(c.tax_id || (c.metadata as any)?.cedula || '');
    const candPhone = normalizePhoneLast10(c.phone);
    const candName = normalizePersonName(c.name);

    if (targetTax && candTax && candTax === targetTax) {
      score += 100;
      reasons.push('Misma cédula');
    }
    if (targetPhone && candPhone && candPhone === targetPhone) {
      score += 80;
      reasons.push('Mismo teléfono');
    }
    if (targetName && candName) {
      if (candName === targetName) {
        score += 70;
        reasons.push('Nombre exacto');
      } else if (nameTokens.length > 0) {
        const matchedTokens = nameTokens.filter((t) => candName.includes(t));
        if (matchedTokens.length > 0) {
          score += matchedTokens.length * 20;
          reasons.push('Nombre similar');
        }
      }
    }

    if (score > 0) {
      scored.push({ entity: c, reason: reasons.join(' · '), score });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}
