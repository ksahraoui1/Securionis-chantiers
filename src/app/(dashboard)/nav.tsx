"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useOfflineScope } from "@/components/ui/offline-provider";
import { Modal } from "@/components/ui/modal";
import { flushOfflineWrites, getPendingCount } from "@/lib/offline/db";
import { logoutOfflineSession } from "@/lib/offline/logout";
import { BoutonRetour } from "./bouton-retour";
import { LogoMarque } from "@/components/ui/logo-marque";

interface DashboardNavProps {
  userName: string;
  userRole: string;
  entrepriseNom?: string | null;
  entrepriseLogoUrl?: string | null;
}

export function DashboardNav({
  userName,
  userRole,
  entrepriseNom,
  entrepriseLogoUrl,
}: DashboardNavProps) {
  const pathname = usePathname();
  const scope = useOfflineScope();
  const [logoutPending, setLogoutPending] = useState<number | null>(null);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  async function finishLogout() {
    setLogoutBusy(true);
    const revoked = await logoutOfflineSession(scope).catch(() => false);
    window.location.replace(revoked ? "/login" : "/login?deconnexion=locale");
  }
  async function handleLogout() {
    if (logoutBusy) return;
    setLogoutError(false);
    try {
      await flushOfflineWrites(scope);
      const pending = await getPendingCount(scope);
      if (pending > 0) { setLogoutPending(pending); return; }
    } catch { setLogoutError(true); setLogoutPending(0); return; }
    await finishLogout();
  }

  const links = [
    { href: "/dashboard", label: "Tableau de bord", icon: "dashboard" },
    { href: "/chantiers", label: "Chantiers", icon: "foundation" },
    ...(userRole === "administrateur"
      ? [
          { href: "/admin/points-controle", label: "Points de contrôle", icon: "checklist" },
          { href: "/admin/documents", label: "Documents", icon: "library_books" },
          { href: "/admin/utilisateurs", label: "Utilisateurs", icon: "group" },
          { href: "/admin/entreprise", label: "Entreprise", icon: "business" },
        ]
      : []),
  ];

  /**
   * La barre horizontale est affichée dès 768 px pour **tous** les rôles.
   *
   * Elle était auparavant repoussée à 1280 px pour l'administrateur, faute de
   * place pour ses 6 libellés (mesuré : 638 px de liens, 1030 px au total avec
   * le logo et la zone utilisateur). En tablette, tout le menu passait donc
   * sous le bouton burger et il fallait l'ouvrir à chaque page.
   *
   * Ce sont désormais les **libellés** qui cèdent, pas la barre : entre 768 et
   * 1280 px les liens d'un rôle chargé se réduisent à leur icône, ce qui ramène
   * les 638 px à environ 265 px. Le menu déroulant ne subsiste qu'en dessous de
   * 768 px, où aucune barre horizontale ne tient.
   */
  const barreChargee = links.length > 3;
  // Littéraux Tailwind : ces classes doivent rester écrites en entier, jamais
  // assemblées — le scanner lit le source en texte brut.
  const etiquette = barreChargee ? "hidden xl:inline" : "inline";
  // ⚠️ La classe de visibilité porte sur un span *enveloppe*, jamais sur le
  // `.material-symbols-outlined` lui-même : sa règle est écrite hors couche
  // dans `globals.css` et son `display: inline-block` l'emporte donc sur les
  // utilitaires Tailwind, qui sont, eux, dans une couche. `xl:hidden` posée
  // directement sur l'icône reste sans effet.
  const icone = barreChargee ? "inline xl:hidden" : "hidden";

  return (
    <nav className="bg-white border-b border-trait sticky top-0 z-20">
      <Modal isOpen={logoutPending !== null} onClose={() => setLogoutPending(null)} title="Déconnexion de cet appareil">
        <p className="mb-4 text-sm text-gray-700">{logoutError ? "La sauvegarde locale n’a pas pu être vérifiée. Les modifications non enregistrées peuvent être perdues en quittant cette page." : `${logoutPending} modification(s) attendent l’envoi. Elles seront conservées sur cet appareil et ne pourront être reprises qu’avec ce compte et cette entreprise.`}</p>
        <div className="flex gap-3"><button className="rounded-lg border-2 border-marine px-4 min-h-[44px] font-semibold text-marine" onClick={() => setLogoutPending(null)}>Rester connecté</button><button className="ml-auto rounded-lg bg-white border border-red-600 px-4 min-h-[44px] font-semibold text-red-700" disabled={logoutBusy} onClick={finishLogout}>Se déconnecter</button></div>
      </Modal>
      <div className="max-w-6xl mx-auto px-4">
        <div className="flex items-center justify-between gap-3 h-16">
          {/* Retour + logo */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <BoutonRetour />
            <a href="/dashboard" className="flex items-center shrink-0 rounded-lg min-h-[44px] px-1" aria-label="Tableau de bord">
              <LogoMarque />
            </a>
          </div>

          {/* Barre horizontale */}
          <div className="hidden md:flex gap-1">
            {links.map((link) => {
              const actif = pathname.startsWith(link.href);
              return (
                <a
                  key={link.href}
                  href={link.href}
                  title={link.label}
                  aria-label={link.label}
                  aria-current={actif ? "page" : undefined}
                  className={`px-3 py-2 rounded-lg text-[15px] min-h-[44px] flex items-center justify-center whitespace-nowrap text-marine transition-colors ${
                    actif ? "bg-marine !text-white font-bold" : "font-semibold hover:bg-gray-100"
                  }`}
                >
                  <span className={icone}>
                    <span translate="no" className="material-symbols-outlined text-xl">
                      {link.icon}
                    </span>
                  </span>
                  <span className={etiquette}>{link.label}</span>
                </a>
              );
            })}
          </div>

          {/* Zone utilisateur */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {entrepriseLogoUrl ? (
                <img src={entrepriseLogoUrl} alt={entrepriseNom ?? "Entreprise"} className="hidden xl:block h-8 max-w-[96px] object-contain" />
              ) : entrepriseNom ? (
                <span className="hidden xl:block text-sm font-semibold text-marine truncate max-w-[140px]">{entrepriseNom}</span>
              ) : null}
              {/* Le nom cède avant les liens : c'est la seule information de la
                  barre qui ne sert pas à naviguer. */}
              <span className="hidden xl:block text-sm text-gray-600 truncate max-w-[150px]">
                {userName}
              </span>
              {userRole === "invité" && (
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-gray-100 text-gray-700">
                  INVITÉ
                </span>
              )}
            </div>
            {/* Sécurité du compte : toujours en icône seule, elle ne doit pas
                disputer sa place aux liens de navigation. */}
            <a
              href="/compte/securite"
              title="Sécurité du compte"
              aria-label="Sécurité du compte"
              className="px-3 py-2 min-h-[44px] min-w-[44px] text-marine hover:bg-gray-100 rounded-lg flex items-center justify-center"
            >
              <span translate="no" className="material-symbols-outlined text-xl">
                shield_person
              </span>
            </a>
            <button
              onClick={handleLogout}
              title="Déconnexion"
              
              aria-label="Déconnexion"
              className="ml-3 px-3 py-2 min-h-[44px] text-sm font-semibold text-gray-600 border border-trait hover:bg-gray-100 rounded-lg flex items-center justify-center gap-1.5"
            >
              <span className={icone}>
                <span translate="no" className="material-symbols-outlined text-xl">
                  logout
                </span>
              </span>
              <span className={etiquette}>Déconnexion</span>
            </button>
          </div>

          {/* Menu déroulant, sous 768 px uniquement */}
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"}
            aria-expanded={menuOpen}
            className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-gray-100"
          >
            <span translate="no" className="material-symbols-outlined">
              {menuOpen ? "close" : "menu"}
            </span>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="md:hidden border-t border-gray-200 bg-white px-4 py-3 space-y-1">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMenuOpen(false)}
              className={`flex items-center gap-3 px-3 py-3 rounded-lg text-[15px] min-h-[44px] text-marine ${
                pathname.startsWith(link.href)
                  ? "bg-marine !text-white font-bold"
                  : "font-semibold hover:bg-gray-100"
              }`}
            >
              <span translate="no" className="material-symbols-outlined text-lg">{link.icon}</span>
              {link.label}
            </a>
          ))}
          <div className="border-t border-gray-100 pt-2 mt-2">
            <div className="px-3 py-2 text-sm text-gray-500 truncate">{userName}</div>
            <a
              href="/compte/securite"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-100 min-h-[44px]"
            >
              <span translate="no" className="material-symbols-outlined text-lg">shield_person</span>
              Sécurité du compte
            </a>
            <button
              onClick={handleLogout}
              className="flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 min-h-[44px] w-full"
            >
              <span translate="no" className="material-symbols-outlined text-lg">logout</span>
              Déconnexion
            </button>
          </div>
        </div>
      )}
    </nav>
  );
}
