"use client";

import { useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { UtilisateurForm } from "@/components/admin/utilisateur-form";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import type { Tables } from "@/types/database";

/**
 * Libellés et couleurs des trois rôles. Un ternaire binaire étiquetait
 * auparavant « Inspecteur » tout compte non administrateur, y compris les
 * comptes « invité » — un admin ne pouvait pas distinguer les deux.
 */
const LIBELLE_ROLE: Record<string, string> = {
  administrateur: "Admin",
  inspecteur: "Inspecteur",
  "invité": "Invité",
};

const COULEUR_ROLE: Record<string, string> = {
  // L'orange désigne l'action, jamais un rôle.
  administrateur: "bg-marine text-white",
  inspecteur: "border border-marine text-marine",
  "invité": "bg-gray-100 text-gray-700",
};

export default function AdminUtilisateursPage() {
  const [profiles, setProfiles] = useState<Tables<"profiles">[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState<Tables<"profiles"> | null>(null);
  const [activationId, setActivationId] = useState<string | null>(null);
  const [monId, setMonId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProfiles = useCallback(async () => {
    const supabase = createClient();
    const { data: session } = await supabase.auth.getUser();
    setMonId(session.user?.id ?? null);
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .order("nom");
    if (data) setProfiles(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  async function handleUpdate(userId: string, updates: { nom?: string; email?: string; role?: string }) {
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/update-user", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, ...updates }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Erreur lors de la modification");
      }
      setEditingUser(null);
      await loadProfiles();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleActivation(userId: string, actif: boolean) {
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/activation-compte", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, actif }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Erreur lors de la modification du compte");
      if (data?.avertissement) setError(data.avertissement);
      await loadProfiles();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    } finally {
      setActivationId(null);
      setActionLoading(false);
    }
  }

  const compteCible = profiles.find((p) => p.id === activationId);

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Utilisateurs</h1>
          <p className="text-sm text-gray-500 mt-1">
            {profiles.length} utilisateur{profiles.length > 1 ? "s" : ""}
          </p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="px-4 py-3 min-h-[44px] bg-up text-nuit rounded-lg font-bold hover:bg-amber-400 inline-flex items-center gap-2"
        >
          <span translate="no" className="material-symbols-outlined text-lg">person_add</span>
          Nouvel utilisateur
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-gray-500 py-8 text-center">Chargement...</p>
      ) : profiles.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-gray-500 mb-4">Aucun utilisateur.</p>
        </div>
      ) : (
        <div className="bg-white rounded-lg border divide-y">
          {profiles.map((profile) => (
            <div
              key={profile.id}
              className="p-4 flex items-center justify-between gap-4"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium text-gray-900 truncate">{profile.nom}</p>
                <p className="text-sm text-gray-500 truncate">{profile.email}</p>
              </div>
              {profile.desactive_le && (
                <span className="shrink-0 px-2.5 py-1 rounded-full text-xs font-medium bg-gray-200 text-gray-700">Désactivé</span>
              )}
              <span
                className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-medium ${
                  COULEUR_ROLE[profile.role] ?? "bg-gray-100 text-gray-600"
                }`}
              >
                {LIBELLE_ROLE[profile.role] ?? profile.role}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingUser(profile)}
                  className="p-2 min-h-[44px] min-w-[44px] text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors flex items-center justify-center"
                  title="Modifier"
                >
                  <span translate="no" className="material-symbols-outlined text-lg">edit</span>
                </button>
                {profile.id !== monId && (
                  <button
                    type="button"
                    onClick={() => setActivationId(profile.id)}
                    className="p-2 min-h-[44px] min-w-[44px] text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors flex items-center justify-center"
                    title={profile.desactive_le ? "Réactiver" : "Désactiver"}
                    aria-label={`${profile.desactive_le ? "Réactiver" : "Désactiver"} ${profile.nom}`}
                  >
                    <span translate="no" className="material-symbols-outlined text-lg">{profile.desactive_le ? "person_check" : "person_off"}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal création */}
      <Modal
        isOpen={showForm}
        onClose={() => setShowForm(false)}
        title="Nouvel utilisateur"
      >
        <UtilisateurForm
          onSaved={() => {
            setShowForm(false);
            loadProfiles();
          }}
          onCancel={() => setShowForm(false)}
        />
      </Modal>

      {/* Modal modification */}
      <Modal
        isOpen={!!editingUser}
        onClose={() => setEditingUser(null)}
        title="Modifier l'utilisateur"
      >
        {editingUser && (
          <EditUserForm
            profile={editingUser}
            onSave={(updates) => handleUpdate(editingUser.id, updates)}
            onCancel={() => setEditingUser(null)}
            saving={actionLoading}
          />
        )}
      </Modal>

      {/* Modal désactivation / réactivation */}
      <Modal
        isOpen={!!compteCible}
        onClose={() => setActivationId(null)}
        title={compteCible?.desactive_le ? "Réactiver le compte" : "Désactiver le compte"}
        footer={
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => setActivationId(null)}>
              Annuler
            </Button>
            <Button
              loading={actionLoading}
              onClick={() => compteCible && handleActivation(compteCible.id, !!compteCible.desactive_le)}
            >
              {compteCible?.desactive_le ? "Réactiver" : "Désactiver"}
            </Button>
          </div>
        }
      >
        {compteCible && (
          <p className="text-sm text-gray-700">
            {compteCible.desactive_le ? (
              <><strong>{compteCible.nom}</strong> pourra de nouveau se connecter et retrouvera les chantiers de l&apos;entreprise.</>
            ) : (
              <><strong>{compteCible.nom}</strong> n&apos;aura plus accès à l&apos;application. Ses visites, ses constats et ses rapports sont conservés. Vous pourrez réactiver le compte à tout moment.</>
            )}
          </p>
        )}
      </Modal>
    </div>
  );
}

function EditUserForm({
  profile,
  onSave,
  onCancel,
  saving,
}: {
  profile: Tables<"profiles">;
  onSave: (updates: { nom?: string; email?: string; role?: string }) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [nom, setNom] = useState(profile.nom);
  const [email, setEmail] = useState(profile.email);
  const [role, setRole] = useState(profile.role);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const updates: { nom?: string; email?: string; role?: string } = {};
    if (nom.trim() !== profile.nom) updates.nom = nom.trim();
    if (email.trim() !== profile.email) updates.email = email.trim();
    if (role !== profile.role) updates.role = role;
    onSave(updates);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Nom complet
        </label>
        <input
          type="text"
          value={nom}
          onChange={(e) => setNom(e.target.value)}
          required
          className="w-full rounded-lg border border-gray-300 px-4 py-3 min-h-[44px]"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Email
        </label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="w-full rounded-lg border border-gray-300 px-4 py-3 min-h-[44px]"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Rôle
        </label>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as "inspecteur" | "administrateur")}
          className="w-full rounded-lg border border-gray-300 px-3 py-3 min-h-[44px]"
        >
          <option value="invité">Invité (gratuit)</option>
          <option value="inspecteur">Inspecteur (payant)</option>
          <option value="administrateur">Administrateur</option>
        </select>
      </div>

      <div className="flex gap-3 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="flex-1 py-3 min-h-[44px] bg-up text-nuit font-bold rounded-lg hover:bg-amber-400 disabled:opacity-50"
        >
          {saving ? "Enregistrement..." : "Enregistrer"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-6 py-3 min-h-[44px] bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
        >
          Annuler
        </button>
      </div>
    </form>
  );
}
