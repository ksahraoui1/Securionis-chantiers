import React from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import PDFDocument from "pdfkit";
import { PDFDocument as PdfLib } from "pdf-lib";
import { SwissQRBill } from "swissqrbill/pdf";
import { FactureDocument } from "@/components/pdf/facture";
import { donneesQr } from "@/lib/facturation/qr";
import type { DocumentFacture } from "@/lib/facturation/types";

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

/**
 * Facture complète : pages de la facture (react-pdf) puis page QR (PDFKit),
 * réunies par pdf-lib. « Page X de Y » ne compte que les pages de la facture,
 * comme sur les modèles.
 */
export async function genererPdfFacture(facture: DocumentFacture, logo: string | null): Promise<Buffer> {
  const corps = await renderToBuffer(<FactureDocument facture={facture} logo={logo} />);
  const assemble = await PdfLib.load(corps);
  if (facture.emetteur.iban && !facture.sans_qr) {
    const qr = await PdfLib.load(await pageQr(facture));
    const pages = await assemble.copyPages(qr, qr.getPageIndices());
    pages.forEach((page) => assemble.addPage(page));
  }
  assemble.setTitle(facture.provisoire ? "Facture (brouillon)" : facture.duplicata ? `Duplicata facture ${facture.numero}` : `Facture ${facture.numero}`);
  assemble.setCreator("Securionis Chantiers");
  assemble.setProducer("Securionis Chantiers");
  return Buffer.from(await assemble.save());
}
