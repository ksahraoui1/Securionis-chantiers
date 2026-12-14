import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { EcartStatusBadge } from "@/components/ecart/ecart-status-badge";
import { SigneEtat, type Etat } from "@/components/ui/signe-etat";
import { NcThemeChart } from "./nc-theme-chart";

export default async function DashboardPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // --- Chantiers de l'inspecteur (RLS filtre automatiquement) ---
  const { data: chantiers } = await supabase
    .from("chantiers")
    .select("id, nom, adresse, nature_travaux, updated_at")
    .eq("archived", false)
    .order("updated_at", { ascending: false });

  const chantierIds = chantiers?.map((c) => c.id) ?? [];
  const chantierFilter = chantierIds.length > 0 ? chantierIds : [""];

  // --- Visites + NC en parallèle (dépendent seulement de chantierIds) ---
  const [{ data: allVisites }, { data: allEcarts }] = await Promise.all([
    supabase
      .from("visites")
      .select("id, chantier_id, date_visite, statut")
      .in("chantier_id", chantierFilter),
    supabase
      .from("ecarts")
      .select("id, chantier_id, statut, delai, created_at, reponse_id")
      .in("chantier_id", chantierFilter),
  ]);

  const visiteIds = allVisites?.map((v) => v.id) ?? [];
  const ecartReponseIds = allEcarts?.map((e) => e.reponse_id).filter(Boolean) ?? [];

  // --- Réponses + réponses NC en parallèle ---
  const [{ data: allReponses }, { data: ncReponses }] = await Promise.all([
    supabase
      .from("reponses")
      .select("id, valeur, visite_id")
      .in("visite_id", visiteIds.length > 0 ? visiteIds : [""]),
    ecartReponseIds.length > 0
      ? supabase.from("reponses").select("id, point_controle_id").in("id", ecartReponseIds)
      : Promise.resolve({ data: [] as { id: string; point_controle_id: string }[] }),
  ]);

  const ncPointIds = [...new Set(ncReponses?.map((r) => r.point_controle_id) ?? [])];
  const { data: ncPoints } = ncPointIds.length > 0
    ? await supabase
        .from("points_controle")
        .select("id, theme_id, themes(libelle, categories(libelle))")
        .in("id", ncPointIds)
    : { data: [] };

  // Build map: reponse_id → theme info
  const pointThemeMap = new Map(
    (ncPoints ?? []).map((p) => [
      p.id,
      {
        theme: (p.themes as unknown as { libelle: string; categories: { libelle: string } })?.libelle ?? "Sans thème",
        categorie: (p.themes as unknown as { libelle: string; categories: { libelle: string } })?.categories?.libelle ?? "",
      },
    ])
  );
  const reponsePointMap = new Map(
    (ncReponses ?? []).map((r) => [r.id, r.point_controle_id])
  );

  // Aggregate NC by theme
  const ncByTheme: Record<string, { ouvertes: number; corrigees: number; categorie: string }> = {};
  for (const ecart of allEcarts ?? []) {
    const pointId = reponsePointMap.get(ecart.reponse_id);
    const themeInfo = pointId ? pointThemeMap.get(pointId) : null;
    const themeName = themeInfo?.theme ?? "Sans thème";
    if (!ncByTheme[themeName]) {
      ncByTheme[themeName] = { ouvertes: 0, corrigees: 0, categorie: themeInfo?.categorie ?? "" };
    }
    if (ecart.statut === "corrige") {
      ncByTheme[themeName].corrigees++;
    } else {
      ncByTheme[themeName].ouvertes++;
    }
  }

  // Sort by total NC descending, take top 10
  const ncParTheme = Object.entries(ncByTheme)
    .map(([theme, data]) => ({ theme, categorie: data.categorie, ouvertes: data.ouvertes, corrigees: data.corrigees }))
    .sort((a, b) => (b.ouvertes + b.corrigees) - (a.ouvertes + a.corrigees))
    .slice(0, 10);

  // ===== INDICATEURS =====

  // 1. Chantiers actifs = ceux avec au moins 1 visite non terminée ou activité récente
  const chantiersActifs = chantiers?.length ?? 0;

  // 2. NC ouvertes (non corrigées)
  const ncOuvertes =
    allEcarts?.filter((e) => e.statut !== "corrige").length ?? 0;

  // 3. Visites ce mois
  const now = new Date();
  const debutMois = new Date(now.getFullYear(), now.getMonth(), 1)
    .toISOString()
    .slice(0, 10);
  const visitesCeMoisList =
    allVisites?.filter((v) => v.date_visite >= debutMois) ?? [];
  const visitesCeMois = visitesCeMoisList.length;

  // Map chantier_id -> chantier info for visites du mois
  const chantierMap = new Map(
    chantiers?.map((c) => [c.id, c]) ?? []
  );

  // 4. Taux de conformité sur les 3 derniers mois
  const debut3Mois = new Date(now.getFullYear(), now.getMonth() - 3, 1)
    .toISOString()
    .slice(0, 10);
  const visites3MoisIds = new Set(
    allVisites
      ?.filter((v) => v.date_visite >= debut3Mois)
      .map((v) => v.id) ?? []
  );
  const reponses3Mois =
    allReponses?.filter((r) => visites3MoisIds.has(r.visite_id)) ?? [];
  const totalReponses = reponses3Mois.length;
  const conformes = reponses3Mois.filter(
    (r) => r.valeur === "conforme"
  ).length;
  const tauxConformite =
    totalReponses > 0 ? Math.round((conformes / totalReponses) * 100) : null;

  // 5. Chantiers avec NC urgentes (ouvertes avec délai dépassé ou sans délai)
  const ncParChantier: Record<
    string,
    { ouvertes: number; urgentes: number }
  > = {};
  const todayStr = now.toISOString().slice(0, 10);

  for (const e of allEcarts ?? []) {
    if (e.statut === "corrige") continue;
    if (!ncParChantier[e.chantier_id]) {
      ncParChantier[e.chantier_id] = { ouvertes: 0, urgentes: 0 };
    }
    ncParChantier[e.chantier_id].ouvertes++;
    // Urgente si délai dépassé
    if (e.delai && e.delai < todayStr) {
      ncParChantier[e.chantier_id].urgentes++;
    }
  }

  const chantiersUrgents = chantiers
    ?.filter((c) => ncParChantier[c.id]?.urgentes > 0)
    .map((c) => ({
      ...c,
      ncOuvertes: ncParChantier[c.id].ouvertes,
      ncUrgentes: ncParChantier[c.id].urgentes,
    }))
    .sort((a, b) => b.ncUrgentes - a.ncUrgentes) ?? [];

  // Chantiers avec NC ouvertes (mais pas forcément urgentes)
  const chantiersAvecNc = chantiers
    ?.filter(
      (c) =>
        ncParChantier[c.id]?.ouvertes > 0 &&
        !chantiersUrgents.find((u) => u.id === c.id)
    )
    .map((c) => ({
      ...c,
      ncOuvertes: ncParChantier[c.id].ouvertes,
      ncUrgentes: 0,
    }))
    .sort((a, b) => b.ncOuvertes - a.ncOuvertes) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl sm:text-2xl font-bold text-marine">Tableau de bord</h1>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Link
            href="/chantiers/archives"
            className="bouton-secondaire"
          >
            <span translate="no" className="material-symbols-outlined text-lg">inventory_2</span>
            Archives
          </Link>
          <a
            href="/api/export/xlsx?scope=all"
            download
            className="bouton-secondaire flex-1 sm:flex-initial"
          >
            <span translate="no" className="material-symbols-outlined text-lg">download</span>
            Export Excel
          </a>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KpiCard
          label="Chantiers actifs"
          value={chantiersActifs}
          href="/chantiers"
          icon="domain"
          color="blue"
        />
        <KpiCard
          label="NC ouvertes"
          value={ncOuvertes}
          href="/chantiers"
          icon="warning"
          color={ncOuvertes > 0 ? "red" : "green"}
        />
        <KpiCard
          label="Visites ce mois"
          value={visitesCeMois}
          href="#visites-mois"
          icon="checklist"
          color="indigo"
        />
        <KpiCard
          label="Taux de conformité"
          value={tauxConformite !== null ? `${tauxConformite}%` : "—"}
          subtitle="3 derniers mois"
          href="/chantiers"
          icon="verified"
          color={
            tauxConformite === null
              ? "gray"
              : tauxConformite >= 80
                ? "green"
                : tauxConformite >= 60
                  ? "amber"
                  : "red"
          }
        />
      </div>

      {/* Visites ce mois + NC en attente (2 colonnes) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Visites ce mois */}
        <Card title={`Visites ce mois (${visitesCeMois})`}>
          <div id="visites-mois">
            {visitesCeMoisList.length === 0 ? (
              <p className="text-gray-500 text-sm py-4 text-center">
                Aucune visite ce mois
              </p>
            ) : (
              <div className="divide-y divide-gray-100">
                {(() => {
                  // Group visits by chantier
                  const visitesParChantier: Record<string, typeof visitesCeMoisList> = {};
                  for (const v of visitesCeMoisList) {
                    if (!visitesParChantier[v.chantier_id]) {
                      visitesParChantier[v.chantier_id] = [];
                    }
                    visitesParChantier[v.chantier_id].push(v);
                  }

                  return Object.entries(visitesParChantier).map(([chantier_id, visites]) => {
                    const chantier = chantierMap.get(chantier_id);
                    const visitesSortees = visites.sort((a, b) => b.date_visite.localeCompare(a.date_visite));

                    return (
                      <div key={chantier_id} className="py-3 px-2 hover:bg-gray-50 rounded-lg">
                        <p className="font-medium text-gray-900 mb-2">
                          {chantier?.nom ?? chantier?.adresse ?? "Chantier"}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {visitesSortees.map((v) => {
                            const href = v.statut === "terminee"
                              ? `/chantiers/${chantier_id}/visites/${v.id}/rapport`
                              : `/chantiers/${chantier_id}/visites/${v.id}`;
                            const dateStr = new Date(v.date_visite).toLocaleDateString("fr-CH", {
                              day: "numeric",
                              month: "short",
                            });

                            return (
                              <Link
                                key={v.id}
                                href={href}
                                title={v.statut === "terminee" ? "Rapport de la visite" : "Visite à poursuivre"}
                                className={`inline-flex items-center gap-1.5 min-h-touch px-3 rounded-lg border text-[13px] font-semibold tabular-nums transition-colors ${
                                  v.statut === "terminee"
                                    ? "border-trait bg-white text-marine hover:bg-blue-50"
                                    : "border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100"
                                }`}
                              >
                                {v.statut !== "terminee" && <SigneEtat etat="remarques" taille={12} />}
                                {dateStr}
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )}
          </div>
        </Card>

        {/* NC en attente */}
        <Card title="NC en attente">
          {chantiersUrgents.length === 0 && chantiersAvecNc.length === 0 ? (
            <p className="text-gray-500 text-sm py-4 text-center">
              Aucune non-conformité en attente
            </p>
          ) : (
            <div className="divide-y divide-gray-100">
              {chantiersUrgents.map((c) => (
                <ChantierNcRow
                  key={c.id}
                  id={c.id}
                  nom={c.nom}
                  adresse={c.adresse}
                  ncOuvertes={c.ncOuvertes}
                  ncUrgentes={c.ncUrgentes}
                />
              ))}
              {chantiersAvecNc.map((c) => (
                <ChantierNcRow
                  key={c.id}
                  id={c.id}
                  nom={c.nom}
                  adresse={c.adresse}
                  ncOuvertes={c.ncOuvertes}
                  ncUrgentes={0}
                />
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* NC par thème */}
      <Card title="Non-conformités par thème">
        {ncParTheme.length > 0 ? (
          <NcThemeChart data={ncParTheme} />
        ) : (
          <p className="text-gray-500 text-sm py-8 text-center">
            Aucune non-conformité enregistrée
          </p>
        )}
      </Card>
    </div>
  );
}

// --- Sub-components ---

function KpiCard({
  label,
  value,
  subtitle,
  href,
  icon,
  color,
}: {
  label: string;
  value: number | string;
  subtitle?: string;
  href?: string;
  icon?: string;
  color: string;
}) {
  // Tuile blanche : seule la valeur parle. Un état (bon, à surveiller,
  // mauvais) se dit par son panneau, jamais par une teinte de fond.
  const signe: Etat | null =
    color === "green" ? "conforme" : color === "red" ? "non_conforme" : color === "amber" ? "remarques" : null;

  const content = (
    <div className={`h-full rounded-lg border border-trait bg-white p-4 ${href ? "hover:border-marine transition-colors" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-gray-600">{label}</p>
        {signe ? (
          <SigneEtat etat={signe} taille={22} />
        ) : icon ? (
          <span translate="no" className="material-symbols-outlined text-[22px] text-marine">{icon}</span>
        ) : null}
      </div>
      <p className="mt-1 text-[32px] font-extrabold leading-tight text-marine tabular-nums">{value}</p>
      {subtitle && <p className="text-[13px] text-gray-600">{subtitle}</p>}
      {href && (
        <p className="mt-2 flex items-center gap-1 text-[13px] font-semibold text-marine-clair">
          Voir le détail
          <span translate="no" className="material-symbols-outlined text-base">arrow_forward</span>
        </p>
      )}
    </div>
  );

  if (href) {
    return <Link href={href} className="block h-full">{content}</Link>;
  }

  return content;
}

function ChantierNcRow({
  id,
  nom,
  adresse,
  ncOuvertes,
  ncUrgentes,
}: {
  id: string;
  nom: string | null;
  adresse: string;
  ncOuvertes: number;
  ncUrgentes: number;
}) {
  return (
    <Link
      href={`/chantiers/${id}`}
      className="flex items-center justify-between py-3 px-2 hover:bg-gray-50 rounded-lg min-h-touch"
    >
      <div className="min-w-0 flex-1">
        <p className="font-medium text-gray-900 truncate">
          {nom ?? adresse}
        </p>
        {nom && (
          <p className="text-sm text-gray-500 truncate">{adresse}</p>
        )}
      </div>
      <div className="flex items-center gap-2 ml-4 shrink-0">
        {ncUrgentes > 0 && (
          <span className="inline-flex items-center px-2 py-1 rounded-md border border-red-600 bg-white text-[13px] font-bold text-red-800">
            {ncUrgentes} urgente{ncUrgentes > 1 ? "s" : ""}
          </span>
        )}
        <EcartStatusBadge statut="ouvert" />
        <span className="text-sm font-medium text-gray-600">
          {ncOuvertes}
        </span>
      </div>
    </Link>
  );
}
