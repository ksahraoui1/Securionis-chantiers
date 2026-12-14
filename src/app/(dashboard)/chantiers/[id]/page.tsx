import { createClient } from "@/lib/supabase/server";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { DestinatairesSection } from "@/components/chantier/destinataire-list";
import { DocumentManager } from "@/components/chantier/document-manager";
import { TimelineVisites } from "@/components/chantier/timeline-visites";
import { VisiteCompare } from "@/components/visite/visite-compare";
import { ChantierTabs } from "@/components/chantier/chantier-tabs";
import { PlanComparaison } from "@/components/chantier/plan-comparaison";
import { EcartListWithActions } from "./ecart-list-actions";
import { ArchiveToggleButton } from "@/components/chantier/archive-toggle-button";
import { signerUrls } from "@/lib/utils/url-signee";

import { jourSuisse } from "@/lib/ecarts/cycle";

export default async function ChantierDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: chantierId } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: chantier } = await supabase
    .from("chantiers")
    .select("*")
    .eq("id", chantierId)
    .single();

  if (!chantier) {
    notFound();
  }

  // Charger les données dépendantes du chantier en parallèle
  const [
    { data: destinataires },
    { data: visites },
    { data: ecarts },
    { data: documents },
    { data: suivis, error: suiviError },
  ] = await Promise.all([
    supabase.from("destinataires").select("*").eq("chantier_id", chantierId).order("nom"),
    supabase.from("visites").select("*, profiles:inspecteur_id(nom)").eq("chantier_id", chantierId).order("date_visite", { ascending: false }),
    supabase.from("ecarts").select("*").eq("chantier_id", chantierId).order("created_at", { ascending: false }),
    supabase.from("documents").select("*").eq("chantier_id", chantierId).order("categorie").order("nom"),
    supabase.from("ecart_suivis").select("*, ecarts!inner(chantier_id)").eq("ecarts.chantier_id", chantierId),
  ]);

  // Count NC per visite + detect corrected visits for timeline
  const visiteIds = visites?.map((v) => v.id) ?? [];
  let ncCountByVisite: Record<string, number> = {};
  const ncReponsesByVisite: Record<string, string[]> = {};

  if (visiteIds.length > 0) {
    const { data: ncReponses } = await supabase
      .from("reponses")
      .select("id, visite_id")
      .in("visite_id", visiteIds)
      .eq("valeur", "non_conforme");

    if (ncReponses) {
      for (const r of ncReponses) {
        ncCountByVisite[r.visite_id] =
          (ncCountByVisite[r.visite_id] ?? 0) + 1;
        if (!ncReponsesByVisite[r.visite_id]) ncReponsesByVisite[r.visite_id] = [];
        ncReponsesByVisite[r.visite_id].push(r.id);
      }
    }
  }

  // Detect visits where ALL NC are corrected
  const ecartByReponseId = new Map(
    (ecarts ?? []).map((e) => [e.reponse_id, e])
  );

  function isVisiteAllCorrected(visiteId: string): boolean {
    const ncIds = ncReponsesByVisite[visiteId];
    if (!ncIds || ncIds.length === 0) return false;
    return ncIds.every((rId) => ecartByReponseId.get(rId)?.statut === "corrige");
  }

  // Un rapport déjà généré/envoyé après la dernière correction n'a pas besoin d'être régénéré
  function isRapportAJour(visiteId: string, visiteUpdatedAt: string): boolean {
    const ncIds = ncReponsesByVisite[visiteId] ?? [];
    const derniereCorrectionAt = ncIds.reduce((max, rId) => {
      const t = new Date(ecartByReponseId.get(rId)?.updated_at ?? 0).getTime();
      return t > max ? t : max;
    }, 0);
    return new Date(visiteUpdatedAt).getTime() >= derniereCorrectionAt;
  }

  const visitesForTimeline =
    visites?.map((v) => ({
      id: v.id,
      date_visite: v.date_visite,
      statut: v.statut,
      rapport_url: v.rapport_url,
      inspecteur_nom:
        (v.profiles as unknown as { nom: string } | null)?.nom ?? "Inconnu",
      nc_count: ncCountByVisite[v.id] ?? 0,
    })) ?? [];

  // Bucket privé (SEC-03) : les documents sont affichés dès le premier rendu,
  // avant tout rechargement client — il faut donc les signer ici aussi.
  const urlsDocs = await signerUrls(supabase, (documents ?? []).map((d) => d.fichier_url));
  const documentsSignes = (documents ?? []).map((d, i) => ({
    ...d,
    fichier_url: urlsDocs[i] ?? d.fichier_url,
  }));

  return (
    <div className="max-w-2xl mx-auto px-4 py-4 sm:py-6 space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-marine break-words">
              {chantier.nom || chantier.adresse}
            </h1>
            {chantier.archived ? (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-trait text-[13px] font-semibold text-gray-700">
                <span translate="no" className="material-symbols-outlined text-xs">inventory_2</span>
                Archivé
              </span>
            ) : (
              <span className="inline-flex items-center px-2 py-1 rounded-md border border-blue-200 bg-blue-50 text-[13px] font-semibold text-marine">
                Actif
              </span>
            )}
          </div>
          {chantier.nom && (
            <p className="text-sm text-gray-600 mt-0.5 break-words">{chantier.adresse}</p>
          )}
          <p className="text-sm text-gray-500 mt-1">
            {chantier.nature_travaux}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={`/api/export/xlsx?scope=chantier&chantierId=${chantierId}`}
            download
            className="bouton-secondaire px-3"
            title="Export Excel"
            aria-label="Export Excel"
          >
            <span translate="no" className="material-symbols-outlined text-lg">download</span>
          </a>
          <ArchiveToggleButton chantierId={chantierId} archived={chantier.archived} />
          <Link
            href={`/chantiers/${chantierId}/modifier`}
            className="bouton-secondaire"
          >
            Modifier
          </Link>
        </div>
      </div>

      {/* Info chantier */}
      <Card title="Informations">
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          {chantier.ref_communale && (
            <>
              <dt className="text-gray-500">Ref. communale</dt>
              <dd className="text-gray-900">{chantier.ref_communale}</dd>
            </>
          )}
          {chantier.numero_camac && (
            <>
              <dt className="text-gray-500">N. CAMAC</dt>
              <dd className="text-gray-900">{chantier.numero_camac}</dd>
            </>
          )}
          {chantier.numero_parcelle && (
            <>
              <dt className="text-gray-500">N. parcelle</dt>
              <dd className="text-gray-900">{chantier.numero_parcelle}</dd>
            </>
          )}
          {chantier.numero_eca && (
            <>
              <dt className="text-gray-500">N. ECA</dt>
              <dd className="text-gray-900">{chantier.numero_eca}</dd>
            </>
          )}
          {chantier.contact_nom && (
            <>
              <dt className="text-gray-500">Contact</dt>
              <dd className="text-gray-900">{chantier.contact_nom}</dd>
            </>
          )}
        </dl>
      </Card>

      {/* Onglets : Documents / Visites / Comparaison */}
      <Card>
        <ChantierTabs
          documents={
            <DocumentManager
              chantierId={chantierId}
              initialDocuments={documentsSignes}
            />
          }
          visites={
            <div className="space-y-6">
              <div>
                {!chantier.archived && (
                  <div className="flex items-center gap-2 flex-wrap justify-end mb-3">
                    <Link
                      href={`/chantiers/${chantierId}/visites/preparer`}
                      className="bouton-secondaire"
                    >
                      <span translate="no" className="material-symbols-outlined text-lg">checklist</span>
                      Préparer la visite
                    </Link>
                    <Link
                      href={`/chantiers/${chantierId}/visites/nouvelle`}
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 bg-up text-nuit font-bold rounded-lg hover:bg-amber-400 transition-colors text-sm w-full sm:w-auto"
                    >
                      <span translate="no" className="material-symbols-outlined text-lg">add</span>
                      Nouvelle visite
                    </Link>
                  </div>
                )}
                <TimelineVisites
                  visites={visitesForTimeline}
                  chantierId={chantierId}
                />
              </div>

              {visitesForTimeline.length >= 2 && (
                <VisiteCompare visites={visitesForTimeline} />
              )}
            </div>
          }
          comparaison={<PlanComparaison chantierId={chantierId} />}
        />
      </Card>

      {/* Destinataires */}
      <Card title="Destinataires">
        <DestinatairesSection
          chantierId={chantierId}
          initialDestinataires={destinataires ?? []}
        />
      </Card>

      {/* Bandeau : NC corrigées → régénérer rapport */}
      {visites
        ?.filter(
          (v) =>
            v.statut === "terminee" &&
            isVisiteAllCorrected(v.id) &&
            !isRapportAJour(v.id, v.updated_at)
        )
        .map((v) => (
        <div key={`corrected-${v.id}`} className="rounded-xl bg-green-50 border border-green-200 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span translate="no" className="material-symbols-outlined text-green-600 text-2xl mt-0.5">task_alt</span>
              <div>
                <p className="text-sm font-semibold text-green-800">
                  Toutes les NC de la visite du {new Date(v.date_visite).toLocaleDateString("fr-CH")} sont corrigées
                </p>
                <p className="text-xs text-green-700 mt-0.5">
                  Vous pouvez générer un rapport mis à jour et l&apos;envoyer par email.
                </p>
              </div>
            </div>
            <Link
              href={`/chantiers/${chantierId}/visites/${v.id}/rapport`}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 bg-up text-nuit font-bold rounded-lg hover:bg-amber-400 transition-colors text-sm shrink-0"
            >
              <span translate="no" className="material-symbols-outlined text-lg">picture_as_pdf</span>
              Générer le rapport
            </Link>
          </div>
        </div>
      ))}

      {/* Non-conformités */}
      <div>
        <h2 className="text-lg font-semibold text-marine mb-3">Non-conformités</h2>
        <EcartListWithActions suivis={suivis ?? []} suiviIndisponible={!!suiviError} aujourdHui={jourSuisse()} ecarts={ecarts ?? []} chantierId={chantierId} />
      </div>
    </div>
  );
}
