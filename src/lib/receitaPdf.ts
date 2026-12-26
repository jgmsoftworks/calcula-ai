import jsPDF from 'jspdf';
import { formatInTimeZone } from 'date-fns-tz';
import type { Tables } from '@/integrations/supabase/types';
import type { ConservacaoReceita } from '@/types/receitas';
import { formatRegionalDate, getBusinessRegion } from './business-region';
import { formatters } from './formatters';
import { compactProductUnit } from './productUnits';

type Empresa = Pick<Tables<'profiles'>, 'nome_fantasia' | 'cnpj_cpf' | 'telefone_comercial' |
  'whatsapp' | 'celular' | 'phone' | 'logo_empresa_url'>;
type Produto = { quantidade: number; produtos: Pick<Tables<'produtos'>, 'nome' | 'unidade_uso' | 'unidade_compra'> | null };
type Ficha = Pick<Tables<'receitas'>, 'nome' | 'numero_sequencial' | 'imagem_url' | 'rendimento_valor' |
  'rendimento_unidade' | 'peso_unitario' | 'tempo_preparo_total' | 'tempo_preparo_unidade' |
  'tempo_preparo_mao_obra' | 'conservacao'> & {
  tipos_produto: { nome: string } | null;
  receita_ingredientes: Produto[];
  receita_embalagens: Produto[];
  receita_sub_receitas: { quantidade: number; sub_receita: Pick<Tables<'receitas'>, 'nome' | 'rendimento_unidade'> | null }[];
};

const ink = '#101B34';
const muted = '#54647B';
const azure = '#0483E4';
const blue = '#2C4DC7';
const pale = '#EFF7FE';
const qty = (value: number) => formatters.quantidadeContinua(value, 3);

function duration(value: number, unit = '') {
  const singular: Record<string, string> = { dias: 'dia', meses: 'mês', horas: 'hora', minutos: 'minuto' };
  return `${qty(value)} ${value === 1 ? singular[unit] || unit : unit}`.trim();
}

function storageRows(data: ConservacaoReceita | null) {
  const places = { congelado: 'Congelado', refrigerado: 'Refrigerado', ambiente: 'Ambiente' };
  return (Object.keys(places) as (keyof typeof places)[]).flatMap(key => {
    const row = data?.[key];
    // O editor inicia todos os locais em 0/0. Com prazo, 0 °C é uma temperatura válida.
    if (!row || (!Number(row.temperatura) && !Number(row.tempo))) return [];
    const temp = row.temperatura != null ? `${qty(row.temperatura)} °C` : '';
    const time = Number(row.tempo) ? duration(Number(row.tempo), row.unidade) : '';
    return [{ label: places[key], value: [temp, time].filter(Boolean).join('   ·   ') }];
  });
}

