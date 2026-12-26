// Native browser outputs; no navigation away from the authenticated application.
const MAX_PDF_BYTES = 4 * 1024 * 1024;
const disposers = new Set();

export function desktopDocuments() {
  return !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') &&
    navigator.userAgentData?.mobile !== true &&
    !window.matchMedia?.('(pointer: coarse)').matches;
}

export function decodePdfFile(data) {
  if (typeof data?.base64 !== 'string' || data.base64.length > Math.ceil(MAX_PDF_BYTES / 3) * 4 + 4)
    throw new Error('El archivo PDF recibido no es válido.');
  const raw = atob(data.base64);
  if (!raw.startsWith('%PDF-') || raw.length > MAX_PDF_BYTES)
    throw new Error('El archivo PDF recibido no es válido o es demasiado grande.');
  return new Blob([Uint8Array.from(raw, character => character.charCodeAt(0))], { type: 'application/pdf' });
}

export function disposePdfResources() {
  for (const dispose of [...disposers]) dispose();
}

// Invoke only from the original print button's fresh click, with the PDF ready.
// The web platform cannot select an Android share destination programmatically.
export function sharePdfForPrinting(blob, filename) {
  let file;
  try {
    file = new File([blob], filename || 'Documento.pdf', { type: 'application/pdf' });
    if (!navigator.share || !navigator.canShare?.({ files: [file] }))
      return Promise.resolve('unsupported');
  } catch { return Promise.resolve('unsupported'); }
  let handoff;
  try { handoff = navigator.share({ files: [file] }); }
  catch (failure) { handoff = Promise.reject(failure); }
  return Promise.resolve(handoff).then(() => 'handed-off', failure => {
    if (failure?.name === 'AbortError') return 'cancelled';
    throw new Error('Android no pudo abrir el selector. Pulsa Imprimir para reintentar o utiliza Descargar PDF.');
  });
}

export async function downloadPdfFile(blob, filename, { direct = false } = {}) {
  if (!direct && typeof window.showSaveFilePicker === 'function') {
    let handle;
    try {
      handle = await window.showSaveFilePicker({ suggestedName: filename || 'Documento.pdf', types: [{description:'Documento PDF',accept:{'application/pdf':['.pdf']}}] });
      const writer = await handle.createWritable();
      try { await writer.write(blob); await writer.close(); } catch (error) { await writer.abort().catch(() => {}); throw error; }
      return 'saved';
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled';
      if (!handle && ['NotAllowedError', 'NotSupportedError'].includes(error?.name))
        throw Object.assign(new Error('El navegador no ha podido abrir el selector de archivos.'), {code: 'PICKER_UNAVAILABLE'});
      throw new Error('No se pudo guardar el archivo.');
    }
  }
  // Attachment preferred; if the browser ignores download, isolate its viewer from the app tab.
  const attachment = desktopDocuments() ? blob : blob.slice(0, blob.size, 'application/octet-stream');
  const url = URL.createObjectURL(attachment);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'Documento.pdf';
  link.target = '_blank';
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  let timer;
  const dispose = () => { clearTimeout(timer); URL.revokeObjectURL(url); disposers.delete(dispose); };
  disposers.add(dispose);
  timer = setTimeout(dispose, 60000);
}

export function printPdfFile(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const frame = document.createElement('iframe');
    frame.title = 'Documento PDF para imprimir';
    // Keep a rendered frame: display:none can prevent a browser PDF viewer loading.
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;opacity:0;border:0;pointer-events:none;';
    let deadline, cleanupTimer, settled = false;
    const dispose = () => {
      clearTimeout(deadline); clearTimeout(cleanupTimer);
      frame.remove(); URL.revokeObjectURL(url); disposers.delete(dispose);
      if (!settled) { settled = true; reject(new Error('Se cerró la preparación de impresión.')); }
    };
    disposers.add(dispose);
    const fail = () => {
      if (!settled) { settled = true; reject(new Error('El navegador no pudo abrir el cuadro de impresión del PDF.')); }
      dispose();
    };
    frame.onerror = fail;
    frame.onload = () => {
      if (settled) return;
      clearTimeout(deadline);
      try {
        const viewer = frame.contentWindow;
        viewer.addEventListener('afterprint', () => setTimeout(dispose, 1000), { once: true });
        cleanupTimer = setTimeout(dispose, 300000);
        viewer.focus();
        // Print the already-generated PDF through its native viewer, not app HTML.
        viewer.print();
        if (!settled) { settled = true; resolve(); }
      } catch { fail(); }
    };
    deadline = setTimeout(fail, 25000);
    frame.src = url;
    document.body.append(frame);
  });
}

export async function loadManualPdf() {
  // Public frontend resource; application backend calls continue through api.*.
  const assetUrl = new URL(import.meta.env.BASE_URL + 'resources/Manual_Pase_de_Planta.pdf', window.location.origin);
  const response = await fetch(assetUrl.href, {
    cache: 'no-store', signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error('No se pudo cargar el manual PDF.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > MAX_PDF_BYTES || new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-')
    throw new Error('El manual recibido no es un PDF válido.');
  return new Blob([bytes], { type: 'application/pdf' });
}
