// One worker per open summary. Only the cases in that document are sent here.
self.onmessage = async ({ data: { selection, cases, demo } }) => {
  try {
    const { generateReportPdf } = await import('./pdf-generator.js');
    self.postMessage(await generateReportPdf(selection, null, cases, demo));
  } catch {
    self.postMessage({ failed: true });
  }
};
self.onunhandledrejection = event => {
  event.preventDefault();
  self.postMessage({ failed: true });
};
