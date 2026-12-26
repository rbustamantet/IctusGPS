export async function generateReportPdf(selection, census, cases, demo, signal) {
  if (!['summary', 'brief'].includes(selection.kind) || typeof Worker === 'undefined') {
    const { generateReportPdf: renderPdf } = await import('./pdf-generator.js');
    return renderPdf(selection, census, cases, demo);
  }

  if (signal.aborted) throw signal.reason;
  const worker = new Worker(new URL('./summary-worker.js', import.meta.url), { type: 'module' });
  let cancel;
  try {
    return await new Promise((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
      const fail = () => reject(new Error('No se pudo preparar el PDF del resumen.'));
      worker.onerror = worker.onmessageerror = fail;
      worker.onmessage = ({ data }) => {
        if (data?.blob instanceof Blob && data.blob.size) resolve(data);
        else fail();
      };
      worker.postMessage({ selection, cases, demo });
    });
  } finally {
    signal.removeEventListener('abort', cancel);
    worker.terminate();
  }
}
