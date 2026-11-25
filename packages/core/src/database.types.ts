export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      bookmarks: {
        Row: {
          created_at: string;
          item_id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          item_id: number;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          item_id?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookmarks_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "item_cards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bookmarks_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
        ];
      };
      feed_aliases: {
        Row: {
          feed_id: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          feed_id: string;
          url: string;
        };
        Update: {
          feed_id?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "feed_aliases_feed_id_fkey";
            columns: ["feed_id"];
            isOneToOne: false;
            referencedRelation: "feeds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feed_aliases_feed_id_fkey";
            columns: ["feed_id"];
            isOneToOne: false;
            referencedRelation: "feeds_public";
            referencedColumns: ["id"];
          },
        ];
      };
      feeds: {
        Row: {
          consecutive_errors: number;
          content_hash: string | null;
          created_at: string;
          description: string | null;
          description_override: string | null;
          etag: string | null;
          fetch_interval_s: number;
          fetch_ms_avg: number | null;
          gone_since: string | null;
          health: Database["public"]["Enums"]["feed_health"];
          id: string;
          image_override: string | null;
          image_url: string | null;
          kind: Database["public"]["Enums"]["feed_kind"];
          last_error: string | null;
          last_fetched_at: string | null;
          last_modified: string | null;
          last_status: number | null;
          last_success_at: string | null;
          merged_into: string | null;
          next_fetch_at: string;
          redirect_hits: number;
          redirect_url: string | null;
          section: string | null;
          site_url: string | null;
          starter: boolean;
          title: string;
          title_override: string | null;
          title_raw: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          consecutive_errors?: number;
          content_hash?: string | null;
          created_at?: string;
          description?: string | null;
          description_override?: string | null;
          etag?: string | null;
          fetch_interval_s?: number;
          fetch_ms_avg?: number | null;
          gone_since?: string | null;
          health?: Database["public"]["Enums"]["feed_health"];
          id?: string;
          image_override?: string | null;
          image_url?: string | null;
          kind?: Database["public"]["Enums"]["feed_kind"];
          last_error?: string | null;
          last_fetched_at?: string | null;
          last_modified?: string | null;
          last_status?: number | null;
          last_success_at?: string | null;
          merged_into?: string | null;
          next_fetch_at?: string;
          redirect_hits?: number;
          redirect_url?: string | null;
          section?: string | null;
          site_url?: string | null;
          starter?: boolean;
          title: string;
          title_override?: string | null;
          title_raw?: string;
          url: string;
        };
        Update: {
          consecutive_errors?: number;
          content_hash?: string | null;
          created_at?: string;
          description?: string | null;
          description_override?: string | null;
          etag?: string | null;
          fetch_interval_s?: number;
          fetch_ms_avg?: number | null;
          gone_since?: string | null;
          health?: Database["public"]["Enums"]["feed_health"];
          id?: string;
          image_override?: string | null;
          image_url?: string | null;
          kind?: Database["public"]["Enums"]["feed_kind"];
          last_error?: string | null;
          last_fetched_at?: string | null;
          last_modified?: string | null;
          last_status?: number | null;
          last_success_at?: string | null;
          merged_into?: string | null;
          next_fetch_at?: string;
          redirect_hits?: number;
          redirect_url?: string | null;
          section?: string | null;
          site_url?: string | null;
          starter?: boolean;
          title?: string;
          title_override?: string | null;
          title_raw?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "feeds_merged_into_fkey";
            columns: ["merged_into"];
            isOneToOne: false;
            referencedRelation: "feeds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feeds_merged_into_fkey";
            columns: ["merged_into"];
            isOneToOne: false;
            referencedRelation: "feeds_public";
            referencedColumns: ["id"];
          },
        ];
      };
      follows: {
        Row: {
          created_at: string;
          feed_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          feed_id: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          feed_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "follows_feed_id_fkey";
            columns: ["feed_id"];
            isOneToOne: false;
            referencedRelation: "feeds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "follows_feed_id_fkey";
            columns: ["feed_id"];
            isOneToOne: false;
            referencedRelation: "feeds_public";
            referencedColumns: ["id"];
          },
        ];
      };
      items: {
        Row: {
          author: string | null;
          content_html: string | null;
          feed_id: string;
          first_seen_at: string;
          id: number;
          image_url: string | null;
          item_key: string;
          published_at: string | null;
          reader_ready: boolean;
          sort_at: string;
          summary: string;
          title: string;
          url: string | null;
        };
        ComputedFields: never;
        Insert: {
          author?: string | null;
          content_html?: string | null;
          feed_id: string;
          first_seen_at: string;
          id?: never;
          image_url?: string | null;
          item_key: string;
          published_at?: string | null;
          reader_ready?: boolean;
          sort_at: string;
          summary?: string;
          title?: string;
          url?: string | null;
        };
        Update: {
          author?: string | null;
          content_html?: string | null;
          feed_id?: string;
          first_seen_at?: string;
          id?: never;
          image_url?: string | null;
          item_key?: string;
          published_at?: string | null;
          reader_ready?: boolean;
          sort_at?: string;
          summary?: string;
          title?: string;
          url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "items_feed_id_fkey";
            columns: ["feed_id"];
            isOneToOne: false;
            referencedRelation: "feeds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "items_feed_id_fkey";
            columns: ["feed_id"];
            isOneToOne: false;
            referencedRelation: "feeds_public";
            referencedColumns: ["id"];
          },
        ];
      };
      likes: {
        Row: {
          created_at: string;
          item_id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          item_id: number;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          item_id?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "likes_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "item_cards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "likes_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
        ];
      };
      requested_domains: {
        Row: {
          domain: string;
          last_requested_at: string;
          requests: number;
        };
        ComputedFields: never;
        Insert: {
          domain: string;
          last_requested_at?: string;
          requests?: number;
        };
        Update: {
          domain?: string;
          last_requested_at?: string;
          requests?: number;
        };
        Relationships: [];
      };
    };
    Views: {
      favorites: {
        Row: {
          created_at: string;
          item_id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string | null;
          item_id?: number | null;
          user_id?: string | null;
        };
        Update: {
          created_at?: string | null;
          item_id?: number | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "likes_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "item_cards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "likes_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
        ];
      };
      feeds_public: {
        Row: {
          description: string | null;
          health: Database["public"]["Enums"]["feed_health"];
          id: string;
          image_url: string | null;
          kind: Database["public"]["Enums"]["feed_kind"];
          last_success_at: string | null;
          section: string | null;
          site_url: string | null;
          starter: boolean;
          title: string | null;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          description?: never;
          health?: Database["public"]["Enums"]["feed_health"] | null;
          id?: string | null;
          image_url?: never;
          kind?: Database["public"]["Enums"]["feed_kind"] | null;
          last_success_at?: string | null;
          section?: string | null;
          site_url?: string | null;
          starter?: boolean | null;
          title?: never;
          url?: string | null;
        };
        Update: {
          description?: never;
          health?: Database["public"]["Enums"]["feed_health"] | null;
          id?: string | null;
          image_url?: never;
          kind?: Database["public"]["Enums"]["feed_kind"] | null;
          last_success_at?: string | null;
          section?: string | null;
          site_url?: string | null;
          starter?: boolean | null;
          title?: never;
          url?: string | null;
        };
        Relationships: [];
      };
      item_cards: {
        Row: {
          feed_id: string;
          feed_image_url: string | null;
          feed_kind: Database["public"]["Enums"]["feed_kind"];
          feed_title: string | null;
          id: number;
          image_url: string | null;
          published_at: string | null;
          reader_ready: boolean;
          sort_at: string;
          summary: string;
          title: string;
          url: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "items_feed_id_fkey";
            columns: ["feed_id"];
            isOneToOne: false;
            referencedRelation: "feeds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "items_feed_id_fkey";
            columns: ["feed_id"];
            isOneToOne: false;
            referencedRelation: "feeds_public";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      allow_discover: { Args: { p_ip: unknown; p_user_id: string }; Returns: boolean };
      claim_due_feeds: {
        Args: { p_lease_seconds?: number; p_limit: number };
        Returns: {
          consecutive_errors: number;
          content_hash: string;
          etag: string;
          fetch_interval_s: number;
          fetch_ms_avg: number;
          followers: number;
          gone_since: string;
          id: string;
          last_fetched_at: string;
          last_modified: string;
          redirect_hits: number;
          redirect_url: string;
          url: string;
        }[];
      };
      create_merge_token: { Args: Record<PropertyKey, never>; Returns: string };
      find_feed: {
        Args: { p_url: string };
        Returns: {
          consecutive_errors: number;
          content_hash: string;
          etag: string;
          fetch_interval_s: number;
          fetch_ms_avg: number;
          followers: number;
          gone_since: string;
          id: string;
          last_fetched_at: string;
          last_modified: string;
          redirect_hits: number;
          redirect_url: string;
          url: string;
        }[];
      };
      get_follows: {
        Args: Record<PropertyKey, never>;
        Returns: {
          followed_at: string;
          health: Database["public"]["Enums"]["feed_health"];
          id: string;
          image_url: string;
          kind: Database["public"]["Enums"]["feed_kind"];
          section: string;
          title: string;
        }[];
      };
      get_reader: {
        Args: { p_item_id: number };
        Returns: {
          author: string;
          content_html: string;
          feed_title: string;
          id: number;
          published_at: string;
          title: string;
          url: string;
        }[];
      };
      get_saved: {
        Args: { p_list: string };
        Returns: {
          feed_id: string;
          feed_image_url: string;
          feed_kind: Database["public"]["Enums"]["feed_kind"];
          feed_title: string;
          id: number;
          image_url: string;
          published_at: string;
          reader_ready: boolean;
          saved_at: string;
          sort_at: string;
          summary: string;
          title: string;
          url: string;
        }[];
      };
      get_timeline: {
        Args: { p_before_id?: number; p_before_sort_at?: string; p_limit?: number };
        Returns: {
          feed_id: string;
          feed_image_url: string;
          feed_kind: Database["public"]["Enums"]["feed_kind"];
          feed_title: string;
          id: number;
          image_url: string;
          published_at: string;
          reader_ready: boolean;
          sort_at: string;
          summary: string;
          title: string;
          url: string;
        }[];
      };
      ingest_feed: {
        Args: { p_aliases?: string[]; p_feed: Json; p_feed_id?: string; p_items: Json };
        Returns: Json;
      };
      log_worker_run: { Args: { p_run: Json }; Returns: undefined };
      merge_guest: { Args: { p_token: string }; Returns: Json };
      move_feed_url: { Args: { p_feed_id: string; p_new_url: string }; Returns: string };
      note_requested_domain: { Args: { p_domain: string }; Returns: undefined };
      read_apple_refresh_token: { Args: { p_user_id: string }; Returns: string };
      record_fetch: { Args: { p_feed_id: string; p_update: Json }; Returns: undefined };
      request_refresh: { Args: Record<PropertyKey, never>; Returns: number };
      store_apple_refresh_token: {
        Args: { p_token: string; p_user_id: string };
        Returns: undefined;
      };
      worker_status: { Args: { p_days?: number }; Returns: Json };
    };
    Enums: {
      feed_health: "ok" | "slow" | "failing" | "gone";
      feed_kind: "article" | "video" | "podcast" | "social";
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
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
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
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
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
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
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
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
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
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      feed_health: ["ok", "slow", "failing", "gone"],
      feed_kind: ["article", "video", "podcast", "social"],
    },
  },
} as const;
