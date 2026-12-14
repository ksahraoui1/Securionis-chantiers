import { OfflineProvider } from "@/components/ui/offline-provider";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DashboardNav } from "./nav";
import { OfflineBanner } from "@/components/ui/offline-banner";
import { LienConfidentialite } from "@/components/confidentialite/lien-confidentialite";
import { signerUrl } from "@/lib/utils/url-signee";
import { NOM_MARQUE, SIGNATURE_MARQUE } from "@/lib/marque";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Même règle que les API et la RLS ; une erreur ne donne aucun accès.
  const { data: mfaValide, error: erreurMfa } = await supabase.rpc("session_mfa_valide");
  if (erreurMfa || typeof mfaValide !== "boolean") {
    throw new Error("Vérification de sécurité indisponible. Réessayez plus tard.");
  }
  if (!mfaValide) redirect("/verification");

  const { data: profile } = await supabase
    .from("profiles")
    .select("nom, role, entreprise_id")
    .eq("id", user.id)
    .single();

  if (!profile) throw new Error("Profil indisponible. Réessayez plus tard.");

  // Un compte administrateur ouvre tous les chantiers, toutes les visites, la
  // gestion des utilisateurs et le référentiel : son mot de passe ne devrait
  // pas être la seule protection. Invitation, jamais blocage — verrouiller
  // l'accès tant que le facteur n'est pas posé enfermerait dehors.
  let inviterAuSecondFacteur = false;
  if (profile?.role === "administrateur") {
    const { data: facteurs } = await supabase.auth.mfa.listFactors();
    inviterAuSecondFacteur = !(facteurs?.all ?? []).some(
      (f) => f.status === "verified",
    );
  }

  // Load entreprise if user has one
  let entrepriseNom: string | null = null;
  let entrepriseLogoUrl: string | null = null;

  if (profile?.entreprise_id) {
    const { data: entreprise } = await supabase
      .from("entreprises")
      .select("nom, logo_url")
      .eq("id", profile.entreprise_id)
      .single();
    if (entreprise) {
      entrepriseNom = entreprise.nom;
      entrepriseLogoUrl = entreprise.logo_url;
    }
  }

  // Entreprise sur le départ : lecture seule, refusée par la base (075).
  const { data: depart } = await supabase.rpc("etat_depart");

  // Le bucket est privé (SEC-03) : le logo se sert par URL signée.
  const logoSigne = await signerUrl(supabase, entrepriseLogoUrl);

  return (
    <OfflineProvider key={`${user.id}:${profile.entreprise_id ?? "sans-entreprise"}`} userId={user.id} entrepriseId={profile.entreprise_id}>
    <div className="min-h-screen bg-white flex flex-col">
      <DashboardNav
        userName={profile?.nom ?? user.email ?? ""}
        userRole={profile?.role ?? "inspecteur"}
        entrepriseNom={entrepriseNom}
        entrepriseLogoUrl={logoSigne}
      />
      <OfflineBanner />
      {depart && (
        <div role="status" className="bg-red-50 border-b border-red-200">
          <p className="max-w-6xl mx-auto px-4 py-3 text-sm text-red-900">
            Votre entreprise a annoncé son départ : les données sont en lecture seule et pourront être supprimées à partir du{" "}
            {new Date(depart.destruction_le).toLocaleDateString("fr-CH", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Zurich" })}.
            {profile.role === "administrateur" && <>{" "}<Link href="/admin/depart" className="underline font-medium">Télécharger ou annuler</Link></>}
          </p>
        </div>
      )}
      {inviterAuSecondFacteur && (
        <div className="bg-amber-50 border-b border-amber-200">
          <div className="max-w-6xl mx-auto px-4 py-3 flex items-start sm:items-center gap-3 flex-wrap">
            <span
              translate="no"
              className="material-symbols-outlined text-amber-700 text-lg"
            >
              shield_question
            </span>
            <p className="text-sm text-amber-900 flex-1 min-w-[16rem]">
              Votre compte administrateur ouvre l&apos;ensemble des chantiers et la
              gestion des utilisateurs, et n&apos;est protégé que par son mot de passe.
            </p>
            <Link
              href="/compte/securite"
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-touch rounded-lg bg-marine text-white text-sm font-semibold hover:bg-blue-700 whitespace-nowrap"
            >
              Activer le second facteur
            </Link>
          </div>
        </div>
      )}
      <main className="w-full max-w-6xl mx-auto px-4 py-6 flex-1">{children}</main>
      <footer className="bg-white border-t border-trait mt-8">
        <div className="max-w-6xl mx-auto px-4 py-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600">
          <span><span className="font-bold text-marine">{NOM_MARQUE}</span> · {SIGNATURE_MARQUE}</span>
          <span className="ml-auto flex items-center gap-x-4 gap-y-2 flex-wrap">&copy;2026 · <a href="/compte/saisies" className="inline-flex items-center min-h-touch underline">Saisies conservées</a><LienConfidentialite /></span>
        </div>
      </footer>
    </div>
    </OfflineProvider>
  );
}
