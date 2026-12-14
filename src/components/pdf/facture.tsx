import React from "react";
import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import { formatDate, formatMontant, formatQuantite } from "@/lib/facturation/format";
import type { DocumentFacture } from "@/lib/facturation/types";
import { NOM_MARQUE } from "@/lib/marque";

// Mise en page A4 en points (1 mm = 2,835 pt). La fenêtre d'adresse est placée
// pour une enveloppe C5/6 à fenêtre droite (fenêtre à ~20 mm du bord droit,
// ~50 mm du haut) : bloc à 118 mm du bord gauche, 52 mm du haut.
const MM = 2.835;
const MARGE_G = 20 * MM;
const MARGE_D = 18 * MM;
const HAUT_SUITE = 100; // réserve en tête des pages 2+ : titre + en-tête du tableau
const BAS = 58;
const FENETRE_X = 118 * MM;
const FENETRE_Y = 52 * MM;
const DEBUT_CORPS_P1 = 100 * MM;

const GRIS = "#4b5563";
const TRAIT = "#9ca3af";

const COL = { pos: "7%", desc: "51%", qte: "14%", prix: "14%", net: "14%" } as const;

function formatIban(iban: string): string {
  return iban.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
}

function EnTeteTableau() {
  const style = { fontFamily: "Helvetica-Bold", fontSize: 9 } as const;
  return (
    <View style={{ flexDirection: "row", borderBottom: `1 solid ${TRAIT}`, paddingBottom: 4, marginBottom: 2 }}>
      <Text style={{ ...style, width: COL.pos }}>pos.</Text>
      <Text style={{ ...style, width: COL.desc }}>description</Text>
      <Text style={{ ...style, width: COL.qte, textAlign: "right" }}>quantité</Text>
      <Text style={{ ...style, width: COL.prix, textAlign: "right" }}>prix de la pièce</Text>
      <Text style={{ ...style, width: COL.net, textAlign: "right" }}>prix net CHF</Text>
    </View>
  );
}

/** Numérotation de toutes les pages, page QR comprise (`pagesAnnexes`). */
function pagination(pageNumber: number, totalPages: number, pagesAnnexes: number): string {
  return `Page ${pageNumber} de ${totalPages + pagesAnnexes}`;
}

