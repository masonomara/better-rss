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
        ];
      };
      feeds: {
        Row: {
          content_hash: string | null;
          created_at: string;
          description: string | null;
          etag: string | null;
          id: string;
          image_url: string | null;
          kind: Database["public"]["Enums"]["feed_kind"];
          last_fetched_at: string | null;
          last_modified: string | null;
          last_status: number | null;
          last_success_at: string | null;
          section: string | null;
          site_url: string | null;
          title: string;
          title_raw: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          content_hash?: string | null;
          created_at?: string;
          description?: string | null;
          etag?: string | null;
          id?: string;
          image_url?: string | null;
          kind?: Database["public"]["Enums"]["feed_kind"];
          last_fetched_at?: string | null;
          last_modified?: string | null;
          last_status?: number | null;
          last_success_at?: string | null;
          section?: string | null;
          site_url?: string | null;
          title: string;
          title_raw?: string;
          url: string;
        };
        Update: {
          content_hash?: string | null;
          created_at?: string;
          description?: string | null;
          etag?: string | null;
          id?: string;
          image_url?: string | null;
          kind?: Database["public"]["Enums"]["feed_kind"];
          last_fetched_at?: string | null;
          last_modified?: string | null;
          last_status?: number | null;
          last_success_at?: string | null;
          section?: string | null;
          site_url?: string | null;
          title?: string;
          title_raw?: string;
          url?: string;
        };
        Relationships: [];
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
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      claim_fetch_jobs: {
        Args: { p_n: number; p_vt_seconds?: number };
        Returns: {
          message: Json;
          msg_id: number;
        }[];
      };
      complete_fetch_job: { Args: { p_msg_id: number }; Returns: boolean };
      create_merge_token: { Args: Record<PropertyKey, never>; Returns: string };
      find_feed: {
        Args: { p_url: string };
        Returns: {
          content_hash: string;
          etag: string;
          id: string;
          last_modified: string;
          url: string;
        }[];
      };
      ingest_feed: { Args: { p_aliases?: string[]; p_feed: Json; p_items: Json }; Returns: Json };
      merge_guest: { Args: { p_token: string }; Returns: Json };
      read_apple_refresh_token: { Args: { p_user_id: string }; Returns: string };
      store_apple_refresh_token: {
        Args: { p_token: string; p_user_id: string };
        Returns: undefined;
      };
      touch_feed: {
        Args: { p_feed_id: string; p_status: number };
        Returns: {
          title: string;
          total: number;
          url: string;
        }[];
      };
    };
    Enums: {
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
      feed_kind: ["article", "video", "podcast", "social"],
    },
  },
} as const;