// Normaliza as imagens aceitas pelo editor (inclusive WebP) antes de incorporá-las.
// A foto usa o mesmo recorte central do cartão. Os logos mantêm a proporção original.
async function loadImage(url: string | null | undefined, photo = false) {
  if (!url) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { signal: controller.signal, referrerPolicy: 'no-referrer' });
    if (!response.ok) return null;
    const bitmap = await createImageBitmap(await response.blob());
    try {
      const { width, height } = bitmap;
      const side = Math.min(width, height);
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 360 / Math.max(width, height));
      canvas.width = photo ? Math.min(side, 600) : Math.max(1, Math.round(width * scale));
      canvas.height = photo ? canvas.width : Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      if (!context) return null;
      if (photo) {
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, (width - side) / 2, (height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
      } else {
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      }
      return { data: canvas.toDataURL(photo ? 'image/jpeg' : 'image/png', 0.91), ratio: canvas.width / canvas.height };
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function productRow({ quantidade, produtos }: Produto) {
  return { nome: produtos?.nome || 'N/A', unidade: produtos?.unidade_uso || produtos?.unidade_compra, quantidade };
}

export async function gerarFichaReceita(recipe: Ficha, company: Empresa | null, steps: { descricao: string }[]) {
  const [photo, logo, brand] = await Promise.all([
    loadImage(recipe.imagem_url, true), loadImage(company?.logo_empresa_url), loadImage('/assets/logo-calculaai.png'),
  ]);
  const doc = new jsPDF({ format: 'a4', unit: 'mm', compress: true });
  doc.setProperties({ title: `Ficha técnica · ${recipe.nome}` });
  const margin = 14;
  const right = doc.internal.pageSize.getWidth() - margin;
  const width = right - margin;
  const bottom = doc.internal.pageSize.getHeight() - 22;
  function font(size: number, bold = false, color = ink) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(color);
  }
  function wrap(text: string, maxWidth: number): string[] {
    return doc.splitTextToSize(text.replace(/\r\n?/g, '\n'), maxWidth);
  }
  function lines(text: string[], x: number, y: number, spacing: number) {
    text.forEach((line, index) => doc.text(line, x, y + index * spacing));
  }
  function panel(x: number, y: number, w: number, h: number, color: string, radius = 2.5) {
    doc.setFillColor(color);
    doc.roundedRect(x, y, w, h, radius, radius, 'F');
  }

  const taxLabel = getBusinessRegion().country === 'PT' ? 'NIF/NIPC' : 'CNPJ/CPF';
  const phone = company?.telefone_comercial || company?.whatsapp || company?.celular || company?.phone;
  const contact = [company?.cnpj_cpf && `${taxLabel} ${company.cnpj_cpf}`, phone].filter(Boolean).join('   ·   ');
  const number = recipe.numero_sequencial != null ? `#${recipe.numero_sequencial}` : '';
  const issued = new Date();
  const date = formatRegionalDate(issued);
  const fileDate = formatInTimeZone(issued, getBusinessRegion().timeZone, 'yyyy-MM-dd');
  const fileName = `ficha-tecnica-${recipe.nome.toLowerCase().replace(/\s+/g, '-')}-${fileDate}.pdf`;

  function heading() {
    const top = 12;
    const hasCompany = logo || company?.nome_fantasia || contact;
    const logoWidth = logo ? Math.min(32, 13 * logo.ratio) : 0;
    const x = margin + (logo ? logoWidth + 4 : 0);
    const available = right - x - 48;
    font(12, true);
    const companyName = company?.nome_fantasia ? wrap(company.nome_fantasia, available) : [];
    font(9, false, muted);
    const details = contact ? wrap(contact, available) : [];
    const blockH = companyName.length * 5 + details.length * 4.4;
    const height = Math.max(logo ? 13 : 9, blockH);
    const center = top + height / 2;
    if (logo) {
      const h = logoWidth / logo.ratio;
      doc.addImage(logo.data, 'PNG', margin, center - h / 2, logoWidth, h);
    }
    font(12, true);
    lines(companyName, x, center - blockH / 2 + 3.9, 5);
    font(9, false, muted);
    lines(details, x, center - blockH / 2 + companyName.length * 5 + 3.9, 4.4);
    font(10, true, blue);
    const label = 'FICHA TÉCNICA';
    const tracking = 0.3;
    const labelX = hasCompany ? right - doc.getTextWidth(label) - (label.length - 1) * tracking : margin;
    doc.text(label, labelX, center + (hasCompany ? -0.6 : 1.3), { charSpace: tracking });
    font(9, false, muted);
    doc.text(`Emitida em ${date}`, right, center + (hasCompany ? 4.2 : 1.3), { align: 'right' });
    return top + height + 7;
  }

  function summary(top: number) {
    const side = 44;
    const x = margin + (photo ? side + 6 : 0);
    const w = right - x;
    font(10, true);
    const badgeWidth = number ? doc.getTextWidth(number) + 5 : 0;
    font(10);
    const category = recipe.tipos_produto?.nome ? wrap(recipe.tipos_produto.nome, w - badgeWidth - 4) : [];
    const labelHeight = category.length || number ? Math.max(1, category.length) * 4.5 + 5.5 : 0;
    let titleSize = 20;
    font(titleSize, true);
    if (wrap(recipe.nome, w - 1).length > 2) titleSize = 16;
    font(titleSize, true);
    const title = wrap(recipe.nome, w - 1);
    const titleLine = titleSize * 0.46;
    const unit = ({ minutos: 'min', horas: 'h' })[recipe.tempo_preparo_unidade] || recipe.tempo_preparo_unidade || 'min';
    const metrics = [
      { label: 'Rendimento', value: recipe.rendimento_valor && `${qty(recipe.rendimento_valor)} ${compactProductUnit(recipe.rendimento_unidade || 'un')}` },
      { label: 'Peso unitário', value: recipe.peso_unitario && `${qty(recipe.peso_unitario)} g` },
      { label: 'Tempo total', value: recipe.tempo_preparo_total && duration(recipe.tempo_preparo_total, unit) },
      { label: 'Mão de obra', value: recipe.tempo_preparo_mao_obra && `${qty(recipe.tempo_preparo_mao_obra)} min` },
    ].filter(field => field.value);
    const bandWidth = Math.min(w, 52 * metrics.length);
    const cellWidth = bandWidth / Math.max(1, metrics.length);
    font(12, true);
    const values = metrics.map(field => wrap(field.value, cellWidth - 7));
    const bandHeight = metrics.length ? 12 + 5 * Math.max(...values.map(value => value.length)) : 0;
    const titleHeight = title.length * titleLine;
    const height = Math.max(photo ? side : 0, labelHeight + titleHeight + (bandHeight ? 5 + bandHeight : 0));
    let y = top;
    if (photo) {
      doc.saveGraphicsState();
      doc.roundedRect(margin, y, side, side, 4, 4, null);
      doc.clip();
      doc.discardPath();
      doc.addImage(photo.data, 'JPEG', margin, y, side, side);
      doc.restoreGraphicsState();
    }
    if (photo && !bandHeight) y += (height - labelHeight - titleHeight) / 2;
    if (number) {
      panel(x, y, badgeWidth, 7, '#E5F2FF', 2);
      font(10, true, blue);
      doc.text(number, x + 2.5, y + 4.8);
    }
    font(10, false, muted);
    lines(category, x + (number ? badgeWidth + 3 : 0), y + 4.8, 4.5);
    y += labelHeight;
    font(titleSize, true);
    lines(title, x, y + titleLine * 0.75, titleLine);
    if (metrics.length) {
      y = top + height - bandHeight;
      panel(x, y, bandWidth, bandHeight, pale, 3);
      metrics.forEach(({ label }, i) => {
        const left = x + i * cellWidth + 3.5;
        font(9, false, muted);
        doc.text(label, left, y + 6);
        font(12, true, label === 'Rendimento' ? blue : ink);
        lines(values[i], left, y + 12.5, 5);
      });
    }
    return top + height + 9;
  }

  const start = summary(heading());
  const groups = [
    { name: 'Ingredientes', color: azure, items: (recipe.receita_ingredientes || []).map(productRow) },
    { name: 'Sub-receitas', color: '#F96E0C', items: (recipe.receita_sub_receitas || []).map(({ sub_receita, quantidade }) =>
      ({ nome: sub_receita?.nome || 'N/A', unidade: sub_receita?.rendimento_unidade, quantidade })) },
    { name: 'Embalagens', color: '#DD0B52', items: (recipe.receita_embalagens || []).map(productRow) },
  ].filter(group => group.items.length);
  const storage = storageRows(recipe.conservacao as ConservacaoReceita);
  const batches = [1, 2, 3];
  const rowLine = 4.4;
  const stepLine = 5;
  const stepGap = 4;
  const tableHead = 18;
  const stepHead = 10;

  function measure(tableW: number, stepW: number) {
    const columns = [0.43, 0.13, 0.14, 0.15, 0.15].map(p => tableW * p);
    const tables = groups.map(group => ({
      ...group,
      rows: group.items.map(item => {
        const data = [item.nome, compactProductUnit(item.unidade || 'un'), ...batches.map(n => qty(item.quantidade * n))];
        const cells = data.map((text, i) => {
          font(10, i === 2);
          return wrap(text, columns[i] - 3);
        });
        return { cells, count: Math.max(1, ...cells.map(cell => cell.length)) };
      }),
    }));
    font(10.5);
    const instructions = steps.map(step => wrap(step.descricao || '', stepW - 10));
    return { tables, columns, instructions, tableW, stepW };
  }

  // Duas colunas só quando os dois blocos cabem na mesma folha.
  // Em fichas extensas, a largura inteira evita colunas vazias nas continuações.
  const gap = 9;
  const compact = measure(104, width - 104 - gap);
  const tablesHeight = compact.tables.reduce((h, table) => h + tableHead + 6 +
    table.rows.reduce((sum, row) => sum + row.count * rowLine + 3.8, 0), 0) - 6;
  const stepsHeight = stepHead + compact.instructions.reduce((h, step) => h + step.length * stepLine + stepGap, 0)
    + (storage.length ? 17 + storage.length * 7 : 0);
  font(10, true);
  const storageFits = storage.every(row => doc.getTextWidth(row.label + row.value) + 12 <= compact.stepW);
  const parallel = groups.length > 0 && steps.length > 0 && storageFits && start + Math.max(tablesHeight, stepsHeight) <= bottom &&
    compact.tables.every(table => table.rows.every(row => row.cells.slice(2).every(cell => cell.length === 1)));
  const { tables, columns, instructions, tableW, stepW } = parallel ? compact : measure(width, width);
  let y = start;
  function newPage() {
    doc.addPage();
    font(10, true, blue);
    doc.text(`Ficha técnica ${number}`.trim(), margin, 16);
    font(10, true);
    const name = wrap(recipe.nome, width - 52);
    if (name.length > 2) name.splice(2, name.length - 2, '...');
    name.forEach((line, i) => doc.text(line, right, 16 + i * 4.7, { align: 'right' }));
    y = 19 + name.length * 4.7;
  }
  function section(name: string, x: number, color?: string) {
    if (color) {
      doc.setFillColor(color);
      doc.circle(x + 1.35, y + 3.15, 1.25, 'F');
    }
    font(13, true);
    doc.text(name, x + (color ? 5 : 0), y + 4.8);
  }
  function cellText(cell: string[], col: number, baseline: number) {
    const left = margin + columns.slice(0, col).reduce((sum, size) => sum + size, 0);
    const x = col === 0 ? left + 1.5 : col === 1 ? left + columns[col] / 2 : left + columns[col] - 1.5;
    cell.forEach((line, i) => doc.text(line, x, baseline + i * rowLine,
      { align: col === 0 ? 'left' : col === 1 ? 'center' : 'right' }));
  }
  for (const table of tables) {
    const header = () => {
      section(table.name, margin, table.color);
      panel(margin, y + 8, tableW, 9, '#F1F5FA', 2);
      ['Item', 'Un.', ...batches.map(n => `${n}×`)].forEach((label, i) => {
        font(i < 2 ? 9 : 10, true, i === 2 ? blue : muted);
        cellText([label], i, y + 13.8);
      });
      y += tableHead;
    };
    if (y + tableHead + Math.min(table.rows[0].count, 8) * rowLine + 3.8 > bottom) newPage();
    header();
    for (const [index, row] of table.rows.entries()) {
      if (y + row.count * rowLine + 3.8 > bottom && index > 0) {
        newPage();
        header();
      } else if (index > 0) {
        doc.setDrawColor('#E3E9F1');
        doc.setLineWidth(0.18);
        doc.line(margin, y, margin + tableW, y);
      }
      let offset = 0;
      while (offset < row.count) {
        const count = Math.min(row.count - offset, Math.floor((bottom - y - 3.8) / rowLine));
        if (count <= 0) {
          newPage();
          header();
          continue;
        }
        row.cells.forEach((cell, i) => {
          font(10, i === 2, i === 2 ? blue : i === 1 ? muted : ink);
          cellText(cell.slice(offset, offset + count), i, y + 5.3);
        });
        y += count * rowLine + 3.8;
        offset += count;
      }
    }
    y += 6;
  }

  const stepX = right - stepW;
  if (parallel) y = start;
  if (instructions.length) {
    const header = (continuedStep?: number) => {
      section('Modo de preparo', stepX);
      if (continuedStep) {
        font(10, true, blue);
        doc.text(`Etapa ${continuedStep} (continuação)`, right, y + 4.8, { align: 'right' });
      }
      y += stepHead;
    };
    if (y + stepHead + Math.min(3, instructions[0].length) * stepLine > bottom) newPage();
    header();
    instructions.forEach((step, index) => {
      if (index > 0 && y + Math.min(3, step.length) * stepLine > bottom) {
        newPage();
        header();
      }
      doc.setFillColor('#E5F2FF');
      doc.circle(stepX + 3.3, y + 2.6, 3.3, 'F');
      font(10, true, blue);
      doc.text(String(index + 1), stepX + 3.3, y + 3.9, { align: 'center' });
      for (const line of step) {
        if (y + stepLine > bottom) {
          newPage();
          header(index + 1);
        }
        font(10.5);
        doc.text(line, stepX + 9, y + 3.9);
        y += stepLine;
      }
      y += stepGap;
    });
  }

  if (storage.length) {
    const h = 14 + storage.length * 7;
    y += 3;
    if (y + h > bottom) newPage();
    panel(stepX, y, stepW, h, pale, 3);
    font(11.5, true);
    doc.text('Conservação', stepX + 4, y + 7.3);
    storage.forEach(({ label, value }, i) => {
      font(10, false, muted);
      doc.text(label, stepX + 4, y + 14.6 + i * 7);
      font(10, true);
      doc.text(value, right - 4, y + 14.6 + i * 7, { align: 'right' });
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);
    const footer = bottom + 10;
    if (brand) {
      const h = 24 / brand.ratio;
      doc.addImage(brand.data, 'PNG', margin, footer - h / 2, 24, h, 'brand');
    } else {
      font(10, true, azure);
      doc.text('Calcula Aí', margin, footer + 1);
    }
    font(9, false, muted);
    doc.text(`Página ${page} de ${pageCount}`, right, footer + 1, { align: 'right' });
  }
  return { doc, fileName };
}