export function FactureDocument({ facture, logo, pagesAnnexes = 0 }: { facture: DocumentFacture; logo: string | null; pagesAnnexes?: number }) {
  const e = facture.emetteur;
  const c = facture.client;
  const titre = facture.provisoire ? "facture BROUILLON" : facture.duplicata ? `facture ${facture.numero} — duplicata` : `facture ${facture.numero}`;
  const ligneExpediteur = [e.emetteur_nom, e.rue, [e.npa, e.localite].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const libelleTotal = e.assujetti_tva ? "montant de la facture" : "montant de la facture défiscalisé";

  return (
    <Document title={titre} author={e.emetteur_nom} creator={NOM_MARQUE}>
      <Page size="A4" style={{ fontFamily: "Helvetica", fontSize: 9.5, color: "#111827", paddingTop: HAUT_SUITE, paddingBottom: BAS, paddingLeft: MARGE_G, paddingRight: MARGE_D }}>
        {facture.provisoire && (
          <Text fixed style={{ position: "absolute", top: 380, left: 70, fontSize: 90, color: "#ef4444", opacity: 0.12, transform: "rotate(-35deg)" }}>BROUILLON</Text>
        )}
        {facture.duplicata && (
          <Text fixed style={{ position: "absolute", top: 380, left: 70, fontSize: 90, color: "#111827", opacity: 0.08, transform: "rotate(-35deg)" }}>DUPLICATA</Text>
        )}

        {/* En-tête répété sur les pages suivantes */}
        <View fixed style={{ position: "absolute", top: 40, left: MARGE_G, right: MARGE_D }}
          render={({ pageNumber }) => pageNumber === 1 ? null : (
            <View>
              <View style={{ marginBottom: 22 }}>
                <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 14 }}>{titre}</Text>
              </View>
              <EnTeteTableau />
            </View>
          )} />
        {/* Seul un Text reçoit totalPages : la pagination des pages suivantes est à part. */}
        <Text fixed style={{ position: "absolute", top: 44, right: MARGE_D, fontSize: 9 }}
          render={({ pageNumber, totalPages }) => pageNumber === 1 ? "" : pagination(pageNumber, totalPages, pagesAnnexes)} />

        {/* En-tête de la première page (positions absolues, page 1 seulement) */}
        <View style={{ position: "absolute", top: 34, left: MARGE_G, width: 95 * MM }}>
          {logo ? (
            // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf ne prend pas d'attribut alt
            <Image src={logo} style={{ height: 42, objectFit: "contain", objectPosition: "left", marginBottom: 4 }} />
          ) : (
            <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 20, marginBottom: 4 }}>{e.emetteur_nom}</Text>
          )}
          {e.sous_titre ? <Text style={{ fontSize: 7.5, color: GRIS, marginBottom: 10 }}>{e.sous_titre}</Text> : null}
          <Text style={{ fontSize: 9 }}>{e.emetteur_nom}</Text>
          <Text style={{ fontSize: 9 }}>{e.rue}</Text>
          <Text style={{ fontSize: 9 }}>{[e.npa, e.localite].filter(Boolean).join(" ")}</Text>
        </View>

        <View style={{ position: "absolute", top: FENETRE_Y, left: FENETRE_X, width: 75 * MM }}>
          <Text style={{ fontSize: 6.5, textDecoration: "underline", marginBottom: 6 }}>{ligneExpediteur}</Text>
          <Text style={{ fontSize: 10 }}>{c.nom}</Text>
          {c.case_postale ? <Text style={{ fontSize: 10 }}>{c.case_postale}</Text> : null}
          {c.rue ? <Text style={{ fontSize: 10 }}>{c.rue}</Text> : null}
          <Text style={{ fontSize: 10 }}>{[c.npa, c.localite].filter(Boolean).join(" ")}</Text>
          {c.pays ? <Text style={{ fontSize: 10 }}>{c.pays}</Text> : null}
        </View>

        {/* Corps */}
        <View style={{ height: DEBUT_CORPS_P1 - HAUT_SUITE }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 8 }}>
          <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 14 }}>{titre}</Text>
          <Text style={{ fontSize: 9 }} render={({ pageNumber, totalPages }) => pagination(pageNumber, totalPages, pagesAnnexes)} />
        </View>
        <View style={{ flexDirection: "row", marginBottom: facture.duplicata ? 6 : 20 }}>
          <Text style={{ width: 40, fontSize: 9 }}>date:</Text>
          <Text style={{ fontSize: 9 }}>{formatDate(facture.date_facture)}</Text>
        </View>
        {facture.duplicata && (
          <View style={{ marginBottom: 14 }}>
            <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 9 }}>DUPLICATA — établi le {formatDate(facture.duplicata.imprime_le)}</Text>
            {facture.duplicata.mention ? <Text style={{ fontSize: 8, color: GRIS }}>{facture.duplicata.mention}</Text> : null}
          </View>
        )}
        <Text style={{ marginBottom: 8 }}>Bonjour,</Text>
        <Text style={{ marginBottom: 14 }}>Merci pour votre confiance. Veuillez trouver votre facture ci-dessous:</Text>

        <EnTeteTableau />
        {facture.lignes.map((ligne, index) => (
          <View key={index} wrap={false} style={{ flexDirection: "row", paddingVertical: 5, borderBottom: `0.5 solid ${TRAIT}` }}>
            <Text style={{ width: COL.pos }}>{index + 1}</Text>
            <View style={{ width: COL.desc, paddingRight: 8 }}>
              {ligne.ligne_dates ? <Text>{ligne.ligne_dates}</Text> : null}
              <Text>{ligne.description}</Text>
            </View>
            <Text style={{ width: COL.qte, textAlign: "right" }}>{formatQuantite(ligne.quantite, ligne.unite)}</Text>
            <Text style={{ width: COL.prix, textAlign: "right" }}>{formatMontant(ligne.prix_unitaire)}</Text>
            <Text style={{ width: COL.net, textAlign: "right" }}>{formatMontant(ligne.montant)}</Text>
          </View>
        ))}

        <View wrap={false}>
          <View style={{ flexDirection: "row", marginTop: 8, paddingTop: 5, paddingBottom: 4, borderTop: "1 solid #111827", borderBottom: "1 solid #111827" }}>
            <Text style={{ fontFamily: "Helvetica-Bold", width: "86%" }}>{libelleTotal}</Text>
            <Text style={{ fontFamily: "Helvetica-Bold", width: "14%", textAlign: "right" }}>{formatMontant(facture.montant_total)}</Text>
          </View>
          <View style={{ borderBottom: "1 solid #111827", marginTop: 1.5 }} />
          <Text style={{ marginTop: 22 }}>Vous avez des questions? N&apos;hésitez pas à nous contacter!</Text>
          <Text style={{ marginTop: 14 }}>Cordialement,</Text>
          <Text style={{ marginTop: 4 }}>{e.signataire}</Text>
        </View>

        {/* Pied de page, toutes les pages */}
        <View fixed style={{ position: "absolute", bottom: 22, left: MARGE_G, right: MARGE_D, borderTop: `0.5 solid ${TRAIT}`, paddingTop: 5 }}>
          <Text style={{ fontSize: 6.5, color: GRIS }}>
            {[`${e.emetteur_nom} ${e.rue}, ${e.npa} ${e.localite}`, e.email && `E-mail: ${e.email}`, e.telephone && `Téléphone: ${e.telephone}`, e.banque && `Banque: ${e.banque}`].filter(Boolean).join("   ")}
          </Text>
          <Text style={{ fontSize: 6.5, color: GRIS }}>
            {[e.titulaire_compte && `Titulaire du compte: ${e.titulaire_compte}`, e.bic && `BIC: ${e.bic}`, e.iban && `IBAN: ${formatIban(e.iban)}`, e.mobile && `Mobile: ${e.mobile}`].filter(Boolean).join("   ")}
          </Text>
        </View>
      </Page>
    </Document>
  );
}
