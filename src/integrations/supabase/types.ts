// Generated from the ordered migrations with npm run db:types. No remote database access.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];
export type Database = {
  __InternalSupabase: { PostgrestVersion: "14.18" };
  public: {
    Tables: {
      public_search_outcomes:{
        Row:{member_key:string;day:string;source:string;outcome:string};
        Insert:{member_key:string;day?:string;source:string;outcome:string};
        Update:{member_key?:string;day?:string;source?:string;outcome?:string};
        Relationships:[];
      };
      member_progress_photo_annotations: {
        Row:{owner_id:string;photo_key:string;note:string;measurement_kind:string|null;measurement_value:number|null};
        Insert:{owner_id:string;photo_key:string;note?:string;measurement_kind?:string|null;measurement_value?:number|null};
        Update:{note?:string;measurement_kind?:string|null;measurement_value?:number|null};
        Relationships:[];
      };
      coaching_progress_access_log: {
        Row: {
          id: string;
          member_id: string;
          trainer_id: string;
          scope: string;
          accessed_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          trainer_id: string;
          scope: string;
          accessed_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          trainer_id?: string;
          scope?: string;
          accessed_at?: string;
        };
        Relationships: [];
      };
      account_deletion_requests: {
        Row: { account_id: string; requested_at: string; case_id: string }
        Insert: { account_id: string; requested_at?: string; case_id?: string }
        Update: { account_id?: string; requested_at?: string; case_id?: string }
        Relationships: []
      }
      account_deletion_cases: {
        Row: {
          case_id: string;
          requested_at: string;
          review_state: string;
          hold_reason: string | null;
          review_revision: number;
          updated_at: string;
        };
        Insert: {
          case_id: string;
          requested_at: string;
          review_state?: string;
          hold_reason?: string | null;
          review_revision?: number;
          updated_at?: string;
        };
        Update: {
          review_state?: string;
          hold_reason?: string | null;
          review_revision?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      account_activity_days: {
        Row: {
          user_id: string;
          day: string;
          time_zone: string;
          created_at: string;
        };
        Insert: {
          user_id: string;
          day: string;
          time_zone: string;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          day?: string;
          time_zone?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      account_notifications: {
        Row: {
          id: string;
          user_id: string;
          event_key: string;
          category: string;
          body: string;
          href: string;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          event_key: string;
          category: string;
          body: string;
          href?: string;
          read_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          event_key?: string;
          category?: string;
          body?: string;
          href?: string;
          read_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      account_restrictions: {
        Row: {
          user_id: string;
          scope: string;
          reason: string;
          admin_id: string;
          active: boolean;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          scope: string;
          reason: string;
          admin_id: string;
          active?: boolean;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          scope?: string;
          reason?: string;
          admin_id?: string;
          active?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      ad_settlement_events: {
        Row: {
          id: string;
          network: string;
          network_event_id: string;
          video_id: string;
          trainer_id: string;
          break_second: number;
          gross_cents: number;
          fee_cents: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          network: string;
          network_event_id: string;
          video_id: string;
          trainer_id: string;
          break_second: number;
          gross_cents: number;
          fee_cents: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          network?: string;
          network_event_id?: string;
          video_id?: string;
          trainer_id?: string;
          break_second?: number;
          gross_cents?: number;
          fee_cents?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      audience_announcements: {
        Row: {
          id: string;
          body: string;
          audience: string;
          author_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          body: string;
          audience: string;
          author_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          body?: string;
          audience?: string;
          author_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      certifications: {
        Row: {
          id: string;
          user_id: string;
          trainer_name: string;
          name: string;
          credential_id: string;
          expires: string;
          status: string;
          note: string;
          created_at: string;
          issuing_organization: string | null;
          document_path: string | null;
          verified_at: string | null;
          verified_by: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          trainer_name?: string;
          name: string;
          credential_id?: string;
          expires?: string;
          status?: string;
          note?: string;
          created_at?: string;
          issuing_organization?: string | null;
          document_path?: string | null;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          trainer_name?: string;
          name?: string;
          credential_id?: string;
          expires?: string;
          status?: string;
          note?: string;
          created_at?: string;
          issuing_organization?: string | null;
          document_path?: string | null;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [];
      };
      checkout_payment_state: {
        Row: {
          receipt_id: string;
          checkout_id: string;
          kind: string;
          user_id: string;
          gross_cents: number;
          fee_cents: number;
          refunded_cents: number;
          quantity: number;
          created_at: string;
        };
        Insert: {
          receipt_id?: string;
          checkout_id: string;
          kind: string;
          user_id: string;
          gross_cents: number;
          fee_cents: number;
          refunded_cents?: number;
          quantity?: number;
          created_at?: string;
        };
        Update: {
          receipt_id?: string;
          checkout_id?: string;
          kind?: string;
          user_id?: string;
          gross_cents?: number;
          fee_cents?: number;
          refunded_cents?: number;
          quantity?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      community_ad_config: {
        Row: {
          singleton: boolean;
          enabled: boolean;
          first_after: number;
          spacing: number;
        };
        Insert: {
          singleton?: boolean;
          enabled?: boolean;
          first_after?: number;
          spacing?: number;
        };
        Update: {
          singleton?: boolean;
          enabled?: boolean;
          first_after?: number;
          spacing?: number;
        };
        Relationships: [];
      };
      community_ad_creatives: {
        Row: {
          id: string;
          title: string;
          body: string;
          external_url: string;
          enabled: boolean;
        };
        Insert: {
          id?: string;
          title: string;
          body: string;
          external_url: string;
          enabled?: boolean;
        };
        Update: {
          id?: string;
          title?: string;
          body?: string;
          external_url?: string;
          enabled?: boolean;
        };
        Relationships: [];
      };
      community_ad_placements: {
        Row: { trybe_id: string; enabled: boolean; sensitive: boolean };
        Insert: { trybe_id: string; enabled?: boolean; sensitive?: boolean };
        Update: { trybe_id?: string; enabled?: boolean; sensitive?: boolean };
        Relationships: [];
      };
      community_ad_receipts: {
        Row: {
          provider_event: string;
          provider: string;
          gross_cents: number;
          fee_cents: number;
          platform_net_cents: number | null;
          created_at: string;
        };
        Insert: {
          provider_event: string;
          provider: string;
          gross_cents: number;
          fee_cents: number;
          platform_net_cents?: number | null;
          created_at?: string;
        };
        Update: {
          provider_event?: string;
          provider?: string;
          gross_cents?: number;
          fee_cents?: number;
          platform_net_cents?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
      community_ad_reports: {
        Row: {
          id: string;
          creative_id: string;
          user_id: string;
          reason: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          creative_id: string;
          user_id: string;
          reason: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          creative_id?: string;
          user_id?: string;
          reason?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      community_ad_seen: {
        Row: { session_id: string; post_id: string };
        Insert: { session_id: string; post_id: string };
        Update: { session_id?: string; post_id?: string };
        Relationships: [];
      };
      community_ad_sessions: {
        Row: {
          id: string;
          user_id: string;
          organic_count: number;
          last_ad_at: number;
          expires_at: string;
        };
        Insert: {
          id: string;
          user_id: string;
          organic_count?: number;
          last_ad_at?: number;
          expires_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          organic_count?: number;
          last_ad_at?: number;
          expires_at?: string;
        };
        Relationships: [];
      };
      community_media_config: {
        Row: {
          singleton: boolean;
          enabled: boolean;
          max_photos: number;
          max_bytes: number;
        };
        Insert: {
          singleton?: boolean;
          enabled?: boolean;
          max_photos?: number;
          max_bytes?: number;
        };
        Update: {
          singleton?: boolean;
          enabled?: boolean;
          max_photos?: number;
          max_bytes?: number;
        };
        Relationships: [];
      };
      contact_delivery_requests: {
        Row: {
          request_id: string;
          requester_hash: string;
          payload_hash: string;
          topic: string | null;
          status: string;
          attempts: number;
          lease_until: string;
          provider_id: string | null;
          last_error: string | null;
          created_at: string;
        };
        Insert: {
          request_id: string;
          requester_hash: string;
          payload_hash: string;
          topic?: string | null;
          status?: string;
          attempts?: number;
          lease_until?: string;
          provider_id?: string | null;
          last_error?: string | null;
          created_at?: string;
        };
        Update: {
          request_id?: string;
          requester_hash?: string;
          payload_hash?: string;
          topic?: string | null;
          status?: string;
          attempts?: number;
          lease_until?: string;
          provider_id?: string | null;
          last_error?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      content_reports: {
        Row: {
          id: string;
          reporter_id: string;
          target_type: string;
          target_id: string;
          trybe_id: string | null;
          reason: string;
          details: string;
          evidence: string | null;
          status: string;
          review_note: string | null;
          reviewed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          reporter_id: string;
          target_type: string;
          target_id: string;
          trybe_id?: string | null;
          reason: string;
          details?: string;
          evidence?: string | null;
          status?: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          reporter_id?: string;
          target_type?: string;
          target_id?: string;
          trybe_id?: string | null;
          reason?: string;
          details?: string;
          evidence?: string | null;
          status?: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      creator_comment_holds: {
        Row: {
          comment_id: string;
          trainer_id: string;
          hidden: boolean;
          reason: string;
          updated_at: string;
        };
        Insert: {
          comment_id: string;
          trainer_id: string;
          hidden: boolean;
          reason: string;
          updated_at?: string;
        };
        Update: {
          comment_id?: string;
          trainer_id?: string;
          hidden?: boolean;
          reason?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      creator_commerce: {
        Row: {
          singleton: boolean;
          enabled: boolean;
          commission_bps: number;
          terms_version: string | null;
          approved_by: string | null;
          approved_at: string | null;
          min_price_cents: number;
          max_price_cents: number;
          recommended_price_cents: number;
        };
        Insert: {
          singleton?: boolean;
          enabled?: boolean;
          commission_bps?: number;
          terms_version?: string | null;
          approved_by?: string | null;
          approved_at?: string | null;
          min_price_cents?: number;
          max_price_cents?: number;
          recommended_price_cents?: number;
        };
        Update: {
          singleton?: boolean;
          enabled?: boolean;
          commission_bps?: number;
          terms_version?: string | null;
          approved_by?: string | null;
          approved_at?: string | null;
          min_price_cents?: number;
          max_price_cents?: number;
          recommended_price_cents?: number;
        };
        Relationships: [];
      };
      creator_customers: {
        Row: { user_id: string; customer_id: string };
        Insert: { user_id: string; customer_id: string };
        Update: { user_id?: string; customer_id?: string };
        Relationships: [];
      };
      creator_disputes: {
        Row: { id: string; order_id: string; status: string };
        Insert: { id: string; order_id: string; status: string };
        Update: { id?: string; order_id?: string; status?: string };
        Relationships: [];
      };
      creator_follow_events: {
        Row: {
          id: number;
          trainer_id: string;
          user_id: string;
          followed: boolean;
          created_at: string;
        };
        Insert: {
          id: number;
          trainer_id: string;
          user_id: string;
          followed: boolean;
          created_at?: string;
        };
        Update: {
          id?: number;
          trainer_id?: string;
          user_id?: string;
          followed?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      creator_maintenance_state: {
        Row: { singleton: boolean; cursor_at: string; cursor_id: string };
        Insert: { singleton?: boolean; cursor_at?: string; cursor_id?: string };
        Update: { singleton?: boolean; cursor_at?: string; cursor_id?: string };
        Relationships: [];
      };
      creator_offers: {
        Row: {
          trainer_id: string;
          title: string;
          description: string;
          price_cents: number;
          currency: string;
          enabled: boolean;
          blocked: boolean;
          revision: number;
          updated_at: string;
        };
        Insert: {
          trainer_id: string;
          title: string;
          description?: string;
          price_cents: number;
          currency?: string;
          enabled?: boolean;
          blocked?: boolean;
          revision?: number;
          updated_at?: string;
        };
        Update: {
          trainer_id?: string;
          title?: string;
          description?: string;
          price_cents?: number;
          currency?: string;
          enabled?: boolean;
          blocked?: boolean;
          revision?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      creator_orders: {
        Row: {
          id: string;
          user_id: string;
          trainer_id: string;
          revision: number;
          price_cents: number;
          commission_bps: number;
          terms_version: string;
          consent_version: string;
          consented_at: string;
          destination: string;
          checkout_id: string | null;
          subscription_id: string | null;
          customer_id: string | null;
          state: string;
          billing_status: string;
          cancel_at_period_end: boolean;
          renewal_stop_requested: boolean;
          created_at: string;
          expires_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          trainer_id: string;
          revision: number;
          price_cents: number;
          commission_bps: number;
          terms_version: string;
          consent_version?: string;
          consented_at?: string;
          destination: string;
          checkout_id?: string | null;
          subscription_id?: string | null;
          customer_id?: string | null;
          state?: string;
          billing_status?: string;
          cancel_at_period_end?: boolean;
          renewal_stop_requested?: boolean;
          created_at?: string;
          expires_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          trainer_id?: string;
          revision?: number;
          price_cents?: number;
          commission_bps?: number;
          terms_version?: string;
          consent_version?: string;
          consented_at?: string;
          destination?: string;
          checkout_id?: string | null;
          subscription_id?: string | null;
          customer_id?: string | null;
          state?: string;
          billing_status?: string;
          cancel_at_period_end?: boolean;
          renewal_stop_requested?: boolean;
          created_at?: string;
          expires_at?: string;
        };
        Relationships: [];
      };
      creator_partnerships: {
        Row: {
          id: string;
          trainer_id: string;
          sender_id: string;
          name: string;
          organization: string;
          email: string;
          collaboration: string;
          description: string;
          budget: string;
          timeline: string;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          trainer_id: string;
          sender_id: string;
          name: string;
          organization: string;
          email: string;
          collaboration: string;
          description: string;
          budget?: string;
          timeline?: string;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          trainer_id?: string;
          sender_id?: string;
          name?: string;
          organization?: string;
          email?: string;
          collaboration?: string;
          description?: string;
          budget?: string;
          timeline?: string;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      creator_perks: {
        Row: {
          id: string;
          category: string;
          partner: string;
          description: string;
          eligibility: string;
          benefit: string;
          expires_at: string | null;
          redemption: string;
          url: string | null;
          disclosure: string;
          credential_pattern: string;
          published: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          category: string;
          partner: string;
          description: string;
          eligibility: string;
          benefit: string;
          expires_at?: string | null;
          redemption: string;
          url?: string | null;
          disclosure: string;
          credential_pattern?: string;
          published?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          category?: string;
          partner?: string;
          description?: string;
          eligibility?: string;
          benefit?: string;
          expires_at?: string | null;
          redemption?: string;
          url?: string | null;
          disclosure?: string;
          credential_pattern?: string;
          published?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      creator_playbacks: {
        Row: {
          id: string;
          user_id: string;
          video_id: string;
          trainer_id: string;
          reported_seconds: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          video_id: string;
          trainer_id: string;
          reported_seconds?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          video_id?: string;
          trainer_id?: string;
          reported_seconds?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      creator_prices: {
        Row: {
          trainer_id: string;
          revision: number;
          price_cents: number;
          stripe_price_id: string | null;
          created_at: string;
          tier_no: number | null;
          tier_title: string | null;
          tier_description: string | null;
          tier_benefits: Json | null;
          tier_commission_bps: number | null;
        };
        Insert: {
          trainer_id: string;
          revision: number;
          price_cents: number;
          stripe_price_id?: string | null;
          created_at?: string;
          tier_no?: number | null;
          tier_title?: string | null;
          tier_description?: string | null;
          tier_benefits?: Json | null;
          tier_commission_bps?: number | null;
        };
        Update: {
          trainer_id?: string;
          revision?: number;
          price_cents?: number;
          stripe_price_id?: string | null;
          created_at?: string;
          tier_no?: number | null;
          tier_title?: string | null;
          tier_description?: string | null;
          tier_benefits?: Json | null;
          tier_commission_bps?: number | null;
        };
        Relationships: [];
      };
      creator_published_tiers: {
        Row: { trainer_id: string; tier_no: number; revision: number };
        Insert: { trainer_id: string; tier_no: number; revision: number };
        Update: { trainer_id?: string; tier_no?: number; revision?: number };
        Relationships: [];
      };
      creator_receipts: {
        Row: {
          id: string;
          order_id: string;
          invoice_id: string;
          intent_id: string;
          user_id: string;
          trainer_id: string;
          destination: string;
          price_cents: number;
          fee_cents: number;
          commission_bps: number;
          refunded_cents: number;
          refund_pending: boolean;
          fulfillable: boolean;
          period_start: string;
          period_end: string;
          paid_at: string;
          payout_dirty: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          invoice_id: string;
          intent_id: string;
          user_id: string;
          trainer_id: string;
          destination: string;
          price_cents: number;
          fee_cents: number;
          commission_bps: number;
          refunded_cents?: number;
          refund_pending?: boolean;
          fulfillable: boolean;
          period_start: string;
          period_end: string;
          paid_at: string;
          payout_dirty?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          invoice_id?: string;
          intent_id?: string;
          user_id?: string;
          trainer_id?: string;
          destination?: string;
          price_cents?: number;
          fee_cents?: number;
          commission_bps?: number;
          refunded_cents?: number;
          refund_pending?: boolean;
          fulfillable?: boolean;
          period_start?: string;
          period_end?: string;
          paid_at?: string;
          payout_dirty?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      creator_refund_jobs: {
        Row: {
          receipt_id: string;
          reason: string;
          provider_id: string | null;
          completed_at: string | null;
          created_at: string;
        };
        Insert: {
          receipt_id: string;
          reason: string;
          provider_id?: string | null;
          completed_at?: string | null;
          created_at?: string;
        };
        Update: {
          receipt_id?: string;
          reason?: string;
          provider_id?: string | null;
          completed_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      creator_release_events: {
        Row: { video_id: string; public_at: string; recorded_at: string };
        Insert: { video_id: string; public_at: string; recorded_at?: string };
        Update: { video_id?: string; public_at?: string; recorded_at?: string };
        Relationships: [];
      };
      creator_tier_drafts: {
        Row: {
          trainer_id: string;
          tier_no: number;
          title: string;
          description: string;
          price_cents: number;
          benefits: Json;
          commission_bps: number;
          updated_at: string;
        };
        Insert: {
          trainer_id: string;
          tier_no: number;
          title: string;
          description?: string;
          price_cents: number;
          benefits: Json;
          commission_bps: number;
          updated_at?: string;
        };
        Update: {
          trainer_id?: string;
          tier_no?: number;
          title?: string;
          description?: string;
          price_cents?: number;
          benefits?: Json;
          commission_bps?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      creator_tier_policy: {
        Row: {
          singleton: boolean;
          four_class_min_cents: number;
          eight_class_min_cents: number;
          unlimited_min_cents: number;
          standard_commission_bps: number;
          live_commission_bps: number;
          coaching_benefits_enabled: boolean;
          updated_at: string;
        };
        Insert: {
          singleton?: boolean;
          four_class_min_cents?: number;
          eight_class_min_cents?: number;
          unlimited_min_cents?: number;
          standard_commission_bps?: number;
          live_commission_bps?: number;
          coaching_benefits_enabled?: boolean;
          updated_at?: string;
        };
        Update: {
          singleton?: boolean;
          four_class_min_cents?: number;
          eight_class_min_cents?: number;
          unlimited_min_cents?: number;
          standard_commission_bps?: number;
          live_commission_bps?: number;
          coaching_benefits_enabled?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      creator_transfer_operations: {
        Row: {
          id: string;
          order_id: string;
          sequence: number;
          kind: string;
          amount: number;
          transfer_id: string | null;
          provider_id: string | null;
          lease_until: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          sequence: number;
          kind: string;
          amount: number;
          transfer_id?: string | null;
          provider_id?: string | null;
          lease_until?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          sequence?: number;
          kind?: string;
          amount?: number;
          transfer_id?: string | null;
          provider_id?: string | null;
          lease_until?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      creator_video_access: {
        Row: {
          video_id: string;
          trainer_id: string;
          audience: string;
          public_at: string | null;
          updated_at: string;
        };
        Insert: {
          video_id: string;
          trainer_id: string;
          audience: string;
          public_at?: string | null;
          updated_at?: string;
        };
        Update: {
          video_id?: string;
          trainer_id?: string;
          audience?: string;
          public_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      credential_reviews: {
        Row: {
          id: string;
          credential_id: string;
          reviewer_id: string;
          status: string;
          note: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          credential_id: string;
          reviewer_id: string;
          status: string;
          note?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          credential_id?: string;
          reviewer_id?: string;
          status?: string;
          note?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      cron_tokens: {
        Row: { name: string; token: string };
        Insert: { name: string; token?: string };
        Update: { name?: string; token?: string };
        Relationships: [];
      };
      discoverable_lives: {
        Row: {
          id: string | null;
          trainer_id: string | null;
          trainer_name: string | null;
          title: string | null;
          category: string | null;
          level: string | null;
          starts_at: string | null;
          minutes: number | null;
          description: string | null;
          created_at: string | null;
          status: string | null;
          price_cents: number | null;
          recording_enabled: boolean | null;
          discovery_tags: string[] | null;
          equipment_notes: string | null;
          modification_notes: string | null;
          discovery_focus_tags: string[] | null;
          intensity: string | null;
          session_type: string | null;
        };
        Insert: {
          id?: string | null;
          trainer_id?: string | null;
          trainer_name?: string | null;
          title?: string | null;
          category?: string | null;
          level?: string | null;
          starts_at?: string | null;
          minutes?: number | null;
          description?: string | null;
          created_at?: string | null;
          status?: string | null;
          price_cents?: number | null;
          recording_enabled?: boolean | null;
          discovery_tags?: string[] | null;
          equipment_notes?: string | null;
          modification_notes?: string | null;
          discovery_focus_tags?: string[] | null;
          intensity?: string | null;
          session_type?: string | null;
        };
        Update: {
          id?: string | null;
          trainer_id?: string | null;
          trainer_name?: string | null;
          title?: string | null;
          category?: string | null;
          level?: string | null;
          starts_at?: string | null;
          minutes?: number | null;
          description?: string | null;
          created_at?: string | null;
          status?: string | null;
          price_cents?: number | null;
          recording_enabled?: boolean | null;
          discovery_tags?: string[] | null;
          equipment_notes?: string | null;
          modification_notes?: string | null;
          discovery_focus_tags?: string[] | null;
          intensity?: string | null;
          session_type?: string | null;
        };
        Relationships: [];
      };
      discoverable_programs: {
        Row: {
          id: string | null;
          trainer_id: string | null;
          title: string | null;
          description: string | null;
          published: boolean | null;
          created_at: string | null;
          builder_version: number | null;
          summary: Json | null;
          current_edition: string | null;
          blocked: boolean | null;
          discovery_focus_tags: string[] | null;
        };
        Insert: {
          id?: string | null;
          trainer_id?: string | null;
          title?: string | null;
          description?: string | null;
          published?: boolean | null;
          created_at?: string | null;
          builder_version?: number | null;
          summary?: Json | null;
          current_edition?: string | null;
          blocked?: boolean | null;
          discovery_focus_tags?: string[] | null;
        };
        Update: {
          id?: string | null;
          trainer_id?: string | null;
          title?: string | null;
          description?: string | null;
          published?: boolean | null;
          created_at?: string | null;
          builder_version?: number | null;
          summary?: Json | null;
          current_edition?: string | null;
          blocked?: boolean | null;
          discovery_focus_tags?: string[] | null;
        };
        Relationships: [];
      };
      discovery_categories: {
        Row: { id: string; group_name: string; label: string };
        Insert: { id: string; group_name: string; label: string };
        Update: { id?: string; group_name?: string; label?: string };
        Relationships: [];
      };
      discovery_demand: {
        Row: {
          member_key: string;
          day: string;
          source: string;
          topic: Json;
          supply: number;
        };
        Insert: {
          member_key: string;
          day?: string;
          source: string;
          topic: Json;
          supply: number;
        };
        Update: {
          member_key?: string;
          day?: string;
          source?: string;
          topic?: Json;
          supply?: number;
        };
        Relationships: [];
      };
      discovery_privacy: {
        Row: { singleton: boolean; salt: string };
        Insert: { singleton?: boolean; salt?: string };
        Update: { singleton?: boolean; salt?: string };
        Relationships: [];
      };
      friend_requests: {
        Row: {
          requester_id: string;
          recipient_id: string;
          requester_name: string;
          recipient_name: string;
          created_at: string;
        };
        Insert: {
          requester_id: string;
          recipient_id: string;
          requester_name: string;
          recipient_name: string;
          created_at?: string;
        };
        Update: {
          requester_id?: string;
          recipient_id?: string;
          requester_name?: string;
          recipient_name?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      friendships: {
        Row: {
          user_id: string;
          friend_id: string;
          friend_name: string;
          partner: boolean;
          created_at: string;
        };
        Insert: {
          user_id: string;
          friend_id: string;
          friend_name: string;
          partner?: boolean;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          friend_id?: string;
          friend_name?: string;
          partner?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      launch_schema_versions: {
        Row: { version: string; applied_at: string };
        Insert: { version: string; applied_at?: string };
        Update: { version?: string; applied_at?: string };
        Relationships: [];
      };
      legacy_friendship_grants: {
        Row: { user_id: string; friend_id: string };
        Insert: { user_id: string; friend_id: string };
        Update: { user_id?: string; friend_id?: string };
        Relationships: [];
      };
      live_checkout_intents: {
        Row: {
          id: string;
          user_id: string;
          session_id: string;
          expires_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          session_id: string;
          expires_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          session_id?: string;
          expires_at?: string;
        };
        Relationships: [];
      };
      live_payment_links: {
        Row: {
          checkout_id: string;
          user_id: string;
          session_id: string;
          created_at: string;
        };
        Insert: {
          checkout_id: string;
          user_id: string;
          session_id: string;
          created_at?: string;
        };
        Update: {
          checkout_id?: string;
          user_id?: string;
          session_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      live_recordings: {
        Row: {
          egress_id: string;
          session_id: string;
          trainer_id: string;
          status: string;
          created_at: string;
          updated_at: string;
          object_key: string | null;
          bunny_guid: string | null;
          trainer_video_id: string | null;
          import_status: string;
          import_lease_until: string | null;
        };
        Insert: {
          egress_id: string;
          session_id: string;
          trainer_id: string;
          status: string;
          created_at?: string;
          updated_at?: string;
          object_key?: string | null;
          bunny_guid?: string | null;
          trainer_video_id?: string | null;
          import_status?: string;
          import_lease_until?: string | null;
        };
        Update: {
          egress_id?: string;
          session_id?: string;
          trainer_id?: string;
          status?: string;
          created_at?: string;
          updated_at?: string;
          object_key?: string | null;
          bunny_guid?: string | null;
          trainer_video_id?: string | null;
          import_status?: string;
          import_lease_until?: string | null;
        };
        Relationships: [];
      };
      live_room_access: {
        Row: {
          id: string;
          session_id: string;
          user_id: string;
          stripe_checkout_session_id: string | null;
          status: string;
          created_at: string;
          wallet_lot_id: string | null;
          first_joined_at: string | null;
          wallet_redemption_id: string | null;
        };
        Insert: {
          id?: string;
          session_id: string;
          user_id: string;
          stripe_checkout_session_id?: string | null;
          status?: string;
          created_at?: string;
          wallet_lot_id?: string | null;
          first_joined_at?: string | null;
          wallet_redemption_id?: string | null;
        };
        Update: {
          id?: string;
          session_id?: string;
          user_id?: string;
          stripe_checkout_session_id?: string | null;
          status?: string;
          created_at?: string;
          wallet_lot_id?: string | null;
          first_joined_at?: string | null;
          wallet_redemption_id?: string | null;
        };
        Relationships: [];
      };
      live_sessions: {
        Row: {
          id: string;
          trainer_id: string;
          trainer_name: string;
          title: string;
          category: string;
          level: string;
          starts_at: string;
          minutes: number;
          description: string;
          created_at: string;
          status: string;
          price_cents: number;
          recording_enabled: boolean;
          discovery_tags: string[];
          equipment_notes: string;
          modification_notes: string;
          intensity: string;
          session_type: string;
          seat_capacity: number | null;
        };
        Insert: {
          id?: string;
          trainer_id: string;
          trainer_name: string;
          title: string;
          category?: string;
          level?: string;
          starts_at: string;
          minutes?: number;
          description?: string;
          created_at?: string;
          status?: string;
          price_cents?: number;
          recording_enabled?: boolean;
          discovery_tags?: string[];
          equipment_notes?: string;
          modification_notes?: string;
          intensity?: string;
          session_type?: string;
          seat_capacity?: number | null;
        };
        Update: {
          id?: string;
          trainer_id?: string;
          trainer_name?: string;
          title?: string;
          category?: string;
          level?: string;
          starts_at?: string;
          minutes?: number;
          description?: string;
          created_at?: string;
          status?: string;
          price_cents?: number;
          recording_enabled?: boolean;
          discovery_tags?: string[];
          equipment_notes?: string;
          modification_notes?: string;
          intensity?: string;
          session_type?: string;
          seat_capacity?: number | null;
        };
        Relationships: [];
      };
      meal_plans: {
        Row: {
          user_id: string;
          plan: Json;
          target: Json;
          approved_by: string | null;
          approved_at: string | null;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          plan?: Json;
          target?: Json;
          approved_by?: string | null;
          approved_at?: string | null;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          plan?: Json;
          target?: Json;
          approved_by?: string | null;
          approved_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      member_core_observations: {
        Row: { user_id: string; id: string; observed_on: string; method: string; above_cm: number | null; at_cm: number | null; below_cm: number | null; notes: string; symptoms_discomfort: string; strength_stability: string; doming_coning: string; breathing_exercise_progress: string; healthcare_professional_notes: string };
        Insert: { user_id: string; id: string; observed_on: string; method: string; above_cm?: number | null; at_cm?: number | null; below_cm?: number | null; notes?: string; symptoms_discomfort?: string; strength_stability?: string; doming_coning?: string; breathing_exercise_progress?: string; healthcare_professional_notes?: string };
        Update: Record<never, never>;
        Relationships: [];
      };
      member_fitness_goals: {
        Row: { user_id: string; id: string; title: string; completed: boolean; created_at: string; metrics: string[] };
        Insert: { user_id?: string; id: string; title: string; completed?: boolean; created_at?: string; metrics?: string[] };
        Update: { title?: string; completed?: boolean; metrics?: string[] };
        Relationships: [];
      };
      member_goal_milestones: {
        Row: { user_id: string; goal_id: string; id: string; title: string; completed: boolean; created_at: string };
        Insert: { user_id: string; goal_id: string; id: string; title: string; completed?: boolean; created_at?: string };
        Update: { completed?: boolean };
        Relationships: [];
      };
      member_workout_playback_progress: {
        Row: { user_id: string; video_id: string; position_seconds: number; completed: boolean; updated_at: string };
        Insert: { user_id: string; video_id: string; position_seconds: number; completed?: boolean; updated_at?: string };
        Update: { user_id?: string; video_id?: string; position_seconds?: number; completed?: boolean; updated_at?: string };
        Relationships: [];
      };
      member_partner_discovery: { Row:{ user_id:string;interest:string;updated_at:string }; Insert:{user_id:string;interest?:string;updated_at?:string}; Update:{user_id?:string;interest?:string;updated_at?:string}; Relationships:[] };
      member_partner_goal_shares: { Row:{member_id:string;partner_id:string;summary:string;updated_at:string};Insert:{member_id:string;partner_id:string;summary:string;updated_at?:string};Update:{member_id?:string;partner_id?:string;summary?:string;updated_at?:string};Relationships:[] };
      member_calendar_reminders: { Row:{member_id:string;plan_id:string;lead_minutes:number};Insert:{member_id:string;plan_id:string;lead_minutes:number};Update:{member_id?:string;plan_id?:string;lead_minutes?:number};Relationships:[] };
      member_live_privacy_overrides: { Row:{ user_id:string;session_id:string }; Insert:{user_id:string;session_id:string}; Update:{user_id?:string;session_id?:string}; Relationships:[] };
      member_matching_preferences: {
        Row: { user_id: string; preferences: Json };
        Insert: { user_id: string; preferences: Json };
        Update: { user_id?: string; preferences?: Json };
        Relationships: [];
      };
      member_personal_goals: {
        Row: { user_id: string; goal: string };
        Insert: { user_id?: string; goal: string };
        Update: { user_id?: string; goal?: string };
        Relationships: [];
      };
      member_progress_entries: {
        Row: {
          goal_id: string | null;
          user_id: string;
          id: string;
          metric: string;
          measured_on: string;
          label: string;
          value: number | null;
          repetitions: number | null;
          minutes: number | null;
          created_at: string;
        };
        Insert: {
          goal_id?: string | null;
          user_id: string;
          id: string;
          metric: string;
          measured_on: string;
          label?: string;
          value?: number | null;
          repetitions?: number | null;
          minutes?: number | null;
          created_at?: string;
        };
        Update: {
          goal_id?: string | null;
          user_id?: string;
          id?: string;
          metric?: string;
          measured_on?: string;
          label?: string;
          value?: number | null;
          repetitions?: number | null;
          minutes?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
      member_workout_log: {
        Row: {
          user_id: string; id: string; title: string; logged_at: string;
          activity_on: string | null; duration_minutes: number | null;
          intensity: string | null; notes: string;
        };
        Insert: {
          user_id?: string; id: string; title: string; logged_at?: string;
          activity_on?: string | null; duration_minutes?: number | null;
          intensity?: string | null; notes?: string;
        };
        Update: {
          user_id?: string; id?: string; title?: string; logged_at?: string;
          activity_on?: string | null; duration_minutes?: number | null;
          intensity?: string | null; notes?: string;
        };
        Relationships: [];
      };
      menu_shares: {
        Row: {
          client_id: string;
          nutritionist_id: string;
          client_name: string;
          nutritionist_name: string;
          created_at: string;
        };
        Insert: {
          client_id: string;
          nutritionist_id: string;
          client_name?: string;
          nutritionist_name?: string;
          created_at?: string;
        };
        Update: {
          client_id?: string;
          nutritionist_id?: string;
          client_name?: string;
          nutritionist_name?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      message_controls: {
        Row: {
          user_id: string;
          other_id: string;
          blocked: boolean;
          muted: boolean;
          read_at: string | null;
        };
        Insert: {
          user_id: string;
          other_id: string;
          blocked?: boolean;
          muted?: boolean;
          read_at?: string | null;
        };
        Update: {
          user_id?: string;
          other_id?: string;
          blocked?: boolean;
          muted?: boolean;
          read_at?: string | null;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          id: string;
          sender_id: string;
          recipient_id: string;
          sender_name: string;
          text: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          sender_id: string;
          recipient_id: string;
          sender_name: string;
          text: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          sender_id?: string;
          recipient_id?: string;
          sender_name?: string;
          text?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      moderation_actions: {
        Row: {
          id: string;
          actor_id: string;
          target_type: string;
          target_id: string;
          action: string;
          note: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_id: string;
          target_type: string;
          target_id: string;
          action: string;
          note?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          actor_id?: string;
          target_type?: string;
          target_id?: string;
          action?: string;
          note?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      moderation_appeals: {
        Row: {
          id: string;
          user_id: string;
          body: string;
          status: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          body: string;
          status?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          body?: string;
          status?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      notification_preferences: {
        Row: {
          email_updates: boolean;
          followed_trainer_updates: boolean;
          weekly_progress_summary: boolean;
          weekly_motivation: boolean;
          weekly_partner_checkin: boolean;
          quiet_start: number | null;
          quiet_end: number | null;
          quiet_timezone: string | null;
          user_id: string;
          session_updates: boolean;
          credential_updates: boolean;
          friend_activity: boolean;
          share_live_activity: boolean;
          poll_updates: boolean;
          creator_updates: boolean;
          subscriber_lives: boolean;
        };
        Insert: {
          email_updates?: boolean;
          followed_trainer_updates?: boolean;
          weekly_progress_summary?: boolean;
          weekly_motivation?: boolean;
          weekly_partner_checkin?: boolean;
          quiet_start?: number | null;
          quiet_end?: number | null;
          quiet_timezone?: string | null;
          user_id: string;
          session_updates?: boolean;
          credential_updates?: boolean;
          friend_activity?: boolean;
          share_live_activity?: boolean;
          poll_updates?: boolean;
          creator_updates?: boolean;
          subscriber_lives?: boolean;
        };
        Update: {
          email_updates?: boolean;
          followed_trainer_updates?: boolean;
          weekly_progress_summary?: boolean;
          weekly_motivation?: boolean;
          weekly_partner_checkin?: boolean;
          quiet_start?: number | null;
          quiet_end?: number | null;
          quiet_timezone?: string | null;
          user_id?: string;
          session_updates?: boolean;
          credential_updates?: boolean;
          friend_activity?: boolean;
          share_live_activity?: boolean;
          poll_updates?: boolean;
          creator_updates?: boolean;
          subscriber_lives?: boolean;
        };
        Relationships: [];
      };
      payment_disputes: {
        Row: {
          id: string;
          checkout_id: string;
          status: string;
          wallet_remaining: number | null;
          wallet_revoked: number | null;
          reconciled: boolean;
          created_at: string;
        };
        Insert: {
          id: string;
          checkout_id: string;
          status: string;
          wallet_remaining?: number | null;
          wallet_revoked?: number | null;
          reconciled?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          checkout_id?: string;
          status?: string;
          wallet_remaining?: number | null;
          wallet_revoked?: number | null;
          reconciled?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      post_comments: {
        Row: {
          id: string;
          post_id: string;
          author_id: string;
          author_name: string;
          text: string;
          created_at: string;
          is_hidden: boolean;
        };
        Insert: {
          id?: string;
          post_id: string;
          author_id: string;
          author_name: string;
          text: string;
          created_at?: string;
          is_hidden?: boolean;
        };
        Update: {
          id?: string;
          post_id?: string;
          author_id?: string;
          author_name?: string;
          text?: string;
          created_at?: string;
          is_hidden?: boolean;
        };
        Relationships: [];
      };
      post_likes: {
        Row: { post_id: string; user_id: string };
        Insert: { post_id: string; user_id: string };
        Update: { post_id?: string; user_id?: string };
        Relationships: [];
      };
      post_photos: {
        Row: {
          id: string;
          post_id: string;
          user_id: string;
          alt: string;
          status: string;
          specialist_cleared: boolean;
          original_path: string;
          display_path: string | null;
          thumbnail_path: string | null;
          review_revision: number | null;
          processing_until: string | null;
          processing_attempts: number;
          removed_at: string | null;
          created_at: string;
          reviewed_by: string | null;
          reviewed_at: string | null;
        };
        Insert: {
          id?: string;
          post_id: string;
          user_id: string;
          alt: string;
          status?: string;
          specialist_cleared?: boolean;
          original_path: string;
          display_path?: string | null;
          thumbnail_path?: string | null;
          review_revision?: number | null;
          processing_until?: string | null;
          processing_attempts?: number;
          removed_at?: string | null;
          created_at?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
        };
        Update: {
          id?: string;
          post_id?: string;
          user_id?: string;
          alt?: string;
          status?: string;
          specialist_cleared?: boolean;
          original_path?: string;
          display_path?: string | null;
          thumbnail_path?: string | null;
          review_revision?: number | null;
          processing_until?: string | null;
          processing_attempts?: number;
          removed_at?: string | null;
          created_at?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
        };
        Relationships: [];
      };
      posts: {
        Row: {
          creator_publication_id: string | null;
          shared_content_kind: string | null;
          shared_content_id: string | null;
          id: string;
          author_id: string | null;
          author_name: string;
          trybe: string;
          kind: string;
          text: string;
          created_at: string;
          is_hidden: boolean;
          is_pinned: boolean;
          visibility: string;
          official: boolean;
          audience: string;
          media_revision: number;
          ad_safe: boolean;
        };
        Insert: {
          creator_publication_id?: string | null;
          shared_content_kind?: string | null;
          shared_content_id?: string | null;
          id?: string;
          author_id?: string | null;
          author_name: string;
          trybe: string;
          kind?: string;
          text: string;
          created_at?: string;
          is_hidden?: boolean;
          is_pinned?: boolean;
          visibility?: string;
          official?: boolean;
          audience?: string;
          media_revision?: number;
          ad_safe?: boolean;
        };
        Update: {
          creator_publication_id?: string | null;
          shared_content_kind?: string | null;
          shared_content_id?: string | null;
          id?: string;
          author_id?: string | null;
          author_name?: string;
          trybe?: string;
          kind?: string;
          text?: string;
          created_at?: string;
          is_hidden?: boolean;
          is_pinned?: boolean;
          visibility?: string;
          official?: boolean;
          audience?: string;
          media_revision?: number;
          ad_safe?: boolean;
        };
        Relationships: [];
      };
      private_balance_operations: {
        Row: {
          booking_id: string;
          operation_key: string;
          intent_id: string | null;
          checkout_id: string | null;
          lease_until: string;
          status: string;
          last_error: string | null;
          created_at: string;
        };
        Insert: {
          booking_id: string;
          operation_key: string;
          intent_id?: string | null;
          checkout_id?: string | null;
          lease_until?: string;
          status?: string;
          last_error?: string | null;
          created_at?: string;
        };
        Update: {
          booking_id?: string;
          operation_key?: string;
          intent_id?: string | null;
          checkout_id?: string | null;
          lease_until?: string;
          status?: string;
          last_error?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      private_booking_holds: {
        Row: {
          id: string;
          trainer_id: string;
          member_id: string;
          day: string;
          time: string;
          expires_at: string;
          total_cents: number | null;
          terms_version: string | null;
        };
        Insert: {
          id?: string;
          trainer_id: string;
          member_id: string;
          day: string;
          time: string;
          expires_at?: string;
          total_cents?: number | null;
          terms_version?: string | null;
        };
        Update: {
          id?: string;
          trainer_id?: string;
          member_id?: string;
          day?: string;
          time?: string;
          expires_at?: string;
          total_cents?: number | null;
          terms_version?: string | null;
        };
        Relationships: [];
      };
      private_booking_payments: {
        Row: {
          receipt_id: string;
          payment_id: string;
          booking_id: string;
          stage: string;
          intent_id: string | null;
          gross_cents: number;
          fee_cents: number;
          refunded_cents: number;
          created_at: string;
        };
        Insert: {
          receipt_id?: string;
          payment_id: string;
          booking_id: string;
          stage: string;
          intent_id?: string | null;
          gross_cents: number;
          fee_cents: number;
          refunded_cents?: number;
          created_at?: string;
        };
        Update: {
          receipt_id?: string;
          payment_id?: string;
          booking_id?: string;
          stage?: string;
          intent_id?: string | null;
          gross_cents?: number;
          fee_cents?: number;
          refunded_cents?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      private_payment_methods: {
        Row: {
          booking_id: string;
          customer_id: string;
          payment_method_id: string;
        };
        Insert: {
          booking_id: string;
          customer_id: string;
          payment_method_id: string;
        };
        Update: {
          booking_id?: string;
          customer_id?: string;
          payment_method_id?: string;
        };
        Relationships: [];
      };
      private_reschedule_requests: {
        Row: {
          id: string;
          booking_id: string;
          member_id: string;
          day: string;
          time: string;
          created_at: string;
          status: string;
        };
        Insert: {
          id?: string;
          booking_id: string;
          member_id: string;
          day: string;
          time: string;
          created_at?: string;
          status?: string;
        };
        Update: {
          id?: string;
          booking_id?: string;
          member_id?: string;
          day?: string;
          time?: string;
          created_at?: string;
          status?: string;
        };
        Relationships: [];
      };
      private_room_shutdown_jobs: {
        Row: {
          booking_id: string;
          completed_at: string | null;
          last_error: string | null;
        };
        Insert: {
          booking_id: string;
          completed_at?: string | null;
          last_error?: string | null;
        };
        Update: {
          booking_id?: string;
          completed_at?: string | null;
          last_error?: string | null;
        };
        Relationships: [];
      };
      private_session_access: {
        Row: {
          checkout_id: string;
          trainer_id: string;
          member_id: string;
          day: string;
          time: string;
          starts_at: string;
          status: string;
          created_at: string;
          payment_version: number;
          total_cents: number | null;
          deposit_cents: number | null;
          balance_cents: number | null;
          terms_version: string | null;
          both_present_at: string | null;
          delivered_at: string | null;
          member_confirmed_at: string | null;
          deposit_origin: string | null;
          transfer_used: boolean;
          transfer_from: string | null;
        };
        Insert: {
          checkout_id: string;
          trainer_id: string;
          member_id: string;
          day: string;
          time: string;
          starts_at: string;
          status: string;
          created_at?: string;
          payment_version?: number;
          total_cents?: number | null;
          deposit_cents?: number | null;
          balance_cents?: number | null;
          terms_version?: string | null;
          both_present_at?: string | null;
          delivered_at?: string | null;
          member_confirmed_at?: string | null;
          deposit_origin?: string | null;
          transfer_used?: boolean;
          transfer_from?: string | null;
        };
        Update: {
          checkout_id?: string;
          trainer_id?: string;
          member_id?: string;
          day?: string;
          time?: string;
          starts_at?: string;
          status?: string;
          created_at?: string;
          payment_version?: number;
          total_cents?: number | null;
          deposit_cents?: number | null;
          balance_cents?: number | null;
          terms_version?: string | null;
          both_present_at?: string | null;
          delivered_at?: string | null;
          member_confirmed_at?: string | null;
          deposit_origin?: string | null;
          transfer_used?: boolean;
          transfer_from?: string | null;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          name: string;
          role: string;
          tokens: number;
          height: number | null;
          weight: number | null;
          goal: string | null;
          level: string | null;
          prefs: string | null;
          postpartum: boolean;
          dr_gap: string | null;
          weeks_postpartum: string | null;
          active_days: Json;
          reservations: Json;
          joined: Json;
          watch_later: Json;
          history: Json;
          partners: Json;
          ledger: Json;
          bookings: Json;
          weigh_ins: Json;
          scheduled: Json;
          created_at: string;
          updated_at: string;
          extra: Json;
          avatar_url: string | null;
          focus_tags: string[];
        };
        Insert: {
          id: string;
          name?: string;
          role?: string;
          tokens?: number;
          height?: number | null;
          weight?: number | null;
          goal?: string | null;
          level?: string | null;
          prefs?: string | null;
          postpartum?: boolean;
          dr_gap?: string | null;
          weeks_postpartum?: string | null;
          active_days?: Json;
          reservations?: Json;
          joined?: Json;
          watch_later?: Json;
          history?: Json;
          partners?: Json;
          ledger?: Json;
          bookings?: Json;
          weigh_ins?: Json;
          scheduled?: Json;
          created_at?: string;
          updated_at?: string;
          extra?: Json;
          avatar_url?: string | null;
          focus_tags?: string[];
        };
        Update: {
          id?: string;
          name?: string;
          role?: string;
          tokens?: number;
          height?: number | null;
          weight?: number | null;
          goal?: string | null;
          level?: string | null;
          prefs?: string | null;
          postpartum?: boolean;
          dr_gap?: string | null;
          weeks_postpartum?: string | null;
          active_days?: Json;
          reservations?: Json;
          joined?: Json;
          watch_later?: Json;
          history?: Json;
          partners?: Json;
          ledger?: Json;
          bookings?: Json;
          weigh_ins?: Json;
          scheduled?: Json;
          created_at?: string;
          updated_at?: string;
          extra?: Json;
          avatar_url?: string | null;
          focus_tags?: string[];
        };
        Relationships: [];
      };
      program_assets: {
        Row: {
          id: string;
          trainer_id: string;
          path: string;
          title: string;
          review_status: string;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          trainer_id: string;
          path: string;
          title: string;
          review_status?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          trainer_id?: string;
          path?: string;
          title?: string;
          review_status?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      program_audit: {
        Row: {
          id: string;
          actor: string | null;
          program_id: string | null;
          action: string;
          detail: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor?: string | null;
          program_id?: string | null;
          action: string;
          detail?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          actor?: string | null;
          program_id?: string | null;
          action?: string;
          detail?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      program_commerce: {
        Row: {
          singleton: boolean;
          enabled: boolean;
          commission_bps: number | null;
          terms_version: string | null;
          approved_by: string | null;
          approved_at: string | null;
        };
        Insert: {
          singleton?: boolean;
          enabled?: boolean;
          commission_bps?: number | null;
          terms_version?: string | null;
          approved_by?: string | null;
          approved_at?: string | null;
        };
        Update: {
          singleton?: boolean;
          enabled?: boolean;
          commission_bps?: number | null;
          terms_version?: string | null;
          approved_by?: string | null;
          approved_at?: string | null;
        };
        Relationships: [];
      };
      program_disputes: {
        Row: { id: string; order_id: string; status: string };
        Insert: { id: string; order_id: string; status: string };
        Update: { id?: string; order_id?: string; status?: string };
        Relationships: [];
      };
      program_download_events: {
        Row: {
          id: string;
          user_id: string;
          asset_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          asset_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          asset_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      program_download_progress: {
        Row: {
          user_id: string;
          edition_id: string;
          asset_id: string;
          completed: boolean;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          edition_id: string;
          asset_id: string;
          completed?: boolean;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          edition_id?: string;
          asset_id?: string;
          completed?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      program_drafts: {
        Row: { program_id: string; document: Json; updated_at: string };
        Insert: { program_id: string; document: Json; updated_at?: string };
        Update: { program_id?: string; document?: Json; updated_at?: string };
        Relationships: [];
      };
      program_edition_assets: {
        Row: { edition_id: string; asset_id: string };
        Insert: { edition_id: string; asset_id: string };
        Update: { edition_id?: string; asset_id?: string };
        Relationships: [];
      };
      program_edition_images: {
        Row: { edition_id: string; image_id: string };
        Insert: { edition_id: string; image_id: string };
        Update: { edition_id?: string; image_id?: string };
        Relationships: [];
      };
      program_edition_videos: {
        Row: { edition_id: string; video_id: string };
        Insert: { edition_id: string; video_id: string };
        Update: { edition_id?: string; video_id?: string };
        Relationships: [];
      };
      program_editions: {
        Row: {
          id: string;
          program_id: string;
          version: number;
          document: Json;
          review_status: string;
          review_note: string;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          program_id: string;
          version: number;
          document: Json;
          review_status?: string;
          review_note?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          program_id?: string;
          version?: number;
          document?: Json;
          review_status?: string;
          review_note?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      program_enrollments: {
        Row: {
          user_id: string;
          program_id: string;
          edition_id: string;
          starts_at: string;
          expires_at: string | null;
          source: string;
          state: string;
          order_id: string | null;
          verification_reference: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          program_id: string;
          edition_id: string;
          starts_at?: string;
          expires_at?: string | null;
          source: string;
          state?: string;
          order_id?: string | null;
          verification_reference?: string | null;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          program_id?: string;
          edition_id?: string;
          starts_at?: string;
          expires_at?: string | null;
          source?: string;
          state?: string;
          order_id?: string | null;
          verification_reference?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      program_images: {
        Row: {
          id: string;
          trainer_id: string;
          object_path: string;
          review_status: string;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          trainer_id: string;
          object_path: string;
          review_status?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          trainer_id?: string;
          object_path?: string;
          review_status?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      program_member_enrollments: {
        Row: {
          user_id: string | null;
          program_id: string | null;
          edition_id: string | null;
          source: string | null;
          state: string | null;
          verification_reference: string | null;
          starts_at: string | null;
          expires_at: string | null;
          created_at: string | null;
        };
        Insert: {
          user_id?: string | null;
          program_id?: string | null;
          edition_id?: string | null;
          source?: string | null;
          state?: string | null;
          verification_reference?: string | null;
          starts_at?: string | null;
          expires_at?: string | null;
          created_at?: string | null;
        };
        Update: {
          user_id?: string | null;
          program_id?: string | null;
          edition_id?: string | null;
          source?: string | null;
          state?: string | null;
          verification_reference?: string | null;
          starts_at?: string | null;
          expires_at?: string | null;
          created_at?: string | null;
        };
        Relationships: [];
      };
      program_orders: {
        Row: {
          id: string;
          program_id: string;
          edition_id: string;
          user_id: string;
          trainer_id: string;
          price_cents: number;
          access_days: number | null;
          commission_bps: number;
          terms_version: string;
          destination: string;
          checkout_id: string | null;
          intent_id: string | null;
          status: string;
          fee_cents: number | null;
          refunded_cents: number;
          refund_pending: boolean;
          payout_dirty: boolean;
          paid_at: string | null;
          created_at: string;
          expires_at: string;
        };
        Insert: {
          id?: string;
          program_id: string;
          edition_id: string;
          user_id: string;
          trainer_id: string;
          price_cents: number;
          access_days?: number | null;
          commission_bps: number;
          terms_version: string;
          destination: string;
          checkout_id?: string | null;
          intent_id?: string | null;
          status?: string;
          fee_cents?: number | null;
          refunded_cents?: number;
          refund_pending?: boolean;
          payout_dirty?: boolean;
          paid_at?: string | null;
          created_at?: string;
          expires_at?: string;
        };
        Update: {
          id?: string;
          program_id?: string;
          edition_id?: string;
          user_id?: string;
          trainer_id?: string;
          price_cents?: number;
          access_days?: number | null;
          commission_bps?: number;
          terms_version?: string;
          destination?: string;
          checkout_id?: string | null;
          intent_id?: string | null;
          status?: string;
          fee_cents?: number | null;
          refunded_cents?: number;
          refund_pending?: boolean;
          payout_dirty?: boolean;
          paid_at?: string | null;
          created_at?: string;
          expires_at?: string;
        };
        Relationships: [];
      };
      program_payout_operations: {
        Row: {
          id: string;
          order_id: string;
          sequence: number;
          kind: string;
          amount: number;
          transfer_id: string | null;
          provider_id: string | null;
          lease_until: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          sequence: number;
          kind: string;
          amount: number;
          transfer_id?: string | null;
          provider_id?: string | null;
          lease_until?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          sequence?: number;
          kind?: string;
          amount?: number;
          transfer_id?: string | null;
          provider_id?: string | null;
          lease_until?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      program_progress: {
        Row: {
          user_id: string;
          edition_id: string;
          step_id: string;
          completed: boolean;
          variation_id: string | null;
          elapsed_seconds: number;
          resumed_at: string;
        };
        Insert: {
          user_id: string;
          edition_id: string;
          step_id: string;
          completed?: boolean;
          variation_id?: string | null;
          elapsed_seconds?: number;
          resumed_at?: string;
        };
        Update: {
          user_id?: string;
          edition_id?: string;
          step_id?: string;
          completed?: boolean;
          variation_id?: string | null;
          elapsed_seconds?: number;
          resumed_at?: string;
        };
        Relationships: [];
      };
      program_refund_requests: {
        Row: {
          order_id: string;
          requested_by: string | null;
          reason: string;
          provider_id: string | null;
          completed_at: string | null;
          created_at: string;
        };
        Insert: {
          order_id: string;
          requested_by?: string | null;
          reason: string;
          provider_id?: string | null;
          completed_at?: string | null;
          created_at?: string;
        };
        Update: {
          order_id?: string;
          requested_by?: string | null;
          reason?: string;
          provider_id?: string | null;
          completed_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      program_subscription_enrollments: {
        Row: {
          user_id: string;
          edition_id: string;
          program_id: string;
          created_at: string;
        };
        Insert: {
          user_id: string;
          edition_id: string;
          program_id: string;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          edition_id?: string;
          program_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      program_usage: {
        Row: {
          id: string;
          user_id: string;
          edition_id: string;
          step_id: string;
          video_id: string;
          reported_seconds: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          edition_id: string;
          step_id: string;
          video_id: string;
          reported_seconds?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          edition_id?: string;
          step_id?: string;
          video_id?: string;
          reported_seconds?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      public_workout_catalog: {
        Row: {
          id: string | null;
          user_id: string | null;
          title: string | null;
          category: string | null;
          level: string | null;
          path: string | null;
          created_at: string | null;
          minutes: number | null;
          equipment: string | null;
          pregnancy_safe: boolean | null;
          playlist: string | null;
          breaks: number[] | null;
          break_seconds: number | null;
          required_equipment: string[] | null;
          optional_equipment: string[] | null;
          description: string | null;
          spotify_url: string | null;
          review_status: string | null;
          access_scope: string | null;
          discovery_tags: string[] | null;
          discovery_focus_tags: string[] | null;
          intensity: string | null;
          modification_notes: string | null;
        };
        Insert: {
          id?: string | null;
          user_id?: string | null;
          title?: string | null;
          category?: string | null;
          level?: string | null;
          path?: string | null;
          created_at?: string | null;
          minutes?: number | null;
          equipment?: string | null;
          pregnancy_safe?: boolean | null;
          playlist?: string | null;
          breaks?: number[] | null;
          break_seconds?: number | null;
          required_equipment?: string[] | null;
          optional_equipment?: string[] | null;
          description?: string | null;
          spotify_url?: string | null;
          review_status?: string | null;
          access_scope?: string | null;
          discovery_tags?: string[] | null;
          discovery_focus_tags?: string[] | null;
          intensity?: string | null;
          modification_notes?: string | null;
        };
        Update: {
          id?: string | null;
          user_id?: string | null;
          title?: string | null;
          category?: string | null;
          level?: string | null;
          path?: string | null;
          created_at?: string | null;
          minutes?: number | null;
          equipment?: string | null;
          pregnancy_safe?: boolean | null;
          playlist?: string | null;
          breaks?: number[] | null;
          break_seconds?: number | null;
          required_equipment?: string[] | null;
          optional_equipment?: string[] | null;
          description?: string | null;
          spotify_url?: string | null;
          review_status?: string | null;
          access_scope?: string | null;
          discovery_tags?: string[] | null;
          discovery_focus_tags?: string[] | null;
          intensity?: string | null;
          modification_notes?: string | null;
        };
        Relationships: [];
      };
      push_reminders: {
        Row: {
          id: string;
          user_id: string;
          live_id: string;
          body: string;
          fire_at: string;
          sent: boolean;
        };
        Insert: {
          id?: string;
          user_id: string;
          live_id: string;
          body: string;
          fire_at: string;
          sent?: boolean;
        };
        Update: {
          id?: string;
          user_id?: string;
          live_id?: string;
          body?: string;
          fire_at?: string;
          sent?: boolean;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          endpoint: string;
          user_id: string;
          p256dh: string;
          auth: string;
          created_at: string;
        };
        Insert: {
          endpoint: string;
          user_id: string;
          p256dh: string;
          auth: string;
          created_at?: string;
        };
        Update: {
          endpoint?: string;
          user_id?: string;
          p256dh?: string;
          auth?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      qa_livekit_attendance: {
        Row: { room_name: string; user_id: string; verified_at: string };
        Insert: { room_name: string; user_id: string; verified_at?: string };
        Update: { room_name?: string; user_id?: string; verified_at?: string };
        Relationships: [];
      };
      recording_start_locks: {
        Row: { session_id: string; reserved_at: string };
        Insert: { session_id: string; reserved_at?: string };
        Update: { session_id?: string; reserved_at?: string };
        Relationships: [];
      };
      refund_jobs: {
        Row: {
          checkout_id: string;
          reason: string;
          requested_at: string;
          completed_at: string | null;
          provider_id: string | null;
          target_cents: number | null;
          last_error: string | null;
          attempts: number;
        };
        Insert: {
          checkout_id: string;
          reason: string;
          requested_at?: string;
          completed_at?: string | null;
          provider_id?: string | null;
          target_cents?: number | null;
          last_error?: string | null;
          attempts?: number;
        };
        Update: {
          checkout_id?: string;
          reason?: string;
          requested_at?: string;
          completed_at?: string | null;
          provider_id?: string | null;
          target_cents?: number | null;
          last_error?: string | null;
          attempts?: number;
        };
        Relationships: [];
      };
      reviews: {
        Row: {
          participation_kind: string | null;
          participation_ref: string | null;
          hidden: boolean;
          reply_hidden: boolean;
          id: string;
          trainer_id: string;
          author_id: string | null;
          author_name: string;
          text: string;
          stars: number;
          reply: string | null;
          created_at: string;
        };
        Insert: {
          participation_kind?: string | null;
          participation_ref?: string | null;
          hidden?: boolean;
          reply_hidden?: boolean;
          id?: string;
          trainer_id: string;
          author_id?: string | null;
          author_name: string;
          text: string;
          stars?: number;
          reply?: string | null;
          created_at?: string;
        };
        Update: {
          participation_kind?: string | null;
          participation_ref?: string | null;
          hidden?: boolean;
          reply_hidden?: boolean;
          id?: string;
          trainer_id?: string;
          author_id?: string | null;
          author_name?: string;
          text?: string;
          stars?: number;
          reply?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      room_shutdown_jobs: {
        Row: { session_id: string; completed_at: string | null };
        Insert: { session_id: string; completed_at?: string | null };
        Update: { session_id?: string; completed_at?: string | null };
        Relationships: [];
      };
      school_tutorials: {
        Row: {
          id: string;
          audience: string;
          category: string;
          title: string;
          instructions: string;
          screenshots: Json;
          video_id: string | null;
          published: boolean;
          updated_at: string;
        };
        Insert: {
          id?: string;
          audience: string;
          category: string;
          title: string;
          instructions?: string;
          screenshots?: Json;
          video_id?: string | null;
          published?: boolean;
          updated_at?: string;
        };
        Update: {
          id?: string;
          audience?: string;
          category?: string;
          title?: string;
          instructions?: string;
          screenshots?: Json;
          video_id?: string | null;
          published?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      workout_thumbnails: {
        Row: { video_id: string; image_id: string }
        Insert: { video_id: string; image_id: string }
        Update: { video_id?: string; image_id?: string }
        Relationships: []
      }
      spotlight_campaigns: {
        Row: {
          id: string;
          trainer_id: string;
          target_type: string;
          target_id: string;
          package_id: string;
          budget_cents: number;
          tags: string[];
          status: string;
          admin_eligible: boolean;
          admin_note: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          trainer_id: string;
          target_type: string;
          target_id: string;
          package_id: string;
          budget_cents: number;
          tags?: string[];
          status?: string;
          admin_eligible?: boolean;
          admin_note?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          trainer_id?: string;
          target_type?: string;
          target_id?: string;
          package_id?: string;
          budget_cents?: number;
          tags?: string[];
          status?: string;
          admin_eligible?: boolean;
          admin_note?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      spotlight_packages: {
        Row: {
          id: string;
          days: number;
          price_cents: number;
          available: boolean;
          inventory: number;
          updated_at: string;
        };
        Insert: {
          id?: string;
          days: number;
          price_cents: number;
          available?: boolean;
          inventory?: number;
          updated_at?: string;
        };
        Update: {
          id?: string;
          days?: number;
          price_cents?: number;
          available?: boolean;
          inventory?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      stripe_event_processing: {
        Row: { id: string; completed_at: string | null; lease_until: string };
        Insert: {
          id: string;
          completed_at?: string | null;
          lease_until: string;
        };
        Update: {
          id?: string;
          completed_at?: string | null;
          lease_until?: string;
        };
        Relationships: [];
      };
      stripe_provider_state: {
        Row: {
          scope: string;
          id: string;
          kind: string;
          status: string;
          amount: number | null;
          currency: string | null;
          parent_id: string | null;
          trainer_id: string | null;
          observed_at: string;
        };
        Insert: {
          scope: string;
          id: string;
          kind: string;
          status: string;
          amount?: number | null;
          currency?: string | null;
          parent_id?: string | null;
          trainer_id?: string | null;
          observed_at: string;
        };
        Update: {
          scope?: string;
          id?: string;
          kind?: string;
          status?: string;
          amount?: number | null;
          currency?: string | null;
          parent_id?: string | null;
          trainer_id?: string | null;
          observed_at?: string;
        };
        Relationships: [];
      };
      stripe_reconciliation_cursors: {
        Row: {
          scope: string;
          since_epoch: number;
          until_epoch: number;
          after_id: string | null;
        };
        Insert: {
          scope: string;
          since_epoch: number;
          until_epoch: number;
          after_id?: string | null;
        };
        Update: {
          scope?: string;
          since_epoch?: number;
          until_epoch?: number;
          after_id?: string | null;
        };
        Relationships: [];
      };
      stripe_refund_operations: {
        Row: {
          operation_key: string;
          intent_id: string;
          target_cents: number;
          provider_id: string | null;
          attempt_key: string;
          attempt_cents: number | null;
          started_at: string;
        };
        Insert: {
          operation_key: string;
          intent_id: string;
          target_cents: number;
          provider_id?: string | null;
          attempt_key: string;
          attempt_cents?: number | null;
          started_at?: string;
        };
        Update: {
          operation_key?: string;
          intent_id?: string;
          target_cents?: number;
          provider_id?: string | null;
          attempt_key?: string;
          attempt_cents?: number | null;
          started_at?: string;
        };
        Relationships: [];
      };
      subscriber_live_access: {
        Row: {
          session_id: string;
          user_id: string;
          reserved_at: string;
          attended_at: string | null;
          paid_rebooked_at: string | null;
          allowance_month: string | null;
          trainer_id: string | null;
          hold_until: string | null;
        };
        Insert: {
          session_id: string;
          user_id: string;
          reserved_at?: string;
          attended_at?: string | null;
          paid_rebooked_at?: string | null;
          allowance_month?: string | null;
          trainer_id?: string | null;
          hold_until?: string | null;
        };
        Update: {
          session_id?: string;
          user_id?: string;
          reserved_at?: string;
          attended_at?: string | null;
          paid_rebooked_at?: string | null;
          allowance_month?: string | null;
          trainer_id?: string | null;
          hold_until?: string | null;
        };
        Relationships: [];
      };
      trainer_accounts: {
        Row: {
          user_id: string;
          slug: string | null;
          stripe_account_id: string | null;
          payouts_enabled: boolean;
          created_at: string;
        };
        Insert: {
          user_id: string;
          slug?: string | null;
          stripe_account_id?: string | null;
          payouts_enabled?: boolean;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          slug?: string | null;
          stripe_account_id?: string | null;
          payouts_enabled?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      trainer_busy: {
        Row: {
          trainer_id: string;
          day: string;
          time: string;
          source: string;
          created_at: string;
        };
        Insert: {
          trainer_id: string;
          day: string;
          time?: string;
          source?: string;
          created_at?: string;
        };
        Update: {
          trainer_id?: string;
          day?: string;
          time?: string;
          source?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      trainer_credential_requirements: {
        Row: {
          trainer_id: string;
          credential_name: string;
          created_by: string;
        };
        Insert: {
          trainer_id: string;
          credential_name: string;
          created_by: string;
        };
        Update: {
          trainer_id?: string;
          credential_name?: string;
          created_by?: string;
        };
        Relationships: [];
      };
      trainer_earnings: {
        Row: {
          id: string;
          trainer_slug: string;
          source: string;
          ref: string;
          gross_cents: number;
          fee_cents: number;
          net_cents: number;
          share_pct: number;
          payout_cents: number;
          status: string;
          transfer_id: string | null;
          created_at: string;
          transfer_reversed_cents: number;
          reversal_target_cents: number;
          withheld_cents: number;
          operation_key: string | null;
          operation_kind: string | null;
          operation_amount: number | null;
          operation_target: number | null;
          operation_lease_until: string | null;
          adjustment_for: string | null;
          fulfillment_pending: boolean;
          operation_started_at: string | null;
        };
        Insert: {
          id?: string;
          trainer_slug: string;
          source: string;
          ref: string;
          gross_cents: number;
          fee_cents: number;
          net_cents: number;
          share_pct: number;
          payout_cents: number;
          status?: string;
          transfer_id?: string | null;
          created_at?: string;
          transfer_reversed_cents?: number;
          reversal_target_cents?: number;
          withheld_cents?: number;
          operation_key?: string | null;
          operation_kind?: string | null;
          operation_amount?: number | null;
          operation_target?: number | null;
          operation_lease_until?: string | null;
          adjustment_for?: string | null;
          fulfillment_pending?: boolean;
          operation_started_at?: string | null;
        };
        Update: {
          id?: string;
          trainer_slug?: string;
          source?: string;
          ref?: string;
          gross_cents?: number;
          fee_cents?: number;
          net_cents?: number;
          share_pct?: number;
          payout_cents?: number;
          status?: string;
          transfer_id?: string | null;
          created_at?: string;
          transfer_reversed_cents?: number;
          reversal_target_cents?: number;
          withheld_cents?: number;
          operation_key?: string | null;
          operation_kind?: string | null;
          operation_amount?: number | null;
          operation_target?: number | null;
          operation_lease_until?: string | null;
          adjustment_for?: string | null;
          fulfillment_pending?: boolean;
          operation_started_at?: string | null;
        };
        Relationships: [];
      };
      trainer_program_workouts: {
        Row: { program_id: string; video_id: string; position: number };
        Insert: { program_id: string; video_id: string; position: number };
        Update: { program_id?: string; video_id?: string; position?: number };
        Relationships: [];
      };
      trainer_programs: {
        Row: {
          id: string;
          trainer_id: string;
          title: string;
          description: string;
          published: boolean;
          created_at: string;
          builder_version: number;
          summary: Json;
          current_edition: string | null;
          blocked: boolean;
        };
        Insert: {
          id?: string;
          trainer_id: string;
          title: string;
          description?: string;
          published?: boolean;
          created_at?: string;
          builder_version?: number;
          summary?: Json;
          current_edition?: string | null;
          blocked?: boolean;
        };
        Update: {
          id?: string;
          trainer_id?: string;
          title?: string;
          description?: string;
          published?: boolean;
          created_at?: string;
          builder_version?: number;
          summary?: Json;
          current_edition?: string | null;
          blocked?: boolean;
        };
        Relationships: [];
      };
      trainer_store_items: {
        Row: {
          id: string;
          trainer_id: string;
          title: string;
          description: string;
          price_cents: number;
          image_url: string | null;
          external_url: string;
          item_type: string;
          published: boolean;
          moderation_held: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          trainer_id: string;
          title: string;
          description?: string;
          price_cents?: number;
          image_url?: string | null;
          external_url: string;
          item_type?: string;
          published?: boolean;
          moderation_held?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          trainer_id?: string;
          title?: string;
          description?: string;
          price_cents?: number;
          image_url?: string | null;
          external_url?: string;
          item_type?: string;
          published?: boolean;
          moderation_held?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      trainer_videos: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          category: string;
          level: string;
          path: string;
          created_at: string;
          minutes: number;
          breaks: number[];
          equipment: string;
          pregnancy_safe: boolean;
          playlist: string;
          break_seconds: number;
          goals: string[];
          review_status: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          review_note: string;
          required_equipment: string[] | null;
          optional_equipment: string[] | null;
          description: string;
          spotify_url: string | null;
          access_scope: string;
          registration_required: boolean;
          discovery_tags: string[];
          intensity: string;
          modification_notes: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          category?: string;
          level?: string;
          path: string;
          created_at?: string;
          minutes?: number;
          breaks?: number[];
          equipment?: string;
          pregnancy_safe?: boolean;
          playlist?: string;
          break_seconds?: number;
          goals?: string[];
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          review_note?: string;
          required_equipment?: string[] | null;
          optional_equipment?: string[] | null;
          description?: string;
          spotify_url?: string | null;
          access_scope?: string;
          registration_required?: boolean;
          discovery_tags?: string[];
          intensity?: string;
          modification_notes?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          category?: string;
          level?: string;
          path?: string;
          created_at?: string;
          minutes?: number;
          breaks?: number[];
          equipment?: string;
          pregnancy_safe?: boolean;
          playlist?: string;
          break_seconds?: number;
          goals?: string[];
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          review_note?: string;
          required_equipment?: string[] | null;
          optional_equipment?: string[] | null;
          description?: string;
          spotify_url?: string | null;
          access_scope?: string;
          registration_required?: boolean;
          discovery_tags?: string[];
          intensity?: string;
          modification_notes?: string;
        };
        Relationships: [];
      };
      trybe_memberships: {
        Row: { user_id: string; trybe_id: string; joined_at: string };
        Insert: { user_id: string; trybe_id: string; joined_at?: string };
        Update: { user_id?: string; trybe_id?: string; joined_at?: string };
        Relationships: [];
      };
      trybe_poll_ballots: {
        Row: { poll_id: string; user_id: string; updated_at: string };
        Insert: { poll_id: string; user_id: string; updated_at?: string };
        Update: { poll_id?: string; user_id?: string; updated_at?: string };
        Relationships: [];
      };
      trybe_poll_choices: {
        Row: { poll_id: string; user_id: string; option_id: string };
        Insert: { poll_id: string; user_id: string; option_id: string };
        Update: { poll_id?: string; user_id?: string; option_id?: string };
        Relationships: [];
      };
      trybe_poll_notice_jobs: {
        Row: {
          poll_id: string;
          cursor_id: string | null;
          finished_at: string | null;
          created_at: string;
        };
        Insert: {
          poll_id: string;
          cursor_id?: string | null;
          finished_at?: string | null;
          created_at?: string;
        };
        Update: {
          poll_id?: string;
          cursor_id?: string | null;
          finished_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      trybe_poll_options: {
        Row: { poll_id: string; id: string; position: number; label: string };
        Insert: {
          poll_id: string;
          id?: string;
          position: number;
          label: string;
        };
        Update: {
          poll_id?: string;
          id?: string;
          position?: number;
          label?: string;
        };
        Relationships: [];
      };
      trybe_polls: {
        Row: {
          post_id: string;
          question: string;
          description: string;
          max_selections: number;
          expires_at: string | null;
          closed_at: string | null;
          revision: number;
        };
        Insert: {
          post_id: string;
          question: string;
          description?: string;
          max_selections?: number;
          expires_at?: string | null;
          closed_at?: string | null;
          revision?: number;
        };
        Update: {
          post_id?: string;
          question?: string;
          description?: string;
          max_selections?: number;
          expires_at?: string | null;
          closed_at?: string | null;
          revision?: number;
        };
        Relationships: [];
      };
      trybes: {
        Row: {
          description: string;
          admission_mode: string;
          id: string;
          name: string;
          owner_id: string;
          kind: string;
          created_at: string;
        };
        Insert: {
          description?: string;
          admission_mode?: string;
          id: string;
          name: string;
          owner_id: string;
          kind?: string;
          created_at?: string;
        };
        Update: {
          description?: string;
          admission_mode?: string;
          id?: string;
          name?: string;
          owner_id?: string;
          kind?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: { id: string; user_id: string; role: string };
        Insert: { id?: string; user_id: string; role: string };
        Update: { id?: string; user_id?: string; role?: string };
        Relationships: [];
      };
      video_uploads: {
        Row: {
          guid: string;
          user_id: string;
          library_id: string;
          created_at: string;
          access_scope: string;
        };
        Insert: {
          guid: string;
          user_id: string;
          library_id: string;
          created_at?: string;
          access_scope?: string;
        };
        Update: {
          guid?: string;
          user_id?: string;
          library_id?: string;
          created_at?: string;
          access_scope?: string;
        };
        Relationships: [];
      };
      waitlist_entries: {
        Row: {
          id: string;
          email: string;
          role: string;
          created_at: string;
          heard_from: string | null;
          live_class_interest: string | null;
          notify_new_coaches: boolean;
        };
        Insert: {
          id?: string;
          email: string;
          role?: string;
          created_at?: string;
          heard_from?: string | null;
          live_class_interest?: string | null;
          notify_new_coaches?: boolean;
        };
        Update: {
          id?: string;
          email?: string;
          role?: string;
          created_at?: string;
          heard_from?: string | null;
          live_class_interest?: string | null;
          notify_new_coaches?: boolean;
        };
        Relationships: [];
      };
      wallet_redemptions: {
        Row: {
          id: string;
          lot_id: string;
          unit_index: number;
          user_id: string;
          session_id: string;
          cancelled: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          lot_id: string;
          unit_index: number;
          user_id: string;
          session_id: string;
          cancelled?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          lot_id?: string;
          unit_index?: number;
          user_id?: string;
          session_id?: string;
          cancelled?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      wallet_token_lots: {
        Row: {
          id: string;
          user_id: string;
          purchased: number;
          remaining: number;
          gross_cents: number;
          fee_cents: number;
          created_at: string;
          revoked: number;
          frozen: boolean;
        };
        Insert: {
          id: string;
          user_id: string;
          purchased: number;
          remaining: number;
          gross_cents: number;
          fee_cents: number;
          created_at?: string;
          revoked?: number;
          frozen?: boolean;
        };
        Update: {
          id?: string;
          user_id?: string;
          purchased?: number;
          remaining?: number;
          gross_cents?: number;
          fee_cents?: number;
          created_at?: string;
          revoked?: number;
          frozen?: boolean;
        };
        Relationships: [];
      };
      wallet_token_units: {
        Row: {
          lot_id: string;
          unit_index: number;
          state: string;
          redemption_id: string | null;
        };
        Insert: {
          lot_id: string;
          unit_index: number;
          state: string;
          redemption_id?: string | null;
        };
        Update: {
          lot_id?: string;
          unit_index?: number;
          state?: string;
          redemption_id?: string | null;
        };
        Relationships: [];
      };
      live_sponsor_campaigns: {
        Row: { campaign_id: string; enabled: boolean; creative_approved: boolean; sponsor_eligible: boolean; video_seconds: number | null; starts_at: string; ends_at: string; scope: string; class_id: string | null; trainer_id: string | null; category: string | null; max_impressions: number; viewer_daily_cap: number };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      water_break_campaigns: {
        Row: {
          id: string;
          title: string;
          creative_url: string;
          destination_url: string;
          active: boolean;
          start_at: string | null;
          end_at: string | null;
          created_at: string;
          creative_type: string;
        };
        Insert: {
          id?: string;
          title: string;
          creative_url: string;
          destination_url: string;
          active?: boolean;
          start_at?: string | null;
          end_at?: string | null;
          created_at?: string;
          creative_type?: string;
        };
        Update: {
          id?: string;
          title?: string;
          creative_url?: string;
          destination_url?: string;
          active?: boolean;
          start_at?: string | null;
          end_at?: string | null;
          created_at?: string;
          creative_type?: string;
        };
        Relationships: [];
      };
      water_break_events: {
        Row: {
          id: string;
          campaign_id: string;
          video_id: string;
          viewer_id: string | null;
          break_second: number;
          event_type: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          video_id: string;
          viewer_id?: string | null;
          break_second: number;
          event_type: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          campaign_id?: string;
          video_id?: string;
          viewer_id?: string | null;
          break_second?: number;
          event_type?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      water_break_impressions: {
        Row: {
          id: string;
          campaign_id: string;
          video_id: string;
          playback_id: string;
          break_second: number;
          recorded_at: string;
          viewer_id: string | null;
          impression_day: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          video_id: string;
          playback_id: string;
          break_second: number;
          recorded_at?: string;
          viewer_id?: string | null;
          impression_day?: string;
        };
        Update: {
          id?: string;
          campaign_id?: string;
          video_id?: string;
          playback_id?: string;
          break_second?: number;
          recorded_at?: string;
          viewer_id?: string | null;
          impression_day?: string;
        };
        Relationships: [];
      };
      workout_comments: {
        Row: {
          id: string;
          video_id: string;
          author_id: string;
          author_name: string;
          text: string;
          parent_id: string | null;
          hidden: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          video_id: string;
          author_id: string;
          author_name: string;
          text: string;
          parent_id?: string | null;
          hidden?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          video_id?: string;
          author_id?: string;
          author_name?: string;
          text?: string;
          parent_id?: string | null;
          hidden?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      workout_feedback: {
        Row: {
          video_id: string;
          user_id: string;
          tags: string[];
          excluded: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          video_id: string;
          user_id: string;
          tags: string[];
          excluded?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          video_id?: string;
          user_id?: string;
          tags?: string[];
          excluded?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      workout_feedback_blocks: {
        Row: { video_id: string; user_id: string };
        Insert: { video_id: string; user_id: string };
        Update: { video_id?: string; user_id?: string };
        Relationships: [];
      };
      workout_feedback_config: {
        Row: { singleton: boolean; min_members: number; agreement_bps: number };
        Insert: {
          singleton?: boolean;
          min_members?: number;
          agreement_bps?: number;
        };
        Update: {
          singleton?: boolean;
          min_members?: number;
          agreement_bps?: number;
        };
        Relationships: [];
      };
      workout_feedback_totals: {
        Row: { video_id: string; respondents: number; counts: Json };
        Insert: { video_id: string; respondents?: number; counts?: Json };
        Update: { video_id?: string; respondents?: number; counts?: Json };
        Relationships: [];
      };
      youth_consents: {
        Row: {
          id: string;
          user_id: string;
          contributor_name: string;
          contributor_age: number;
          guardian_name: string;
          guardian_email: string;
          guardian_signature: string;
          release_agreed: boolean;
          status: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          contributor_name: string;
          contributor_age: number;
          guardian_name: string;
          guardian_email: string;
          guardian_signature: string;
          release_agreed?: boolean;
          status?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          contributor_name?: string;
          contributor_age?: number;
          guardian_name?: string;
          guardian_email?: string;
          guardian_signature?: string;
          release_agreed?: boolean;
          status?: string;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<never, never>;
    Functions: {
      claim_account_notification_email: {
        Args: never;
        Returns: { notice_id: string; lease_token: string }[];
      };
      prepare_account_notification_email: {
        Args: { p_notice: string; p_lease: string };
        Returns: {
          recipient: string;
          kind: string;
          quiet_start: number | null;
          quiet_end: number | null;
          quiet_timezone: string | null;
        }[];
      };
      finish_account_notification_email: {
        Args: { p_notice: string; p_lease: string; p_outcome: string };
        Returns: boolean;
      };
      set_workout_completion_metric_consent:{Args:{p_owner:string;p_video:string;p_share:boolean};Returns:boolean};
      my_workout_completion_metric_consent:{Args:{p_owner:string;p_video:string};Returns:boolean};
      creator_workout_completion_metric: { Args: { p_month: string; p_owner: string }; Returns: Json };
      record_public_search_outcome:{Args:{p_owner:string;p_source:string;p_outcome:string};Returns:undefined};
      founder_public_search_outcomes:{Args:{p_days?:number};Returns:Json};
      save_friend_discovery_profile:{Args:{p_owner:string;p_enabled:boolean;p_interest:string;p_username:string;p_connections:boolean};Returns:undefined};
      read_friend_discovery_profile:{Args:{p_owner:string};Returns:Json};
      list_friend_discovery_candidates:{Args:{p_owner:string;p_query?:string;p_page?:number;p_target?:string};Returns:{member_id:string;display_name:string;interest:string;username:string|null;shared_public_trybe:boolean;mutual_connection:boolean}[]};
      list_coaching_permissions_for_account:{Args:{p_owner:string};Returns:{other_id:string;other_name:string;state:string;shared_scopes:string[]}[]};
      change_coaching_relationship_for_account:{Args:{p_owner:string;p_other:string;p_action:string};Returns:undefined};
      set_private_photo_grant:{Args:{p_member:string;p_trainer:string;p_key:string;p_enabled:boolean};Returns:undefined};
      list_private_photo_grants:{Args:{p_member:string;p_key:string};Returns:{trainer_id:string;trainer_name:string;shared:boolean}[]};
      list_coach_private_photos:{Args:{p_trainer:string;p_member:string};Returns:{photo_key:string}[]};
      authorize_coach_private_photo:{Args:{p_trainer:string;p_member:string;p_key:string;p_audit:boolean};Returns:string};
      save_private_progress_photo_annotation:{Args:{p_owner:string;p_photo_key:string;p_note:string;p_kind:string|null;p_value:number|null};Returns:undefined};
      my_earned_tryumph_share_options: { Args: { p_owner: string }; Returns: Json };
      share_my_earned_tryumph: {
        Args: { p_owner: string; p_achievement: string; p_audience: string; p_target: string };
        Returns: undefined;
      };
      withdraw_my_earned_tryumph_share: {
        Args: { p_owner: string; p_share: string };
        Returns: undefined;
      };
      my_earned_tryumphs: { Args: { p_owner: string }; Returns: { achievement:string; earned_at:string }[] };
      founder_operating_snapshot: { Args: { p_owner: string; p_month: string }; Returns: Json };
      save_founder_operating_cost: { Args: { p_owner:string; p_id:string; p_month:string; p_category:string; p_label:string; p_basis:string; p_cents:number }; Returns: undefined };
      remove_founder_operating_cost: { Args: { p_owner:string; p_id:string }; Returns: undefined };
      save_founder_provider_observation: { Args: { p_owner:string; p_provider:string; p_observed:string; p_amount:number|null; p_limit:number|null; p_unit:string; p_credit:number|null; p_expiry:string|null }; Returns: undefined };
      my_member_acquisition_source:{Args:{p_owner:string};Returns:string|null};
      set_my_member_acquisition_source:{Args:{p_owner:string;p_source:string};Returns:undefined};
      founder_member_acquisition_snapshot:{Args:{p_today:string};Returns:Json};
      founder_member_activation_snapshot: { Args: { p_today: string }; Returns: Json };
      founder_trainer_readiness_snapshot: { Args: never; Returns: Json };
      founder_trainer_product_retention: { Args: { p_today: string }; Returns: Json };
      founder_trainer_activity_snapshot: { Args: { p_today: string }; Returns: Json };
      founder_member_activity_snapshot: { Args: { p_today: string }; Returns: Json };
      read_member_biography: { Args: { p_member: string }; Returns: Json };
      list_my_trybe_visibility: { Args:{p_owner:string}; Returns:{trybe_id:string;name:string;shared:boolean}[] };
      set_my_trybe_visibility: { Args:{p_owner:string;p_trybe:string;p_share:boolean}; Returns:undefined };
      read_friend_shared_trybes: { Args:{p_viewer:string;p_member:string}; Returns:{trybe_id:string;name:string}[] };
      save_member_matching_preferences: { Args: { p_owner:string; p_preferences: Json }; Returns: undefined };
      read_member_workout_playback: { Args: { p_owner: string; p_video: string }; Returns: Json };
      save_member_workout_playback: { Args: { p_owner: string; p_video: string; p_position: number; p_completed: boolean }; Returns: undefined };
      clear_member_workout_playback: { Args: { p_owner: string; p_video: string }; Returns: undefined };
      read_member_matching_preferences: { Args: { p_owner:string }; Returns: Json };
      save_member_biography: {
        Args: { p_biography: string; p_share_with_friends: boolean };
        Returns: undefined;
      };
      read_member_education: {
        Args: { p_topic: string };
        Returns: { id: string; title: string; body: string; sources: string[]; published_at: string }[];
      };
      read_member_education_desk: { Args: never; Returns: Json };
      save_member_education_draft: {
        Args: {
          p_id: string | null;
          p_topic: string;
          p_scope: string;
          p_title: string;
          p_body: string;
          p_sources: string[];
          p_submit: boolean;
        };
        Returns: string;
      };
      review_member_education: {
        Args: { p_id: string; p_revision: string; p_approve: boolean; p_note: string };
        Returns: undefined;
      };
      set_member_education_publication: {
        Args: { p_id: string; p_revision: string; p_publish: boolean };
        Returns: undefined;
      };
      accept_friend_request: {
        Args: { p_requester_id: string };
        Returns: undefined;
      };
      account_can_act: {
        Args: { p_id: string; p_content?: boolean };
        Returns: boolean;
      };
      adjust_creator_receipt: {
        Args: {
          p_receipt: string;
          p_refunded: number;
          p_dispute?: string;
          p_status?: string;
        };
        Returns: undefined;
      };
      adjust_program_payment: {
        Args: {
          p_order: string;
          p_checkout: string;
          p_intent: string;
          p_refunded: number;
          p_dispute: string;
          p_status: string;
        };
        Returns: undefined;
      };
      admin_profile_directory: {
        Args: Record<never, never>;
        Returns: {
          id: string;
          name: string;
          role: string;
          created_at: string;
        }[];
      };
      admin_review_post_photo: {
        Args: { p_photo: string; p_approve: boolean; p_reason: string };
        Returns: undefined;
      };
      admit_creator_live: {
        Args: { p_user: string; p_session: string };
        Returns: string;
      };
      apply_checkout_refund: {
        Args: {
          p_checkout_id: string;
          p_refund_cents: number;
          p_fully_refunded: boolean;
        };
        Returns: undefined;
      };
      apply_checkout_refund_legacy: {
        Args: {
          p_checkout_id: string;
          p_refund_cents: number;
          p_fully_refunded: boolean;
        };
        Returns: undefined;
      };
      apply_paid_live_checkout: {
        Args: {
          p_checkout_id: string;
          p_user_id: string;
          p_session_id: string;
          p_gross_cents: number;
          p_fee_cents: number;
        };
        Returns: undefined;
      };
      apply_paid_private_booking: {
        Args: {
          p_checkout_id: string;
          p_user_id: string;
          p_trainer_id: string;
          p_day: string;
          p_time: string;
          p_gross_cents: number;
          p_fee_cents: number;
          p_trainer_cents: number;
          p_hold_id?: string;
        };
        Returns: undefined;
      };
      apply_paid_token_checkout: {
        Args: {
          p_checkout_id: string;
          p_user_id: string;
          p_tokens: number;
          p_gross_cents: number;
          p_fee_cents: number;
        };
        Returns: undefined;
      };
      apply_payment_dispute: {
        Args: { p_id: string; p_checkout_id: string; p_status: string };
        Returns: undefined;
      };
      apply_payment_dispute_legacy: {
        Args: { p_id: string; p_checkout_id: string; p_status: string };
        Returns: undefined;
      };
      apply_private_balance: {
        Args: {
          p_booking: string;
          p_intent: string;
          p_gross: number;
          p_fee: number;
        };
        Returns: undefined;
      };
      apply_private_deposit: {
        Args: {
          p_checkout: string;
          p_hold: string;
          p_member: string;
          p_gross: number;
          p_fee: number;
          p_customer: string;
          p_method: string;
          p_intent: string;
        };
        Returns: undefined;
      };
      apply_verified_ad_settlement: {
        Args: {
          p_network: string;
          p_network_event_id: string;
          p_video_id: string;
          p_trainer_id: string;
          p_break_second: number;
          p_gross_cents: number;
          p_fee_cents: number;
          p_trainer_cents: number;
        };
        Returns: undefined;
      };
      approve_creator_terms: {
        Args: {
          p_owner: string;
          p_enabled: boolean;
          p_bps: number;
          p_terms: string;
        };
        Returns: undefined;
      };
      approve_private_reschedule: {
        Args: { p_request: string; p_approve: boolean };
        Returns: string;
      };
      approve_program_terms: {
        Args: {
          p_owner: string;
          p_enabled: boolean;
          p_bps: number;
          p_terms: string;
        };
        Returns: undefined;
      };
      approve_program_terms_v58: {
        Args: {
          p_owner: string;
          p_enabled: boolean;
          p_bps: number;
          p_terms: string;
        };
        Returns: undefined;
      };
      assert_fitness_claims: {
        Args: { p_user: string; p_claims: string };
        Returns: undefined;
      };
      attach_creator_subscription: {
        Args: {
          p_order: string;
          p_checkout: string;
          p_subscription: string;
          p_customer: string;
          p_status: string;
          p_cancel: boolean;
        };
        Returns: undefined;
      };
      attach_program_checkout: {
        Args: { p_order: string; p_checkout: string; p_intent: string };
        Returns: undefined;
      };
      begin_creator_order: {
        Args: { p_user: string; p_trainer: string };
        Returns: Database["public"]["Tables"]["creator_orders"]["Row"][];
      };
      begin_creator_tier_order: {
        Args: {
          p_user: string;
          p_trainer: string;
          p_tier: number;
          p_revision: number;
        };
        Returns: Database["public"]["Tables"]["creator_orders"]["Row"][];
      };
      begin_post_photo: {
        Args: { p_post: string; p_alt: string; p_ext: string };
        Returns: Database["public"]["Tables"]["post_photos"]["Row"][];
      };
      begin_program_order: {
        Args: { p_user: string; p_program: string };
        Returns: Database["public"]["Tables"]["program_orders"]["Row"][];
      };
      can_edit_menu: { Args: { _client: string }; Returns: boolean };
      can_see_trybe: { Args: { _trybe: string }; Returns: boolean };
      can_send_message: {
        Args: { p_sender: string; p_recipient: string };
        Returns: boolean;
      };
      cancel_private_session: {
        Args: { p_checkout_id: string; p_user_id: string };
        Returns: undefined;
      };
      cancel_program_order: {
        Args: { p_order: string; p_checkout: string };
        Returns: undefined;
      };
      checkpoint_program_step: {
        Args: {
          p_edition: string;
          p_step: string;
          p_elapsed: number;
          p_variation?: string;
        };
        Returns: undefined;
      };
      claim_categorized_contact_delivery: { Args: { p_request: string; p_requester_hash: string; p_payload_hash: string; p_topic: string }; Returns: string };
      set_creator_program_release: { Args: { p_owner:string; p_program:string; p_edition:string|null; p_at:string|null; p_expected_at?:string }; Returns:undefined };
      my_creator_program_release: { Args: { p_owner:string; p_program:string }; Returns:{edition_id:string;scheduled_at:string;state:string}[] };
      publish_next_creator_program_release: { Args: Record<never,never>; Returns:boolean };
      my_creator_content_schedule: { Args: { p_owner: string; p_from: string; p_until: string }; Returns: { kind:string; item_id:string; title:string; scheduled_for:string; state:string }[] };
      search_program_directory: { Args: { p_query?: string; p_format?: string; p_access?: string; p_min_price?: number; p_max_price?: number; p_difficulty?: string; p_goals?: string[]; p_equipment?: string; p_max_weeks?: number; p_max_daily_minutes?: number; p_category?: string; p_trainer?: string; p_sort?: string; p_preferred_goal?: string; p_preferred_difficulty?: string; p_page?: number }; Returns: { id:string; trainer_id:string; trainer_name:string; title:string; description:string; cover_url:string; media_format:string; duration_weeks:number; difficulty:string; access_mode:string; price_cents:number; access_period:string; daily_minutes:number|null; popularity_floor:number|null }[] };
      founder_demand_snapshot: { Args: { p_days?: number }; Returns: Json };
      read_prioritized_support_delivery: {
        Args: { p_scope: string };
        Returns: {
          request_id: string; topic: string | null; status: string; attempts: number;
          created_at: string; lease_until: string;
        }[];
      };
      my_open_classrooms: {
        Args: { p_owner: string };
        Returns: { id: string; title: string; starts_at: string; status: string; minutes: number }[];
      };
      my_live_reminder_classes: {
        Args: { p_owner: string };
        Returns: { id: string; title: string; starts_at: string }[];
      };
      privileged_mfa_required: { Args: never; Returns: boolean };
      founder_support_delivery_summary: { Args: never; Returns: Json };
      founder_marketplace_receipt_summary: { Args: { p_from: string; p_until: string }; Returns: Json };
      claim_contact_delivery: {
        Args: {
          p_request: string;
          p_requester_hash: string;
          p_payload_hash: string;
        };
        Returns: string;
      };
      claim_creator_payout: {
        Args: { p_order: string };
        Returns: Database["public"]["Tables"]["creator_transfer_operations"]["Row"][];
      };
      claim_earning_operation: {
        Args: { p_id: string };
        Returns: Database["public"]["Tables"]["trainer_earnings"]["Row"][];
      };
      claim_post_photo_processing: {
        Args: { p_user: string; p_photo: string };
        Returns: Database["public"]["Tables"]["post_photos"]["Row"][];
      };
      claim_private_balance: {
        Args: { p_booking: string };
        Returns: Database["public"]["Tables"]["private_balance_operations"]["Row"][];
      };
      claim_program_payout: {
        Args: { p_order: string };
        Returns: Database["public"]["Tables"]["program_payout_operations"]["Row"][];
      };
      claim_recording_import: {
        Args: { p_egress_id: string };
        Returns: Database["public"]["Tables"]["live_recordings"]["Row"][];
      };
      claim_stripe_event: { Args: { p_id: string }; Returns: string };
      close_trybe_poll: {
        Args: { p_id: string; p_reason?: string };
        Returns: Json;
      };
      community_ad_slot: {
        Args: { p_session: string; p_user: string; p_posts: string[] };
        Returns: string;
      };
      complete_program_download: {
        Args: { p_edition: string; p_asset: string; p_completed: boolean };
        Returns: undefined;
      };
      configure_creator_prices: {
        Args: { p_min: number; p_max: number; p_recommended: number };
        Returns: undefined;
      };
      configure_workout_feedback: {
        Args: { p_min: number; p_bps: number };
        Returns: undefined;
      };
      confirm_private_delivery: {
        Args: { p_booking: string };
        Returns: undefined;
      };
      confirm_program_order: {
        Args: {
          p_order: string;
          p_checkout: string;
          p_intent: string;
          p_gross: number;
          p_fee: number;
          p_refunded: number;
        };
        Returns: undefined;
      };
      consume_attended_live_token: {
        Args: { p_user_id: string; p_session_id: string };
        Returns: undefined;
      };
      consume_attended_live_token_v53: {
        Args: { p_user_id: string; p_session_id: string };
        Returns: undefined;
      };
      creator_business_report_for_account: { Args: { p_owner:string; p_start:string; p_end:string }; Returns: Json };
      observe_public_discovery: { Args: { p_owner:string; p_source:string; p_item:string; p_open:boolean }; Returns:undefined };
      creator_public_discovery_report: { Args: { p_owner:string; p_days:number }; Returns:Json };
      creator_cancellation_report: { Args: { p_owner:string; p_days:number }; Returns:Json };
      creator_membership_growth: { Args: { p_owner:string; p_start:string; p_end:string }; Returns:Json };
      creator_content_outcomes: { Args: { p_owner:string; p_start:string; p_end:string }; Returns: Json };
      creator_session_comparison: { Args: { p_owner:string; p_start:string; p_end:string }; Returns: Json };
      creator_session_summary: {
        Args: { p_start: string; p_end: string };
        Returns: Json;
      };
      creator_business_metrics_with_viewers: {
        Args: { p_end: string; p_start: string };
        Returns: Json;
      };
      record_trainer_store_click: {
        Args: { p_item: string };
        Returns: undefined;
      };
      record_trainer_profile_visit: {
        Args: { p_trainer: string };
        Returns: undefined;
      };
      my_trainer_profile_visits: {
        Args: { p_first_day: string; p_last_day: string };
        Returns: number | null;
      };
      my_trainer_store_clicks: {
        Args: { p_first_day: string; p_last_day: string };
        Returns: number;
      };
      creator_business_metrics: {
        Args: { p_start: string; p_end: string };
        Returns: Json;
      };
      creator_can_read_post: {
        Args: { p_user: string; p_post: string };
        Returns: boolean;
      };
      creator_can_sell: { Args: { p_trainer: string }; Returns: boolean };
      creator_comment_visible: { Args: { p_id: string }; Returns: boolean };
      creator_dashboard: { Args: Record<never, never>; Returns: Json };
      creator_demand_insights: {
        Args: { p_days?: number; p_audience?: boolean };
        Returns: Json;
      };
      creator_has_access: {
        Args: { p_user: string; p_trainer: string };
        Returns: boolean;
      };
      creator_live_entitlement: {
        Args: { p_user: string; p_session: string };
        Returns: { deadline: string; allowance: number }[];
      };
      creator_live_slots_used: {
        Args: {
          p_user: string;
          p_trainer: string;
          p_month: string;
          p_except: string;
        };
        Returns: number;
      };
      creator_live_video_count: {
        Args: { p_trainer: string };
        Returns: number;
      };
      creator_membership_benefit: {
        Args: {
          p_user: string;
          p_trainer: string;
          p_benefit: string;
          p_program?: string;
        };
        Returns: boolean;
      };
      creator_membership_benefit_deadline: {
        Args: {
          p_user: string;
          p_trainer: string;
          p_benefit: string;
          p_program?: string;
        };
        Returns: string;
      };
      creator_membership_tiers: { Args: { p_trainer: string }; Returns: Json };
      creator_notify: {
        Args: {
          p_user: string;
          p_key: string;
          p_body: string;
          p_href?: string;
        };
        Returns: undefined;
      };
      creator_offer_details: { Args: { p_trainer: string }; Returns: Json };
      creator_order_offer_active: {
        Args: { p_trainer: string; p_revision: number };
        Returns: boolean;
      };
      creator_price_limits: { Args: Record<never, never>; Returns: Json };
      creator_program_access: {
        Args: { p_user: string; p_edition: string };
        Returns: boolean;
      };
      creator_program_analytics: { Args: Record<never, never>; Returns: Json };
      creator_program_deadline: {
        Args: { p_user: string; p_edition: string };
        Returns: string;
      };
      creator_renewal_batch: {
        Args: { p_limit?: number };
        Returns: Database["public"]["Tables"]["creator_orders"]["Row"][];
      };
      creator_subscriber_post_access: {
        Args: { p_trainer: string };
        Returns: boolean;
      };
      creator_tier_price_allowed: {
        Args: { p_price: number; p_benefits: Json };
        Returns: boolean;
      };
      creator_tier_setup: { Args: Record<never, never>; Returns: Json };
      creator_video_public: { Args: { p_video: string }; Returns: boolean };
      creator_video_token: {
        Args: { p_user: string; p_video: string };
        Returns: { path: string; deadline: string; is_public: boolean }[];
      };
      creator_workouts: { Args: { p_trainer: string }; Returns: Json };
      delete_community_post: { Args: { p_post: string }; Returns: undefined };
      delete_creator_tier_draft: {
        Args: { p_tier: number };
        Returns: undefined;
      };
      deliver_trybe_poll_notices: {
        Args: { p_limit?: number };
        Returns: number;
      };
      discovery_focus: {
        Args: { p_tags: string[]; p_text: string };
        Returns: string[];
      };
      enroll_fitness_program: { Args: { p_id: string }; Returns: string };
      enroll_fitness_program_v58: { Args: { p_id: string }; Returns: string };
      feedback_can_access: {
        Args: { p_user: string; p_video: string };
        Returns: boolean;
      };
      finalize_delivered_private_sessions: {
        Args: Record<never, never>;
        Returns: undefined;
      };
      finish_creator_payout: {
        Args: { p_operation: string; p_provider: string };
        Returns: undefined;
      };
      finish_earning_operation: {
        Args: { p_id: string; p_key: string; p_provider_id: string };
        Returns: undefined;
      };
      finish_program_payout: {
        Args: { p_operation: string; p_provider: string };
        Returns: undefined;
      };
      generate_credential_alerts: {
        Args: Record<never, never>;
        Returns: undefined;
      };
      generate_live_session_reminders: {
        Args: Record<never, never>;
        Returns: undefined;
      };
      claim_due_live_push_deliveries: {
        Args: { p_limit?: number };
        Returns: { reminder_id: string; endpoint: string; p256dh: string; auth_key: string;
          fire_at: string; cutoff: string; body: string; lease_token: string;
          quiet_start: number | null; quiet_end: number | null; quiet_timezone: string | null }[];
      };
      finish_live_push_delivery: {
        Args: { p_reminder: string; p_endpoint: string; p_lease: string; p_outcome: string;
          p_retry_at?: string; p_key?: string; p_auth?: string };
        Returns: boolean;
      };
      get_live_checkout_intent: {
        Args: { p_user_id: string; p_session_id: string };
        Returns: string;
      };
      grant_external_program: {
        Args: {
          p_edition: string;
          p_member: string;
          p_reference: string;
          p_confirmed?: string;
        };
        Returns: undefined;
      };
      has_role: { Args: { _user_id: string; _role: string }; Returns: boolean };
      hold_private_booking: {
        Args: {
          p_trainer_id: string;
          p_member_id: string;
          p_day: string;
          p_time: string;
        };
        Returns: string;
      };
      is_creator_subscriber: { Args: { p_trainer: string }; Returns: boolean };
      joinable_trybe: { Args: { p_id: string }; Returns: boolean };
      create_member_trybe: {
        Args: { p_name: string; p_description: string; p_admission_mode: string; p_request: string };
        Returns: string;
      };
      read_trybe_profile: {
        Args: { p_trybe: string };
        Returns: { rules: string; cover: string; can_share: boolean }[];
      };
      save_trybe_profile: {
        Args: { p_trybe: string; p_rules: string; p_cover: string };
        Returns: undefined;
      };
      share_trybe_message: {
        Args: { p_trybe: string; p_recipient: string };
        Returns: undefined;
      };
      member_workout_invitation_inbox: {
        Args: { p_owner: string };
        Returns: { id: string; workout_id: string; workout_title: string; partner_name: string; incoming: boolean; state: string; created_at: string }[];
      };
      member_workout_invitation_send: { Args: { p_owner: string; p_partner: string; p_workout: string }; Returns: undefined };
      member_workout_invitation_respond: { Args: { p_owner: string; p_invite: string; p_accept: boolean; p_starts_at?: string }; Returns: undefined };
      member_workout_invitation_withdraw: { Args: { p_owner: string; p_invite: string }; Returns: undefined };
      account_deletion_receipt: { Args: { p_account: string }; Returns: { case_id: string; requested_at: string; review_state: string }[] };
      search_live_directory: {
        Args: { p_query?: string; p_state?: string; p_max_minutes?: number; p_tags?: string[]; p_trainer?: string; p_from?: string; p_until?: string; p_class?: string; p_page?: number };
        Returns: Database["public"]["Tables"]["discoverable_lives"]["Row"][];
      };
      report_shared_progress_photo: {
        Args: { p_trainer: string; p_member: string; p_key: string; p_reason: string };
        Returns: undefined;
      };
      report_trybe_for_account: { Args: { p_owner:string; p_trybe:string; p_reason:string; p_details:string }; Returns: undefined };
      my_platform_activity_days: { Args: { p_owner:string; p_before?:string }; Returns: { activity_day:string; workouts:number; live_entries:number; private_deliveries:number; program_steps:number; program_downloads:number }[] };
      my_live_completion_choices: {
        Args: { p_owner: string; p_before?: string; p_before_id?: string };
        Returns: { session_id: string; title: string; starts_at: string; completed_at: string | null }[];
      };
      set_my_live_completion: {
        Args: { p_owner: string; p_session: string; p_complete: boolean };
        Returns: string | null;
      };
      my_platform_activity_summary: { Args: { p_owner: string }; Returns: { kind: string; week_count: number; month_count: number; lifetime_count: number }[] };
      manual_workout_summary_for_account: {
        Args: { p_owner: string };
        Returns: { week_workouts: number; month_workouts: number; lifetime_workouts: number }[];
      };
      my_manual_workout_summary: {
        Args: never;
        Returns: {
          week_workouts: number;
          month_workouts: number;
          lifetime_workouts: number;
        }[];
      };
      my_trybe_groups: {
        Args: Record<never, never>;
        Returns: { id: string; name: string; description: string; is_owner: boolean }[];
      };
      issue_trybe_invitation: {
        Args: { p_trybe: string; p_recipient: string };
        Returns: string;
      };
      list_my_trybe_invitations: {
        Args: Record<never, never>;
        Returns: { id: string; trybe_id: string; trybe_name: string; issuer_name: string; expires_at: string }[];
      };
      list_outgoing_trybe_invitations: {
        Args: { p_trybe: string };
        Returns: { id: string; recipient_name: string; expires_at: string }[];
      };
      decide_trybe_invitation: {
        Args: { p_invitation: string; p_accept: boolean };
        Returns: string;
      };
      revoke_trybe_invitation: {
        Args: { p_invitation: string };
        Returns: string;
      };
      list_trybe_join_requests: {
        Args: { p_trybe: string };
        Returns: { applicant_id: string; applicant_name: string; requested_at: string }[];
      };
      list_coaching_relationships: {
        Args: Record<never, never>;
        Returns: {
          other_id: string;
          other_name: string;
          state: string;
          share_goal: boolean;
          share_workout_history: boolean;
        }[];
      };
      list_coaching_permissions: {
        Args: Record<never, never>;
        Returns: {
          other_id: string;
          other_name: string;
          state: string;
          shared_scopes: string[];
        }[];
      };
      coaching_feedback_inbox: {
        Args: Record<never, never>;
        Returns: {
          id: string;
          trainer_name: string;
          kind: string;
          body: string;
          created_at: string;
          target_id: string | null;
          target_title: string | null;
        }[];
      };
      send_coaching_feedback: {
        Args: {
          p_id: string;
          p_member: string;
          p_kind: string;
          p_body: string;
          p_target?: string;
        };
        Returns: string;
      };
      set_member_partner_discovery: { Args:{p_owner:string;p_enabled:boolean;p_interest?:string};Returns:undefined };
      read_member_partner_discovery: { Args:{p_owner:string};Returns:Json };
      list_member_partner_candidates: { Args:{p_owner:string;p_query?:string;p_page?:number};Returns:{member_id:string;display_name:string;interest:string}[] };
      set_member_partner_goal: { Args:{p_owner:string;p_partner:string;p_summary:string|null};Returns:undefined };
      list_member_partner_goals: { Args:{p_owner:string};Returns:{partner_id:string;partner_name:string;outgoing:boolean;summary:string;updated_at:string}[] };
      list_member_calendar_reminders: { Args:{p_owner:string};Returns:{plan_id:string;lead_minutes:number}[] };
      set_member_calendar_reminder: { Args:{p_owner:string;p_plan:string;p_minutes:number};Returns:undefined };
      queue_private_calendar_reminders: { Args:{p_now:string};Returns:number };
      my_live_privacy_overrides: { Args: { p_owner:string }; Returns: { session_id:string }[] };
      get_my_live_sponsor_opt_out: { Args: Record<PropertyKey, never>; Returns: boolean };
      set_my_live_sponsor_opt_out: { Args: { p_owner: string; p_opted_out: boolean }; Returns: boolean };
      save_live_sponsor_campaign: { Args: { p_campaign: string; p_creative: Json; p_config: Json }; Returns: undefined };
      set_my_live_reservation_private: { Args: { p_owner:string; p_session:string; p_private:boolean }; Returns: undefined };
      list_member_program_calendar: { Args: { p_owner:string; p_from: string; p_until: string }; Returns: { edition_id: string; step_id: string; activity_day: string; program_title: string; workout_title: string; completed: boolean }[] };
      my_live_share_options:{Args:{p_owner:string;p_session:string};Returns:{audience:string;target:string;label:string;shared:boolean}[]};
      set_my_live_share:{Args:{p_owner:string;p_session:string;p_audience:string;p_target:string;p_share:boolean};Returns:undefined};
      read_shared_live_reservations:{Args:{p_viewer:string;p_trybe?:string};Returns:{session_id:string;title:string;starts_at:string;member_name:string}[]};
      list_member_calendar: {
        Args: { p_from: string; p_until: string };
        Returns: {
          id: string;
          kind: string;
          title: string;
          starts_at: string;
          status: string;
          owner_name: string | null;
          shared_with: string[];
          workout_id: string | null;
        }[];
      };
      read_trainer_reviews: {
        Args: { p_trainer: string; p_before?: string };
        Returns: Json;
      };
      issue_live_sponsor_slot: {
        Args: { p_actor: string; p_session: string; p_break: string }
        Returns: Json
      }
      record_live_sponsor_delivery: {
        Args: { p_actor: string; p_session: string; p_break: string; p_slot: string; p_event: string }
        Returns: boolean
      }
      record_live_sponsor_reconciliation: {
        Args: {
          p_source: string
          p_receipt: string
          p_slot: string
          p_revision: number
          p_evidence: string
          p_gross: number
          p_fee: number
        }
        Returns: string
      }
      read_live_water_break: {
        Args: { p_actor: string; p_session: string };
        Returns: Json;
      };
      set_live_water_break: {
        Args: { p_actor: string; p_session: string; p_break: string; p_action: string };
        Returns: Json;
      };
      read_live_class_chat: {
        Args: { p_actor: string; p_session: string };
        Returns: Json;
      };
      send_live_class_chat: {
        Args: { p_actor: string; p_session: string; p_id: string; p_text: string };
        Returns: undefined;
      };
      moderate_trainer_review: {
        Args: { p_report: string; p_part: string; p_hide: boolean; p_note: string };
        Returns: undefined;
      };
      set_live_class_chat_mute: {
        Args: { p_actor: string; p_session: string; p_participant: string; p_muted: boolean };
        Returns: undefined;
      };
      moderate_live_class_chat: {
        Args: {
          p_actor: string; p_session: string; p_action: string;
          p_value: boolean; p_message?: string;
        };
        Returns: undefined;
      };
      reply_to_trainer_review: {
        Args: { p_review: string; p_text: string };
        Returns: undefined;
      };
      report_live_class_chat: {
        Args: {
          p_actor: string; p_session: string; p_message: string;
          p_reason: string; p_details: string;
        };
        Returns: undefined;
      };
      queue_optional_member_notices: { Args: { p_now?: string }; Returns: number };
      purge_live_class_chat: { Args: Record<never, never>; Returns: undefined };
      export_my_fitness_extensions: { Args:{p_account:string}; Returns:Json };
      export_my_account_records: {
        Args: { p_account: string; p_section: string; p_after?: string }
        Returns: Json
      }
      export_my_fitness_data: {
        Args: { p_account: string };
        Returns: Json;
      };
      save_member_progress_entry: {
        Args: {
          p_id: string;
          p_metric: string;
          p_measured_on: string;
          p_label?: string;
          p_value?: number;
          p_repetitions?: number;
          p_minutes?: number;
        };
        Returns: undefined;
      };
      save_member_goal_progress_entry: {
        Args: {
          p_goal: string;
          p_id: string;
          p_metric: string;
          p_measured_on: string;
          p_label?: string;
          p_value?: number;
          p_repetitions?: number;
          p_minutes?: number;
        };
        Returns: undefined;
      };
      delete_member_progress_entry: {
        Args: { p_id: string };
        Returns: undefined;
      };
      member_calendar_partners: {
        Args: Record<never, never>;
        Returns: { partner_id: string; partner_name: string }[];
      };
      list_member_workout_invitations: {
        Args: Record<never, never>;
        Returns: {
          id: string;
          workout_id: string;
          workout_title: string;
          partner_name: string;
          incoming: boolean;
          state: string;
          created_at: string;
        }[];
      };
      send_member_workout_invitation: {
        Args: { p_partner: string; p_workout: string };
        Returns: undefined;
      };
      respond_member_workout_invitation: {
        Args: { p_invite: string; p_accept: boolean; p_starts_at?: string };
        Returns: undefined;
      };
      withdraw_member_workout_invitation: {
        Args: { p_invite: string };
        Returns: undefined;
      };
      save_member_calendar_series: {
        Args: { p_ids: string[]; p_title: string; p_starts: string[] };
        Returns: undefined;
      };
      save_member_calendar_plan: {
        Args: { p_id: string; p_title: string; p_starts_at: string };
        Returns: undefined;
      };
      delete_member_calendar_plan: {
        Args: { p_id: string };
        Returns: undefined;
      };
      share_member_calendar_plan: {
        Args: { p_plan: string; p_partner: string; p_enabled: boolean };
        Returns: undefined;
      };
      accept_coaching_relationship: {
        Args: { p_member: string };
        Returns: undefined;
      };
      end_coaching_relationship: {
        Args: { p_other: string };
        Returns: undefined;
      };
      set_coaching_permission_for_account: { Args: { p_owner:string; p_trainer:string; p_scope:string; p_enabled:boolean }; Returns:undefined };
      coaching_progress_for_account: { Args: { p_owner:string; p_member:string; p_scope:string }; Returns:Json };
      read_coaching_progress: {
        Args: { p_member: string; p_scope: string };
        Returns: Json;
      };
      request_account_deletion: {
        Args: { p_account: string; p_confirmation: string }
        Returns: string
      }
      my_account_deletion_case: {
        Args: Record<never, never>;
        Returns: { case_id: string; requested_at: string; review_state: string }[];
      };
      review_account_deletion_case: {
        Args: {
          p_actor: string;
          p_case_id: string;
          p_expected_revision: number;
          p_state: string;
          p_hold_reason?: string;
        };
        Returns: number;
      };
      request_coaching_relationship: {
        Args: { p_trainer: string };
        Returns: undefined;
      };
      set_coaching_progress_permission: {
        Args: { p_trainer: string; p_scope: string; p_enabled: boolean };
        Returns: undefined;
      };
      request_trybe_join: { Args: { p_trybe: string }; Returns: string };
      review_trybe_join_request: {
        Args: { p_trybe: string; p_applicant: string; p_approve: boolean };
        Returns: string;
      };
      trybe_join_state: {
        Args: { p_trybe: string };
        Returns: { mode: string; status: string | null; can_review: boolean }[];
      };
      live_subscription_deadline: {
        Args: { p_user: string; p_session: string };
        Returns: string;
      };
      maintain_private_bookings: {
        Args: Record<never, never>;
        Returns: undefined;
      };
      message_contact_names: {
        Args: Record<never, never>;
        Returns: { id: string; name: string }[];
      };
      moderate_comment: {
        Args: { p_id: string; p_hidden: boolean; p_note: string };
        Returns: undefined;
      };
      moderate_creator_comment: {
        Args: { p_id: string; p_hidden: boolean; p_reason: string };
        Returns: undefined;
      };
      moderate_creator_offer: {
        Args: { p_trainer: string; p_blocked: boolean; p_reason: string };
        Returns: undefined;
      };
      moderate_fitness_program: {
        Args: { p_id: string; p_blocked: boolean; p_note: string };
        Returns: undefined;
      };
      moderate_trybe_post: {
        Args: { p_post_id: string; p_action: string; p_value: boolean };
        Returns: undefined;
      };
      list_my_hidden_trybe_posts: {
        Args: { p_trybe: string };
        Returns: { id: string; author_name: string; hidden_at: string }[];
      };
      list_my_trybe_member_roster: {
        Args: { p_trybe: string; p_after?: string };
        Returns: { user_id: string; display_name: string; changed_at: string; removed: boolean; post_moderator: boolean }[];
      };
      my_moderated_trybes: {
        Args: Record<never, never>;
        Returns: { id: string }[];
      };
      my_creator_trybe_targets: {
        Args: Record<never, never>;
        Returns: { trybe_id: string; name: string | null; public_allowed: boolean; subscribers_allowed: boolean }[];
      };
      save_creator_trybe_publication: {
        Args: { p_id: string; p_body: string; p_targets: Json; p_publish: boolean; p_confirm_public: boolean };
        Returns: string;
      };
      list_creator_trybe_publications: {
        Args: Record<never, never>;
        Returns: { id: string; body: string; targets: Json; published_at: string | null; placements: Json; scheduled_at: string | null; schedule_error: string | null }[];
      };
      schedule_creator_trybe_publication: {
        Args: { p_id: string; p_body: string; p_targets: Json; p_confirm_public: boolean; p_scheduled_at: string };
        Returns: string;
      };
      cancel_creator_trybe_schedule: { Args: { p_id: string }; Returns: undefined };
      publish_next_creator_trybe_publication: { Args: Record<never, never>; Returns: boolean };
      edit_creator_trybe_placements: {
        Args: { p_id: string; p_post: string | null; p_body: string; p_confirm_public: boolean };
        Returns: number;
      };
      offer_trybe_ownership: {
        Args: { p_trybe: string; p_recipient: string };
        Returns: string;
      };
      list_my_trybe_ownership_offers: {
        Args: Record<never, never>;
        Returns: { id: string; trybe_id: string; trybe_name: string; owner_name: string; expires_at: string }[];
      };
      my_outgoing_trybe_ownership_offer: {
        Args: { p_trybe: string };
        Returns: { id: string; recipient_name: string; expires_at: string }[];
      };
      withdraw_trybe_ownership_offer: { Args: { p_offer: string }; Returns: string };
      decide_trybe_ownership_offer: {
        Args: { p_offer: string; p_accept: boolean };
        Returns: string;
      };
      set_trybe_post_moderator: {
        Args: { p_trybe: string; p_member: string; p_enabled: boolean };
        Returns: boolean;
      };
      set_trybe_member_removal: {
        Args: { p_trybe: string; p_member: string; p_remove: boolean };
        Returns: boolean;
      };
      moderate_workout_comment: {
        Args: { p_id: string; p_hidden: boolean; p_reason: string };
        Returns: undefined;
      };
      moderate_workout_feedback: {
        Args: {
          p_video: string;
          p_user: string;
          p_excluded: boolean;
          p_reason: string;
        };
        Returns: undefined;
      };
      notify_account: {
        Args: {
          p_user: string;
          p_key: string;
          p_category: string;
          p_body: string;
          p_href?: string;
        };
        Returns: undefined;
      };
      notify_friend_attendance: {
        Args: { p_user: string; p_session: string };
        Returns: undefined;
      };
      observe_stripe_state: {
        Args: {
          p_scope: string;
          p_id: string;
          p_kind: string;
          p_status: string;
          p_observed_at: string;
          p_amount?: number;
          p_currency?: string;
          p_parent_id?: string;
          p_trainer_id?: string;
        };
        Returns: boolean;
      };
      stripe_connect_candidate_parity: {
        Args: Record<never, never>;
        Returns: {
          snapshot_payout_ready: boolean;
          candidate_state: string;
          trainer_count: number;
          last_observed_at: string | null;
        }[];
      };
      observe_stripe_v2_account: {
        Args: {
          p_account_id: string;
          p_trainer_id: string;
          p_status: string;
          p_observed_at: string;
        };
        Returns: boolean;
      };
      partner_reservations: {
        Args: Record<never, never>;
        Returns: {
          friend_id: string;
          friend_name: string;
          reservations: Json;
        }[];
      };
      pick_workout_catalog: {
        Args: {
          p_minutes: number;
          p_equipment: string[];
          p_style?: string;
          p_level?: string;
          p_focus?: string[];
          p_intensity?: string;
          p_approximate?: boolean;
        };
        Returns: Json;
      };
      poll_member: { Args: { p_trybe: string }; Returns: boolean };
      poll_owned_trybes: {
        Args: Record<never, never>;
        Returns: { id: string; name: string }[];
      };
      poll_owner: { Args: { p_trybe: string }; Returns: boolean };
      poll_view: { Args: { p_id: string }; Returns: Json };
      poll_view_v59: { Args: { p_id: string }; Returns: Json };
      post_photo_access: {
        Args: { p_user: string; p_photo: string; p_review?: boolean };
        Returns: {
          path: string;
          thumbnail: string;
          alt: string;
          deadline: string;
        }[];
      };
      post_photos_ready: { Args: { p_post: string }; Returns: boolean };
      prepare_deposit_booking: {
        Args: {
          p_trainer: string;
          p_member: string;
          p_day: string;
          p_time: string;
          p_terms: string;
        };
        Returns: string;
      };
      program_access: { Args: { p_edition: string }; Returns: boolean };
      program_admin_report: { Args: Record<never, never>; Returns: Json };
      program_asset_access: {
        Args: { p_user: string; p_edition: string; p_asset: string };
        Returns: { path: string; deadline: string }[];
      };
      program_pdf_review_path: {
        Args: { p_user: string; p_asset: string };
        Returns: string | null;
      };
      program_pdf_scan_source: {
        Args: { p_asset: string };
        Returns: { path: string; object_id: string; object_version: string }[];
      };
      list_program_pdf_review_queue: {
        Args: Record<never, never>;
        Returns: {
          asset_id: string;
          trainer_id: string;
          title: string;
          review_status: string;
          scan_status: string;
        }[];
      };
      record_program_pdf_scan: {
        Args: {
          p_asset: string;
          p_object_id: string;
          p_object_version: string;
          p_report: Json;
        };
        Returns: undefined;
      };
      program_media_access: {
        Args: {
          p_user: string;
          p_edition: string;
          p_step: string;
          p_variation?: string;
        };
        Returns: {
          id: string;
          path: string;
          access_scope: string;
          ads_allowed: boolean;
          access_expires_at: string;
          image_path: string;
        }[];
      };
      program_member: { Args: { p_program: string }; Returns: boolean };
      program_metrics: { Args: Record<never, never>; Returns: Json };
      program_subscription_benefit: {
        Args: { p_id: string };
        Returns: boolean;
      };
      program_validate: {
        Args: { p_data: Json; p_trainer: string; p_allow_empty?: boolean };
        Returns: undefined;
      };
      program_validate_demo: {
        Args: { p_demo: Json; p_trainer: string; p_draft: boolean };
        Returns: undefined;
      };
      program_validate_v58: {
        Args: { p_data: Json; p_trainer: string; p_allow_empty?: boolean };
        Returns: undefined;
      };
      program_validate_v62: {
        Args: { p_data: Json; p_trainer: string; p_allow_empty?: boolean };
        Returns: undefined;
      };
      public_post_photo_access: {
        Args: { p_photo: string };
        Returns: {
          path: string;
          thumbnail: string;
          alt: string;
          deadline: string;
        }[];
      };
      publish_creator_tier: {
        Args: { p_tier: number; p_publish: boolean };
        Returns: undefined;
      };
      publish_official_announcement: {
        Args: { p_body: string };
        Returns: string;
      };
      publish_targeted_announcement: {
        Args: { p_body: string; p_audience: string };
        Returns: string;
      };
      purge_discovery_demand: { Args: Record<never, never>; Returns: number };
      read_post_photos: { Args: { p_posts: string[] }; Returns: Json };
      read_trybe_polls: { Args: { p_ids: string[] }; Returns: Json };
      reconcile_included_live_payment: {
        Args: { p_checkout: string };
        Returns: undefined;
      };
      record_account_activity: { Args: { p_time_zone: string }; Returns: Json };
      record_creator_invoice: {
        Args: {
          p_order: string;
          p_invoice: string;
          p_intent: string;
          p_gross: number;
          p_fee: number;
          p_refunded: number;
          p_start: string;
          p_end: string;
          p_paid: string;
        };
        Returns: string;
      };
      record_creator_releases: { Args: Record<never, never>; Returns: number };
      record_public_workout_search_start: {
        Args: { p_playback: string };
        Returns: undefined;
      };
      creator_public_workout_search_starts: {
        Args: { p_days: number };
        Returns: number | null;
      };
      record_discovery_demand: {
        Args: {
          p_source: string;
          p_query?: string;
          p_tags?: string[];
          p_category?: string;
          p_equipment?: string[];
          p_length?: number;
          p_difficulty?: string;
          p_min_length?: number;
          p_exact?: boolean;
          p_categories?: string[];
        };
        Returns: undefined;
      };
      record_private_both_present: {
        Args: { p_booking: string };
        Returns: boolean;
      };
      record_water_break_impression: {
        Args: {
          p_campaign_id: string;
          p_video_id: string;
          p_break_second: number;
          p_playback_id: string;
          p_viewer_id: string;
        };
        Returns: undefined;
      };
      redeem_paid_live_token: {
        Args: { p_user_id: string; p_session_id: string };
        Returns: undefined;
      };
      register_program_asset: {
        Args: { p_path: string; p_title: string };
        Returns: string;
      };
      register_program_image: { Args: { p_path: string }; Returns: string };
      release_private_hold: {
        Args: { p_id: string; p_member_id: string };
        Returns: undefined;
      };
      remove_post_photo: { Args: { p_photo: string }; Returns: undefined };
      remove_workout_feedback: {
        Args: { p_video: string };
        Returns: undefined;
      };
      reorder_program_workouts: {
        Args: { p_program_id: string; p_video_ids: string[] };
        Returns: undefined;
      };
      reply_creator_comment: {
        Args: { p_id: string; p_text: string };
        Returns: string;
      };
      report_creator_playback: {
        Args: { p_id: string; p_seconds: number };
        Returns: undefined;
      };
      report_program_usage: {
        Args: { p_id: string; p_seconds: number };
        Returns: undefined;
      };
      request_creator_refund: {
        Args: { p_receipt: string; p_reason: string };
        Returns: undefined;
      };
      request_private_reschedule: {
        Args: { p_booking: string; p_day: string; p_time: string };
        Returns: string;
      };
      request_program_refund: {
        Args: { p_order: string; p_reason: string };
        Returns: undefined;
      };
      reserve_class_recording: {
        Args: { p_session_id: string };
        Returns: boolean;
      };
      reserve_live_class: {
        Args: { p_user_id: string; p_session_id: string };
        Returns: undefined;
      };
      reserve_live_class_v53: {
        Args: { p_user_id: string; p_session_id: string };
        Returns: undefined;
      };
      restore_won_disputes: { Args: Record<never, never>; Returns: undefined };
      restrict_account: {
        Args: {
          p_id: string;
          p_scope: string;
          p_active: boolean;
          p_reason: string;
        };
        Returns: undefined;
      };
      moderate_store_listing: {
        Args: { p_report: string; p_hold: boolean; p_note: string };
        Returns: undefined;
      };
      review_content_report: {
        Args: { p_id: string; p_status: string; p_note: string };
        Returns: undefined;
      };
      review_fitness_program: {
        Args: { p_edition: string; p_status: string; p_note: string };
        Returns: undefined;
      };
      review_moderation_appeal: {
        Args: { p_id: string; p_status: string; p_note: string };
        Returns: undefined;
      };
      review_post_photo: {
        Args: {
          p_photo: string;
          p_status: string;
          p_revision: number;
          p_display: string;
          p_thumb: string;
          p_specialist: boolean;
        };
        Returns: undefined;
      };
      review_program_asset: {
        Args: { p_id: string; p_status: string };
        Returns: undefined;
      };
      review_program_image: {
        Args: { p_id: string; p_status: string };
        Returns: undefined;
      };
      review_trainer_video: {
        Args: { p_video_id: string; p_status: string; p_note: string };
        Returns: undefined;
      };
      save_creator_offer: {
        Args: {
          p_title: string;
          p_description: string;
          p_price: number;
          p_enabled: boolean;
        };
        Returns: undefined;
      };
      save_creator_post: {
        Args: { p_text: string; p_audience: string };
        Returns: string;
      };
      save_creator_tier_draft: {
        Args: {
          p_tier: number;
          p_title: string;
          p_description: string;
          p_price: number;
          p_benefits: Json;
        };
        Returns: undefined;
      };
      save_fitness_program: {
        Args: { p_data: Json; p_id?: string };
        Returns: string;
      };
      save_program_workouts: {
        Args: { p_program_id: string; p_video_ids: string[] };
        Returns: undefined;
      };
      set_workout_thumbnail: {
        Args: { p_owner: string; p_video: string; p_image: string | null }
        Returns: undefined
      }
      public_workout_thumbnail_path: { Args: { p_video: string }; Returns: string | null }
      configure_spotlight_placement: {
        Args: { p_campaign: string; p_reviewed_at: string; p_start: string; p_end: string; p_limit: number; p_enabled: boolean }
        Returns: undefined
      }
      issue_spotlight_placement: { Args: { p_actor: string; p_surface?: string }; Returns: Json }
      record_spotlight_delivery: { Args: { p_actor: string; p_slot: string; p_event: string }; Returns: boolean }
      read_trybe_feed: {
        Args: { p_owner: string | null; p_feed: string; p_page?: number; p_audience?: string; p_focus?: string }
        Returns: Database["public"]["Tables"]["posts"]["Row"][]
      }
      read_spotlight_placement: { Args: { p_campaign: string; p_trainer: string | null }; Returns: Json }
      save_spotlight_draft_for_account: { Args: { p_owner:string; p_type:string; p_target:string; p_package:string; p_budget:number; p_tags:string[]; p_id?:string; p_cancel?:boolean; p_updated_at?:string }; Returns:string };
      save_spotlight_draft: {
        Args: {
          p_type: string;
          p_target: string;
          p_package: string;
          p_budget: number;
          p_tags: string[];
          p_id?: string;
          p_cancel?: boolean;
        };
        Returns: string;
      };
      save_trybe_poll: {
        Args: {
          p_trybe: string;
          p_question: string;
          p_description: string;
          p_options: string[];
          p_max: number;
          p_expires?: string;
          p_notify?: boolean;
          p_public?: boolean;
          p_id?: string;
          p_revision?: number;
        };
        Returns: string;
      };
      save_workout_comment: {
        Args: { p_video: string; p_text: string; p_parent?: string };
        Returns: string;
      };
      save_workout_feedback: {
        Args: { p_video: string; p_tags: string[] };
        Returns: undefined;
      };
      set_creator_video_audience: {
        Args: { p_video: string; p_audience: string; p_public_at?: string };
        Returns: undefined;
      };
      set_fitness_program_visibility: {
        Args: { p_id: string; p_published: boolean };
        Returns: undefined;
      };
      set_live_reservation: {
        Args: { p_session: string; p_reserved: boolean };
        Returns: undefined;
      };
      set_program_progress: {
        Args: { p_edition: string; p_step: string; p_completed?: boolean };
        Returns: undefined;
      };
      settle_paid_checkout: {
        Args: { p_kind: string; p_args: Json; p_refunded?: number };
        Returns: undefined;
      };
      settle_paid_checkout_v54: {
        Args: { p_kind: string; p_args: Json; p_refunded?: number };
        Returns: undefined;
      };
      share_menu: { Args: { _code: string }; Returns: string };
      start_creator_playback: { Args: { p_video: string }; Returns: string };
      start_bound_program_usage: {
        Args: { p_user: string; p_edition: string; p_step: string; p_expected: Json; p_grant_expires: string; p_variation?: string };
        Returns: string;
      };
      start_program_usage: {
        Args: {
          p_user: string;
          p_edition: string;
          p_step: string;
          p_variation?: string;
        };
        Returns: string;
      };
      assert_live_seat_available: { Args: { p_user: string; p_session: string }; Returns: undefined };
      free_community_live_creation_enabled: { Args: Record<never, never>; Returns: boolean };
      authorize_free_live_member: { Args: { p_member: string; p_session: string }; Returns: boolean };
      live_capacity_status: { Args: { p_sessions: string[] }; Returns: { session_id: string; capacity: number | null; full: boolean }[] };
      start_subscriber_live_with_capacity: { Args: { p_title: string; p_minutes: number; p_category: string; p_level: string; p_tags: string[]; p_description: string; p_recording: boolean; p_capacity: number | null }; Returns: string };
      my_membership_coaching_status: { Args: { p_owner: string; p_trainer: string }; Returns: { allowance: number; remaining: number; period_end: string; relationship_active: boolean }[] };
      request_membership_coaching: { Args: { p_owner: string; p_trainer: string; p_request: string; p_question: string }; Returns: string };
      withdraw_membership_coaching: { Args: { p_owner: string; p_request: string }; Returns: undefined };
      fulfill_membership_coaching: { Args: { p_owner: string; p_request: string; p_body: string }; Returns: string };
      list_membership_coaching: { Args: { p_owner: string; p_page: number }; Returns: { id: string; other_name: string; question: string | null; state: string; created_at: string; fulfilled_at: string | null }[] };
      start_subscriber_live: {
        Args: {
          p_title: string;
          p_minutes?: number;
          p_category?: string;
          p_level?: string;
          p_tags?: string[];
          p_description?: string;
          p_recording?: boolean;
        };
        Returns: string;
      };
      stripe_known_transfer_page: {
        Args: { p_after?: string };
        Returns: { id: string }[];
      };
      stripe_trainer_financial_summary: {
        Args: { p_trainer: string };
        Returns: Json;
      };
      submit_creator_partnership: {
        Args: {
          p_trainer: string;
          p_name: string;
          p_organization: string;
          p_email: string;
          p_type: string;
          p_description: string;
          p_budget?: string;
          p_timeline?: string;
        };
        Returns: string;
      };
      submit_trainer_review: {
        Args: { p_trainer: string; p_stars: number; p_text: string };
        Returns: string;
      };
      submit_fitness_program: { Args: { p_id: string }; Returns: string };
      sync_program_entitlement: {
        Args: { p_order: string };
        Returns: undefined;
      };
      sync_wallet_balance: { Args: { p_user_id: string }; Returns: undefined };
      trainer_attendance_count: {
        Args: { p_trainer_id: string };
        Returns: number;
      };
      trainer_is_eligible: {
        Args: { p_user_id: string; p_live?: boolean };
        Returns: boolean;
      };
      unfriend_user: { Args: { p_friend_id: string }; Returns: undefined };
      update_creator_partnership: {
        Args: { p_id: string; p_status: string };
        Returns: undefined;
      };
      update_creator_tier_policy: {
        Args: { p_four: number; p_eight: number; p_unlimited: number };
        Returns: undefined;
      };
      valid_discovery_tags: { Args: { p_tags: string[] }; Returns: boolean };
      valid_iso_date: { Args: { p_value: string }; Returns: boolean };
      vote_trybe_poll: {
        Args: { p_id: string; p_options: string[]; p_revision: number };
        Returns: Json;
      };
      workout_comment_access: {
        Args: { p_user: string; p_video: string };
        Returns: boolean;
      };
      workout_community_tags: { Args: { p_ids: string[] }; Returns: Json };
    };
    Enums: { app_role: "admin" | "moderator" | "user" };
    CompositeTypes: Record<never, never>;
  };
};
type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const;
