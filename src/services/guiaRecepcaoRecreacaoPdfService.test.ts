import { describe, expect, it } from 'vitest';
import {
  buildGuiaFileName,
  buildGuiaWhatsAppMessage,
  gerarGuiaRecepcaoRecreacaoPdf,
  GUIA_PASSOS,
} from './guiaRecepcaoRecreacaoPdfService';

const link = 'https://example.test/formulario?encontro=encontro-52';

describe('guiaRecepcaoRecreacaoPdfService', () => {
  it('gera nome de arquivo sem acentos nem caracteres especiais', () => {
    expect(buildGuiaFileName('52º EJC – Capelinha')).toBe('guia-recepcao-recreacao-52-ejc-capelinha.pdf');
    expect(buildGuiaFileName('')).toBe('guia-recepcao-recreacao.pdf');
  });

  it('monta a mensagem do WhatsApp com o nome do encontro e o link', () => {
    const message = buildGuiaWhatsAppMessage('52º EJC', link);
    expect(message).toContain('*52º EJC*');
    expect(message.trim().endsWith(link)).toBe(true);
  });

  it('descreve as etapas do fluxo público na ordem correta', () => {
    expect(GUIA_PASSOS.map((passo) => passo.titulo)).toEqual([
      'Abra o link',
      'Identifique-se',
      'Apareceu "Aguardando Confirmação"?',
      'Cadastre seu carro ou moto (Recepção)',
      'Cadastre suas crianças (Recreação)',
    ]);
  });

  it('gera um PDF de uma página com o link clicável', async () => {
    const blob = await gerarGuiaRecepcaoRecreacaoPdf({ encontroNome: '52º EJC', link });
    const content = await blob.text();

    expect(blob.type).toBe('application/pdf');
    expect(content.startsWith('%PDF')).toBe(true);
    expect(content).toContain('/Count 1');
    expect(content).toContain(`/URI (${link})`);
  });
});
