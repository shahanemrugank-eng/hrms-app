export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      absences: {
        Row: {
          company_id: string;
          confirmed_by: string;
          created_at: string;
          date: string;
          employee_id: string;
          fraction: number;
          id: string;
          reason: string;
          revoke_reason: string | null;
          revoked_at: string | null;
          revoked_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          confirmed_by: string;
          created_at?: string;
          date: string;
          employee_id: string;
          fraction: number;
          id?: string;
          reason: string;
          revoke_reason?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
        };
        Update: {
          company_id?: string;
          confirmed_by?: string;
          created_at?: string;
          date?: string;
          employee_id?: string;
          fraction?: number;
          id?: string;
          reason?: string;
          revoke_reason?: string | null;
          revoked_at?: string | null;
          revoked_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "absences_confirmed_by_company_id_fkey";
            columns: ["confirmed_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "absences_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "absences_revoked_by_company_id_fkey";
            columns: ["revoked_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      advances: {
        Row: {
          amount: number;
          company_id: string;
          created_at: string;
          employee_id: string;
          id: string;
          issued_by: string | null;
          issued_on: string;
          reference: string | null;
          settled_amount: number;
          settled_at: string | null;
          settled_claim_id: string | null;
          status: string;
          travel_request_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          company_id: string;
          created_at?: string;
          employee_id: string;
          id?: string;
          issued_by?: string | null;
          issued_on: string;
          reference?: string | null;
          settled_amount?: number;
          settled_at?: string | null;
          settled_claim_id?: string | null;
          status?: string;
          travel_request_id: string;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          company_id?: string;
          created_at?: string;
          employee_id?: string;
          id?: string;
          issued_by?: string | null;
          issued_on?: string;
          reference?: string | null;
          settled_amount?: number;
          settled_at?: string | null;
          settled_claim_id?: string | null;
          status?: string;
          travel_request_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "advances_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "advances_issued_by_fkey";
            columns: ["issued_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "advances_settled_claim_id_company_id_fkey";
            columns: ["settled_claim_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "expense_claims";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "advances_travel_request_id_company_id_fkey";
            columns: ["travel_request_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "travel_requests";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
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
      asset_assignments: {
        Row: {
          acknowledged_at: string | null;
          asset_id: string;
          assigned_by: string | null;
          assigned_on: string;
          company_id: string;
          created_at: string;
          employee_id: string;
          expected_return: string | null;
          id: string;
          received_by: string | null;
          request_id: string | null;
          return_condition: string | null;
          return_notes: string | null;
          returned_on: string | null;
          updated_at: string;
          wiped: boolean | null;
        };
        ComputedFields: never;
        Insert: {
          acknowledged_at?: string | null;
          asset_id: string;
          assigned_by?: string | null;
          assigned_on: string;
          company_id: string;
          created_at?: string;
          employee_id: string;
          expected_return?: string | null;
          id?: string;
          received_by?: string | null;
          request_id?: string | null;
          return_condition?: string | null;
          return_notes?: string | null;
          returned_on?: string | null;
          updated_at?: string;
          wiped?: boolean | null;
        };
        Update: {
          acknowledged_at?: string | null;
          asset_id?: string;
          assigned_by?: string | null;
          assigned_on?: string;
          company_id?: string;
          created_at?: string;
          employee_id?: string;
          expected_return?: string | null;
          id?: string;
          received_by?: string | null;
          request_id?: string | null;
          return_condition?: string | null;
          return_notes?: string | null;
          returned_on?: string | null;
          updated_at?: string;
          wiped?: boolean | null;
        };
        Relationships: [
          {
            foreignKeyName: "asset_assignments_asset_id_company_id_fkey";
            columns: ["asset_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "assets";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "asset_assignments_assigned_by_fkey";
            columns: ["assigned_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "asset_assignments_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "asset_assignments_received_by_fkey";
            columns: ["received_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "asset_assignments_request_id_company_id_fkey";
            columns: ["request_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "asset_requests";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      asset_categories: {
        Row: {
          active: boolean;
          code: string;
          company_id: string;
          created_at: string;
          id: string;
          name: string;
          needs_serial: boolean;
          perquisite_flag: string;
          returnable: boolean;
          updated_at: string;
          wipe_on_return: boolean;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          company_id: string;
          created_at?: string;
          id?: string;
          name: string;
          needs_serial?: boolean;
          perquisite_flag?: string;
          returnable?: boolean;
          updated_at?: string;
          wipe_on_return?: boolean;
        };
        Update: {
          active?: boolean;
          code?: string;
          company_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          needs_serial?: boolean;
          perquisite_flag?: string;
          returnable?: boolean;
          updated_at?: string;
          wipe_on_return?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "asset_categories_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      asset_events: {
        Row: {
          asset_id: string;
          assignment_id: string | null;
          by: string | null;
          company_id: string;
          cost: number | null;
          created_at: string;
          id: string;
          kind: string;
          note: string | null;
          on_date: string;
        };
        ComputedFields: never;
        Insert: {
          asset_id: string;
          assignment_id?: string | null;
          by?: string | null;
          company_id: string;
          cost?: number | null;
          created_at?: string;
          id?: string;
          kind: string;
          note?: string | null;
          on_date: string;
        };
        Update: {
          asset_id?: string;
          assignment_id?: string | null;
          by?: string | null;
          company_id?: string;
          cost?: number | null;
          created_at?: string;
          id?: string;
          kind?: string;
          note?: string | null;
          on_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: "asset_events_asset_id_company_id_fkey";
            columns: ["asset_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "assets";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "asset_events_assignment_id_company_id_fkey";
            columns: ["assignment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "asset_assignments";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "asset_events_by_fkey";
            columns: ["by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      asset_financials: {
        Row: {
          asset_id: string;
          company_id: string;
          cost: number | null;
          created_at: string;
          invoice_no: string | null;
          purchase_date: string | null;
          updated_at: string;
          vendor: string | null;
        };
        ComputedFields: never;
        Insert: {
          asset_id: string;
          company_id: string;
          cost?: number | null;
          created_at?: string;
          invoice_no?: string | null;
          purchase_date?: string | null;
          updated_at?: string;
          vendor?: string | null;
        };
        Update: {
          asset_id?: string;
          company_id?: string;
          cost?: number | null;
          created_at?: string;
          invoice_no?: string | null;
          purchase_date?: string | null;
          updated_at?: string;
          vendor?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "asset_financials_asset_id_company_id_fkey";
            columns: ["asset_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "assets";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      asset_recoveries: {
        Row: {
          amount: number;
          assignment_id: string;
          basis: string;
          company_id: string;
          created_at: string;
          created_by: string | null;
          decided_at: string | null;
          decided_by: string | null;
          decision: string | null;
          decision_note: string | null;
          employee_id: string;
          employee_response: string | null;
          id: string;
          kind: string;
          loss_amount: number;
          notice_sent_at: string;
          payroll_adjustment_id: string | null;
          respond_by: string;
          response_at: string | null;
          settle_in: string | null;
          settled_in_fnf: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          assignment_id: string;
          basis: string;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          decision?: string | null;
          decision_note?: string | null;
          employee_id: string;
          employee_response?: string | null;
          id?: string;
          kind: string;
          loss_amount: number;
          notice_sent_at?: string;
          payroll_adjustment_id?: string | null;
          respond_by: string;
          response_at?: string | null;
          settle_in?: string | null;
          settled_in_fnf?: string | null;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          assignment_id?: string;
          basis?: string;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          decision?: string | null;
          decision_note?: string | null;
          employee_id?: string;
          employee_response?: string | null;
          id?: string;
          kind?: string;
          loss_amount?: number;
          notice_sent_at?: string;
          payroll_adjustment_id?: string | null;
          respond_by?: string;
          response_at?: string | null;
          settle_in?: string | null;
          settled_in_fnf?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "asset_recoveries_assignment_id_company_id_fkey";
            columns: ["assignment_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "asset_assignments";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "asset_recoveries_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "asset_recoveries_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "asset_recoveries_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "asset_recoveries_payroll_adjustment_id_fkey";
            columns: ["payroll_adjustment_id"];
            isOneToOne: false;
            referencedRelation: "payroll_adjustments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "asset_recoveries_settled_in_fnf_fkey";
            columns: ["settled_in_fnf"];
            isOneToOne: false;
            referencedRelation: "fnf_statements";
            referencedColumns: ["id"];
          },
        ];
      };
      asset_requests: {
        Row: {
          approver_id: string | null;
          asset_id: string | null;
          category_id: string;
          company_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          employee_id: string;
          id: string;
          reason: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approver_id?: string | null;
          asset_id?: string | null;
          category_id: string;
          company_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          employee_id: string;
          id?: string;
          reason: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          approver_id?: string | null;
          asset_id?: string | null;
          category_id?: string;
          company_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          employee_id?: string;
          id?: string;
          reason?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "asset_requests_approver_id_company_id_fkey";
            columns: ["approver_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "asset_requests_asset_id_company_id_fkey";
            columns: ["asset_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "assets";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "asset_requests_category_id_company_id_fkey";
            columns: ["category_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "asset_categories";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "asset_requests_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "asset_requests_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      asset_settings: {
        Row: {
          company_id: string;
          created_at: string;
          recovery_response_days: number;
          updated_at: string;
          warranty_notice_days: number;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          recovery_response_days?: number;
          updated_at?: string;
          warranty_notice_days?: number;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          recovery_response_days?: number;
          updated_at?: string;
          warranty_notice_days?: number;
        };
        Relationships: [
          {
            foreignKeyName: "asset_settings_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      assets: {
        Row: {
          category_id: string;
          company_id: string;
          condition: string;
          created_at: string;
          id: string;
          location: string | null;
          make: string | null;
          model: string | null;
          name: string;
          notes: string | null;
          retired_at: string | null;
          retired_reason: string | null;
          serial_no: string | null;
          status: string;
          tag: string;
          updated_at: string;
          warranty_notified_on: string | null;
          warranty_until: string | null;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          company_id: string;
          condition?: string;
          created_at?: string;
          id?: string;
          location?: string | null;
          make?: string | null;
          model?: string | null;
          name: string;
          notes?: string | null;
          retired_at?: string | null;
          retired_reason?: string | null;
          serial_no?: string | null;
          status?: string;
          tag: string;
          updated_at?: string;
          warranty_notified_on?: string | null;
          warranty_until?: string | null;
        };
        Update: {
          category_id?: string;
          company_id?: string;
          condition?: string;
          created_at?: string;
          id?: string;
          location?: string | null;
          make?: string | null;
          model?: string | null;
          name?: string;
          notes?: string | null;
          retired_at?: string | null;
          retired_reason?: string | null;
          serial_no?: string | null;
          status?: string;
          tag?: string;
          updated_at?: string;
          warranty_notified_on?: string | null;
          warranty_until?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "assets_category_id_company_id_fkey";
            columns: ["category_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "asset_categories";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      attendance_days: {
        Row: {
          company_id: string;
          created_at: string;
          date: string;
          employee_id: string;
          first_in: string | null;
          id: string;
          is_exception: boolean;
          last_out: string | null;
          punch_count: number;
          review_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: Database["public"]["Enums"]["attendance_status"];
          updated_at: string;
          worked_minutes: number;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          date: string;
          employee_id: string;
          first_in?: string | null;
          id?: string;
          is_exception?: boolean;
          last_out?: string | null;
          punch_count?: number;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status: Database["public"]["Enums"]["attendance_status"];
          updated_at?: string;
          worked_minutes?: number;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          date?: string;
          employee_id?: string;
          first_in?: string | null;
          id?: string;
          is_exception?: boolean;
          last_out?: string | null;
          punch_count?: number;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database["public"]["Enums"]["attendance_status"];
          updated_at?: string;
          worked_minutes?: number;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_days_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "attendance_days_reviewed_by_company_id_fkey";
            columns: ["reviewed_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      attendance_devices: {
        Row: {
          adapter: string;
          allowed_ips: unknown[] | null;
          company_id: string;
          created_at: string;
          id: string;
          last_seen_at: string | null;
          location: string | null;
          model: string | null;
          name: string;
          serial_number: string;
          status: Database["public"]["Enums"]["device_status"];
          timezone: string | null;
          updated_at: string;
          vendor: string | null;
        };
        ComputedFields: never;
        Insert: {
          adapter?: string;
          allowed_ips?: unknown[] | null;
          company_id: string;
          created_at?: string;
          id?: string;
          last_seen_at?: string | null;
          location?: string | null;
          model?: string | null;
          name: string;
          serial_number: string;
          status?: Database["public"]["Enums"]["device_status"];
          timezone?: string | null;
          updated_at?: string;
          vendor?: string | null;
        };
        Update: {
          adapter?: string;
          allowed_ips?: unknown[] | null;
          company_id?: string;
          created_at?: string;
          id?: string;
          last_seen_at?: string | null;
          location?: string | null;
          model?: string | null;
          name?: string;
          serial_number?: string;
          status?: Database["public"]["Enums"]["device_status"];
          timezone?: string | null;
          updated_at?: string;
          vendor?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_devices_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      attendance_punches: {
        Row: {
          company_id: string;
          created_at: string;
          created_by: string | null;
          device_id: string | null;
          device_pin: string | null;
          direction: Database["public"]["Enums"]["punch_direction"];
          employee_id: string | null;
          id: string;
          import_id: string | null;
          note: string | null;
          punched_at: string;
          raw: NonNullable<Json>;
          source: Database["public"]["Enums"]["punch_source"];
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          device_id?: string | null;
          device_pin?: string | null;
          direction?: Database["public"]["Enums"]["punch_direction"];
          employee_id?: string | null;
          id?: string;
          import_id?: string | null;
          note?: string | null;
          punched_at: string;
          raw?: NonNullable<Json>;
          source: Database["public"]["Enums"]["punch_source"];
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          device_id?: string | null;
          device_pin?: string | null;
          direction?: Database["public"]["Enums"]["punch_direction"];
          employee_id?: string | null;
          id?: string;
          import_id?: string | null;
          note?: string | null;
          punched_at?: string;
          raw?: NonNullable<Json>;
          source?: Database["public"]["Enums"]["punch_source"];
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_punches_created_by_company_id_fkey";
            columns: ["created_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "attendance_punches_device_id_company_id_fkey";
            columns: ["device_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "attendance_devices";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "attendance_punches_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "attendance_punches_import_id_company_id_fkey";
            columns: ["import_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "punch_imports";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "attendance_punches_voided_by_company_id_fkey";
            columns: ["voided_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      attendance_settings: {
        Row: {
          attendance_mode: Database["public"]["Enums"]["attendance_mode"];
          company_id: string;
          created_at: string;
          day_start_time: string;
          full_day_minutes: number;
          grace_minutes: number;
          half_day_minutes: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attendance_mode?: Database["public"]["Enums"]["attendance_mode"];
          company_id: string;
          created_at?: string;
          day_start_time?: string;
          full_day_minutes?: number;
          grace_minutes?: number;
          half_day_minutes?: number;
          updated_at?: string;
        };
        Update: {
          attendance_mode?: Database["public"]["Enums"]["attendance_mode"];
          company_id?: string;
          created_at?: string;
          day_start_time?: string;
          full_day_minutes?: number;
          grace_minutes?: number;
          half_day_minutes?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_settings_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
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
      city_tiers: {
        Row: {
          city: string;
          company_id: string;
          created_at: string;
          id: string;
          state: string | null;
          tier: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          city: string;
          company_id: string;
          created_at?: string;
          id?: string;
          state?: string | null;
          tier: number;
          updated_at?: string;
        };
        Update: {
          city?: string;
          company_id?: string;
          created_at?: string;
          id?: string;
          state?: string | null;
          tier?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "city_tiers_company_id_fkey";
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
      company_policies: {
        Row: {
          active: boolean;
          body: string;
          code: string;
          company_id: string;
          created_at: string;
          id: string;
          title: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          body: string;
          code: string;
          company_id: string;
          created_at?: string;
          id?: string;
          title: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          active?: boolean;
          body?: string;
          code?: string;
          company_id?: string;
          created_at?: string;
          id?: string;
          title?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "company_policies_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      correction_requests: {
        Row: {
          approver_id: string;
          company_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          employee_id: string;
          id: string;
          reason: string;
          status: Database["public"]["Enums"]["correction_status"];
          week_start: string;
        };
        ComputedFields: never;
        Insert: {
          approver_id: string;
          company_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          employee_id: string;
          id?: string;
          reason: string;
          status?: Database["public"]["Enums"]["correction_status"];
          week_start: string;
        };
        Update: {
          approver_id?: string;
          company_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          employee_id?: string;
          id?: string;
          reason?: string;
          status?: Database["public"]["Enums"]["correction_status"];
          week_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: "correction_requests_approver_id_company_id_fkey";
            columns: ["approver_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "correction_requests_decided_by_company_id_fkey";
            columns: ["decided_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "correction_requests_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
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
      device_user_map: {
        Row: {
          company_id: string;
          created_at: string;
          device_id: string | null;
          device_pin: string;
          employee_id: string;
          id: string;
          updated_at: string;
          valid_from: string;
          valid_to: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          device_id?: string | null;
          device_pin: string;
          employee_id: string;
          id?: string;
          updated_at?: string;
          valid_from?: string;
          valid_to?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          device_id?: string | null;
          device_pin?: string;
          employee_id?: string;
          id?: string;
          updated_at?: string;
          valid_from?: string;
          valid_to?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "device_user_map_device_id_company_id_fkey";
            columns: ["device_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "attendance_devices";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "device_user_map_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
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
      emergency_contacts: {
        Row: {
          archived_at: string | null;
          company_id: string;
          created_at: string;
          employee_id: string;
          id: string;
          name: string;
          phone: string;
          relationship: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          company_id: string;
          created_at?: string;
          employee_id: string;
          id?: string;
          name: string;
          phone: string;
          relationship: string;
        };
        Update: {
          archived_at?: string | null;
          company_id?: string;
          created_at?: string;
          employee_id?: string;
          id?: string;
          name?: string;
          phone?: string;
          relationship?: string;
        };
        Relationships: [
          {
            foreignKeyName: "emergency_contacts_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      employee_payroll_locks: {
        Row: {
          company_id: string;
          employee_id: string;
          locked_at: string;
          locked_by: string | null;
          locked_through: string;
          statement_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          employee_id: string;
          locked_at?: string;
          locked_by?: string | null;
          locked_through: string;
          statement_id: string;
        };
        Update: {
          company_id?: string;
          employee_id?: string;
          locked_at?: string;
          locked_by?: string | null;
          locked_through?: string;
          statement_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "employee_payroll_locks_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "employee_payroll_locks_locked_by_fkey";
            columns: ["locked_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "employee_payroll_locks_statement_id_company_id_fkey";
            columns: ["statement_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "fnf_statements";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      employee_private: {
        Row: {
          aadhaar_last4: string | null;
          address_current: string | null;
          address_permanent: string | null;
          bank_account: string | null;
          bank_account_last4: string | null;
          blood_group: string | null;
          company_id: string;
          created_at: string;
          date_of_birth: string | null;
          employee_id: string;
          esi_number: string | null;
          father_or_spouse_name: string | null;
          ifsc: string | null;
          international_worker: boolean;
          marital_status: string | null;
          pan: string | null;
          pan_last4: string | null;
          personal_email: string | null;
          previous_pf_member_id: string | null;
          uan: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          aadhaar_last4?: string | null;
          address_current?: string | null;
          address_permanent?: string | null;
          bank_account?: string | null;
          bank_account_last4?: string | null;
          blood_group?: string | null;
          company_id: string;
          created_at?: string;
          date_of_birth?: string | null;
          employee_id: string;
          esi_number?: string | null;
          father_or_spouse_name?: string | null;
          ifsc?: string | null;
          international_worker?: boolean;
          marital_status?: string | null;
          pan?: string | null;
          pan_last4?: string | null;
          personal_email?: string | null;
          previous_pf_member_id?: string | null;
          uan?: string | null;
          updated_at?: string;
        };
        Update: {
          aadhaar_last4?: string | null;
          address_current?: string | null;
          address_permanent?: string | null;
          bank_account?: string | null;
          bank_account_last4?: string | null;
          blood_group?: string | null;
          company_id?: string;
          created_at?: string;
          date_of_birth?: string | null;
          employee_id?: string;
          esi_number?: string | null;
          father_or_spouse_name?: string | null;
          ifsc?: string | null;
          international_worker?: boolean;
          marital_status?: string | null;
          pan?: string | null;
          pan_last4?: string | null;
          personal_email?: string | null;
          previous_pf_member_id?: string | null;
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
          contract_end: string | null;
          created_at: string;
          department_id: string | null;
          designation: string | null;
          employment_type: string;
          exit_date: string | null;
          grade: string | null;
          id: string;
          join_date: string;
          manager_id: string | null;
          membership_id: string;
          notice_days: number | null;
          photo_path: string | null;
          probation_end: string | null;
          skill_category: string | null;
          updated_at: string;
          work_state: string | null;
          work_week_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          company_id: string;
          contract_end?: string | null;
          created_at?: string;
          department_id?: string | null;
          designation?: string | null;
          employment_type?: string;
          exit_date?: string | null;
          grade?: string | null;
          id?: string;
          join_date: string;
          manager_id?: string | null;
          membership_id: string;
          notice_days?: number | null;
          photo_path?: string | null;
          probation_end?: string | null;
          skill_category?: string | null;
          updated_at?: string;
          work_state?: string | null;
          work_week_id?: string | null;
        };
        Update: {
          code?: string;
          company_id?: string;
          contract_end?: string | null;
          created_at?: string;
          department_id?: string | null;
          designation?: string | null;
          employment_type?: string;
          exit_date?: string | null;
          grade?: string | null;
          id?: string;
          join_date?: string;
          manager_id?: string | null;
          membership_id?: string;
          notice_days?: number | null;
          photo_path?: string | null;
          probation_end?: string | null;
          skill_category?: string | null;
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
      employment_history: {
        Row: {
          archived_at: string | null;
          company_id: string;
          created_at: string;
          designation: string | null;
          employee_id: string;
          employer: string;
          from_date: string;
          id: string;
          last_ctc: number | null;
          reason_for_leaving: string | null;
          to_date: string | null;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          company_id: string;
          created_at?: string;
          designation?: string | null;
          employee_id: string;
          employer: string;
          from_date: string;
          id?: string;
          last_ctc?: number | null;
          reason_for_leaving?: string | null;
          to_date?: string | null;
        };
        Update: {
          archived_at?: string | null;
          company_id?: string;
          created_at?: string;
          designation?: string | null;
          employee_id?: string;
          employer?: string;
          from_date?: string;
          id?: string;
          last_ctc?: number | null;
          reason_for_leaving?: string | null;
          to_date?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "employment_history_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      erasure_log: {
        Row: {
          company_id: string;
          employee_id: string;
          erased_at: string;
          erased_by: string | null;
          id: string;
          items: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          employee_id: string;
          erased_at?: string;
          erased_by?: string | null;
          id?: string;
          items: NonNullable<Json>;
        };
        Update: {
          company_id?: string;
          employee_id?: string;
          erased_at?: string;
          erased_by?: string | null;
          id?: string;
          items?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "erasure_log_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "erasure_log_erased_by_fkey";
            columns: ["erased_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      esi_coverage: {
        Row: {
          company_id: string;
          covered: boolean;
          created_at: string;
          decided_in_run: string | null;
          employee_id: string;
          period_start: string;
          wages: number;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          covered: boolean;
          created_at?: string;
          decided_in_run?: string | null;
          employee_id: string;
          period_start: string;
          wages: number;
        };
        Update: {
          company_id?: string;
          covered?: boolean;
          created_at?: string;
          decided_in_run?: string | null;
          employee_id?: string;
          period_start?: string;
          wages?: number;
        };
        Relationships: [
          {
            foreignKeyName: "esi_coverage_decided_in_run_company_id_fkey";
            columns: ["decided_in_run", "company_id"];
            isOneToOne: false;
            referencedRelation: "payroll_runs";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "esi_coverage_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      exit_interviews: {
        Row: {
          answers: NonNullable<Json>;
          company_id: string;
          conducted_by: string | null;
          conducted_on: string;
          created_at: string;
          id: string;
          separation_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          answers: NonNullable<Json>;
          company_id: string;
          conducted_by?: string | null;
          conducted_on: string;
          created_at?: string;
          id?: string;
          separation_id: string;
          updated_at?: string;
        };
        Update: {
          answers?: NonNullable<Json>;
          company_id?: string;
          conducted_by?: string | null;
          conducted_on?: string;
          created_at?: string;
          id?: string;
          separation_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "exit_interviews_conducted_by_fkey";
            columns: ["conducted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "exit_interviews_separation_id_company_id_fkey";
            columns: ["separation_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "separations";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      exit_settings: {
        Row: {
          company_id: string;
          created_at: string;
          default_notice_days: number;
          encashment_divisor: number;
          gratuity_round_half_year: boolean;
          optional_erase_after_months: number;
          retention_years: number;
          shortfall_basis: string;
          updated_at: string;
          withhold_relieving_letter: boolean;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          default_notice_days?: number;
          encashment_divisor?: number;
          gratuity_round_half_year?: boolean;
          optional_erase_after_months?: number;
          retention_years?: number;
          shortfall_basis?: string;
          updated_at?: string;
          withhold_relieving_letter?: boolean;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          default_notice_days?: number;
          encashment_divisor?: number;
          gratuity_round_half_year?: boolean;
          optional_erase_after_months?: number;
          retention_years?: number;
          shortfall_basis?: string;
          updated_at?: string;
          withhold_relieving_letter?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "exit_settings_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      exit_tasks: {
        Row: {
          auto: string | null;
          blocker: string | null;
          company_id: string;
          created_at: string;
          done_at: string | null;
          done_by: string | null;
          due_on: string;
          employee_id: string;
          id: string;
          note: string | null;
          owner: string;
          required: boolean;
          separation_id: string;
          sort: number;
          status: string;
          template_item_id: string | null;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          auto?: string | null;
          blocker?: string | null;
          company_id: string;
          created_at?: string;
          done_at?: string | null;
          done_by?: string | null;
          due_on: string;
          employee_id: string;
          id?: string;
          note?: string | null;
          owner: string;
          required: boolean;
          separation_id: string;
          sort?: number;
          status?: string;
          template_item_id?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          auto?: string | null;
          blocker?: string | null;
          company_id?: string;
          created_at?: string;
          done_at?: string | null;
          done_by?: string | null;
          due_on?: string;
          employee_id?: string;
          id?: string;
          note?: string | null;
          owner?: string;
          required?: boolean;
          separation_id?: string;
          sort?: number;
          status?: string;
          template_item_id?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "exit_tasks_done_by_fkey";
            columns: ["done_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "exit_tasks_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "exit_tasks_separation_id_company_id_fkey";
            columns: ["separation_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "separations";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "exit_tasks_template_item_id_fkey";
            columns: ["template_item_id"];
            isOneToOne: false;
            referencedRelation: "exit_template_items";
            referencedColumns: ["id"];
          },
        ];
      };
      exit_template_items: {
        Row: {
          active: boolean;
          auto: string | null;
          company_id: string;
          created_at: string;
          due_offset_days: number;
          id: string;
          owner: string;
          required: boolean;
          sort: number;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          auto?: string | null;
          company_id: string;
          created_at?: string;
          due_offset_days?: number;
          id?: string;
          owner: string;
          required?: boolean;
          sort?: number;
          title: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          auto?: string | null;
          company_id?: string;
          created_at?: string;
          due_offset_days?: number;
          id?: string;
          owner?: string;
          required?: boolean;
          sort?: number;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "exit_template_items_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_categories: {
        Row: {
          active: boolean;
          code: string;
          company_id: string;
          created_at: string;
          id: string;
          itc_eligible: boolean;
          kind: string;
          name: string;
          requires_receipt: boolean;
          tax_reviewed_on: string | null;
          taxable: boolean;
          travel: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          company_id: string;
          created_at?: string;
          id?: string;
          itc_eligible?: boolean;
          kind?: string;
          name: string;
          requires_receipt?: boolean;
          tax_reviewed_on?: string | null;
          taxable?: boolean;
          travel?: boolean;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          code?: string;
          company_id?: string;
          created_at?: string;
          id?: string;
          itc_eligible?: boolean;
          kind?: string;
          name?: string;
          requires_receipt?: boolean;
          tax_reviewed_on?: string | null;
          taxable?: boolean;
          travel?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "expense_categories_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_claims: {
        Row: {
          advance_id: string | null;
          approved_total: number | null;
          approver_id: string | null;
          company_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          employee_id: string;
          finance_at: string | null;
          finance_by: string | null;
          finance_note: string | null;
          id: string;
          payroll_adjustment_id: string | null;
          reimbursed_amount: number | null;
          reimbursed_on: string | null;
          reimbursed_via: string | null;
          reimbursement_ref: string | null;
          status: string;
          submitted_at: string | null;
          title: string;
          total: number;
          travel_request_id: string | null;
          updated_at: string;
          window_reopened_by: string | null;
          window_reopened_reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          advance_id?: string | null;
          approved_total?: number | null;
          approver_id?: string | null;
          company_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          employee_id: string;
          finance_at?: string | null;
          finance_by?: string | null;
          finance_note?: string | null;
          id?: string;
          payroll_adjustment_id?: string | null;
          reimbursed_amount?: number | null;
          reimbursed_on?: string | null;
          reimbursed_via?: string | null;
          reimbursement_ref?: string | null;
          status?: string;
          submitted_at?: string | null;
          title: string;
          total?: number;
          travel_request_id?: string | null;
          updated_at?: string;
          window_reopened_by?: string | null;
          window_reopened_reason?: string | null;
        };
        Update: {
          advance_id?: string | null;
          approved_total?: number | null;
          approver_id?: string | null;
          company_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          employee_id?: string;
          finance_at?: string | null;
          finance_by?: string | null;
          finance_note?: string | null;
          id?: string;
          payroll_adjustment_id?: string | null;
          reimbursed_amount?: number | null;
          reimbursed_on?: string | null;
          reimbursed_via?: string | null;
          reimbursement_ref?: string | null;
          status?: string;
          submitted_at?: string | null;
          title?: string;
          total?: number;
          travel_request_id?: string | null;
          updated_at?: string;
          window_reopened_by?: string | null;
          window_reopened_reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "expense_claims_advance_id_company_id_fkey";
            columns: ["advance_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "advances";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "expense_claims_approver_id_company_id_fkey";
            columns: ["approver_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "expense_claims_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_claims_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "expense_claims_finance_by_fkey";
            columns: ["finance_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_claims_payroll_adjustment_id_fkey";
            columns: ["payroll_adjustment_id"];
            isOneToOne: false;
            referencedRelation: "payroll_adjustments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expense_claims_travel_request_id_company_id_fkey";
            columns: ["travel_request_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "travel_requests";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "expense_claims_window_reopened_by_fkey";
            columns: ["window_reopened_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      expense_limits: {
        Row: {
          amount: number;
          category_id: string;
          city_tier: number | null;
          company_id: string;
          created_at: string;
          grade: string | null;
          id: string;
          per: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          category_id: string;
          city_tier?: number | null;
          company_id: string;
          created_at?: string;
          grade?: string | null;
          id?: string;
          per: string;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          category_id?: string;
          city_tier?: number | null;
          company_id?: string;
          created_at?: string;
          grade?: string | null;
          id?: string;
          per?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "expense_limits_category_id_company_id_fkey";
            columns: ["category_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "expense_categories";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      expense_lines: {
        Row: {
          amount: number;
          approved_amount: number | null;
          category_id: string;
          city: string | null;
          city_tier: number;
          claim_id: string;
          company_gstin_on_bill: boolean;
          company_id: string;
          created_at: string;
          description: string;
          gst_amount: number | null;
          id: string;
          invoice_no: string | null;
          justification: string | null;
          km: number | null;
          limit_amount: number | null;
          live: boolean;
          over_limit: boolean;
          project_id: string | null;
          receipt_hash: string | null;
          receipt_path: string | null;
          receipt_type: string | null;
          spent_on: string;
          units: number;
          updated_at: string;
          vehicle: string | null;
          vendor_gstin: string | null;
          vendor_name: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          approved_amount?: number | null;
          category_id: string;
          city?: string | null;
          city_tier: number;
          claim_id: string;
          company_gstin_on_bill?: boolean;
          company_id: string;
          created_at?: string;
          description: string;
          gst_amount?: number | null;
          id?: string;
          invoice_no?: string | null;
          justification?: string | null;
          km?: number | null;
          limit_amount?: number | null;
          live?: boolean;
          over_limit?: boolean;
          project_id?: string | null;
          receipt_hash?: string | null;
          receipt_path?: string | null;
          receipt_type?: string | null;
          spent_on: string;
          units?: number;
          updated_at?: string;
          vehicle?: string | null;
          vendor_gstin?: string | null;
          vendor_name?: string | null;
        };
        Update: {
          amount?: number;
          approved_amount?: number | null;
          category_id?: string;
          city?: string | null;
          city_tier?: number;
          claim_id?: string;
          company_gstin_on_bill?: boolean;
          company_id?: string;
          created_at?: string;
          description?: string;
          gst_amount?: number | null;
          id?: string;
          invoice_no?: string | null;
          justification?: string | null;
          km?: number | null;
          limit_amount?: number | null;
          live?: boolean;
          over_limit?: boolean;
          project_id?: string | null;
          receipt_hash?: string | null;
          receipt_path?: string | null;
          receipt_type?: string | null;
          spent_on?: string;
          units?: number;
          updated_at?: string;
          vehicle?: string | null;
          vendor_gstin?: string | null;
          vendor_name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "expense_lines_category_id_company_id_fkey";
            columns: ["category_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "expense_categories";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "expense_lines_claim_id_company_id_fkey";
            columns: ["claim_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "expense_claims";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "expense_lines_project_id_company_id_fkey";
            columns: ["project_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      expense_settings: {
        Row: {
          claim_window_days: number;
          company_gstins: NonNullable<Json>;
          company_id: string;
          created_at: string;
          mileage_rates: NonNullable<Json>;
          receipt_required_above: number;
          require_finance_check: boolean;
          trip_approval_required: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          claim_window_days?: number;
          company_gstins?: NonNullable<Json>;
          company_id: string;
          created_at?: string;
          mileage_rates?: NonNullable<Json>;
          receipt_required_above?: number;
          require_finance_check?: boolean;
          trip_approval_required?: boolean;
          updated_at?: string;
        };
        Update: {
          claim_window_days?: number;
          company_gstins?: NonNullable<Json>;
          company_id?: string;
          created_at?: string;
          mileage_rates?: NonNullable<Json>;
          receipt_required_above?: number;
          require_finance_check?: boolean;
          trip_approval_required?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "expense_settings_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      fnf_items: {
        Row: {
          amount: number;
          cancelled_at: string | null;
          company_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          label: string;
          reason: string;
          side: string;
          statement_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          cancelled_at?: string | null;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          label: string;
          reason: string;
          side: string;
          statement_id: string;
        };
        Update: {
          amount?: number;
          cancelled_at?: string | null;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          label?: string;
          reason?: string;
          side?: string;
          statement_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fnf_items_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fnf_items_statement_id_company_id_fkey";
            columns: ["statement_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "fnf_statements";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      fnf_lines: {
        Row: {
          amount: number;
          basis: string | null;
          code: string;
          company_id: string;
          id: string;
          label: string;
          side: string;
          sort: number;
          statement_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          basis?: string | null;
          code: string;
          company_id: string;
          id?: string;
          label: string;
          side: string;
          sort: number;
          statement_id: string;
        };
        Update: {
          amount?: number;
          basis?: string | null;
          code?: string;
          company_id?: string;
          id?: string;
          label?: string;
          side?: string;
          sort?: number;
          statement_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fnf_lines_statement_id_company_id_fkey";
            columns: ["statement_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "fnf_statements";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      fnf_statements: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          company_id: string;
          computed_at: string | null;
          computed_by: string | null;
          created_at: string;
          employee_id: string;
          final_month: string;
          gross_earnings: number | null;
          id: string;
          inputs_hash: string | null;
          last_day: string;
          net: number | null;
          other_due_date: string;
          paid_on: string | null;
          payment_reference: string | null;
          recover_separately: number | null;
          reimbursements: number | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          salary_included: boolean | null;
          separation_id: string;
          snapshot: Json | null;
          status: string;
          tds: number;
          total_deductions: number | null;
          updated_at: string;
          wages_due_date: string;
          wages_paid_on: string | null;
          wages_reference: string | null;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          company_id: string;
          computed_at?: string | null;
          computed_by?: string | null;
          created_at?: string;
          employee_id: string;
          final_month: string;
          gross_earnings?: number | null;
          id?: string;
          inputs_hash?: string | null;
          last_day: string;
          net?: number | null;
          other_due_date: string;
          paid_on?: string | null;
          payment_reference?: string | null;
          recover_separately?: number | null;
          reimbursements?: number | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          salary_included?: boolean | null;
          separation_id: string;
          snapshot?: Json | null;
          status?: string;
          tds?: number;
          total_deductions?: number | null;
          updated_at?: string;
          wages_due_date: string;
          wages_paid_on?: string | null;
          wages_reference?: string | null;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          company_id?: string;
          computed_at?: string | null;
          computed_by?: string | null;
          created_at?: string;
          employee_id?: string;
          final_month?: string;
          gross_earnings?: number | null;
          id?: string;
          inputs_hash?: string | null;
          last_day?: string;
          net?: number | null;
          other_due_date?: string;
          paid_on?: string | null;
          payment_reference?: string | null;
          recover_separately?: number | null;
          reimbursements?: number | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          salary_included?: boolean | null;
          separation_id?: string;
          snapshot?: Json | null;
          status?: string;
          tds?: number;
          total_deductions?: number | null;
          updated_at?: string;
          wages_due_date?: string;
          wages_paid_on?: string | null;
          wages_reference?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "fnf_statements_approved_by_company_id_fkey";
            columns: ["approved_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "fnf_statements_computed_by_company_id_fkey";
            columns: ["computed_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "fnf_statements_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "fnf_statements_reviewed_by_company_id_fkey";
            columns: ["reviewed_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "fnf_statements_separation_id_company_id_fkey";
            columns: ["separation_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "separations";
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
      import_templates: {
        Row: {
          active: boolean;
          column_mapping: NonNullable<Json>;
          company_id: string;
          created_at: string;
          date_format: string;
          file_type: string;
          id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          column_mapping: NonNullable<Json>;
          company_id: string;
          created_at?: string;
          date_format: string;
          file_type: string;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          column_mapping?: NonNullable<Json>;
          company_id?: string;
          created_at?: string;
          date_format?: string;
          file_type?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "import_templates_company_id_fkey";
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
      issued_letters: {
        Row: {
          acknowledged_at: string | null;
          company_id: string;
          created_at: string;
          document_id: string;
          employee_id: string;
          id: string;
          issued_at: string;
          issued_by: string | null;
          kind: string;
          reference_no: string;
          template_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          acknowledged_at?: string | null;
          company_id: string;
          created_at?: string;
          document_id: string;
          employee_id: string;
          id?: string;
          issued_at?: string;
          issued_by?: string | null;
          kind: string;
          reference_no: string;
          template_id?: string | null;
        };
        Update: {
          acknowledged_at?: string | null;
          company_id?: string;
          created_at?: string;
          document_id?: string;
          employee_id?: string;
          id?: string;
          issued_at?: string;
          issued_by?: string | null;
          kind?: string;
          reference_no?: string;
          template_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "issued_letters_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "issued_letters_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "issued_letters_issued_by_fkey";
            columns: ["issued_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "issued_letters_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "letter_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      leave_ledger: {
        Row: {
          company_id: string;
          created_at: string;
          created_by: string | null;
          delta: number;
          employee_id: string;
          id: number;
          kind: Database["public"]["Enums"]["leave_ledger_kind"];
          leave_type_id: string;
          leave_year: number;
          note: string | null;
          period: string | null;
          request_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          delta: number;
          employee_id: string;
          id?: never;
          kind: Database["public"]["Enums"]["leave_ledger_kind"];
          leave_type_id: string;
          leave_year: number;
          note?: string | null;
          period?: string | null;
          request_id?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          delta?: number;
          employee_id?: string;
          id?: never;
          kind?: Database["public"]["Enums"]["leave_ledger_kind"];
          leave_type_id?: string;
          leave_year?: number;
          note?: string | null;
          period?: string | null;
          request_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "leave_ledger_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "leave_ledger_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "leave_ledger_leave_type_id_company_id_fkey";
            columns: ["leave_type_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "leave_types";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "leave_ledger_request_id_company_id_fkey";
            columns: ["request_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "leave_requests";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      leave_request_days: {
        Row: {
          company_id: string;
          date: string;
          employee_id: string;
          fraction: number;
          leave_year: number;
          live: boolean;
          request_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          date: string;
          employee_id: string;
          fraction: number;
          leave_year: number;
          live?: boolean;
          request_id: string;
        };
        Update: {
          company_id?: string;
          date?: string;
          employee_id?: string;
          fraction?: number;
          leave_year?: number;
          live?: boolean;
          request_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "leave_request_days_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "leave_request_days_request_id_company_id_fkey";
            columns: ["request_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "leave_requests";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      leave_requests: {
        Row: {
          approver_id: string;
          cancelled_at: string | null;
          company_id: string;
          created_at: string;
          days: number;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          employee_id: string;
          from_date: string;
          from_half: string;
          id: string;
          leave_type_id: string;
          reason: string | null;
          status: Database["public"]["Enums"]["leave_status"];
          to_date: string;
          to_half: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approver_id: string;
          cancelled_at?: string | null;
          company_id: string;
          created_at?: string;
          days: number;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          employee_id: string;
          from_date: string;
          from_half?: string;
          id?: string;
          leave_type_id: string;
          reason?: string | null;
          status?: Database["public"]["Enums"]["leave_status"];
          to_date: string;
          to_half?: string;
          updated_at?: string;
        };
        Update: {
          approver_id?: string;
          cancelled_at?: string | null;
          company_id?: string;
          created_at?: string;
          days?: number;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          employee_id?: string;
          from_date?: string;
          from_half?: string;
          id?: string;
          leave_type_id?: string;
          reason?: string | null;
          status?: Database["public"]["Enums"]["leave_status"];
          to_date?: string;
          to_half?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "leave_requests_approver_id_company_id_fkey";
            columns: ["approver_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "leave_requests_decided_by_company_id_fkey";
            columns: ["decided_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "leave_requests_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "leave_requests_leave_type_id_company_id_fkey";
            columns: ["leave_type_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "leave_types";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      leave_types: {
        Row: {
          accrual: Database["public"]["Enums"]["leave_accrual"];
          active: boolean;
          allow_half_day: boolean;
          allow_negative: boolean;
          annual_quota: number;
          carry_forward_max: number;
          code: string;
          company_id: string;
          count_non_working_days: boolean;
          created_at: string;
          encash_on_exit: boolean;
          id: string;
          name: string;
          paid: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          accrual?: Database["public"]["Enums"]["leave_accrual"];
          active?: boolean;
          allow_half_day?: boolean;
          allow_negative?: boolean;
          annual_quota?: number;
          carry_forward_max?: number;
          code: string;
          company_id: string;
          count_non_working_days?: boolean;
          created_at?: string;
          encash_on_exit?: boolean;
          id?: string;
          name: string;
          paid?: boolean;
          updated_at?: string;
        };
        Update: {
          accrual?: Database["public"]["Enums"]["leave_accrual"];
          active?: boolean;
          allow_half_day?: boolean;
          allow_negative?: boolean;
          annual_quota?: number;
          carry_forward_max?: number;
          code?: string;
          company_id?: string;
          count_non_working_days?: boolean;
          created_at?: string;
          encash_on_exit?: boolean;
          id?: string;
          name?: string;
          paid?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "leave_types_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      letter_templates: {
        Row: {
          active: boolean;
          body: string;
          company_id: string;
          created_at: string;
          id: string;
          kind: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          body: string;
          company_id: string;
          created_at?: string;
          id?: string;
          kind: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          body?: string;
          company_id?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "letter_templates_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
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
      nominees: {
        Row: {
          archived_at: string | null;
          company_id: string;
          created_at: string;
          date_of_birth: string | null;
          employee_id: string;
          guardian_name: string | null;
          id: string;
          name: string;
          relationship: string;
          scheme: string;
          share_percent: number | null;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          company_id: string;
          created_at?: string;
          date_of_birth?: string | null;
          employee_id: string;
          guardian_name?: string | null;
          id?: string;
          name: string;
          relationship: string;
          scheme: string;
          share_percent?: number | null;
        };
        Update: {
          archived_at?: string | null;
          company_id?: string;
          created_at?: string;
          date_of_birth?: string | null;
          employee_id?: string;
          guardian_name?: string | null;
          id?: string;
          name?: string;
          relationship?: string;
          scheme?: string;
          share_percent?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "nominees_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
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
      onboarding_cases: {
        Row: {
          cancel_reason: string | null;
          company_id: string;
          completed_at: string | null;
          completed_by: string | null;
          created_at: string;
          employee_id: string;
          id: string;
          started_by: string | null;
          status: string;
          template_id: string | null;
          template_name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cancel_reason?: string | null;
          company_id: string;
          completed_at?: string | null;
          completed_by?: string | null;
          created_at?: string;
          employee_id: string;
          id?: string;
          started_by?: string | null;
          status?: string;
          template_id?: string | null;
          template_name: string;
          updated_at?: string;
        };
        Update: {
          cancel_reason?: string | null;
          company_id?: string;
          completed_at?: string | null;
          completed_by?: string | null;
          created_at?: string;
          employee_id?: string;
          id?: string;
          started_by?: string | null;
          status?: string;
          template_id?: string | null;
          template_name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "onboarding_cases_completed_by_fkey";
            columns: ["completed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "onboarding_cases_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "onboarding_cases_started_by_fkey";
            columns: ["started_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "onboarding_cases_template_id_company_id_fkey";
            columns: ["template_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "onboarding_templates";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      onboarding_settings: {
        Row: {
          company_id: string;
          created_at: string;
          invite_days_before: number;
          legal_name: string | null;
          registered_address: string | null;
          registration_no: string | null;
          signatory_designation: string | null;
          signatory_name: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          invite_days_before?: number;
          legal_name?: string | null;
          registered_address?: string | null;
          registration_no?: string | null;
          signatory_designation?: string | null;
          signatory_name?: string | null;
          updated_at?: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          invite_days_before?: number;
          legal_name?: string | null;
          registered_address?: string | null;
          registration_no?: string | null;
          signatory_designation?: string | null;
          signatory_name?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "onboarding_settings_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      onboarding_tasks: {
        Row: {
          case_id: string;
          company_id: string;
          completed_by: string | null;
          condition: string | null;
          created_at: string;
          document_id: string | null;
          document_type: string | null;
          due_on: string;
          employee_id: string;
          form_section: string | null;
          id: string;
          kind: string;
          last_reminded_on: string | null;
          letter_kind: string | null;
          note: string | null;
          owner: string;
          policy_code: string | null;
          reason: string | null;
          required: boolean;
          reviewed_at: string | null;
          reviewed_by: string | null;
          sort: number;
          status: string;
          submission_id: string | null;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          case_id: string;
          company_id: string;
          completed_by?: string | null;
          condition?: string | null;
          created_at?: string;
          document_id?: string | null;
          document_type?: string | null;
          due_on: string;
          employee_id: string;
          form_section?: string | null;
          id?: string;
          kind: string;
          last_reminded_on?: string | null;
          letter_kind?: string | null;
          note?: string | null;
          owner: string;
          policy_code?: string | null;
          reason?: string | null;
          required: boolean;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          sort?: number;
          status?: string;
          submission_id?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          case_id?: string;
          company_id?: string;
          completed_by?: string | null;
          condition?: string | null;
          created_at?: string;
          document_id?: string | null;
          document_type?: string | null;
          due_on?: string;
          employee_id?: string;
          form_section?: string | null;
          id?: string;
          kind?: string;
          last_reminded_on?: string | null;
          letter_kind?: string | null;
          note?: string | null;
          owner?: string;
          policy_code?: string | null;
          reason?: string | null;
          required?: boolean;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          sort?: number;
          status?: string;
          submission_id?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "onboarding_tasks_case_id_company_id_fkey";
            columns: ["case_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "onboarding_cases";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "onboarding_tasks_completed_by_fkey";
            columns: ["completed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "onboarding_tasks_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "onboarding_tasks_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "onboarding_tasks_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "onboarding_tasks_submission_id_company_id_fkey";
            columns: ["submission_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "profile_submissions";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      onboarding_template_items: {
        Row: {
          company_id: string;
          condition: string | null;
          created_at: string;
          document_type: string | null;
          due_offset_days: number;
          form_section: string | null;
          id: string;
          kind: string;
          letter_kind: string | null;
          owner: string;
          policy_code: string | null;
          required: boolean;
          sort: number;
          template_id: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          condition?: string | null;
          created_at?: string;
          document_type?: string | null;
          due_offset_days?: number;
          form_section?: string | null;
          id?: string;
          kind: string;
          letter_kind?: string | null;
          owner: string;
          policy_code?: string | null;
          required?: boolean;
          sort?: number;
          template_id: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          company_id?: string;
          condition?: string | null;
          created_at?: string;
          document_type?: string | null;
          due_offset_days?: number;
          form_section?: string | null;
          id?: string;
          kind?: string;
          letter_kind?: string | null;
          owner?: string;
          policy_code?: string | null;
          required?: boolean;
          sort?: number;
          template_id?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "onboarding_template_items_template_id_company_id_fkey";
            columns: ["template_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "onboarding_templates";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      onboarding_templates: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          id: string;
          is_default: boolean;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          name: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "onboarding_templates_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      payroll_adjustments: {
        Row: {
          amount: number;
          cancelled_at: string | null;
          cancelled_by: string | null;
          company_id: string;
          counts_as_wage: boolean;
          created_at: string;
          created_by: string | null;
          employee_id: string;
          id: string;
          label: string;
          month: string;
          paid_in_run: string | null;
          reason: string;
          settled_in_fnf: string | null;
          side: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          company_id: string;
          counts_as_wage?: boolean;
          created_at?: string;
          created_by?: string | null;
          employee_id: string;
          id?: string;
          label: string;
          month: string;
          paid_in_run?: string | null;
          reason: string;
          settled_in_fnf?: string | null;
          side: string;
        };
        Update: {
          amount?: number;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          company_id?: string;
          counts_as_wage?: boolean;
          created_at?: string;
          created_by?: string | null;
          employee_id?: string;
          id?: string;
          label?: string;
          month?: string;
          paid_in_run?: string | null;
          reason?: string;
          settled_in_fnf?: string | null;
          side?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payroll_adjustments_cancelled_by_company_id_fkey";
            columns: ["cancelled_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payroll_adjustments_created_by_company_id_fkey";
            columns: ["created_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payroll_adjustments_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payroll_adjustments_paid_in_run_company_id_fkey";
            columns: ["paid_in_run", "company_id"];
            isOneToOne: false;
            referencedRelation: "payroll_runs";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payroll_adjustments_settled_in_fnf_fkey";
            columns: ["settled_in_fnf"];
            isOneToOne: false;
            referencedRelation: "fnf_statements";
            referencedColumns: ["id"];
          },
        ];
      };
      payroll_items: {
        Row: {
          basis_days: number;
          company_id: string;
          created_at: string;
          deductions: number;
          employee_id: string;
          employer_cost: number;
          gross: number;
          id: string;
          lop_days: number;
          net: number;
          paid_days: number;
          pf_wage: number;
          run_id: string;
          snapshot: NonNullable<Json>;
          wages: number;
        };
        ComputedFields: never;
        Insert: {
          basis_days?: number;
          company_id: string;
          created_at?: string;
          deductions: number;
          employee_id: string;
          employer_cost: number;
          gross: number;
          id?: string;
          lop_days?: number;
          net: number;
          paid_days?: number;
          pf_wage?: number;
          run_id: string;
          snapshot: NonNullable<Json>;
          wages: number;
        };
        Update: {
          basis_days?: number;
          company_id?: string;
          created_at?: string;
          deductions?: number;
          employee_id?: string;
          employer_cost?: number;
          gross?: number;
          id?: string;
          lop_days?: number;
          net?: number;
          paid_days?: number;
          pf_wage?: number;
          run_id?: string;
          snapshot?: NonNullable<Json>;
          wages?: number;
        };
        Relationships: [
          {
            foreignKeyName: "payroll_items_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payroll_items_run_id_company_id_fkey";
            columns: ["run_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "payroll_runs";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      payroll_lines: {
        Row: {
          amount: number;
          code: string;
          company_id: string;
          id: string;
          item_id: string;
          label: string;
          side: Database["public"]["Enums"]["payroll_line_side"];
          sort: number;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          code: string;
          company_id: string;
          id?: string;
          item_id: string;
          label: string;
          side: Database["public"]["Enums"]["payroll_line_side"];
          sort?: number;
        };
        Update: {
          amount?: number;
          code?: string;
          company_id?: string;
          id?: string;
          item_id?: string;
          label?: string;
          side?: Database["public"]["Enums"]["payroll_line_side"];
          sort?: number;
        };
        Relationships: [
          {
            foreignKeyName: "payroll_lines_item_id_company_id_fkey";
            columns: ["item_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "payroll_items";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      payroll_month_locks: {
        Row: {
          company_id: string;
          locked_at: string;
          locked_by: string | null;
          month: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          locked_at?: string;
          locked_by?: string | null;
          month: string;
        };
        Update: {
          company_id?: string;
          locked_at?: string;
          locked_by?: string | null;
          month?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payroll_month_locks_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payroll_month_locks_locked_by_fkey";
            columns: ["locked_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      payroll_runs: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          company_id: string;
          computed_at: string | null;
          computed_by: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          inputs_hash: string | null;
          kind: Database["public"]["Enums"]["payroll_run_kind"];
          locked_at: string | null;
          month: string;
          paid_on: string | null;
          reopen_reason: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: Database["public"]["Enums"]["payroll_run_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          company_id: string;
          computed_at?: string | null;
          computed_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          inputs_hash?: string | null;
          kind?: Database["public"]["Enums"]["payroll_run_kind"];
          locked_at?: string | null;
          month: string;
          paid_on?: string | null;
          reopen_reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database["public"]["Enums"]["payroll_run_status"];
          updated_at?: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          company_id?: string;
          computed_at?: string | null;
          computed_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          inputs_hash?: string | null;
          kind?: Database["public"]["Enums"]["payroll_run_kind"];
          locked_at?: string | null;
          month?: string;
          paid_on?: string | null;
          reopen_reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: Database["public"]["Enums"]["payroll_run_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payroll_runs_approved_by_company_id_fkey";
            columns: ["approved_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payroll_runs_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payroll_runs_computed_by_company_id_fkey";
            columns: ["computed_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payroll_runs_created_by_company_id_fkey";
            columns: ["created_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "payroll_runs_reviewed_by_company_id_fkey";
            columns: ["reviewed_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      payroll_settings: {
        Row: {
          company_id: string;
          created_at: string;
          pf_on_full_wages: boolean;
          proration_basis: Database["public"]["Enums"]["proration_basis"];
          registrations: NonNullable<Json>;
          require_second_approver: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          pf_on_full_wages?: boolean;
          proration_basis?: Database["public"]["Enums"]["proration_basis"];
          registrations?: NonNullable<Json>;
          require_second_approver?: boolean;
          updated_at?: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          pf_on_full_wages?: boolean;
          proration_basis?: Database["public"]["Enums"]["proration_basis"];
          registrations?: NonNullable<Json>;
          require_second_approver?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payroll_settings_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "companies";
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
      policy_acknowledgements: {
        Row: {
          acknowledged_at: string;
          company_id: string;
          employee_id: string;
          id: string;
          policy_id: string;
        };
        ComputedFields: never;
        Insert: {
          acknowledged_at?: string;
          company_id: string;
          employee_id: string;
          id?: string;
          policy_id: string;
        };
        Update: {
          acknowledged_at?: string;
          company_id?: string;
          employee_id?: string;
          id?: string;
          policy_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "policy_acknowledgements_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "policy_acknowledgements_policy_id_company_id_fkey";
            columns: ["policy_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "company_policies";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      profile_submissions: {
        Row: {
          company_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          employee_id: string;
          id: string;
          note: string | null;
          payload: NonNullable<Json>;
          section: string;
          status: string;
          submitted_by: string | null;
          task_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          employee_id: string;
          id?: string;
          note?: string | null;
          payload: NonNullable<Json>;
          section: string;
          status?: string;
          submitted_by?: string | null;
          task_id?: string | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          employee_id?: string;
          id?: string;
          note?: string | null;
          payload?: NonNullable<Json>;
          section?: string;
          status?: string;
          submitted_by?: string | null;
          task_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "profile_submissions_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profile_submissions_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "profile_submissions_submitted_by_fkey";
            columns: ["submitted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profile_submissions_task_fk";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "onboarding_tasks";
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
      project_members: {
        Row: {
          added_at: string;
          company_id: string;
          employee_id: string;
          project_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          company_id: string;
          employee_id: string;
          project_id: string;
        };
        Update: {
          added_at?: string;
          company_id?: string;
          employee_id?: string;
          project_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_members_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "project_members_project_id_company_id_fkey";
            columns: ["project_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      projects: {
        Row: {
          code: string;
          company_id: string;
          created_at: string;
          description: string | null;
          end_date: string | null;
          id: string;
          name: string;
          owner_id: string;
          start_date: string | null;
          status: Database["public"]["Enums"]["project_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          company_id: string;
          created_at?: string;
          description?: string | null;
          end_date?: string | null;
          id?: string;
          name: string;
          owner_id: string;
          start_date?: string | null;
          status?: Database["public"]["Enums"]["project_status"];
          updated_at?: string;
        };
        Update: {
          code?: string;
          company_id?: string;
          created_at?: string;
          description?: string | null;
          end_date?: string | null;
          id?: string;
          name?: string;
          owner_id?: string;
          start_date?: string | null;
          status?: Database["public"]["Enums"]["project_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "projects_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "projects_owner_id_company_id_fkey";
            columns: ["owner_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      punch_imports: {
        Row: {
          company_id: string;
          created_at: string;
          device_id: string | null;
          file_hash: string;
          file_name: string;
          id: string;
          rows_added: number;
          rows_duplicate: number;
          rows_failed: number;
          rows_total: number;
          status: string;
          template_id: string | null;
          uploaded_by: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          device_id?: string | null;
          file_hash: string;
          file_name: string;
          id?: string;
          rows_added?: number;
          rows_duplicate?: number;
          rows_failed?: number;
          rows_total?: number;
          status?: string;
          template_id?: string | null;
          uploaded_by: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          device_id?: string | null;
          file_hash?: string;
          file_name?: string;
          id?: string;
          rows_added?: number;
          rows_duplicate?: number;
          rows_failed?: number;
          rows_total?: number;
          status?: string;
          template_id?: string | null;
          uploaded_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "punch_imports_device_id_company_id_fkey";
            columns: ["device_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "attendance_devices";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "punch_imports_template_id_company_id_fkey";
            columns: ["template_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "import_templates";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "punch_imports_uploaded_by_company_id_fkey";
            columns: ["uploaded_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      punch_requests: {
        Row: {
          company_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          direction: Database["public"]["Enums"]["punch_direction"];
          employee_id: string;
          id: string;
          punch_id: string | null;
          punched_at: string;
          reason: string;
          status: Database["public"]["Enums"]["correction_status"];
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          direction: Database["public"]["Enums"]["punch_direction"];
          employee_id: string;
          id?: string;
          punch_id?: string | null;
          punched_at: string;
          reason: string;
          status?: Database["public"]["Enums"]["correction_status"];
        };
        Update: {
          company_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          direction?: Database["public"]["Enums"]["punch_direction"];
          employee_id?: string;
          id?: string;
          punch_id?: string | null;
          punched_at?: string;
          reason?: string;
          status?: Database["public"]["Enums"]["correction_status"];
        };
        Relationships: [
          {
            foreignKeyName: "punch_requests_decided_by_company_id_fkey";
            columns: ["decided_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "punch_requests_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "punch_requests_punch_id_fkey";
            columns: ["punch_id"];
            isOneToOne: false;
            referencedRelation: "attendance_punches";
            referencedColumns: ["id"];
          },
        ];
      };
      retention_holds: {
        Row: {
          company_id: string;
          created_at: string;
          employee_id: string;
          erase_after: string;
          exit_date: string;
          id: string;
          optional_erase_after: string;
          optional_erased_at: string | null;
          reason: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          employee_id: string;
          erase_after: string;
          exit_date: string;
          id?: string;
          optional_erase_after: string;
          optional_erased_at?: string | null;
          reason: string;
          updated_at?: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          employee_id?: string;
          erase_after?: string;
          exit_date?: string;
          id?: string;
          optional_erase_after?: string;
          optional_erased_at?: string | null;
          reason?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "retention_holds_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      salary_components: {
        Row: {
          active: boolean;
          code: string;
          company_id: string;
          counts_as_wage: boolean;
          created_at: string;
          id: string;
          name: string;
          prorated: boolean;
          sort: number;
          type: Database["public"]["Enums"]["component_type"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          company_id: string;
          counts_as_wage?: boolean;
          created_at?: string;
          id?: string;
          name: string;
          prorated?: boolean;
          sort?: number;
          type: Database["public"]["Enums"]["component_type"];
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          code?: string;
          company_id?: string;
          counts_as_wage?: boolean;
          created_at?: string;
          id?: string;
          name?: string;
          prorated?: boolean;
          sort?: number;
          type?: Database["public"]["Enums"]["component_type"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "salary_components_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      salary_structures: {
        Row: {
          company_id: string;
          created_at: string;
          created_by: string | null;
          effective_from: string;
          employee_id: string;
          eps_eligible: boolean;
          esi_applicable: boolean;
          id: string;
          monthly_tds: number;
          note: string | null;
          pf_applicable: boolean;
          pf_full_wages: boolean;
          pt_category: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          effective_from: string;
          employee_id: string;
          eps_eligible?: boolean;
          esi_applicable?: boolean;
          id?: string;
          monthly_tds?: number;
          note?: string | null;
          pf_applicable?: boolean;
          pf_full_wages?: boolean;
          pt_category?: string;
          updated_at?: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          effective_from?: string;
          employee_id?: string;
          eps_eligible?: boolean;
          esi_applicable?: boolean;
          id?: string;
          monthly_tds?: number;
          note?: string | null;
          pf_applicable?: boolean;
          pf_full_wages?: boolean;
          pt_category?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "salary_structures_created_by_company_id_fkey";
            columns: ["created_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "salary_structures_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      separations: {
        Row: {
          approved_last_day: string | null;
          approver_id: string | null;
          cancel_reason: string | null;
          cleared_at: string | null;
          cleared_by: string | null;
          closed_at: string | null;
          company_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          employee_id: string;
          epf_exit_reason: string | null;
          exited_at: string | null;
          id: string;
          initiated_by: string | null;
          notice_days: number;
          notice_shortfall_days: number | null;
          reason_category: string;
          reason_text: string | null;
          rehire_eligible: boolean | null;
          replacement_manager_id: string | null;
          requested_last_day: string;
          shortfall_action: string | null;
          shortfall_note: string | null;
          status: string;
          submitted_on: string;
          type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approved_last_day?: string | null;
          approver_id?: string | null;
          cancel_reason?: string | null;
          cleared_at?: string | null;
          cleared_by?: string | null;
          closed_at?: string | null;
          company_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          employee_id: string;
          epf_exit_reason?: string | null;
          exited_at?: string | null;
          id?: string;
          initiated_by?: string | null;
          notice_days: number;
          notice_shortfall_days?: number | null;
          reason_category: string;
          reason_text?: string | null;
          rehire_eligible?: boolean | null;
          replacement_manager_id?: string | null;
          requested_last_day: string;
          shortfall_action?: string | null;
          shortfall_note?: string | null;
          status?: string;
          submitted_on: string;
          type: string;
          updated_at?: string;
        };
        Update: {
          approved_last_day?: string | null;
          approver_id?: string | null;
          cancel_reason?: string | null;
          cleared_at?: string | null;
          cleared_by?: string | null;
          closed_at?: string | null;
          company_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          employee_id?: string;
          epf_exit_reason?: string | null;
          exited_at?: string | null;
          id?: string;
          initiated_by?: string | null;
          notice_days?: number;
          notice_shortfall_days?: number | null;
          reason_category?: string;
          reason_text?: string | null;
          rehire_eligible?: boolean | null;
          replacement_manager_id?: string | null;
          requested_last_day?: string;
          shortfall_action?: string | null;
          shortfall_note?: string | null;
          status?: string;
          submitted_on?: string;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "separations_approver_id_company_id_fkey";
            columns: ["approver_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "separations_cleared_by_fkey";
            columns: ["cleared_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "separations_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "separations_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "separations_initiated_by_fkey";
            columns: ["initiated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "separations_replacement_manager_id_company_id_fkey";
            columns: ["replacement_manager_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      statutory_rules: {
        Row: {
          company_id: string | null;
          created_at: string;
          effective_from: string;
          id: string;
          recorded_by: string | null;
          state: string | null;
          type: string;
          updated_at: string;
          values: NonNullable<Json>;
          verification_note: string | null;
          verified_by: string | null;
          verified_on: string | null;
        };
        ComputedFields: never;
        Insert: {
          company_id?: string | null;
          created_at?: string;
          effective_from: string;
          id?: string;
          recorded_by?: string | null;
          state?: string | null;
          type: string;
          updated_at?: string;
          values: NonNullable<Json>;
          verification_note?: string | null;
          verified_by?: string | null;
          verified_on?: string | null;
        };
        Update: {
          company_id?: string | null;
          created_at?: string;
          effective_from?: string;
          id?: string;
          recorded_by?: string | null;
          state?: string | null;
          type?: string;
          updated_at?: string;
          values?: NonNullable<Json>;
          verification_note?: string | null;
          verified_by?: string | null;
          verified_on?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "statutory_rules_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "statutory_rules_recorded_by_fkey";
            columns: ["recorded_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      structure_lines: {
        Row: {
          company_id: string;
          component_id: string;
          monthly_amount: number;
          structure_id: string;
        };
        ComputedFields: never;
        Insert: {
          company_id: string;
          component_id: string;
          monthly_amount: number;
          structure_id: string;
        };
        Update: {
          company_id?: string;
          component_id?: string;
          monthly_amount?: number;
          structure_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "structure_lines_component_id_company_id_fkey";
            columns: ["component_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "salary_components";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "structure_lines_structure_id_company_id_fkey";
            columns: ["structure_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "salary_structures";
            referencedColumns: ["id", "company_id"];
          },
        ];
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
      task_attachments: {
        Row: {
          archived_at: string | null;
          company_id: string;
          content_type: string;
          created_at: string;
          id: string;
          name: string;
          size: number;
          storage_path: string;
          task_id: string;
          uploaded_by: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          company_id: string;
          content_type: string;
          created_at?: string;
          id?: string;
          name: string;
          size: number;
          storage_path: string;
          task_id: string;
          uploaded_by: string;
        };
        Update: {
          archived_at?: string | null;
          company_id?: string;
          content_type?: string;
          created_at?: string;
          id?: string;
          name?: string;
          size?: number;
          storage_path?: string;
          task_id?: string;
          uploaded_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_attachments_task_id_company_id_fkey";
            columns: ["task_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "task_attachments_uploaded_by_company_id_fkey";
            columns: ["uploaded_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      task_comments: {
        Row: {
          author_id: string;
          body: string;
          company_id: string;
          created_at: string;
          id: string;
          task_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id: string;
          body: string;
          company_id: string;
          created_at?: string;
          id?: string;
          task_id: string;
        };
        Update: {
          author_id?: string;
          body?: string;
          company_id?: string;
          created_at?: string;
          id?: string;
          task_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_comments_author_id_company_id_fkey";
            columns: ["author_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "task_comments_task_id_company_id_fkey";
            columns: ["task_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      tasks: {
        Row: {
          archived_at: string | null;
          assignee_id: string | null;
          blocked_reason: string | null;
          company_id: string;
          completed_at: string | null;
          created_at: string;
          created_by: string | null;
          description: string | null;
          due_date: string | null;
          estimate_minutes: number | null;
          id: string;
          priority: Database["public"]["Enums"]["task_priority"];
          project_id: string;
          status: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          assignee_id?: string | null;
          blocked_reason?: string | null;
          company_id: string;
          completed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          due_date?: string | null;
          estimate_minutes?: number | null;
          id?: string;
          priority?: Database["public"]["Enums"]["task_priority"];
          project_id: string;
          status?: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          assignee_id?: string | null;
          blocked_reason?: string | null;
          company_id?: string;
          completed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          due_date?: string | null;
          estimate_minutes?: number | null;
          id?: string;
          priority?: Database["public"]["Enums"]["task_priority"];
          project_id?: string;
          status?: Database["public"]["Enums"]["task_status"];
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_id_company_id_fkey";
            columns: ["assignee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "tasks_created_by_company_id_fkey";
            columns: ["created_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "tasks_project_id_company_id_fkey";
            columns: ["project_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      time_categories: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "time_categories_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      time_entries: {
        Row: {
          category_id: string | null;
          company_id: string;
          created_at: string;
          employee_id: string;
          id: string;
          minutes: number;
          note: string | null;
          task_id: string | null;
          timesheet_id: string;
          updated_at: string;
          work_date: string;
        };
        ComputedFields: never;
        Insert: {
          category_id?: string | null;
          company_id: string;
          created_at?: string;
          employee_id: string;
          id?: string;
          minutes: number;
          note?: string | null;
          task_id?: string | null;
          timesheet_id: string;
          updated_at?: string;
          work_date: string;
        };
        Update: {
          category_id?: string | null;
          company_id?: string;
          created_at?: string;
          employee_id?: string;
          id?: string;
          minutes?: number;
          note?: string | null;
          task_id?: string | null;
          timesheet_id?: string;
          updated_at?: string;
          work_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: "time_entries_category_id_company_id_fkey";
            columns: ["category_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "time_categories";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "time_entries_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "time_entries_task_id_company_id_fkey";
            columns: ["task_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "time_entries_timesheet_id_company_id_fkey";
            columns: ["timesheet_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "timesheets";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      timers: {
        Row: {
          category_id: string | null;
          company_id: string;
          employee_id: string;
          started_at: string;
          task_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          category_id?: string | null;
          company_id: string;
          employee_id: string;
          started_at?: string;
          task_id?: string | null;
        };
        Update: {
          category_id?: string | null;
          company_id?: string;
          employee_id?: string;
          started_at?: string;
          task_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "timers_category_id_company_id_fkey";
            columns: ["category_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "time_categories";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "timers_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "timers_task_id_company_id_fkey";
            columns: ["task_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      timesheets: {
        Row: {
          approver_id: string | null;
          company_id: string;
          correction_open: boolean;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          employee_id: string;
          id: string;
          status: Database["public"]["Enums"]["timesheet_status"];
          submitted_at: string | null;
          updated_at: string;
          week_start: string;
        };
        ComputedFields: never;
        Insert: {
          approver_id?: string | null;
          company_id: string;
          correction_open?: boolean;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          employee_id: string;
          id?: string;
          status?: Database["public"]["Enums"]["timesheet_status"];
          submitted_at?: string | null;
          updated_at?: string;
          week_start: string;
        };
        Update: {
          approver_id?: string | null;
          company_id?: string;
          correction_open?: boolean;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          employee_id?: string;
          id?: string;
          status?: Database["public"]["Enums"]["timesheet_status"];
          submitted_at?: string | null;
          updated_at?: string;
          week_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: "timesheets_approver_id_company_id_fkey";
            columns: ["approver_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "timesheets_decided_by_company_id_fkey";
            columns: ["decided_by", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "timesheets_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
        ];
      };
      travel_requests: {
        Row: {
          advance_requested: number | null;
          approver_id: string | null;
          company_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          depart_on: string;
          employee_id: string;
          estimated_cost: number | null;
          from_city: string;
          id: string;
          mode: string;
          project_id: string | null;
          purpose: string;
          return_on: string;
          status: string;
          to_city: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          advance_requested?: number | null;
          approver_id?: string | null;
          company_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          depart_on: string;
          employee_id: string;
          estimated_cost?: number | null;
          from_city: string;
          id?: string;
          mode: string;
          project_id?: string | null;
          purpose: string;
          return_on: string;
          status?: string;
          to_city: string;
          updated_at?: string;
        };
        Update: {
          advance_requested?: number | null;
          approver_id?: string | null;
          company_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          depart_on?: string;
          employee_id?: string;
          estimated_cost?: number | null;
          from_city?: string;
          id?: string;
          mode?: string;
          project_id?: string | null;
          purpose?: string;
          return_on?: string;
          status?: string;
          to_city?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "travel_requests_approver_id_company_id_fkey";
            columns: ["approver_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "memberships";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "travel_requests_decided_by_fkey";
            columns: ["decided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "travel_requests_employee_id_company_id_fkey";
            columns: ["employee_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "employees";
            referencedColumns: ["id", "company_id"];
          },
          {
            foreignKeyName: "travel_requests_project_id_company_id_fkey";
            columns: ["project_id", "company_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "company_id"];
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
      accept_separation: {
        Args: {
          p_last_day: string;
          p_note?: string;
          p_replacement_manager?: string;
          p_separation: string;
          p_shortfall_action?: string;
        };
        Returns: undefined;
      };
      acknowledge_asset: { Args: { p_assignment_id: string }; Returns: undefined };
      acknowledge_letter: { Args: { p_letter_id: string }; Returns: undefined };
      acknowledge_onboarding_task: { Args: { p_task_id: string }; Returns: undefined };
      add_fnf_item: {
        Args: { p_amount: number; p_label: string; p_reason: string; p_side: string; p_statement: string };
        Returns: string;
      };
      add_manual_punch: {
        Args: {
          p_direction: Database["public"]["Enums"]["punch_direction"];
          p_employee: string;
          p_reason: string;
          p_time: string;
        };
        Returns: string;
      };
      add_payroll_adjustment: {
        Args: {
          p_amount: number;
          p_counts_as_wage: boolean;
          p_employee: string;
          p_label: string;
          p_month: string;
          p_reason: string;
          p_side: string;
        };
        Returns: string;
      };
      adjust_leave_balance: {
        Args: { p_delta: number; p_employee: string; p_note: string; p_type: string; p_year: number };
        Returns: undefined;
      };
      apply_leave: {
        Args: {
          p_company: string;
          p_employee?: string;
          p_from: string;
          p_from_half?: string;
          p_reason?: string;
          p_to: string;
          p_to_half?: string;
          p_type: string;
        };
        Returns: string;
      };
      approve_fnf: { Args: { p_statement: string }; Returns: undefined };
      approve_payroll_run: { Args: { p_run: string }; Returns: undefined };
      approver_for: { Args: { p_employee_id: string }; Returns: string };
      assign_asset: {
        Args: {
          p_asset_id: string;
          p_assigned_on?: string;
          p_employee_id: string;
          p_expected_return?: string;
          p_request_id?: string;
        };
        Returns: string;
      };
      attach_expense_receipt: {
        Args: { p_hash: string; p_line_id: string; p_path: string; p_type: string };
        Returns: undefined;
      };
      attach_onboarding_document: {
        Args: { p_storage_path: string; p_task_id: string; p_title: string };
        Returns: string;
      };
      can_manage_project: { Args: { p_project: string }; Returns: boolean };
      can_read_company: { Args: { p_company_id: string }; Returns: boolean };
      can_see_project: { Args: { p_project: string }; Returns: boolean };
      cancel_asset_request: { Args: { p_request_id: string }; Returns: undefined };
      cancel_expense_claim: { Args: { p_claim_id: string }; Returns: undefined };
      cancel_fnf_item: { Args: { p_item: string }; Returns: undefined };
      cancel_leave: { Args: { p_request: string }; Returns: undefined };
      cancel_onboarding: { Args: { p_case_id: string; p_reason: string }; Returns: undefined };
      cancel_payroll_adjustment: { Args: { p_adjustment: string }; Returns: undefined };
      cancel_separation: { Args: { p_reason: string; p_separation: string }; Returns: undefined };
      cancel_travel_request: { Args: { p_request_id: string }; Returns: undefined };
      change_last_day: { Args: { p_last_day: string; p_reason: string; p_separation: string }; Returns: undefined };
      close_separation: {
        Args: { p_epf_exit_reason: string; p_rehire_eligible: boolean; p_separation: string };
        Returns: undefined;
      };
      commit_punch_import: {
        Args: {
          p_company: string;
          p_device: string;
          p_file_hash: string;
          p_file_name: string;
          p_rows: Json;
          p_rows_failed: number;
          p_rows_total: number;
          p_template: string;
        };
        Returns: Json;
      };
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
      complete_clearance: { Args: { p_separation: string }; Returns: undefined };
      complete_onboarding: { Args: { p_case_id: string }; Returns: undefined };
      complete_onboarding_task: { Args: { p_note?: string; p_task_id: string }; Returns: undefined };
      confirm_absence: {
        Args: { p_date: string; p_employee: string; p_fraction: number; p_reason: string };
        Returns: string;
      };
      consume_rate_limit: { Args: { p_key: string; p_max: number; p_window_seconds: number }; Returns: boolean };
      create_payroll_run: {
        Args: { p_company: string; p_kind?: Database["public"]["Enums"]["payroll_run_kind"]; p_month: string };
        Returns: string;
      };
      dashboard_admin: { Args: { p_company: string }; Returns: Json };
      deactivate_member: { Args: { p_membership_id: string; p_replacement_employee?: string }; Returns: undefined };
      decide_asset_recovery: {
        Args: { p_decision: string; p_month?: string; p_note?: string; p_recovery_id: string };
        Returns: undefined;
      };
      decide_asset_request: { Args: { p_approve: boolean; p_note?: string; p_request_id: string }; Returns: undefined };
      decide_expense_claim: {
        Args: { p_approve: boolean; p_claim_id: string; p_lines?: Json; p_note?: string };
        Returns: undefined;
      };
      decide_leave: { Args: { p_approve: boolean; p_note?: string; p_request: string }; Returns: undefined };
      decide_punch_request: { Args: { p_approve: boolean; p_note?: string; p_request: string }; Returns: undefined };
      decide_time_correction: { Args: { p_approve: boolean; p_note?: string; p_request: string }; Returns: undefined };
      decide_timesheet: { Args: { p_approve: boolean; p_note?: string; p_timesheet: string }; Returns: undefined };
      decide_travel_request: {
        Args: { p_approve: boolean; p_note?: string; p_request_id: string };
        Returns: undefined;
      };
      discard_timer: { Args: { p_company: string }; Returns: undefined };
      erase_optional_data: { Args: { p_employee: string }; Returns: Json };
      expected_minutes: {
        Args: { p_employee: string; p_from: string; p_to: string };
        Returns: {
          day: string;
          minutes: number;
        }[];
      };
      expense_limit_for: {
        Args: { p_category: string; p_grade: string; p_tier: number };
        Returns: {
          amount: number;
          per: string;
        }[];
      };
      expense_receipt_claimed: { Args: { p_company_id: string; p_hash: string }; Returns: boolean };
      export_employee_data: { Args: { p_employee: string }; Returns: Json };
      finance_check_claim: { Args: { p_claim_id: string; p_note?: string }; Returns: undefined };
      fnf_compute_inputs: { Args: { p_statement: string }; Returns: Json };
      fnf_inputs: { Args: { p_statement: string }; Returns: Json };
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
      import_assets: {
        Args: { p_commit: boolean; p_company_id: string; p_rows: Json };
        Returns: {
          field: string;
          message: string;
          row_no: number;
        }[];
      };
      import_employees: {
        Args: { p_commit: boolean; p_company_id: string; p_rows: Json };
        Returns: {
          field: string;
          message: string;
          row_no: number;
        }[];
      };
      ingest_device_punches: {
        Args: { p_ip: unknown; p_punches: Json; p_secret_hash: string; p_serial: string };
        Returns: Json;
      };
      is_company_admin: { Args: { p_company_id: string }; Returns: boolean };
      is_member: { Args: { p_company_id: string }; Returns: boolean };
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      issue_letter: {
        Args: {
          p_employee_id: string;
          p_kind: string;
          p_reference_no: string;
          p_storage_path: string;
          p_title: string;
        };
        Returns: string;
      };
      issue_travel_advance: {
        Args: { p_amount: number; p_issued_on: string; p_reference?: string; p_request_id: string };
        Returns: string;
      };
      leave_balances: {
        Args: { p_company: string; p_employee?: string; p_year?: number };
        Returns: {
          available: number;
          balance: number;
          code: string;
          leave_type_id: string;
          name: string;
          paid: boolean;
          pending: number;
        }[];
      };
      leave_days: {
        Args: {
          p_employee: string;
          p_from: string;
          p_from_half?: string;
          p_to: string;
          p_to_half?: string;
          p_type: string;
        };
        Returns: {
          day: string;
          fraction: number;
          leave_year: number;
        }[];
      };
      lock_payroll_run: { Args: { p_run: string }; Returns: undefined };
      manages: { Args: { p_employee_id: string }; Returns: boolean };
      mark_fnf_paid: {
        Args: { p_paid_on: string; p_part: string; p_reference: string; p_statement: string };
        Returns: undefined;
      };
      mark_payroll_paid: { Args: { p_paid_on: string; p_run: string }; Returns: undefined };
      missing_days: {
        Args: { p_company: string; p_from: string; p_to: string };
        Returns: {
          absence: boolean;
          day: string;
          employee_id: string;
          expected: number;
          full_name: string;
          logged: number;
        }[];
      };
      my_companies: {
        Args: Record<PropertyKey, never>;
        Returns: {
          company_id: string;
          company_status: Database["public"]["Enums"]["company_status"];
          name: string;
          pre_joining: boolean;
          role: Database["public"]["Enums"]["member_role"];
          slug: string;
          timezone: string;
        }[];
      };
      my_employee_id: { Args: { p_company_id: string }; Returns: string };
      my_onboarding_employee_id: { Args: { p_company_id: string }; Returns: string };
      my_role: { Args: { p_company_id: string }; Returns: Database["public"]["Enums"]["member_role"] };
      my_timesheet: { Args: { p_company: string; p_week_start: string }; Returns: string };
      onboarding_upload_allowed: { Args: { p_task_id: string }; Returns: boolean };
      payroll_blockers: {
        Args: { p_run: string };
        Returns: {
          code: string;
          detail: string;
          employee_id: string;
        }[];
      };
      payroll_compute_inputs: { Args: { p_run: string }; Returns: Json };
      payroll_inputs: { Args: { p_run: string }; Returns: Json };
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
      preview_punch_import: {
        Args: { p_company: string; p_device: string; p_file_hash: string; p_rows: Json };
        Returns: Json;
      };
      propose_asset_recovery: {
        Args: { p_amount: number; p_assignment_id: string; p_basis: string; p_kind: string; p_loss_amount: number };
        Returns: string;
      };
      rate_limit_exceeded: { Args: { p_key: string; p_max: number; p_window_seconds: number }; Returns: boolean };
      reassign_reports: { Args: { p_from_employee: string; p_to_employee: string }; Returns: number };
      rebuild_attendance: { Args: { p_company: string; p_from: string; p_to: string }; Returns: number };
      record_asset_event: {
        Args: {
          p_asset_id: string;
          p_cost?: number;
          p_kind: string;
          p_note?: string;
          p_on?: string;
          p_retired_reason?: string;
        };
        Returns: undefined;
      };
      record_audit_event: {
        Args: { p_action: string; p_company_id: string; p_details?: Json; p_entity: string; p_entity_id?: string };
        Returns: undefined;
      };
      record_separation: {
        Args: {
          p_employee: string;
          p_last_day: string;
          p_notice_days?: number;
          p_reason_category: string;
          p_reason_text?: string;
          p_shortfall_action?: string;
          p_shortfall_note?: string;
          p_submitted_on: string;
          p_type: string;
        };
        Returns: string;
      };
      refresh_exit_tasks: { Args: { p_separation: string }; Returns: undefined };
      register_device: {
        Args: {
          p_company: string;
          p_location?: string;
          p_model?: string;
          p_name: string;
          p_secret_hash: string;
          p_serial: string;
          p_timezone?: string;
          p_vendor?: string;
        };
        Returns: string;
      };
      reimburse_expense_claim: {
        Args: { p_claim_id: string; p_month?: string; p_reference?: string; p_via: string };
        Returns: number;
      };
      remove_expense_line: { Args: { p_line_id: string }; Returns: undefined };
      reopen_claim_window: { Args: { p_claim_id: string; p_reason: string }; Returns: undefined };
      reopen_payroll_run: { Args: { p_reason: string; p_run: string }; Returns: undefined };
      report_attendance: {
        Args: { p_company: string; p_from: string; p_to: string };
        Returns: {
          absence_days: number;
          employee_id: string;
          half_day: number;
          leave: number;
          missing_punch: number;
          no_punch: number;
          present: number;
          short: number;
          unreviewed: number;
          worked_minutes: number;
        }[];
      };
      report_estimates: {
        Args: { p_company: string; p_project?: string };
        Returns: {
          assignee_id: string;
          estimate_minutes: number;
          logged_minutes: number;
          project_code: string;
          project_id: string;
          status: string;
          task_id: string;
          task_title: string;
        }[];
      };
      report_leave_balances: {
        Args: { p_company: string; p_year?: number };
        Returns: {
          available: number;
          balance: number;
          code: string;
          employee_id: string;
          name: string;
          pending: number;
        }[];
      };
      report_time: {
        Args: { p_company: string; p_from: string; p_to: string };
        Returns: {
          category: string;
          employee_id: string;
          minutes: number;
          project_code: string;
          project_id: string;
          project_name: string;
        }[];
      };
      request_asset: { Args: { p_category_id: string; p_company_id: string; p_reason: string }; Returns: string };
      request_punch: {
        Args: {
          p_company: string;
          p_direction: Database["public"]["Enums"]["punch_direction"];
          p_reason: string;
          p_time: string;
        };
        Returns: string;
      };
      request_time_correction: { Args: { p_company: string; p_reason: string; p_week_start: string }; Returns: string };
      request_travel: {
        Args: {
          p_advance_requested?: number;
          p_company_id: string;
          p_depart_on: string;
          p_estimated_cost?: number;
          p_from_city: string;
          p_mode: string;
          p_project_id?: string;
          p_purpose: string;
          p_return_on: string;
          p_to_city: string;
        };
        Returns: string;
      };
      reset_rate_limit: { Args: { p_key: string }; Returns: undefined };
      respond_asset_recovery: { Args: { p_recovery_id: string; p_response: string }; Returns: undefined };
      return_asset: {
        Args: {
          p_assignment_id: string;
          p_condition: string;
          p_notes?: string;
          p_returned_on: string;
          p_wiped?: boolean;
        };
        Returns: string;
      };
      review_attendance_day: { Args: { p_absence?: number; p_day: string; p_note: string }; Returns: undefined };
      review_fnf: { Args: { p_statement: string }; Returns: undefined };
      review_onboarding_task: {
        Args: { p_confirm_masked?: boolean; p_decision: string; p_reason?: string; p_task_id: string };
        Returns: undefined;
      };
      review_payroll_run: { Args: { p_run: string }; Returns: undefined };
      revoke_absence: { Args: { p_absence: string; p_reason: string }; Returns: undefined };
      rotate_device_secret: { Args: { p_device: string; p_secret_hash: string }; Returns: undefined };
      run_leave_accrual: { Args: { p_as_of?: string; p_company: string }; Returns: number };
      run_leave_year_end: { Args: { p_closing_year: number; p_company: string }; Returns: number };
      save_exit_interview: {
        Args: { p_answers: Json; p_conducted_on: string; p_separation: string };
        Returns: undefined;
      };
      save_expense_claim: {
        Args: { p_claim_id: string; p_company_id: string; p_title: string; p_travel_request_id?: string };
        Returns: string;
      };
      save_expense_line: { Args: { p_claim_id: string; p_line: Json; p_line_id: string }; Returns: string };
      save_fnf_compute: {
        Args: { p_hash: string; p_lines: Json; p_snapshot: Json; p_statement: string; p_totals: Json };
        Returns: undefined;
      };
      save_onboarding_form: { Args: { p_payload: Json; p_task_id: string }; Returns: string };
      save_payroll_compute: { Args: { p_inputs_hash: string; p_items: Json; p_run: string }; Returns: number };
      save_salary_structure: {
        Args: {
          p_effective_from: string;
          p_employee: string;
          p_eps_eligible: boolean;
          p_esi_applicable: boolean;
          p_lines: Json;
          p_monthly_tds: number;
          p_note?: string;
          p_pf_applicable: boolean;
          p_pf_full_wages: boolean;
          p_pt_category: string;
        };
        Returns: string;
      };
      save_statutory_rule: {
        Args: { p_company: string; p_effective_from: string; p_state: string; p_type: string; p_values: Json };
        Returns: string;
      };
      save_time_cells: { Args: { p_cells: Json; p_timesheet: string }; Returns: number };
      set_default_work_week: { Args: { p_work_week_id: string }; Returns: undefined };
      set_fnf_tds: { Args: { p_statement: string; p_tds: number }; Returns: undefined };
      start_onboarding: { Args: { p_employee_id: string; p_template_id?: string }; Returns: string };
      start_timer: { Args: { p_category?: string; p_company: string; p_task?: string }; Returns: undefined };
      stop_timer: { Args: { p_company: string; p_segments?: Json }; Returns: number };
      submit_expense_claim: { Args: { p_claim_id: string }; Returns: undefined };
      submit_resignation: {
        Args: { p_company: string; p_last_day: string; p_reason_category: string; p_reason_text?: string };
        Returns: string;
      };
      submit_timesheet: { Args: { p_timesheet: string }; Returns: undefined };
      team_leave: {
        Args: { p_company: string; p_from: string; p_to: string };
        Returns: {
          day: string;
          employee_id: string;
          fraction: number;
          full_name: string;
          status: Database["public"]["Enums"]["leave_status"];
        }[];
      };
      team_workload: {
        Args: { p_company: string };
        Returns: {
          employee_id: string;
          estimate_minutes: number;
          full_name: string;
          open_tasks: number;
          overdue_tasks: number;
        }[];
      };
      timer_preview: {
        Args: { p_company: string };
        Returns: {
          minutes: number;
          work_date: string;
        }[];
      };
      update_exit_task: { Args: { p_note?: string; p_status: string; p_task: string }; Returns: undefined };
      verify_statutory_rule: {
        Args: { p_note?: string; p_rule: string; p_verified_by: string; p_verified_on: string };
        Returns: undefined;
      };
      void_punch: { Args: { p_punch: string; p_reason: string }; Returns: undefined };
      withdraw_separation: { Args: { p_separation: string }; Returns: undefined };
      withdraw_timesheet: { Args: { p_timesheet: string }; Returns: undefined };
      working_days: { Args: { p_employee_id: string; p_from: string; p_to: string }; Returns: string[] };
    };
    Enums: {
      attendance_mode: "timesheet_only" | "punches";
      attendance_status:
        "present" | "half_day" | "short" | "missing_punch" | "no_punch" | "leave" | "holiday" | "weekly_off";
      company_status: "active" | "suspended";
      component_type: "earning" | "deduction";
      correction_status: "submitted" | "approved" | "rejected";
      device_status: "pending" | "active" | "disabled";
      leave_accrual: "yearly" | "monthly";
      leave_ledger_kind:
        "opening" | "accrual" | "debit" | "reversal" | "carry_forward" | "lapse" | "adjustment" | "encashment";
      leave_status: "submitted" | "approved" | "rejected" | "cancelled";
      member_role: "admin" | "manager" | "member";
      membership_status: "invited" | "active" | "inactive" | "pre_joining";
      payroll_line_side: "earning" | "deduction" | "employer" | "reimbursement";
      payroll_run_kind: "regular" | "off_cycle";
      payroll_run_status: "draft" | "computed" | "reviewed" | "approved" | "paid" | "locked";
      project_status: "active" | "on_hold" | "closed";
      proration_basis: "calendar_days" | "working_days" | "fixed_30";
      punch_direction: "in" | "out" | "unknown";
      punch_source: "import" | "device" | "manual";
      task_priority: "low" | "medium" | "high";
      task_status: "todo" | "in_progress" | "in_review" | "done" | "blocked";
      timesheet_status: "draft" | "submitted" | "approved" | "returned";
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
      attendance_mode: ["timesheet_only", "punches"],
      attendance_status: [
        "present",
        "half_day",
        "short",
        "missing_punch",
        "no_punch",
        "leave",
        "holiday",
        "weekly_off",
      ],
      company_status: ["active", "suspended"],
      component_type: ["earning", "deduction"],
      correction_status: ["submitted", "approved", "rejected"],
      device_status: ["pending", "active", "disabled"],
      leave_accrual: ["yearly", "monthly"],
      leave_ledger_kind: [
        "opening",
        "accrual",
        "debit",
        "reversal",
        "carry_forward",
        "lapse",
        "adjustment",
        "encashment",
      ],
      leave_status: ["submitted", "approved", "rejected", "cancelled"],
      member_role: ["admin", "manager", "member"],
      membership_status: ["invited", "active", "inactive", "pre_joining"],
      payroll_line_side: ["earning", "deduction", "employer", "reimbursement"],
      payroll_run_kind: ["regular", "off_cycle"],
      payroll_run_status: ["draft", "computed", "reviewed", "approved", "paid", "locked"],
      project_status: ["active", "on_hold", "closed"],
      proration_basis: ["calendar_days", "working_days", "fixed_30"],
      punch_direction: ["in", "out", "unknown"],
      punch_source: ["import", "device", "manual"],
      task_priority: ["low", "medium", "high"],
      task_status: ["todo", "in_progress", "in_review", "done", "blocked"],
      timesheet_status: ["draft", "submitted", "approved", "returned"],
    },
  },
} as const;
