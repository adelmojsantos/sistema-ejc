// Guia em PDF para integrantes (sem login) cadastrarem veículo e crianças
// pelos formulários públicos de Recepção e Recreação.

export interface GuiaPasso {
  titulo: string;
  texto: string;
}

export interface GuiaRecepcaoRecreacaoInput {
  encontroNome: string;
  link: string;
  /** PNG (data URL) do QR Code do link. */
  qrCodeDataUrl?: string;
}

export const GUIA_TITULO = 'Como cadastrar seu carro e suas crianças';

export const GUIA_PASSOS: readonly GuiaPasso[] = [
  {
    titulo: 'Abra o link',
    texto: 'Toque no link acima ou aponte a câmera do celular para o QR Code. Não é preciso ter login no sistema.',
  },
  {
    titulo: 'Identifique-se',
    texto: 'Escolha a sua equipe, escreva seu nome como está no cadastro e informe seu telefone (com ou sem DDD). Depois toque em "Acessar Formulário".',
  },
  {
    titulo: 'Apareceu "Aguardando Confirmação"?',
    texto: 'Seus dados ainda não foram confirmados pelo coordenador da sua equipe. Peça a confirmação a ele e depois abra o link novamente.',
  },
  {
    titulo: 'Cadastre seu carro ou moto (Recepção)',
    texto: 'Na aba "Recepção", escolha Carro ou Moto, preencha modelo, cor e placa e toque em "Salvar Dados".',
  },
  {
    titulo: 'Cadastre suas crianças (Recreação)',
    texto: 'Na aba "Recreação", toque em "Adicionar". Informe o nome completo e a data de nascimento da criança e, se houver, alergias ou cuidados especiais. O segundo responsável é opcional. Toque em "Adicionar Criança" e repita para cada filho.',
  },
];

export const GUIA_AVISO = 'Não vai de carro ou moto? Não precisa preencher a Recepção. Não tem filhos que ficarão na Recreação? Não precisa preencher a Recreação.';

export const GUIA_RODAPE = 'Em caso de dúvidas, procure o coordenador da sua equipe.';

export function buildGuiaFileName(encontroNome: string): string {
  const slug = encontroNome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `guia-recepcao-recreacao${slug ? `-${slug}` : ''}.pdf`;
}

export function buildGuiaWhatsAppMessage(encontroNome: string, link: string): string {
  return [
    `*${encontroNome}*: cadastro de carros e crianças`,
    '',
    'Quem vai de carro ou moto e quem tem filhos na Recreação deve se cadastrar pelo link abaixo. O passo a passo está no PDF.',
    '',
    link,
  ].join('\n');
}

const PAGE_WIDTH = 210;
const MARGIN = 18;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const PRIMARY: [number, number, number] = [37, 99, 235];
const TEXT: [number, number, number] = [30, 41, 59];
const MUTED: [number, number, number] = [100, 116, 139];

export async function gerarGuiaRecepcaoRecreacaoPdf({ encontroNome, link, qrCodeDataUrl }: GuiaRecepcaoRecreacaoInput): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  // Cabeçalho
  doc.setFillColor(...PRIMARY);
  doc.rect(0, 0, PAGE_WIDTH, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(GUIA_TITULO, MARGIN, 17);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.text(`${encontroNome} · Recepção e Recreação`, MARGIN, 26);

  // Link + QR Code
  let y = 44;
  const boxHeight = 52;
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(MARGIN, y, CONTENT_WIDTH, boxHeight, 3, 3, 'FD');

  const qrSize = 44;
  if (qrCodeDataUrl) {
    doc.addImage(qrCodeDataUrl, 'PNG', MARGIN + 4, y + 4, qrSize, qrSize, undefined, 'FAST');
  }
  const linkX = qrCodeDataUrl ? MARGIN + qrSize + 10 : MARGIN + 6;
  const linkWidth = PAGE_WIDTH - MARGIN - 6 - linkX;
  doc.setTextColor(...TEXT);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Acesse o formulário', linkX, y + 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(...MUTED);
  doc.text(doc.splitTextToSize('Toque no link ou aponte a câmera do celular para o QR Code.', linkWidth), linkX, y + 21);
  doc.setTextColor(...PRIMARY);
  doc.setFontSize(10);
  const linkLines: string[] = doc.splitTextToSize(link, linkWidth);
  doc.text(linkLines, linkX, y + 35);
  doc.link(linkX, y + 31, linkWidth, linkLines.length * 5, { url: link });

  // Passos
  y += boxHeight + 12;
  GUIA_PASSOS.forEach((passo, index) => {
    const circleX = MARGIN + 5;
    doc.setFillColor(...PRIMARY);
    doc.circle(circleX, y - 1.5, 5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(String(index + 1), circleX, y + 0.5, { align: 'center' });

    const textX = MARGIN + 14;
    const textWidth = PAGE_WIDTH - MARGIN - textX;
    doc.setTextColor(...TEXT);
    doc.setFontSize(13);
    doc.text(passo.titulo, textX, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11.5);
    const lines: string[] = doc.splitTextToSize(passo.texto, textWidth);
    doc.text(lines, textX, y + 6.5, { lineHeightFactor: 1.35 });
    y += 6.5 + lines.length * 5.4 + 8;
  });

  // Aviso
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  const avisoLines: string[] = doc.splitTextToSize(GUIA_AVISO, CONTENT_WIDTH - 12);
  const avisoHeight = avisoLines.length * 5.2 + 10;
  doc.setDrawColor(245, 158, 11);
  doc.setFillColor(255, 251, 235);
  doc.roundedRect(MARGIN, y, CONTENT_WIDTH, avisoHeight, 3, 3, 'FD');
  doc.setTextColor(120, 53, 15);
  doc.text(avisoLines, MARGIN + 6, y + 7.5, { lineHeightFactor: 1.35 });

  // Rodapé
  doc.setTextColor(...MUTED);
  doc.setFontSize(10.5);
  doc.text(GUIA_RODAPE, PAGE_WIDTH / 2, 284, { align: 'center' });

  return doc.output('blob');
}
