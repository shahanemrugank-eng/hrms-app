export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      announcements: {
        Row: {
          body: string;
          company_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          published_at: string | null;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          published_at?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          published_at?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "announcements_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "announcements_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          actor_id: string | null;
          after: Json | null;
          before: Json | null;
          company_id: string | null;
          created_at: string;
          entity: string;
          entity_id: string | null;
          id: number;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          company_id?: string | null;
          created_at?: string;
          entity: string;
          entity_id?: string | null;
          id?: never;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          company_id?: string | null;
          created_at?: string;
          entity?: string;
          entity_id?: string | null;
          id?: never;
        };
        Relationships: [
          {
            foreignKeyName: "audit_log_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "audit_log_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      companies: {
        Row: {
          created_at: string;
          fallback_approver_id: string | null;
          id: string;
          name: string;
          settings: NonNullable<Json>;
          slug: string;
          status: Database["public"]["Enums"]["company_status"];
          timezone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          fallback_approver_id?: string | null;
          id?: string;
          name: string;
          settings?: NonNullable<Json>;
          slug: string;
          status?: Database["public"]["Enums"]["company_status"];
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          fallback_approver_id?: string | null;
          id?: string;
          name?: string;
          settings?: NonNullable<Json>;
          slug?: string;
          status?: Database["public"]["Enums"]["company_status"];
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "companies_fallback_approver_fk";
            columns: ["fallback_approver_id", "id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      departments: {
        Row: {
          company_id: string;
          created_at: string;
          id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "departments_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      documents: {
        Row: {
          archived_at: string | null;
          company_id: string;
          created_at: string;
          employee_id: string;
          id: string;
          storage_path: string;
          title: string;
          type: string;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          company_id: string;
          created_at?: string;
          employee_id: string;
          id?: string;
          storage_path: string;
          title: string;
          type: string;
          uploaded_by?: string | null;
        };
        Update: {
          archived_at?: string | null;
          company_id?: string;
          created_at?: string;
          employee_id?: string;
          id?: string;
          storage_path?: string;
          title?: string;
          type?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "documents_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "documents_uploaded_by_fkey";
            columns: ["uploaded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      employee_private: {
        Row: {
          bank_account: string | null;
          bank_account_last4: string | null;
          company_id: string;
          created_at: string;
          date_of_birth: string | null;
          employee_id: string;
          esi_number: string | null;
          ifsc: string | null;
          pan: string | null;
          pan_last4: string | null;
          uan: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bank_account?: string | null;
          bank_account_last4?: string | null;
          company_id: string;
          created_at?: string;
          date_of_birth?: string | null;
          employee_id: string;
          esi_number?: string | null;
          ifsc?: string | null;
          pan?: string | null;
          pan_last4?: string | null;
          uan?: string | null;
          updated_at?: string;
        };
        Update: {
          bank_account?: string | null;
          bank_account_last4?: string | null;
          company_id?: string;
          created_at?: string;
          date_of_birth?: string | null;
          employee_id?: string;
          esi_number?: string | null;
          ifsc?: string | null;
          pan?: string | null;
          pan_last4?: string | null;
          uan?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "employee_private_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      employees: {
        Row: {
          code: string;
          company_id: string;
          created_at: string;
          department_id: string | null;
          designation: string | null;
          exit_date: string | null;
          id: string;
          join_date: string;
          manager_id: string | null;
          membership_id: string;
          photo_path: string | null;
          updated_at: string;
          work_state: string | null;
          work_week_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          company_id: string;
          created_at?: string;
          department_id?: string | null;
          designation?: string | null;
          exit_date?: string | null;
          id?: string;
          join_date: string;
          manager_id?: string | null;
          membership_id: string;
          photo_path?: string | null;
          updated_at?: string;
          work_state?: string | null;
          work_week_id?: string | null;
        };
        Update: {
          code?: string;
          company_id?: string;
          created_at?: string;
          department_id?: string | null;
          designation?: string | null;
          exit_date?: string | null;
          id?: string;
          join_date?: string;
          manager_id?: string | null;
          membership_id?: string;
          photo_path?: string | null;
          updated_at?: string;
          work_state?: string | null;
          work_week_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "employees_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "employees_department_id_company_id_fkey";
            columns: ["department_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "departments";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "employees_manager_id_company_id_fkey";
            columns: ["manager_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "employees_membership_id_company_id_fkey";
            columns: ["membership_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "employees_work_week_id_company_id_fkey";
            columns: ["work_week_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "work_weeks";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      holidays: {
        Row: {
          company_id: string;
          created_at: string;
          date: string;
          id: string;
          name: string;
          state: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          date: string;
          id?: string;
          name: string;
          state?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          date?: string;
          id?: string;
          name?: string;
          state?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "holidays_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      invitations: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          company_id: string;
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          invited_by: string | null;
          revoked_at: string | null;
          role: Database["public"]["Enums"]["member_role"];
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          company_id: string;
          created_at?: string;
          email: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          revoked_at?: string | null;
          role?: Database["public"]["Enums"]["member_role"];
          token_hash: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          company_id?: string;
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          invited_by?: string | null;
          revoked_at?: string | null;
          role?: Database["public"]["Enums"]["member_role"];
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invitations_accepted_by_fkey";
            columns: ["accepted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invitations_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invitations_invited_by_fkey";
            columns: ["invited_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      memberships: {
        Row: {
          company_id: string;
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["member_role"];
          status: Database["public"]["Enums"]["membership_status"];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["member_role"];
          status?: Database["public"]["Enums"]["membership_status"];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["member_role"];
          status?: Database["public"]["Enums"]["membership_status"];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "memberships_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "memberships_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          company_id: string | null;
          created_at: string;
          id: string;
          link: string | null;
          read_at: string | null;
          title: string;
          type: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id?: string | null;
          created_at?: string;
          id?: string;
          link?: string | null;
          read_at?: string | null;
          title: string;
          type: string;
          user_id: string;
        };
        Update: {
          company_id?: string | null;
          created_at?: string;
          id?: string;
          link?: string | null;
          read_at?: string | null;
          title?: string;
          type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      platform_admins: {
        Row: {
          created_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "platform_admins_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          email: string;
          full_name: string;
          id: string;
          phone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          full_name?: string;
          id: string;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          full_name?: string;
          id?: string;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      support_grants: {
        Row: {
          company_id: string;
          created_at: string;
          expires_at: string;
          granted_by: string;
          id: string;
          reason: string;
          revoked_at: string | null;
          revoked_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          expires_at: string;
          granted_by?: string;
          id?: string;
          reason: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          expires_at?: string;
          granted_by?: string;
          id?: string;
          reason?: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "support_grants_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_grants_granted_by_fkey";
            columns: ["granted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "support_grants_revoked_by_fkey";
            columns: ["revoked_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      work_weeks: {
        Row: {
          company_id: string;
          created_at: string;
          hours_per_day: number;
          id: string;
          is_default: boolean;
          name: string;
          updated_at: string;
          weekly_offs: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          hours_per_day?: number;
          id?: string;
          is_default?: boolean;
          name: string;
          updated_at?: string;
          weekly_offs?: NonNullable<Json>;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          hours_per_day?: number;
          id?: string;
          is_default?: boolean;
          name?: string;
          updated_at?: string;
          weekly_offs?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "work_weeks_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_invitation: { Args: { p_token: string }; Returns: string };
      approver_for: { Args: { p_employee_id: string }; Returns: string };
      can_read_company: { Args: { p_company_id: string }; Returns: boolean };
      company_directory: {
        Args: { p_company_id: string };
        Returns: {
          code: string;
          department: string;
          department_id: string;
          designation: string;
          email: string;
          employee_id: string;
          exit_date: string;
          full_name: string;
          join_date: string;
          manager_id: string;
          manager_name: string;
          membership_id: string;
          membership_status: Database["public"]["Enums"]["membership_status"];
          photo_path: string;
          work_state: string;
          work_week_id: string;
        }[];
      };
      deactivate_member: { Args: { p_membership_id: string; p_replacement_employee?: string }; Returns: undefined };
      get_invitation: {
        Args: { p_token: string };
        Returns: {
          company_name: string;
          email: string;
          role: Database["public"]["Enums"]["member_role"];
          state: string;
        }[];
      };
      has_support_access: { Args: { p_company_id: string }; Returns: boolean };
      import_employees: {
        Args: { p_commit: boolean; p_company_id: string; p_rows: Json };
        Returns: {
          field: string;
          message: string;
          row_no: number;
        }[];
      };
      is_company_admin: { Args: { p_company_id: string }; Returns: boolean };
      is_member: { Args: { p_company_id: string }; Returns: boolean };
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      manages: { Args: { p_employee_id: string }; Returns: boolean };
      my_companies: {
        Args: Record<PropertyKey, never>;
        Returns: {
          company_id: string;
          company_status: Database["public"]["Enums"]["company_status"];
          name: string;
          role: Database["public"]["Enums"]["member_role"];
          slug: string;
          timezone: string;
        }[];
      };
      my_employee_id: { Args: { p_company_id: string }; Returns: string };
      my_role: { Args: { p_company_id: string }; Returns: Database["public"]["Enums"]["member_role"] };
      platform_company_overview: {
        Args: Record<PropertyKey, never>;
        Returns: {
          active_admins: number;
          active_users: number;
          created_at: string;
          id: string;
          name: string;
          open_invitations: number;
          slug: string;
          status: Database["public"]["Enums"]["company_status"];
        }[];
      };
      reassign_reports: { Args: { p_from_employee: string; p_to_employee: string }; Returns: number };
      record_audit_event: {
        Args: { p_action: string; p_company_id: string; p_details?: Json; p_entity: string; p_entity_id?: string };
        Returns: undefined;
      };
      set_default_work_week: { Args: { p_work_week_id: string }; Returns: undefined };
      working_days: { Args: { p_employee_id: string; p_from: string; p_to: string }; Returns: string[] };
    };
    Enums: {
      company_status: "active" | "suspended";
      member_role: "admin" | "manager" | "member";
      membership_status: "invited" | "active" | "inactive";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      company_status: ["active", "suspended"],
      member_role: ["admin", "manager", "member"],
      membership_status: ["invited", "active", "inactive"],
    },
  },
} as const;
