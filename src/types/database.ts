export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          nom: string;
          email: string;
          role: "invité" | "inspecteur" | "administrateur";
          entreprise_id: string | null;
          desactive_le: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          nom: string;
          email: string;
          role?: "invité" | "inspecteur" | "administrateur";
          entreprise_id?: string | null;
          desactive_le?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          nom?: string;
          email?: string;
          role?: "invité" | "inspecteur" | "administrateur";
          entreprise_id?: string | null;
          desactive_le?: string | null;
          updated_at?: string;
        };
      };
      entreprises: {
        Row: {
          id: string;
          nom: string;
          adresse: string | null;
          npa: string | null;
          ville: string | null;
          telephone: string | null;
          email: string | null;
          logo_url: string | null;
          created_at: string;
          updated_at: string;
          inscrite_le: string | null;
          suspendue_le: string | null;
          max_comptes: number | null;
          max_emails_jour: number | null;
          max_ia_mois: number | null;
        };
        Insert: {
          id?: string;
          nom: string;
          adresse?: string | null;
          npa?: string | null;
          ville?: string | null;
          telephone?: string | null;
          email?: string | null;
          logo_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          nom?: string;
          adresse?: string | null;
          npa?: string | null;
          ville?: string | null;
          telephone?: string | null;
          email?: string | null;
          logo_url?: string | null;
          updated_at?: string;
        };
      };
      phases: {
        Row: {
          id: string;
          numero: number;
          libelle: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          numero: number;
          libelle: string;
          created_at?: string;
        };
        Update: {
          numero?: number;
          libelle?: string;
        };
      };
      categories: {
        Row: {
          entreprise_id: string;
          id: string;
          phase_id: string | null;
          libelle: string;
          is_custom: boolean;
          actif: boolean;
          created_at: string;
        };
        Insert: {
          entreprise_id?: string;
          id?: string;
          phase_id?: string | null;
          libelle: string;
          is_custom?: boolean;
          actif?: boolean;
          created_at?: string;
        };
        Update: {
          phase_id?: string | null;
          libelle?: string;
          is_custom?: boolean;
          actif?: boolean;
        };
      };
      themes: {
        Row: {
          entreprise_id: string;
          id: string;
          categorie_id: string;
          libelle: string;
          actif: boolean;
          created_at: string;
        };
        Insert: {
          entreprise_id?: string;
          id?: string;
          categorie_id: string;
          libelle: string;
          actif?: boolean;
          created_at?: string;
        };
        Update: {
          categorie_id?: string;
          libelle?: string;
          actif?: boolean;
        };
      };
      points_controle: {
        Row: {
          entreprise_id: string;
          id: string;
          phase_id: string | null;
          categorie_id: string | null;
          theme_id: string | null;
          intitule: string;
          critere: string | null;
          base_legale: string | null;
          objet: string | null;
          explications: string | null;
          famille: string | null;
          mots_cles: string[];
          is_custom: boolean;
          actif: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          entreprise_id?: string;
          id?: string;
          phase_id?: string | null;
          categorie_id?: string | null;
          theme_id?: string | null;
          intitule: string;
          critere?: string | null;
          base_legale?: string | null;
          objet?: string | null;
          explications?: string | null;
          famille?: string | null;
          mots_cles?: string[];
          is_custom?: boolean;
          actif?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          phase_id?: string | null;
          categorie_id?: string | null;
          theme_id?: string | null;
          intitule?: string;
          critere?: string | null;
          base_legale?: string | null;
          objet?: string | null;
          explications?: string | null;
          famille?: string | null;
          mots_cles?: string[];
          is_custom?: boolean;
          actif?: boolean;
          updated_at?: string;
        };
      };
      point_controle_documents: {
        Row: {
          id: string;
          point_controle_id: string;
          nom: string;
          fichier_url: string;
          fichier_nom: string;
          fichier_taille: number | null;
          ordre: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          point_controle_id: string;
          nom: string;
          fichier_url: string;
          fichier_nom: string;
          fichier_taille?: number | null;
          ordre?: number;
          created_at?: string;
        };
        Update: {
          nom?: string;
          fichier_url?: string;
          fichier_nom?: string;
          fichier_taille?: number | null;
          ordre?: number;
        };
      };
      chantiers: {
        Row: {
          entreprise_id: string;
          id: string;
          nom: string | null;
          adresse: string;
          nature_travaux: string;
          ref_communale: string | null;
          numero_camac: string | null;
          numero_parcelle: string | null;
          numero_eca: string | null;
          contact_nom: string | null;
          archived: boolean;
          archived_at: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          entreprise_id?: string;
          id?: string;
          nom?: string | null;
          adresse: string;
          nature_travaux: string;
          ref_communale?: string | null;
          numero_camac?: string | null;
          numero_parcelle?: string | null;
          numero_eca?: string | null;
          contact_nom?: string | null;
          archived?: boolean;
          archived_at?: string | null;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          nom?: string | null;
          adresse?: string;
          nature_travaux?: string;
          ref_communale?: string | null;
          numero_camac?: string | null;
          numero_parcelle?: string | null;
          numero_eca?: string | null;
          contact_nom?: string | null;
          archived?: boolean;
          archived_at?: string | null;
          updated_at?: string;
        };
      };
      destinataires: {
        Row: {
          id: string;
          chantier_id: string;
          nom: string;
          organisation: string | null;
          email: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          chantier_id: string;
          nom: string;
          organisation?: string | null;
          email: string;
          created_at?: string;
        };
        Update: {
          nom?: string;
          organisation?: string | null;
          email?: string;
        };
      };
      visites: {
        Row: {
          id: string;
          chantier_id: string;
          inspecteur_id: string;
          date_visite: string;
          heure_visite: string | null;
          statut: "brouillon" | "en_cours" | "terminee";
          rapport_url: string | null;
          email_envoye: boolean;
          categorie_ids: string[] | null;
          renseignements_par: string | null;
          remarques_generales: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          chantier_id: string;
          inspecteur_id: string;
          date_visite?: string;
          heure_visite?: string | null;
          statut?: "brouillon" | "en_cours" | "terminee";
          rapport_url?: string | null;
          email_envoye?: boolean;
          categorie_ids?: string[] | null;
          renseignements_par?: string | null;
          remarques_generales?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          date_visite?: string;
          heure_visite?: string | null;
          statut?: "brouillon" | "en_cours" | "terminee";
          rapport_url?: string | null;
          email_envoye?: boolean;
          categorie_ids?: string[] | null;
          renseignements_par?: string | null;
          remarques_generales?: string | null;
          updated_at?: string;
        };
      };
      reponses: {
        Row: {
          id: string;
          visite_id: string;
          point_controle_id: string;
          valeur: "conforme" | "non_conforme" | "pas_necessaire" | "remarques";
          remarque: string | null;
          photos: string[];
          created_at: string;
          updated_at: string;
          sync_revision: string;
          sync_operation_id: string | null;
          sync_acteur: string | null;
          sync_requete_sha256: string | null;
        };
        Insert: {
          id?: string;
          visite_id: string;
          point_controle_id: string;
          valeur: "conforme" | "non_conforme" | "pas_necessaire" | "remarques";
          remarque?: string | null;
          photos?: string[];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          valeur?: "conforme" | "non_conforme" | "pas_necessaire" | "remarques";
          remarque?: string | null;
          photos?: string[];
          updated_at?: string;
        };
      };
      ecarts: {
        Row: {
          id: string;
          numero: number;
          chantier_id: string;
          // NULL pour une NC issue d'une comparaison de plans (aucune réponse de checklist)
          reponse_id: string | null;
          titre: string | null;
          type: "ecart_plan" | null;
          priorite: "haute" | "moyenne" | "basse" | null;
          description: string;
          delai: string | null;
          statut: "ouvert" | "en_cours_correction" | "a_verifier" | "corrige";
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          chantier_id: string;
          reponse_id?: string | null;
          titre?: string | null;
          type?: "ecart_plan" | null;
          priorite?: "haute" | "moyenne" | "basse" | null;
          description: string;
          delai?: string | null;
          statut?: "ouvert" | "en_cours_correction" | "a_verifier" | "corrige";
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          titre?: string | null;
          priorite?: "haute" | "moyenne" | "basse" | null;
          description?: string;
          delai?: string | null;
          statut?: "ouvert" | "en_cours_correction" | "a_verifier" | "corrige";
          updated_by?: string | null;
          updated_at?: string;
        };
      };
      chantier_inspecteurs: {
        Row: {
          id: string;
          chantier_id: string;
          inspecteur_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          chantier_id: string;
          inspecteur_id: string;
          created_at?: string;
        };
        Update: {
          chantier_id?: string;
          inspecteur_id?: string;
        };
      };
      documents: {
        Row: {
          id: string;
          chantier_id: string;
          nom: string;
          categorie: string;
          description: string | null;
          fichier_url: string;
          fichier_nom: string;
          fichier_taille: number | null;
          version: number;
          plan_type: "PE" | "EXE" | null;
          plan_version: number | null;
          parent_version_id: string | null;
          uploaded_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          chantier_id: string;
          nom: string;
          categorie?: string;
          description?: string | null;
          fichier_url: string;
          fichier_nom: string;
          fichier_taille?: number | null;
          version?: number;
          plan_type?: "PE" | "EXE" | null;
          plan_version?: number | null;
          parent_version_id?: string | null;
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          nom?: string;
          categorie?: string;
          description?: string | null;
          fichier_url?: string;
          fichier_nom?: string;
          fichier_taille?: number | null;
          version?: number;
          plan_type?: "PE" | "EXE" | null;
          plan_version?: number | null;
          parent_version_id?: string | null;
          updated_at?: string;
        };
      };
      base_documentaire: {
        Row: {
          entreprise_id: string;
          id: string;
          titre: string;
          source: string;
          reference: string | null;
          description: string | null;
          fichier_url: string;
          fichier_nom: string;
          fichier_taille: number | null;
          type_fichier: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          entreprise_id?: string;
          id?: string;
          titre: string;
          source?: string;
          reference?: string | null;
          description?: string | null;
          fichier_url: string;
          fichier_nom: string;
          fichier_taille?: number | null;
          type_fichier?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          titre?: string;
          source?: string;
          reference?: string | null;
          description?: string | null;
          fichier_url?: string;
          fichier_nom?: string;
          fichier_taille?: number | null;
          type_fichier?: string;
          updated_at?: string;
        };
      };
      point_controle_doc_liens: {
        Row: {
          id: string;
          document_id: string;
          point_controle_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          document_id: string;
          point_controle_id: string;
          created_at?: string;
        };
        Update: {
          document_id?: string;
          point_controle_id?: string;
        };
      };
      subscriptions: {
        Row: {
          id: string;
          user_id: string;
          stripe_customer_id: string;
          stripe_subscription_id: string | null;
          status: string;
          plan: string;
          current_period_start: string | null;
          current_period_end: string | null;
          trial_end: string | null;
          cancel_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          stripe_customer_id: string;
          stripe_subscription_id?: string | null;
          status?: string;
          plan?: string;
          current_period_start?: string | null;
          current_period_end?: string | null;
          trial_end?: string | null;
          cancel_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          stripe_subscription_id?: string | null;
          status?: string;
          plan?: string;
          current_period_start?: string | null;
          current_period_end?: string | null;
          trial_end?: string | null;
          cancel_at?: string | null;
          updated_at?: string;
        };
      };
      audit_logs: {
        Row: {
          entreprise_id: string;
          id: string;
          user_id: string | null;
          action: string;
          resource: string;
          resource_id: string | null;
          details: Json | null;
          ip_address: string | null;
          created_at: string;
        };
        Insert: {
          entreprise_id?: string;
          id?: string;
          user_id?: string | null;
          action: string;
          resource: string;
          resource_id?: string | null;
          details?: Json | null;
          ip_address?: string | null;
          created_at?: string;
        };
        Update: {
          action?: string;
          resource?: string;
          resource_id?: string | null;
          details?: Json | null;
        };
      };
      comparaisons: {
        Row: {
          id: string;
          chantier_id: string;
          document_pe_id: string;
          document_exe_id: string;
          page_pe: number;
          page_exe: number;
          created_at: string;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          chantier_id: string;
          document_pe_id: string;
          document_exe_id: string;
          page_pe?: number;
          page_exe?: number;
          created_at?: string;
          created_by?: string | null;
        };
        Update: {
          page_pe?: number;
          page_exe?: number;
        };
      };
      comparaison_annotations: {
        Row: {
          id: string;
          comparaison_id: string;
          type: "arrow" | "circle" | "rect" | "text" | "highlight";
          x: number;
          y: number;
          width: number;
          height: number;
          color: "red" | "orange" | "green" | "yellow";
          commentaire: string | null;
          created_at: string;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          comparaison_id: string;
          type: "arrow" | "circle" | "rect" | "text" | "highlight";
          x: number;
          y: number;
          width?: number;
          height?: number;
          color?: "red" | "orange" | "green" | "yellow";
          commentaire?: string | null;
          created_at?: string;
          created_by?: string | null;
        };
        Update: {
          x?: number;
          y?: number;
          width?: number;
          height?: number;
          color?: "red" | "orange" | "green" | "yellow";
          commentaire?: string | null;
        };
      };
      comparaison_nc_links: {
        Row: {
          id: string;
          annotation_id: string;
          nc_id: string;
          capture_url: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          annotation_id: string;
          nc_id: string;
          capture_url?: string | null;
          created_at?: string;
        };
        Update: {
          capture_url?: string | null;
        };
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Row"];
export type InsertTables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Insert"];
export type UpdateTables<T extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][T]["Update"];
