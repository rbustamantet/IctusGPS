import { reportDefinition } from './pdf-definition.js';
import { date } from './model.js';

let engine, icon;
async function applicationIcon() {
  if (!icon) icon = fetch(import.meta.env.BASE_URL + 'resources/cama-192.png')
    .then(r => { if (!r.ok) throw new Error('Icono no disponible'); return r.arrayBuffer(); })
    .then(buffer => { let text = ''; for (const byte of new Uint8Array(buffer)) text += String.fromCharCode(byte); return 'data:image/png;base64,' + btoa(text); }).catch(error => { icon = null; throw error; });
  return icon;
}
async function pdfEngine() {
  if (!engine) engine = Promise.all([import('pdfmake/build/pdfmake.js'), import('pdfmake/build/vfs_fonts.js')])
    .then(([pdf, fonts]) => {
      const maker = pdf.default || pdf;
      const vfs = fonts.default || fonts;
      maker.addVirtualFileSystem(vfs.pdfMake?.vfs || vfs);
      return maker;
    }).catch(error => { engine = null; throw error; });
  return engine;
}
export async function generateReportPdf(selection, census, cases = [], demo = false) {
  const [pdf, image] = await Promise.all([pdfEngine(), applicationIcon()]);
  const definition = reportDefinition(selection, census, cases, demo, image);
  const blob = await new Promise((resolve, reject) => {
    try { pdf.createPdf(definition).getBlob(resolve); } catch (error) { reject(error); }
  });
  if (!(blob instanceof Blob) || !blob.size) throw new Error('No se pudo generar el PDF.');
  const names = { summary: 'Resumen', activity: 'Ultimas_24_horas', statistics: 'Estadisticas' };
  return { blob, filename: 'Pase_de_Planta_' + names[selection.kind] + '_' + date() + '.pdf' };
}
