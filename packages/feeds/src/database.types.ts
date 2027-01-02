export type Json = string | number | boolean | null | {
  [key: string]: Json | undefined;
} | Json[];

export type Database = {
  "graphql_public": {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      "graphql": {
        Args: {
          "extensions"?: Json;
          "operationName"?: string;
          "query"?: string;
          "variables"?: Json;
        };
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
  "public": {
    Tables: {
      "bookmarks": {
        Row: {
          "collection_id": string | null;
          "created_at": string;
          "item_id": number;
          "user_id": string;
        };
        ComputedFields: never;
        Insert: {
          "collection_id"?: string | null;
          "created_at"?: string;
          "item_id": number;
          "user_id"?: string;
        };
        Update: {
          "collection_id"?: string | null;
          "created_at"?: string;
          "item_id"?: number;
          "user_id"?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookmarks_collection";
            columns: ["collection_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "collections";
            referencedColumns: ["id", "user_id"];
          },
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
      "collections": {
        Row: {
          "color": string;
          "created_at": string;
          "icon": string;
          "id": string;
          "name": string;
          "user_id": string;
        };
        ComputedFields: never;
        Insert: {
          "color"?: string;
          "created_at"?: string;
          "icon"?: string;
          "id"?: string;
          "name": string;
          "user_id"?: string;
        };
        Update: {
          "color"?: string;
          "created_at"?: string;
          "icon"?: string;
          "id"?: string;
          "name"?: string;
          "user_id"?: string;
        };
        Relationships: [];
      };
      "feed_aliases": {
        Row: {
          "feed_id": string;
          "url": string;
        };
        ComputedFields: never;
        Insert: {
          "feed_id": string;
          "url": string;
        };
        Update: {
          "feed_id"?: string;
          "url"?: string;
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
      "feed_tags": {
        Row: {
          "feed_id": string;
          "tag_id": string;
          "user_id": string;
        };
        ComputedFields: never;
        Insert: {
          "feed_id": string;
          "tag_id": string;
          "user_id"?: string;
        };
        Update: {
          "feed_id"?: string;
          "tag_id"?: string;
          "user_id"?: string;
        };
        Relationships: [
          {
            foreignKeyName: "feed_tags_tag_id_user_id_fkey";
            columns: ["tag_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "feed_tags_user_id_feed_id_fkey";
            columns: ["user_id", "feed_id"];
            isOneToOne: false;
            referencedRelation: "follows";
            referencedColumns: ["user_id", "feed_id"];
          },
        ];
      };
      "feed_topics": {
        Row: {
          "assigned_at": string;
          "feed_id": string;
          "model": string | null;
          "source": Database["public"]["Enums"]["topic_source"];
          "topic_id": string;
          "weight": number;
        };
        ComputedFields: never;
        Insert: {
          "assigned_at"?: string;
          "feed_id": string;
          "model"?: string | null;
          "source": Database["public"]["Enums"]["topic_source"];
          "topic_id": string;
          "weight": number;
        };
        Update: {
          "assigned_at"?: string;
          "feed_id"?: string;
          "model"?: string | null;
          "source"?: Database["public"]["Enums"]["topic_source"];
          "topic_id"?: string;
          "weight"?: number;
        };
        Relationships: [
          {
            foreignKeyName: "feed_topics_feed_id_fkey";
            columns: ["feed_id"];
            isOneToOne: false;
            referencedRelation: "feeds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feed_topics_feed_id_fkey";
            columns: ["feed_id"];
            isOneToOne: false;
            referencedRelation: "feeds_public";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "feed_topics_topic_id_fkey";
            columns: ["topic_id"];
            isOneToOne: false;
            referencedRelation: "topics";
            referencedColumns: ["id"];
          },
        ];
      };
      "feeds": {
        Row: {
          "categories": (string)[];
          "consecutive_errors": number;
          "content_hash": string | null;
          "created_at": string;
          "description": string | null;
          "description_override": string | null;
          "etag": string | null;
          "explore_override": boolean | null;
          "fetch_interval_s": number;
          "fetch_ms_avg": number | null;
          "gone_since": string | null;
          "health": Database["public"]["Enums"]["feed_health"];
          "id": string;
          "image_override": string | null;
          "image_url": string | null;
          "kind": Database["public"]["Enums"]["feed_kind"];
          "last_error": string | null;
          "last_fetched_at": string | null;
          "last_modified": string | null;
          "last_status": number | null;
          "last_success_at": string | null;
          "merged_into": string | null;
          "next_fetch_at": string;
          "owner_id": string | null;
          "redirect_hits": number;
          "redirect_url": string | null;
          "search_doc": unknown;
          "section": string | null;
          "site_host": string | null;
          "site_url": string | null;
          "starter": boolean;
          "tag_claimed_at": string | null;
          "tagged_at": string | null;
          "title": string;
          "title_override": string | null;
          "title_raw": string;
          "url": string;
        };
        ComputedFields: never;
        Insert: {
          "categories"?: (string)[];
          "consecutive_errors"?: number;
          "content_hash"?: string | null;
          "created_at"?: string;
          "description"?: string | null;
          "description_override"?: string | null;
          "etag"?: string | null;
          "explore_override"?: boolean | null;
          "fetch_interval_s"?: number;
          "fetch_ms_avg"?: number | null;
          "gone_since"?: string | null;
          "health"?: Database["public"]["Enums"]["feed_health"];
          "id"?: string;
          "image_override"?: string | null;
          "image_url"?: string | null;
          "kind"?: Database["public"]["Enums"]["feed_kind"];
          "last_error"?: string | null;
          "last_fetched_at"?: string | null;
          "last_modified"?: string | null;
          "last_status"?: number | null;
          "last_success_at"?: string | null;
          "merged_into"?: string | null;
          "next_fetch_at"?: string;
          "owner_id"?: string | null;
          "redirect_hits"?: number;
          "redirect_url"?: string | null;
          "search_doc"?: never;
          "section"?: string | null;
          "site_host"?: never;
          "site_url"?: string | null;
          "starter"?: boolean;
          "tag_claimed_at"?: string | null;
          "tagged_at"?: string | null;
          "title": string;
          "title_override"?: string | null;
          "title_raw"?: string;
          "url": string;
        };
        Update: {
          "categories"?: (string)[];
          "consecutive_errors"?: number;
          "content_hash"?: string | null;
          "created_at"?: string;
          "description"?: string | null;
          "description_override"?: string | null;
          "etag"?: string | null;
          "explore_override"?: boolean | null;
          "fetch_interval_s"?: number;
          "fetch_ms_avg"?: number | null;
          "gone_since"?: string | null;
          "health"?: Database["public"]["Enums"]["feed_health"];
          "id"?: string;
          "image_override"?: string | null;
          "image_url"?: string | null;
          "kind"?: Database["public"]["Enums"]["feed_kind"];
          "last_error"?: string | null;
          "last_fetched_at"?: string | null;
          "last_modified"?: string | null;
          "last_status"?: number | null;
          "last_success_at"?: string | null;
          "merged_into"?: string | null;
          "next_fetch_at"?: string;
          "owner_id"?: string | null;
          "redirect_hits"?: number;
          "redirect_url"?: string | null;
          "search_doc"?: never;
          "section"?: string | null;
          "site_host"?: never;
          "site_url"?: string | null;
          "starter"?: boolean;
          "tag_claimed_at"?: string | null;
          "tagged_at"?: string | null;
          "title"?: string;
          "title_override"?: string | null;
          "title_raw"?: string;
          "url"?: string;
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
      "follows": {
        Row: {
          "created_at": string;
          "feed_id": string;
          "user_id": string;
        };
        ComputedFields: never;
        Insert: {
          "created_at"?: string;
          "feed_id": string;
          "user_id"?: string;
        };
        Update: {
          "created_at"?: string;
          "feed_id"?: string;
          "user_id"?: string;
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
      "items": {
        Row: {
          "author": string | null;
          "content_html": string | null;
          "duration_s": number | null;
          "feed_id": string;
          "first_seen_at": string;
          "id": number;
          "image_url": string | null;
          "item_key": string;
          "media_type": string | null;
          "media_url": string | null;
          "published_at": string | null;
          "reader_ready": boolean;
          "sort_at": string;
          "summary": string;
          "title": string;
          "url": string | null;
        };
        ComputedFields: never;
        Insert: {
          "author"?: string | null;
          "content_html"?: string | null;
          "duration_s"?: number | null;
          "feed_id": string;
          "first_seen_at": string;
          "id"?: never;
          "image_url"?: string | null;
          "item_key": string;
          "media_type"?: string | null;
          "media_url"?: string | null;
          "published_at"?: string | null;
          "reader_ready"?: boolean;
          "sort_at": string;
          "summary"?: string;
          "title"?: string;
          "url"?: string | null;
        };
        Update: {
          "author"?: string | null;
          "content_html"?: string | null;
          "duration_s"?: number | null;
          "feed_id"?: string;
          "first_seen_at"?: string;
          "id"?: never;
          "image_url"?: string | null;
          "item_key"?: string;
          "media_type"?: string | null;
          "media_url"?: string | null;
          "published_at"?: string | null;
          "reader_ready"?: boolean;
          "sort_at"?: string;
          "summary"?: string;
          "title"?: string;
          "url"?: string | null;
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
      "likes": {
        Row: {
          "created_at": string;
          "item_id": number;
          "user_id": string;
        };
        ComputedFields: never;
        Insert: {
          "created_at"?: string;
          "item_id": number;
          "user_id"?: string;
        };
        Update: {
          "created_at"?: string;
          "item_id"?: number;
          "user_id"?: string;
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
      "playback_state": {
        Row: {
          "item_id": number;
          "position_s": number;
          "updated_at": string;
          "user_id": string;
        };
        ComputedFields: never;
        Insert: {
          "item_id": number;
          "position_s": number;
          "updated_at"?: string;
          "user_id"?: string;
        };
        Update: {
          "item_id"?: number;
          "position_s"?: number;
          "updated_at"?: string;
          "user_id"?: string;
        };
        Relationships: [
          {
            foreignKeyName: "playback_state_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "item_cards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "playback_state_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
        ];
      };
      "preferences": {
        Row: {
          "appearance": string;
          "bold": boolean;
          "customize": boolean;
          "font": string;
          "justify": boolean;
          "letter_spacing": number;
          "line_spacing": number;
          "margins": number;
          "show_shorts": boolean;
          "tag_chips": boolean;
          "text_size": number;
          "theme": string;
          "updated_at": string;
          "user_id": string;
          "word_spacing": number;
        };
        ComputedFields: never;
        Insert: {
          "appearance"?: string;
          "bold"?: boolean;
          "customize"?: boolean;
          "font"?: string;
          "justify"?: boolean;
          "letter_spacing"?: number;
          "line_spacing"?: number;
          "margins"?: number;
          "show_shorts"?: boolean;
          "tag_chips"?: boolean;
          "text_size"?: number;
          "theme"?: string;
          "updated_at"?: string;
          "user_id"?: string;
          "word_spacing"?: number;
        };
        Update: {
          "appearance"?: string;
          "bold"?: boolean;
          "customize"?: boolean;
          "font"?: string;
          "justify"?: boolean;
          "letter_spacing"?: number;
          "line_spacing"?: number;
          "margins"?: number;
          "show_shorts"?: boolean;
          "tag_chips"?: boolean;
          "text_size"?: number;
          "theme"?: string;
          "updated_at"?: string;
          "user_id"?: string;
          "word_spacing"?: number;
        };
        Relationships: [];
      };
      "profiles": {
        Row: {
          "avatar_data": string | null;
          "created_at": string;
          "preferred_name": string | null;
          "updated_at": string;
          "user_id": string;
        };
        ComputedFields: never;
        Insert: {
          "avatar_data"?: string | null;
          "created_at"?: string;
          "preferred_name"?: string | null;
          "updated_at"?: string;
          "user_id"?: string;
        };
        Update: {
          "avatar_data"?: string | null;
          "created_at"?: string;
          "preferred_name"?: string | null;
          "updated_at"?: string;
          "user_id"?: string;
        };
        Relationships: [];
      };
      "reading_state": {
        Row: {
          "timeline": string;
          "top_item_id": number;
          "top_sort_at": string;
          "updated_at": string;
          "user_id": string;
        };
        ComputedFields: never;
        Insert: {
          "timeline": string;
          "top_item_id": number;
          "top_sort_at": string;
          "updated_at"?: string;
          "user_id"?: string;
        };
        Update: {
          "timeline"?: string;
          "top_item_id"?: number;
          "top_sort_at"?: string;
          "updated_at"?: string;
          "user_id"?: string;
        };
        Relationships: [];
      };
      "requested_domains": {
        Row: {
          "domain": string;
          "last_requested_at": string;
          "requests": number;
        };
        ComputedFields: never;
        Insert: {
          "domain": string;
          "last_requested_at"?: string;
          "requests"?: number;
        };
        Update: {
          "domain"?: string;
          "last_requested_at"?: string;
          "requests"?: number;
        };
        Relationships: [];
      };
      "tags": {
        Row: {
          "created_at": string;
          "id": string;
          "name": string;
          "user_id": string;
        };
        ComputedFields: never;
        Insert: {
          "created_at"?: string;
          "id"?: string;
          "name": string;
          "user_id"?: string;
        };
        Update: {
          "created_at"?: string;
          "id"?: string;
          "name"?: string;
          "user_id"?: string;
        };
        Relationships: [];
      };
      "topics": {
        Row: {
          "created_at": string;
          "created_by": Database["public"]["Enums"]["topic_source"];
          "id": string;
          "name": string;
          "slug": string;
          "status": Database["public"]["Enums"]["topic_status"];
        };
        ComputedFields: never;
        Insert: {
          "created_at"?: string;
          "created_by": Database["public"]["Enums"]["topic_source"];
          "id"?: string;
          "name": string;
          "slug": string;
          "status"?: Database["public"]["Enums"]["topic_status"];
        };
        Update: {
          "created_at"?: string;
          "created_by"?: Database["public"]["Enums"]["topic_source"];
          "id"?: string;
          "name"?: string;
          "slug"?: string;
          "status"?: Database["public"]["Enums"]["topic_status"];
        };
        Relationships: [];
      };
    };
    Views: {
      "feeds_public": {
        Row: {
          "description": string | null;
          "health": Database["public"]["Enums"]["feed_health"];
          "id": string;
          "image_url": string | null;
          "is_private": boolean | null;
          "kind": Database["public"]["Enums"]["feed_kind"];
          "last_success_at": string | null;
          "section": string | null;
          "site_url": string | null;
          "starter": boolean;
          "title": string | null;
          "url": string;
        };
        ComputedFields: never;
        Insert: {
          "description"?: never;
          "health"?: Database["public"]["Enums"]["feed_health"] | null;
          "id"?: string | null;
          "image_url"?: never;
          "is_private"?: never;
          "kind"?: Database["public"]["Enums"]["feed_kind"] | null;
          "last_success_at"?: string | null;
          "section"?: string | null;
          "site_url"?: string | null;
          "starter"?: boolean | null;
          "title"?: never;
          "url"?: string | null;
        };
        Update: {
          "description"?: never;
          "health"?: Database["public"]["Enums"]["feed_health"] | null;
          "id"?: string | null;
          "image_url"?: never;
          "is_private"?: never;
          "kind"?: Database["public"]["Enums"]["feed_kind"] | null;
          "last_success_at"?: string | null;
          "section"?: string | null;
          "site_url"?: string | null;
          "starter"?: boolean | null;
          "title"?: never;
          "url"?: string | null;
        };
        Relationships: [];
      };
      "item_cards": {
        Row: {
          "duration_s": number | null;
          "feed_id": string;
          "feed_image_url": string | null;
          "feed_kind": Database["public"]["Enums"]["feed_kind"];
          "feed_title": string | null;
          "id": number;
          "image_url": string | null;
          "media_url": string | null;
          "published_at": string | null;
          "reader_ready": boolean;
          "sort_at": string;
          "summary": string;
          "title": string;
          "url": string | null;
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
      "allow_article": {
        Args: { "p_ip": unknown; "p_user_id": string };
        Returns: boolean;
      };
      "allow_discover": {
        Args: { "p_ip": unknown; "p_user_id": string };
        Returns: boolean;
      };
      "article_source": {
        Args: { "p_item_id": number; "p_user_id": string };
        Returns: {
          "cached_at": string;
          "cached_html": string;
          "cached_ok": boolean;
          "cached_score": number;
          "cached_words": number;
          "content_html": string;
          "kind": Database["public"]["Enums"]["feed_kind"];
          "mode": string;
          "url": string;
        }[];
      };
      "claim_due_feeds": {
        Args: { "p_lease_seconds"?: number; "p_limit": number };
        Returns: {
          "consecutive_errors": number;
          "content_hash": string;
          "etag": string;
          "fetch_interval_s": number;
          "fetch_ms_avg": number;
          "followers": number;
          "gone_since": string;
          "id": string;
          "last_fetched_at": string;
          "last_modified": string;
          "owner_id": string;
          "redirect_hits": number;
          "redirect_url": string;
          "url": string;
        }[];
      };
      "claim_imports": {
        Args: { "p_limit"?: number };
        Returns: {
          "id": number;
          "tag": string;
          "url": string;
          "user_id": string;
        }[];
      };
      "claim_untagged_feeds": {
        Args: { "p_limit": number };
        Returns: {
          "categories": (string)[];
          "description": string;
          "id": string;
          "item_titles": (string)[];
          "kind": Database["public"]["Enums"]["feed_kind"];
          "section": string;
          "site_host": string;
          "title": string;
          "url": string;
        }[];
      };
      "create_merge_token": {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      "delete_apple_refresh_token": {
        Args: { "p_user_id": string };
        Returns: undefined;
      };
      "dismiss_import_report": {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      "ensure_collection": {
        Args: { "p_id": string; "p_name": string };
        Returns: string;
      };
      "ensure_tag": {
        Args: { "p_id": string; "p_name": string };
        Returns: string;
      };
      "explore_popular": {
        Args: { "p_limit"?: number; "p_offset"?: number };
        Returns: {
          "description": string;
          "id": string;
          "image_url": string;
          "kind": Database["public"]["Enums"]["feed_kind"];
          "section": string;
          "title": string;
        }[];
      };
      "explore_random": {
        Args: { "p_limit"?: number };
        Returns: {
          "description": string;
          "id": string;
          "image_url": string;
          "kind": Database["public"]["Enums"]["feed_kind"];
          "section": string;
          "title": string;
        }[];
      };
      "explore_topics": {
        Args: Record<PropertyKey, never>;
        Returns: {
          "id": string;
          "name": string;
          "slug": string;
        }[];
      };
      "find_feed": {
        Args: { "p_url": string; "p_user_id"?: string };
        Returns: {
          "consecutive_errors": number;
          "content_hash": string;
          "etag": string;
          "fetch_interval_s": number;
          "fetch_ms_avg": number;
          "followers": number;
          "gone_since": string;
          "id": string;
          "last_fetched_at": string;
          "last_modified": string;
          "owner_id": string;
          "redirect_hits": number;
          "redirect_url": string;
          "url": string;
        }[];
      };
      "finish_import": {
        Args: { "p_feed_id"?: string; "p_id": number; "p_status": string };
        Returns: undefined;
      };
      "get_feed": {
        Args: { "p_feed_id": string };
        Returns: {
          "description": string;
          "health": Database["public"]["Enums"]["feed_health"];
          "id": string;
          "image_url": string;
          "is_private": boolean;
          "kind": Database["public"]["Enums"]["feed_kind"];
          "last_success_at": string;
          "section": string;
          "site_url": string;
          "title": string;
        }[];
      };
      "get_feed_items": {
        Args: {
          "p_before_id"?: number;
          "p_before_sort_at"?: string;
          "p_feed_id": string;
          "p_limit"?: number;
          "p_shorts"?: boolean;
        };
        Returns: {
          "duration_s": number;
          "feed_id": string;
          "feed_image_url": string;
          "feed_kind": Database["public"]["Enums"]["feed_kind"];
          "feed_title": string;
          "id": number;
          "image_url": string;
          "media_url": string;
          "published_at": string;
          "reader_ready": boolean;
          "sort_at": string;
          "summary": string;
          "title": string;
          "url": string;
        }[];
      };
      "get_follows": {
        Args: Record<PropertyKey, never>;
        Returns: {
          "followed_at": string;
          "health": Database["public"]["Enums"]["feed_health"];
          "id": string;
          "image_url": string;
          "is_private": boolean;
          "kind": Database["public"]["Enums"]["feed_kind"];
          "section": string;
          "site_url": string;
          "title": string;
          "url": string;
        }[];
      };
      "get_import_status": {
        Args: Record<PropertyKey, never>;
        Returns: {
          "failed": number;
          "followed": number;
          "no_feed": number;
          "queued": number;
          "unresolved": (string)[];
        }[];
      };
      "get_reader": {
        Args: { "p_item_id": number };
        Returns: {
          "author": string;
          "content_html": string;
          "feed_title": string;
          "first_seen_at": string;
          "id": number;
          "published_at": string;
          "title": string;
          "url": string;
        }[];
      };
      "get_saved": {
        Args: { "p_list": string };
        Returns: {
          "collection_id": string;
          "duration_s": number;
          "feed_id": string;
          "feed_image_url": string;
          "feed_kind": Database["public"]["Enums"]["feed_kind"];
          "feed_title": string;
          "id": number;
          "image_url": string;
          "media_url": string;
          "published_at": string;
          "reader_ready": boolean;
          "saved_at": string;
          "sort_at": string;
          "summary": string;
          "title": string;
          "url": string;
        }[];
      };
      "get_tags": {
        Args: Record<PropertyKey, never>;
        Returns: {
          "feed_ids": (string)[];
          "id": string;
          "name": string;
        }[];
      };
      "get_timeline": {
        Args: {
          "p_before_id"?: number;
          "p_before_sort_at"?: string;
          "p_limit"?: number;
          "p_shorts"?: boolean;
          "p_tag_id"?: string;
        };
        Returns: {
          "duration_s": number;
          "feed_id": string;
          "feed_image_url": string;
          "feed_kind": Database["public"]["Enums"]["feed_kind"];
          "feed_title": string;
          "id": number;
          "image_url": string;
          "media_url": string;
          "published_at": string;
          "reader_ready": boolean;
          "sort_at": string;
          "summary": string;
          "title": string;
          "url": string;
        }[];
      };
      "import_opml": { Args: { "p_feeds": Json }; Returns: Json };
      "ingest_feed": {
        Args: {
          "p_aliases"?: (string)[];
          "p_feed": Json;
          "p_feed_id"?: string;
          "p_items": Json;
          "p_owner_id"?: string;
        };
        Returns: Json;
      };
      "inline_suggestions": {
        Args: { "p_limit"?: number };
        Returns: {
          "description": string;
          "id": string;
          "image_url": string;
          "kind": Database["public"]["Enums"]["feed_kind"];
          "section": string;
          "title": string;
        }[];
      };
      "is_youtube_short": {
        Args: { "p_duration_s": number; "p_url": string };
        Returns: boolean;
      };
      "log_worker_run": { Args: { "p_run": Json }; Returns: undefined };
      "merge_guest": { Args: { "p_token": string }; Returns: Json };
      "move_feed_url": {
        Args: { "p_feed_id": string; "p_new_url": string };
        Returns: string;
      };
      "note_requested_domain": {
        Args: { "p_domain": string };
        Returns: undefined;
      };
      "prune_guests": { Args: Record<PropertyKey, never>; Returns: number };
      "read_apple_refresh_token": {
        Args: { "p_user_id": string };
        Returns: string;
      };
      "record_durations": { Args: { "p_rows": Json }; Returns: undefined };
      "record_extraction": {
        Args: { "p_item_id": number; "p_result": Json };
        Returns: undefined;
      };
      "record_fetch": {
        Args: { "p_feed_id": string; "p_update": Json };
        Returns: undefined;
      };
      "record_tagging": {
        Args: { "p_feed_id": string; "p_result": Json };
        Returns: undefined;
      };
      "request_refresh": { Args: Record<PropertyKey, never>; Returns: number };
      "search_feeds": {
        Args: { "p_limit"?: number; "p_query": string };
        Returns: {
          "description": string;
          "id": string;
          "image_url": string;
          "kind": Database["public"]["Enums"]["feed_kind"];
          "section": string;
          "title": string;
        }[];
      };
      "search_topics": {
        Args: { "p_limit"?: number; "p_query": string };
        Returns: {
          "id": string;
          "name": string;
          "slug": string;
        }[];
      };
      "set_playback": {
        Args: { "p_at": string; "p_item_id": number; "p_position_s": number };
        Returns: undefined;
      };
      "set_reading_position": {
        Args: {
          "p_item_id": number;
          "p_sort_at": string;
          "p_timeline": string;
        };
        Returns: undefined;
      };
      "store_apple_refresh_token": {
        Args: { "p_token": string; "p_user_id": string };
        Returns: undefined;
      };
      "topic_feeds": {
        Args: { "p_limit"?: number; "p_offset"?: number; "p_topic_id": string };
        Returns: {
          "description": string;
          "id": string;
          "image_url": string;
          "kind": Database["public"]["Enums"]["feed_kind"];
          "section": string;
          "title": string;
        }[];
      };
      "topic_names": {
        Args: Record<PropertyKey, never>;
        Returns: {
          "name": string;
          "slug": string;
        }[];
      };
      "videos_missing_duration": {
        Args: { "p_limit"?: number };
        Returns: {
          "id": number;
          "url": string;
        }[];
      };
    };
    Enums: {
      "feed_health": "ok" | "slow" | "failing" | "gone";
      "feed_kind": "article" | "video" | "podcast" | "social";
      "topic_source": "ai" | "admin";
      "topic_status": "proposed" | "active" | "rejected";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema =
  DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof (
      & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
        "Tables"
      ]
      & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
        "Views"
      ]
    )
    : never = never,
> = DefaultSchemaTableNameOrOptions extends
  { schema: keyof DatabaseWithoutInternals } ? (
    & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
      "Tables"
    ]
    & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
      "Views"
    ]
  )[TableName] extends {
    Row: infer R;
  } ? R
  : never
  : DefaultSchemaTableNameOrOptions extends
    keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[
      DefaultSchemaTableNameOrOptions
    ] extends {
      Row: infer R;
    } ? R
    : never
  : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
      "Tables"
    ]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends
  { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
    "Tables"
  ][TableName] extends {
    Insert: infer I;
  } ? I
  : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I;
    } ? I
    : never
  : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
      "Tables"
    ]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends
  { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]][
    "Tables"
  ][TableName] extends {
    Update: infer U;
  } ? U
  : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U;
    } ? U
    : never
  : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]][
      "Enums"
    ]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends
  { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][
    EnumName
  ]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  } ? keyof DatabaseWithoutInternals[
      PublicCompositeTypeNameOrOptions["schema"]
    ]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends
  { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]][
    "CompositeTypes"
  ][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never;

export const Constants = {
  "graphql_public": {
    Enums: {},
  },
  "public": {
    Enums: {
      "feed_health": ["ok", "slow", "failing", "gone"],
      "feed_kind": ["article", "video", "podcast", "social"],
      "topic_source": ["ai", "admin"],
      "topic_status": ["proposed", "active", "rejected"],
    },
  },
} as const;
