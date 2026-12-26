// One data and vector definition for the screen, print and downloadable PDF.
export function censusDistributions(stats) {
  const inside = stats.activeZones.filter(row => ['ui', 'ward'].includes(row.key))
    .reduce((sum, row) => sum + row.count, 0);
  const cargo = [
    { label: 'Ictus', count: stats.activeIctus, color: '#2472b8' },
    { label: 'Neurología General', count: stats.activeGeneral, color: '#159879' },
  ];
  const unassigned = stats.active - stats.activeIctus - stats.activeGeneral;
  if (unassigned > 0) cargo.push({ label: 'Sin cargo registrado', count: unassigned, color: '#77879b' });
  return [
    { key: 'cargo', title: 'Ingresados por cargo', total: stats.active, slices: cargo },
    { key: 'location', title: 'Ingresados dentro y fuera de Neurología', total: stats.active, slices: [
      { label: 'Unidad de Ictus y planta de Neurología', count: inside, color: '#175286' },
      { label: 'Ectópicos y Urgencias', count: stats.active - inside, color: '#dd902f' },
    ] },
  ];
}
export const chartPercent = (count, total) => total
  ? (100 * count / total).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' %' : '—';
// Share the label threshold with the legend so each percentage appears once.
export const percentFitsSlice = (count, total) => total > 0 && count / total >= .08;
const escape = text => String(text).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

export function pieChartSvg(chart) {
  const { slices, total, title } = chart;
  const description = total ? slices.map(s => `${s.label}: ${s.count} (${chartPercent(s.count, total)})`).join('; ')
    : 'Sin pacientes ingresados.';
  let angle = -Math.PI / 2;
  const point = (r, a) => [(110 + r * Math.cos(a)).toFixed(3), (110 + r * Math.sin(a)).toFixed(3)];
  const shapes = slices.filter(s => s.count > 0).map(slice => {
    const sweep = slice.count / total * Math.PI * 2, end = angle + sweep;
    const startPoint = point(96, angle), endPoint = point(96, end), labelPoint = slice.count === total ? [110, 110] : point(62, angle + sweep / 2);
    const sector = slice.count === total
      ? `<circle cx="110" cy="110" r="96" fill="${slice.color}"/>`
      : `<path d="M110 110 L${startPoint.join(' ')} A96 96 0 ${sweep > Math.PI ? 1 : 0} 1 ${endPoint.join(' ')} Z" fill="${slice.color}" stroke="white" stroke-width="2"/>`;
    angle = end;
    return sector + (percentFitsSlice(slice.count, total)
      ? `<text x="${labelPoint[0]}" y="${Number(labelPoint[1]) + 6}" text-anchor="middle" font-family="Roboto" font-size="17" font-weight="bold" fill="white">${escape(chartPercent(slice.count, total))}</text>` : '');
  }).join('');
  const empty = '<circle cx="110" cy="110" r="96" fill="#edf2f7"/>' +
    '<text x="110" y="109" text-anchor="middle" font-family="Roboto" font-size="30" font-weight="bold" fill="#60758a">0</text>' +
    '<text x="110" y="136" text-anchor="middle" font-family="Roboto" font-size="13" fill="#60758a">Sin pacientes</text>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220" viewBox="0 0 220 220" role="img" aria-label="${escape(title + '. ' + description)}"><title>${escape(title + '. ' + description)}</title>${total ? shapes : empty}</svg>`;
}
