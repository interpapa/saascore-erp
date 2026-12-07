/**
 * Utilidad de Impresión Médica Formato Carta (Letter / A4)
 * Aísla el documento clínico de la interfaz del ERP y del CSS térmico de 80 mm (Caja POS).
 */

function syncFormValuesForClone(original: HTMLElement, cloned: HTMLElement) {
  const origInputs = original.querySelectorAll('input, textarea, select');
  const cloneInputs = cloned.querySelectorAll('input, textarea, select');

  origInputs.forEach((origEl, idx) => {
    const cloneEl = cloneInputs[idx];
    if (!cloneEl) return;

    if (origEl instanceof HTMLInputElement && cloneEl instanceof HTMLInputElement) {
      if (origEl.type === 'checkbox' || origEl.type === 'radio') {
        if (origEl.checked) {
          cloneEl.setAttribute('checked', 'checked');
        } else {
          cloneEl.removeAttribute('checked');
        }
      } else {
        cloneEl.setAttribute('value', origEl.value);
      }
    } else if (origEl instanceof HTMLTextAreaElement && cloneEl instanceof HTMLTextAreaElement) {
      cloneEl.textContent = origEl.value;
    } else if (origEl instanceof HTMLSelectElement && cloneEl instanceof HTMLSelectElement) {
      const selectedVal = origEl.value;
      Array.from(cloneEl.options).forEach((opt) => {
        if (opt.value === selectedVal) {
          opt.setAttribute('selected', 'selected');
        } else {
          opt.removeAttribute('selected');
        }
      });
    }
  });
}

export function printElementAsLetter(
  element: HTMLElement | null,
  documentTitle = 'Documento Médico - Rendo Salud'
): void {
  if (typeof window === 'undefined' || !element) {
    if (typeof window !== 'undefined') window.print();
    return;
  }

  try {
    const cloned = element.cloneNode(true) as HTMLElement;
    syncFormValuesForClone(element, cloned);

    // Remover botones interactivos / barras marcadas print:hidden dentro del clon
    cloned.querySelectorAll('.print\\:hidden, [data-no-print="true"]').forEach((el) => el.remove());

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      iframe.remove();
      window.print();
      return;
    }

    const headStyles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((node) => {
        if (node.tagName.toLowerCase() === 'style') {
          // Neutralizar la regla global 80mm si aparece inline
          const text = (node.textContent || '').replace(/size:\s*80mm\s+297mm/gi, 'size: letter portrait');
          return `<style>${text}</style>`;
        }
        return node.outerHTML;
      })
      .join('\n');

    doc.open();
    doc.write(`<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>${documentTitle.replace(/</g, '&lt;')}</title>
    ${headStyles}
    <style>
      @page {
        size: letter portrait;
        margin: 12mm;
      }
      html, body {
        background: #ffffff !important;
        color: #0f172a !important;
        width: 100% !important;
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        font-family: ui-sans-serif, system-ui, -apple-system, sans-serif !important;
        font-size: 12px !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .clinical-print-wrapper {
        width: 100% !important;
        max-height: none !important;
        overflow: visible !important;
        box-shadow: none !important;
        border: none !important;
        background: #ffffff !important;
        color: #0f172a !important;
      }
      .clinical-print-wrapper .overflow-y-auto,
      .clinical-print-wrapper .overflow-hidden {
        overflow: visible !important;
        max-height: none !important;
      }
      .clinical-print-wrapper input,
      .clinical-print-wrapper textarea,
      .clinical-print-wrapper select {
        display: inline-block !important;
        border-color: #cbd5e1 !important;
        background: #ffffff !important;
        color: #0f172a !important;
      }
      .clinical-print-wrapper button {
        display: none !important;
      }
    </style>
  </head>
  <body>
    <div class="clinical-print-wrapper">${cloned.outerHTML}</div>
  </body>
</html>`);
    doc.close();

    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          iframe.remove();
        }, 1200);
      }
    };

    // Dar tiempo breve a los estilos vinculados para aplicarse antes de abrir el diálogo de impresión
    setTimeout(triggerPrint, 250);
  } catch {
    window.print();
  }
}
