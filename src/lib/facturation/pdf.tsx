import React from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import PDFDocument from "pdfkit";
import { PDFDocument as PdfLib, StandardFonts, rgb } from "pdf-lib";
import { SwissQRBill } from "swissqrbill/pdf";
import { FactureDocument } from "@/components/pdf/facture";
import { donneesQr } from "@/lib/facturation/qr";
import type { DocumentFacture } from "@/lib/facturation/types";
import { NOM_MARQUE } from "@/lib/marque";

/** Dernière page : section paiement + récépissé (Swiss QR-bill, SIX). */
async function pageQr(facture: DocumentFacture): Promise<Buffer> {
  // La validation des données (IBAN, longueurs, montant) est faite par la
  // bibliothèque dans le constructeur : une donnée invalide lève une erreur.
  const facturePaiement = new SwissQRBill(donneesQr(facture), { language: "FR", scissors: true });
  const pdf = new PDFDocument({ size: "A4", autoFirstPage: true, info: { Title: `QR-facture ${facture.numero}` } });
  const morceaux: Buffer[] = [];
  pdf.on("data", (m: Buffer) => morceaux.push(m));
  const fin = new Promise<void>((resolve, reject) => {
    pdf.on("end", () => resolve());
    pdf.on("error", reject);
  });
  facturePaiement.attachTo(pdf);
  pdf.end();
  await fin;
  return Buffer.concat(morceaux);
}

const MM = 2.835;

/**
 * Facture complète : pages de la facture (react-pdf) puis page QR (PDFKit),
 * réunies par pdf-lib. Toutes les pages sont numérotées « Page X de Y », la
 * page QR comprise : react-pdf compte la page QR dans son total, et pdf-lib
 * numérote cette dernière à la même place que les pages suivantes.
 */
export async function genererPdfFacture(facture: DocumentFacture, logo: string | null): Promise<Buffer> {
  const avecQr = Boolean(facture.emetteur.iban) && !facture.sans_qr;
  const qr = avecQr ? await PdfLib.load(await pageQr(facture)) : null;
  const annexes = qr ? qr.getPageCount() : 0;
  const corps = await renderToBuffer(<FactureDocument facture={facture} logo={logo} pagesAnnexes={annexes} />);
  const assemble = await PdfLib.load(corps);
  if (qr) {
    const police = await assemble.embedFont(StandardFonts.Helvetica);
    const pages = await assemble.copyPages(qr, qr.getPageIndices());
    pages.forEach((page) => assemble.addPage(page));
    const total = assemble.getPageCount();
    pages.forEach((page, i) => {
      const texte = `Page ${total - pages.length + i + 1} de ${total}`;
      const { width, height } = page.getSize();
      // Même place que la pagination des pages suivantes : 44 pt du haut, marge droite 18 mm.
      page.drawText(texte, { x: width - 18 * MM - police.widthOfTextAtSize(texte, 9), y: height - 44 - 9, size: 9, font: police, color: rgb(0.067, 0.094, 0.153) });
    });
  }
  assemble.setTitle(facture.provisoire ? "Facture (brouillon)" : facture.duplicata ? `Duplicata facture ${facture.numero}` : `Facture ${facture.numero}`);
  assemble.setCreator(NOM_MARQUE);
  assemble.setProducer(NOM_MARQUE);
  return Buffer.from(await assemble.save());
}
