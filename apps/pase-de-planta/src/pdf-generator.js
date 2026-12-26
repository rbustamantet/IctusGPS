import { statisticsFonts } from './statistics-pdf.js';
import { reportDefinition } from './pdf-definition.js';
import { version } from '../package.json';
import { date } from './model.js';

let engine, icon, portrait;
function authorImage() {
  if (!portrait) portrait = fetch(import.meta.env.BASE_URL + "resources/rafael.jpg").then(r => {if (!r.ok) throw new Error("Retrato no disponible");return r.arrayBuffer();}).then(buffer => {let text="";for (const byte of new Uint8Array(buffer)) text+=String.fromCharCode(byte);return "data:image/jpeg;base64,"+btoa(text);}).catch(error=>{portrait=null;throw error;});
  return portrait;
}
async function applicationIcon() {
  if (!icon) icon = fetch(import.meta.env.BASE_URL + 'resources/cama-192.png')
    .then(r => { if (!r.ok) throw new Error('Icono no disponible'); return r.arrayBuffer(); })
    .then(buffer => { let text = ''; for (const byte of new Uint8Array(buffer)) text += String.fromCharCode(byte); return 'data:image/png;base64,' + btoa(text); }).catch(error => { icon = null; throw error; });
  return icon;
}
// Load the extra typefaces and hospital mark for both reports in Statistics.
let statisticsAssets;
function loadStatisticsAssets() {
  const load = async path => {
    const response = await fetch(import.meta.env.BASE_URL + 'resources/' + path);
    if (!response.ok) throw new Error('No se pudo cargar el diseño de Estadísticas.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  };
  if (!statisticsAssets) {
    const names = [...new Set(Object.values(statisticsFonts).flatMap(f => Object.values(f)))];
    statisticsAssets = Promise.all([load('HRU_Malaga_blanco.png'),
      ...names.map(async name => [name, await load('estadisticas/' + name)])])
      .then(([logo, ...fonts]) => ({ hospitalImage: 'data:image/png;base64,' + logo, vfs: Object.fromEntries(fonts) }))
      .catch(error => { statisticsAssets = null; throw error; });
  }
  return statisticsAssets;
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
  const [pdf, image, author, assets] = await Promise.all([pdfEngine(), applicationIcon(), authorImage(),
    ['statistics', 'daily'].includes(selection.kind) ? loadStatisticsAssets() : null]);
  const definition = reportDefinition(selection, census, cases, demo, image, {authorImage:author, version, hospitalImage:assets?.hospitalImage});
  const blob = await new Promise((resolve, reject) => {
    try {
      const doc = assets ? pdf.createPdf(definition, null, statisticsFonts, assets.vfs) : pdf.createPdf(definition);
      doc.getBlob(resolve);
    } catch (error) { reject(error); }
  });
  if (!(blob instanceof Blob) || !blob.size) throw new Error('No se pudo generar el PDF.');
  const names = { summary: 'Resumen', brief: 'Pase_breve', activity: 'Ultimas_24_horas', statistics: 'Estadisticas', daily: 'Informe_diario' };
  return { blob, filename: 'Pase_de_Planta_' + names[selection.kind] + '_' + date() + '.pdf' };
}
