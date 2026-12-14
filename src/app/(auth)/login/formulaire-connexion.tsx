"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

import { createClient } from "@/lib/supabase/client";
import { logoutOfflineSession } from "@/lib/offline/logout";
import { unlockOfflineSessionAfterLogin } from "@/lib/offline/scope";
import { FormulaireCodeMfa } from "@/components/compte/formulaire-code-mfa";
import { NOM_MARQUE } from "@/lib/marque";
import { LogoMarque } from "@/components/ui/logo-marque";

export function FormulaireConnexion({ inscriptionOuverte }: { inscriptionOuverte: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  /** Facteur à confirmer quand le mot de passe ne suffit pas (APP-03). */
  const [facteurAConfirmer, setFacteurAConfirmer] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deconnexion") === "locale") {
      const timer = setTimeout(() => setError("La session locale a été effacée. La révocation distante n’a pas pu être confirmée."), 0);
      return () => clearTimeout(timer);
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();
    const { error: authError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (authError) {
      setError(authError.code === "user_banned"
        ? "Ce compte est désactivé. Contactez l'administrateur de votre entreprise."
        : "Email ou mot de passe incorrect.");
      setLoading(false);
      return;
    }

    try { unlockOfflineSessionAfterLogin(); } catch {
      setError("Autorisez le stockage local de ce site pour ouvrir une session isolée.");
      setLoading(false); return;
    }

    // Le mot de passe donne une session de niveau simple. Si un second facteur
    // est enregistré, Supabase annonce un niveau attendu supérieur : la session
    // existe, mais elle reste incomplète tant que le code n'est pas fourni.
    const { data: niveaux } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (niveaux && niveaux.currentLevel !== niveaux.nextLevel) {
      const { data: facteurs } = await supabase.auth.mfa.listFactors();
      const facteur = (facteurs?.all ?? []).find((f) => f.status === "verified");
      if (facteur) {
        setFacteurAConfirmer(facteur.id);
        setPassword("");
        setLoading(false);
        return;
      }
    }

    router.push("/dashboard");
    router.refresh();
  }

  async function abandonner() {
    const revoked = await logoutOfflineSession();
    window.location.replace(revoked ? "/login" : "/login?deconnexion=locale");
  }

  if (facteurAConfirmer) {
    return (
      <div className="bg-white rounded-xl border border-trait p-5 sm:p-8">
        <div className="text-center mb-6">
          <h1 className="text-xl font-bold text-marine">
            Vérification en deux étapes
          </h1>
          <p className="text-sm text-gray-500 mt-2 break-words">{email}</p>
        </div>
        <FormulaireCodeMfa
          factorId={facteurAConfirmer}
          onVerifie={() => {
            router.push("/dashboard");
            router.refresh();
          }}
          onAnnuler={abandonner}
        />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg border border-trait p-5 sm:p-8">
      <div className="mb-8 flex flex-col items-center text-center">
        <h1 className="sr-only">{NOM_MARQUE}</h1>
        <LogoMarque hauteur={56} />
        <p className="text-sm font-medium text-gray-600 mt-4">
          Santé et sécurité au travail sur les chantiers
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="email"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            Email
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            className="w-full rounded-lg border border-gray-300 px-4 py-3 min-h-touch focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            placeholder="votre@email.ch"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="password"
              className="block text-sm font-medium text-gray-700"
            >
              Mot de passe
            </label>
            <button
              type="button"
              onClick={() => { window.location.href = "/forgot-password"; }}
              className="inline-flex items-center min-h-touch px-1 text-sm font-semibold text-marine-clair hover:underline"
            >
              Mot de passe oublié ?
            </button>
          </div>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            className="w-full rounded-lg border border-gray-300 px-4 py-3 min-h-touch focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {error && (
          <p className="text-sm text-red-600 bg-red-50 rounded-lg p-3">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-4 min-h-touch bg-up text-nuit font-bold rounded-lg hover:bg-amber-400 disabled:opacity-50 text-lg"
        >
          {loading ? "Connexion..." : "Se connecter"}
        </button>
      </form>

      {/* Une entreprise s'inscrit (migration 072) ; ses contrôleurs reçoivent
          leur compte de son administrateur. */}
      <p className="text-center text-sm text-gray-500 mt-6">
        Pas encore de compte ? Demandez-le à l&apos;administrateur de votre entreprise.
      </p>
      {inscriptionOuverte && (
        <p className="text-center text-sm">
          <a href="/inscription" className="inline-flex items-center min-h-touch text-blue-600 hover:underline">Inscrire votre entreprise</a>
        </p>
      )}
    </div>
  );
}
