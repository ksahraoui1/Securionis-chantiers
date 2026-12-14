"use client";

import { logoutOfflineSession } from "@/lib/offline/logout";
import { NOM_MARQUE } from "@/lib/marque";

export function EcranCompteDesactive({ entreprise = false }: { entreprise?: boolean }) {
  async function seDeconnecter() {
    const revoked = await logoutOfflineSession().catch(() => false);
    window.location.replace(revoked ? "/login" : "/login?deconnexion=locale");
  }

  return (
    <div className="bg-white rounded-xl border border-trait p-5 sm:p-8 text-center">
      <h1 className="text-xl font-bold text-marine">{entreprise ? "Accès suspendu" : "Compte désactivé"}</h1>
      <p className="text-sm text-gray-600 mt-3">
        {entreprise
          ? `L'accès de votre entreprise à ${NOM_MARQUE} est suspendu. Vos données sont conservées.`
          : "L'administrateur de votre entreprise a désactivé ce compte. Contactez-le pour retrouver votre accès."}
      </p>
      <button
        type="button"
        onClick={seDeconnecter}
        className="mt-6 w-full py-3 min-h-touch bg-[#002855] text-white font-medium rounded-lg hover:bg-[#002855]/90"
      >
        Se déconnecter
      </button>
    </div>
  );
}
