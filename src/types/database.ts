// Types of the Supabase database (schema public), generated from the live project.
// Do not edit by hand: regenerate with the Supabase CLI or the Supabase MCP after a migration.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      accident_files: {
        Row: {
          accident_id: string
          id: string
          kind: string
          mime_type: string
          name: string
          path: string
          size_bytes: number
          uploaded_at: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          accident_id: string
          id?: string
          kind: string
          mime_type: string
          name: string
          path: string
          size_bytes: number
          uploaded_at?: string
          uploaded_by?: string
        }
        Update: {
          accident_id?: string
          id?: string
          kind?: string
          mime_type?: string
          name?: string
          path?: string
          size_bytes?: number
          uploaded_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "accident_files_accident_id_fkey"
            columns: ["accident_id"]
            isOneToOne: false
            referencedRelation: "accident_log"
            referencedColumns: ["id"]
          },
        ]
      }
      accident_log: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          cnesst_claim: string | null
          corrective_actions: string | null
          created_at: string
          created_by: string
          description: string
          employee_id: string | null
          id: string
          kind: string
          location: string | null
          lost_days: number | null
          occurred_on: string
          occurred_time: string | null
          person_name: string
          severity: string
          status: string
          treatment: string | null
          updated_at: string
          witnesses: string | null
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          cnesst_claim?: string | null
          corrective_actions?: string | null
          created_at?: string
          created_by?: string
          description: string
          employee_id?: string | null
          id?: string
          kind?: string
          location?: string | null
          lost_days?: number | null
          occurred_on: string
          occurred_time?: string | null
          person_name: string
          severity?: string
          status?: string
          treatment?: string | null
          updated_at?: string
          witnesses?: string | null
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          cnesst_claim?: string | null
          corrective_actions?: string | null
          created_at?: string
          created_by?: string
          description?: string
          employee_id?: string | null
          id?: string
          kind?: string
          location?: string | null
          lost_days?: number | null
          occurred_on?: string
          occurred_time?: string | null
          person_name?: string
          severity?: string
          status?: string
          treatment?: string | null
          updated_at?: string
          witnesses?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accident_log_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          created_at: string
          details: NonNullable<Json>
          id: string
          job_id: string | null
          target_name: string | null
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          job_id?: string | null
          target_name?: string | null
          target_user_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          job_id?: string | null
          target_name?: string | null
          target_user_id?: string | null
        }
        Relationships: []
      }
      britton_overtime: {
        Row: {
          client_minutes: number
          company: string | null
          employee_name: string
          ended_at: string | null
          id: string
          imported_at: string
          imported_by: string | null
          job_date: string
          name_key: string
          note: string | null
          ot: string
          return_minutes: number
          total_minutes: number
        }
        ComputedFields: never
        Insert: {
          client_minutes: number
          company?: string | null
          employee_name: string
          ended_at?: string | null
          id?: string
          imported_at?: string
          imported_by?: string | null
          job_date: string
          name_key: string
          note?: string | null
          ot: string
          return_minutes: number
          total_minutes: number
        }
        Update: {
          client_minutes?: number
          company?: string | null
          employee_name?: string
          ended_at?: string | null
          id?: string
          imported_at?: string
          imported_by?: string | null
          job_date?: string
          name_key?: string
          note?: string | null
          ot?: string
          return_minutes?: number
          total_minutes?: number
        }
        Relationships: []
      }
      broadcast_recipients: {
        Row: {
          acknowledged_at: string | null
          broadcast_id: string
          employee_id: string
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          broadcast_id: string
          employee_id: string
          withdrawn_at?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          broadcast_id?: string
          employee_id?: string
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "broadcast_recipients_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "manager_broadcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broadcast_recipients_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      broadcast_revisions: {
        Row: {
          attachments: NonNullable<Json>
          body: string
          broadcast_id: string
          edited_at: string
          edited_by: string | null
          id: string
          reread: boolean
          reread_count: number
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          body: string
          broadcast_id: string
          edited_at?: string
          edited_by?: string | null
          id?: string
          reread?: boolean
          reread_count?: number
        }
        Update: {
          attachments?: NonNullable<Json>
          body?: string
          broadcast_id?: string
          edited_at?: string
          edited_by?: string | null
          id?: string
          reread?: boolean
          reread_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "broadcast_revisions_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "manager_broadcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broadcast_revisions_edited_by_fkey"
            columns: ["edited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ccq_rate_snapshots: {
        Row: {
          annex_id: string
          content_hash: string
          created_at: string
          fetched_at: string
          id: string
          occupation_id: string
          occupation_name: string | null
          rates_to_date: string
          raw_json: NonNullable<Json>
          sector_id: string
          sector_name: string | null
          skill_id: string
          skill_name: string | null
          source_url: string
        }
        ComputedFields: never
        Insert: {
          annex_id?: string
          content_hash: string
          created_at?: string
          fetched_at?: string
          id?: string
          occupation_id: string
          occupation_name?: string | null
          rates_to_date: string
          raw_json: NonNullable<Json>
          sector_id: string
          sector_name?: string | null
          skill_id: string
          skill_name?: string | null
          source_url: string
        }
        Update: {
          annex_id?: string
          content_hash?: string
          created_at?: string
          fetched_at?: string
          id?: string
          occupation_id?: string
          occupation_name?: string | null
          rates_to_date?: string
          raw_json?: NonNullable<Json>
          sector_id?: string
          sector_name?: string | null
          skill_id?: string
          skill_name?: string | null
          source_url?: string
        }
        Relationships: []
      }
      company_capture_settings: {
        Row: {
          birth_date_enabled: boolean
          ccq_card_enabled: boolean
          id: boolean
          union_association_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          birth_date_enabled?: boolean
          ccq_card_enabled?: boolean
          id?: boolean
          union_association_enabled?: boolean
          updated_at?: string
        }
        Update: {
          birth_date_enabled?: boolean
          ccq_card_enabled?: boolean
          id?: boolean
          union_association_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      company_holidays: {
        Row: {
          created_at: string
          holiday_date: string
          label: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          holiday_date: string
          label: string
        }
        Update: {
          created_at?: string
          holiday_date?: string
          label?: string
        }
        Relationships: []
      }
      company_time_settings: {
        Row: {
          anomaly_high_km: number
          anomaly_long_day_minutes: number
          daily_deadline: string
          id: boolean
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anomaly_high_km?: number
          anomaly_long_day_minutes?: number
          daily_deadline?: string
          id?: boolean
          timezone?: string
          updated_at?: string
        }
        Update: {
          anomaly_high_km?: number
          anomaly_long_day_minutes?: number
          daily_deadline?: string
          id?: boolean
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      conges_indemnity_rate: {
        Row: {
          effective_from: string | null
          id: boolean
          sick: number
          source: string | null
          statutory_holidays: number
          updated_at: string
          vacation: number
        }
        ComputedFields: never
        Insert: {
          effective_from?: string | null
          id?: boolean
          sick?: number
          source?: string | null
          statutory_holidays?: number
          updated_at?: string
          vacation?: number
        }
        Update: {
          effective_from?: string | null
          id?: boolean
          sick?: number
          source?: string | null
          statutory_holidays?: number
          updated_at?: string
          vacation?: number
        }
        Relationships: []
      }
      employee_activity_log: {
        Row: {
          created_at: string
          details: NonNullable<Json>
          event: string
          id: string
          job_id: string | null
          user_id: string
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: NonNullable<Json>
          event: string
          id?: string
          job_id?: string | null
          user_id: string
          user_name?: string | null
        }
        Update: {
          created_at?: string
          details?: NonNullable<Json>
          event?: string
          id?: string
          job_id?: string | null
          user_id?: string
          user_name?: string | null
        }
        Relationships: []
      }
      employee_form_access: {
        Row: {
          created_at: string
          employee_id: string
          form_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          form_id: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          form_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_form_access_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_form_access_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "employee_forms"
            referencedColumns: ["form_id"]
          },
        ]
      }
      employee_forms: {
        Row: {
          created_at: string
          employee_specific: boolean
          enabled: boolean
          form_id: string
          name_en: string | null
          name_fr: string | null
          sort_order: number
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_specific?: boolean
          enabled?: boolean
          form_id?: string
          name_en?: string | null
          name_fr?: string | null
          sort_order?: number
          updated_at?: string
          url?: string | null
        }
        Update: {
          created_at?: string
          employee_specific?: boolean
          enabled?: boolean
          form_id?: string
          name_en?: string | null
          name_fr?: string | null
          sort_order?: number
          updated_at?: string
          url?: string | null
        }
        Relationships: []
      }
      employee_group_members: {
        Row: {
          added_at: string
          group_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          group_id: string
          user_id: string
        }
        Update: {
          added_at?: string
          group_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "employee_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_group_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_groups: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_warehouse: boolean
          low_stock_alert: boolean
          name: string
          note: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_warehouse?: boolean
          low_stock_alert?: boolean
          name: string
          note?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_warehouse?: boolean
          low_stock_alert?: boolean
          name?: string
          note?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      employee_location_history: {
        Row: {
          created_at: string
          created_by: string | null
          effective_from: string
          id: string
          user_id: string
          warehouse_group_id: string | null
          zone_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          effective_from: string
          id?: string
          user_id: string
          warehouse_group_id?: string | null
          zone_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          effective_from?: string
          id?: string
          user_id?: string
          warehouse_group_id?: string | null
          zone_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_location_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_location_history_warehouse_group_id_fkey"
            columns: ["warehouse_group_id"]
            isOneToOne: false
            referencedRelation: "employee_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_location_history_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "work_zones"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_sensitive: {
        Row: {
          bank_secret_id: string | null
          nas_secret_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bank_secret_id?: string | null
          nas_secret_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          bank_secret_id?: string | null
          nas_secret_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_sensitive_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_tax_profiles: {
        Row: {
          ei_exempt: boolean
          federal_additional_tax: number
          fixed_pay_end: string | null
          fixed_pay_start: string | null
          fixed_weekly_hours: number | null
          forms_received_on: string | null
          quebec_additional_tax: number
          rrq_exempt: boolean
          td1_claim_amount: number | null
          tp1015_3_credits: number | null
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ei_exempt?: boolean
          federal_additional_tax?: number
          fixed_pay_end?: string | null
          fixed_pay_start?: string | null
          fixed_weekly_hours?: number | null
          forms_received_on?: string | null
          quebec_additional_tax?: number
          rrq_exempt?: boolean
          td1_claim_amount?: number | null
          tp1015_3_credits?: number | null
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          ei_exempt?: boolean
          federal_additional_tax?: number
          fixed_pay_end?: string | null
          fixed_pay_start?: string | null
          fixed_weekly_hours?: number | null
          forms_received_on?: string | null
          quebec_additional_tax?: number
          rrq_exempt?: boolean
          td1_claim_amount?: number | null
          tp1015_3_credits?: number | null
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_tax_profiles_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_tax_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_time_off: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          end_date: string | null
          end_time: string | null
          exception_dates: string[] | null
          id: string
          kind: string
          note: string | null
          start_date: string
          start_time: string | null
          user_id: string
          weekdays: number[] | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          end_time?: string | null
          exception_dates?: string[] | null
          id?: string
          kind?: string
          note?: string | null
          start_date: string
          start_time?: string | null
          user_id: string
          weekdays?: number[] | null
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          end_time?: string | null
          exception_dates?: string[] | null
          id?: string
          kind?: string
          note?: string | null
          start_date?: string
          start_time?: string | null
          user_id?: string
          weekdays?: number[] | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_time_off_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employer_contributions: {
        Row: {
          active: boolean
          code: string
          id: string
          label: string
          rate_apprenti_1: number
          rate_apprenti_2: number
          rate_apprenti_3: number
          rate_apprenti_4: number
          rate_compagnon: number
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          id?: string
          label: string
          rate_apprenti_1?: number
          rate_apprenti_2?: number
          rate_apprenti_3?: number
          rate_apprenti_4?: number
          rate_compagnon?: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          id?: string
          label?: string
          rate_apprenti_1?: number
          rate_apprenti_2?: number
          rate_apprenti_3?: number
          rate_apprenti_4?: number
          rate_compagnon?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      evidence_downloads: {
        Row: {
          bucket: string
          downloaded_at: string
          downloaded_by: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          downloaded_at?: string
          downloaded_by?: string
          storage_path: string
        }
        Update: {
          bucket?: string
          downloaded_at?: string
          downloaded_by?: string
          storage_path?: string
        }
        Relationships: []
      }
      expense_claims: {
        Row: {
          amount: number
          created_at: string
          description: string
          expense_date: string
          id: string
          paid_period_end: string | null
          receipt_paths: string[]
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewed_by_name: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          description: string
          expense_date: string
          id?: string
          paid_period_end?: string | null
          receipt_paths: string[]
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_name?: string | null
          status?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          description?: string
          expense_date?: string
          id?: string
          paid_period_end?: string | null
          receipt_paths?: string[]
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_by_name?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_claims_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_claims_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      foreman_report_reads: {
        Row: {
          manager_id: string
          read_at: string
          report_id: string
        }
        ComputedFields: never
        Insert: {
          manager_id?: string
          read_at?: string
          report_id: string
        }
        Update: {
          manager_id?: string
          read_at?: string
          report_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "foreman_report_reads_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "foreman_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      foreman_reports: {
        Row: {
          audited_name: string | null
          body: string
          created_at: string
          id: string
          job_id: string | null
          report_date: string
          return_reason: string | null
          returned_at: string | null
          returned_by: string | null
          returned_by_name: string | null
          submission_key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audited_name?: string | null
          body: string
          created_at?: string
          id?: string
          job_id?: string | null
          report_date: string
          return_reason?: string | null
          returned_at?: string | null
          returned_by?: string | null
          returned_by_name?: string | null
          submission_key: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          audited_name?: string | null
          body?: string
          created_at?: string
          id?: string
          job_id?: string | null
          report_date?: string
          return_reason?: string | null
          returned_at?: string | null
          returned_by?: string | null
          returned_by_name?: string | null
          submission_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "foreman_reports_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_alert_dismissals: {
        Row: {
          dismissed_at: string
          dismissed_by: string
          job_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          dismissed_at?: string
          dismissed_by: string
          job_date: string
          user_id: string
        }
        Update: {
          dismissed_at?: string
          dismissed_by?: string
          job_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_alert_dismissals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_items: {
        Row: {
          code: string
          created_at: string
          expires_at: string
          id: string
          job_date: string
          name: string
          quantity: number | null
          section: string
          slot: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          expires_at: string
          id?: string
          job_date: string
          name: string
          quantity?: number | null
          section?: string
          slot: number
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          expires_at?: string
          id?: string
          job_date?: string
          name?: string
          quantity?: number | null
          section?: string
          slot?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_min_ratios: {
        Row: {
          code: string
          group_id: string
          name: string
          per_employee: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          group_id: string
          name: string
          per_employee: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string
          group_id?: string
          name?: string
          per_employee?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_min_ratios_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "employee_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_reading_log: {
        Row: {
          complement_tried: boolean
          created_at: string
          id: string
          job_date: string
          lines_expected: number | null
          lines_missing: number | null
          lines_read: number | null
          lines_unreadable: number | null
          reading_known: boolean
          reading_state: string | null
          step_block: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          complement_tried?: boolean
          created_at?: string
          id?: string
          job_date: string
          lines_expected?: number | null
          lines_missing?: number | null
          lines_read?: number | null
          lines_unreadable?: number | null
          reading_known?: boolean
          reading_state?: string | null
          step_block?: string | null
          user_id: string
        }
        Update: {
          complement_tried?: boolean
          created_at?: string
          id?: string
          job_date?: string
          lines_expected?: number | null
          lines_missing?: number | null
          lines_read?: number | null
          lines_unreadable?: number | null
          reading_known?: boolean
          reading_state?: string | null
          step_block?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_reading_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_screenshots: {
        Row: {
          created_at: string
          defective_total: number | null
          expires_at: string
          id: string
          job_date: string
          list_total: number | null
          ocr_status: string
          slot: number
          storage_path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          defective_total?: number | null
          expires_at: string
          id?: string
          job_date: string
          list_total?: number | null
          ocr_status?: string
          slot: number
          storage_path: string
          user_id: string
        }
        Update: {
          created_at?: string
          defective_total?: number | null
          expires_at?: string
          id?: string
          job_date?: string
          list_total?: number | null
          ocr_status?: string
          slot?: number
          storage_path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_screenshots_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      job_entry_sources: {
        Row: {
          created_at: string
          job_id: string
          source: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          job_id: string
          source: string
          user_id: string
        }
        Update: {
          created_at?: string
          job_id?: string
          source?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_entry_sources_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: true
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      job_entry_unlocks: {
        Row: {
          created_at: string
          created_by: string
          id: string
          job_date: string
          reason: string | null
          unlocked_until: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
          job_date: string
          reason?: string | null
          unlocked_until?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          job_date?: string
          reason?: string | null
          unlocked_until?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_entry_unlocks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_entry_unlocks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      job_installed_items: {
        Row: {
          code: string | null
          created_at: string
          done: number
          from_capture: boolean
          id: string
          job_date: string
          job_id: string
          missing: number | null
          name: string
          planned: number
          position: number
          shortfall: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          done: number
          from_capture?: boolean
          id?: string
          job_date: string
          job_id: string
          missing?: number | null
          name: string
          planned: number
          position: number
          shortfall?: string | null
          user_id: string
        }
        Update: {
          code?: string | null
          created_at?: string
          done?: number
          from_capture?: boolean
          id?: string
          job_date?: string
          job_id?: string
          missing?: number | null
          name?: string
          planned?: number
          position?: number
          shortfall?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_installed_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_installed_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      job_items_captures: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          job_date: string
          job_id: string
          purged_at: string | null
          size_bytes: number
          storage_path: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          job_date: string
          job_id: string
          purged_at?: string | null
          size_bytes: number
          storage_path?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          job_date?: string
          job_id?: string
          purged_at?: string | null
          size_bytes?: number
          storage_path?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_items_captures_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_items_captures_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          arrivee: string | null
          correction_requested_at: string | null
          depart: string | null
          depart_fold: number | null
          employee_confirmed_at: string | null
          ended_at: string | null
          exported_at: string | null
          exported_by: string | null
          exported_to_sheet: boolean
          fin: string | null
          fin_fold: number | null
          hourly_rate_snapshot: number | null
          hours_confirmed_at: string | null
          hours_confirmed_by_name: string | null
          id: string
          job_date: string
          km_aller: number | null
          km_rate_snapshot: number | null
          km_retour: number
          km_total: number
          locked: boolean
          manager_entry_at: string | null
          manager_entry_by: string | null
          manager_entry_by_name: string | null
          manager_entry_note: string | null
          manager_entry_reminded_at: string | null
          meal_claim_captured: boolean
          ot: string | null
          overtime_evidence_captured: boolean
          parking_receipt_captured: boolean
          return_time_minutes: number
          sector: string
          shift: string
          started_at: string | null
          status: string
          submission_key: string | null
          team_leader_premium_snapshot: number | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          arrivee?: string | null
          correction_requested_at?: string | null
          depart?: string | null
          depart_fold?: number | null
          employee_confirmed_at?: string | null
          ended_at?: string | null
          exported_at?: string | null
          exported_by?: string | null
          exported_to_sheet?: boolean
          fin?: string | null
          fin_fold?: number | null
          hourly_rate_snapshot?: number | null
          hours_confirmed_at?: string | null
          hours_confirmed_by_name?: string | null
          id?: string
          job_date: string
          km_aller?: number | null
          km_rate_snapshot?: number | null
          km_retour?: number
          km_total?: number
          locked?: boolean
          manager_entry_at?: string | null
          manager_entry_by?: string | null
          manager_entry_by_name?: string | null
          manager_entry_note?: string | null
          manager_entry_reminded_at?: string | null
          meal_claim_captured?: boolean
          ot?: string | null
          overtime_evidence_captured?: boolean
          parking_receipt_captured?: boolean
          return_time_minutes?: number
          sector?: string
          shift?: string
          started_at?: string | null
          status?: string
          submission_key?: string | null
          team_leader_premium_snapshot?: number | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          arrivee?: string | null
          correction_requested_at?: string | null
          depart?: string | null
          depart_fold?: number | null
          employee_confirmed_at?: string | null
          ended_at?: string | null
          exported_at?: string | null
          exported_by?: string | null
          exported_to_sheet?: boolean
          fin?: string | null
          fin_fold?: number | null
          hourly_rate_snapshot?: number | null
          hours_confirmed_at?: string | null
          hours_confirmed_by_name?: string | null
          id?: string
          job_date?: string
          km_aller?: number | null
          km_rate_snapshot?: number | null
          km_retour?: number
          km_total?: number
          locked?: boolean
          manager_entry_at?: string | null
          manager_entry_by?: string | null
          manager_entry_by_name?: string | null
          manager_entry_note?: string | null
          manager_entry_reminded_at?: string | null
          meal_claim_captured?: boolean
          ot?: string | null
          overtime_evidence_captured?: boolean
          parking_receipt_captured?: boolean
          return_time_minutes?: number
          sector?: string
          shift?: string
          started_at?: string | null
          status?: string
          submission_key?: string | null
          team_leader_premium_snapshot?: number | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jobs_exported_by_fkey"
            columns: ["exported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      manager_broadcasts: {
        Row: {
          attachments: NonNullable<Json>
          audience: string
          body: string
          created_at: string
          edited_at: string | null
          edited_by: string | null
          id: string
          image_path: string | null
          kind: string | null
          meta: NonNullable<Json>
          scheduled_for: string | null
          scheduled_push_at: string | null
          sender_id: string | null
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          audience?: string
          body: string
          created_at?: string
          edited_at?: string | null
          edited_by?: string | null
          id?: string
          image_path?: string | null
          kind?: string | null
          meta?: NonNullable<Json>
          scheduled_for?: string | null
          scheduled_push_at?: string | null
          sender_id?: string | null
        }
        Update: {
          attachments?: NonNullable<Json>
          audience?: string
          body?: string
          created_at?: string
          edited_at?: string | null
          edited_by?: string | null
          id?: string
          image_path?: string | null
          kind?: string | null
          meta?: NonNullable<Json>
          scheduled_for?: string | null
          scheduled_push_at?: string | null
          sender_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "manager_broadcasts_edited_by_fkey"
            columns: ["edited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_broadcasts_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      manager_note_reads: {
        Row: {
          note_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          note_id: string
          read_at?: string
          user_id?: string
        }
        Update: {
          note_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manager_note_reads_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "manager_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      manager_note_replies: {
        Row: {
          body: string
          created_at: string
          id: string
          note_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          note_id: string
          user_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          note_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manager_note_replies_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "manager_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      manager_notes: {
        Row: {
          body: string
          created_at: string
          done_at: string | null
          done_by: string | null
          id: string
          remind_at: string | null
          shared: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          done_at?: string | null
          done_by?: string | null
          id?: string
          remind_at?: string | null
          shared?: boolean
          updated_at?: string
          user_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          done_at?: string | null
          done_by?: string | null
          id?: string
          remind_at?: string | null
          shared?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      manager_notification_reads: {
        Row: {
          manager_id: string
          notification_id: string
          read_at: string
        }
        ComputedFields: never
        Insert: {
          manager_id: string
          notification_id: string
          read_at?: string
        }
        Update: {
          manager_id?: string
          notification_id?: string
          read_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manager_notification_reads_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_notification_reads_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "manager_notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      manager_notifications: {
        Row: {
          changes: Json | null
          created_at: string
          daily_minutes: number
          employee_id: string
          evidence_id: string | null
          id: string
          job_id: string | null
          meal_claim_id: string | null
          parking_receipt_id: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          changes?: Json | null
          created_at?: string
          daily_minutes: number
          employee_id: string
          evidence_id?: string | null
          id?: string
          job_id?: string | null
          meal_claim_id?: string | null
          parking_receipt_id?: string | null
          type?: string
        }
        Update: {
          changes?: Json | null
          created_at?: string
          daily_minutes?: number
          employee_id?: string
          evidence_id?: string | null
          id?: string
          job_id?: string | null
          meal_claim_id?: string | null
          parking_receipt_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "manager_notifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_notifications_evidence_id_fkey"
            columns: ["evidence_id"]
            isOneToOne: false
            referencedRelation: "overtime_evidence"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_notifications_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_notifications_meal_claim_id_fkey"
            columns: ["meal_claim_id"]
            isOneToOne: false
            referencedRelation: "meal_claims"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_notifications_parking_receipt_id_fkey"
            columns: ["parking_receipt_id"]
            isOneToOne: false
            referencedRelation: "parking_receipts"
            referencedColumns: ["id"]
          },
        ]
      }
      manager_page_views: {
        Row: {
          last_at: string
          page: string
          tab: string
          user_id: string
          view_day: string
          views: number
        }
        ComputedFields: never
        Insert: {
          last_at?: string
          page: string
          tab?: string
          user_id: string
          view_day: string
          views?: number
        }
        Update: {
          last_at?: string
          page?: string
          tab?: string
          user_id?: string
          view_day?: string
          views?: number
        }
        Relationships: []
      }
      meal_claims: {
        Row: {
          amount: number
          created_at: string
          daily_work_minutes: number
          id: string
          job_date: string
          job_id: string
          payroll_treatment: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          storage_path: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          daily_work_minutes: number
          id?: string
          job_date: string
          job_id: string
          payroll_treatment?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          storage_path?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          daily_work_minutes?: number
          id?: string
          job_date?: string
          job_id?: string
          payroll_treatment?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          storage_path?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_claims_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_claims_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_claims_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      message_recipients: {
        Row: {
          created_at: string
          delivered_at: string | null
          delivery_status: string
          employee_id: string | null
          error: string | null
          id: string
          message_id: string
          name: string | null
          phone: string | null
          provider_sid: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivered_at?: string | null
          delivery_status?: string
          employee_id?: string | null
          error?: string | null
          id?: string
          message_id: string
          name?: string | null
          phone?: string | null
          provider_sid?: string | null
        }
        Update: {
          created_at?: string
          delivered_at?: string | null
          delivery_status?: string
          employee_id?: string | null
          error?: string | null
          id?: string
          message_id?: string
          name?: string | null
          phone?: string | null
          provider_sid?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "message_recipients_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_recipients_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          channel: string
          created_at: string
          error: string | null
          id: string
          provider: string | null
          recipient_count: number
          segment_count: number
          sender_id: string
          sender_name: string | null
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          body: string
          channel?: string
          created_at?: string
          error?: string | null
          id?: string
          provider?: string | null
          recipient_count?: number
          segment_count?: number
          sender_id: string
          sender_name?: string | null
          sent_at?: string | null
          status?: string
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          error?: string | null
          id?: string
          provider?: string | null
          recipient_count?: number
          segment_count?: number
          sender_id?: string
          sender_name?: string | null
          sent_at?: string | null
          status?: string
        }
        Relationships: []
      }
      month_end_inventory_files: {
        Row: {
          expires_at: string
          id: string
          purged_at: string | null
          request_id: string
          size_bytes: number
          storage_path: string | null
          uploaded_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          id?: string
          purged_at?: string | null
          request_id: string
          size_bytes: number
          storage_path?: string | null
          uploaded_at?: string
          user_id: string
        }
        Update: {
          expires_at?: string
          id?: string
          purged_at?: string | null
          request_id?: string
          size_bytes?: number
          storage_path?: string | null
          uploaded_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "month_end_inventory_files_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "month_end_inventory_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      month_end_inventory_requests: {
        Row: {
          created_at: string
          id: string
          round_id: string
          submitted_at: string | null
          user_id: string
          waive_reason: string | null
          waived_at: string | null
          waived_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          round_id: string
          submitted_at?: string | null
          user_id: string
          waive_reason?: string | null
          waived_at?: string | null
          waived_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          round_id?: string
          submitted_at?: string | null
          user_id?: string
          waive_reason?: string | null
          waived_at?: string | null
          waived_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "month_end_inventory_requests_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "month_end_inventory_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "month_end_inventory_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      month_end_inventory_rounds: {
        Row: {
          created_at: string
          created_by: string
          due_date: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          due_date: string
          id?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          due_date?: string
          id?: string
        }
        Relationships: []
      }
      month_end_inventory_settings: {
        Row: {
          id: boolean
          retention_days: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          retention_days?: number
          updated_at?: string
        }
        Update: {
          id?: boolean
          retention_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      note_files: {
        Row: {
          file_name: string
          foreman_report_id: string | null
          id: string
          manager_note_id: string | null
          path: string
          size_bytes: number
          uploaded_at: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          file_name: string
          foreman_report_id?: string | null
          id?: string
          manager_note_id?: string | null
          path: string
          size_bytes: number
          uploaded_at?: string
          uploaded_by?: string
        }
        Update: {
          file_name?: string
          foreman_report_id?: string | null
          id?: string
          manager_note_id?: string | null
          path?: string
          size_bytes?: number
          uploaded_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "note_files_foreman_report_id_fkey"
            columns: ["foreman_report_id"]
            isOneToOne: false
            referencedRelation: "foreman_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_files_manager_note_id_fkey"
            columns: ["manager_note_id"]
            isOneToOne: false
            referencedRelation: "manager_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      overtime_evidence: {
        Row: {
          created_at: string
          daily_minutes: number
          declared_ot: string | null
          expires_at: string
          form_kind: string | null
          id: string
          job_date: string
          job_id: string
          not_needed_at: string | null
          ocr_attempts: number
          ocr_last_try_at: string | null
          ocr_next_try_at: string | null
          ocr_status: string
          ocr_text: string | null
          proof_client_minutes: number | null
          proof_ot: string | null
          proof_read_at: string | null
          proof_return_minutes: number | null
          storage_path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_minutes: number
          declared_ot?: string | null
          expires_at: string
          form_kind?: string | null
          id?: string
          job_date: string
          job_id: string
          not_needed_at?: string | null
          ocr_attempts?: number
          ocr_last_try_at?: string | null
          ocr_next_try_at?: string | null
          ocr_status?: string
          ocr_text?: string | null
          proof_client_minutes?: number | null
          proof_ot?: string | null
          proof_read_at?: string | null
          proof_return_minutes?: number | null
          storage_path: string
          user_id: string
        }
        Update: {
          created_at?: string
          daily_minutes?: number
          declared_ot?: string | null
          expires_at?: string
          form_kind?: string | null
          id?: string
          job_date?: string
          job_id?: string
          not_needed_at?: string | null
          ocr_attempts?: number
          ocr_last_try_at?: string | null
          ocr_next_try_at?: string | null
          ocr_status?: string
          ocr_text?: string | null
          proof_client_minutes?: number | null
          proof_ot?: string | null
          proof_read_at?: string | null
          proof_return_minutes?: number | null
          storage_path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "overtime_evidence_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_evidence_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      overtime_reading_log: {
        Row: {
          circles: NonNullable<Json>
          corrected_at: string | null
          corrected_by: string | null
          corrected_client: number | null
          corrected_return: number | null
          created_at: string
          evidence_id: string
          form_kind: string | null
          lines: NonNullable<Json>
          read_client: number | null
          read_return: number | null
          reads: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          circles?: NonNullable<Json>
          corrected_at?: string | null
          corrected_by?: string | null
          corrected_client?: number | null
          corrected_return?: number | null
          created_at?: string
          evidence_id: string
          form_kind?: string | null
          lines?: NonNullable<Json>
          read_client?: number | null
          read_return?: number | null
          reads?: number
          updated_at?: string
        }
        Update: {
          circles?: NonNullable<Json>
          corrected_at?: string | null
          corrected_by?: string | null
          corrected_client?: number | null
          corrected_return?: number | null
          created_at?: string
          evidence_id?: string
          form_kind?: string | null
          lines?: NonNullable<Json>
          read_client?: number | null
          read_return?: number | null
          reads?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "overtime_reading_log_evidence_id_fkey"
            columns: ["evidence_id"]
            isOneToOne: true
            referencedRelation: "overtime_evidence"
            referencedColumns: ["id"]
          },
        ]
      }
      overtime_settings: {
        Row: {
          auto_return_wrong_proof: boolean
          evidence_retention_days: number
          id: boolean
          minute_edit_enabled: boolean
          send_back_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_return_wrong_proof?: boolean
          evidence_retention_days?: number
          id?: boolean
          minute_edit_enabled?: boolean
          send_back_enabled?: boolean
          updated_at?: string
        }
        Update: {
          auto_return_wrong_proof?: boolean
          evidence_retention_days?: number
          id?: boolean
          minute_edit_enabled?: boolean
          send_back_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      parking_receipts: {
        Row: {
          amount: number
          claimed_amount: number | null
          created_at: string
          expires_at: string | null
          extra_storage_paths: string[]
          id: string
          job_date: string
          job_id: string
          pictures_purged_at: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          storage_path: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          claimed_amount?: number | null
          created_at?: string
          expires_at?: string | null
          extra_storage_paths?: string[]
          id?: string
          job_date: string
          job_id: string
          pictures_purged_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          storage_path?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          claimed_amount?: number | null
          created_at?: string
          expires_at?: string | null
          extra_storage_paths?: string[]
          id?: string
          job_date?: string
          job_id?: string
          pictures_purged_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          storage_path?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "parking_receipts_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: true
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parking_receipts_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parking_receipts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_bonuses: {
        Row: {
          amount: number
          created_at: string
          reason: string
          updated_at: string
          updated_by: string | null
          user_id: string
          week_end: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          reason: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
          week_end: string
        }
        Update: {
          amount?: number
          created_at?: string
          reason?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          week_end?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_bonuses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_employer_settings: {
        Row: {
          annual_payroll_estimate: number | null
          cnesst_rate_per_100: number | null
          cnesst_year: number | null
          deposit_bank: string | null
          deposit_data_centre: string | null
          deposit_file_number: number
          deposit_originator_id: string | null
          deposit_return_account: string | null
          deposit_return_institution: string | null
          deposit_return_transit: string | null
          deposit_short_name: string | null
          fss_category: string
          id: boolean
          rbq_number: string | null
          stub_address: string | null
          stub_phone: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          annual_payroll_estimate?: number | null
          cnesst_rate_per_100?: number | null
          cnesst_year?: number | null
          deposit_bank?: string | null
          deposit_data_centre?: string | null
          deposit_file_number?: number
          deposit_originator_id?: string | null
          deposit_return_account?: string | null
          deposit_return_institution?: string | null
          deposit_return_transit?: string | null
          deposit_short_name?: string | null
          fss_category?: string
          id?: boolean
          rbq_number?: string | null
          stub_address?: string | null
          stub_phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          annual_payroll_estimate?: number | null
          cnesst_rate_per_100?: number | null
          cnesst_year?: number | null
          deposit_bank?: string | null
          deposit_data_centre?: string | null
          deposit_file_number?: number
          deposit_originator_id?: string | null
          deposit_return_account?: string | null
          deposit_return_institution?: string | null
          deposit_return_transit?: string | null
          deposit_short_name?: string | null
          fss_category?: string
          id?: boolean
          rbq_number?: string | null
          stub_address?: string | null
          stub_phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payroll_employer_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_hour_adjustments: {
        Row: {
          created_at: string
          km: number
          ot15_minutes: number
          ot20_minutes: number
          reason: string
          regular_minutes: number
          return_minutes: number
          updated_at: string
          updated_by: string | null
          user_id: string
          week_end: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          km?: number
          ot15_minutes?: number
          ot20_minutes?: number
          reason: string
          regular_minutes?: number
          return_minutes?: number
          updated_at?: string
          updated_by?: string | null
          user_id: string
          week_end: string
        }
        Update: {
          created_at?: string
          km?: number
          ot15_minutes?: number
          ot20_minutes?: number
          reason?: string
          regular_minutes?: number
          return_minutes?: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          week_end?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_hour_adjustments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_ledger_backup_20261219: {
        Row: {
          boss_approved: boolean | null
          boss_approved_at: string | null
          boss_approved_by: string | null
          ccq_benefits_advantage: number | null
          ccq_benefits_deduction: number | null
          ccq_levy: number | null
          ccq_taxable_benefit: number | null
          double_time: number | null
          ei_employee: number | null
          federal_tax: number | null
          gross_income: number | null
          hours_ytd: number | null
          imported_talon: Json | null
          insurable_income_ei: number | null
          insurable_income_rqap: number | null
          insurance_sales_tax: number | null
          km_indemnity: number | null
          labour_standards_income: number | null
          medic_insurance: number | null
          other_income: number | null
          pensionable_income_rrq: number | null
          period_end: string | null
          period_start: string | null
          quebec_tax: number | null
          regular_earnings: number | null
          rqap_employee: number | null
          rrq_employee: number | null
          rrq2_employee: number | null
          safety_equipment: number | null
          talon_seq: number | null
          tax_year: number | null
          union_dues: number | null
          union_education_fund: number | null
          updated_at: string | null
          user_id: string | null
          vacances_ccq: number | null
          vacation_pay: number | null
        }
        ComputedFields: never
        Insert: {
          boss_approved?: boolean | null
          boss_approved_at?: string | null
          boss_approved_by?: string | null
          ccq_benefits_advantage?: number | null
          ccq_benefits_deduction?: number | null
          ccq_levy?: number | null
          ccq_taxable_benefit?: number | null
          double_time?: number | null
          ei_employee?: number | null
          federal_tax?: number | null
          gross_income?: number | null
          hours_ytd?: number | null
          imported_talon?: Json | null
          insurable_income_ei?: number | null
          insurable_income_rqap?: number | null
          insurance_sales_tax?: number | null
          km_indemnity?: number | null
          labour_standards_income?: number | null
          medic_insurance?: number | null
          other_income?: number | null
          pensionable_income_rrq?: number | null
          period_end?: string | null
          period_start?: string | null
          quebec_tax?: number | null
          regular_earnings?: number | null
          rqap_employee?: number | null
          rrq_employee?: number | null
          rrq2_employee?: number | null
          safety_equipment?: number | null
          talon_seq?: number | null
          tax_year?: number | null
          union_dues?: number | null
          union_education_fund?: number | null
          updated_at?: string | null
          user_id?: string | null
          vacances_ccq?: number | null
          vacation_pay?: number | null
        }
        Update: {
          boss_approved?: boolean | null
          boss_approved_at?: string | null
          boss_approved_by?: string | null
          ccq_benefits_advantage?: number | null
          ccq_benefits_deduction?: number | null
          ccq_levy?: number | null
          ccq_taxable_benefit?: number | null
          double_time?: number | null
          ei_employee?: number | null
          federal_tax?: number | null
          gross_income?: number | null
          hours_ytd?: number | null
          imported_talon?: Json | null
          insurable_income_ei?: number | null
          insurable_income_rqap?: number | null
          insurance_sales_tax?: number | null
          km_indemnity?: number | null
          labour_standards_income?: number | null
          medic_insurance?: number | null
          other_income?: number | null
          pensionable_income_rrq?: number | null
          period_end?: string | null
          period_start?: string | null
          quebec_tax?: number | null
          regular_earnings?: number | null
          rqap_employee?: number | null
          rrq_employee?: number | null
          rrq2_employee?: number | null
          safety_equipment?: number | null
          talon_seq?: number | null
          tax_year?: number | null
          union_dues?: number | null
          union_education_fund?: number | null
          updated_at?: string | null
          user_id?: string | null
          vacances_ccq?: number | null
          vacation_pay?: number | null
        }
        Relationships: []
      }
      payroll_period_ledger: {
        Row: {
          boss_approved: boolean
          boss_approved_at: string | null
          boss_approved_by: string | null
          ccq_benefits_advantage: number
          ccq_benefits_deduction: number
          ccq_levy: number
          ccq_taxable_benefit: number
          double_time: number
          ei_employee: number
          expense_claim_ids: string[]
          federal_tax: number
          gross_income: number
          hours_ytd: number
          imported_talon: Json | null
          insurable_income_ei: number
          insurable_income_rqap: number
          insurance_sales_tax: number
          km_indemnity: number
          labour_standards_income: number
          medic_insurance: number
          other_income: number
          pensionable_income_rrq: number
          period_end: string
          period_start: string | null
          quebec_tax: number
          regular_earnings: number
          rqap_employee: number
          rrq_employee: number
          rrq2_employee: number
          safety_equipment: number
          talon_seq: number | null
          tax_year: number
          union_dues: number
          union_education_fund: number
          updated_at: string
          user_id: string
          vacances_ccq: number
          vacation_pay: number
        }
        ComputedFields: never
        Insert: {
          boss_approved?: boolean
          boss_approved_at?: string | null
          boss_approved_by?: string | null
          ccq_benefits_advantage?: number
          ccq_benefits_deduction?: number
          ccq_levy?: number
          ccq_taxable_benefit?: number
          double_time?: number
          ei_employee?: number
          expense_claim_ids?: string[]
          federal_tax?: number
          gross_income?: number
          hours_ytd?: number
          imported_talon?: Json | null
          insurable_income_ei?: number
          insurable_income_rqap?: number
          insurance_sales_tax?: number
          km_indemnity?: number
          labour_standards_income?: number
          medic_insurance?: number
          other_income?: number
          pensionable_income_rrq?: number
          period_end: string
          period_start?: string | null
          quebec_tax?: number
          regular_earnings?: number
          rqap_employee?: number
          rrq_employee?: number
          rrq2_employee?: number
          safety_equipment?: number
          talon_seq?: number | null
          tax_year: number
          union_dues?: number
          union_education_fund?: number
          updated_at?: string
          user_id: string
          vacances_ccq?: number
          vacation_pay?: number
        }
        Update: {
          boss_approved?: boolean
          boss_approved_at?: string | null
          boss_approved_by?: string | null
          ccq_benefits_advantage?: number
          ccq_benefits_deduction?: number
          ccq_levy?: number
          ccq_taxable_benefit?: number
          double_time?: number
          ei_employee?: number
          expense_claim_ids?: string[]
          federal_tax?: number
          gross_income?: number
          hours_ytd?: number
          imported_talon?: Json | null
          insurable_income_ei?: number
          insurable_income_rqap?: number
          insurance_sales_tax?: number
          km_indemnity?: number
          labour_standards_income?: number
          medic_insurance?: number
          other_income?: number
          pensionable_income_rrq?: number
          period_end?: string
          period_start?: string | null
          quebec_tax?: number
          regular_earnings?: number
          rqap_employee?: number
          rrq_employee?: number
          rrq2_employee?: number
          safety_equipment?: number
          talon_seq?: number | null
          tax_year?: number
          union_dues?: number
          union_education_fund?: number
          updated_at?: string
          user_id?: string
          vacances_ccq?: number
          vacation_pay?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_period_ledger_boss_approved_by_fkey"
            columns: ["boss_approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_period_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_rates: {
        Row: {
          effective_from: string
          note: string | null
          rate_key: string
          updated_at: string
          updated_by: string | null
          value: number
        }
        ComputedFields: never
        Insert: {
          effective_from: string
          note?: string | null
          rate_key: string
          updated_at?: string
          updated_by?: string | null
          value: number
        }
        Update: {
          effective_from?: string
          note?: string | null
          rate_key?: string
          updated_at?: string
          updated_by?: string | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_rates_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_rules: {
        Row: {
          appendix: string | null
          approved_at: string | null
          approved_by: string | null
          created_at: string
          effective_from: string
          effective_to: string | null
          examples: NonNullable<Json>
          exceptions: NonNullable<Json>
          id: string
          parameters: NonNullable<Json>
          rule_code: string
          schedule_type: string | null
          sector: string | null
          source_document: string | null
          source_section: string | null
          status: string
          title: string
          trade: string | null
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          appendix?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          effective_from: string
          effective_to?: string | null
          examples?: NonNullable<Json>
          exceptions?: NonNullable<Json>
          id?: string
          parameters?: NonNullable<Json>
          rule_code: string
          schedule_type?: string | null
          sector?: string | null
          source_document?: string | null
          source_section?: string | null
          status?: string
          title: string
          trade?: string | null
          updated_at?: string
          version?: number
        }
        Update: {
          appendix?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          examples?: NonNullable<Json>
          exceptions?: NonNullable<Json>
          id?: string
          parameters?: NonNullable<Json>
          rule_code?: string
          schedule_type?: string | null
          sector?: string | null
          source_document?: string | null
          source_section?: string | null
          status?: string
          title?: string
          trade?: string | null
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      payroll_stub_emails: {
        Row: {
          created_at: string
          email: string
          error: string | null
          finished_at: string | null
          id: string
          period_end: string
          sent_by: string | null
          status: string
          talon_hash: string
          user_id: string
        }
        Insert: {
          created_at?: string
          email: string
          error?: string | null
          finished_at?: string | null
          id?: string
          period_end: string
          sent_by?: string | null
          status?: string
          talon_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          period_end?: string
          sent_by?: string | null
          status?: string
          talon_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_stub_emails_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_stub_emails_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_ytd: {
        Row: {
          as_of_date: string | null
          ccq_benefits_advantage: number
          ccq_benefits_deduction: number
          ccq_levy: number
          ccq_taxable_benefit: number
          double_time: number
          ei_employee: number
          federal_tax: number
          gross_income: number
          hours_ytd: number
          insurable_income_ei: number
          insurable_income_rqap: number
          insurance_sales_tax: number
          km_indemnity: number
          labour_standards_income: number
          medic_insurance: number
          other_income: number
          pensionable_income_rrq: number
          quebec_tax: number
          regular_earnings: number
          rqap_employee: number
          rrq_employee: number
          rrq2_employee: number
          safety_equipment: number
          tax_year: number
          union_dues: number
          union_education_fund: number
          updated_at: string
          user_id: string
          vacances_ccq: number
          vacation_pay: number
        }
        ComputedFields: never
        Insert: {
          as_of_date?: string | null
          ccq_benefits_advantage?: number
          ccq_benefits_deduction?: number
          ccq_levy?: number
          ccq_taxable_benefit?: number
          double_time?: number
          ei_employee?: number
          federal_tax?: number
          gross_income?: number
          hours_ytd?: number
          insurable_income_ei?: number
          insurable_income_rqap?: number
          insurance_sales_tax?: number
          km_indemnity?: number
          labour_standards_income?: number
          medic_insurance?: number
          other_income?: number
          pensionable_income_rrq?: number
          quebec_tax?: number
          regular_earnings?: number
          rqap_employee?: number
          rrq_employee?: number
          rrq2_employee?: number
          safety_equipment?: number
          tax_year: number
          union_dues?: number
          union_education_fund?: number
          updated_at?: string
          user_id: string
          vacances_ccq?: number
          vacation_pay?: number
        }
        Update: {
          as_of_date?: string | null
          ccq_benefits_advantage?: number
          ccq_benefits_deduction?: number
          ccq_levy?: number
          ccq_taxable_benefit?: number
          double_time?: number
          ei_employee?: number
          federal_tax?: number
          gross_income?: number
          hours_ytd?: number
          insurable_income_ei?: number
          insurable_income_rqap?: number
          insurance_sales_tax?: number
          km_indemnity?: number
          labour_standards_income?: number
          medic_insurance?: number
          other_income?: number
          pensionable_income_rrq?: number
          quebec_tax?: number
          regular_earnings?: number
          rqap_employee?: number
          rrq_employee?: number
          rrq2_employee?: number
          safety_equipment?: number
          tax_year?: number
          union_dues?: number
          union_education_fund?: number
          updated_at?: string
          user_id?: string
          vacances_ccq?: number
          vacation_pay?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_ytd_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      preset_work_orders: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          id: string
          label: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          label: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      profile_references: {
        Row: {
          blocks: NonNullable<Json>
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          published: boolean
          section: string
          sort_order: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blocks?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          published?: boolean
          section?: string
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          blocks?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          published?: boolean
          section?: string
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          admin_sections: string[]
          apprentice_level: string | null
          birth_date: string | null
          birth_date_capture_enabled: boolean | null
          ccq_card_capture_enabled: boolean | null
          ccq_card_captured_at: string | null
          ccq_card_expiry: string | null
          ccq_card_path: string | null
          ccq_expiration_date: string | null
          ccq_number: string | null
          ccq_renewal_30_sent_for: string | null
          ccq_renewal_60_sent_for: string | null
          departure_note: string | null
          departure_status: string | null
          display_name: string | null
          email: string | null
          employee_number: string | null
          evidence_retention_days: number
          expenses_enabled: boolean
          first_activated_at: string | null
          first_trip_unpaid: boolean
          foreman_from: string | null
          full_name: string | null
          hourly_rate: number | null
          hourly_rate_double: number | null
          id: string
          include_return_time_in_overtime: boolean
          installed_items_capture: boolean
          inventory_screenshots_enabled: boolean
          is_paused: boolean
          km_apart_from_capture: boolean
          km_rate: number | null
          last_work_date: string | null
          overtime_evidence_required: boolean
          overtime_first_hour_double: boolean
          parking_receipts_enabled: boolean
          phone: string | null
          phone_data_reimbursement: number
          rehire_date: string | null
          return_overtime_no_benefits: boolean
          return_with_benefits_to_8h: boolean
          role: string
          sector: string
          show_on_boards: boolean
          start_date: string | null
          storage_compensation: boolean
          storage_compensation_amount: number
          team_leader_premium: number
          team_leader_premium_ccq: number
          team_leader_premium_overtime: boolean
          ten_hour_days: boolean
          trade_code: string
          type_confirmed: boolean
          union_association: string | null
          union_association_capture_enabled: boolean | null
          wage_schedule: string | null
          warehouse_group_id: string | null
          work_region: string | null
          zone_id: string | null
        }
        ComputedFields: never
        Insert: {
          admin_sections?: string[]
          apprentice_level?: string | null
          birth_date?: string | null
          birth_date_capture_enabled?: boolean | null
          ccq_card_capture_enabled?: boolean | null
          ccq_card_captured_at?: string | null
          ccq_card_expiry?: string | null
          ccq_card_path?: string | null
          ccq_expiration_date?: string | null
          ccq_number?: string | null
          ccq_renewal_30_sent_for?: string | null
          ccq_renewal_60_sent_for?: string | null
          departure_note?: string | null
          departure_status?: string | null
          display_name?: string | null
          email?: string | null
          employee_number?: string | null
          evidence_retention_days?: number
          expenses_enabled?: boolean
          first_activated_at?: string | null
          first_trip_unpaid?: boolean
          foreman_from?: string | null
          full_name?: string | null
          hourly_rate?: number | null
          hourly_rate_double?: number | null
          id: string
          include_return_time_in_overtime?: boolean
          installed_items_capture?: boolean
          inventory_screenshots_enabled?: boolean
          is_paused?: boolean
          km_apart_from_capture?: boolean
          km_rate?: number | null
          last_work_date?: string | null
          overtime_evidence_required?: boolean
          overtime_first_hour_double?: boolean
          parking_receipts_enabled?: boolean
          phone?: string | null
          phone_data_reimbursement?: number
          rehire_date?: string | null
          return_overtime_no_benefits?: boolean
          return_with_benefits_to_8h?: boolean
          role?: string
          sector?: string
          show_on_boards?: boolean
          start_date?: string | null
          storage_compensation?: boolean
          storage_compensation_amount?: number
          team_leader_premium?: number
          team_leader_premium_ccq?: number
          team_leader_premium_overtime?: boolean
          ten_hour_days?: boolean
          trade_code?: string
          type_confirmed?: boolean
          union_association?: string | null
          union_association_capture_enabled?: boolean | null
          wage_schedule?: string | null
          warehouse_group_id?: string | null
          work_region?: string | null
          zone_id?: string | null
        }
        Update: {
          admin_sections?: string[]
          apprentice_level?: string | null
          birth_date?: string | null
          birth_date_capture_enabled?: boolean | null
          ccq_card_capture_enabled?: boolean | null
          ccq_card_captured_at?: string | null
          ccq_card_expiry?: string | null
          ccq_card_path?: string | null
          ccq_expiration_date?: string | null
          ccq_number?: string | null
          ccq_renewal_30_sent_for?: string | null
          ccq_renewal_60_sent_for?: string | null
          departure_note?: string | null
          departure_status?: string | null
          display_name?: string | null
          email?: string | null
          employee_number?: string | null
          evidence_retention_days?: number
          expenses_enabled?: boolean
          first_activated_at?: string | null
          first_trip_unpaid?: boolean
          foreman_from?: string | null
          full_name?: string | null
          hourly_rate?: number | null
          hourly_rate_double?: number | null
          id?: string
          include_return_time_in_overtime?: boolean
          installed_items_capture?: boolean
          inventory_screenshots_enabled?: boolean
          is_paused?: boolean
          km_apart_from_capture?: boolean
          km_rate?: number | null
          last_work_date?: string | null
          overtime_evidence_required?: boolean
          overtime_first_hour_double?: boolean
          parking_receipts_enabled?: boolean
          phone?: string | null
          phone_data_reimbursement?: number
          rehire_date?: string | null
          return_overtime_no_benefits?: boolean
          return_with_benefits_to_8h?: boolean
          role?: string
          sector?: string
          show_on_boards?: boolean
          start_date?: string | null
          storage_compensation?: boolean
          storage_compensation_amount?: number
          team_leader_premium?: number
          team_leader_premium_ccq?: number
          team_leader_premium_overtime?: boolean
          ten_hour_days?: boolean
          trade_code?: string
          type_confirmed?: boolean
          union_association?: string | null
          union_association_capture_enabled?: boolean | null
          wage_schedule?: string | null
          warehouse_group_id?: string | null
          work_region?: string | null
          zone_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_warehouse_group_id_fkey"
            columns: ["warehouse_group_id"]
            isOneToOne: false
            referencedRelation: "employee_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_zone_id_fkey"
            columns: ["zone_id"]
            isOneToOne: false
            referencedRelation: "work_zones"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_seen_at: string
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_seen_at?: string
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_seen_at?: string
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      roe_history: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          insurable_earnings: number
          insurable_hours: number
          period_end: string
          period_start: string
          source_file: string | null
          tax_year: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          insurable_earnings?: number
          insurable_hours?: number
          period_end: string
          period_start: string
          source_file?: string | null
          tax_year: number
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          insurable_earnings?: number
          insurable_hours?: number
          period_end?: string
          period_start?: string
          source_file?: string | null
          tax_year?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "roe_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      statutory_rate_sets: {
        Row: {
          data: NonNullable<Json>
          note: string | null
          tax_year: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          data: NonNullable<Json>
          note?: string | null
          tax_year: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          data?: NonNullable<Json>
          note?: string | null
          tax_year?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "statutory_rate_sets_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stub_email_settings: {
        Row: {
          address: string | null
          id: boolean
          secret_id: string | null
          tested_at: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          address?: string | null
          id?: boolean
          secret_id?: string | null
          tested_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          id?: boolean
          secret_id?: string | null
          tested_at?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stub_email_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      time_off_follow_up: {
        Row: {
          note: string
          time_off_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          note: string
          time_off_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          note?: string
          time_off_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "time_off_follow_up_time_off_id_fkey"
            columns: ["time_off_id"]
            isOneToOne: true
            referencedRelation: "employee_time_off"
            referencedColumns: ["id"]
          },
        ]
      }
      travel_pay_rules: {
        Row: {
          billed_to_britton: boolean | null
          choice: string
          effective_from: string
          rule_key: string
          threshold_km: number | null
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          billed_to_britton?: boolean | null
          choice: string
          effective_from: string
          rule_key: string
          threshold_km?: number | null
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          billed_to_britton?: boolean | null
          choice?: string
          effective_from?: string
          rule_key?: string
          threshold_km?: number | null
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "travel_pay_rules_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_pay_rules_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      work_zones: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          note?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          note?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_month_end_inventory_file: {
        Args: { p_path: string; p_request_id: string; p_size: number }
        Returns: string
      }
      add_overtime_proof_for_employee: {
        Args: {
          p_daily_minutes: number
          p_evidence_id: string
          p_job_id: string
          p_reason: string
          p_storage_path: string
        }
        Returns: string
      }
      adjust_job_times_for_employee: {
        Args: {
          p_depart: string
          p_fin: string
          p_job_id: string
          p_reason: string
        }
        Returns: {
          arrivee: string | null
          correction_requested_at: string | null
          depart: string | null
          depart_fold: number | null
          employee_confirmed_at: string | null
          ended_at: string | null
          exported_at: string | null
          exported_by: string | null
          exported_to_sheet: boolean
          fin: string | null
          fin_fold: number | null
          hourly_rate_snapshot: number | null
          id: string
          job_date: string
          km_aller: number | null
          km_rate_snapshot: number | null
          km_retour: number
          km_total: number
          locked: boolean
          manager_entry_at: string | null
          manager_entry_by: string | null
          manager_entry_by_name: string | null
          manager_entry_note: string | null
          manager_entry_reminded_at: string | null
          meal_claim_captured: boolean
          ot: string | null
          overtime_evidence_captured: boolean
          parking_receipt_captured: boolean
          return_time_minutes: number
          sector: string
          started_at: string | null
          status: string
          submission_key: string | null
          team_leader_premium_snapshot: number | null
          updated_at: string | null
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "jobs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      apply_due_locations: { Args: Record<PropertyKey, never>; Returns: number }
      attach_overtime_evidence_to_last_job: {
        Args: { p_date: string; p_user: string }
        Returns: undefined
      }
      audit_actor_name: { Args: { uid: string }; Returns: string }
      auto_return_wrong_proof: { Args: { p_proof_id: string }; Returns: string }
      bank_account_masked: { Args: { target: string }; Returns: string }
      broadcast_attachments_valid: {
        Args: { p_attachments: Json }
        Returns: boolean
      }
      ccq_default_hourly_rate: {
        Args: { p_annex: string; p_level: string }
        Returns: number
      }
      claim_due_broadcasts: {
        Args: Record<PropertyKey, never>
        Returns: {
          broadcast_id: string
        }[]
      }
      claim_next_overtime_proof: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts_done: number
          proof_id: string
          proof_path: string
        }[]
      }
      claim_stub_email: {
        Args: {
          p_actor: string
          p_period_end: string
          p_resend?: boolean
          p_user_id: string
        }
        Returns: Json
      }
      close_reopened_days: { Args: Record<PropertyKey, never>; Returns: number }
      confirm_job_hours: {
        Args: {
          p_confirm?: boolean
          p_depart: string
          p_fin: string
          p_job_id: string
        }
        Returns: {
          hours_confirmed_at: string
          hours_confirmed_by_name: string
          id: string
          updated_at: string
        }[]
      }
      correct_proof_reading: {
        Args: { p_client: number; p_evidence_id: string; p_return: number }
        Returns: undefined
      }
      create_job_for_employee: {
        Args: {
          p_arrivee: string
          p_depart: string
          p_depart_fold?: number
          p_employee_id: string
          p_fin: string
          p_fin_fold?: number
          p_job_date: string
          p_km_aller: number
          p_note: string
          p_ot: string
          p_submission_key: string
          p_submit?: boolean
        }
        Returns: {
          broadcast_id: string
          id: string
        }[]
      }
      delete_job_for_employee: {
        Args: { p_job_id: string; p_reason: string }
        Returns: undefined
      }
      delete_manager_entry: { Args: { p_job_id: string }; Returns: undefined }
      delete_own_expense_claim: { Args: { p_id: string }; Returns: string[] }
      delete_payroll_rate: {
        Args: { p_effective_from: string; p_rate_key: string }
        Returns: undefined
      }
      delete_statutory_rate_set: {
        Args: { p_tax_year: number }
        Returns: undefined
      }
      dismiss_inventory_negative_alert: {
        Args: { p_job_date: string; p_user_id: string }
        Returns: undefined
      }
      edit_broadcast: {
        Args: {
          p_attachments: Json
          p_body: string
          p_broadcast_id: string
          p_reread: boolean
        }
        Returns: Json
      }
      evidence_download_alert: {
        Args: { p_days?: number }
        Returns: {
          days_left: number
          oldest_days: number
          overtime: number
          parking: number
          total: number
        }[]
      }
      expenses_allowed: { Args: Record<PropertyKey, never>; Returns: boolean }
      export_ccq_nas: {
        Args: { p_reason: string; p_user_ids: string[] }
        Returns: {
          nas: string
          user_id: string
        }[]
      }
      export_deposit_accounts: {
        Args: { p_reason: string; p_user_ids: string[] }
        Returns: {
          account: string
          institution: string
          transit: string
          user_id: string
        }[]
      }
      find_orphaned_evidence_objects: {
        Args: { p_limit?: number; p_older_than?: string }
        Returns: {
          bucket_id: string
          object_name: string
        }[]
      }
      finish_stub_email: {
        Args: { p_error?: string; p_id: string; p_status: string }
        Returns: undefined
      }
      get_infra_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      get_my_role: { Args: Record<PropertyKey, never>; Returns: string }
      import_britton_overtime: { Args: { p_rows: Json }; Returns: Json }
      inventory_negative_alerts: {
        Args: Record<PropertyKey, never>
        Returns: {
          code: string
          full_name: string
          item_name: string
          job_date: string
          quantity: number
          user_id: string
        }[]
      }
      inventory_stock_levels: {
        Args: Record<PropertyKey, never>
        Returns: {
          alert_enabled: boolean
          code: string
          group_id: string
          group_name: string
          headcount: number
          is_low: boolean
          item_name: string
          lists_counted: number
          minimum: number
          on_hand: number
          per_employee: number
        }[]
      }
      invoke_scheduled_function: {
        Args: { p_body?: Json; p_function: string }
        Returns: number
      }
      is_active_employee: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_deliverable_email: { Args: { p_email: string }; Returns: boolean }
      is_not_paused: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_privileged: { Args: Record<PropertyKey, never>; Returns: boolean }
      log_employee_activity: {
        Args: { p_device?: string; p_event: string }
        Returns: undefined
      }
      log_file_read_error: {
        Args: { p_context: string; p_details: Json }
        Returns: undefined
      }
      log_manager_page_view: {
        Args: { p_page: string; p_tab?: string }
        Returns: undefined
      }
      manager_job_counts: {
        Args: { p_employee_id?: string; p_job_date?: string }
        Returns: {
          all_count: number
          approved_count: number
          saved_count: number
          submitted_count: number
        }[]
      }
      mfa_enrolled_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          user_id: string
        }[]
      }
      mfa_required_role: { Args: { p_role: string }; Returns: boolean }
      montreal_local_instant: {
        Args: { p_fold: number; p_local: string }
        Returns: Record<string, unknown>
      }
      my_actual_role: { Args: Record<PropertyKey, never>; Returns: string }
      my_month_end_inventory_due: {
        Args: Record<PropertyKey, never>
        Returns: {
          due_date: string
          files_count: number
          request_id: string
        }[]
      }
      my_note_unread_replies: {
        Args: Record<PropertyKey, never>
        Returns: {
          note_id: string
          unread: number
        }[]
      }
      my_overtime_proofs: {
        Args: { p_date: string }
        Returns: {
          created_at: string
          form_kind: string
          id: string
          job_id: string
          ocr_status: string
          proof_client_minutes: number
          proof_ot: string
          proof_read_at: string
          proof_return_minutes: number
          storage_path: string
        }[]
      }
      nas_presence: {
        Args: Record<PropertyKey, never>
        Returns: {
          user_id: string
        }[]
      }
      next_deposit_file_number: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      normalized_ot: { Args: { p_ot: string }; Returns: string }
      notify_ccq_renewals: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      notify_proof_returned: {
        Args: { p_actor: string; p_job_id: string; p_reason: string }
        Returns: string
      }
      ot_reuse_for_jobs: {
        Args: { p_job_ids: string[] }
        Returns: {
          job_id: string
          other_date: string
          other_depart: string
          other_fin: string
          other_job_id: string
          other_name: string
          other_status: string
          other_user_id: string
        }[]
      }
      overtime_day_minutes: {
        Args: { p_date: string; p_user: string }
        Returns: number
      }
      payroll_rate_max: { Args: { p_key: string }; Returns: number }
      pending_signups: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          email_confirmed: boolean
          full_name: string
          user_id: string
        }[]
      }
      ping: { Args: Record<PropertyKey, never>; Returns: number }
      push_enabled_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          user_id: string
        }[]
      }
      reconcile_overtime_meal: {
        Args: { p_date: string; p_user: string }
        Returns: undefined
      }
      register_push_subscription: {
        Args: {
          p_auth: string
          p_endpoint: string
          p_p256dh: string
          p_user_agent?: string
        }
        Returns: undefined
      }
      remind_manager_entry: {
        Args: { p_job_id: string }
        Returns: {
          broadcast_id: string
        }[]
      }
      remove_month_end_inventory_request: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      remove_own_month_end_inventory_file: {
        Args: { p_file_id: string }
        Returns: string
      }
      remove_own_overtime_proof: {
        Args: { p_evidence_id: string }
        Returns: undefined
      }
      requeue_overtime_proofs: { Args: { p_ids: string[] }; Returns: number }
      return_foreman_note_sheet: {
        Args: {
          p_expected_updated_at: string
          p_reason?: string
          p_report_id: string
        }
        Returns: {
          id: string
          status: string
        }[]
      }
      return_job_for_correction: {
        Args: { p_expected_updated_at: string; p_job_id: string }
        Returns: {
          id: string
          locked: boolean
          status: string
          updated_at: string
        }[]
      }
      return_job_for_proof: {
        Args: {
          p_expected_updated_at: string
          p_job_id: string
          p_reason?: string
        }
        Returns: {
          broadcast_id: string
          id: string
          locked: boolean
          status: string
          updated_at: string
        }[]
      }
      reveal_nas: { Args: { target: string }; Returns: string }
      review_expense_claim: {
        Args: { p_id: string; p_note?: string; p_status: string }
        Returns: undefined
      }
      review_meal_claim: {
        Args: {
          p_claim_id: string
          p_decision: string
          p_payroll_treatment?: string
        }
        Returns: {
          id: string
          payroll_treatment: string
          reviewed_at: string
          reviewed_by: string
          status: string
        }[]
      }
      review_parking_claim: {
        Args: { p_decision: string; p_job_id: string }
        Returns: {
          id: string
          job_id: string
          reviewed_at: string
          reviewed_by: string
          status: string
        }[]
      }
      save_job_installed_items: {
        Args: { p_from_capture?: boolean; p_items: Json; p_job_id: string }
        Returns: number
      }
      save_job_items_capture: {
        Args: { p_job_id: string; p_path: string; p_size: number }
        Returns: string
      }
      save_own_job: {
        Args: {
          p_arrivee: string
          p_confirm_manager_entry?: boolean
          p_depart: string
          p_fin: string
          p_job_date: string
          p_job_id: string
          p_km_aller: number
          p_km_retour: number
          p_km_total: number
          p_new_job_id: string
          p_ot: string
          p_overtime_evidence_captured: boolean
          p_parking_receipt_captured: boolean
          p_return_time_minutes: number
          p_submission_key: string
          p_submit: boolean
        }
        Returns: {
          id: string
          locked: boolean
          status: string
        }[]
      }
      save_own_job_with_overtime_evidence: {
        Args: {
          p_arrivee: string
          p_confirm_manager_entry?: boolean
          p_daily_minutes: number
          p_depart: string
          p_evidence_id: string
          p_evidence_id_2?: string
          p_fin: string
          p_job_date: string
          p_job_id: string
          p_km_aller: number
          p_km_retour: number
          p_km_total: number
          p_new_job_id: string
          p_ot: string
          p_parking_receipt_captured: boolean
          p_return_time_minutes: number
          p_storage_path: string
          p_storage_path_2?: string
          p_submission_key: string
          p_submit: boolean
        }
        Returns: {
          evidence_id: string
          id: string
          locked: boolean
          status: string
        }[]
      }
      save_own_overtime_proof: {
        Args: {
          p_daily_minutes: number
          p_evidence_id: string
          p_job_id: string
          p_old_evidence_id: string
          p_storage_path: string
        }
        Returns: string
      }
      schedule_month_end_inventory: {
        Args: { p_due_date: string; p_user_ids: string[] }
        Returns: string
      }
      session_is_aal2: { Args: Record<PropertyKey, never>; Returns: boolean }
      set_bank_account: {
        Args: {
          p_account: string
          p_institution: string
          p_transit: string
          target: string
        }
        Returns: boolean
      }
      set_employee_location: {
        Args: {
          p_effective_from?: string
          p_group_id: string
          p_user_id: string
          p_zone_id: string
        }
        Returns: undefined
      }
      set_job_mark: {
        Args: { p_job_id: string; p_sector?: string; p_shift?: string }
        Returns: {
          id: string
          sector: string
          shift: string
          updated_at: string
        }[]
      }
      set_minute_edit_enabled: {
        Args: { p_enabled: boolean }
        Returns: boolean
      }
      set_month_end_inventory_retention: {
        Args: { p_days: number }
        Returns: undefined
      }
      set_nas: { Args: { p_nas: string; target: string }; Returns: boolean }
      set_own_proof_declared_ot: {
        Args: { p_evidence_id: string; p_ot: string }
        Returns: undefined
      }
      set_payroll_bonus: {
        Args: {
          p_amount: number
          p_reason: string
          p_user_id: string
          p_week_end: string
        }
        Returns: undefined
      }
      set_payroll_hour_adjustment: {
        Args: {
          p_km?: number
          p_ot15: number
          p_ot20: number
          p_reason: string
          p_regular: number
          p_return?: number
          p_user_id: string
          p_week_end: string
        }
        Returns: undefined
      }
      set_payroll_rate: {
        Args: {
          p_effective_from: string
          p_note?: string
          p_rate_key: string
          p_value: number
        }
        Returns: undefined
      }
      set_statutory_rate_set: {
        Args: { p_data: Json; p_note?: string; p_tax_year: number }
        Returns: undefined
      }
      set_stub_email_account: {
        Args: { p_address: string; p_password: string }
        Returns: boolean
      }
      set_talon_boss_approval: {
        Args: {
          p_approved: boolean
          p_period_end: string
          p_tax_year?: number
          p_user_id: string
        }
        Returns: undefined
      }
      set_travel_pay_rule: {
        Args: {
          p_billed_to_britton: boolean
          p_choice: string
          p_effective_from: string
          p_rule_key: string
          p_threshold_km: number
          p_user_ids: string[]
        }
        Returns: number
      }
      sin_is_valid: { Args: { p_sin: string }; Returns: boolean }
      stub_email_account: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          tested_at: string
        }[]
      }
      stub_email_credentials: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          password: string
          tested_at: string
        }[]
      }
      stub_email_tested: { Args: { p_address: string }; Returns: undefined }
      stub_email_week: {
        Args: { p_period_end: string }
        Returns: {
          attempted_at: string
          changed: boolean
          deliverable: boolean
          email: string
          error: string
          full_name: string
          last_sent_at: string
          sent_to: string
          status: string
          talon: Json
          user_id: string
        }[]
      }
      submit_expense_claim: {
        Args: {
          p_amount: number
          p_date: string
          p_description: string
          p_id: string
          p_paths: string[]
        }
        Returns: string
      }
      submit_job_for_employee: {
        Args: { p_job_id: string; p_reason: string }
        Returns: undefined
      }
      submit_manager_entry_for_employee: {
        Args: { p_job_id: string }
        Returns: {
          id: string
        }[]
      }
      submit_month_end_inventory: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      sync_employee_location: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      verify_cron_secret: { Args: { p_secret: string }; Returns: boolean }
      waive_month_end_inventory_request: {
        Args: { p_reason?: string; p_request_id: string }
        Returns: undefined
      }
      withdraw_broadcast_unread: {
        Args: { p_broadcast_id: string }
        Returns: number
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
