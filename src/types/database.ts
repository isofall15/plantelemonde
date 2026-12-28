
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "admin_confirmations": {
                  Row: {
                    "confirmed_at": string,"session_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmed_at"?: string,"session_id": string,"user_id": string
                  }
                  Update: {
                    "confirmed_at"?: string,"session_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_confirmations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "admin_confirmations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "admin_confirmations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"app_settings": {
                  Row: {
                    "key": string,"updated_at": string,"updated_by": string | null,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string,"updated_by"?: string | null,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "app_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "app_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "app_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"articles": {
                  Row: {
                    "author_id": string | null,"bodies": NonNullable<Json>,"created_at": string,"id": string,"published_at": string | null,"slug": string,"status": Database["public"]['Enums']["article_status"],"summaries": NonNullable<Json>,"titles": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"bodies": NonNullable<Json>,"created_at"?: string,"id"?: string,"published_at"?: string | null,"slug": string,"status"?: Database["public"]['Enums']["article_status"],"summaries": NonNullable<Json>,"titles": NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string | null,"bodies"?: NonNullable<Json>,"created_at"?: string,"id"?: string,"published_at"?: string | null,"slug"?: string,"status"?: Database["public"]['Enums']["article_status"],"summaries"?: NonNullable<Json>,"titles"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "articles_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "articles_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "articles_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"entity": string,"entity_id": string | null,"id": number,"ip_hash": string | null,"metadata": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"entity": string,"entity_id"?: string | null,"id"?: never,"ip_hash"?: string | null,"metadata"?: NonNullable<Json>
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"entity"?: string,"entity_id"?: string | null,"id"?: never,"ip_hash"?: string | null,"metadata"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"banned_words": {
                  Row: {
                    "word": string
                  }
                  ComputedFields: never
                  Insert: {
                    "word": string
                  }
                  Update: {
                    "word"?: string
                  }
                  Relationships: [
                    
                  ]
                },"comments": {
                  Row: {
                    "content": string,"created_at": string,"id": string,"plantation_id": string,"status": Database["public"]['Enums']["comment_status"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": string,"created_at"?: string,"id"?: string,"plantation_id": string,"status"?: Database["public"]['Enums']["comment_status"],"user_id": string
                  }
                  Update: {
                    "content"?: string,"created_at"?: string,"id"?: string,"plantation_id"?: string,"status"?: Database["public"]['Enums']["comment_status"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comments_plantation_id_fkey"
      columns: ["plantation_id"]
isOneToOne: false
      referencedRelation: "plantations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_plantation_id_fkey"
      columns: ["plantation_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "comments_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"contact_messages": {
                  Row: {
                    "created_at": string,"email": string,"full_name": string,"id": string,"ip_hash": string,"message": string,"status": Database["public"]['Enums']["contact_status"],"subject": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"full_name": string,"id"?: string,"ip_hash": string,"message": string,"status"?: Database["public"]['Enums']["contact_status"],"subject": string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"full_name"?: string,"id"?: string,"ip_hash"?: string,"message"?: string,"status"?: Database["public"]['Enums']["contact_status"],"subject"?: string
                  }
                  Relationships: [
                    
                  ]
                },"continents": {
                  Row: {
                    "code": string,"names": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"names": NonNullable<Json>
                  }
                  Update: {
                    "code"?: string,"names"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"conversation_participants": {
                  Row: {
                    "archived_at": string | null,"conversation_id": string,"deleted_at": string | null,"last_read_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"conversation_id": string,"deleted_at"?: string | null,"last_read_at"?: string,"user_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"conversation_id"?: string,"deleted_at"?: string | null,"last_read_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversation_participants_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversation_participants_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversation_participants_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "conversation_participants_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "context_id": string | null,"context_type": string | null,"created_at": string,"created_by": string,"id": string,"last_message_at": string | null,"user_high": string,"user_low": string
                  }
                  ComputedFields: never
                  Insert: {
                    "context_id"?: string | null,"context_type"?: string | null,"created_at"?: string,"created_by": string,"id"?: string,"last_message_at"?: string | null,"user_high": string,"user_low": string
                  }
                  Update: {
                    "context_id"?: string | null,"context_type"?: string | null,"created_at"?: string,"created_by"?: string,"id"?: string,"last_message_at"?: string | null,"user_high"?: string,"user_low"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "conversations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_user_high_fkey"
      columns: ["user_high"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_user_high_fkey"
      columns: ["user_high"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "conversations_user_high_fkey"
      columns: ["user_high"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_user_low_fkey"
      columns: ["user_low"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_user_low_fkey"
      columns: ["user_low"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "conversations_user_low_fkey"
      columns: ["user_low"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"countries": {
                  Row: {
                    "code": string,"continent_code": string,"names": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"continent_code": string,"names": NonNullable<Json>
                  }
                  Update: {
                    "code"?: string,"continent_code"?: string,"names"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "countries_continent_code_fkey"
      columns: ["continent_code"]
isOneToOne: false
      referencedRelation: "continents"
      referencedColumns: ["code"]
    }
                  ]
                },"donations": {
                  Row: {
                    "amount_minor": number,"confirmed_at": string | null,"created_at": string,"currency": string,"donor_email": string,"donor_name": string,"id": string,"locale": string,"status": Database["public"]['Enums']["donation_status"],"tx_ref": string,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"confirmed_at"?: string | null,"created_at"?: string,"currency": string,"donor_email": string,"donor_name": string,"id"?: string,"locale": string,"status"?: Database["public"]['Enums']["donation_status"],"tx_ref": string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "amount_minor"?: number,"confirmed_at"?: string | null,"created_at"?: string,"currency"?: string,"donor_email"?: string,"donor_name"?: string,"id"?: string,"locale"?: string,"status"?: Database["public"]['Enums']["donation_status"],"tx_ref"?: string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "donations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "donations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "donations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "author_id": string,"cipher_version": number | null,"client_id": string,"content": string,"conversation_id": string,"created_at": string,"id": string,"iv": string | null,"recipient_key": string | null,"salt": string | null,"sender_key": string | null,"status": Database["public"]['Enums']["message_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"cipher_version"?: number | null,"client_id": string,"content": string,"conversation_id": string,"created_at"?: string,"id"?: string,"iv"?: string | null,"recipient_key"?: string | null,"salt"?: string | null,"sender_key"?: string | null,"status"?: Database["public"]['Enums']["message_status"]
                  }
                  Update: {
                    "author_id"?: string,"cipher_version"?: number | null,"client_id"?: string,"content"?: string,"conversation_id"?: string,"created_at"?: string,"id"?: string,"iv"?: string | null,"recipient_key"?: string | null,"salt"?: string | null,"sender_key"?: string | null,"status"?: Database["public"]['Enums']["message_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "messages_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_recipient_key_fkey"
      columns: ["recipient_key"]
isOneToOne: false
      referencedRelation: "messaging_keys"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_sender_key_fkey"
      columns: ["sender_key"]
isOneToOne: false
      referencedRelation: "messaging_keys"
      referencedColumns: ["id"]
    }
                  ]
                },"messaging_keys": {
                  Row: {
                    "created_at": string,"id": string,"public_key": string,"retired_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id": string,"public_key": string,"retired_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"public_key"?: string,"retired_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messaging_keys_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messaging_keys_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "messaging_keys_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"messaging_vaults": {
                  Row: {
                    "confirmed_at": string | null,"iterations": number,"iv": string,"key_id": string,"salt": string,"user_id": string,"wrapped_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmed_at"?: string | null,"iterations": number,"iv": string,"key_id": string,"salt": string,"user_id": string,"wrapped_key": string
                  }
                  Update: {
                    "confirmed_at"?: string | null,"iterations"?: number,"iv"?: string,"key_id"?: string,"salt"?: string,"user_id"?: string,"wrapped_key"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messaging_vaults_key_id_fkey"
      columns: ["key_id"]
isOneToOne: false
      referencedRelation: "messaging_keys"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messaging_vaults_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messaging_vaults_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "messaging_vaults_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_channels": {
                  Row: {
                    "topic": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "topic"?: string,"user_id": string
                  }
                  Update: {
                    "topic"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_channels_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_channels_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "notification_channels_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "created_at": string,"dedupe_key": string | null,"id": string,"is_read": boolean,"payload": NonNullable<Json>,"type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dedupe_key"?: string | null,"id"?: string,"is_read"?: boolean,"payload"?: NonNullable<Json>,"type": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"dedupe_key"?: string | null,"id"?: string,"is_read"?: boolean,"payload"?: NonNullable<Json>,"type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"page_sections": {
                  Row: {
                    "bodies": NonNullable<Json>,"key": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bodies": NonNullable<Json>,"key": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "bodies"?: NonNullable<Json>,"key"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "page_sections_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "page_sections_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "page_sections_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"partners": {
                  Row: {
                    "active": boolean,"category": Database["public"]['Enums']["partner_category"],"created_at": string,"descriptions": NonNullable<Json>,"id": string,"logo_path": string | null,"name": string,"position": number,"updated_at": string,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"category": Database["public"]['Enums']["partner_category"],"created_at"?: string,"descriptions": NonNullable<Json>,"id"?: string,"logo_path"?: string | null,"name": string,"position"?: number,"updated_at"?: string,"website"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"category"?: Database["public"]['Enums']["partner_category"],"created_at"?: string,"descriptions"?: NonNullable<Json>,"id"?: string,"logo_path"?: string | null,"name"?: string,"position"?: number,"updated_at"?: string,"website"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"payment_transactions": {
                  Row: {
                    "checked_at": string | null,"confirmed_amount_minor": number | null,"created_at": string,"currency": string,"donation_id": string | null,"expected_amount_minor": number,"id": string,"kind": Database["public"]['Enums']["payment_kind"],"method": string | null,"payload": NonNullable<Json>,"provider": string,"provider_session_id": string | null,"provider_transaction_id": string | null,"status": Database["public"]['Enums']["payment_status"],"subscription_id": string | null,"tx_ref": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_at"?: string | null,"confirmed_amount_minor"?: number | null,"created_at"?: string,"currency": string,"donation_id"?: string | null,"expected_amount_minor": number,"id"?: string,"kind"?: Database["public"]['Enums']["payment_kind"],"method"?: string | null,"payload"?: NonNullable<Json>,"provider"?: string,"provider_session_id"?: string | null,"provider_transaction_id"?: string | null,"status"?: Database["public"]['Enums']["payment_status"],"subscription_id"?: string | null,"tx_ref": string,"updated_at"?: string
                  }
                  Update: {
                    "checked_at"?: string | null,"confirmed_amount_minor"?: number | null,"created_at"?: string,"currency"?: string,"donation_id"?: string | null,"expected_amount_minor"?: number,"id"?: string,"kind"?: Database["public"]['Enums']["payment_kind"],"method"?: string | null,"payload"?: NonNullable<Json>,"provider"?: string,"provider_session_id"?: string | null,"provider_transaction_id"?: string | null,"status"?: Database["public"]['Enums']["payment_status"],"subscription_id"?: string | null,"tx_ref"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_transactions_donation_id_fkey"
      columns: ["donation_id"]
isOneToOne: false
      referencedRelation: "donations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_transactions_subscription_id_fkey"
      columns: ["subscription_id"]
isOneToOne: false
      referencedRelation: "shop_subscriptions"
      referencedColumns: ["id"]
    }
                  ]
                },"plantation_history": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"id": number,"plantation_id": string,"previous": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"id"?: never,"plantation_id": string,"previous": NonNullable<Json>
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"id"?: never,"plantation_id"?: string,"previous"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "plantation_history_plantation_id_fkey"
      columns: ["plantation_id"]
isOneToOne: false
      referencedRelation: "plantations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plantation_history_plantation_id_fkey"
      columns: ["plantation_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["id"]
    }
                  ]
                },"plantation_photos": {
                  Row: {
                    "created_at": string,"dominant_color": string | null,"height": number,"id": string,"medium_path": string,"plantation_id": string,"size_bytes": number,"storage_path": string,"thumbnail_path": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dominant_color"?: string | null,"height": number,"id"?: string,"medium_path": string,"plantation_id": string,"size_bytes": number,"storage_path": string,"thumbnail_path": string,"width": number
                  }
                  Update: {
                    "created_at"?: string,"dominant_color"?: string | null,"height"?: number,"id"?: string,"medium_path"?: string,"plantation_id"?: string,"size_bytes"?: number,"storage_path"?: string,"thumbnail_path"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "plantation_photos_plantation_id_fkey"
      columns: ["plantation_id"]
isOneToOne: false
      referencedRelation: "plantations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plantation_photos_plantation_id_fkey"
      columns: ["plantation_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["id"]
    }
                  ]
                },"plantation_social_counts": {
                  Row: {
                    "bravo_count": number,"comments_count": number,"encouragement_count": number,"heart_count": number,"plantation_id": string,"seedling_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "bravo_count"?: number,"comments_count"?: number,"encouragement_count"?: number,"heart_count"?: number,"plantation_id": string,"seedling_count"?: number
                  }
                  Update: {
                    "bravo_count"?: number,"comments_count"?: number,"encouragement_count"?: number,"heart_count"?: number,"plantation_id"?: string,"seedling_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "plantation_social_counts_plantation_id_fkey"
      columns: ["plantation_id"]
isOneToOne: true
      referencedRelation: "plantations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plantation_social_counts_plantation_id_fkey"
      columns: ["plantation_id"]
isOneToOne: true
      referencedRelation: "public_plantations"
      referencedColumns: ["id"]
    }
                  ]
                },"plantations": {
                  Row: {
                    "accuracy_m": number | null,"approved_at": string | null,"approved_by": string | null,"city": string | null,"client_id": string,"continent_code": string,"correction_requested_at": string | null,"country_code": string,"declared_at": string,"id": string,"latitude": number,"location": unknown,"location_source": Database["public"]['Enums']["location_source"],"longitude": number,"message": string | null,"moderation_note": string | null,"other_tree_label": string | null,"photo_hidden_at": string | null,"photo_hidden_by": string | null,"planted_on": string,"primary_photo_id": string | null,"public_location": unknown,"review_reasons": (string)[],"status": Database["public"]['Enums']["plantation_status"],"tree_type_id": number,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy_m"?: number | null,"approved_at"?: string | null,"approved_by"?: string | null,"city"?: string | null,"client_id": string,"continent_code": string,"correction_requested_at"?: string | null,"country_code": string,"declared_at"?: string,"id"?: string,"latitude": number,"location"?: never,"location_source": Database["public"]['Enums']["location_source"],"longitude": number,"message"?: string | null,"moderation_note"?: string | null,"other_tree_label"?: string | null,"photo_hidden_at"?: string | null,"photo_hidden_by"?: string | null,"planted_on": string,"primary_photo_id"?: string | null,"public_location": unknown,"review_reasons"?: (string)[],"status"?: Database["public"]['Enums']["plantation_status"],"tree_type_id": number,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "accuracy_m"?: number | null,"approved_at"?: string | null,"approved_by"?: string | null,"city"?: string | null,"client_id"?: string,"continent_code"?: string,"correction_requested_at"?: string | null,"country_code"?: string,"declared_at"?: string,"id"?: string,"latitude"?: number,"location"?: never,"location_source"?: Database["public"]['Enums']["location_source"],"longitude"?: number,"message"?: string | null,"moderation_note"?: string | null,"other_tree_label"?: string | null,"photo_hidden_at"?: string | null,"photo_hidden_by"?: string | null,"planted_on"?: string,"primary_photo_id"?: string | null,"public_location"?: unknown,"review_reasons"?: (string)[],"status"?: Database["public"]['Enums']["plantation_status"],"tree_type_id"?: number,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "plantations_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plantations_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "plantations_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plantations_continent_code_fkey"
      columns: ["continent_code"]
isOneToOne: false
      referencedRelation: "continents"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "plantations_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "countries"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "plantations_photo_hidden_by_fkey"
      columns: ["photo_hidden_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plantations_photo_hidden_by_fkey"
      columns: ["photo_hidden_by"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "plantations_photo_hidden_by_fkey"
      columns: ["photo_hidden_by"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plantations_primary_photo_fk"
      columns: ["id","primary_photo_id"]
isOneToOne: false
      referencedRelation: "plantation_photos"
      referencedColumns: ["plantation_id","id"]
    },{
      foreignKeyName: "plantations_tree_type_id_fkey"
      columns: ["tree_type_id"]
isOneToOne: false
      referencedRelation: "tree_types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plantations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plantations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "plantations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"product_categories": {
                  Row: {
                    "active": boolean,"id": number,"names": NonNullable<Json>,"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"id": number,"names": NonNullable<Json>,"slug": string
                  }
                  Update: {
                    "active"?: boolean,"id"?: number,"names"?: NonNullable<Json>,"slug"?: string
                  }
                  Relationships: [
                    
                  ]
                },"product_clicks": {
                  Row: {
                    "product_id": string,"whatsapp": number
                  }
                  ComputedFields: never
                  Insert: {
                    "product_id": string,"whatsapp"?: number
                  }
                  Update: {
                    "product_id"?: string,"whatsapp"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_clicks_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_clicks_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "public_products"
      referencedColumns: ["id"]
    }
                  ]
                },"product_photos": {
                  Row: {
                    "created_at": string,"dominant_color": string,"height": number,"id": string,"medium_path": string,"position": number,"product_id": string,"thumbnail_path": string,"width": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"dominant_color": string,"height": number,"id"?: string,"medium_path": string,"position": number,"product_id": string,"thumbnail_path": string,"width": number
                  }
                  Update: {
                    "created_at"?: string,"dominant_color"?: string,"height"?: number,"id"?: string,"medium_path"?: string,"position"?: number,"product_id"?: string,"thumbnail_path"?: string,"width"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_photos_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_photos_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "public_products"
      referencedColumns: ["id"]
    }
                  ]
                },"products": {
                  Row: {
                    "category_id": number,"city": string,"city_key": string,"country_code": string,"created_at": string,"currency": string,"description": string,"id": string,"name": string,"price": number,"search_vector": unknown,"shop_id": string,"status": Database["public"]['Enums']["product_status"],"updated_at": string,"whatsapp": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id": number,"city": string,"city_key"?: string,"country_code": string,"created_at"?: string,"currency": string,"description": string,"id"?: string,"name": string,"price": number,"search_vector"?: unknown,"shop_id": string,"status"?: Database["public"]['Enums']["product_status"],"updated_at"?: string,"whatsapp"?: string | null
                  }
                  Update: {
                    "category_id"?: number,"city"?: string,"city_key"?: string,"country_code"?: string,"created_at"?: string,"currency"?: string,"description"?: string,"id"?: string,"name"?: string,"price"?: number,"search_vector"?: unknown,"shop_id"?: string,"status"?: Database["public"]['Enums']["product_status"],"updated_at"?: string,"whatsapp"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "products_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "product_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "products_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "countries"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "products_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "public_shops"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "products_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "approved_trees_count": number,"avatar_path": string | null,"bio": string | null,"city": string | null,"continent_code": string | null,"country_code": string | null,"created_at": string,"first_name": string | null,"id": string,"last_name": string | null,"locale": string,"status": Database["public"]['Enums']["profile_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_trees_count"?: number,"avatar_path"?: string | null,"bio"?: string | null,"city"?: string | null,"continent_code"?: string | null,"country_code"?: string | null,"created_at"?: string,"first_name"?: string | null,"id": string,"last_name"?: string | null,"locale"?: string,"status"?: Database["public"]['Enums']["profile_status"],"updated_at"?: string
                  }
                  Update: {
                    "approved_trees_count"?: number,"avatar_path"?: string | null,"bio"?: string | null,"city"?: string | null,"continent_code"?: string | null,"country_code"?: string | null,"created_at"?: string,"first_name"?: string | null,"id"?: string,"last_name"?: string | null,"locale"?: string,"status"?: Database["public"]['Enums']["profile_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_continent_code_fkey"
      columns: ["continent_code"]
isOneToOne: false
      referencedRelation: "continents"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "profiles_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "countries"
      referencedColumns: ["code"]
    }
                  ]
                },"rate_limits": {
                  Row: {
                    "blocked_until": string | null,"counter": number,"key": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_until"?: string | null,"counter": number,"key": string,"window_start": string
                  }
                  Update: {
                    "blocked_until"?: string | null,"counter"?: number,"key"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reactions": {
                  Row: {
                    "created_at": string,"plantation_id": string,"type": Database["public"]['Enums']["reaction_type"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"plantation_id": string,"type": Database["public"]['Enums']["reaction_type"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"plantation_id"?: string,"type"?: Database["public"]['Enums']["reaction_type"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reactions_plantation_id_fkey"
      columns: ["plantation_id"]
isOneToOne: false
      referencedRelation: "plantations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_plantation_id_fkey"
      columns: ["plantation_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "reactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"receipts": {
                  Row: {
                    "amount_minor": number,"currency": string,"donation_id": string,"emailed_at": string | null,"id": string,"issued_at": string,"number": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"currency": string,"donation_id": string,"emailed_at"?: string | null,"id"?: string,"issued_at"?: string,"number": number
                  }
                  Update: {
                    "amount_minor"?: number,"currency"?: string,"donation_id"?: string,"emailed_at"?: string | null,"id"?: string,"issued_at"?: string,"number"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "receipts_donation_id_fkey"
      columns: ["donation_id"]
isOneToOne: true
      referencedRelation: "donations"
      referencedColumns: ["id"]
    }
                  ]
                },"refunds": {
                  Row: {
                    "amount_minor": number,"created_at": string,"currency": string,"id": string,"payment_transaction_id": string,"provider_reference": string,"reason": string,"recorded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"created_at"?: string,"currency": string,"id"?: string,"payment_transaction_id": string,"provider_reference": string,"reason": string,"recorded_by"?: string | null
                  }
                  Update: {
                    "amount_minor"?: number,"created_at"?: string,"currency"?: string,"id"?: string,"payment_transaction_id"?: string,"provider_reference"?: string,"reason"?: string,"recorded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "refunds_payment_transaction_id_fkey"
      columns: ["payment_transaction_id"]
isOneToOne: false
      referencedRelation: "payment_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "refunds_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "refunds_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "refunds_recorded_by_fkey"
      columns: ["recorded_by"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reported_message_keys": {
                  Row: {
                    "created_at": string,"message_id": string,"message_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"message_id": string,"message_key": string
                  }
                  Update: {
                    "created_at"?: string,"message_id"?: string,"message_key"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reported_message_keys_message_id_fkey"
      columns: ["message_id"]
isOneToOne: true
      referencedRelation: "messages"
      referencedColumns: ["id"]
    }
                  ]
                },"reports": {
                  Row: {
                    "created_at": string,"handled_at": string | null,"handled_by": string | null,"id": string,"reason": Database["public"]['Enums']["report_reason"],"reporter_id": string | null,"resolution": string | null,"status": Database["public"]['Enums']["report_status"],"target_id": string,"target_type": Database["public"]['Enums']["report_target"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"handled_at"?: string | null,"handled_by"?: string | null,"id"?: string,"reason": Database["public"]['Enums']["report_reason"],"reporter_id"?: string | null,"resolution"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"target_id": string,"target_type": Database["public"]['Enums']["report_target"]
                  }
                  Update: {
                    "created_at"?: string,"handled_at"?: string | null,"handled_by"?: string | null,"id"?: string,"reason"?: Database["public"]['Enums']["report_reason"],"reporter_id"?: string | null,"resolution"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"target_id"?: string,"target_type"?: Database["public"]['Enums']["report_target"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_handled_by_fkey"
      columns: ["handled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_handled_by_fkey"
      columns: ["handled_by"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "reports_handled_by_fkey"
      columns: ["handled_by"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"shop_subscriptions": {
                  Row: {
                    "amount_minor": number,"confirmed_at": string | null,"created_at": string,"currency": string,"expires_at": string | null,"id": string,"period_start": string | null,"reminded_day_at": string | null,"reminded_week_at": string | null,"shop_id": string,"status": Database["public"]['Enums']["subscription_status"],"tx_ref": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"confirmed_at"?: string | null,"created_at"?: string,"currency": string,"expires_at"?: string | null,"id"?: string,"period_start"?: string | null,"reminded_day_at"?: string | null,"reminded_week_at"?: string | null,"shop_id": string,"status"?: Database["public"]['Enums']["subscription_status"],"tx_ref": string,"updated_at"?: string
                  }
                  Update: {
                    "amount_minor"?: number,"confirmed_at"?: string | null,"created_at"?: string,"currency"?: string,"expires_at"?: string | null,"id"?: string,"period_start"?: string | null,"reminded_day_at"?: string | null,"reminded_week_at"?: string | null,"shop_id"?: string,"status"?: Database["public"]['Enums']["subscription_status"],"tx_ref"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shop_subscriptions_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "public_shops"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shop_subscriptions_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"shops": {
                  Row: {
                    "activated_at": string | null,"address": string,"city": string,"city_key": string,"country_code": string,"created_at": string,"description": string,"id": string,"logo_path": string | null,"name": string,"owner_id": string | null,"phone": string | null,"status": Database["public"]['Enums']["shop_status"],"suspension_reason": Database["public"]['Enums']["shop_suspension"] | null,"updated_at": string,"verified_at": string | null,"verified_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "activated_at"?: string | null,"address": string,"city": string,"city_key"?: string,"country_code": string,"created_at"?: string,"description": string,"id"?: string,"logo_path"?: string | null,"name": string,"owner_id"?: string | null,"phone"?: string | null,"status"?: Database["public"]['Enums']["shop_status"],"suspension_reason"?: Database["public"]['Enums']["shop_suspension"] | null,"updated_at"?: string,"verified_at"?: string | null,"verified_by"?: string | null
                  }
                  Update: {
                    "activated_at"?: string | null,"address"?: string,"city"?: string,"city_key"?: string,"country_code"?: string,"created_at"?: string,"description"?: string,"id"?: string,"logo_path"?: string | null,"name"?: string,"owner_id"?: string | null,"phone"?: string | null,"status"?: Database["public"]['Enums']["shop_status"],"suspension_reason"?: Database["public"]['Enums']["shop_suspension"] | null,"updated_at"?: string,"verified_at"?: string | null,"verified_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "shops_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "countries"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "shops_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shops_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "shops_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shops_verified_by_fkey"
      columns: ["verified_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shops_verified_by_fkey"
      columns: ["verified_by"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "shops_verified_by_fkey"
      columns: ["verified_by"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"stats_by_continent": {
                  Row: {
                    "approved_count": number,"continent_code": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_count"?: number,"continent_code": string
                  }
                  Update: {
                    "approved_count"?: number,"continent_code"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stats_by_continent_continent_code_fkey"
      columns: ["continent_code"]
isOneToOne: true
      referencedRelation: "continents"
      referencedColumns: ["code"]
    }
                  ]
                },"stats_by_country": {
                  Row: {
                    "approved_count": number,"country_code": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_count"?: number,"country_code": string
                  }
                  Update: {
                    "approved_count"?: number,"country_code"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stats_by_country_country_code_fkey"
      columns: ["country_code"]
isOneToOne: true
      referencedRelation: "countries"
      referencedColumns: ["code"]
    }
                  ]
                },"stats_by_tree_type": {
                  Row: {
                    "approved_count": number,"tree_type_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_count"?: number,"tree_type_id": number
                  }
                  Update: {
                    "approved_count"?: number,"tree_type_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "stats_by_tree_type_tree_type_id_fkey"
      columns: ["tree_type_id"]
isOneToOne: true
      referencedRelation: "tree_types"
      referencedColumns: ["id"]
    }
                  ]
                },"stats_daily": {
                  Row: {
                    "approved_count": number,"day": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_count"?: number,"day": string
                  }
                  Update: {
                    "approved_count"?: number,"day"?: string
                  }
                  Relationships: [
                    
                  ]
                },"stats_global": {
                  Row: {
                    "approved_count": number,"id": boolean,"planters_count": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_count"?: number,"id"?: boolean,"planters_count"?: number,"updated_at"?: string
                  }
                  Update: {
                    "approved_count"?: number,"id"?: boolean,"planters_count"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"stats_moderation": {
                  Row: {
                    "flagged_count": number,"id": boolean,"pending_count": number,"rejected_count": number,"users_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "flagged_count"?: number,"id"?: boolean,"pending_count"?: number,"rejected_count"?: number,"users_count"?: number
                  }
                  Update: {
                    "flagged_count"?: number,"id"?: boolean,"pending_count"?: number,"rejected_count"?: number,"users_count"?: number
                  }
                  Relationships: [
                    
                  ]
                },"team_members": {
                  Row: {
                    "active": boolean,"bios": Json | null,"created_at": string,"id": string,"name": string,"position": number,"roles": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"bios"?: Json | null,"created_at"?: string,"id"?: string,"name": string,"position"?: number,"roles": NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"bios"?: Json | null,"created_at"?: string,"id"?: string,"name"?: string,"position"?: number,"roles"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"tree_types": {
                  Row: {
                    "created_at": string,"id": number,"is_active": boolean,"is_other": boolean,"names": NonNullable<Json>,"slug": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: number,"is_active"?: boolean,"is_other"?: boolean,"names": NonNullable<Json>,"slug": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: number,"is_active"?: boolean,"is_other"?: boolean,"names"?: NonNullable<Json>,"slug"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user_blocks": {
                  Row: {
                    "blocked_id": string,"blocker_id": string,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_id": string,"blocker_id": string,"created_at"?: string
                  }
                  Update: {
                    "blocked_id"?: string,"blocker_id"?: string,"created_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "user_blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "user_blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_roles": {
                  Row: {
                    "assigned_at": string,"assigned_by": string | null,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_at"?: string,"assigned_by"?: string | null,"role": Database["public"]['Enums']["app_role"],"user_id": string
                  }
                  Update: {
                    "assigned_at"?: string,"assigned_by"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_roles_assigned_by_fkey"
      columns: ["assigned_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_roles_assigned_by_fkey"
      columns: ["assigned_by"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "user_roles_assigned_by_fkey"
      columns: ["assigned_by"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_roles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_roles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_plantations"
      referencedColumns: ["planter_id"]
    },{
      foreignKeyName: "user_roles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "public_profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"visit_counts": {
                  Row: {
                    "day": string,"key": string,"metric": string,"total": number
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"key": string,"metric": string,"total"?: number
                  }
                  Update: {
                    "day"?: string,"key"?: string,"metric"?: string,"total"?: number
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "public_plantations": {
                  Row: {
                    "approved_at": string | null,"city": string | null,"continent_code": string,"country_code": string,"declared_at": string,"id": string,"message": string | null,"other_tree_label": string | null,"photo_dominant_color": string | null,"photo_height": number | null,"photo_medium_path": string | null,"photo_thumbnail_path": string | null,"photo_width": number | null,"planted_on": string,"planter_avatar_path": string | null,"planter_first_name": string | null,"planter_id": string | null,"planter_last_name": string | null,"public_latitude": number | null,"public_location": unknown,"public_longitude": number | null,"tree_type_id": number
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "plantations_continent_code_fkey"
      columns: ["continent_code"]
isOneToOne: false
      referencedRelation: "continents"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "plantations_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "countries"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "plantations_tree_type_id_fkey"
      columns: ["tree_type_id"]
isOneToOne: false
      referencedRelation: "tree_types"
      referencedColumns: ["id"]
    }
                  ]
                },"public_products": {
                  Row: {
                    "category_id": number,"city": string,"country_code": string,"created_at": string,"currency": string,"description": string,"id": string,"name": string,"photos": Json | null,"price": number,"shop_id": string,"shop_name": string,"whatsapp": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "products_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "product_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "products_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "countries"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "products_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "public_shops"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "products_shop_id_fkey"
      columns: ["shop_id"]
isOneToOne: false
      referencedRelation: "shops"
      referencedColumns: ["id"]
    }
                  ]
                },"public_profiles": {
                  Row: {
                    "approved_trees_count": number,"avatar_path": string | null,"bio": string | null,"city": string | null,"continent_code": string | null,"country_code": string | null,"created_at": string,"first_name": string | null,"id": string,"last_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "approved_trees_count"?: number | null,"avatar_path"?: string | null,"bio"?: string | null,"city"?: string | null,"continent_code"?: string | null,"country_code"?: string | null,"created_at"?: string | null,"first_name"?: string | null,"id"?: string | null,"last_name"?: string | null
                         }
                        Update: {
                           "approved_trees_count"?: number | null,"avatar_path"?: string | null,"bio"?: string | null,"city"?: string | null,"continent_code"?: string | null,"country_code"?: string | null,"created_at"?: string | null,"first_name"?: string | null,"id"?: string | null,"last_name"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "profiles_continent_code_fkey"
      columns: ["continent_code"]
isOneToOne: false
      referencedRelation: "continents"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "profiles_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "countries"
      referencedColumns: ["code"]
    }
                  ]
                },"public_shops": {
                  Row: {
                    "address": string,"city": string,"country_code": string,"description": string,"id": string,"logo_path": string | null,"name": string,"phone": string | null,"verified": boolean | null
                  }
                  ComputedFields: never
                  Insert: {
                           "address"?: string | null,"city"?: string | null,"country_code"?: string | null,"description"?: string | null,"id"?: string | null,"logo_path"?: string | null,"name"?: string | null,"phone"?: string | null,"verified"?: never
                         }
                        Update: {
                           "address"?: string | null,"city"?: string | null,"country_code"?: string | null,"description"?: string | null,"id"?: string | null,"logo_path"?: string | null,"name"?: string | null,"phone"?: string | null,"verified"?: never
                         }
                        Relationships: [
                    {
      foreignKeyName: "shops_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "countries"
      referencedColumns: ["code"]
    }
                  ]
                }
          }
          Functions: {
            "add_comment":
{ Args: { "p_actor_id": string,"p_content": string,"p_plantation_id": string }; Returns: string
                           },
"admin_figures":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"can_open_shop":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"check_rate_limit":
{ Args: { "block_seconds": number,"key": string,"max": number,"window_seconds": number }; Returns: {
              "allowed": boolean,"remaining": number,"retry_after_seconds": number
            }[]
                           },
"close_user_sessions":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"confirm_messaging_key":
{ Args: { "p_actor_id": string,"p_key_id": string }; Returns: boolean
                           },
"conversation_contexts":
{ Args: { "p_ids": (string)[] }; Returns: {
              "context_id": string,"context_type": string,"conversation_id": string,"label": string,"visible": boolean
            }[]
                           },
"conversation_list":
{ Args: { "p_after_at"?: string,"p_after_id"?: string,"p_archived"?: boolean,"p_limit"?: number }; Returns: {
              "avatar_path": string,"first_name": string,"id": string,"last_at": string,"last_author_id": string,"last_client_id": string,"last_content": string,"last_name": string,"last_peer_key": string,"last_sealed": Json,"other_id": string,"unread": number
            }[]
                           },
"conversation_view":
{ Args: { "p_conversation_id": string }; Returns: Json
                           },
"count_visit":
{ Args: { "p_country": string,"p_device": string,"p_page": string,"p_source": string,"p_visit": boolean,"p_visitor": boolean }; Returns: undefined
                           },
"count_whatsapp_click":
{ Args: { "p_product_id": string }; Returns: undefined
                           },
"create_plantation":
{ Args: { "p_content": Json,"p_id": string,"p_photo": Json,"p_review_reasons": (string)[],"p_user_id": string }; Returns: {
              "created": boolean,"declaration_id": string
            }[]
                           },
"delete_account":
{ Args: { "p_photos": Json,"p_user_id": string }; Returns: undefined
                           },
"delete_comment":
{ Args: { "p_actor_id": string,"p_comment_id": string }; Returns: boolean
                           },
"due_subscription_reminders":
{ Args: { "p_limit"?: number }; Returns: {
              "email": string,"expires_at": string,"kind": string,"locale": string,"shop_id": string,"shop_name": string,"subscription_id": string
            }[]
                           },
"expire_subscriptions":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"featured_planters":
{ Args: { "how_many"?: number }; Returns: Json
                           },
"file_conversation":
{ Args: { "p_action": string,"p_actor_id": string,"p_conversation_id": string }; Returns: boolean
                           },
"file_report":
{ Args: { "p_actor_id": string,"p_message_key"?: string,"p_reason": Database["public"]['Enums']["report_reason"],"p_target_id": string,"p_target_type": Database["public"]['Enums']["report_target"] }; Returns: undefined
                           },
"gallery_page":
{ Args: { "after_date"?: string,"after_id"?: string,"filters"?: Json,"page_size"?: number,"skip"?: number }; Returns: Json
                           },
"grant_role":
{ Args: { "p_actor_id": string,"p_role": Database["public"]['Enums']["app_role"],"p_user_id": string }; Returns: undefined
                           },
"is_shop_active":
{ Args: { "p_shop_id": string }; Returns: boolean
                           },
"latest_plantations":
{ Args: { "how_many"?: number }; Returns: Json
                           },
"map_cities":
{ Args: { "query": string }; Returns: Json
                           },
"moderate_comment":
{ Args: { "p_action": string,"p_actor_id": string,"p_comment_id": string }; Returns: Database["public"]['Enums']["comment_status"]
                           },
"moderate_plantation":
{ Args: { "p_actor_id": string,"p_correction"?: boolean,"p_id": string,"p_note"?: string,"p_seen_at": string,"p_status": Database["public"]['Enums']["plantation_status"] }; Returns: boolean
                           },
"moderate_product":
{ Args: { "p_actor_id": string,"p_product_id": string,"p_suspend": boolean }; Returns: Database["public"]['Enums']["product_status"]
                           },
"moderate_shop":
{ Args: { "p_actor_id": string,"p_shop_id": string,"p_suspend": boolean }; Returns: Database["public"]['Enums']["shop_status"]
                           },
"pending_signup_id":
{ Args: { "p_email": string }; Returns: string
                           },
"plantation_comments":
{ Args: { "before_at"?: string,"before_id"?: string,"p_plantation_id": string,"page_size"?: number }; Returns: Json
                           },
"plantations_in_bbox":
{ Args: { "filters"?: Json,"max_lat": number,"max_lon": number,"max_results"?: number,"min_lat": number,"min_lon": number,"zoom": number }; Returns: Json
                           },
"product_interactions":
{ Args: { "p_shop_id": string }; Returns: {
              "conversations": number,"product_id": string,"whatsapp_clicks": number
            }[]
                           },
"product_page":
{ Args: { "after_id"?: string,"after_value"?: string,"filters"?: Json,"page_size"?: number }; Returns: Json
                           },
"read_conversation":
{ Args: { "p_actor_id": string,"p_conversation_id": string }; Returns: boolean
                           },
"rebuild_stats":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"record_refund":
{ Args: { "p_actor_id": string,"p_amount_minor": number,"p_currency": string,"p_reason": string,"p_reference": string,"p_transaction_id": string }; Returns: string
                           },
"reject_product":
{ Args: { "p_actor_id": string,"p_product_id": string }; Returns: undefined
                           },
"remove_plantation":
{ Args: { "p_actor_id": string,"p_id": string,"p_seen_at": string }; Returns: boolean
                           },
"report_queue":
{ Args: { "p_after_at"?: string,"p_after_id"?: string,"p_limit"?: number }; Returns: {
              "first_at": string,"reasons": (Database["public"]['Enums']["report_reason"])[],"reports": number,"target_id": string,"target_type": Database["public"]['Enums']["report_target"]
            }[]
                           },
"resolve_reports":
{ Args: { "p_action": string,"p_actor_id": string,"p_target_id": string,"p_target_type": Database["public"]['Enums']["report_target"] }; Returns: number
                           },
"revise_plantation":
{ Args: { "p_content"?: Json,"p_expected_updated_at"?: string,"p_id": string,"p_photo"?: Json,"p_resubmit": boolean,"p_review_reasons"?: (string)[],"p_user_id": string }; Returns: undefined
                           },
"revoke_role":
{ Args: { "p_actor_id": string,"p_role": Database["public"]['Enums']["app_role"],"p_user_id": string }; Returns: boolean
                           },
"send_message":
{ Args: { "p_actor_id": string,"p_client_id": string,"p_content": string,"p_conversation_id": string,"p_iv": string,"p_recipient_key": string,"p_salt": string,"p_sender_key": string }; Returns: {
              "created_at": string,"id": string
            }[]
                           },
"set_account_status":
{ Args: { "p_actor_id": string,"p_from": Database["public"]['Enums']["profile_status"],"p_id": string,"p_to": Database["public"]['Enums']["profile_status"] }; Returns: boolean
                           },
"set_block":
{ Args: { "p_actor_id": string,"p_blocked": boolean,"p_other_id": string }; Returns: undefined
                           },
"set_messaging_key":
{ Args: { "p_actor_id": string,"p_iterations": number,"p_iv": string,"p_key_id": string,"p_public_key": string,"p_replace"?: boolean,"p_salt": string,"p_wrapped_key": string }; Returns: undefined
                           },
"settle_donation":
{ Args: { "p_amount_minor": number,"p_converted"?: boolean,"p_currency": string,"p_method": string,"p_payload": Json,"p_status": string,"p_transaction_id": string,"p_tx_ref": string }; Returns: string
                           },
"settle_subscription":
{ Args: { "p_amount_minor": number,"p_converted"?: boolean,"p_currency": string,"p_method": string,"p_payload": Json,"p_status": string,"p_transaction_id": string,"p_tx_ref": string }; Returns: string
                           },
"social_counts":
{ Args: { "p_ids": (string)[] }; Returns: {
              "bravo": number,"comments": number,"encouragement": number,"heart": number,"plantation_id": string,"seedling": number
            }[]
                           },
"stale_pending_files":
{ Args: { "p_limit": number,"p_user_id": string }; Returns: string[]
                           },
"start_conversation":
{ Args: { "p_actor_id": string,"p_context_id"?: string,"p_context_type"?: string,"p_other_id": string }; Returns: string
                           },
"statistics_countries":
{ Args: { "p_page": number,"p_size"?: number }; Returns: Json
                           },
"statistics_overview":
{ Args: { "p_today"?: string }; Returns: Json
                           },
"statistics_summary":
{ Args: { "p_today"?: string }; Returns: Json
                           },
"toggle_reaction":
{ Args: { "p_actor_id": string,"p_plantation_id": string,"p_type": Database["public"]['Enums']["reaction_type"] }; Returns: boolean
                           },
"user_id_by_email":
{ Args: { "p_email": string }; Returns: string
                           },
"visit_summary":
{ Args: { "p_from": string,"p_limit": number }; Returns: Json
                           }
          }
          Enums: {
            "app_role": "user"|"planter"|"seller"|"moderator"|"admin"|"superadmin","article_status": "draft"|"published","comment_status": "visible"|"hidden"|"deleted","contact_status": "new"|"read"|"archived","donation_status": "pending"|"succeeded"|"failed"|"refunded"|"anomaly","location_source": "gps"|"manual","message_status": "visible"|"hidden"|"removed","partner_category": "ngo"|"organisation"|"school","payment_kind": "donation"|"subscription","payment_status": "pending"|"succeeded"|"failed"|"anomaly","plantation_status": "pending"|"approved"|"rejected"|"flagged","product_status": "published"|"suspended"|"rejected"|"deleted","profile_status": "active"|"suspended","reaction_type": "encouragement"|"bravo"|"seedling"|"heart","report_reason": "spam"|"insult"|"fake"|"shocking"|"other","report_status": "open"|"resolved"|"dismissed","report_target": "plantation"|"comment"|"profile"|"product"|"message","shop_status": "draft"|"active"|"suspended"|"closed","shop_suspension": "expired"|"moderation","subscription_status": "pending"|"active"|"expired"|"cancelled"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "app_role": ["user", "planter", "seller", "moderator", "admin", "superadmin"],"article_status": ["draft", "published"],"comment_status": ["visible", "hidden", "deleted"],"contact_status": ["new", "read", "archived"],"donation_status": ["pending", "succeeded", "failed", "refunded", "anomaly"],"location_source": ["gps", "manual"],"message_status": ["visible", "hidden", "removed"],"partner_category": ["ngo", "organisation", "school"],"payment_kind": ["donation", "subscription"],"payment_status": ["pending", "succeeded", "failed", "anomaly"],"plantation_status": ["pending", "approved", "rejected", "flagged"],"product_status": ["published", "suspended", "rejected", "deleted"],"profile_status": ["active", "suspended"],"reaction_type": ["encouragement", "bravo", "seedling", "heart"],"report_reason": ["spam", "insult", "fake", "shocking", "other"],"report_status": ["open", "resolved", "dismissed"],"report_target": ["plantation", "comment", "profile", "product", "message"],"shop_status": ["draft", "active", "suspended", "closed"],"shop_suspension": ["expired", "moderation"],"subscription_status": ["pending", "active", "expired", "cancelled"]
          }
        }
} as const
